// Bauportal Office (wie bisher, 17.11.2026): Collabora Online im Container „office“ bearbeitet Dateien der Ablage.
//  – Der Editor läuft unter /office der eigenen Adresse: die App reicht Seiten und WebSocket an den Container weiter (kein
//    eigener Eintrag im Proxy nötig). Ohne OFFICE_INTERN_URL ist Office aus.
//  – WOPI: der Editor holt und speichert die Datei hier (/wopi/files/…), ohne Anmeldung, nur mit dem Schlüssel aus /api/office/oeffnen –
//    eine Datei, eine Person, ein Arbeitstag. Er sieht nie den Dateiserver und nie Zugangsdaten.
//  – Beim ersten Speichern einer Sitzung kommt die vorige Fassung nach „<Ordner>/_Fassungen/<Name>/…“ (zurückholbar).
//  – Testserver: die Ablage wird nur gelesen – der Editor zeigt die Datei nur an.
import { signaturWerte } from '../kern/signatur';
import { randomBytes } from 'node:crypto';
import { geprueft, signieren } from './signatur';
import http from 'node:http';
import net from 'node:net';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ABLAGE_ID } from '../module/verwaltung/beipackzettel';
import { BUERO_DOKUMENTE, FASSUNGEN, PAPIERE, type Papier, OFFICE_ENDUNGEN, OFFICE_NEU, ausDateiKennung, bearbeitbar, dateiKennung, discoveryLesen, editorAdresse, fassungsZiel, neuerName } from '../module/dateien/office';
import type { Benutzer } from './anmeldung';
import { Dienstfehler, dateipfad, dienst, ordnerDesProjekts, projektordnerVon, sauber, zugang, type Eintrag } from './ablage';
import { alsBenutzer, darf, tabelle, type Db } from './db';
import type { Modulregister } from '../kern/modul';
import { einsetzen, type Druckdaten } from '../kern/druck';
import { BUERO_ID } from '../module/verwaltung/beipackzettel';
import { werteAus } from './druck';
import { buerodatei } from './buerodatei';

import { endungVon } from '../kern/ablageordner';
import { istKennung } from '../kern/modell';
import { ortText } from '../kern/werttext';

const INTERN = (process.env.OFFICE_INTERN_URL ?? '').replace(/\/$/, '');
/** Pfad, unter dem Collabora läuft (sein Schlüssel schützt ihn – nicht unser Anmelde-Cookie) */
export const OFFICE_PFAD = '/office';
const PFAD = OFFICE_PFAD;
const WOPI = `${(process.env.OFFICE_WOPI_URL ?? 'http://app:8000').replace(/\/$/, '')}/wopi/files/`;
const DAUER = 10 * 3600;   // Sekunden, die ein Schlüssel gilt (ein Arbeitstag)
const GRENZE = 300 * 1024 * 1024;
export const officeAn = () => !!INTERN;

interface Schluessel { u: string; n: string; f: string; w: boolean; e: number; s: string; o: string }
/** Schlüssel für die Office-Bearbeitung: signiert (signatur.ts), gilt einen Arbeitstag. */
async function schluessel(db: Db, wer: Benutzer, f: string, schreiben: boolean, herkunft: string): Promise<{ token: string; bis: number }> {
  const d: Schluessel = { u: wer.id, n: wer.name, f, w: schreiben, e: Math.floor(Date.now() / 1000) + DAUER, s: randomBytes(6).toString('hex'), o: herkunft };
  return { token: await signieren(db, 'office.schluessel', d), bis: d.e * 1000 };
}
async function pruefen(db: Db, token: string, f: string): Promise<Schluessel | null> {
  const d = await geprueft<Schluessel>(db, 'office.schluessel', token);
  return d && d.f === f && d.e * 1000 > Date.now() ? d : null;
}

let disco: { zeit: number; x: ReturnType<typeof discoveryLesen> } = { zeit: 0, x: {} };
async function discovery() {
  if (Date.now() - disco.zeit < 3600_000 && Object.keys(disco.x).length) return disco.x;
  const r = await fetch(`${INTERN}${PFAD}/hosting/discovery`, { signal: AbortSignal.timeout(10000) })
    .catch((err: Error) => { throw new Dienstfehler(`Bauportal Office antwortet gerade nicht (${err.cause instanceof Error ? err.cause.message : err.message})`, 424); });
  if (!r.ok) throw new Dienstfehler(`Bauportal Office antwortet gerade nicht (${r.status})`, 424);
  disco = { zeit: Date.now(), x: discoveryLesen(await r.text()) };
  return disco.x;
}

