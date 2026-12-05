// Bauantrag – amtliche Vordrucke (wie bisher): hochladen (das PDF kommt in den Datenordner des Bauportals, Name = Prüfsumme; der
// Dateidienst liest die Formularfelder), ansehen und ausgefüllt holen. Welche Werte in welches Feld kommen, rechnet der Browser
// (module/bauantrag/formular.ts) – er kennt Antrag, Projekt, Adressen und Büro; hier wird nur gefüllt. Der Testserver schreibt dabei
// nicht in die Ablage: die Vordrucke liegen im eigenen Datenordner.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Modulregister } from '../kern/modul';
import { KENNUNG } from '../kern/modell';
import { ERSATZ_NRW, QUELLE_NRW, anlagenLesen, fassungVon, nrRaten, ueberlageHtml, vordruckQuellen } from '../module/bauantrag/formular';
import { lookup } from 'node:dns/promises';
import { vorgangAusfuehren } from './protokoll';
import type { Befehl } from '../kern/befehl';
import { SYSTEM, alsBenutzer, darf as darfDas, type Db } from './db';
import { dienst, originalLesen, projektdateiLesen, meldeDienstfehler as fehler } from './ablage';
import { pdfAus, seiteBauen } from './druck';
import { Ablehnung, befehlAusfuehren, ALLES_GESEHEN } from './protokoll';
import { heuteIso } from '../kern/datum';
import { ausfertigungen } from '../module/bauantrag/anschreiben';

import { BAUANTRAG_EINSTELLUNG_ID } from '../module/bauantrag/beipackzettel';

const GRENZE = 40 * 1024 * 1024;
const ordner = () => path.join(process.env.DATEN_PFAD ?? '/data', 'vordrucke');
const datei = (sha: string) => path.join(ordner(), `${sha}.pdf`);
const SHA = /^[0-9a-f]{64}$/;

