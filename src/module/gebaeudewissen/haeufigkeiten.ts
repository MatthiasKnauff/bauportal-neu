// Gebäudewissen, Ebene 3 – Häufigkeiten statt Typwerte. Aus Baujahr, Region und Hausart folgt kein fester Aufbau, sondern eine
// Verteilung: „ein Haus von 1975 im Norden ist eher zweischalig, mit rund 27 % schon einmal gedämmt“. Das Baujahr beeinflusst die
// Wahrscheinlichkeit, es ist kein Beweis. Quelle aller Zahlen: Cischinsky/Diefenbach, Datenerhebung Wohngebäudebestand 2016
// (IWU 2018; 16.982 Gebäude, Selbstauskunft der Eigentümer, Stand 2016) – nur Wohngebäude. Für anderes gibt es keine solche Quelle.
import type { Aussage } from './aussagen';

export const QUELLE = 'IWU, Datenerhebung Wohngebäudebestand 2016';
/** Landesteile der Erhebung: Nord = SH, NI, HB, HH, NW · Süd = BW, BY, HE, SL, RP · Ost = neue Länder mit Berlin. */
export type Region = 'nord' | 'sued' | 'ost';
const NORD = ['SH', 'NI', 'HB', 'HH', 'NW'], SUED = ['BW', 'BY', 'HE', 'SL', 'RP'];
export const regionAus = (bundesland: string): Region => (NORD.includes(bundesland) ? 'nord' : SUED.includes(bundesland) ? 'sued' : 'ost');

/** Außenwandtypen in % der Wohngebäude (Tabelle 23). */
const WAND: Record<Region, Record<string, number>> = {
  nord: { einschalig: 37.4, zweischalig: 55.8, fachwerk: 2.0, holz: 3.2, platte: 1.2, sonst: 0.3 },
  sued: { einschalig: 81.6, zweischalig: 7.2, fachwerk: 2.4, holz: 6.5, platte: 1.9, sonst: 0.4 },
  ost: { einschalig: 58.2, zweischalig: 21.8, fachwerk: 5.3, holz: 5.7, platte: 8.0, sonst: 1.0 },
};
/** Baualtersklassen der Erhebung und der Anteil der Gebäude mit nachträglich gedämmtem Bauteil in % (Tabelle 18). */
const KLASSEN: { bis: number; wand: number; dach: number; boden: number }[] = [
  { bis: 1948, wand: 40.7, dach: 68.0, boden: 21.8 }, { bis: 1957, wand: 42.1, dach: 67.6, boden: 18.6 }, { bis: 1968, wand: 41.1, dach: 62.2, boden: 16.2 },
  { bis: 1978, wand: 26.7, dach: 43.9, boden: 11.5 }, { bis: 1994, wand: 11.8, dach: 21.1, boden: 5.9 }, { bis: 9999, wand: 2.8, dach: 4.0, boden: 1.9 },
];
/** Dämmstoffdicke der Außenwand, wenn gedämmt: Klassenmitte in cm → % je Baualter (Abbildung 7, alle Arten der Dämmung; aus dem
 *  Balkenbild abgelesen, auf etwa einen halben Prozentpunkt genau. Klassen: bis 2 · 3–5 · 6–9 · 10–13 · 14–17 · 18–21 · ab 22 cm;
 *  für die erste setzt der Bericht 1,5 cm an, für die letzte 24 cm). */
const DICKE_WAND: { bis: number; anteile: [number, number][] }[] = [
  { bis: 1978, anteile: [[1.5, 6.1], [4, 25.5], [7.5, 31.5], [11.5, 23.0], [15.5, 10.9], [19.5, 2.1], [24, 0.7]] },
  { bis: 2009, anteile: [[1.5, 1.1], [4, 17.2], [7.5, 31.8], [11.5, 32.7], [15.5, 9.1], [19.5, 5.4], [24, 2.4]] },
  { bis: 9999, anteile: [[1.5, 0.1], [4, 5.0], [7.5, 8.8], [11.5, 17.7], [15.5, 25.6], [19.5, 26.2], [24, 16.3]] },
];
/** Fenster im Altbau bis 1978 (Tabelle 39): Zwei- und Drei-Scheiben-Verglasung mit Einbau ab 1995 (weitgehend Wärmeschutzglas,
 *  49,7 + 6,1), ältere Mehrscheibenverglasung (37,6 + 0,9), Einscheibenverglasung (4,2 + 1,4). */
const FENSTER: Record<string, number> = { waermeschutz: 55.8, mehrscheiben_alt: 38.5, einscheiben: 5.6 };

const verteilt = (element: string, eigenschaft: string, anteile: [string | number, number][]): Aussage[] => {
  const summe = anteile.reduce((s, [, p]) => s + p, 0);
  return anteile.filter(([, p]) => p > 0).map(([wert, p]) => ({ id: `${element}.${eigenschaft}=${wert}`, element, eigenschaft, wert, stufe: 'C' as const, quelle: QUELLE, zustand: 'bestand' as const, gewicht: p / summe }));
};

