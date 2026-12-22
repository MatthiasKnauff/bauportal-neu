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
/** Dämmstoffdicke der Außenwand, wenn gedämmt: Klassenmitte in cm → % (Abbildung 7, alle Wohngebäude). */
const DICKE: [number, number][] = [[2, 4], [4, 21], [8, 30], [12, 27], [16, 11], [20, 5], [24, 2]];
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
    ...verteilt(element, 'daemmung_cm', DICKE),
  ];
}
export function vorwissenFenster(element: string): Aussage[] { return verteilt(element, 'verglasung', Object.entries(FENSTER)); }
/** Anteil nachträglich gedämmter Dächer bzw. Kellerdecken nach Baujahr, für die Regeln der übrigen Hülle. */
export const gedaemmtAnteil = (baujahr: number) => { const k = KLASSEN.find((x) => baujahr <= x.bis)!; return { wand: k.wand / 100, dach: k.dach / 100, boden: k.boden / 100 }; };

/** Mittlere Dämmstoffdicke der Obergeschossdecke bei nachträglich gedämmten Altbauten bis 1978: 12,5 cm (Tabelle 35) – die Verteilung
 *  zeigt der Bericht nur als Bild (Abbildung 11), deshalb hier ein Wert statt einer Verteilung. */
const OGD_DICKE = 12;
/** Vorwissen zur obersten Geschossdecke unter kaltem Dach: ob gedämmt (Anteil nachträglich gedämmter Dächer bzw. Obergeschossdecken
 *  nach Baualter, Tabelle 18) und wenn ja wie dick. */
export function vorwissenObersteDecke(element: string, baujahr: number): Aussage[] {
  const k = KLASSEN.find((x) => baujahr <= x.bis)!;
  return [...verteilt(element, 'ogd_gedaemmt', [['ja', k.dach], ['nein', 100 - k.dach]]), ...verteilt(element, 'ogd_daemmung_cm', [[OGD_DICKE, 100]])];
}
