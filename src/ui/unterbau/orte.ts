// Koordinaten zu Orten („PLZ Ort“) für „im Umkreis der Baustelle“ – je Gerät einmal beim Server gefragt; was der Server noch
// nachschlagen muss, wird nach einer Weile noch einmal gefragt. Gefragt wird nur, wenn ein Umkreis-Filter gerechnet wird.
import { createSignal } from 'solid-js';
import { ruf } from './api';

type Punkt = { lat: number; lon: number };
const [orte, setOrte] = createSignal(new Map<string, Punkt | null>());
const gefragt = new Set<string>();
let sammel: Set<string> | null = null;

async function fragen(keys: string[], runde = 0): Promise<void> {
  const r = await ruf<{ orte: Record<string, [number, number] | null>; wartend: number }>('/api/orte', { orte: keys }).catch(() => null);
  if (!r) return;
  const neu = new Map(orte());
  for (const [k, p] of Object.entries(r.orte)) neu.set(k, p ? { lat: p[0], lon: p[1] } : null);
  setOrte(neu);
  const offen = keys.filter((k) => !neu.has(k));
  if (offen.length && runde < 60) setTimeout(() => void fragen(offen, runde + 1), 3000);
}

/** Koordinaten eines Orts – undefined: noch nicht da (wird gefragt), null: nicht zu finden. */
export function ortPunkt(schluessel: string): Punkt | null | undefined {
  if (!schluessel) return null;
  const da = orte();
  if (da.has(schluessel)) return da.get(schluessel);
  if (!gefragt.has(schluessel)) {
    gefragt.add(schluessel);
    if (!sammel) { sammel = new Set(); queueMicrotask(() => { const l = [...sammel!]; sammel = null; void fragen(l); }); }
    sammel.add(schluessel);
  }
  return undefined;
}
