// Bauportal Office (wie bisher, 17.11.2026): Collabora Online im Container „office“ bearbeitet Dateien der Ablage.
//  – Der Editor läuft unter /office der eigenen Adresse: die App reicht Seiten und WebSocket an den Container weiter (kein
//    eigener Eintrag im Proxy nötig). Ohne OFFICE_INTERN_URL ist Office aus.
//  – WOPI: der Editor holt und speichert die Datei hier (/wopi/files/…), ohne Anmeldung, nur mit dem Schlüssel aus /api/office/oeffnen –
//    eine Datei, eine Person, ein Arbeitstag. Er sieht nie den Dateiserver und nie Zugangsdaten.
//  – Beim ersten Speichern einer Sitzung kommt die vorige Fassung nach „<Ordner>/_Fassungen/<Name>/…“ (zurückholbar).
//  – Testserver: die Ablage wird nur gelesen – der Editor zeigt die Datei nur an.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ABLAGE_ID } from '../module/verwaltung/beipackzettel';
import { FASSUNGEN, OFFICE_ENDUNGEN, OFFICE_NEU, ausDateiKennung, bearbeitbar, dateiKennung, discoveryLesen, editorAdresse, fassungsZiel, neuerName } from '../module/dateien/office';
import type { Benutzer } from './anmeldung';
import { Dienstfehler, dienst, geheimnisLesen, geheimnisSetzen, meldeDienstfehler, ordnerDesProjekts, projektordnerVon, sauber, zugang, type Eintrag } from './ablage';
import { darf, type Db } from './db';
import { BUERO_VORLAGEN, buerodatei } from './buerodatei';

import { endungVon } from '../kern/ablageordner';
import { istKennung } from '../kern/modell';

const INTERN = (process.env.OFFICE_INTERN_URL ?? '').replace(/\/$/, '');
const PFAD = '/office';
const WOPI = `${(process.env.OFFICE_WOPI_URL ?? 'http://app:8000').replace(/\/$/, '')}/wopi/files/`;
const DAUER = 10 * 3600;   // Sekunden, die ein Schlüssel gilt (ein Arbeitstag)
const GRENZE = 300 * 1024 * 1024;
export const officeAn = () => !!INTERN;

interface Schluessel { u: string; n: string; f: string; w: boolean; e: number; s: string; o: string }
const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

async function geheim(db: Db): Promise<Buffer> {
  let s = await geheimnisLesen(db, 'office.schluessel');
  if (!s) { await geheimnisSetzen(db, 'office.schluessel', randomBytes(32).toString('hex')); s = (await geheimnisLesen(db, 'office.schluessel'))!; }
  return Buffer.from(s);
}
async function schluessel(db: Db, wer: Benutzer, f: string, schreiben: boolean, herkunft: string): Promise<{ token: string; bis: number }> {
  const d: Schluessel = { u: wer.id, n: wer.name, f, w: schreiben, e: Math.floor(Date.now() / 1000) + DAUER, s: randomBytes(6).toString('hex'), o: herkunft };
  const roh = b64(JSON.stringify(d));
  return { token: `${roh}.${b64(createHmac('sha256', await geheim(db)).update(roh).digest())}`, bis: d.e * 1000 };
}
async function pruefen(db: Db, token: string, f: string): Promise<Schluessel | null> {
  const [roh, sig] = token.split('.');
  if (!roh || !sig) return null;
  const soll = Buffer.from(b64(createHmac('sha256', await geheim(db)).update(roh).digest())), ist = Buffer.from(sig);
  if (soll.length !== ist.length || !timingSafeEqual(soll, ist)) return null;
  try { const d = JSON.parse(Buffer.from(roh, 'base64url').toString()) as Schluessel; return d.f === f && d.e * 1000 > Date.now() ? d : null; } catch { return null; }
}

