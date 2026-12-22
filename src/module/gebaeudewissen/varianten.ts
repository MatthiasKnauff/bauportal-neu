// Gebäudewissen – mehrere plausible Gebäude zugleich. Solange Eigenschaften offen sind, werden wenige ganze Gebäudevarianten
// durchgerechnet, jede mit ihrem Gewicht; daraus kommt die Bandbreite statt einer Zahl. Eine gemeinsame Annahme zählt nur einmal:
// ist der Wandaufbau falsch, sind alle Wände zugleich falsch – einzeln gestreute Werte würden die Bandbreite zu eng machen.
// Offene Entscheidungen (unentschieden) haben kein Gewicht: sie erscheinen als getrennte Wahlmöglichkeiten, nicht als Streuung.
import type { Aussage, Wert } from './aussagen';

export interface OffeneEigenschaft { name: string; moeglich: { wert: Wert; gewicht: number }[] }
export interface Variante { werte: Record<string, Wert>; gewicht: number }
export interface Band { von: number; mitte: number; bis: number; varianten: number; abgedeckt: number /* Anteil des Gewichts in den gerechneten Varianten */ }

export const alsOffen = (name: string, moeglich: Aussage[]): OffeneEigenschaft => ({ name, moeglich: moeglich.map((m) => ({ wert: m.wert, gewicht: m.gewicht ?? 1 / moeglich.length })) });

/** Die gewichtigsten Kombinationen, höchstens `grenze` Stück. Beste-zuerst-Suche: bei vielen offenen Eigenschaften wird nicht
 *  alles aufgezählt, sondern nur das Wahrscheinlichste – der Rest steht als „nicht abgedeckt“ im Band. */
export function varianten(offen: OffeneEigenschaft[], grenze = 64): Variante[] {
  const sortiert = offen.map((o) => ({ name: o.name, m: [...o.moeglich].sort((a, b) => b.gewicht - a.gewicht) }));
  if (!sortiert.length) return [{ werte: {}, gewicht: 1 }];
  const gew = (ix: number[]) => ix.reduce((g, i, k) => g * sortiert[k]!.m[i]!.gewicht, 1);
  const start = sortiert.map(() => 0), rand: number[][] = [start], gesehen = new Set([start.join(',')]), aus: Variante[] = [];
  while (rand.length && aus.length < grenze) {
    let b = 0; for (let i = 1; i < rand.length; i++) if (gew(rand[i]!) > gew(rand[b]!)) b = i;
    const ix = rand.splice(b, 1)[0]!;
    aus.push({ werte: Object.fromEntries(sortiert.map((s, k) => [s.name, s.m[ix[k]!]!.wert])), gewicht: gew(ix) });
    for (let k = 0; k < ix.length; k++) {
      if (ix[k]! + 1 >= sortiert[k]!.m.length) continue;
      const n = [...ix]; n[k]!++; const key = n.join(',');
      if (!gesehen.has(key)) { gesehen.add(key); rand.push(n); }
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
export function varianz(v: Verteilung): number { const g = v.reduce((s, p) => s + p.g, 0), m = mittelwert(v); return g > 0 ? v.reduce((s, p) => s + p.g * (p.x - m) ** 2, 0) / g : 0; }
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
    const danach = varianzNach(o.moeglich.map((m) => punkte(vs.filter((v) => v.werte[o.name] === m.wert))));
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
