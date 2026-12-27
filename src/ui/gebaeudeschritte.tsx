// Gebäudeteile (Bestand, Anbau, Aufstockung …) in der Gebäudekarte. Geführt entsteht ein Anbau im Assistenten (ui/wissen/anbau.tsx).
import { Show, createSignal } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { modell } from './unterbau/api';
import { Detailkarte } from './baukasten/detailkarte';
import { Schwebefenster } from './baukasten/schwebefenster';
import { Unterliste } from './baukasten/unterliste';
import { BausteinTeilzeichen } from './gebaeudeteile';
import { sicht } from './unterbau/abgleich';

/** Gebäudeteile in der Gebäudekarte: Bestand und Anbau, Aufstockung … – das Gebäude selbst ist der erste Teil.
 *  Ein Teil nennt nur, was bei ihm anders ist; Klick öffnet ihn im Schwebefenster. */
export function GebaeudeTeile(p: { gebaeude: Zeile }) {
  const [offen, setOffen] = createSignal<string | null>(null);
  const teil = () => (offen() ? sicht.gebaeudeteil?.[offen()!] : undefined);
  const w = () => p.gebaeude.werte;
  return (
    <>
      <Unterliste titel="Weitere Gebäudeteile" objekt="gebaeudeteil" fest={{ gebaeude: p.gebaeude.id, projekt: w().projekt ?? null, version: w().version ?? null }}
        haupt="name" neben={['lage']} platzhalter="Gebäudeteil, z. B. Anbau – eingeben und Enter" gewaehlt={offen()} onWahl={(id) => setOffen(id)} vor={(z) => <BausteinTeilzeichen objekt="gebaeudeteil" zeile={z} />} />
      <p class="still-text klein-text">Nur, wenn das Gebäude aus mehreren Teilen besteht (z. B. Bestand und Anbau). Ein Teil nennt nur, was bei ihm anders ist – sonst gilt das Hauptgebäude. Ein eigenes Gebäude auf demselben Grundstück ist kein Teil: Lege es in der Liste „Gebäude“ an.</p>
      <Show when={teil()}>{(z) => (
        <Schwebefenster titel={`Gebäudeteil ${String(z().werte.name ?? '')}`} schluessel="gebaeudeteil" onZu={() => setOffen(null)}>
          <Detailkarte modell={modell('gebaeudeteil')} zeile={z()} onZu={() => setOffen(null)} verborgen={['projekt', 'version']} />
        </Schwebefenster>
      )}</Show>
    </>
  );
}
