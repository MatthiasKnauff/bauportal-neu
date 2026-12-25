// Gebäudewissen – mehrere plausible Gebäude zugleich. Solange Eigenschaften offen sind, werden wenige ganze Gebäudevarianten
// durchgerechnet, jede mit ihrem Gewicht; daraus kommt die Bandbreite statt einer Zahl. Eine gemeinsame Annahme zählt nur einmal:
// ist der Wandaufbau falsch, sind alle Wände zugleich falsch – einzeln gestreute Werte würden die Bandbreite zu eng machen.
// Offene Entscheidungen (unentschieden) haben kein Gewicht: sie erscheinen als getrennte Wahlmöglichkeiten, nicht als Streuung.
import type { Aussage, Wert } from './aussagen';

export interface Moeglich { wert: Wert; gewicht: number }
/** Eine offene Eigenschaft mit ihren Möglichkeiten. Hängen die Möglichkeiten an anderen Eigenschaften (`nach` – die Dämmstärke daran, ob
 *  gedämmt ist; der Stein an der Bauart; die Dicke an Bauart und Stein), stehen sie je Wertekombination der anderen in `je` (Werte in der
 *  Reihenfolge von `von`, mit „|“ verbunden); für jede andere Kombination gilt `moeglich`. */
export interface OffeneEigenschaft { name: string; moeglich: Moeglich[]; nach?: { von: string[]; je: Record<string, Moeglich[]> } }
export interface Variante { werte: Record<string, Wert>; gewicht: number }
export interface Band { von: number; mitte: number; bis: number; varianten: number; abgedeckt: number /* Anteil des Gewichts in den gerechneten Varianten */ }

/** Aus den offenen Aussagen zu einer Eigenschaft ihre Möglichkeiten. Aussagen mit Bedingung (`wenn`) werden nach den Werten ihrer
 *  Bedingungen geordnet; `name(e)` gibt den Namen einer anderen Eigenschaft desselben Elements. */
export function alsOffen(name: string, moeglich: Aussage[], nameVon: (eigenschaft: string) => string = (e) => e): OffeneEigenschaft {
  const frei = moeglich.filter((m) => !m.wenn?.length), bedingt = moeglich.filter((m) => m.wenn?.length);
  const liste = (ms: Aussage[]): Moeglich[] => ms.map((m) => ({ wert: m.wert, gewicht: m.gewicht ?? 1 / ms.length }));
  if (!bedingt.length) return { name, moeglich: liste(frei) };
  const von = bedingt[0]!.wenn!.map((b) => b.eigenschaft), je: Record<string, Aussage[]> = {};
  for (const m of bedingt) (je[von.map((e) => String(m.wenn!.find((b) => b.eigenschaft === e)?.wert ?? '')).join('|')] ??= []).push(m);
  const sonst = bedingt.find((m) => m.sonst !== undefined)?.sonst;
  return { name, moeglich: frei.length ? liste(frei) : sonst !== undefined ? [{ wert: sonst, gewicht: 1 }] : [], nach: { von: von.map(nameVon), je: Object.fromEntries(Object.entries(je).map(([k, ms]) => [k, liste(ms)])) } };
}

/** Abhängige Eigenschaften auflösen, soweit ihre Bezüge feststehen – als feste Aussage (`fest`) oder weil dem Bezug nur ein Wert bleibt.
 *  Stehen die Bezüge nur zum Teil fest, bleibt von `je`, was dazu noch passt; passt nichts mehr, gilt `moeglich`. Was danach noch `nach`
 *  trägt, hängt an einer Eigenschaft, die selbst offen ist. */
export function loese(offen: OffeneEigenschaft[], fest: Record<string, Wert> = {}): OffeneEigenschaft[] {
  let liste = offen;
  for (;;) {
    let geaendert = false;
    const stand = liste;
    /** Welche Werte eine Eigenschaft noch haben kann – steht sie fest (oder fehlt jede Aussage), der eine. */
    const kann = (n: string): Set<string> => { const p = stand.find((o) => o.name === n); return new Set(p ? [...p.moeglich, ...Object.values(p.nach?.je ?? {}).flat()].map((m) => String(m.wert)) : [String(fest[n] ?? '')]); };
    liste = stand.map((o) => {
      if (!o.nach) return o;
      const mengen = o.nach.von.map(kann);
      if (mengen.every((m) => m.size === 1)) { geaendert = true; return { name: o.name, moeglich: o.nach.je[mengen.map((m) => [...m][0]).join('|')] ?? o.moeglich }; }
      const passt = Object.entries(o.nach.je).filter(([lage]) => { const teile = lage.split('|'); return mengen.every((m, i) => m.has(teile[i] ?? '')); });
      if (!passt.length) { geaendert = true; return { name: o.name, moeglich: o.moeglich }; }
      if (passt.length < Object.keys(o.nach.je).length) { geaendert = true; return { ...o, nach: { von: o.nach.von, je: Object.fromEntries(passt) } }; }
      return o;
    });
    if (!geaendert) return liste;
  }
}

