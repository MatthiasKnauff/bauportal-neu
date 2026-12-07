// Wer ist ein Plotdienst? Wie im bisherigen Bauportal: Kontakte mit der Art „Plotdienst“ (auch eigene Arten wie „Plotservice“)
// oder mit dem Gewerk „Plotdienst“ – im Plotauftrag immer zur Auswahl.
import type { Werte } from '../../kern/modell';

export function istPlotdienst(w: Werte): boolean {
  const plot = (t: unknown) => String(t ?? '').trim().toLowerCase().startsWith('plot');
  return plot(w.art) || String(w.gewerk ?? '').split(/[,;\n]/).some(plot);
}
