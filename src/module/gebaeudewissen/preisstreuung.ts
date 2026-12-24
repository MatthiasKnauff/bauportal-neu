// Gebäudewissen – wie weit Angebotspreise um das mittlere Angebot streuen. Die Zahlen stehen im Katalog „Streuung der Angebotspreise“ (Plan-
// Dokument, Punkt 13; gemessen an den Angeboten eigener Projekte), hier steht nur, wie damit gerechnet wird. Es sind Angebots-, keine
// Abrechnungspreise, und es ist die Streuung UM den mittleren Angebotspreis – ob der Katalogpreis selbst in der Mitte liegt, ist damit nicht gesagt.
import type { Werte } from '../../kern/modell';

/** `gewerk`: Summe eines Gewerks gegen das mittlere Angebot, als Verteilung (Faktor, Anteil). Die Preise eines Bieters hängen zusammen – deshalb
 *  gleicht sich die Streuung über ein Gewerk nur teilweise aus. `guenstigstes`: Das günstigste Angebot im Verhältnis zum mittleren. */
export interface Preisstreuung { gewerk: [number, number][]; guenstigstes: number | null; quelle: string }
/** Aus den Einträgen des Katalogs. null: Er ist nicht eingespielt. */
export function preisstreuungAus(eintraege: Werte[]): Preisstreuung | null {
  const je = (art: string) => eintraege.filter((w) => w.art === art), gewerk = je('gewerk').map((w): [number, number] => [Number(w.faktor), Number(w.anteil)]).sort((a, b) => a[0] - b[0]);
  const summe = gewerk.reduce((s, [, a]) => s + a, 0), guenstig = Number(je('guenstigstes')[0]?.faktor);
  return summe > 0 ? { gewerk: gewerk.map(([f, a]) => [f, a / summe]), guenstigstes: guenstig > 0 ? guenstig : null, quelle: String(je('gewerk')[0]!.quelle ?? '') } : null;
}
/** Zwischen welchen Faktoren die mittleren 80 % der Gewerksummen liegen. */
export function spanneAmMarkt(p: Preisstreuung): [number, number] {
  const bei = (q: number) => { let s = 0; for (const [f, a] of p.gewerk) { s += a; if (s >= q - 1e-9) return f; } return p.gewerk.at(-1)![0]; };
  return [bei(0.1), bei(0.9)];
}
