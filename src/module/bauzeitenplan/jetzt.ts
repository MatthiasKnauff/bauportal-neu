// „Jetzt“ im Bauzeitenplan (wie bisher am Handy): Zeitraum, wie lange noch, wie viel erledigt, und die Leistungen nach
// hängt hinterher · läuft gerade · beginnt in 14 Tagen · danach · erledigt/vorbei. Dieselbe Rechnung für die Handyansicht im
// Bauportal (ui/planhandy.tsx) und die Partnerseite am Handy (server/partner.ts) – reine Rechnung aus der Terminrechnung.
import type { Druckzeile } from './druck';
import { isoAus, tagAus } from './kalender';

export interface PlanJetzt {
  span: { a: string; e: string; t0: number; t1: number; pct: number } | null;
  lage: string;
  haengt: Druckzeile[]; laeuft: Druckzeile[]; bald: Druckzeile[]; danach: Druckzeile[]; vorbei: Druckzeile[];
}

export function planJetzt(zeilen: Druckzeile[], ende: string, heute: string): PlanJetzt {
  const l = zeilen.filter((z) => !z.termin.gruppe);
  const fertig = (z: Druckzeile) => z.fortschritt >= 100;
  const bis14 = isoAus(tagAus(heute) + 14);
  const nachAnfang = (x: Druckzeile[]) => [...x].sort((p, q) => (p.termin.anfang < q.termin.anfang ? -1 : 1));
  const a = l.length ? l.reduce((m, z) => (z.termin.anfang < m ? z.termin.anfang : m), l[0]!.termin.anfang) : '';
  // erledigt wie bisher: Mittel der Leistungen
  const span = l.length ? { a, e: ende, t0: tagAus(a), t1: tagAus(ende), pct: Math.round(l.reduce((s, z) => s + Math.min(100, z.fortschritt), 0) / l.length) } : null;
  const t = tagAus(heute);
  const lage = !span ? '' : t > span.t1 ? 'abgeschlossen' : t < span.t0 ? `Beginn in ${span.t0 - t} Tagen` : `noch ${span.t1 - t} Tage`;
  return { span, lage,
    haengt: l.filter((z) => z.termin.ende < heute && !fertig(z) && z.termin.f > z.termin.s),
    laeuft: l.filter((z) => z.termin.anfang <= heute && z.termin.ende >= heute && !fertig(z)),
    bald: nachAnfang(l.filter((z) => z.termin.anfang > heute && z.termin.anfang <= bis14)),
    danach: nachAnfang(l.filter((z) => z.termin.anfang > bis14)),
    vorbei: l.filter((z) => z.termin.ende < heute || (fertig(z) && z.termin.anfang <= heute)).sort((p, q) => (p.termin.ende > q.termin.ende ? -1 : 1)) };
}
