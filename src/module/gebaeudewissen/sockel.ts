// Gebäudewissen – der Sockel zu einer neuen Fassadendämmung (Entscheidung von Matthias, 26.12.2026): Er zählt von selbst mit, als Annahme gekennzeichnet, und
// lässt sich abschalten. Woraus er besteht und wie hoch er ist, sagt die Bauteilvorlage 335.14 „Sockelbekleidung“. Die Wandflächen beginnen am Fußboden des
// Erdgeschosses (das Flächenschätzverfahren rechnet die Fassade je beheiztem Geschoss): Mit Keller liegt der Sockel darunter und kommt dazu, ohne Keller ist er
// der unterste Streifen der Wand. Der Dachüberstand steht nur als Hinweis am Ergebnis – ob er reicht, weiß niemand. Reine Rechnung.
import { optionText, standardWahl, type Teil, type VorlageDaten } from '../gebaeudemodell/baukasten';

export const VORLAGE_SOCKEL = '335.14';
/** Am Gebäude, für „Geplant“: ja oder nein – ohne Antwort zählt er mit. */
export const SOCKEL = 'sockel';
/** An der Wand im Erdgeschoss: Höhe des Sockels, Höhe des Geschosses, und ob er in der Wandfläche steckt. */
export const SOCKEL_HOEHE = 'sockel_hoehe_m', GESCHOSSHOEHE = 'geschosshoehe_m', SOCKEL_LAGE = 'sockel_lage';
/** Höhe nach dem Bezug der Vorlage („Länge × Sockelhöhe ca. 0,6 m“). */
export const HOEHE = 0.6;

export interface Sockellage { id: string; name: string; text: string; teile: Teil[] }
/** Die Lagen des Sockels je m² zu einer Fassadendämmung von `cm`: die dickste Sockeldämmung der Vorlage, die nicht dicker ist als die Fassade (ein Sockel springt
 *  zurück, nie vor), sonst die dünnste; das Übrige wie im Katalog üblich. Leer: keine neue Dämmung, oder der Baukasten hat die Vorlage nicht. */
export function sockelLagen(k: { vorlagen: { sockel?: VorlageDaten }; luecke?: (text: string) => void }, cm: number): Sockellage[] {
  const v = k.vorlagen.sockel;
  if (!(cm > 0)) return [];
  if (!v) { k.luecke?.(`Sockel: Dem Bauteil-Baukasten fehlt die Vorlage ${VORLAGE_SOCKEL}`); return []; }
  const ab = standardWahl(v);
  return [...(v.fest.length ? [{ id: 'fest', name: 'Abdichtung', text: 'Sockelabdichtung', teile: v.fest }] : []), ...v.schichten.flatMap((s, i): Sockellage[] => {
    const dick = s.optionen.map((o, j) => ({ j, cm: Number(/(\d+(?:,\d+)?) cm/.exec(optionText(o))?.[1]?.replace(',', '.') ?? NaN) })).filter((x) => x.cm > 0).sort((x, y) => x.cm - y.cm);
    const o = s.optionen[/dämm/i.test(s.name) && dick.length ? (dick.filter((x) => x.cm <= cm).pop() ?? dick[0]!).j : ab[i]!]!;
    return o.teile.length ? [{ id: s.name, name: s.name, text: optionText(o), teile: o.teile }] : [];
  })];
}
