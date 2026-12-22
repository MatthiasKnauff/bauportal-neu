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

/** Rückfragen nach Wirkung: Um wie viel schrumpft die Bandbreite im Mittel, wenn diese eine Eigenschaft bekannt wäre?
 *  Das ist Empfindlichkeit, kein Informationswert im strengen Sinn – der bräuchte eine Entscheidung mit Alternativen. */
export function rueckfragen(offen: OffeneEigenschaft[], ergebnis: (v: Variante) => number | undefined, grenze = 64): { name: string; breiteJetzt: number; breiteDanach: number; gewinn: number }[] {
  const alle = band(varianten(offen, grenze), ergebnis);
  if (!alle) return [];
  const jetzt = alle.bis - alle.von;
  return offen.map((o) => {
    const rest = offen.filter((x) => x !== o);
    const danach = o.moeglich.reduce((s, m) => {
      const b = band(varianten(rest, grenze).map((v) => ({ werte: { ...v.werte, [o.name]: m.wert }, gewicht: v.gewicht })), ergebnis);
      return s + m.gewicht * (b ? b.bis - b.von : 0);
    }, 0);
    return { name: o.name, breiteJetzt: jetzt, breiteDanach: danach, gewinn: jetzt - danach };
  }).sort((a, b) => b.gewinn - a.gewinn);
}

/** Eine Verteilung als Stützstellen (Wert, Gewicht). */
export type Verteilung = { x: number; g: number }[];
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
