// Gebäudewissen, Ebene 3 – Häufigkeiten statt Typwerte. Aus Baujahr, Region und Hausart folgt kein fester Aufbau, sondern eine
// Verteilung: „ein Haus von 1975 im Norden ist eher zweischalig, mit rund 27 % schon einmal gedämmt“. Das Baujahr beeinflusst die
// Wahrscheinlichkeit, es ist kein Beweis. Quelle aller Zahlen: Cischinsky/Diefenbach, Datenerhebung Wohngebäudebestand 2016
// (IWU 2018; 16.982 Gebäude, Selbstauskunft der Eigentümer, Stand 2016) – nur Wohngebäude. Für anderes gibt es keine solche Quelle.
import { NUR_WENN, type Aussage } from './aussagen';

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
/** Für Häuser von 1979 bis 1994 nennt der Bericht keine eigene Spalte. Gerechnet aus Tabelle 39 (alle Gebäude, Altbau bis 1978) und den Anteilen der
 *  Baualtersklassen (Abbildung 4, auf ganze Prozent abgelesen): Wer ab 1995 gebaut hat, hat Fenster ab 1995; was an alten Fenstern übrig bleibt, gehört
 *  zu 1979 bis 1994 – rund 72 % mit Zwei-Scheiben-Verglasung aus der Bauzeit. Auf einige Prozentpunkte unsicher. */
const FENSTER_1979: Record<string, number> = { waermeschutz: 28, mehrscheiben_alt: 72 };
export const QUELLE_FENSTER_1979 = 'IWU, Datenerhebung Wohngebäudebestand 2016 (Tabelle 39 und Abbildung 4), eigene Rechnung für 1979 bis 1994';

/** Baualtersklassen der amtlichen Datenaufnahme im Wohngebäudebestand (Bekanntmachung vom 8.10.2020). Sie sind feiner als die der Erhebung
 *  (unten `KLASSEN`); jede liegt ganz in einer von dort. */
export const BAUALTER: { name: string; von: number; bis: number }[] = [
  { name: 'bis 1918', von: 0, bis: 1918 }, { name: '1919–1948', von: 1919, bis: 1948 }, { name: '1949–1957', von: 1949, bis: 1957 }, { name: '1958–1968', von: 1958, bis: 1968 },
  { name: '1969–1978', von: 1969, bis: 1978 }, { name: '1979–1983', von: 1979, bis: 1983 }, { name: '1984–1994', von: 1984, bis: 1994 }, { name: '1995–2001', von: 1995, bis: 2001 }, { name: 'ab 2002', von: 2002, bis: 9999 },
];
/** Die gröberen Klassen, die die Ansicht bis zum 22.12.2026 anbot – damit gespeicherte Angaben werden weiter gelesen. */
const BAUALTER_GROB = [{ name: 'bis 1948', von: 0, bis: 1948 }, { name: '1979–1994', von: 1979, bis: 1994 }, { name: 'ab 1995', von: 1995, bis: 9999 }];
/** Wann gebaut wurde: die Spanne, und ein Jahr mitten darin für alles, was an einem Jahr hängt (Häufigkeiten, Pauschalwerte). */
export interface Bauzeit { von: number; bis: number; jahr: number }
/** Bauzeit aus einem Baujahr (Zahl) oder dem Namen einer Baualtersklasse – null, wenn die Angabe nichts davon ist. */
export function bauzeit(wert: unknown): Bauzeit | null {
  if (typeof wert === 'number') return wert > 0 ? { von: wert, bis: wert, jahr: wert } : null;
  const k = [...BAUALTER, ...BAUALTER_GROB].find((x) => x.name === wert);
  return k ? { von: k.von, bis: k.bis, jahr: k.von === 0 ? k.bis - 8 : k.bis === 9999 ? k.von + 5 : Math.round((k.von + k.bis) / 2) } : null;
}

