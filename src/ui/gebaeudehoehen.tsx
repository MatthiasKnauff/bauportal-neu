// Ebene „Gebäudehöhen“ (Wunsch 05.12.2026: die Nachbarn wie im 3D des Gebäudemodells auch auf der Karte; seit 09.12.2026 eine Ebene der
// Ebenenwahl wie die anderen – schichten, Deckkraft, ein/aus): je Gebäude die Grundfläche aus dem 3D-Gebäudemodell LoD2 nach Höhe getönt,
// ganz nah dran mit der Höhe in m. Zeichnet das Bauportal selbst (kein Kartendienst); der Baustein Karte setzt sie an ihre Stelle der Schichtung.
import { kommaText } from '../kern/werttext';
import { For, Show, createEffect, createMemo, createSignal, type JSX } from 'solid-js';
import { ruf } from './unterbau/api';

type Hoehe = { k: string; ring: [number, number][]; hoehe: number };
// je 100-m-Abschnitt der Mitte einmal geholt (der Server liefert 250 m ringsum) – für alle Karten der Sitzung gemeinsam
const geladen = new Map<string, Hoehe[]>();
const [stand, setStand] = createSignal(0);
function holen(e: number, n: number) {
  const k = `${Math.round(e / 100) * 100}|${Math.round(n / 100) * 100}`;
  if (geladen.has(k)) return;
  geladen.set(k, []);
  ruf<{ gebaeude: Hoehe[] }>('/api/grundstueck/hoehen', { e, n }).then((r) => { geladen.set(k, r.gebaeude); setStand(stand() + 1); }, () => geladen.delete(k));
}
const flaecheVon = (ring: [number, number][]) => Math.abs(ring.reduce((s, [x, y], i) => { const [x2, y2] = ring[(i + 1) % ring.length]!; return s + x * y2 - x2 * y; }, 0) / 2);
const ton = (h: number) => `hsl(220 45% ${Math.round(88 - Math.min(1, h / 30) * 50)}%)`;

/** Die Zeichnung: alle geladenen Gebäude (doppelte aus benachbarten Abschnitten nur einmal), hell (niedrig) bis dunkel (30 m und mehr).
 *  bild rechnet UTM 32 in die Lage im Bild um; mitte: wo die Karte steht (lädt nach); mpp: Meter je Bildpunkt (Höhen als Zahl erst ganz nah). */
export function Gebaeudehoehen(q: { bild: (e: number, n: number) => [number, number]; mitte: { e: number; n: number }; mpp: number }): JSX.Element {
  createEffect(() => holen(q.mitte.e, q.mitte.n));
  const alle = createMemo(() => { stand(); const m = new Map<string, Hoehe>(); for (const L of geladen.values()) for (const g of L) m.set(g.k, g); return [...m.values()]; });
  return <For each={alle()}>{(g) => { const pkt = () => g.ring.map(([e, n]) => q.bild(e, n));
    const mitte = () => { const p = pkt(); return [p.reduce((s, x) => s + x[0], 0) / p.length, p.reduce((s, x) => s + x[1], 0) / p.length]; };
    return <g><polygon class="gk-hoehe" points={pkt().map((x) => x.join(',')).join(' ')} fill={ton(g.hoehe)} />
      <Show when={q.mpp <= 0.4 && flaecheVon(g.ring) > 40}><text class="gk-hoehe-text" x={mitte()[0]} y={mitte()[1]}>{kommaText(g.hoehe)} m</text></Show></g>; }}</For>;
}
