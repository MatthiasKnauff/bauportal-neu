// Der Inhalt der Projektordner auf dem Dateiserver, einmal geholt für alle Stellen, und daraus der Baum zum Wählen eines Ordners
// (Dateien-Ansicht, Ablegen, Kopieren nach …).
import { Show, createEffect, createSignal, on, type JSX } from 'solid-js';
import { createStore } from 'solid-js/store';
import { ruf } from './unterbau/api';
import { Baum, type Knoten } from './baukasten/baum';
import type { Eintrag } from './ordnerfenster';

// Der Inhalt der Projektordner, einmal geholt für alle Stellen (Dateien-Ansicht, Ordner beim Ablegen): Projekt|Pfad -> Einträge
const [inhalt, setInhalt] = createStore<Record<string, Eintrag[]>>({});
const schluessel = (projekt: string, pfad: string) => `${projekt}|${pfad}`;
export const ordnerInhalt = (projekt: string, pfad: string): Eintrag[] | undefined => inhalt[schluessel(projekt, pfad)];
/** Einen Ordner holen (neu: auch wenn er schon da ist) – Fehler gehen an den Aufrufer. */
export async function ordnerHolen(projekt: string, pfad: string, neu = false): Promise<void> {
  if (inhalt[schluessel(projekt, pfad)] && !neu) return;
  setInhalt(schluessel(projekt, pfad), (await ruf<{ eintraege: Eintrag[] }>(`/api/ablage/liste?projekt=${projekt}&pfad=${encodeURIComponent(pfad)}`)).eintraege);
}
export const ordnerVergessen = (projekt: string) => { for (const k of Object.keys(inhalt)) if (k.startsWith(`${projekt}|`)) setInhalt(k, undefined!); };
/** Der Projektordner hat sich auf dem Dateiserver geändert (z. B. Ordnernamen angeglichen): vergessen und die offene Ansicht von vorn lesen. */
export const [ordnerStand, setOrdnerStand] = createSignal(0);
export const ordnerNeuLesen = (projekt: string) => { ordnerVergessen(projekt); setOrdnerStand(ordnerStand() + 1); };
/** Die Unterordner als Knoten für den Baum-Baustein – bis wohin geholt ist; „dazu“: Pfade, die es noch nicht gibt (werden angelegt). */
export function ordnerKnoten(projekt: string, wurzel: string, dazu: string[] = []): Knoten[] {
  const extra = new Set(dazu.flatMap((d) => d.split('/').filter(Boolean).map((_, i, t) => t.slice(0, i + 1).join('/'))));
  const unter = (p: string): Knoten[] => {
    const da = (ordnerInhalt(projekt, p) ?? []).filter((e) => e.ordner).map((e) => e.name);
    const neu = [...extra].filter((x) => x.split('/').length === (p ? p.split('/').length + 1 : 1) && (p ? x.startsWith(`${p}/`) : true) && !da.includes(x.split('/').pop()!)).map((x) => x.split('/').pop()!);
    return [...da.map((n) => ({ n, neu: false })), ...neu.map((n) => ({ n, neu: true }))].map(({ n, neu: istNeu }) => { const kind = p ? `${p}/${n}` : n;
      return { id: kind, titel: istNeu ? `${n} (wird angelegt)` : n, kinder: unter(kind), hatKinder: !istNeu && (!ordnerInhalt(projekt, kind) || (ordnerInhalt(projekt, kind) ?? []).some((e) => e.ordner)) }; });
  };
  return [{ id: '', titel: wurzel, kinder: unter('') }];
}
/** Ein Ordner mit allen darüber, vom Projektordner ('') an */
export const kette = (pfad: string) => ['', ...pfad.split('/').filter(Boolean).map((_, i, t) => t.slice(0, i + 1).join('/'))];
/** Ordner im Projektordner wählen (Baum-Baustein, gleicher Speicher wie die Dateien-Ansicht): der gewählte ist vorausgewählt und aufgeklappt. */
export function OrdnerBaum(p: { projekt: string; wurzel: string; gewaehlt: string; onWahl: (pfad: string) => void; onDoppelklick?: (pfad: string) => void }): JSX.Element {
  const [stoerung, setStoerung] = createSignal('');
  const holen = (pfad: string) => ordnerHolen(p.projekt, pfad).then(() => setStoerung(''), (e: Error) => setStoerung(e.message));
  // der Vorschlag und alles darüber gleich holen, damit er aufgeklappt dasteht
  createEffect(on(() => [p.projekt, p.gewaehlt], () => { for (const x of kette(p.gewaehlt)) if (!x || (ordnerInhalt(p.projekt, x.split('/').slice(0, -1).join('/')) ?? []).some((e) => e.ordner && e.name === x.split('/').pop())) void holen(x); }));
  const offen = kette(p.gewaehlt);
  return (
    <div class="ordner-baum">
      <Show when={!stoerung()} fallback={<p class="feld-fehler" role="alert">{stoerung()}</p>}>
        <Baum titel="Ordnerbaum des Projektordners" knoten={ordnerKnoten(p.projekt, p.wurzel, [p.gewaehlt])} gewaehlt={p.gewaehlt} offen={offen} onWahl={p.onWahl} onDoppelklick={p.onDoppelklick} onAuf={(id) => void holen(id)} symbol={() => '▤'} />
      </Show>
    </div>
  );
}