/** Eintrag einer Datei im Ordner (Größe, Stand) – oder undefined. */
async function eintrag(db: Db, ordner: string, pfad: string): Promise<Eintrag | undefined> {
  const t = pfad.split('/'), name = t.pop()!;
  try { return ((await (await dienst('/liste', { zugang: await zugang(db), pfad: sauber(ordner, ...t) })).json()) as { eintraege: Eintrag[] }).eintraege.find((e) => !e.ordner && e.name === name); }
  catch (err) { if (err instanceof Dienstfehler && err.status === 404) return undefined; throw err; }
}
const lesen = async (db: Db, ordner: string, pfad: string) => Buffer.from(await (await dienst('/datei', { zugang: await zugang(db), pfad: sauber(ordner, pfad) }, 300000)).arrayBuffer());
async function ersetzen(db: Db, ordner: string, pfad: string, daten: Buffer, fassung?: { ordner: string; name: string }) {
  const t = pfad.split('/'), name = t.pop()!;
  await dienst('/ersetzen', { zugang: await zugang(db), pfad: sauber(ordner, ...t), name, inhalt: daten.toString('base64'), fassung: fassung ? [sauber(ordner, fassung.ordner), fassung.name] : null }, 300000);
}

/** Was officeRouten anderen Stellen gibt: Schlüssel und Adresse des Editors für eine Datei (auch für den PDF-Editor) */
export type OfficeOeffnen = (req: FastifyRequest, wer: Benutzer, projekt: unknown, pfad: unknown) => Promise<{ url: string; token: string; ttl: number; schreiben: boolean; herkunft: string }>;
export interface OfficeNeu { projekt?: string; ordner?: string; name?: string; art?: string; vorlage?: string; /** BUERO_DOKUMENTE */ buero?: string; /** Word: Briefbogen, Ränder oder Bürokopf */ papier?: Papier }
/** was der PDF-Editor von Bauportal Office braucht – dieselben Wege wie „Dateien“ (Öffnen, ＋ Neu mit Vorlagen) */
export interface Office {
  oeffnen: OfficeOeffnen;
  vorlagen: () => Promise<{ ordner: string; vorlagen: { name: string; art: string }[] }>;
  neu: (wer: Benutzer, b: OfficeNeu) => Promise<{ pfad: string; testserver: boolean }>;
}

