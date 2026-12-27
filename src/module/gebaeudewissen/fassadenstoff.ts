// Gebäudewissen: woraus die neue Dämmung der Fassade ist. Das Konzept verlangt Varianten in der Bibliothek, „keine einzelne Standardlösung“ – jede ist
// eine Vorlage „WDVS …“ des Bauteil-Baukastens mit ihren Dicken, Positionen und dem, was dazugehört (Brandriegel nur bei EPS). Gewählt wird für das ganze Haus,
// die Dicke auch je Geschoss. Hier stehen nur Namen und wo sie im Baukasten stehen, keine Zahlen.
import { optionText, type VorlageDaten } from '../gebaeudemodell/baukasten';

/** Eigenschaft der Aussage (Zustand geplant); ohne sie ist es EPS wie bisher. */
export const DAEMMSTOFF = 'fassade_daemmstoff', DAEMMSTOFF_UEBLICH = 'eps', ZIEL_DAEMMSTOFF = `ziel_${DAEMMSTOFF}`;
/** `option`: welche Optionen der Schicht „Dämmung“ zu diesem Stoff gehören – eine Vorlage führt mehrere. */
export const FASSADENSTOFFE: Record<string, { name: string; vorlage: string; option: RegExp }> = {
  eps: { name: 'EPS (Polystyrol)', vorlage: '335.01', option: /^EPS/ },
  mw: { name: 'Mineralwolle-Platte', vorlage: '335.02', option: /^Mineralwolle-Platte/ },
  lamelle: { name: 'Mineralwolle-Lamelle', vorlage: '335.02', option: /^Mineralwolle-Lamelle/ },
  mineral: { name: 'Mineraldämmplatte', vorlage: '335.02', option: /^Mineraldämmplatte/ },
  holzfaser: { name: 'Holzfaser', vorlage: '335.03', option: /^Holzfaser auf Massivwand/ },
  resol: { name: 'Resol/PIR', vorlage: '335.03', option: /^Resol/ },
  hanf: { name: 'Hanf', vorlage: '335.03', option: /^Hanf/ },
  kork: { name: 'Backkork', vorlage: '335.03', option: /^Backkork/ },
};
const istDaemmung = (name: string) => /dämm/i.test(name);
const CM = /,? ?(\d+) cm\b/;

/** Je Stoff seine Vorlage, darin nur seine Dämmung. Was der Baukasten (noch) nicht hat, fehlt. */
export function fassadenvorlagen(lies: (code: string) => VorlageDaten | null): Record<string, VorlageDaten> {
  return Object.fromEntries(Object.entries(FASSADENSTOFFE).flatMap(([stoff, s]) => {
    const v = lies(s.vorlage), nur = v && { ...v, schichten: v.schichten.map((x) => (istDaemmung(x.name) ? { ...x, optionen: x.optionen.filter((o) => s.option.test(optionText(o))) } : x)) };
    return nur?.schichten.some((x) => istDaemmung(x.name) && x.optionen.length) ? [[stoff, nur]] : [];
  }));
}
/** Was zur Wahl steht: der Stoff, wie ihn der Baukasten nennt, und in welchen Dicken es ihn gibt. */
export const fassadenwahl = (vorlagen: Record<string, VorlageDaten> | undefined): { wert: string; text: string; staerken: number[] }[] => Object.entries(vorlagen ?? {}).map(([wert, v]) => {
  const texte = v.schichten.find((x) => istDaemmung(x.name))!.optionen.map(optionText);
  return { wert, text: texte[0]!.replace(CM, ''), staerken: [...new Set(texte.flatMap((t) => { const m = CM.exec(t); return m ? [Number(m[1])] : []; }))].sort((a, b) => a - b) };
});
/** Die Dicke, die beim Wechsel des Stoffs gilt: dieselbe, wenn es sie gibt, sonst die nächste dickere, sonst die dickste. Keine Dämmung bleibt keine. */
export const passendeDicke = (cm: number, staerken: number[]): number => (!(cm > 0) || staerken.includes(cm) ? cm : staerken.find((x) => x > cm) ?? staerken.at(-1) ?? cm);