export function bauantragRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  /** Das PDF eines Vordrucks, den man sehen darf. */
  const vordruckLesen = async (req: FastifyRequest, id: string): Promise<{ pdf: Buffer; seiten: [number, number][] }> => {
    if (!KENNUNG.test(id)) throw new Ablehnung('Diesen Vordruck gibt es nicht');
    const r = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query('select datei, seiten from o_vordruck where id = $1 and not geloescht', [id])).rows[0] as { datei?: string; seiten?: string } | undefined);
    if (!r?.datei || !SHA.test(r.datei) || !existsSync(datei(r.datei))) throw new Ablehnung('Diesen Vordruck gibt es nicht');
    let seiten: [number, number][] = [];
    try { seiten = JSON.parse(r.seiten ?? '[]') as [number, number][]; } catch { /* ältere Einträge ohne Seitengrößen: A4 */ }
    return { pdf: readFileSync(datei(r.datei)), seiten };
  };
  const lies = async (req: FastifyRequest) => (await vordruckLesen(req, (req.params as { id: string }).id)).pdf;
  /** Ausgefüllt: Formularfelder setzen und platzierte Werte eindrucken (Seite für Seite darübergelegt). */
  const ausgefuellt = async (req: FastifyRequest, id: string, roh: { werte?: Record<string, unknown>; stempel?: unknown[] }): Promise<Buffer> => {
    const v = await vordruckLesen(req, id);
    const werte = Object.fromEntries(Object.entries(roh.werte ?? {}).filter(([k, w]) => k.length < 300 && (typeof w === 'boolean' || typeof w === 'string')).map(([k, w]) => [k, typeof w === 'string' ? w.slice(0, 4000) : w]));
    const stempel = (Array.isArray(roh.stempel) ? roh.stempel : []).slice(0, 400).flatMap((x) => {
      const s = x as { seite?: unknown; x?: unknown; y?: unknown; text?: unknown; groesse?: unknown };
      const n = Number(s.seite), px = Number(s.x), py = Number(s.y), g = Number(s.groesse);
      return Number.isInteger(n) && n > 0 && px >= 0 && px <= 1 && py >= 0 && py <= 1 && typeof s.text === 'string' && s.text ? [{ seite: n, x: px, y: py, text: s.text.slice(0, 300), groesse: g >= 5 && g <= 30 ? g : 10 }] : [];
    });
    const ueberlagen = stempel.length ? (await pdfAus(ueberlageHtml(v.seiten, stempel))).toString('base64') : undefined;
    return Buffer.from(await (await dienst('/formular/fuellen', { inhalt: v.pdf.toString('base64'), werte, ueberlagen }, 120000)).arrayBuffer());
  };

  /** Vordruck hochladen: ablegen, Felder lesen, Eintrag anlegen (als Befehl, wie jede Änderung). */
  app.post('/api/vordruck', { preHandler: e.nurAngemeldet, bodyLimit: 60 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { name?: string; inhalt?: string; land?: string; id?: string };
    const daten = Buffer.from(String(b.inhalt ?? ''), 'base64'), name = String(b.name ?? '').slice(0, 200);
    if (!daten.length || daten.length > GRENZE) return reply.code(400).send({ fehler: 'Die Datei fehlt oder ist größer als 40 MB' });
    if (daten.subarray(0, 4).toString() !== '%PDF') return reply.code(415).send({ fehler: 'Ein Vordruck muss ein PDF sein' });
    const id = b.id && KENNUNG.test(b.id) ? b.id : randomUUID();
    const darf = await darfDas(e.db, req.benutzer!, 'vordruck', 'schreiben');
    if (!darf) throw new Ablehnung('Dazu fehlt dir das Recht');
    let felder: unknown[], seiten: unknown[];
    try { ({ felder, seiten } = (await (await dienst('/formular/felder', { inhalt: daten.toString('base64') }, 120000)).json()) as { felder: unknown[]; seiten: unknown[] }); }
    catch (err) { return fehler(reply, err); }
    const sha = createHash('sha256').update(daten).digest('hex');
    mkdirSync(ordner(), { recursive: true });
    if (!existsSync(datei(sha))) writeFileSync(datei(sha), daten);
    const titel = name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim() || 'Vordruck';
    await befehlAusfuehren(e.db, e.register, req.benutzer!, { id: randomUUID(), gesehen: ALLES_GESEHEN, objekt: 'vordruck', art: 'anlegen', objektId: id,
      werte: { land: String(b.land ?? '') || null, nr: nrRaten(name), titel: titel.slice(0, 200), dateiname: name, datei: sha, felder: JSON.stringify(felder), seiten: JSON.stringify(seiten), fassung: heuteIso() } });
    e.nachBefehlen();
    return { id, felder: felder.length };
  });

  /** Der leere Vordruck. */
  app.get('/api/vordruck/:id', { preHandler: e.nurAngemeldet }, async (req, reply) =>
    reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store').send(await lies(req)));

  /** Die Felder des Vordrucks mit ihrer Lage auf dem Blatt – für „Im PDF ausfüllen“ (wie bisher), aus der Datei gelesen. */
  app.get('/api/vordruck/:id/felder', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    try { return await (await dienst('/formular/felder', { inhalt: (await lies(req)).toString('base64') }, 120000)).json(); }
    catch (err) { return fehler(reply, err); }
  });

  /** Ausgefüllt: die Werte je Feld und die platzierten Texte kommen aus dem Browser (module/bauantrag/formular.ts). */
  app.post('/api/vordruck/:id/ausfuellen', { preHandler: e.nurAngemeldet, bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    try {
      const pdf = await ausgefuellt(req, (req.params as { id: string }).id, (req.body ?? {}) as { werte?: Record<string, unknown>; stempel?: unknown[] });
      return reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store').send(pdf);
    } catch (err) { return fehler(reply, err); }
  });

  /** Antragspaket als ein PDF (wie bisher): Anschreiben mit Anlagenliste (Druckwerk), die ausgefüllten Vordrucke, die Bauvorlagen aus dem
   *  Projektordner (PDFs). Ohne Aufdruck „Entwurf“: gedruckt wird vor dem Einreichen – das Paket ist das, was eingereicht wird. Abgelegt wird nichts. */
  app.post('/api/bauantrag/paket', { preHandler: e.nurAngemeldet, bodyLimit: 4 * 1024 * 1024 }, async (req, reply) => {
    const b = (req.body ?? {}) as { antrag?: string; vordrucke?: { id: string; werte?: Record<string, unknown>; stempel?: unknown[] }[]; dateien?: string[]; dokumente?: string[]; bauherrschaft?: boolean; hintereinander?: boolean };
    if (!b.antrag || !KENNUNG.test(b.antrag)) throw new Ablehnung('Antrag fehlt');
    try {
      const a = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query('select projekt, ausfertigungen, ohne_bh_anschreiben from o_bauantrag where id = $1 and not geloescht', [b.antrag])).rows[0] as { projekt?: string; ausfertigungen?: number | null; ohne_bh_anschreiben?: boolean | null } | undefined);
      if (!a?.projekt) throw new Ablehnung('Diesen Antrag gibt es nicht');
      const teile: Buffer[] = [await pdfAus((await seiteBauen(e.db, e.register, req.benutzer!, 'bauantrag.anschreiben', b.antrag)).html)];
      for (const v of (b.vordrucke ?? []).slice(0, 30)) {
        try { teile.push(await ausgefuellt(req, v.id, v)); } catch (err) { if (!(err instanceof Ablehnung)) throw err; }
      }
      const fehlen: string[] = [];
      for (const pfad of [...new Set(b.dateien ?? [])].slice(0, 60)) {   // dieselbe Datei nie doppelt (auch wenn sie zu zwei Bauvorlagen gehört)
        if (!/\.pdf$/i.test(pfad)) { fehlen.push(pfad); continue; }
        try { teile.push(await projektdateiLesen(e.db, req.benutzer!, a.projekt, pfad)); } catch { fehlen.push(pfad); }
      }
      // eigene Unterlagen (Dokumente am Antrag) – wo immer ihr Original liegt (Projektordner oder Speicher des Bauportals)
      for (const id of [...new Set((b.dokumente ?? []).filter((x) => KENNUNG.test(x)))].slice(0, 30)) {
        const d = await alsBenutzer(e.db, req.benutzer!, async (c) => (await c.query("select d.projekt, d.ort, d.pfad, d.name, p.nummer, p.ordner from o_dokument d join o_projekt p on p.id = d.projekt where d.id = $1 and not d.geloescht and d.bezug_objekt = 'bauantrag' and d.bezug = $2", [id, b.antrag])).rows[0] as
          { projekt: string; ort: string; pfad: string; name: string; nummer: string | null; ordner: string | null } | undefined);
        if (!d || !/\.pdf$/i.test(d.name)) { if (d) fehlen.push(d.name); continue; }
        try { const teil: Buffer[] = []; for await (const x of await originalLesen(e.db, { projekt: d.projekt, projektdaten: d, ort: d.ort, pfad: d.pfad })) teil.push(Buffer.from(x as Uint8Array)); teile.push(Buffer.concat(teil)); }
        catch { fehlen.push(d.name); }
      }
      // Ausfertigungen (wie bisher): auf Wunsch alle hintereinander, jede mit ihrem Vermerk; das Anschreiben an die Bauherrschaft einmal vorne
      const A = ausfertigungen(a), mitBh = A.bauherrschaft && b.bauherrschaft !== false, mehrere = !!b.hintereinander && A.insgesamt > 1;
      const kopien = mehrere ? await Promise.all(Array.from({ length: A.insgesamt }, async (_x, i) => (await pdfAus(vermerk(`Ausfertigung ${i + 1} von ${A.insgesamt}`))).toString('base64'))) : undefined;
      let r = await dienst('/pdf/zusammen', { teile: teile.map((t) => t.toString('base64')), kopien }, 300000);
      if (mitBh) {
        const vorne = await pdfAus((await seiteBauen(e.db, e.register, req.benutzer!, 'bauantrag.anschreiben_bh', b.antrag)).html);
        r = await dienst('/pdf/zusammen', { teile: [vorne.toString('base64'), Buffer.from(await r.arrayBuffer()).toString('base64')] }, 300000);
      }
      return reply.header('content-type', 'application/pdf').header('x-content-type-options', 'nosniff').header('cache-control', 'private, no-store')
        .header('x-fehlt', encodeURIComponent(fehlen.map((f) => f.split('/').pop()).join(', '))).send(Buffer.from(await r.arrayBuffer()));
    } catch (err) { return fehler(reply, err); }
  });
}

