// Fertigstellungsgrad der Kosten (FGK, VDI 2552 Blatt 3) – welche Mengen das Gebäudemodell hergibt und ob das für die gewählte Stufe der
// Kostenermittlung reicht (Plan-Dokument, Punkte 15, 33 und 35: Der Grad beschreibt die Mengen des Modells; gegliedert wird nach DIN 276).
// Quelle, solange die Richtlinie selbst nicht vorliegt: Endbericht „BIM-Kostenplanung“ im Auftrag des BBSR (2023), Tabelle 2 und S. 35–37. Eine
// feste Liste, welche Merkmale je Grad vorliegen müssen, gibt es danach nicht – die Zuordnung unten ist die eigene des Bauportals.
// Reine Rechnung ohne Datenbank.
import type { Genauigkeit, Kostenzeile } from './rechnen';
import { STUFEN } from './beipackzettel';

export const GRAD_QUELLE = 'Grade nach VDI 2552 Blatt 3, gelesen im Endbericht „BIM-Kostenplanung“ (BBSR 2023, Tabelle 2); was dafür im Modell stehen muss, hat das Bauportal selbst zugeordnet';
/** Wovon die Mengen eines Grads kommen (Tabelle 2 des Berichts). FGK 500 (erstellte Mengen) gehört zur Kostenfeststellung: Die kommt aus den Rechnungen, nicht aus dem Modell. */
export const GRADE: Record<number, string> = { 0: 'noch keine Mengen', 100: 'Nutzflächen', 200: 'Baukörper (Brutto-Grundfläche)', 300: 'Bauteile mit ihrer Menge', 400: 'Bauteile mit Aufbau, Positionen und belegter Menge' };
/** Welchen Grad eine Stufe braucht. Den Kostenvoranschlag nennt der Bericht nicht: wie der Kostenanschlag. */
export const BRAUCHT: Record<string, number> = { rahmen: 100, schaetzung: 200, berechnung: 300, voranschlag: 400, anschlag: 400 };

export interface Grad { grad: number; braucht: number | null; reicht: boolean; /** was bis zum gebrauchten Grad fehlt */ fehlt: string[] }
/** `belegt`: Ist die Menge dieser Zeile gemessen, dokumentiert oder aus einem Plan (Belegstufe A oder B)? */
export function gradVon(stufe: string, haus: { nutzflaeche: number; bgf: number }, zeilen: Kostenzeile[], belegt: (z: Kostenzeile) => boolean): Grad {
  const n = (l: unknown[], ein: string, viele: string) => (l.length ? [`${l.length} ${l.length === 1 ? ein : viele}`] : []);
  const ohneMenge = zeilen.filter((z) => !(z.menge > 0)), ohneAufbau = zeilen.filter((z) => z.epModell == null), geschaetzt = zeilen.filter((z) => z.menge > 0 && !belegt(z)),
    // „Bauteile mit ihrer voraussichtlichen Geometrie“ – eine Rechnung nur aus Flächen reicht für FGK 300 nicht (Bericht, S. 35–37): Was der Assistent aus der
    // Wohn- oder Grundfläche schätzt, ist eine solche, bis ein Plan oder ein Aufmaß die Größe zeigt. Eine Anlage zählt nach Stück: Ihre Menge kommt aus keiner Fläche
    ausFlaechen = geschaetzt.filter((z) => z.quelle === 'wissen' && ['m', 'm²', 'm³'].includes(z.einheit));
  const luecken: Record<number, string[]> = {
    100: haus.nutzflaeche > 0 || haus.bgf > 0 || zeilen.length ? [] : ['Wohn- oder Nutzfläche'],
    200: haus.bgf > 0 || zeilen.length ? [] : ['Brutto-Grundfläche'],
    300: zeilen.length ? [...n(ohneMenge, 'Bauteil ohne Menge', 'Bauteile ohne Menge'), ...n(ausFlaechen, 'Menge nur aus Flächen geschätzt, nicht aus einem Plan', 'Mengen nur aus Flächen geschätzt, nicht aus einem Plan')] : ['Bauteile mit Menge'],
    400: [...n(ohneAufbau, 'Bauteil ohne Aufbau mit Positionen', 'Bauteile ohne Aufbau mit Positionen'), ...n(geschaetzt, 'Menge nur geschätzt (Belegstufe C, D oder ohne Beleg)', 'Mengen nur geschätzt (Belegstufe C, D oder ohne Beleg)')],
  };
  const stufen = [100, 200, 300, 400], erste = stufen.findIndex((g) => luecken[g]!.length), grad = erste < 0 ? 400 : erste === 0 ? 0 : stufen[erste - 1]!, braucht = BRAUCHT[stufe] ?? null;
  return { grad, braucht, reicht: braucht == null || grad >= braucht, fehlt: braucht == null ? [] : stufen.filter((g) => g <= braucht).flatMap((g) => luecken[g]!) };
}
/** Welche Stufe zu den Mengen passt (Entscheidung von Matthias, 25.12.2026: vorschlagen, gewählt wird von Hand): die höchste, für die der Grad reicht.
 *  Kostenanschlag und Kostenfeststellung hängen an Angeboten und Rechnungen, nicht an den Mengen – sie werden weder vorgeschlagen noch ersetzt. null: kein Vorschlag. */
export function stufeNachGrad(stufe: string, g: Grad): string | null {
  if (!(stufe in BRAUCHT) || stufe === 'anschlag') return null;
  const passt = ['voranschlag', 'berechnung', 'schaetzung', 'rahmen'].find((s) => BRAUCHT[s]! <= g.grad) ?? null;
  return passt && passt !== stufe ? passt : null;
}
/** Ist die Menge gemessen, dokumentiert oder aus einem Plan? */
export const istBelegt = (stufe: unknown): boolean => stufe === 'A' || stufe === 'B';

/** Der Name einer Stufe im Satz: „für die Kostenberechnung“, „des Kostenrahmens“. */
export function stufeImSatz(wert: string): { fuer: string; ziel: string } {
  const t = STUFEN.find((x) => x.wert === wert)?.titel ?? 'Stufe';
  return /(ung|Stufe)$/.test(t) ? { fuer: `die ${t}`, ziel: `der ${t}` } : { fuer: `den ${t}`, ziel: `des ${t}s` };
}
const BAND = { gruen: ['im Ziel', 'gut'], gelb: ['am Rand des Ziels', 'warn'], rot: ['außerhalb des Ziels', 'gefahr'] } as const;
/** Wie das Band der Genauigkeit zu lesen ist. Es rechnet mit den Mengen, die dastehen – reichen die für die Stufe noch nicht, sagt „im Ziel“ das Falsche
 *  (25.12.2026: ein nur aus Flächen geschätztes Haus stand grün „im Ziel der Kostenberechnung“). Ohne Grad (Excel-Liste): nur das Band. */
export function urteilVon(ampel: Genauigkeit['ampel'], stufe: string, grad: Grad | null): { text: string; kurz: string; klasse: string } {
  const [kurz, klasse] = BAND[ampel], n = stufeImSatz(stufe);
  return grad && !grad.reicht ? { text: `mit den Mengen, die dastehen – für ${n.fuer} reichen sie noch nicht`, kurz: 'Mengen reichen noch nicht', klasse: klasse === 'gut' ? 'warn' : klasse } : { text: `${kurz} ${n.ziel}`, kurz, klasse };
}
