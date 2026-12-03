// Skizzenstriche für Zugriffe von außen (Partnerportal, PDF-Editor): lesen mit dem Namen der Zeichnenden.
// Gelesen wird als System – wer zugreifen darf, hat vorher der Schlüssel im Link entschieden.
import type { Modulregister } from '../kern/modul';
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