/** Vermerk oben rechts auf der ersten Seite einer Ausfertigung – eine A4-Seite ohne Hintergrund. */
const vermerk = (text: string) => `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:A4;margin:0}html,body{margin:0;height:297mm;width:210mm;background:transparent}
div{position:absolute;top:8mm;right:14mm;font:700 10pt Arial,sans-serif;color:#262626}</style></head><body><div>${text}</div></body></html>`;

// ---------- Vordrucke aus dem Netz (GO 30.11.2026, wie bisher): NRW täglich von der AKNW-Seite ----------
/** Nur https und nichts im eigenen Netz – der Server ruft die Seite ab, er darf dabei nichts Internes erreichbar machen. */
async function sicher(url: string): Promise<void> {
  const u = new URL(url);
  if (u.protocol !== 'https:') throw new Error('nur https');
  for (const a of await lookup(u.hostname, { all: true })) {
    const ip = a.address;
    if (/^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(ip) || ip === '::1' || /^f[cd]|^fe80/i.test(ip)) throw new Error('Adresse im eigenen Netz');
  }
}
async function laden(url: string, grenze: number, holen: typeof fetch, pruefen = true): Promise<{ url: string; daten: Buffer }> {
  // Weiterleitungen selbst folgen: jede Zwischenadresse wird geprüft (die Adresse der Seite ist im Büro einstellbar)
  let r: Response;
  for (let n = 0; ; n++) {
    if (pruefen) await sicher(url);
    r = await holen(url, { headers: { 'user-agent': 'Bauportal/1.0 (Formularpruefung)' }, signal: AbortSignal.timeout(30000), redirect: 'manual' });
    const weiter = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null;
    if (!weiter) break;
    if (n >= 5) throw new Error('zu viele Weiterleitungen');
    url = new URL(weiter, url).toString();
  }
  if (!r.ok) throw new Error(`Fehler ${r.status}`);
  const daten = Buffer.from(await r.arrayBuffer());
  if (daten.length > grenze) throw new Error('Datei zu groß');
  return { url: r.url || url, daten };
}
const isoFassung = (f: string): string => { let m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(f); if (m) return `${m[3]}-${m[2]}-${m[1]}`; m = /^(\d{2})\/(\d{4})$/.exec(f); return m ? `${m[2]}-${m[1]}-01` : ''; };