/** Die gewichtigsten Kombinationen, höchstens `grenze` Stück. Beste-zuerst-Suche: bei vielen offenen Eigenschaften wird nicht
 *  alles aufgezählt, sondern nur das Wahrscheinlichste – der Rest steht als „nicht abgedeckt“ im Band. Abhängige Eigenschaften werden
 *  nach den Werten ihres Bezugs aufgeteilt: je Wert ein eigener Fall, in dem die abhängige eine gewöhnliche Eigenschaft ist. */
export function varianten(offen: OffeneEigenschaft[], grenze = 64, fest: Record<string, Wert> = {}): Variante[] {
  const klar = loese(offen, fest);
  for (const abh of klar.filter((o) => o.nach)) {
    const bezug = klar.find((p) => abh.nach!.von.includes(p.name) && !p.nach && p.moeglich.length > 1);
    if (!bezug) continue;   // hängt an einer Eigenschaft, die selbst erst aufgeteilt werden muss
    return bezug.moeglich.flatMap((m) => varianten(klar.map((o) => (o === bezug ? { name: o.name, moeglich: [{ wert: m.wert, gewicht: 1 }] } : o)), grenze, fest).map((v) => ({ werte: v.werte, gewicht: v.gewicht * m.gewicht })))
      .sort((a, b) => b.gewicht - a.gewicht).slice(0, grenze);
  }
  // eine Eigenschaft ohne Möglichkeit gibt es in diesem Fall nicht – sie fehlt dann in den Werten
  const sortiert = klar.filter((o) => o.moeglich.length).map((o) => ({ name: o.name, m: [...o.moeglich].sort((a, b) => b.gewicht - a.gewicht) }));
  if (!sortiert.length) return [{ werte: {}, gewicht: 1 }];
  const gew = (ix: number[]) => ix.reduce((g, i, k) => g * sortiert[k]!.m[i]!.gewicht, 1);
  // am Rand steht jede Kombination mit ihrem Gewicht – es wird einmal gerechnet, nicht bei jedem Vergleich
  const start = sortiert.map(() => 0), rand: { ix: number[]; g: number }[] = [{ ix: start, g: gew(start) }], gesehen = new Set([start.join(',')]), aus: Variante[] = [];
  while (rand.length && aus.length < grenze) {
    let b = 0; for (let i = 1; i < rand.length; i++) if (rand[i]!.g > rand[b]!.g) b = i;
    const { ix, g } = rand.splice(b, 1)[0]!;
    aus.push({ werte: Object.fromEntries(sortiert.map((s, k) => [s.name, s.m[ix[k]!]!.wert])), gewicht: g });
    for (let k = 0; k < ix.length; k++) {
      if (ix[k]! + 1 >= sortiert[k]!.m.length) continue;
      const n = [...ix]; n[k]!++; const key = n.join(',');
      if (!gesehen.has(key)) { gesehen.add(key); rand.push({ ix: n, g: gew(n) }); }
    }
  }
  return aus;
}

/** Bandbreite eines Ergebnisses über die Varianten: gewichtetes 10-, 50- und 90-%-Quantil. */
export function band(vs: Variante[], ergebnis: (v: Variante) => number | undefined): Band | null {
  const p = vs.map((v) => ({ x: ergebnis(v), g: v.gewicht })).filter((q): q is { x: number; g: number } => typeof q.x === 'number' && Number.isFinite(q.x)).sort((a, b) => a.x - b.x);
  if (!p.length) return null;
  const summe = p.reduce((s, q) => s + q.g, 0);
  const quantil = (anteil: number) => { let s = 0; for (const q of p) { s += q.g; if (s >= anteil * summe - 1e-12) return q.x; } return p.at(-1)!.x; };
  return { von: quantil(0.1), mitte: quantil(0.5), bis: quantil(0.9), varianten: p.length, abgedeckt: Math.min(1, vs.reduce((s, v) => s + v.gewicht, 0)) };
}

/** Eine Verteilung als Stützstellen (Wert, Gewicht). */
export type Verteilung = { x: number; g: number }[];
/** Mittelwert und Varianz einer Verteilung (die Gewichte müssen nicht auf 1 summieren). */
export function mittelwert(v: Verteilung): number { const g = v.reduce((s, p) => s + p.g, 0); return g > 0 ? v.reduce((s, p) => s + p.g * p.x, 0) / g : 0; }
/** Um den ersten Wert verschoben gerechnet. Unterscheiden sich die Werte nur im Rest der Rundung (dieselben Kosten, in anderer Reihenfolge
 *  zusammengezählt), ist die Varianz genau 0 – sonst erschiene der Rest bei den Rückfragen als „klärt 100 %“. */
