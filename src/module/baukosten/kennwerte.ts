// Kennwerte als zweiter Weg der Kostenermittlung (Entscheidung 02.12.2026): neben „Bauteile × Preis“ die Gegenprobe über Kennwerte je m²
// Brutto-Grundfläche – aus den öffentlichen NHK 2010 (gebaeudemodell/kosten.ts) und aus eigenen Projekten des Büros als Vergleichswerte
// mit Streuung. Ein eigenes Projekt zählt mit seiner gültigen Kostenermittlung (Bauwerk KG 300 + 400 netto) und seiner Brutto-Grundfläche.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.

import { zahlBis } from '../../kern/werttext';
export interface Vergleichsprojekt { projekt: string; name: string; art: string; bgf: number; bauwerk: number; stufe: string }

/** Ein Vergleichsprojekt aus der Kostenliste (Kataloge → Eigene Projekte, 20.12.2026): Baukosten brutto ohne Nebenkosten, netto über die
 *  Umsatzsteuer, indexiert vom Jahr der Fertigstellung auf heute (faktor = Index heute ÷ Index im Jahr; 1 ohne Index). */
export function ausKostenliste(w: { id: string; name: unknown; art: unknown; bgf: unknown; brutto: unknown; nebenkosten: unknown; ust: unknown; jahr: unknown; massnahme?: unknown }, faktor: number): Vergleichsprojekt | null {
  const bgf = Number(w.bgf) || 0, brutto = Number(w.brutto) || 0, ust = w.ust == null || w.ust === '' ? 19 : Number(w.ust) || 0;
  if (!(bgf > 0) || !(brutto > 0)) return null;
  const netto = (brutto - (Number(w.nebenkosten) || 0)) / (1 + ust / 100) * (faktor > 0 ? faktor : 1);
  return { projekt: w.id, name: String(w.name ?? ''), art: String(w.art ?? ''), bgf, bauwerk: Math.round(netto), stufe: `Kostenliste${w.jahr ? ` ${String(w.jahr)}` : ''}${faktor > 0 && Math.abs(faktor - 1) > 0.005 ? ` · Index ×${zahlBis(faktor, 2)}` : ''}` };
}
export interface Vergleichswerte {
  werte: (Vergleichsprojekt & { jeM2: number })[];
  n: number; mittel: number; s: number | null;     // €/m² BGF (Bauwerk netto), Standardabweichung (ab 2 Projekten)
  von: number | null; bis: number | null;          // 90 %-Bereich je m² (Mittel ± 1,645 s)
  gleicheArt: boolean;                             // nur Projekte derselben Gebäudeart (sonst alle, wenn es davon zu wenige gibt)
}

/** Vergleichswerte aus eigenen Projekten: €/m² BGF je Projekt, Mittel und Streuung – bevorzugt dieselbe Gebäudeart (ab 2 Projekten). */
export function vergleichswerte(projekte: Vergleichsprojekt[], art: string): Vergleichswerte | null {
  const gueltig = projekte.filter((p) => p.bgf > 0 && p.bauwerk > 0);
  const gleich = gueltig.filter((p) => art && p.art === art), gleicheArt = gleich.length >= 2;
  const auswahl = gleicheArt ? gleich : gueltig;
  if (!auswahl.length) return null;
  const werte = auswahl.map((p) => ({ ...p, jeM2: p.bauwerk / p.bgf })).sort((a, b) => a.jeM2 - b.jeM2);
  const n = werte.length, mittel = werte.reduce((x, p) => x + p.jeM2, 0) / n;
  const s = n >= 2 ? Math.sqrt(werte.reduce((x, p) => x + (p.jeM2 - mittel) ** 2, 0) / (n - 1)) : null;
  return { werte, n, mittel, s, von: s == null ? null : Math.max(0, mittel - 1.645 * s), bis: s == null ? null : mittel + 1.645 * s, gleicheArt };
}

/** Bauwerk netto aus Kennwert × BGF, dazu die Zuschläge der Kostenermittlung bis brutto (wie in der Übersicht). */
export function mitZuschlaegen(bauwerk: number, z: { risiko: number; nk: number; nk_fest: number | null; mwst: number }): number {
  const risiko = bauwerk * z.risiko / 100, nk = z.nk_fest ?? (bauwerk + risiko) * z.nk / 100;
  return (bauwerk + risiko + nk) * (1 + z.mwst / 100);
}