let disco: { zeit: number; x: ReturnType<typeof discoveryLesen> } = { zeit: 0, x: {} };
async function discovery() {
  if (Date.now() - disco.zeit < 3600_000 && Object.keys(disco.x).length) return disco.x;
  const r = await fetch(`${INTERN}${PFAD}/hosting/discovery`, { signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (!r?.ok) throw new Dienstfehler('Bauportal Office antwortet gerade nicht', 424);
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

export function officeRouten(app: FastifyInstance, e: { db: Db; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db } = e;
  const nurLesen = e.umgebung === 'test';
  const sitzungen = new Map<string, number>();   // erste Speicherung je Öffnen → eine Fassung (nicht je automatischem Speichern)
  const melde = meldeDienstfehler;
  const ordnerFuer = (wer: Benutzer, projekt: unknown) => projektordnerVon(db, wer, projekt);
  const darfSchreiben = (wer: Benutzer) => darf(db, wer, 'dokument', 'schreiben');
  const pfadVon = (p: unknown) => {
    const s = sauber(String(p ?? ''));
    if (!s || s.split('/').some((t) => t === '..' || t === '.')) throw new Dienstfehler('Datei fehlt', 400);
    return s;
  };
  const herkunft = (req: FastifyRequest) => `${req.protocol}://${req.host}`;

  app.get('/api/office/an', { preHandler: e.nurAngemeldet }, async () => ({ an: officeAn(), nurLesen }));

  // Schlüssel und Adresse für den Editor (GET ändert nichts; ohne Schreibrecht oder auf dem Testserver: nur ansehen)
  app.get('/api/office/oeffnen', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string };
    try {
      if (!officeAn()) throw new Dienstfehler('Bauportal Office ist nicht eingerichtet', 409);
      const pfad = pfadVon(q.pfad);
      if (!bearbeitbar(pfad)) throw new Dienstfehler('Diese Datei kann Bauportal Office nicht öffnen', 415);
      await ordnerFuer(req.benutzer!, q.projekt);
      const schreiben = !nurLesen && await darfSchreiben(req.benutzer!);
      const f = dateiKennung(String(q.projekt), pfad), s = await schluessel(db, req.benutzer!, f, schreiben, herkunft(req));
      return { url: editorAdresse(await discovery(), pfad, schreiben, herkunft(req), WOPI + f), token: s.token, ttl: s.bis, schreiben, herkunft: herkunft(req) };
    } catch (err) { return melde(reply, err); }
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
    try { return { ordner: o, liste: ((await (await dienst('/liste', { zugang: await zugang(db), pfad: o })).json()) as { eintraege: Eintrag[] }).eintraege.filter((x) => !x.ordner && bearbeitbar(x.name)) }; }
    catch (err) { if (err instanceof Dienstfehler && err.status === 404) return { ordner: o, liste: [] }; throw err; }
  };
  // dazu „Kopfbogen“ und „Geschäftsbrief“ aus dem Briefbogen des Büros (Verwaltung → Büro) – eine gleichnamige Datei im Ordner geht vor
  const bueroVorlagen = async (liste: Eintrag[]) => {
    const da = new Set((await db.query('select name from kern_buerodatei where name = any($1)', [BUERO_VORLAGEN.map((x) => x.datei)])).rows.map((x) => String(x.name)));
    return BUERO_VORLAGEN.filter((v) => da.has(v.datei) && !liste.some((x) => x.name === v.name)).map((v) => ({ name: v.name, art: 'docx' }));
  };
  app.get('/api/office/vorlagen', { preHandler: e.nurAngemeldet }, async (_req, reply) => {
    try { const v = await vorlagen(); return { ordner: v.ordner, vorlagen: [...await bueroVorlagen(v.liste), ...v.liste.map((x) => ({ name: x.name, art: OFFICE_ENDUNGEN[endungVon(x.name)] ?? '' }))] }; }
    catch (err) { return melde(reply, err); }
  });
  app.post('/api/office/neu', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const b = (req.body ?? {}) as { projekt?: string; ordner?: string; name?: string; art?: string; vorlage?: string };
    try {
      const ordner = await ordnerFuer(req.benutzer!, b.projekt);
      if (!(await darfSchreiben(req.benutzer!))) throw new Dienstfehler('Dazu fehlt dir das Recht', 403);
      const ziel = sauber(String(b.ordner ?? ''));
      if ([FASSUNGEN, '_Papierkorb'].includes(ziel.split('/')[0] ?? '')) throw new Dienstfehler('Bitte einen normalen Ordner wählen', 400);
      let daten: Buffer, art: string;
      if (b.vorlage) {
        const v = await vorlagen(), x = v.liste.find((y) => y.name === b.vorlage);
        const bv = x ? undefined : BUERO_VORLAGEN.find((y) => y.name === b.vorlage), bp = bv ? await buerodatei(db, bv.datei) : null;
        if (!x && !bp) throw new Dienstfehler('Diese Vorlage gibt es nicht mehr', 404);
        daten = bp ?? await lesen(db, v.ordner, x!.name); art = bp ? 'docx' : endungVon(x!.name);
      } else {
        art = OFFICE_NEU.some((x) => x.art === b.art) ? String(b.art) : 'docx';
        daten = Buffer.from(await (await dienst('/leer', { art })).arrayBuffer());
      }
      const name = neuerName(String(b.name ?? (b.vorlage ? b.vorlage.replace(/\.[^.]+$/, '') : '')), art);
      if (nurLesen) return { pfad: sauber(ziel, name), testserver: true };
      const r = (await (await dienst('/schreiben', { zugang: await zugang(db), pfad: sauber(ordner, ziel), name, inhalt: daten.toString('base64') })).json()) as { name: string };
      return { pfad: sauber(ziel, r.name), testserver: false };   // gleicher Name: die neue Datei bekommt „ (2)“ – überschrieben wird nie
    } catch (err) { return melde(reply, err); }
  });
  const fassungsOrdner = (pfad: string) => fassungsZiel(pfad, '', new Date()).ordner;
  app.get('/api/office/fassungen', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const q = req.query as { projekt?: string; pfad?: string };
    try {
      const ordner = await ordnerFuer(req.benutzer!, q.projekt), pfad = pfadVon(q.pfad);
      const l = ((await (await dienst('/liste', { zugang: await zugang(db), pfad: sauber(ordner, fassungsOrdner(pfad)) })).json()) as { eintraege: Eintrag[] }).eintraege;
      return { fassungen: l.filter((x) => !x.ordner && endungVon(x.name) === endungVon(pfad)).sort((a, b) => b.name.localeCompare(a.name)).slice(0, 50).map((x) => ({ name: x.name, groesse: x.groesse, geaendert: x.geaendert })) };
    } catch (err) { if (err instanceof Dienstfehler && err.status === 404) return { fassungen: [] }; return melde(reply, err); }
  });
  app.post('/api/office/zurueckholen', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    const b = (req.body ?? {}) as { projekt?: string; pfad?: string; fassung?: string };
    try {
      const ordner = await ordnerFuer(req.benutzer!, b.projekt), pfad = pfadVon(b.pfad), fassung = String(b.fassung ?? '');
      if (!fassung || /[\\/]/.test(fassung)) throw new Dienstfehler('Fassung fehlt', 400);
      if (!(await darfSchreiben(req.benutzer!))) throw new Dienstfehler('Dazu fehlt dir das Recht', 403);
      if (nurLesen) return { testserver: true };
      const alt = await lesen(db, ordner, `${fassungsOrdner(pfad)}/${fassung}`);
      // der Stand davor wird selbst eine Fassung – so lässt sich auch das Zurückholen zurücknehmen
      await ersetzen(db, ordner, pfad, alt, (await eintrag(db, ordner, pfad)) ? fassungsZiel(pfad, req.benutzer!.name, new Date(), ' vor Zurückholen') : undefined);
      return { testserver: false };
    } catch (err) { return melde(reply, err); }
  });

  // ---------- der Editor selbst: /office an den Container weiterreichen (Seiten und WebSocket) ----------
  if (!officeAn()) return;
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
}
