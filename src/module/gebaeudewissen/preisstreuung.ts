// Gebäudewissen – wie weit Angebotspreise streuen. Gemessen an den Angeboten aus 13 ORCA-Projekten des Büros (Auswertung 22.12.2026):
// 7.351 Einheitspreise zu Positionen mit mindestens drei Angeboten, jeweils im Verhältnis zum mittleren Angebot (Median) der Position;
// dazu 144 Summen ganzer Gewerke (gleiche Bieter, gleiche Positionen). Es sind Angebots-, keine Abrechnungspreise.
// Das ist die Streuung UM den mittleren Angebotspreis – ob der Katalogpreis selbst in der Mitte liegt, ist damit nicht gesagt.
export const PREIS_QUELLE = 'Angebote aus 13 ORCA-Projekten des Büros (7.351 Einheitspreise, 144 Gewerksummen)';

/** Summe eines Gewerks gegen das mittlere Angebot: Stützstellen der gemessenen Verteilung (Faktor, Anteil). Die Preise eines Bieters
 *  hängen zusammen – deshalb gleicht sich die Streuung über ein Gewerk nur teilweise aus (einzelne Position: −34 % bis +46 %). */
export const GEWERK: [number, number][] = [[0.79, 0.075], [0.85, 0.1], [0.94, 0.2], [1, 0.25], [1.09, 0.2], [1.2, 0.1], [1.32, 0.075]];

/** Einzelne Position: 10 % der Angebote liegen unter `von`, 10 % über `bis` (Faktor zum mittleren Angebot) – je nach Größe der Position. */
const POSITION: [number, number, number][] = [[500, 0.61, 1.59], [2000, 0.69, 1.5], [10000, 0.69, 1.34], [Infinity, 0.8, 1.19]];
export function streuungPosition(gesamtpreis: number): { von: number; bis: number } {
  const [, von, bis] = POSITION.find(([grenze]) => gesamtpreis < grenze)!;
  return { von, bis };
}
/** Das günstigste Angebot eines Gewerks lag im Mittel 13 % unter dem mittleren (47 Gewerke, im Mittel 4,8 Bieter). */
export const GUENSTIGSTES = 0.87;
