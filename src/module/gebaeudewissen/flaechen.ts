// Gebäudewissen – die Hüllflächen eines Wohngebäudes aus wenigen Angaben: das Flächenschätzverfahren des IWU (Loga, Diefenbach, Knissel, Born 2005,
// Kurzverfahren Energieprofil, Teil I; Gleichungen 7 bis 15 und Tabelle 14). Statistisch abgeleitet aus 4.016 Wohngebäuden – eine Regel mit Quelle
// (Stufe C). Für andere Gebäude gibt es keine solche Untersuchung; dort bleiben die eigenen Richtwerte der Größenschätzung (Stufe D).
// Entscheidung von Matthias, 24.12.2026. Reine Rechnung ohne Datenbank und ohne KI.
import { rundAuf } from '../../kern/werttext';
import type { Aussage, Stufe } from './aussagen';

export const QUELLE_FLAECHEN = 'IWU, Kurzverfahren Energieprofil 2005 (Flächenschätzverfahren, aus 4.016 Wohngebäuden)';
/** Eigenschaften am Gebäude: wie viele Nachbarhäuser direkt angrenzen; die Fassade eines Vollgeschosses (je nach Nachbarn), Fenster des ganzen Hauses, Boden, geneigtes Dach. */
export const NACHBARN = 'nachbarn', FASSADE = 'fassade_je_geschoss_m2', FENSTERFLAECHE = 'fensterflaeche_m2', BODENFLAECHE = 'bodenflaeche_m2', DACHSCHRAEGE = 'dachschraege_m2';
/** Eigenschaft einer Wand: welchen Teil der Fassade eines Vollgeschosses ihr Geschoss hat (Dachgeschoss: 0,75). */
export const GESCHOSSANTEIL = 'geschossanteil';
/** Eigenschaft der Fenster einer Wohnung: welchen Teil der Fensterfläche ihres Geschosses sie hat – so viel, wie sie von dessen Wohnfläche hat (Tabelle 14: Die
 *  Fensterfläche wächst mit der Wohnfläche, 0,20 m² je m²). */
export const WOHNUNGSANTEIL = 'wohnungsanteil';
/** Die Wohnfläche eines Geschosses aus seiner Grundfläche (Tabelle 14). */
export const wohnflaecheVon = (grundflaeche: number): number => grundflaeche / BODEN;
export const NACHBARSCHAFT = ['frei', 'eins', 'zwei'] as const;
export type Nachbarschaft = (typeof NACHBARSCHAFT)[number];

// Tabelle 14: Fläche je m² Wohnfläche eines Geschosses; Fassade: 0,66 (kompakter Grundriss) und ein Zuschlag je Geschoss nach den Nachbarhäusern;
// Dachgeschoss: 0,75 der Nutzfläche eines Vollgeschosses (Abschnitt 3.7.2)
const BODEN = 1.33, SCHRAEGE = 1.5, FENSTER = 0.2, KOMPAKT = 0.66, ZUSCHLAG: Record<Nachbarschaft, number> = { frei: 50, eins: 30, zwei: 10 };
export const DACHGESCHOSS_ANTEIL = 0.75;

/** Vollgeschosse, ob das Dachgeschoss und der Keller voll beheizt sind; dazu eine der Größen: Wohnfläche, Grundfläche eines Geschosses oder
 *  Brutto-Grundfläche (mit den Geschossen, die dazu zählen). `raumhoehe`: lichte Höhe in m, zählt nur unter 2,30 und über 2,70 m. */
export interface Hausgroesse { vollgeschosse: number; dachgeschoss: boolean; kellerBeheizt: boolean; keller: boolean; wohnflaeche?: number | null; grundflaeche?: number | null; bgf?: number | null; raumhoehe?: number | null }
export interface Hausflaechen { /** Wohnfläche je Vollgeschoss */ jeGeschoss: number; /** beheizte Geschosse, das Dachgeschoss anteilig */ geschosse: number; boden: number; schraege: number; fenster: number; fassade: Record<Nachbarschaft, number> }

export function wohnhausFlaechen(h: Hausgroesse): Hausflaechen | null {
  const dg = h.dachgeschoss ? DACHGESCHOSS_ANTEIL : 0, geschosse = h.vollgeschosse + dg + (h.kellerBeheizt ? 1 : 0);   // Gleichung 7
  const jeGeschoss = h.bgf ? h.bgf / (h.vollgeschosse + dg + (h.keller || h.kellerBeheizt ? 1 : 0)) / BODEN : h.wohnflaeche ? h.wohnflaeche / geschosse : h.grundflaeche ? h.grundflaeche / BODEN : 0;   // Gleichungen 8 und 9
  if (!(jeGeschoss > 0) || !(h.vollgeschosse > 0)) return null;
  const hoch = h.raumhoehe && (h.raumhoehe < 2.3 || h.raumhoehe > 2.7) ? h.raumhoehe / 2.5 : 1;
  return { jeGeschoss, geschosse, boden: BODEN * jeGeschoss, schraege: SCHRAEGE * jeGeschoss, fenster: FENSTER * jeGeschoss * geschosse,
    fassade: Object.fromEntries(NACHBARSCHAFT.map((n) => [n, (KOMPAKT * jeGeschoss + ZUSCHLAG[n]) * hoch])) as Record<Nachbarschaft, number> };   // Gleichung 12
}

const m2 = (x: number) => rundAuf(x, 1);
/** Die Flächen als Annahmen am Gebäude: die Fassade je nach Nachbarhäusern, Fenster, Boden (auch oberste Geschossdecke), das geneigte Dach. */
export function flaechenAnnahmen(huelle: string, f: Hausflaechen, stufe: Stufe, quelle: string): Aussage[] {
  const a = (eigenschaft: string, wert: number, dazu: Partial<Aussage> = {}): Aussage => ({ id: `${huelle}.${eigenschaft}`, element: huelle, eigenschaft, wert: m2(wert), stufe, quelle, zustand: 'bestand', ...dazu });
  return [...NACHBARSCHAFT.map((n) => a(FASSADE, f.fassade[n], { id: `${huelle}.${FASSADE}@${n}`, gewicht: 1, wenn: [{ eigenschaft: NACHBARN, wert: n }], sonst: 0 })),
    a(FENSTERFLAECHE, f.fenster), a(BODENFLAECHE, f.boden), a(DACHSCHRAEGE, f.schraege)];
}
