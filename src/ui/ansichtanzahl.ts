// Zahl hinter einer Ansicht in der Liste links (wie bisher „Pläne 42 · Planversandliste 7 · Alle Dateien 1.234“): die Ansicht meldet,
// sobald sie es weiß; die Zahl bleibt stehen, wenn man die Ansicht verlässt – je Projekt, damit nach dem Wechsel keine fremde Zahl
// dasteht. Schlüssel „modul.ansicht“.
import { createSignal, untrack } from 'solid-js';
import { projektId } from './projekt';

const [zahlen, setZahlen] = createSignal<Record<string, number>>({});
const k = (schluessel: string) => `${projektId() ?? ''}|${schluessel}`;
export const ansichtAnzahl = (schluessel: string): number | undefined => zahlen()[k(schluessel)] || undefined;
export function anzahlMelden(schluessel: string, n: number) {
  const s = untrack(() => k(schluessel));
  if (untrack(zahlen)[s] !== n) setZahlen((z) => ({ ...z, [s]: n }));
}
