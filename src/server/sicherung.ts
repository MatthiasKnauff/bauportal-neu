// Datensicherung (wie bisher: Verwaltung → Datensicherung): Momentaufnahmen der Datenbank (pg_dump) – täglich um 2:30 Uhr von selbst,
// auf Knopfdruck zusätzlich; je Art bleiben die letzten 30. Gemacht werden sie im Container der Datenbank (gleiche Fassung von
// pg_dump wie der Server, siehe deploy/compose.template.yml) und liegen im Daten-Volume unter „sicherung“ – die App sieht sie unter
// /data/sicherung, listet sie, stößt eine an (Datei „.jetzt“) und gibt sie zum Herunterladen heraus. Nur Administrator:innen.
// Dateien der Ablage (Fotos, Pläne) liegen auf dem Dateiserver und sind nicht Teil der Datenbank.
// Stufe 2 (06.12.2026): jede neue Sicherung zusätzlich außer Haus – auf eine Freigabe eines anderen Dateiservers (leer: die der Ablage),
// über den Dateidienst als Strom; dort bleiben die letzten 14 (einstellbar). Der Testserver legt nichts ab (er liest die Ablage nur).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { nurAdmin, pruefeBereich } from './bereich';
import { Ablehnung } from './protokoll';
import type { Db } from './db';
import { geheimnisLesen, geheimnisSetzen, zugang, type Zugang } from './ablage';
import { SICHERUNGSZIEL_ID } from '../module/verwaltung/beipackzettel';
import { Eingabefehler } from '../kern/modell';

export const ORDNER = () => join(process.env.DATEN_PFAD ?? '/data', 'sicherung');
export const NAME = /^bauportal-(\d{8})-(\d{6})-(auto|manuell)\.dump$/;

export interface Sicherung { name: string; zeit: string; art: 'auto' | 'manuell'; groesse: number }
export interface Sicherungsstand { liste: Sicherung[]; wartet: boolean; fehler: string; ordner: boolean }