export interface Abgleich { neu: string[]; geaendert: string[]; entfallen: string[]; fehler: string }
/** Je Bundesland mit einer Seite (Einstellung, NRW ab Werk die Architektenkammer): lesen, mit dem Bestand abgleichen, neue oder geänderte
 *  Vordrucke holen. Erster Abgleich eines Landes: alles gilt als aktuell (keine Flut). */
export async function vordruckeAbgleichen(db: Db, register: Modulregister, holen: typeof fetch = fetch, pruefen = true): Promise<Abgleich> {
  const e = (await db.query('select vordrucke_quellen, vordrucke_quelle from o_bauantrag_einstellung where id = $1', [BAUANTRAG_EINSTELLUNG_ID])).rows[0];
  const quellen = vordruckQuellen(e?.vordrucke_quellen, e?.vordrucke_quelle), erg: Abgleich = { neu: [], geaendert: [], entfallen: [], fehler: '' };
  for (const [land, quelle] of quellen) {
    const x = await landAbgleichen(db, register, land, quelle, holen, pruefen);
    erg.neu.push(...x.neu); erg.geaendert.push(...x.geaendert); erg.entfallen.push(...x.entfallen);
    if (x.fehler) erg.fehler = `${erg.fehler}${erg.fehler ? ' · ' : ''}${quellen.size > 1 ? `${land}: ` : ''}${x.fehler}`.slice(0, 600);
  }
  return erg;
}