/** Gibt es die Eigenschaft nur unter einer Bedingung (NUR_WENN: die Dämmstärke nur bei gedämmtem Bauteil), gilt die Verteilung unter ihr. */
const verteilt = (element: string, eigenschaft: string, anteile: [string | number, number][]): Aussage[] => {
  const summe = anteile.reduce((s, [, p]) => s + p, 0), nur = NUR_WENN[eigenschaft];
  return anteile.filter(([, p]) => p > 0).map(([wert, p]) => ({ id: `${element}.${eigenschaft}=${wert}`, element, eigenschaft, wert, stufe: 'C' as const, quelle: QUELLE, zustand: 'bestand' as const, gewicht: p / summe,
    ...(nur ? { wenn: [{ eigenschaft: nur.eigenschaft, wert: nur.wert }], sonst: nur.sonst } : {}) }));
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
/** Vorwissen zur Verglasung nach Baujahr des Hauses: Altbau nach der Erhebung, 1979 bis 1994 gerechnet, ab 1995 Wärmeschutzglas. */
export function vorwissenFenster(element: string, baujahr: number): Aussage[] {
  if (baujahr <= 1978) return verteilt(element, 'verglasung', Object.entries(FENSTER));
  return verteilt(element, 'verglasung', baujahr <= 1994 ? Object.entries(FENSTER_1979) : [['waermeschutz', 100]]).map((x) => ({ ...x, quelle: baujahr <= 1994 ? QUELLE_FENSTER_1979 : QUELLE }));
}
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

/** Dämmstoffdicke bei Fußboden und Kellerdecke, wenn gedämmt: Klassenmitte in cm → % je Baualter (Abbildung 14, S. 68; die Balken im PDF ausgemessen –
 *  die Mittelwerte daraus treffen Tabelle 38: 7,1 · 8,7 · 13,3 cm; für die letzte Klasse „ab 18 cm“ sind 22 cm angesetzt). */
const DICKE_UNTEN: { bis: number; anteile: [number, number][] }[] = [
  { bis: 1978, anteile: [[1.5, 8.1], [4, 38.0], [7.5, 29.6], [11.5, 17.3], [15.5, 4.1], [22, 2.8]] },
  { bis: 2009, anteile: [[1.5, 4.2], [4, 25.9], [7.5, 30.8], [11.5, 26.3], [15.5, 7.6], [22, 5.0]] },
  { bis: 9999, anteile: [[1.5, 0.4], [4, 4.1], [7.5, 14.8], [11.5, 42.4], [15.5, 19.5], [22, 18.6]] },
];
/** Vorwissen zur Decke über dem unbeheizten Keller: ob nachträglich gedämmt (Tabelle 18) und wenn ja wie dick. */
export function vorwissenKellerdecke(element: string, baujahr: number): Aussage[] {
  const k = KLASSEN.find((x) => baujahr <= x.bis)!;
  return [...verteilt(element, 'kd_gedaemmt', [['ja', k.boden], ['nein', 100 - k.boden]]), ...verteilt(element, 'kd_daemmung_cm', DICKE_UNTEN.find((x) => baujahr <= x.bis)!.anteile)];
}
/** Wie oft es einen Keller gibt und wie er beheizt ist (Tabelle 30, S. 58; Anteile der Wohngebäude in %) – wie beim Dachgeschoss nur als Auskunft neben der Frage. */
export const KELLER = { altbau: { ohne: 11.4, unbeheizt: 52.1, teilbeheizt: 30.4, vollbeheizt: 6.1 }, alle: { ohne: 18.6, unbeheizt: 38.9, teilbeheizt: 33.3, vollbeheizt: 9.3 } } as const;

/** Haupt-Wärmeerzeuger in % der Wohngebäude (Tabellen 50 bis 53, S. 81–84), zusammengefasst: Block- und Zentralheizung nach Brennstoff, dazu Fernwärme,
 *  Etagenheizung, Öfen, Strom direkt (Nachtspeicher, Raumheizgeräte); „andere“ sind Kohlekessel, Blockheizkraftwerk und Brennstoff-Wärmepumpe. */
const HEIZUNG: Record<string, { alle: number; efh: number; mfh: number; alter: [bis1978: number, bis2009: number, ab2010: number]; nord: number; sued: number; ost: number }> = {
  gaskessel: { alle: 46.7, efh: 47.6, mfh: 42.3, alter: [42.7, 53.7, 41.3], nord: 57.6, sued: 36.1, ost: 49.0 }, oelkessel: { alle: 26.7, efh: 28.8, mfh: 16.4, alter: [30.2, 23.4, 0.8], nord: 19.5, sued: 37.1, ost: 16.6 },
  fernwaerme: { alle: 6.4, efh: 3.9, mfh: 18.6, alter: [6.7, 5.9, 7.1], nord: 8.2, sued: 4.3, ost: 7.8 }, etagenheizung: { alle: 5.7, efh: 4.0, mfh: 14.1, alter: [6.9, 4.2, 1.7], nord: 6.2, sued: 2.8, ost: 12.0 },
  holzkessel: { alle: 4.2, efh: 4.6, mfh: 2.0, alter: [4.2, 3.9, 6.6], nord: 1.9, sued: 6.5, ost: 3.4 }, stromheizung: { alle: 3.2, efh: 3.2, mfh: 3.0, alter: [4.1, 1.9, 1.0], nord: 2.6, sued: 3.0, ost: 4.7 },
  waermepumpe: { alle: 3.2, efh: 3.7, mfh: 0.7, alter: [0.6, 3.9, 39.0], nord: 2.1, sued: 4.4, ost: 2.4 }, oefen: { alle: 2.2, efh: 2.3, mfh: 1.3, alter: [3.4, 0.4, 0.4], nord: 0.8, sued: 3.4, ost: 2.1 },
  fluessiggas: { alle: 1.4, efh: 1.5, mfh: 0.8, alter: [0.8, 2.3, 1.1], nord: 0.9, sued: 1.8, ost: 1.5 }, andere_heizung: { alle: 0.4, efh: 0.4, mfh: 0.8, alter: [0.5, 0.3, 0.9], nord: 0.2, sued: 0.6, ost: 0.4 },
};
export const QUELLE_HEIZUNG = 'IWU, Datenerhebung Wohngebäudebestand 2016 (Tabellen 50 bis 53), eigene Rechnung: Baualter, Landesteil und Hausart zusammen, als wirkten sie unabhängig';
/** Vorwissen zum Wärmeerzeuger eines Wohngebäudes. Der Bericht nennt die Anteile nach Baualter, nach Landesteil und nach Hausart, aber nicht für alle
 *  drei zugleich. Zusammengerechnet ist, wie jedes Merkmal den Anteil an allen Gebäuden verschiebt – das setzt voraus, dass die drei unabhängig
 *  voneinander wirken; geprüft hat das niemand. Stand 2016: Seither sind Wärmepumpen dazugekommen und Ölkessel weniger geworden. */
export function vorwissenHeizung(element: string, baujahr: number, region: Region, hausart: 'efh' | 'mfh'): Aussage[] {
  const k = baujahr <= 1978 ? 0 : baujahr <= 2009 ? 1 : 2;
  return verteilt(element, 'heizung', Object.entries(HEIZUNG).map(([art, x]): [string, number] => [art, (x.alter[k] * x[region] * x[hausart]) / (x.alle * x.alle)])).map((x) => ({ ...x, quelle: QUELLE_HEIZUNG }));
}

/** Lüftung und Solaranlagen in % der Wohngebäude (Tabelle 61, S. 94; Tabelle 58, S. 92) – nach Baualter und Hausart, die Solaranlagen auch nach Landesteil.
 *  Bei der Solarthermie ist der Anteil „nur Warmwasser“ der aus derselben Tabelle; ohne Anlage ist der Rest zu 100. */
interface Anteile { alle: number; efh: number; mfh: number; alter: [bis1978: number, bis2009: number, ab2010: number]; nord?: number; sued?: number; ost?: number }
const LUEFTUNG: Record<string, Anteile> = {
  keine: { alle: 96.0, efh: 96.2, mfh: 94.6, alter: [98.4, 95.2, 63.9] }, ohne_wrg: { alle: 1.4, efh: 0.9, mfh: 4.2, alter: [0.9, 1.9, 5.7] }, mit_wrg: { alle: 2.6, efh: 2.8, mfh: 1.2, alter: [0.7, 2.9, 30.4] },
};
const SOLAR: Anteile = { alle: 14.4, efh: 16.0, mfh: 6.8, alter: [11.6, 16.1, 40.0], nord: 11.5, sued: 18.7, ost: 10.2 }, NUR_WARMWASSER = 0.566;
const PV: Anteile = { alle: 8.4, efh: 9.2, mfh: 4.6, alter: [5.8, 11.6, 16.2], nord: 6.7, sued: 11.9, ost: 3.3 };
export const QUELLE_LUEFTUNG = 'IWU, Datenerhebung Wohngebäudebestand 2016 (Tabelle 61), eigene Rechnung: Baualter und Hausart zusammen, als wirkten sie unabhängig';
export const QUELLE_SOLAR = 'IWU, Datenerhebung Wohngebäudebestand 2016 (Tabelle 58), eigene Rechnung: Baualter, Landesteil und Hausart zusammen, als wirkten sie unabhängig';
/** Vorwissen zu Lüftung, Solarthermie und Photovoltaik eines Wohngebäudes – zusammengerechnet wie beim Wärmeerzeuger. */
export function vorwissenAnlagen(element: string, baujahr: number, region: Region, hausart: 'efh' | 'mfh'): Record<'lueftung' | 'solarthermie' | 'photovoltaik', Aussage[]> {
  const k = baujahr <= 1978 ? 0 : baujahr <= 2009 ? 1 : 2, anteil = (x: Anteile) => (x.alter[k] * x[hausart] * (x[region] ?? x.alle)) / (x.alle * x.alle);
  const rest = (x: Anteile): Anteile => ({ alle: 100 - x.alle, efh: 100 - x.efh, mfh: 100 - x.mfh, alter: x.alter.map((a) => 100 - a) as Anteile['alter'], nord: 100 - x.nord!, sued: 100 - x.sued!, ost: 100 - x.ost! });
  const mit = (quelle: string, l: Aussage[]) => l.map((x) => ({ ...x, quelle })), solar = anteil(SOLAR);
  return { lueftung: mit(QUELLE_LUEFTUNG, verteilt(element, 'lueftung', Object.entries(LUEFTUNG).map(([art, x]): [string, number] => [art, anteil(x)]))),
    solarthermie: mit(QUELLE_SOLAR, verteilt(element, 'solarthermie', [['keine', anteil(rest(SOLAR))], ['solar_ww', solar * NUR_WARMWASSER], ['solar_hz', solar * (1 - NUR_WARMWASSER)]])),
    photovoltaik: mit(QUELLE_SOLAR, verteilt(element, 'photovoltaik', [['keine', anteil(rest(PV))], ['pv', anteil(PV)]])) };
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

/** Wie oft das Dachgeschoss beheizt ist (IWU, Datenerhebung Wohngebäudebestand 2016, Tabelle 26, S. 56; Anteile der Wohngebäude in %). „Voll beheizt“ enthält
 *  dort auch Gebäude ohne eigenes Dachgeschoss (Flachdach) – deshalb steht das hier nur als Auskunft neben der Frage, gerechnet wird damit nicht. */
export const DACHGESCHOSS = { altbau: { unbeheizt: 42.1, teilbeheizt: 19.7, vollbeheizt: 38.2 }, alle: { unbeheizt: 38.0, teilbeheizt: 16.5, vollbeheizt: 45.5 } } as const;

// Tabelle 13: Bauweise in Prozent (freistehend; ein direkt angrenzendes Nachbargebäude; zwei oder mehr). Ein-/Zweifamilienhäuser: Doppelhaushälfte
// (16,9) und die Endhäuser einer Zeile (47,9 % von 18,1) haben eines, die Mittelhäuser (52,1 % von 18,1) zwei; Mehrfamilienhäuser: 51,9 und 48,1 % von 52,6
const BAUWEISE = { efh: { frei: 65, eins: 16.9 + 18.1 * 0.479, zwei: 18.1 * 0.521 }, mfh: { frei: 47.4, eins: 52.6 * 0.519, zwei: 52.6 * 0.481 } } as const;
/** Vorwissen, wie viele Nachbarhäuser direkt angrenzen – danach richtet sich, wie viel Außenwand ein Haus hat. */
export const vorwissenNachbarn = (element: string, hausart: 'efh' | 'mfh'): Aussage[] => verteilt(element, 'nachbarn', Object.entries(BAUWEISE[hausart]) as [string, number][]);
