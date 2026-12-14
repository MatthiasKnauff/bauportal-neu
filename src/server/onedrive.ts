// Datensicherung auf OneDrive (Entscheidung 06.12.2026): jede neue Sicherung zusätzlich verschlüsselt in den OneDrive eines Kontos des Büros.
// Verschlüsselt wird beim Hochladen im Strom, im Format von OpenSSL (AES-256-CBC, Schlüssel per PBKDF2-SHA256) – so lässt sich eine Sicherung im
// Ernstfall auch ohne Bauportal mit „openssl enc -d“ entschlüsseln (Anleitung LIESMICH daneben). Das Kennwort steht verschlüsselt im Bauportal.
// Hochgeladen wird mit der App des Büros in Microsoft 365 als Anwendung (Anwendungsberechtigung „Files.ReadWrite.All“), in Stücken (Upload-Sitzung).
// Auf dem Testserver wird nichts hochgeladen.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { rename, rm, stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import type { Modulregister } from '../kern/modul';
import { SICHERUNG_ONEDRIVE_ID } from '../module/verwaltung/beipackzettel';
import type { Db } from './db';
import { geheimnisLesen, geheimnisSetzen, kennwortAus } from './ablage';
import { nurAdmin, pruefeBereich } from './bereich';
import { Ablehnung } from './protokoll';
import { Eingabefehler } from '../kern/modell';
import { graphToken } from './postfach';
import { NAME, ORDNER, stand } from './sicherung';
import { jsonAus } from '../kern/werttext';

export const GEHEIMNIS = 'sicherung.onedrive.kennwort';
const ITER = 600000, ENDUNG = '.enc', STUECK = 32 * 327680;   // Stücke von 10 MiB (Vielfaches von 320 KiB, wie Microsoft es verlangt)
const ORDNER_AB_WERK = 'Bauportal Datensicherung', LIESMICH = 'LIESMICH.txt';
const GRAPH = 'https://graph.microsoft.com/v1.0';

/** Größe der verschlüsselten Datei: „Salted__“ und Salz (16 Bytes), dann der Inhalt auf volle 16 Bytes aufgefüllt (immer mindestens ein Block) */
export const verschluesseltGroesse = (n: number) => 16 + (Math.floor(n / 16) + 1) * 16;
const schluessel = (kennwort: string, salz: Buffer) => { const k = pbkdf2Sync(kennwort, salz, ITER, 48, 'sha256'); return { key: k.subarray(0, 32), iv: k.subarray(32) }; };

/** Inhalt verschlüsselt, Stück für Stück (wie `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256`) */
export async function* verschluesseln(quelle: AsyncIterable<Buffer>, kennwort: string): AsyncGenerator<Buffer> {
  const salz = randomBytes(8), { key, iv } = schluessel(kennwort, salz), c = createCipheriv('aes-256-cbc', key, iv);
  yield Buffer.concat([Buffer.from('Salted__'), salz]);
  for await (const teil of quelle) { const x = c.update(teil); if (x.length) yield x; }
  yield c.final();
}
/** Gegenstück (Prüfung und Zurückholen) */
export function entschluesseln(daten: Buffer, kennwort: string): Buffer {
  if (daten.subarray(0, 8).toString('latin1') !== 'Salted__') throw new Error('Keine verschlüsselte Sicherung');
  const { key, iv } = schluessel(kennwort, daten.subarray(8, 16)), d = createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([d.update(daten.subarray(16)), d.final()]);
}

/** Entschlüsseln im Strom (Zurückholen großer Sicherungen). Ob das Kennwort passt, zeigt der Anfang: jede Sicherung ist ein
 *  pg_dump und beginnt mit „PGDMP“ – die Auffüllung am Ende passt bei einem falschen Kennwort ab und zu zufällig (etwa jedes 256. Mal),
 *  und bis dahin wäre schon Unsinn geschrieben. */
