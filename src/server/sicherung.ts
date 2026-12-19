// Datensicherung (wie bisher: Verwaltung → Datensicherung): Momentaufnahmen der Datenbank (pg_dump) – täglich um 2:30 Uhr von selbst,
// auf Knopfdruck zusätzlich; je Art bleiben die letzten 30. Gemacht werden sie im Container der Datenbank (gleiche Fassung von
// pg_dump wie der Server, siehe deploy/compose.template.yml) und liegen im Daten-Volume unter „sicherung“ – die App sieht sie unter
// /data/sicherung, listet sie, stößt eine an (Datei „.jetzt“) und gibt sie zum Herunterladen heraus. Nur Administrator:innen.
// Dateien der Ablage (Fotos, Pläne) liegen auf dem Dateiserver und sind nicht Teil der Datenbank.
// Stufe 2 (06.12.2026): jede neue Sicherung zusätzlich außer Haus – auf eine Freigabe eines anderen Dateiservers (leer: die der Ablage),
// über den Dateidienst als Strom; dort bleiben die letzten 14 (einstellbar). Der Testserver legt nichts ab (er liest die Ablage nur).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { nurAdmin, pruefeBereich } from './bereich';
import { Ablehnung } from './protokoll';
import type { Db } from './db';
import { Dienstfehler, dienst, geheimnisLesen, geheimnisSetzen, kennwortAus, zugang, type Zugang } from './ablage';
import { SICHERUNGSZIEL_ID } from '../module/verwaltung/beipackzettel';
import { KENNUNG } from '../kern/modell';
import { jsonAus } from '../kern/werttext';

export const ORDNER = () => join(process.env.DATEN_PFAD ?? '/data', 'sicherung');
/** auto: nachts · manuell: „Jetzt sichern“ · vor: vor dem Zurückspielen (wie bisher „vor-wiederherstellung“, die letzten 10 bleiben) */
export const NAME = /^bauportal-(\d{8})-(\d{6})-(auto|manuell|vor)\.dump$/;

export interface Sicherung { name: string; zeit: string; art: 'auto' | 'manuell' | 'vor'; groesse: number }
/** zurueck: Zurückspielen – wartet (Name, der Container der Datenbank holt es in der nächsten Minute ab), fertig (Name) oder Fehler */
export interface Zurueckspielen { wartet: string; fertig: string; fehler: string }
export interface Sicherungsstand { liste: Sicherung[]; wartet: boolean; fehler: string; ordner: boolean; zurueck: Zurueckspielen }

/** Was im Ordner liegt – neueste zuerst; halbe Dateien (.part) und Fremdes zählen nicht. */
export async function stand(ordner = ORDNER()): Promise<Sicherungsstand> {
  let namen: string[];
  try { namen = await readdir(ordner); } catch { return { liste: [], wartet: false, fehler: '', ordner: false, zurueck: { wartet: '', fertig: '', fehler: '' } }; }
  const liste: Sicherung[] = [];
  for (const n of namen) {
    const m = NAME.exec(n);
    if (!m) continue;
    const [, d, u, art] = m;
    liste.push({ name: n, art: art as Sicherung['art'], groesse: (await stat(join(ordner, n))).size,
      zeit: `${d!.slice(0, 4)}-${d!.slice(4, 6)}-${d!.slice(6)}T${u!.slice(0, 2)}:${u!.slice(2, 4)}:${u!.slice(4)}` });
  }
  const fehler = await readFile(join(ordner, '.fehler'), 'utf8').then((t) => t.trim().slice(0, 500), () => '');
  const lesen = (n: string) => readFile(join(ordner, n), 'utf8').then((t) => t.trim().slice(0, 500), () => '');
  const zurueck = { wartet: await lesen('.zurueck'), fertig: await lesen('.zurueck-ok'), fehler: await lesen('.zurueck-fehler') };
  return { liste: liste.sort((a, b) => b.zeit.localeCompare(a.zeit)), wartet: namen.includes('.jetzt'), fehler, ordner: true, zurueck };
}

