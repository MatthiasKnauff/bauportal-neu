// Zahlen, wie man sie hier schreibt: Komma als Dezimalzeichen, Punkte als Tausender („850.000,00“, „850.000“); ohne Komma bleibt ein
// einzelner Punkt Dezimalpunkt („3.5“, „52.50“). Der eine Leser für alle Eingabefelder – Oberfläche, Fachmodule und Server.

/** Zahl aus einer Eingabe – null, wenn nichts dasteht, NaN, wenn es keine Zahl ist. */
export function zahlLesen(roh: unknown): number | null {
  if (typeof roh === 'number') return roh;
  const t = String(roh ?? '').replace(/\s/g, '');
  if (!t) return null;
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'));
  // eine Tausendergruppe beginnt nie mit 0: „0.125“ ist ein Achtel
  return /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '')) : Number(t);
}
/** Zahl größer als 0 aus einer Eingabe – sonst null (Flächen, Anzahlen, Löhne). */
export const positiveZahl = (roh: unknown): number | null => { const n = zahlLesen(roh); return n != null && Number.isFinite(n) && n > 0 ? n : null; };