async function landAbgleichen(db: Db, register: Modulregister, land: string, quelle: string, holen: typeof fetch, pruefen: boolean): Promise<Abgleich> {
  const erg: Abgleich = { neu: [], geaendert: [], entfallen: [], fehler: '' };
  const alt = (await db.query("select id, schluessel, url, datei, abgleich, nr, titel from o_vordruck where land = $1 and coalesce(url, '') <> '' and not geloescht", [land])).rows as { id: string; schluessel: string; url: string; datei: string; abgleich: string; nr: string; titel: string }[];
  let A: ReturnType<typeof anlagenLesen> = [], seite = '', ziel = quelle;
  try {
    let s = await laden(quelle, 3 * 1024 * 1024, holen, pruefen); seite = s.daten.toString('utf8'); ziel = s.url; A = anlagenLesen(seite, ziel);
    if (A.filter((a) => a.nr).length < 3 && quelle === QUELLE_NRW) { s = await laden(ERSATZ_NRW, 3 * 1024 * 1024, holen, pruefen); seite = s.daten.toString('utf8'); ziel = s.url; A = anlagenLesen(seite, ziel); }
  } catch (e) { erg.fehler = `Seite nicht erreichbar: ${(e as Error).message}`.slice(0, 300); return erg; }
  if (!A.length) { erg.fehler = 'Auf der Seite wurden keine Vordrucke (PDF) gefunden.'; return erg; }
  if (alt.length >= 4 && A.length < alt.length / 2) { erg.fehler = `Auf der Seite stehen nur noch ${A.length} statt bisher ${alt.length} Vordrucke – die Seite wurde wohl umgebaut.`; return erg; }
  const erst = !alt.length, fassung = isoFassung(fassungVon(ziel, seite)) || heuteIso();
  const befehle: Befehl[] = [];
  for (const a of A) {
    const x = alt.find((y) => y.schluessel === a.schluessel);
    if (x && x.url === a.url && x.datei) continue;   // unverändert
    let pdf: Buffer;
    try { pdf = (await laden(a.url, 15 * 1024 * 1024, holen, pruefen)).daten; } catch (e) { erg.fehler = `${erg.fehler} ${a.nr || a.titel}: ${(e as Error).message}`.slice(0, 300); continue; }
    if (pdf.subarray(0, 4).toString() !== '%PDF') continue;
    const sha = createHash('sha256').update(pdf).digest('hex');
    if (x && x.datei === sha) continue;
    let felder: unknown[] = [], seiten: unknown[] = [];
    try { ({ felder, seiten } = (await (await dienst('/formular/felder', { inhalt: pdf.toString('base64') }, 120000)).json()) as { felder: unknown[]; seiten: unknown[] }); } catch { /* ohne Felder: platzieren */ }
    mkdirSync(ordner(), { recursive: true });
    if (!existsSync(datei(sha))) writeFileSync(datei(sha), pdf);
    const werte = { land, nr: a.nr || nrRaten(a.titel, a.url), titel: a.titel.slice(0, 200), url: a.url, schluessel: a.schluessel, dateiname: a.url.split('/').pop()!.slice(0, 200),
      datei: sha, felder: JSON.stringify(felder), seiten: JSON.stringify(seiten), fassung };
    if (!x) { befehle.push({ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'vordrucke', objekt: 'vordruck', art: 'anlegen', objektId: randomUUID(), werte: { ...werte, abgleich: erst ? 'aktuell' : 'neu' } }); if (!erst) erg.neu.push(a.nr || a.titel); }
    else { befehle.push({ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'vordrucke', objekt: 'vordruck', art: 'aendern', objektId: x.id, werte: { ...werte, abgleich: x.abgleich === 'neu' ? 'neu' : 'geaendert' } }); erg.geaendert.push(a.nr || a.titel); }
  }
  for (const x of alt) if (!A.some((a) => a.schluessel === x.schluessel) && x.abgleich !== 'entfallen') {
    befehle.push({ id: randomUUID(), gesehen: ALLES_GESEHEN, herkunft: 'vordrucke', objekt: 'vordruck', art: 'aendern', objektId: x.id, werte: { abgleich: 'entfallen' } });
    erg.entfallen.push(x.nr || x.titel);
  }
  if (befehle.length) await vorgangAusfuehren(db, register, SYSTEM, befehle);
  return erg;
}

export function vordruckAbgleichRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  let laeuft = false, zuletzt = '';
  const lauf = async () => { if (laeuft) return null; laeuft = true; try { const r = await vordruckeAbgleichen(e.db, e.register); if (r.neu.length || r.geaendert.length || r.entfallen.length) e.nachBefehlen(); return r; } finally { laeuft = false; } };
  app.post('/api/vordruck/abgleichen', { preHandler: e.nurAngemeldet }, async (req) => {
    const darf = await darfDas(e.db, req.benutzer!, 'vordruck', 'schreiben');
    if (!darf) throw new Ablehnung('Dazu fehlt dir das Recht');
    return (await lauf()) ?? { neu: [], geaendert: [], entfallen: [], fehler: 'Der Abgleich läuft gerade' };
  });
  // täglich um 5 Uhr (Berlin) – einmal am Tag
  const takt = setInterval(() => {
    const jetzt = new Date().toLocaleString('sv', { timeZone: 'Europe/Berlin' }), tag = jetzt.slice(0, 10);
    if (jetzt.slice(11, 13) !== '05' || zuletzt === tag) return;
    zuletzt = tag;
    void lauf().catch((err) => console.error('Vordrucke:', err));
  }, 10 * 60000);
  takt.unref();
  app.addHook('onClose', async () => { clearInterval(takt); });
}