export const ZIELORDNER = '_Bauportal Datensicherung';
export interface Aussen { an: boolean; name: string; zeit: string; fehler: string; ziel: string; testserver: boolean }

/** Wohin außer Haus (null: aus) – eigene Freigabe mit eigenem Kennwort, sonst die der Ablage. */
async function ziel(db: Db): Promise<{ z: Zugang; ordner: string; behalten: number; text: string } | null> {
  const w = (await db.query('select an, freigabe, ordner, benutzer, domaene, behalten from o_sicherungsziel where id = $1', [SICHERUNGSZIEL_ID])).rows[0] as
    { an: boolean | null; freigabe: string | null; ordner: string | null; benutzer: string | null; domaene: string | null; behalten: number | null } | undefined;
  if (!w?.an) return null;
  const z = w.freigabe?.trim() ? { freigabe: w.freigabe.trim(), benutzer: w.benutzer?.trim() ?? '', domaene: w.domaene?.trim() ?? '', kennwort: (await geheimnisLesen(db, 'sicherungsziel.kennwort')) ?? '' } : await zugang(db);
  const ordner = w.ordner?.trim() || ZIELORDNER;
  return { z, ordner, behalten: Math.max(3, Math.min(100, Number(w.behalten) || 14)), text: `${z.freigabe}\\${ordner.replace(/\//g, '\\')}` };
}

/** Der Ordner der ersten Ebene, den die Sicherung in der Ablage selbst belegt (null: aus oder eigene Freigabe). */
export async function ordnerInDerAblage(db: Db): Promise<string | null> {
  const w = (await db.query('select an, freigabe, ordner from o_sicherungsziel where id = $1', [SICHERUNGSZIEL_ID])).rows[0] as { an: boolean | null; freigabe: string | null; ordner: string | null } | undefined;
  if (!w?.an || w.freigabe?.trim()) return null;
  return (w.ordner?.trim() || ZIELORDNER).replace(/\\/g, '/').split('/').filter(Boolean)[0] ?? null;
}

/** Zuletzt hinausgegangen (außer Haus, OneDrive): Name, Zeit, Fehler – gemerkt unter kern_meta „sicherung.<ziel>“. */
export const zuletztHinaus = async (db: Db, ziel: 'aussen' | 'onedrive'): Promise<{ name: string; zeit: string; fehler: string }> => {
  const r = (await db.query('select wert from kern_meta where schluessel = $1', [`sicherung.${ziel}`])).rows[0] as { wert: string } | undefined;
  return { name: '', zeit: '', fehler: '', ...jsonAus<Record<string, string>>(r?.wert, {}) };
};
const lies = (db: Db) => zuletztHinaus(db, 'aussen');
/** Zeitpunkt einer Sicherung aus ihrem Namen (NAME: Datum und Uhrzeit). */
export const zeitAusName = (m: RegExpExecArray) => `${m[1]!.slice(0, 4)}-${m[1]!.slice(4, 6)}-${m[1]!.slice(6)}T${m[2]!.slice(0, 2)}:${m[2]!.slice(2, 4)}:${m[2]!.slice(4)}`;
const merke = (db: Db, w: { name: string; zeit: string; fehler: string }) =>
  db.query("insert into kern_meta values ('sicherung.aussen', $1) on conflict (schluessel) do update set wert = excluded.wert", [JSON.stringify(w)]);

