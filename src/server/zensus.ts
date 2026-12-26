// Die Umgebung eines Projekts aus dem Katalog „Zensus 2022“ (Entscheidung von Matthias, 26.12.2026): Der Katalog liegt nur am Server – ein Eintrag je
// Gitterzelle von 1 km. Ein Projekt bekommt den Auszug seiner Zelle ins Feld `umgebung` (Herkunft „aus dem Zensus 2022“), damit Gerät und Server
// dasselbe rechnen. Geholt wird er, wenn jemand das Gebäudewissen des Projekts öffnet und Anschrift oder Standort dazu noch keinen haben; hinaus geht
// dabei nur die Anschrift (wie beim Wetter). Was aus dem Auszug für ein Haus folgt, rechnet module/gebaeudewissen/haeufigkeiten.ts.
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Modulregister } from '../kern/modul';
import { umgebungFuer, umgebungLesen, umgebungText, zensusZelle } from '../kern/zensus';
import { SYSTEM, alsBenutzer, type Db } from './db';
import { Ablehnung, vorgangAusfuehren } from './protokoll';
import { standortVon, type Baustelle } from './wetter';

export const ZENSUS = 'zensus';   // Name des Nachschlags, Kennung des Katalogs und Herkunft des Auszugs
const LAND = 'DE';   // der Eintrag mit den Summen für ganz Deutschland

/** Der Auszug einer Zelle als Text fürs Projekt. Zählt die Zelle nichts (zu wenige Häuser, kein Wohngebäude), steht sie leer da – dann rechnet das
 *  Gebäudewissen wie ohne Umgebung. Null: Der Katalog ist nicht eingespielt. */
async function auszug(db: Db, zelle: string, fuer: string): Promise<string | null> {
  const zeilen = (await db.query("select werte->>'code' as code, werte->>'z' as z from kern_nachschlag where name = $1 and werte->>'code' = any($2::text[])", [ZENSUS, [zelle, LAND]])).rows as { code: string; z: string | null }[];
  const land = zeilen.find((x) => x.code === LAND)?.z;
  return land == null ? null : umgebungText(zelle, fuer, zeilen.find((x) => x.code === zelle)?.z ?? '', land);
}
const schreiben = (db: Db, register: Modulregister, projekt: string, text: string) =>
  vorgangAusfuehren(db, register, SYSTEM, [{ id: randomUUID(), objekt: 'projekt', art: 'aendern', objektId: projekt, herkunft: ZENSUS, werte: { umgebung: text } }]);

/** Nach einem neuen Katalog: Jeder Auszug wird aus seiner Zelle neu gelesen – die Zelle steht im Auszug, gesucht wird nichts. Gibt zurück, wie viele sich geändert haben. */
export async function umgebungenAuffrischen(db: Db, register: Modulregister): Promise<number> {
  const projekte = (await db.query("select id, umgebung from o_projekt where not geloescht and coalesce(umgebung, '') <> ''")).rows as { id: string; umgebung: string }[];
  let n = 0;
  for (const p of projekte) {
    const u = umgebungLesen(p.umgebung), neu = u ? await auszug(db, u.zelle, u.fuer) : null;
    if (neu != null && neu !== p.umgebung) { await schreiben(db, register, p.id, neu); n++; }
  }
  return n;
}

/** Die Umgebung der Baustelle holen, wenn zur Anschrift (oder zum Standort) des Projekts noch keine dasteht – für ein Projekt, das die Person sehen darf.
 *  `katalog: false`: Der Katalog ist nicht eingespielt. `grund`: warum es keine gibt (die Anschrift wurde nicht gefunden). */
export async function umgebungHolen(db: Db, register: Modulregister, wer: Parameters<typeof alsBenutzer>[1], projekt: string): Promise<{ geholt: boolean; katalog?: false; grund?: string }> {
  const p = await alsBenutzer(db, wer, async (c) => (await c.query('select strasse, plz, ort, lat, lon, umgebung from o_projekt where id = $1 and not geloescht', [projekt])).rows[0] as (Baustelle & { umgebung: string | null }) | undefined);
  if (!p) throw new Ablehnung('Das Projekt gibt es nicht');
  const fuer = umgebungFuer(p);
  if (!fuer || umgebungLesen(p.umgebung)?.fuer === fuer) return { geholt: false };
  if (!(await db.query("select 1 from kern_nachschlag where name = $1 and werte->>'code' = $2", [ZENSUS, LAND])).rows.length) return { geholt: false, katalog: false };
  // eine Anschrift, die der Suchdienst nicht kennt: Dann gibt es keine Umgebung – mit dem Grund, kein Fehler
  const ort = await standortVon(p, true).catch((x: unknown) => { if (x instanceof Ablehnung) return x.message; throw x; });
  if (typeof ort === 'string') return { geholt: false, grund: ort };
  const text = await auszug(db, zensusZelle(ort.lat, ort.lon), fuer);
  if (text == null) return { geholt: false, katalog: false };
  await schreiben(db, register, projekt, text);
  return { geholt: true };
}

export function zensusRouten(app: FastifyInstance, e: { db: Db; register: Modulregister; nurAngemeldet: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>; nachBefehlen: () => void }): void {
  app.post('/api/grundstueck/zensus', { preHandler: e.nurAngemeldet }, async (req) => {
    const r = await umgebungHolen(e.db, e.register, req.benutzer!, String(((req.body ?? {}) as { projekt?: unknown }).projekt ?? ''));
    if (r.geholt) e.nachBefehlen();
    return r;
  });
}