export function varianz(v: Verteilung): number {
  const g = v.reduce((s, p) => s + p.g, 0), x0 = v[0]?.x ?? 0;
  if (!(g > 0) || v.every((p) => Math.abs(p.x - x0) <= 1e-9 * Math.abs(x0))) return 0;
  const m = v.reduce((s, p) => s + p.g * (p.x - x0), 0) / g;
  return v.reduce((s, p) => s + p.g * (p.x - x0 - m) ** 2, 0) / g;
}
/** Varianz im Mittel, wenn bekannt wäre, in welchem Teil einer Aufteilung der Zustand liegt: Σ Anteil × Varianz im Teil.
 *  Sie ist nie größer als die Varianz des Ganzen – mehr zu wissen macht die Streuung im Mittel nicht größer. */
export function varianzNach(teile: Verteilung[]): number {
  const g = teile.map((t) => t.reduce((s, p) => s + p.g, 0)), summe = g.reduce((s, x) => s + x, 0);
  return summe > 0 ? teile.reduce((s, t, i) => s + g[i]! * varianz(t), 0) / summe : 0;
}

/** Eine Rückfrage mit ihrer Wirkung: `anteil` ist der Teil der Varianz des Ergebnisses, der im Mittel wegfällt, wenn die Eigenschaft bekannt
 *  wäre; `gewinn` dasselbe als Rückgang der Standardabweichung in der Einheit des Ergebnisses. */
export interface Rueckfrage { name: string; streuungJetzt: number; streuungDanach: number; gewinn: number; anteil: number }

/** Rückfragen nach Wirkung: Welchen Anteil der Streuung erklärt eine Eigenschaft? Gemessen an der Varianz (erwartete Varianzminderung – der
 *  Empfindlichkeitsindex erster Ordnung der varianzbasierten Sensitivitätsanalyse). Die Breite der Spanne taugt dafür nicht: Bei schiefen
 *  Verteilungen kann sie im Mittel wachsen, wenn man mehr weiß. Es bleibt Empfindlichkeit, kein Informationswert im strengen Sinn – der
 *  bräuchte eine Entscheidung mit Alternativen. */
export function rueckfragen(offen: OffeneEigenschaft[], ergebnis: (v: Variante) => number | undefined, grenze = 64): Rueckfrage[] {
  const punkte = (vs: Variante[]): Verteilung => vs.flatMap((v) => { const x = ergebnis(v); return typeof x === 'number' && Number.isFinite(x) ? [{ x, g: v.gewicht }] : []; });
  const vs = varianten(offen, grenze), jetzt = varianz(punkte(vs));
  return offen.map((o) => {
    const danach = varianzNach([...new Set(vs.map((v) => v.werte[o.name]))].map((w) => punkte(vs.filter((v) => v.werte[o.name] === w))));
    return { name: o.name, streuungJetzt: Math.sqrt(jetzt), streuungDanach: Math.sqrt(danach), gewinn: Math.sqrt(jetzt) - Math.sqrt(danach), anteil: jetzt > 0 ? Math.max(0, jetzt - danach) / jetzt : 0 };
  }).sort((x, y) => y.anteil - x.anteil);
}

/** Auf höchstens `max` Stützstellen verdichten: Nachbarn zusammenlegen (gewichtetes Mittel) – die Quantile bleiben erhalten. */
export function verdichte(v: Verteilung, max = 256): Verteilung {
  const p = [...v].sort((a, b) => a.x - b.x);
  if (p.length <= max) return p;
  const summe = p.reduce((s, q) => s + q.g, 0), je = summe / max, aus: Verteilung = [];
  let g = 0, xg = 0;
  for (const q of p) { g += q.g; xg += q.x * q.g; if (g >= je - 1e-15) { aus.push({ x: xg / g, g }); g = 0; xg = 0; } }
  if (g > 0) aus.push({ x: xg / g, g });
  return aus;
}
/** Summe zweier unabhängiger Größen: jede Stützstelle mit jeder (Faltung), danach verdichtet. */
export function falte(a: Verteilung, b: Verteilung, max = 256): Verteilung {
  const aus: Verteilung = [];
  for (const p of a) for (const q of b) aus.push({ x: p.x + q.x, g: p.g * q.g });
  return verdichte(aus, max);
}
/** Band (10 % · 50 % · 90 %) einer Verteilung. */
export function bandAus(v: Verteilung, varianten: number, abgedeckt: number): Band | null {
  const p = [...v].sort((a, b) => a.x - b.x);
  if (!p.length) return null;
  const summe = p.reduce((s, q) => s + q.g, 0);
  const quantil = (anteil: number) => { let s = 0; for (const q of p) { s += q.g; if (s >= anteil * summe - 1e-12) return q.x; } return p.at(-1)!.x; };
  return { von: quantil(0.1), mitte: quantil(0.5), bis: quantil(0.9), varianten, abgedeckt };
}