/** Vorwissen zur Außenwand eines Wohngebäudes im Bestand: Bauart, ob schon gedämmt, und wenn ja wie dick. */
export function vorwissenAussenwand(element: string, baujahr: number, region: Region): Aussage[] {
  const k = KLASSEN.find((x) => baujahr <= x.bis)!;
  return [
    ...verteilt(element, 'bauart', Object.entries(WAND[region])),
    ...verteilt(element, 'gedaemmt', [['ja', k.wand], ['nein', 100 - k.wand]]),
    ...verteilt(element, 'daemmung_cm', DICKE_WAND.find((x) => baujahr <= x.bis)!.anteile),
  ];
}
export function vorwissenFenster(element: string): Aussage[] { return verteilt(element, 'verglasung', Object.entries(FENSTER)); }
/** Anteil nachträglich gedämmter Dächer bzw. Kellerdecken nach Baujahr, für die Regeln der übrigen Hülle. */
export const gedaemmtAnteil = (baujahr: number) => { const k = KLASSEN.find((x) => baujahr <= x.bis)!; return { wand: k.wand / 100, dach: k.dach / 100, boden: k.boden / 100 }; };

/** Dämmstoffdicke im Dach bzw. auf der Obergeschossdecke, wenn gedämmt: Klassenmitte in cm → % je Baualter (Abbildung 11; aus dem
 *  Balkenbild abgelesen, auf etwa einen halben Prozentpunkt genau – die Mittelwerte daraus treffen Tabelle 35: 12,9 · 14,6 · 20,0 cm). */
const DICKE_DACH: { bis: number; anteile: [number, number][] }[] = [
  { bis: 1978, anteile: [[4, 8.7], [7.5, 17.4], [11.5, 34.3], [15.5, 20.1], [19.5, 11.5], [23.5, 5.3], [27, 2.5]] },
  { bis: 2009, anteile: [[4, 3.4], [7.5, 11.9], [11.5, 31.3], [15.5, 24.4], [19.5, 18.5], [23.5, 7.4], [27, 2.9]] },
  { bis: 9999, anteile: [[4, 2.1], [7.5, 2.2], [11.5, 12.8], [15.5, 11.1], [19.5, 24.3], [23.5, 32.0], [27, 15.2]] },
];
const dickeDach = (baujahr: number) => DICKE_DACH.find((x) => baujahr <= x.bis)!.anteile;
/** Vorwissen zur obersten Geschossdecke unter kaltem Dach: ob gedämmt (Anteil nachträglich gedämmter Dächer bzw. Obergeschossdecken
 *  nach Baualter, Tabelle 18) und wenn ja wie dick. */
export function vorwissenObersteDecke(element: string, baujahr: number): Aussage[] {
  const k = KLASSEN.find((x) => baujahr <= x.bis)!;
  return [...verteilt(element, 'ogd_gedaemmt', [['ja', k.dach], ['nein', 100 - k.dach]]), ...verteilt(element, 'ogd_daemmung_cm', dickeDach(baujahr))];
}

/** Vorwissen zum ausgebauten Steildach: ob gedämmt (Tabelle 18) und wenn ja wie dick (dieselbe Verteilung – der Bericht trennt Dach
 *  und Obergeschossdecke nur für nachträglich gedämmte Altbauten, mit etwas dickerer Dämmung im Dach: 13,5 gegen 12,5 cm). */
export function vorwissenDach(element: string, baujahr: number): Aussage[] {
  const k = KLASSEN.find((x) => baujahr <= x.bis)!;
  return [...verteilt(element, 'dach_gedaemmt', [['ja', k.dach], ['nein', 100 - k.dach]]), ...verteilt(element, 'dach_daemmung_cm', dickeDach(baujahr))];
}

/** Drempelhöhe (Rohbau, in m) nach Bauepoche – Spannen aus der Übersicht, die Matthias am 22.12.2026 beigesteuert hat. Eine Statistik
 *  ist das nicht: innerhalb der Spanne gelten unteres Ende, Mitte und oberes Ende als gleich wahrscheinlich. Im fertigen Zustand
 *  gehen durch den Fußbodenaufbau noch etwa 15 bis 20 cm ab; für die Wandfläche zählt das Rohbaumaß. */
export const QUELLE_DREMPEL = 'Übliche Drempelhöhe nach Bauepoche (Übersicht von Matthias, 22.12.2026) – keine Statistik, in der Spanne gleich wahrscheinlich';
const DREMPEL: { bis: number; von: number; bisM: number }[] = [
  { bis: 1900, von: 0, bisM: 0.5 }, { bis: 1945, von: 0.3, bisM: 0.8 }, { bis: 1969, von: 0.5, bisM: 0.8 }, { bis: 1989, von: 0.8, bisM: 1.0 }, { bis: 2009, von: 1.0, bisM: 1.25 }, { bis: 9999, von: 1.25, bisM: 2.0 },
];
export function vorwissenDrempel(element: string, baujahr: number): Aussage[] {
  const d = DREMPEL.find((x) => baujahr <= x.bis)!, mitte = Math.round(((d.von + d.bisM) / 2) * 100) / 100;
  return [...new Set([d.von, mitte, d.bisM])].map((m, _, alle) => ({ id: `${element}.drempel_m=${m}`, element, eigenschaft: 'drempel_m', wert: m, stufe: 'D' as const, quelle: QUELLE_DREMPEL, zustand: 'bestand' as const, gewicht: 1 / alle.length }));
}
