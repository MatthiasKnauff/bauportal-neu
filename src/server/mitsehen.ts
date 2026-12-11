// Live-Mitsehen beim Online-Angebot (Wunsch 11.12.2026, ohne Code und ohne Schalter): Solange im Büro jemand den Preisspiegel eines LVs offen
// hat, meldet die Oberfläche das alle paar Sekunden. Die Bieter:innen sehen dann einen blinkenden Rahmen mit Hinweis, und ihre Eingaben
// gehen sofort ans Büro (ohne Skript bleibt alles wie gehabt: speichern per Knopf). Bei öffentlichen Ausschreibungen nie vor der Eröffnung.
// Der Stand liegt nur im Speicher des Servers, der die Partnerseiten zeigt – nach 20 Sekunden ohne Meldung ist er vorbei.
import type { Modulregister } from '../kern/modul';
import { heuteBerlin } from '../kern/datum';
import type { Db } from './db';
import { lvEinstellung } from './partnerangebot';

const DAUER = 20_000;
const bis = new Map<string, number>();   // Freigabe → bis wann
export function mitsehenSetzen(ids: string[]): void { const t = Date.now() + DAUER; for (const id of ids) bis.set(id, t); for (const [k, v] of bis) if (v < Date.now()) bis.delete(k); }
export const siehtMit = (freigabe: string): boolean => (bis.get(freigabe) ?? 0) > Date.now();

/** Die Online-Angebote eines LVs, bei denen das Büro mitsehen darf – gesperrt: öffentliche Ausschreibung vor der Eröffnung. */
export async function mitsehenFreigaben(db: Db, register: Modulregister, lv: string): Promise<{ ids: string[]; gesperrt: boolean }> {
  const le = await lvEinstellung(db, register, lv);
  if (!le) return { ids: [], gesperrt: false };
  if (le.einstellung.oeffentlich) { const e = String(le.lv.eroeffnung ?? '').slice(0, 10); if (!e || e > heuteBerlin()) return { ids: [], gesperrt: true }; }
  const ids = (await db.query(`select f.id::text as id from o_freigabe f join o_angebot a on a.id::text = f.ziel and not a.geloescht and a.lv::text = $1
    where not f.geloescht and not f.zurueckgezogen and f.inhalt = 'angebot'`, [lv])).rows.map((r) => String(r.id));
  return { ids, gesperrt: false };
}