const KENNUNG = Buffer.from('PGDMP'), FALSCH = 'Das Kennwort passt nicht zu dieser Sicherung (oder sie ist beschädigt)';
export async function* entschluesselnStrom(quelle: AsyncIterable<Buffer>, kennwort: string): AsyncGenerator<Buffer> {
  let kopf = Buffer.alloc(0), d: ReturnType<typeof createDecipheriv> | null = null, anfang: Buffer | null = Buffer.alloc(0);
  // erst weitergeben, wenn der Anfang als pg_dump erkannt ist
  const weiter = function* (x: Buffer) {
    if (!anfang) { if (x.length) yield x; return; }
    anfang = Buffer.concat([anfang, x]);
    if (anfang.length < KENNUNG.length) return;
    if (!anfang.subarray(0, KENNUNG.length).equals(KENNUNG)) throw new Error(FALSCH);
    const alles = anfang; anfang = null; yield alles;
  };
  for await (const t of quelle) {
    if (d) { yield* weiter(d.update(t)); continue; }
    kopf = Buffer.concat([kopf, t]);
    if (kopf.length < 16) continue;
    if (kopf.subarray(0, 8).toString('latin1') !== 'Salted__') throw new Error('Keine verschlüsselte Sicherung');
    const { key, iv } = schluessel(kennwort, kopf.subarray(8, 16)); d = createDecipheriv('aes-256-cbc', key, iv);
    yield* weiter(d.update(kopf.subarray(16)));
  }
  if (!d) throw new Error('Keine verschlüsselte Sicherung');
  let ende: Buffer;
  try { ende = d.final(); } catch { throw new Error(FALSCH); }
  yield* weiter(ende);
  if (anfang) throw new Error(FALSCH);   // kürzer als die Kennung – kein pg_dump
}

/** In gleich große Stücke schneiden (das letzte kürzer) */
export async function* stuecke(quelle: AsyncIterable<Buffer>, groesse = STUECK): AsyncGenerator<Buffer> {
  let puffer: Buffer[] = [], n = 0;
  for await (const x of quelle) {
    puffer.push(x); n += x.length;
    while (n >= groesse) { const alles = Buffer.concat(puffer); yield alles.subarray(0, groesse); puffer = [alles.subarray(groesse)]; n -= groesse; }
  }
  if (n) yield Buffer.concat(puffer);
}

/** Die Upload-Sitzung Stück für Stück füllen (Content-Range je Stück, die Gesamtgröße steht vorher fest) */
export async function sitzungFuellen(url: string, quelle: AsyncIterable<Buffer>, gesamt: number, holen: typeof fetch = fetch, groesse = STUECK): Promise<void> {
  let ab = 0;
  for await (const teil of stuecke(quelle, groesse)) {
    const r = await holen(url, { method: 'PUT', body: new Uint8Array(teil), headers: { 'content-length': String(teil.length), 'content-range': `bytes ${ab}-${ab + teil.length - 1}/${gesamt}` } });
    if (![200, 201, 202].includes(r.status)) throw new Error(`OneDrive bricht das Hochladen ab (${r.status})`);
    ab += teil.length;
  }
  if (ab !== gesamt) throw new Error('Die Sicherung hat sich beim Hochladen geändert');
}

interface Ziel { konto: string; ordner: string; behalten: number }
async function ziel(db: Db): Promise<Ziel | null> {
  const w = (await db.query('select an, konto, ordner, behalten from o_sicherung_onedrive where id = $1', [SICHERUNG_ONEDRIVE_ID])).rows[0] as
    { an: boolean | null; konto: string | null; ordner: string | null; behalten: number | null } | undefined;
  if (!w?.an) return null;
  if (!w.konto?.trim()) throw new Error('Es fehlt das Konto, in dessen OneDrive die Sicherung soll');
  return { konto: w.konto.trim(), ordner: (w.ordner?.trim() || ORDNER_AB_WERK).replace(/^\/+|\/+$/g, ''), behalten: Math.max(3, Math.min(100, Number(w.behalten) || 14)) };
}
const pfadTeile = (p: string) => p.split('/').map(encodeURIComponent).join('/');

