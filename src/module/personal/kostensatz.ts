// Kostensatz je Stunde aus dem Gehalt (wie bisher): Monatsbrutto × 12 × (1 + Arbeitgeberanteil) ÷ produktive Stunden – Wochenstunden × 52
// abzüglich Urlaub und Feiertage, davon noch der Ausfall (Krankheit, Fortbildung, Büroarbeit ohne Projekt). Mit diesem Satz rechnen die
// Kosten der Zeiten im Honorar (Arbeitszeitmodell → Stundensatz). Dazu die Aufbewahrungsfrist der Personalakte. Reine Rechnung – Server und Tests gleich.

import { rund2 } from '../../kern/werttext';
/** Werte ab Werk (wie bisher), solange unter Verwaltung → Apps → Personal nichts steht */
export const PERSONAL_AB_WERK = { ag: 21, ausfall: 5, feiertage: 10 };
export type Personalwerte = typeof PERSONAL_AB_WERK;

/** Einstellungen aus dem Eintrag „Einstellungen Personal“ – leere Felder gelten wie ab Werk */
export const personalwerte = (w: Record<string, unknown> | undefined): Personalwerte => {
  const zahl = (x: unknown, ab: number) => (x == null || x === '' || !Number.isFinite(Number(x)) ? ab : Number(x));
  return { ag: zahl(w?.ag_pct, PERSONAL_AB_WERK.ag), ausfall: zahl(w?.ausfall_pct, PERSONAL_AB_WERK.ausfall), feiertage: zahl(w?.feiertage, PERSONAL_AB_WERK.feiertage) };
};

/** Satz in € je Stunde (zwei Nachkommastellen) – ohne Gehalt oder Wochenstunden: keiner. tage = Arbeitstage je Woche (ab Werk 5). */
export function kostensatz(gehalt: number, p: { soll: number; tage: number; urlaub: number }, e: Personalwerte = PERSONAL_AB_WERK): number | null {
  if (!(gehalt > 0) || !(p.soll > 0)) return null;
  const tage = p.tage > 0 ? p.tage : 5;
  const stunden = (p.soll * 52 - ((p.urlaub || 0) + e.feiertage) * p.soll / tage) * (1 - e.ausfall / 100);
  return stunden > 0 ? rund2(gehalt * 12 * (1 + e.ag / 100) / stunden) : null;
}

/** Aufbewahrung der Personalakte nach dem Austritt in Jahren (wie bisher 1–30, leer: 3) */
export const akteFrist = (w: Record<string, unknown> | undefined): number | undefined => {
  const n = Math.round(Number(w?.frist_jahre));
  return w?.frist_jahre == null || w.frist_jahre === '' || !Number.isFinite(n) ? undefined : Math.max(1, Math.min(30, n));
};
