// Datensicherung (wie bisher: Verwaltung → Datensicherung): Momentaufnahmen der Datenbank (pg_dump) – täglich um 2:30 Uhr von selbst,
// auf Knopfdruck zusätzlich; je Art bleiben die letzten 30. Gemacht werden sie im Container der Datenbank (gleiche Fassung von
// pg_dump wie der Server, siehe deploy/compose.template.yml) und liegen im Daten-Volume unter „sicherung“ – die App sieht sie unter
// /data/sicherung, listet sie, stößt eine an (Datei „.jetzt“) und gibt sie zum Herunterladen heraus. Nur Administrator:innen.
// Dateien der Ablage (Fotos, Pläne) liegen auf dem Dateiserver und sind nicht Teil der Datenbank.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { createReadStream } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nurAdmin } from './bereich';
import { Ablehnung } from './protokoll';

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

export function sicherungRouten(app: FastifyInstance, e: { nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> }): void {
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
