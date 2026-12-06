// Skizzenstriche für Zugriffe von außen (Partnerportal, PDF-Editor): lesen mit dem Namen der Zeichnenden.
// Gelesen wird als System – wer zugreifen darf, hat vorher der Schlüssel im Link entschieden.
import type { FastifyReply } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { Modulregister } from '../kern/modul';
import { strichVonAussen } from '../kern/skizze';
import { bildPruefen } from './bild';
import type { Db } from './db';
import { werteAus } from './druck';

const SPALTEN = ['form', 'farbe', 'punkte', 'text', 'bild', 'anker', 'zeit'];

export interface StrichNachAussen { id: string; eigen: boolean; von: string | null; werte: Record<string, unknown> }

/** Alle Striche eines Ziels (älteste zuerst); eigen: ob der Strich zur Anfragenden gehört. */
export async function stricheAuf(db: Db, register: Modulregister, projekt: string, ziel: string, eigen: (w: Record<string, unknown>) => boolean): Promise<StrichNachAussen[]> {
  const m = register.modell('skizzenstrich')!;
  const zeilen = (await db.query(`select s.*, coalesce(b.name, f.name) as zeichner from o_skizzenstrich s
    left join o_benutzer b on b.id = s.von left join o_freigabe f on f.id = s.partner
    where s.projekt = $1 and s.ziel = $2 and not s.geloescht order by s.zeit, s.id`, [projekt, ziel])).rows;
  return zeilen.map((z) => {
    const w = werteAus(m, z);
    return { id: String(z.id), eigen: eigen(w), von: z.zeichner ? String(z.zeichner) : null, werte: Object.fromEntries(SPALTEN.map((k) => [k, w[k] ?? null])) };
  });
}

/** Ein Strich, wie er von außen kommt (PDF-Editor, Partnerportal): geprüft; Foto, Stempel oder Unterschrift kommen als PNG (Base64) mit
 *  und liegen wie eine Unterschrift in kern_bild. → die Werte des Strichs, oder null (lässt sich nicht speichern). */
export async function strichVonDraussen(db: Db, b: Record<string, unknown>, von: string): Promise<Record<string, unknown> | null> {
  const png = b.form === 'bild' ? bildPruefen(Buffer.from(String(b.png ?? ''), 'base64')) : null, bild = png ? randomUUID() : undefined;
  const st = strichVonAussen(b, bild);
  if (!st) return null;
  if (png) await db.query('insert into kern_bild (id, von, bild) values ($1, $2, $3)', [bild, von, png]);
  return st;
}

/** Ein Bild (Unterschrift, Stempel) auf einem Plan senden – nur, wenn ein Strich dieses Plans darauf zeigt. */
export async function bildAufPlan(db: Db, reply: FastifyReply, id: string, projekt: unknown, ziel: string): Promise<FastifyReply> {
  const r = (await db.query('select b.bild from kern_bild b where b.id = $1 and exists (select 1 from o_skizzenstrich s where s.bild = $1::text and s.projekt = $2 and s.ziel = $3 and not s.geloescht)', [id, projekt, ziel])).rows[0];
  if (!r) return reply.code(404).send();
  return reply.header('content-type', 'image/png').header('cache-control', 'no-store').header('x-content-type-options', 'nosniff').send(r.bild as Buffer);
}