export function officeRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): Office {
  const { db } = e;
  const nurLesen = e.umgebung === 'test';
  const sitzungen = new Map<string, number>();   // erste Speicherung je Öffnen → eine Fassung (nicht je automatischem Speichern)
  const ordnerFuer = (wer: Benutzer, projekt: unknown) => projektordnerVon(db, wer, projekt);
  const darfSchreiben = (wer: Benutzer) => darf(db, wer, 'dokument', 'schreiben');
  const herkunft = (req: FastifyRequest) => `${req.protocol}://${req.host}`;

  app.get('/api/office/an', { preHandler: e.nurAngemeldet }, async () => ({ an: officeAn(), nurLesen }));

  // Schlüssel und Adresse für den Editor (GET ändert nichts; ohne Schreibrecht oder auf dem Testserver: nur ansehen)
  const oeffnen: OfficeOeffnen = async (req, wer, projekt, roh) => {
    if (!officeAn()) throw new Dienstfehler('Bauportal Office ist nicht eingerichtet', 409);
    const pfad = dateipfad(roh);
    if (!bearbeitbar(pfad)) throw new Dienstfehler('Diese Datei kann Bauportal Office nicht öffnen', 415);
    await ordnerFuer(wer, projekt);
    const schreiben = !nurLesen && await darfSchreiben(wer);
    const f = dateiKennung(String(projekt), pfad), s = await schluessel(db, wer, f, schreiben, herkunft(req));
    return { url: editorAdresse(await discovery(), pfad, schreiben, herkunft(req), WOPI + f), token: s.token, ttl: s.bis, schreiben, herkunft: herkunft(req) };
  };
  app.get('/api/office/oeffnen', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; pfad?: string };
    return await oeffnen(req, req.benutzer!, q.projekt, q.pfad);
  });

  // ---------- WOPI (vom Editor im Docker-Netz, ohne Anmeldung, nur mit dem Schlüssel) ----------
  const datei = async (req: FastifyRequest) => {
    const f = (req.params as { f: string }).f, d = await pruefen(db, String((req.query as { access_token?: string }).access_token ?? ''), f);
    const ort = d ? ausDateiKennung(f) : null;
    if (!d || !ort) return null;
    const ordner = await ordnerDesProjekts(db, (await db.query('select nummer, ordner from o_projekt where id = $1 and not geloescht', [istKennung(ort.projekt) ? ort.projekt : null])).rows[0]);
    return ordner ? { d, ordner, pfad: sauber(ort.pfad) } : null;
  };
  app.get('/wopi/files/:f', async (req, reply) => {
    const x = await datei(req); if (!x) return reply.code(401).send();
    const en = await eintrag(db, x.ordner, x.pfad); if (!en) return reply.code(404).send();
    const w = x.d.w && !nurLesen;
    return { BaseFileName: x.pfad.split('/').at(-1), Size: en.groesse, Version: `${en.groesse}-${en.geaendert}`, OwnerId: 'bauportal', UserId: x.d.u, UserFriendlyName: x.d.n,
      UserCanWrite: w, ReadOnly: !w, UserCanNotWriteRelative: true, UserCanRename: false, SupportsUpdate: true, SupportsLocks: false, SupportsRename: false,
      LastModifiedTime: en.geaendert, PostMessageOrigin: x.d.o, DisablePrint: false, HideSaveOption: false, EnableShare: false };
  });
  app.get('/wopi/files/:f/contents', async (req, reply) => {
    const x = await datei(req); if (!x) return reply.code(401).send();
    try { return reply.header('content-type', 'application/octet-stream').send(await lesen(db, x.ordner, x.pfad)); }
    catch (err) { if (err instanceof Dienstfehler) return reply.code(404).send(); throw err; }
  });
  app.register(async (inner) => {   // Speichern: die Datei kommt roh (bis 300 MB)
    inner.removeAllContentTypeParsers();   // jede Art roh als Bytes – auch „text/plain“ oder JSON darf hier nicht gedeutet werden
    inner.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: GRENZE }, (_req, body, fertig) => fertig(null, body));
    inner.post('/wopi/files/:f/contents', async (req, reply) => {
      const x = await datei(req); if (!x) return reply.code(401).send();
      if ((req.headers['x-wopi-override'] ?? 'PUT') !== 'PUT') return reply.code(501).send();
      if (!x.d.w || nurLesen) return reply.code(401).send();
      const daten = req.body as Buffer;
      const en = await eintrag(db, x.ordner, x.pfad);
      const stand = req.headers['x-cool-wopi-timestamp'] ?? req.headers['x-lool-wopi-timestamp'];
      if (en && stand && stand !== en.geaendert) return reply.code(409).send({ COOLStatusCode: 1010, LOOLStatusCode: 1010 });   // inzwischen anderswo geändert – der Editor fragt nach
      for (const [k, t] of sitzungen) if (Date.now() - t > 3 * 86400_000) sitzungen.delete(k);
      const erst = !sitzungen.has(x.d.s); sitzungen.set(x.d.s, Date.now());
      try { await ersetzen(db, x.ordner, x.pfad, daten, erst && en ? fassungsZiel(x.pfad, x.d.n, new Date()) : undefined); }
      catch (err) { if (err instanceof Dienstfehler) return reply.code(500).send({ error: err.message }); throw err; }
      return { LastModifiedTime: (await eintrag(db, x.ordner, x.pfad))?.geaendert ?? new Date().toISOString() };
    });
  });
  app.post('/wopi/files/:f', async (_req, reply) => reply.code(501).send());   // Sperren, Umbenennen, „Speichern unter“: nicht angeboten

  // ---------- mit Anmeldung: neue Datei, Büro-Vorlagen, Fassungen ----------
  const vorlagenOrdner = async () => sauber(String((await db.query('select vorlagen from o_ablage where id = $1', [ABLAGE_ID])).rows[0]?.vorlagen ?? '').trim() || 'Büro/Vorlagen');
  const vorlagen = async () => {
    const o = await vorlagenOrdner();
    try { return { ordner: o, liste: ((await (await dienst('/liste', { zugang: await zugang(db), pfad: o })).json()) as { eintraege: Eintrag[] }).eintraege.filter((x) => !x.ordner && (bearbeitbar(x.name) || endungVon(x.name) === 'pdf')) }; }   // PDF: Formular mit Feldern für die Platzhalter (09.12.2026)
    catch (err) { if (err instanceof Dienstfehler && err.status === 404) return { ordner: o, liste: [] }; throw err; }
  };
  const vorlagenListe: Office['vorlagen'] = async () => {
    const v = await vorlagen(); return { ordner: v.ordner, vorlagen: v.liste.map((x) => ({ name: x.name, art: OFFICE_ENDUNGEN[endungVon(x.name)] ?? (endungVon(x.name) === 'pdf' ? 'PDF-Formular' : '') })) };
  };
  app.get('/api/office/vorlagen', { preHandler: e.nurAngemeldet }, async () => await vorlagenListe());
  app.post('/api/office/neu', { preHandler: e.nurAngemeldet }, async (req) => await neu(req.benutzer!, (req.body ?? {}) as OfficeNeu));
  const neu: Office['neu'] = async (wer, b) => {
    const ordner = await ordnerFuer(wer, b.projekt);
    if (!(await darfSchreiben(wer))) throw new Dienstfehler('Dazu fehlt dir das Recht', 403);
    const ziel = sauber(String(b.ordner ?? ''));
    if ([FASSUNGEN, '_Papierkorb'].includes(ziel.split('/')[0] ?? '')) throw new Dienstfehler('Bitte einen normalen Ordner wählen', 400);
    let daten: Buffer, art: string;
    const bd = BUERO_DOKUMENTE.find((x) => x.id === b.buero);
    if (bd) {   // Vorlage im Stil des Büros: Briefbogen (hinterlegt oder nur seine Ränder) oder Bürokopf, Logo, Absender – dann die Platzhalter
      const papier: Papier = PAPIERE.some((x) => x.wert === b.papier) ? b.papier! : 'briefbogen';
      const bogen = bd.briefpapier && papier !== 'kopf' ? await buerodatei(db, 'briefbogen') : null, logo = await buerodatei(db, 'logo');
      const bw = (await db.query(`select * from ${tabelle('buero')} where id = $1`, [BUERO_ID])).rows[0] as Record<string, unknown> | undefined;
      const t = (x: unknown) => String(x ?? '').trim(), liste = (...x: unknown[]) => x.map(t).filter(Boolean).join(' · ');
      const ort = ortText(bw);
      const absender = liste(bw?.name, bw?.strasse, ort);
      // Bürokopf (19.12.2026): Anschrift oben, Kontakt und Bank unten – aus den Bürodaten, Leeres fällt weg
      const kopf = { name: t(bw?.name), anschrift: liste(bw?.strasse, ort), kontakt: liste(bw?.name, bw?.telefon ? `Tel. ${t(bw.telefon)}` : '', bw?.email, bw?.web),
        bank: liste(bw?.iban ? `IBAN ${t(bw.iban)}` : '', bw?.bic ? `BIC ${t(bw.bic)}` : '', bw?.steuernummer ? `St.-Nr. ${t(bw.steuernummer)}` : '') };
      // im Projekt (Entscheidung 07.12.2026): der Brief an die Bauherr:in, im Betreff das Bauvorhaben
      const brief = await briefImProjekt(wer, String(b.projekt ?? ''));
      daten = Buffer.from(await (await dienst('/buerodokument', { art: bd.id, papier, absender, kopf, ...brief,
        ...(bogen ? { briefbogen: bogen.toString('base64') } : {}), ...(logo ? { logo: logo.toString('base64') } : {}) }, 120000)).arrayBuffer());
      art = bd.art;
      daten = await platzhalterEinsetzen(wer, String(b.projekt ?? ''), daten, art);
    } else if (b.vorlage) {
      const v = await vorlagen(), x = v.liste.find((y) => y.name === b.vorlage);
      if (!x) throw new Dienstfehler('Diese Vorlage gibt es nicht mehr', 404);
      daten = await lesen(db, v.ordner, x.name); art = endungVon(x.name);
      daten = await platzhalterEinsetzen(wer, String(b.projekt ?? ''), daten, art);
    } else {
      art = OFFICE_NEU.some((x) => x.art === b.art) ? String(b.art) : 'docx';
      daten = Buffer.from(await (await dienst('/leer', { art })).arrayBuffer());
    }
    const name = neuerName(String(b.name || (bd ? bd.name : b.vorlage ? b.vorlage.replace(/\.[^.]+$/, '') : '')), art);
    if (nurLesen) return { pfad: sauber(ziel, name), testserver: true };
    const r = (await (await dienst('/schreiben', { zugang: await zugang(db), pfad: sauber(ordner, ziel), name, inhalt: daten.toString('base64') })).json()) as { name: string };
    return { pfad: sauber(ziel, r.name), testserver: false };   // gleicher Name: die neue Datei bekommt „ (2)“ – überschrieben wird nie
  };
  // Platzhalter in Vorlagen (Wunsch 01.12.2026): {projekt.name}, {projekt.ort}, {bauherr.name}, {buero.ort}, {heute}, {ich}, {eigen.gruss} … –
  // dieselbe Schreibweise und dieselbe Rechnung wie in den Ausdrucken (kern/druck einsetzen), hier für das Projekt, in dem die Datei entsteht
  // PDF-Vorlagen (Entscheidung 09.12.2026): Formularfelder, deren Name ein Platzhalter ist („projekt.name“ oder „{projekt.name}“), werden gefüllt –
  // mit demselben Baustein wie die amtlichen Vordrucke des Bauantrags (Dateidienst /formular); die Felder bleiben ausfüllbar.
  const pdfFuellen = async (wer: Benutzer, projekt: string, daten: Buffer): Promise<Buffer> => {
    const inhalt = daten.toString('base64');
    const { felder } = (await (await dienst('/formular/felder', { inhalt }, 120000)).json()) as { felder: { name: string; typ: string }[] };
    const schluessel = new Map(felder.filter((f) => f.typ === 'text').map((f) => [f.name, f.name.trim().replace(/^\{(.*)\}$/, '$1').trim()] as const).filter(([, k]) => /^[a-z_]+(\.[a-z_0-9]+)?(:[a-z]+)?$/i.test(k)));
    if (!schluessel.size) return daten;
    const werte = await platzhalterWerte(wer, projekt, [...new Set(schluessel.values())]);
    const fuellen = Object.fromEntries([...schluessel].flatMap(([feld, k]) => (werte[k] ? [[feld, werte[k]!]] : [])));
    return Object.keys(fuellen).length ? Buffer.from(await (await dienst('/formular/fuellen', { inhalt, werte: fuellen }, 120000)).arrayBuffer()) : daten;
  };
  /** Anschrift der Bauherr:in und Betreff mit dem Bauvorhaben – für den Brief, wenn er in einem Projekt entsteht (sonst Lücken zum Ausfüllen). */
  const briefImProjekt = async (wer: Benutzer, projekt: string): Promise<{ empfaenger?: string[]; betreff?: string }> => {
    if (!istKennung(projekt)) return {};
    const w = await platzhalterWerte(wer, projekt, ['projekt.name', 'projekt.strasse', 'projekt.ort', 'bauherrschaft', 'bauherrschaft.strasse', 'bauherrschaft.plz', 'bauherrschaft.ort']);
    const zeile = (...x: (string | undefined)[]) => x.map((y) => (y ?? '').trim()).filter(Boolean).join(' ');
    const empfaenger = [w.bauherrschaft, w['bauherrschaft.strasse'], zeile(w['bauherrschaft.plz'], w['bauherrschaft.ort'])].map((x) => (x ?? '').trim()).filter(Boolean);
    const bv = [w['projekt.name'], zeile(w['projekt.strasse'], w['projekt.ort'])].map((x) => (x ?? '').trim()).filter(Boolean).join(', ');
    return { ...(empfaenger.length ? { empfaenger } : {}), ...(bv ? { betreff: `Bauvorhaben ${bv} – [Betreff]` } : {}) };
  };
  const platzhalterEinsetzen = async (wer: Benutzer, projekt: string, daten: Buffer, art: string): Promise<Buffer> => {
    if (art === 'pdf') return await pdfFuellen(wer, projekt, daten);
    if (!['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(art)) return daten;
    const inhalt = daten.toString('base64');
    const { schluessel } = (await (await dienst('/platzhalter', { inhalt })).json()) as { schluessel: string[] };
    if (!schluessel.length) return daten;
    const werte = await platzhalterWerte(wer, projekt, schluessel);
    return Buffer.from(await (await dienst('/platzhalter', { inhalt, werte })).arrayBuffer());
  };
  const platzhalterWerte = async (wer: Benutzer, projekt: string, schluessel: string[]): Promise<Record<string, string>> => alsBenutzer(db, wer, async (c) => {
    const pm = e.register.modell('projekt')!, bm = e.register.modell('buero')!, vm = e.register.modell('druckvariable');
    const pz = istKennung(projekt) ? (await c.query(`select * from ${tabelle('projekt')} where id = $1 and not geloescht`, [projekt])).rows[0] : undefined;
    const pw = pz ? werteAus(pm, pz) : {}, bw = werteAus(bm, (await c.query(`select * from ${tabelle('buero')} where id = $1`, [BUERO_ID])).rows[0]);
    const variablen = vm ? Object.fromEntries((await c.query(`select * from ${tabelle(vm.name)} where not geloescht`)).rows.map((r) => werteAus(vm, r)).map((v) => [String(v.name ?? '').trim(), String(v.text ?? '')])) : {};
    // verwiesene Einträge des Projekts (Bauherr:in, Bauleitung …): Name und Werte für {bauherr.name}, {bauherr.strasse}
    const ziele = new Map<string, Record<string, unknown>>();
    for (const f of pm.felder.filter((x) => x.art === 'verweis' && x.ziel && pw[x.name])) {
      const zm = e.register.modell(f.ziel!), z = zm ? (await c.query(`select * from ${tabelle(zm.name)} where id = $1`, [String(pw[f.name])])).rows[0] : undefined;
      if (zm && z) ziele.set(`${f.ziel}:${String(pw[f.name])}`, werteAus(zm, z));
    }
    // wer anlegt (Brief: Name, Telefon, E-Mail im Informationsblock) – Telefon wie in der Signatur: eigenes, sonst das des Büros
    const bm2 = e.register.modell('benutzer')!, bz = (await c.query(`select * from ${tabelle('benutzer')} where id = $1`, [wer.id])).rows[0];
    const sw = signaturWerte(bz ? werteAus(bm2, bz) : undefined, bw);
    const ich: Record<string, string> = { ich: wer.name, 'ich.telefon': sw.telefon ?? '', 'ich.email': sw.email ?? '' };
    const name = (ziel: string, id: string) => { const zm = e.register.modell(ziel), w = ziele.get(`${ziel}:${id}`); return zm && w ? String(w[zm.anzeigeFeld] ?? '') : ''; };
    const d: Druckdaten = { werte: pw, buero: bw, projekt: String(pw.name ?? ''), projektwerte: pw, verweis: name, zielwerte: (ziel, id) => ziele.get(`${ziel}:${id}`) as never,
      kinder: () => [], bild: () => '', modell: (o) => e.register.modell(o)!, variablen, extra: ich };
    // im Projekt geschrieben: {name} ist der Projektname, {projekt.feld} ein Feld des Projekts, {bauherr.feld} das des verwiesenen Eintrags
    return Object.fromEntries(schluessel.map((k) => [k, einsetzen(`{${k}}`, pm, d)]));
  });
  app.get('/api/office/platzhalter', { preHandler: e.nurAngemeldet }, async (req) => {
    const pm = e.register.modell('projekt')!, bm = e.register.modell('buero')!;
    const verweise = pm.felder.filter((f) => f.art === 'verweis' && f.ziel).map((f) => ({ name: f.name, titel: f.titel, felder: (e.register.modell(f.ziel!)?.felder ?? []).filter((x) => !x.verborgen).map((x) => ({ name: x.name, titel: x.titel })) }));
    return {
      allgemein: [{ name: 'heute', titel: 'Datum von heute' }, { name: 'ich', titel: 'Wer die Datei anlegt' }, { name: 'buero', titel: 'Name des Büros' }, { name: 'projekt', titel: 'Name des Projekts' }],
      projekt: pm.felder.filter((f) => !f.verborgen && f.art !== 'verweis').map((f) => ({ name: `projekt.${f.name}`, titel: f.titel })),
      verweise: verweise.map((v) => ({ titel: v.titel, felder: v.felder.map((x) => ({ name: `${v.name}.${x.name}`, titel: x.titel })) })),
      buero: bm.felder.filter((f) => !f.verborgen).map((f) => ({ name: `buero.${f.name}`, titel: f.titel })),
      eigen: ((await alsBenutzer(db, req.benutzer!, async (c) => (await c.query(`select name from ${tabelle('druckvariable')} where not geloescht`)).rows)) as { name: string }[]).map((x) => ({ name: `eigen.${String(x.name).trim()}`, titel: 'Eigene Variable' })),
    };
  });
  const fassungsOrdner = (pfad: string) => fassungsZiel(pfad, '', new Date()).ordner;
  app.get('/api/office/fassungen', { preHandler: e.nurAngemeldet }, async (req) => {
    const q = req.query as { projekt?: string; pfad?: string };
    try {
      const ordner = await ordnerFuer(req.benutzer!, q.projekt), pfad = dateipfad(q.pfad);
      const l = ((await (await dienst('/liste', { zugang: await zugang(db), pfad: sauber(ordner, fassungsOrdner(pfad)) })).json()) as { eintraege: Eintrag[] }).eintraege;
      return { fassungen: l.filter((x) => !x.ordner && endungVon(x.name) === endungVon(pfad)).sort((a, b) => b.name.localeCompare(a.name)).slice(0, 50).map((x) => ({ name: x.name, groesse: x.groesse, geaendert: x.geaendert })) };
    } catch (err) { if (err instanceof Dienstfehler && err.status === 404) return { fassungen: [] }; throw err; }
  });
  app.post('/api/office/zurueckholen', { preHandler: e.nurAngemeldet }, async (req) => {
    const b = (req.body ?? {}) as { projekt?: string; pfad?: string; fassung?: string };
    const ordner = await ordnerFuer(req.benutzer!, b.projekt), pfad = dateipfad(b.pfad), fassung = String(b.fassung ?? '');
    if (!fassung || /[\\/]/.test(fassung)) throw new Dienstfehler('Fassung fehlt', 400);
    if (!(await darfSchreiben(req.benutzer!))) throw new Dienstfehler('Dazu fehlt dir das Recht', 403);
    if (nurLesen) return { testserver: true };
    const alt = await lesen(db, ordner, `${fassungsOrdner(pfad)}/${fassung}`);
    // der Stand davor wird selbst eine Fassung – so lässt sich auch das Zurückholen zurücknehmen
    await ersetzen(db, ordner, pfad, alt, (await eintrag(db, ordner, pfad)) ? fassungsZiel(pfad, req.benutzer!.name, new Date(), ' vor Zurückholen') : undefined);
    return { testserver: false };
  });

  // ---------- der Editor selbst: /office an den Container weiterreichen (Seiten und WebSocket) ----------
  const office: Office = { oeffnen, vorlagen: vorlagenListe, neu };
  if (!officeAn()) return office;
  const ziel = new URL(INTERN);
  app.addHook('onRequest', async (req, reply) => {
    if (req.url !== PFAD && !req.url.startsWith(`${PFAD}/`)) return;
    reply.hijack();
    const weiter = http.request({ host: ziel.hostname, port: ziel.port || 80, method: req.method, path: req.url,
      headers: { ...req.headers, 'x-forwarded-proto': req.protocol, 'x-forwarded-host': req.host } }, (antwort) => {
      reply.raw.writeHead(antwort.statusCode ?? 502, antwort.headers);
      antwort.pipe(reply.raw);
    });
    weiter.on('error', () => { if (!reply.raw.headersSent) reply.raw.writeHead(502); reply.raw.end(); });
    req.raw.pipe(weiter);
  });
  app.server.on('upgrade', (req, socket, kopf) => {
    if (!req.url?.startsWith(`${PFAD}/`)) return;
    const z = net.connect(Number(ziel.port || 80), ziel.hostname, () => {
      const zeilen = [`${req.method} ${req.url} HTTP/1.1`, ...Object.entries(req.headers).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map((x) => `${k}: ${x}`))];
      z.write(`${zeilen.join('\r\n')}\r\n\r\n`);
      if (kopf.length) z.write(kopf);
      z.pipe(socket); socket.pipe(z);
    });
    const zu = () => { z.destroy(); socket.destroy(); };
    z.on('error', zu); socket.on('error', zu);
  });
  return office;
}