/** Stand außer Haus; mit „neu“ die neueste Sicherung dort ablegen, wenn sie noch fehlt, mit „immer“ auf jeden Fall. */
export async function aussen(db: Db, umgebung: string, wie: 'lesen' | 'neu' | 'immer', ordner = ORDNER()): Promise<Aussen> {
  const testserver = umgebung === 'test', vorher = await lies(db);
  let zl: Awaited<ReturnType<typeof ziel>>;
  try { zl = await ziel(db); } catch (err) { return { an: true, ...vorher, fehler: (err as Error).message, ziel: '', testserver }; }
  if (!zl) return { an: false, ...vorher, ziel: '', testserver };
  const neueste = (await stand(ordner)).liste.find((x) => x.art !== 'vor');   // die vor dem Zurückspielen bleibt im Haus
  if (wie === 'lesen' || testserver) return { an: true, ...vorher, ziel: zl.text, testserver };
  let w = vorher;
  if (neueste && !(wie === 'neu' && vorher.name === neueste.name && !vorher.fehler)) {
    let fehler = '';
    try {
      const q = new URLSearchParams({ pfad: zl.ordner, name: neueste.name, behalten: String(zl.behalten) });
      const r = await fetch(`${process.env.DATEIDIENST_URL ?? 'http://dateidienst:8000'}/sicherung/ablegen?${q}`, {
        method: 'POST', duplex: 'half', body: Readable.toWeb(createReadStream(join(ordner, neueste.name))) as ReadableStream, signal: AbortSignal.timeout(3 * 3600_000),
        headers: { 'content-type': 'application/octet-stream', 'x-schluessel': process.env.DIENST_SCHLUESSEL ?? '', 'x-zugang': Buffer.from(JSON.stringify(zl.z)).toString('base64') },
      } as RequestInit);
      if (!r.ok) fehler = ((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? `Dateidienst meldet Fehler ${r.status}`;
    } catch (err) { fehler = `Der Dateidienst antwortet nicht (${(err as Error).message})`; }
    w = fehler ? { ...vorher, fehler } : { name: neueste.name, zeit: new Date().toISOString(), fehler: '' };
  }
  // wie bisher: eine Anleitung für den Ernstfall liegt daneben (einmal; wer sie dort ändert, behält seine Fassung)
  if (!w.fehler && !(await namenDort(zl, zl.ordner).catch(() => [LIESMICH])).includes(LIESMICH))
    await dienst('/schreiben', { zugang: zl.z, pfad: zl.ordner, name: LIESMICH, inhalt: Buffer.from(liesmich(zl.behalten), 'utf8').toString('base64') }).catch((err) => console.error('Datensicherung: LIESMICH nicht abgelegt:', (err as Error).message));
  // dazu die Dateien, die nur im Bauportal liegen – auch zwischen zwei Sicherungen
  try { await originaleAblegen(zl); if (w.fehler.startsWith(DATEIEN_FEHLER)) w = { ...w, fehler: '' }; }
  catch (err) { w = { ...w, fehler: w.fehler || `${DATEIEN_FEHLER}: ${(err as Error).message}` }; }
  if (JSON.stringify(w) !== JSON.stringify(vorher)) await merke(db, w);
  return { an: true, ...w, ziel: zl.text, testserver };
}
const DATEIEN_FEHLER = 'Dateien des Bauportals nicht abgelegt';
const LIESMICH = 'LIESMICH.txt';
const liesmich = (behalten: number) => `Bauportal – Datensicherung außer Haus\r
=====================================\r
\r
bauportal-JJJJMMTT-hhmmss-….dump   Momentaufnahmen der Datenbank (pg_dump, Format „custom“), die letzten ${behalten}\r
${DATEIEN}/          Dateien, die nur im Bauportal liegen (Projekte ohne Ordner auf dem Dateiserver), je Projekt\r
\r
Fotos, Pläne und Dokumente in den Projektordnern liegen auf dem Dateiserver selbst und sind hier nicht dabei.\r
\r
Nach einem Ausfall des Servers:\r
1. Bauportal neu installieren und als Administrator:in anmelden.\r
2. Verwaltung → Ablage: Zugang zum Dateiserver eintragen.\r
3. Verwaltung → Datensicherung → Außer Haus: dieses Ziel eintragen und einschalten (Kennwort der eigenen Freigabe, falls eine).\r
4. „Sicherungen außer Haus“ aufklappen und die gewünschte „Zurückspielen …“. Das Bauportal startet danach neu\r
   und holt die Dateien aus „${DATEIEN}“ von selbst zurück.\r
Ohne Bauportal: pg_restore --clean --if-exists --no-owner -d <Datenbank> <Datei>.dump\r
`;

// Dateien, die nur im Bauportal liegen (Projekte ohne Ordner auf dem Dateiserver, Daten-Volume „originale“) – wie bisher der Dateispeicher:
// außer Haus gespiegelt (nur dazu, nie gelöscht; die Namen sind eindeutig) und nach einem Ausfall oder Zurückspielen von dort zurückgeholt.
const DATEIEN = 'Dateien des Bauportals';
const ORIGINALE = () => join(process.env.DATEN_PFAD ?? '/data', 'originale');
const namenDort = async (zl: { z: Zugang }, pfad: string): Promise<string[]> => {
  try { return ((await (await dienst('/liste', { zugang: zl.z, pfad })).json()) as { eintraege: { name: string; ordner: boolean }[] }).eintraege.filter((x) => !x.ordner).map((x) => x.name); }
  catch (err) { if (err instanceof Dienstfehler && err.status === 404) return []; throw err; }
};
const namenHier = (pfad: string) => readdir(pfad).then((l) => l.filter((n) => !n.startsWith('.')), () => [] as string[]);
/** Was hier liegt und dort fehlt, außer Haus ablegen → Zahl der Dateien. */
export async function originaleAblegen(zl: { z: Zugang; ordner: string }): Promise<number> {
  let n = 0;
  for (const p of (await namenHier(ORIGINALE())).filter((x) => KENNUNG.test(x))) {
    const hier = await namenHier(join(ORIGINALE(), p));
    if (!hier.length) continue;
    const dort = new Set(await namenDort(zl, `${zl.ordner}/${DATEIEN}/${p}`));
    for (const d of hier.filter((x) => !dort.has(x))) {
      await dienst('/schreiben', { zugang: zl.z, pfad: `${zl.ordner}/${DATEIEN}/${p}`, name: d, inhalt: (await readFile(join(ORIGINALE(), p, d))).toString('base64') }, 300000);
      n++;
    }
  }
  return n;
}
/** Was außer Haus liegt und hier fehlt, zurückholen (z. B. nach einem neuen Server oder dem Zurückspielen) → Zahl der Dateien. */
export async function originaleHolen(zl: { z: Zugang; ordner: string }): Promise<number> {
  let n = 0;
  const r = await dienst('/liste', { zugang: zl.z, pfad: `${zl.ordner}/${DATEIEN}` }).catch((err) => { if (err instanceof Dienstfehler && err.status === 404) return null; throw err; });
  const projekte = r ? ((await r.json()) as { eintraege: { name: string; ordner: boolean }[] }).eintraege.filter((x) => x.ordner && KENNUNG.test(x.name)).map((x) => x.name) : [];
  for (const p of projekte) {
    const hier = new Set(await namenHier(join(ORIGINALE(), p)));
    for (const d of (await namenDort(zl, `${zl.ordner}/${DATEIEN}/${p}`)).filter((x) => !hier.has(x))) {
      const ziel_ = join(ORIGINALE(), p, d);
      await mkdir(join(ORIGINALE(), p), { recursive: true });
      const a = await dienst('/datei', { zugang: zl.z, pfad: `${zl.ordner}/${DATEIEN}/${p}/${d}` }, 600000);
      try { await pipeline(Readable.fromWeb(a.body as never), createWriteStream(`${ziel_}.part`)); await rename(`${ziel_}.part`, ziel_); }
      catch (err) { await rm(`${ziel_}.part`, { force: true }); throw err; }
      n++;
    }
  }
  return n;
}

/** Die Sicherungen außer Haus – neueste zuerst. */
export async function aussenListe(db: Db): Promise<Sicherung[]> {
  const zl = await ziel(db);
  if (!zl) throw new Ablehnung('Außer Haus ist aus');
  const r = (await (await dienst('/liste', { zugang: zl.z, pfad: zl.ordner })).json()) as { eintraege: { name: string; ordner: boolean; groesse: number; geaendert: string }[] };
  return r.eintraege.flatMap((x) => { const m = NAME.exec(x.name); return m && !x.ordner ? [{ name: x.name, art: m[3] as Sicherung['art'], groesse: x.groesse,
    zeit: zeitAusName(m) }] : []; })
    .sort((a, b) => b.zeit.localeCompare(a.zeit));
}
/** Eine Sicherung von außer Haus in den Ordner der Datensicherung holen (als Strom; halbe Dateien bleiben nicht liegen). */
async function vonAussenHolen(db: Db, name: string): Promise<void> {
  const ziel_ = join(ORDNER(), name);
  if (await stat(ziel_).then(() => true, () => false)) return;   // liegt schon im Haus
  const zl = await ziel(db);
  if (!zl) throw new Ablehnung('Außer Haus ist aus');
  const r = await dienst('/datei', { zugang: zl.z, pfad: `${zl.ordner}/${name}` }, 3 * 3600_000);
  try { await pipeline(Readable.fromWeb(r.body as never), createWriteStream(`${ziel_}.part`)); await rename(`${ziel_}.part`, ziel_); }
  catch (err) { await rm(`${ziel_}.part`, { force: true }); throw new Ablehnung(`Die Sicherung ließ sich nicht von außer Haus holen (${(err as Error).message})`); }
}
/** Nach dem Auftrag: ist die Sicherung zurückgespielt, startet der Server neu; ein Fehler steht in der Verwaltung. */
let wacht: ReturnType<typeof setInterval> | null = null;
function warteAufZurueck(name: string, ordner = ORDNER()): void {
  if (wacht) clearInterval(wacht);
  const bis = Date.now() + 6 * 3600_000;
  wacht = setInterval(() => void (async () => {
    const ok = await readFile(join(ordner, '.zurueck-ok'), 'utf8').then((t) => t.trim(), () => '');
    const fehler = await readFile(join(ordner, '.zurueck-fehler'), 'utf8').then(() => true, () => false);
    if (ok === name) { console.log(`Datensicherung: ${name} ist zurückgespielt – der Server startet neu`); process.exit(0); }
    if (fehler || Date.now() > bis) { clearInterval(wacht!); wacht = null; }
  })(), 3000);
}

export function sicherungRouten(app: FastifyInstance, e: { db: Db; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db } = e;
  // alle zehn Minuten: eine neue Sicherung (nachts oder von Hand) außer Haus ablegen, wenn das eingeschaltet ist
  let laeuft = false;
  const takt = setInterval(() => { if (laeuft) return; laeuft = true; void aussen(db, e.umgebung, 'neu').catch((err) => console.error('Datensicherung außer Haus:', (err as Error).message)).finally(() => { laeuft = false; }); }, 10 * 60_000);
  app.addHook('onClose', async () => { clearInterval(takt); if (wacht) clearInterval(wacht); });
  // beim Start (auch nach dem Zurückspielen oder auf einem neuen Server): fehlende Dateien des Bauportals von außer Haus zurückholen
  if (e.umgebung !== 'test') void ziel(db).then(async (zl) => { if (zl) { const n = await originaleHolen(zl); if (n) console.log(`Datensicherung: ${n} Dateien des Bauportals von außer Haus zurückgeholt`); } })
    .catch((err) => console.error('Datensicherung: Dateien des Bauportals nicht zurückgeholt:', (err as Error).message));
  // ein Zurückspielen, das schon vor dem Start des Servers wartete, weiter beobachten
  void stand().then((st) => { if (st.zurueck.wartet) warteAufZurueck(st.zurueck.wartet); });
  app.get('/api/sicherung/aussen', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return aussen(db, e.umgebung, 'lesen'); });
  app.post('/api/sicherung/aussen', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (laeuft) throw new Ablehnung('Die Sicherung wird gerade außer Haus abgelegt');
    laeuft = true;
    try { return await aussen(db, e.umgebung, 'immer'); } finally { laeuft = false; }
  });
  app.post('/api/sicherung/kennwort', { preHandler: e.nurAngemeldet }, async (req) => {
    await pruefeBereich(db, req, 'zugaenge', 'schreiben');
    await geheimnisSetzen(db, 'sicherungsziel.kennwort', kennwortAus(req.body));
    return { ok: true };
  });

  app.get('/api/sicherung', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return stand(); });

  app.post('/api/sicherung/jetzt', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (!(await stand()).ordner) throw new Ablehnung('Der Ordner der Datensicherung fehlt – der Container der Datenbank legt ihn beim Start an');
    await writeFile(join(ORDNER(), '.jetzt'), req.benutzer!.name ?? '');
    return stand();
  });

  // Zurückspielen (wie bisher aus der Verwaltung): der Container der Datenbank spielt die Sicherung ein (gleiche Fassung von pg_restore),
  // vorher macht er eine Sicherung „vor dem Zurückspielen“ und gibt der Datenbank danach eine neue Kennung – jedes Gerät lädt dann neu.
  // Ist es fertig, startet der Server neu (Docker startet ihn wieder), damit er alles aus der zurückgespielten Datenbank liest.
  app.post('/api/sicherung/zurueckspielen', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const b = (req.body ?? {}) as { name?: unknown; aussen?: unknown };
    const name = String(b.name ?? '');
    if (!NAME.test(name)) throw new Ablehnung('Diese Sicherung gibt es nicht');
    const st = await stand();
    if (!st.ordner) throw new Ablehnung('Der Ordner der Datensicherung fehlt – der Container der Datenbank legt ihn beim Start an');
    if (st.zurueck.wartet) throw new Ablehnung(`Es wird schon zurückgespielt: ${st.zurueck.wartet}`);
    if (b.aussen === true) await vonAussenHolen(db, name);
    else if (!st.liste.some((x) => x.name === name)) throw new Ablehnung('Diese Sicherung gibt es nicht');
    for (const n of ['.zurueck-ok', '.zurueck-fehler']) await rm(join(ORDNER(), n), { force: true });
    await writeFile(join(ORDNER(), '.zurueck'), name);
    console.log(`Datensicherung: ${req.benutzer!.name} spielt ${name} zurück`);
    warteAufZurueck(name);
    return stand();
  });
  // eine Sicherung löschen (wie bisher) – nicht die, die gerade zurückgespielt wird
  app.post('/api/sicherung/loeschen', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    const name = String((req.body as { name?: unknown } | null)?.name ?? '');
    const st = await stand();
    if (!NAME.test(name) || !st.liste.some((x) => x.name === name)) throw new Ablehnung('Diese Sicherung gibt es nicht');
    if (st.zurueck.wartet === name) throw new Ablehnung('Diese Sicherung wird gerade zurückgespielt');
    await rm(join(ORDNER(), name));
    console.log(`Datensicherung: ${req.benutzer!.name} löscht ${name}`);
    return stand();
  });
  // Sicherungen außer Haus zum Zurückspielen
  app.get('/api/sicherung/aussen/liste', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return { liste: await aussenListe(db) }; });

  app.get<{ Params: { name: string } }>('/api/sicherung/datei/:name', { preHandler: e.nurAngemeldet }, async (req, reply) => {
    nurAdmin(req);
    if (!NAME.test(req.params.name)) throw new Ablehnung('Diese Sicherung gibt es nicht');
    const pfad = join(ORDNER(), req.params.name);
    const s = await stat(pfad).catch(() => null);
    if (!s) throw new Ablehnung('Diese Sicherung gibt es nicht');
    return reply.header('content-type', 'application/octet-stream').header('content-length', s.size)
      .header('content-disposition', `attachment; filename="${req.params.name}"`).send(createReadStream(pfad));
  });
}