/** Was im Ordner liegt – neueste zuerst; halbe Dateien (.part) und Fremdes zählen nicht. */
export async function stand(ordner = ORDNER()): Promise<Sicherungsstand> {
  let namen: string[];
  try { namen = await readdir(ordner); } catch { return { liste: [], wartet: false, fehler: '', ordner: false }; }
  const liste: Sicherung[] = [];
  for (const n of namen) {
    const m = NAME.exec(n);
    if (!m) continue;
    const [, d, u, art] = m;
    liste.push({ name: n, art: art as Sicherung['art'], groesse: (await stat(join(ordner, n))).size,
      zeit: `${d!.slice(0, 4)}-${d!.slice(4, 6)}-${d!.slice(6)}T${u!.slice(0, 2)}:${u!.slice(2, 4)}:${u!.slice(4)}` });
  }
  const fehler = await readFile(join(ordner, '.fehler'), 'utf8').then((t) => t.trim().slice(0, 500), () => '');
  return { liste: liste.sort((a, b) => b.zeit.localeCompare(a.zeit)), wartet: namen.includes('.jetzt'), fehler, ordner: true };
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

const lies = async (db: Db): Promise<{ name: string; zeit: string; fehler: string }> => {
  const r = (await db.query("select wert from kern_meta where schluessel = 'sicherung.aussen'")).rows[0] as { wert: string } | undefined;
  try { return { name: '', zeit: '', fehler: '', ...(r ? JSON.parse(r.wert) : {}) }; } catch { return { name: '', zeit: '', fehler: '' }; }
};
const merke = (db: Db, w: { name: string; zeit: string; fehler: string }) =>
  db.query("insert into kern_meta values ('sicherung.aussen', $1) on conflict (schluessel) do update set wert = excluded.wert", [JSON.stringify(w)]);

/** Stand außer Haus; mit „neu“ die neueste Sicherung dort ablegen, wenn sie noch fehlt, mit „immer“ auf jeden Fall. */
export async function aussen(db: Db, umgebung: string, wie: 'lesen' | 'neu' | 'immer', ordner = ORDNER()): Promise<Aussen> {
  const testserver = umgebung === 'test', vorher = await lies(db);
  let zl: Awaited<ReturnType<typeof ziel>>;
  try { zl = await ziel(db); } catch (err) { return { an: true, ...vorher, fehler: (err as Error).message, ziel: '', testserver }; }
  if (!zl) return { an: false, ...vorher, ziel: '', testserver };
  const neueste = (await stand(ordner)).liste[0];
  if (wie === 'lesen' || testserver || !neueste || (wie === 'neu' && vorher.name === neueste.name && !vorher.fehler)) return { an: true, ...vorher, ziel: zl.text, testserver };
  let fehler = '';
  try {
    const q = new URLSearchParams({ pfad: zl.ordner, name: neueste.name, behalten: String(zl.behalten) });
    const r = await fetch(`${process.env.DATEIDIENST_URL ?? 'http://dateidienst:8000'}/sicherung/ablegen?${q}`, {
      method: 'POST', duplex: 'half', body: Readable.toWeb(createReadStream(join(ordner, neueste.name))) as ReadableStream, signal: AbortSignal.timeout(3 * 3600_000),
      headers: { 'content-type': 'application/octet-stream', 'x-schluessel': process.env.DIENST_SCHLUESSEL ?? '', 'x-zugang': Buffer.from(JSON.stringify(zl.z)).toString('base64') },
    } as RequestInit);
    if (!r.ok) fehler = ((await r.json().catch(() => ({}))) as { fehler?: string }).fehler ?? `Dateidienst meldet Fehler ${r.status}`;
  } catch (err) { fehler = `Der Dateidienst antwortet nicht (${(err as Error).message})`; }
  const w = fehler ? { ...vorher, fehler } : { name: neueste.name, zeit: new Date().toISOString(), fehler: '' };
  await merke(db, w);
  return { an: true, ...w, ziel: zl.text, testserver };
}

export function sicherungRouten(app: FastifyInstance, e: { db: Db; umgebung: string; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
  const { db } = e;
  // alle zehn Minuten: eine neue Sicherung (nachts oder von Hand) außer Haus ablegen, wenn das eingeschaltet ist
  let laeuft = false;
  const takt = setInterval(() => { if (laeuft) return; laeuft = true; void aussen(db, e.umgebung, 'neu').catch((err) => console.error('Datensicherung außer Haus:', (err as Error).message)).finally(() => { laeuft = false; }); }, 10 * 60_000);
  app.addHook('onClose', async () => clearInterval(takt));
  app.get('/api/sicherung/aussen', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return aussen(db, e.umgebung, 'lesen'); });
  app.post('/api/sicherung/aussen', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (laeuft) throw new Ablehnung('Die Sicherung wird gerade außer Haus abgelegt');
    laeuft = true;
    try { return await aussen(db, e.umgebung, 'immer'); } finally { laeuft = false; }
  });
  app.post('/api/sicherung/kennwort', { preHandler: e.nurAngemeldet }, async (req) => {
    await pruefeBereich(db, req, 'zugaenge', 'schreiben');
    const k = (req.body as { kennwort?: unknown } | null)?.kennwort;
    if (typeof k !== 'string' || !k) throw new Eingabefehler({ kennwort: 'Bitte das Kennwort eintragen' });
    await geheimnisSetzen(db, 'sicherungsziel.kennwort', k);
    return { ok: true };
  });

  app.get('/api/sicherung', { preHandler: e.nurAngemeldet }, async (req) => { nurAdmin(req); return stand(); });

  app.post('/api/sicherung/jetzt', { preHandler: e.nurAngemeldet }, async (req) => {
    nurAdmin(req);
    if (!(await stand()).ordner) throw new Ablehnung('Der Ordner der Datensicherung fehlt – der Container der Datenbank legt ihn beim Start an');
    await writeFile(join(ORDNER(), '.jetzt'), req.benutzer!.name ?? '');
    return stand();
  });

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
