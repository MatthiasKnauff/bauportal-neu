// Positionen der Positionsdatenbank nach Nummer – für Aufbauten aus dem Baukasten (Preis, LV-Texte). Die Datenbank liegt nur am Server;
// hier bleiben die einmal geholten Positionen für die Sitzung. `positionenZu` gibt, was da ist, und holt Fehlendes nach (reaktiv).
import { createStore } from 'solid-js/store';
import type { Werte } from '../kern/modell';

const [bekannt, setBekannt] = createStore<Record<string, Werte | null>>({});
const unterwegs = new Set<string>();

async function holen(codes: string[]): Promise<void> {
  for (let i = 0; i < codes.length; i += 200) {
    const teil = codes.slice(i, i + 200);
    try {
      const r = await fetch(`/api/nachschlagen/position?${new URLSearchParams({ codes: JSON.stringify(teil), anzahl: '200' })}`, { credentials: 'same-origin' });
      if (!r.ok) continue;
      const d = (await r.json()) as { zeilen: { werte: Werte }[] };
      const da = new Map(d.zeilen.map((z) => [String(z.werte.code), z.werte]));
      // was der Server nicht kennt, ist nicht im Katalog (null) – es wird nicht wieder gefragt
      setBekannt(Object.fromEntries(teil.map((c) => [c, da.get(c) ?? null])));
    } finally { teil.forEach((c) => unterwegs.delete(c)); }
  }
}

/** Die Positionen zu diesen Nummern, soweit geholt; fehlende werden im Hintergrund geholt. */
export function positionenZu(codes: Iterable<string>): Record<string, Werte | undefined> {
  const neu: string[] = [], aus: Record<string, Werte | undefined> = {};
  for (const c of codes) {
    const w = bekannt[c];
    if (w === undefined) { if (!unterwegs.has(c)) { unterwegs.add(c); neu.push(c); } } else if (w) aus[c] = w;
  }
  if (neu.length) queueMicrotask(() => void holen(neu));
  return aus;
}

/** Sind alle diese Positionen geholt (oder als fehlend bekannt)? */
export const positionenGeholt = (codes: Iterable<string>) => [...codes].every((c) => bekannt[c] !== undefined);