/** Mit der App des Büros bei Microsoft anmelden (als Anwendung) und Graph rufen; Fehler mit dem Hinweis auf die Berechtigung */
async function graph(db: Db, register: Modulregister, holen: typeof fetch) {
  const t = await graphToken(db, register, holen);
  return async (pfad: string, o: RequestInit = {}) => {
    const r = await holen(pfad.startsWith('http') ? pfad : GRAPH + pfad, { ...o, headers: { authorization: `Bearer ${t.access_token}`, ...(o.body && typeof o.body === 'string' ? { 'content-type': 'application/json' } : {}), ...(o.headers ?? {}) } });
    if (r.status === 403 || r.status === 401) throw new Error('Microsoft 365 lässt nicht in den OneDrive – die App des Büros braucht in Entra die Anwendungsberechtigung „Files.ReadWrite.All“ (mit Zustimmung des Administrators)');
    if (r.status === 404 && /\/users\//.test(pfad) && !/children/.test(pfad)) throw new Error('Das Konto oder sein OneDrive gibt es nicht');
    return r;
  };
}

/** Eine Datei verschlüsselt hochladen (Upload-Sitzung in Stücken), danach die ältesten über „behalten“ hinaus löschen. */
export async function hochladen(db: Db, register: Modulregister, z: Ziel, datei: string, groesse: number, kennwort: string, holen: typeof fetch = fetch): Promise<string> {
  const g = await graph(db, register, holen), name = datei.split('/').pop()! + ENDUNG, basis = `/users/${encodeURIComponent(z.konto)}/drive`;
  const s = await g(`${basis}/root:/${pfadTeile(`${z.ordner}/${name}`)}:/createUploadSession`, { method: 'POST', body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }) });
  const sj = await s.json().catch(() => ({})) as { uploadUrl?: string; error?: { message?: string } };
  if (!s.ok || !sj.uploadUrl) throw new Error(`OneDrive nimmt die Datei nicht an: ${sj.error?.message ?? s.status}`);
  await sitzungFuellen(sj.uploadUrl, verschluesseln(createReadStream(datei) as AsyncIterable<Buffer>, kennwort), verschluesseltGroesse(groesse), holen);
  // die ältesten löschen – nur verschlüsselte Sicherungen des Bauportals
  const l = await g(`${basis}/root:/${pfadTeile(z.ordner)}:/children?$select=id,name&$top=999`);
  const alle = ((await l.json().catch(() => ({}))) as { value?: { id: string; name: string }[] }).value ?? [];
  const unsere = alle.filter((x) => x.name.endsWith(ENDUNG) && NAME.test(x.name.slice(0, -ENDUNG.length)) && !x.name.includes('-vor.')).sort((a, b) => b.name.localeCompare(a.name));
  for (const x of unsere.slice(z.behalten)) await g(`${basis}/items/${x.id}`, { method: 'DELETE' });
  // wie außer Haus: eine Anleitung für den Ernstfall daneben (einmal)
  if (!alle.some((x) => x.name === LIESMICH)) await g(`${basis}/root:/${pfadTeile(`${z.ordner}/${LIESMICH}`)}:/content`, { method: 'PUT', body: liesmich(z.behalten), headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return name;
}

/** Die verschlüsselten Sicherungen auf OneDrive (neueste zuerst) – Namen ohne „.enc“, wie im Haus */
export async function onedriveListe(db: Db, register: Modulregister, holen: typeof fetch = fetch): Promise<{ name: string; art: string; groesse: number; zeit: string }[]> {
  const z = await ziel(db);
  if (!z) throw new Ablehnung('Auf OneDrive ist aus');
  const g = await graph(db, register, holen), r = await g(`/users/${encodeURIComponent(z.konto)}/drive/root:/${pfadTeile(z.ordner)}:/children?$select=name,size&$top=999`);
  if (r.status === 404) return [];
  const alle = ((await r.json().catch(() => ({}))) as { value?: { name: string; size: number }[] }).value ?? [];
  return alle.flatMap((x) => { const m = NAME.exec(x.name.endsWith(ENDUNG) ? x.name.slice(0, -ENDUNG.length) : ''); return m ? [{ name: x.name.slice(0, -ENDUNG.length), art: m[3]!, groesse: x.size,
    zeit: `${m[1]!.slice(0, 4)}-${m[1]!.slice(4, 6)}-${m[1]!.slice(6)}T${m[2]!.slice(0, 2)}:${m[2]!.slice(2, 4)}:${m[2]!.slice(4)}` }] : []; })
    .sort((a, b) => b.zeit.localeCompare(a.zeit));
}
/** Eine Sicherung von OneDrive holen und entschlüsselt in den Ordner der Datensicherung legen (halbe Dateien bleiben nicht liegen) */
export async function vonOnedriveHolen(db: Db, register: Modulregister, name: string, ordner = ORDNER(), holen: typeof fetch = fetch): Promise<void> {
  if (!NAME.test(name)) throw new Ablehnung('Diese Sicherung gibt es nicht');
  const ziel_ = join(ordner, name);
  if (await stat(ziel_).then(() => true, () => false)) return;   // liegt schon im Haus
  const z = await ziel(db), kennwort = await geheimnisLesen(db, GEHEIMNIS);
  if (!z) throw new Ablehnung('Auf OneDrive ist aus');
  if (!kennwort) throw new Ablehnung('Es fehlt das Kennwort zum Entschlüsseln');
  const g = await graph(db, register, holen), r = await g(`/users/${encodeURIComponent(z.konto)}/drive/root:/${pfadTeile(`${z.ordner}/${name}${ENDUNG}`)}:/content`);
  if (!r.ok || !r.body) throw new Ablehnung(`Die Sicherung ließ sich nicht von OneDrive holen (${r.status})`);
  try { await pipeline(Readable.from(entschluesselnStrom(Readable.fromWeb(r.body as never) as AsyncIterable<Buffer>, kennwort)), createWriteStream(`${ziel_}.part`)); await rename(`${ziel_}.part`, ziel_); }
  catch (err) { await rm(`${ziel_}.part`, { force: true }); throw new Ablehnung(`Die Sicherung ließ sich nicht von OneDrive holen: ${(err as Error).message}`); }
}

export const liesmich = (behalten: number) => `Bauportal – Datensicherung auf OneDrive\r
======================================\r
\r
bauportal-JJJJMMTT-hhmmss-….dump.enc   Momentaufnahmen der Datenbank, verschlüsselt (AES-256), die letzten ${behalten}\r
\r
Das Kennwort steht nur im Bauportal (Verwaltung → Datensicherung) und bei der Büroleitung – ohne es lässt sich nichts lesen.\r
\r
Nach einem Ausfall des Servers:\r
1. Die neueste Datei herunterladen.\r
2. Entschlüsseln (OpenSSL, unter Windows z. B. mit Git für Windows dabei):\r
   openssl enc -d -aes-256-cbc -pbkdf2 -iter ${ITER} -md sha256 -in bauportal-….dump.enc -out bauportal-….dump\r
3. Bauportal neu installieren, die .dump-Datei in den Ordner der Datensicherung legen und in der Verwaltung → Datensicherung zurückspielen.\r
`;

export interface Onedrive { an: boolean; name: string; zeit: string; fehler: string; ziel: string; kennwort: boolean; testserver: boolean }
const lies = async (db: Db): Promise<{ name: string; zeit: string; fehler: string }> => {
  const r = (await db.query("select wert from kern_meta where schluessel = 'sicherung.onedrive'")).rows[0] as { wert: string } | undefined;
  return { name: '', zeit: '', fehler: '', ...jsonAus<Record<string, string>>(r?.wert, {}) };
};
const merke = (db: Db, w: { name: string; zeit: string; fehler: string }) =>
  db.query("insert into kern_meta values ('sicherung.onedrive', $1) on conflict (schluessel) do update set wert = excluded.wert", [JSON.stringify(w)]);

/** Stand auf OneDrive; mit „neu“ die neueste Sicherung hochladen, wenn sie dort noch fehlt, mit „immer“ auf jeden Fall. */
export async function onedrive(db: Db, register: Modulregister, umgebung: string, wie: 'lesen' | 'neu' | 'immer', ordner = ORDNER(), holen: typeof fetch = fetch): Promise<Onedrive> {
  const testserver = umgebung === 'test', vorher = await lies(db), kennwort = await geheimnisLesen(db, GEHEIMNIS);
  let z: Ziel | null;
  try { z = await ziel(db); } catch (err) { return { an: true, ...vorher, fehler: (err as Error).message, ziel: '', kennwort: !!kennwort, testserver }; }
  if (!z) return { an: false, ...vorher, ziel: '', kennwort: !!kennwort, testserver };
  const text = `OneDrive von ${z.konto} › ${z.ordner}`;
  const neueste = (await stand(ordner)).liste.find((x) => x.art !== 'vor');
  if (wie === 'lesen' || testserver || !neueste || (wie === 'neu' && vorher.name === `${neueste.name}${ENDUNG}` && !vorher.fehler)) return { an: true, ...vorher, ziel: text, kennwort: !!kennwort, testserver };
  let w: { name: string; zeit: string; fehler: string };
  if (!kennwort) w = { ...vorher, fehler: 'Es fehlt das Kennwort zum Verschlüsseln (Verwaltung → Datensicherung → OneDrive)' };
  else {
    try { w = { name: await hochladen(db, register, z, join(ordner, neueste.name), neueste.groesse, kennwort, holen), zeit: new Date().toISOString(), fehler: '' }; }
    catch (err) { w = { ...vorher, fehler: (err as Error).message }; }
  }
  if (JSON.stringify(w) !== JSON.stringify(vorher)) await merke(db, w);
  return { an: true, ...w, ziel: text, kennwort: true, testserver };
}

export function onedriveRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db } = e;
  // alle zehn Minuten wie außer Haus: eine neue Sicherung (nachts oder von Hand) hochladen, wenn eingeschaltet
  let laeuft = false;
  const lauf = (wie: 'neu' | 'immer') => { laeuft = true; return onedrive(db, e.register, e.umgebung, wie).finally(() => { laeuft = false; }); };
  const takt = setInterval(() => { if (!laeuft) void lauf('neu').catch((err) => console.error('Datensicherung OneDrive:', (err as Error).message)); }, 10 * 60000);
  takt.unref();
  app.addHook('onClose', async () => { clearInterval(takt); });
  app.get('/api/sicherung/onedrive', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return onedrive(db, e.register, e.umgebung, 'lesen'); });
  app.post('/api/sicherung/onedrive', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (laeuft) throw new Ablehnung('Die Sicherung wird gerade auf OneDrive hochgeladen');
    return lauf('immer');
  });
  app.get('/api/sicherung/onedrive/liste', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return { liste: await onedriveListe(db, e.register) }; });
  // vor dem Zurückspielen: von OneDrive holen und entschlüsseln – zurückgespielt wird dann wie jede Sicherung im Haus
  app.post('/api/sicherung/onedrive/holen', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    await vonOnedriveHolen(db, e.register, String(((req.body ?? {}) as { name?: unknown }).name ?? ''));
    return { ok: true };
  });
  app.post('/api/sicherung/onedrive/kennwort', { preHandler: e.nurAngemeldet }, async (req) => {
    await pruefeBereich(db, req, 'zugaenge', 'schreiben');
    const k = kennwortAus(req.body);
    if (k.length < 12) throw new Eingabefehler({ kennwort: 'Bitte mindestens 12 Zeichen – ohne dieses Kennwort lässt sich die Sicherung nicht mehr lesen' });
    await geheimnisSetzen(db, GEHEIMNIS, k);
    return { ok: true };
  });
}
