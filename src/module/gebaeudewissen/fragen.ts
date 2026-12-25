// Gebäudewissen – welche Rückfrage als Nächste kommt (Konzept, Teil 2, Abschnitt 6: „nur dort nachfragen, wo fehlende Informationen einen wesentlichen
// Einfluss auf das Ergebnis haben“; Entscheidungen von Matthias, 24.12.2026): Bei mehreren Zwecken zählt der größte Anteil bei irgendeinem davon. Was das
// Haus überhaupt hat (Dachgeschoss ausgebaut, Keller beheizt), kommt vor den Fragen, die daran hängen. Klärt keine Frage mehr als 5 % der Unsicherheit, hört der Assistent auf – die
// Grenze ist gesetzt, nicht belegt. Reine Rechnung.
import type { OffeneEigenschaft } from './varianten';
import type { Durchstich, Zweck } from './wand';

/** Wofür das Ergebnis gebraucht wird – und woran sich eine Rückfrage dafür misst. Ausschreibung: an den Kosten der Positionen, die sich ändern. */
export const ZWECKE = [{ wert: 'kosten', titel: 'Kosten', mass: 'kosten' }, { wert: 'waermeschutz', titel: 'Wärmeschutz', mass: 'waerme' }, { wert: 'ausschreibung', titel: 'Ausschreibung', mass: 'kosten' }, { wert: 'termine', titel: 'Termine', mass: 'tage' }] as const satisfies readonly { wert: string; titel: string; mass: Zweck }[];
export const massVon = (zwecke: string[]): Zweck[] => { const m = [...new Set(ZWECKE.filter((z) => zwecke.includes(z.wert)).map((z) => z.mass))]; return m.length ? m : ['kosten']; };
/** So viel der Unsicherheit muss eine Frage klären, damit der Assistent sie stellt. */
export const GRENZE = 0.05;
/** Was es am Haus gibt, bestimmt, welche Bauteile zählen: Danach wird vor allem gefragt, was daran hängt – erst das Dachgeschoss, dann die Dämmung im Dach. */
const GESTALT: Record<string, string[]> = { dach_oben: ['dachaufbau', 'oberste_decke', 'dach_gedaemmt', 'dach_daemmung_cm', 'ogd_gedaemmt', 'ogd_daemmung_cm', 'dachneigung', 'drempel_m'], unter_eg: ['kellerdecke', 'kd_gedaemmt', 'kd_daemmung_cm'] };
const eigVon = (name: string) => name.split('.').at(-1)!;
/** Welche Fragen einer Frage vorausgehen: die, an denen ihre Möglichkeiten hängen, und die nach der Gestalt des Hauses. */
const vorfragen = (o: OffeneEigenschaft, offen: OffeneEigenschaft[]): string[] => [...(o.nach?.von ?? []), ...offen.filter((x) => GESTALT[eigVon(x.name)]?.includes(eigVon(o.name))).map((x) => x.name)];

/** Eine Eigenschaft steht nie vor der, an der ihre Möglichkeiten hängen: erst „schon gedämmt?“, dann die Dämmstärke; erst die Bauart, dann der Stein. */
export function nachAbhaengigkeit<F extends { name: string }>(fragen: F[], offen: OffeneEigenschaft[]): F[] {
  const l = [...fragen];
  for (let lauf = 0, bewegt = true; bewegt && lauf < offen.length; lauf++) {
    bewegt = false;
    for (const o of offen) for (const n of vorfragen(o, offen)) {
      const i = l.findIndex((f) => f.name === o.name), j = l.findIndex((f) => f.name === n);
      if (i >= 0 && j > i) { l.splice(i, 0, ...l.splice(j, 1)); bewegt = true; }   // die Vorfrage rückt vor, die wichtige nicht nach hinten
    }
  }
  return l;
}

export type Rangfrage = Durchstich['rueckfragen'][number] & { eigenschaft: string; /** Anteil je Maß – der größte steht in `anteil` */ je: { mass: Zweck; anteil: number; folgen: Durchstich['rueckfragen'][number]['folgen'] }[] };
/** Alle offenen Fragen in der Reihenfolge, in der sie zu stellen sind. */
export function rangliste(d: Pick<Durchstich, 'fragen' | 'offen'>, masse: Zweck[]): Rangfrage[] {
  const je = masse.map((mass) => ({ mass, fragen: new Map(d.fragen(mass).map((f) => [f.name, f])) }));
  const alle = [...(je[0]?.fragen.values() ?? [])].map((f): Rangfrage => {
    const x = je.map(({ mass, fragen }) => ({ mass, anteil: fragen.get(f.name)?.anteil ?? 0, folgen: fragen.get(f.name)?.folgen ?? [] }));
    return { ...f, eigenschaft: eigVon(f.name), anteil: Math.max(...x.map((y) => y.anteil)), je: x };
  });
  return nachAbhaengigkeit(alle.sort((x, y) => y.anteil - x.anteil), d.offen);
}
/** Was mit „weiß ich nicht“ beantwortet ist – samt den Fragen, die daran hängen: Wer nicht weiß, ob gedämmt ist, wird nicht nach der Dicke gefragt. */
export function uebergangen(offen: OffeneEigenschaft[], uebersprungen: ReadonlySet<string>): Set<string> {
  const weg = new Set(uebersprungen);
  for (let n = -1; n !== weg.size;) { n = weg.size; for (const o of offen) if (o.nach?.von.some((x) => weg.has(x))) weg.add(o.name); }
  return weg;
}
/** Die Fragen, die der Assistent stellt – ohne die übergangenen und die, die zu wenig bringen. Eine Frage, an der eine lohnende hängt, bleibt dabei. */
export function zuFragen(rang: Rangfrage[], offen: OffeneEigenschaft[], uebersprungen: ReadonlySet<string>): Rangfrage[] {
  const weg = uebergangen(offen, uebersprungen), lohnt = new Set(rang.filter((f) => f.anteil >= GRENZE && !weg.has(f.name)).map((f) => f.name));
  for (let n = -1; n !== lohnt.size;) { n = lohnt.size; for (const o of offen) if (lohnt.has(o.name)) for (const v of vorfragen(o, offen)) if (!weg.has(v)) lohnt.add(v); }
  return rang.filter((f) => lohnt.has(f.name));
}
