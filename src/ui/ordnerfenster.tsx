// Ordner auf dem Dateiserver wählen – der Baustein für alle, die einen Ordner zuordnen (Projektordner in der Verwaltung).
// Dateien aus dem Projektordner wählt der Baustein ProjektDateiWahl (Pläne oder alle Dateien, mit Suche).
// Eigene Datei, damit Dateien, Freigaben und Versand einander nicht im Kreis einbinden (groesse, Eintrag).
import { For, Show, createEffect, createSignal } from 'solid-js';
import { Dialog } from './baukasten/dialog';
import { ruf } from './unterbau/api';

export interface Eintrag { name: string; ordner: boolean; groesse: number; geaendert: string; kennung: string }
export const groesse = (b: number) => (b >= 1048576 ? `${(b / 1048576).toLocaleString('de', { maximumFractionDigits: 1 })} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);

/** Fenster zum Zuordnen: einen Ordner der Freigabe wählen (für alle, die Projekte ändern dürfen). */
export function OrdnerFenster(p: { start: string; onWahl: (pfad: string) => void; onZu: () => void }) {
  const [pfad, setPfad] = createSignal(p.start.split(/[\\/]+/).filter(Boolean).join('/'));
  const [liste, setListe] = createSignal<string[] | null>(null);
  const [stoerung, setStoerung] = createSignal('');
  createEffect(() => {
    const hier = pfad(); setListe(null); setStoerung('');
    ruf<{ ordner: string[] }>(`/api/ablage/ordner?pfad=${encodeURIComponent(hier)}`).then((x) => { if (hier === pfad()) setListe(x.ordner); }, (e: Error) => { if (hier === pfad()) setStoerung(e.message); });
  });
  const teile = () => pfad().split('/').filter(Boolean);
  return (
    <Dialog titel="Ordner auf dem Dateiserver wählen" onAbbrechen={p.onZu}
      knoepfe={<><button class="knopf" onClick={p.onZu}>Abbrechen</button><button class="knopf haupt" disabled={!pfad()} onClick={() => p.onWahl(pfad())}>Diesen Ordner nehmen</button></>}>
      <nav class="krumen" aria-label="Pfad">
        <button onClick={() => setPfad('')}>Freigabe</button>
        <For each={teile()}>{(t, i) => <><span aria-hidden="true">›</span><button onClick={() => setPfad(teile().slice(0, i() + 1).join('/'))}>{t}</button></>}</For>
      </nav>
      <Show when={!stoerung()} fallback={<p class="feld-fehler" role="alert">{stoerung()}</p>}>
        <Show when={liste()} fallback={<p class="still-text">Ordner wird gelesen …</p>}>
          <ul class="ordnerliste">
            <For each={liste()}>{(n) => <li><button onClick={() => setPfad(pfad() ? `${pfad()}/${n}` : n)}>▤ {n}</button></li>}</For>
            <Show when={!liste()!.length}><li class="still-text">Keine Unterordner.</li></Show>
          </ul>
        </Show>
      </Show>
    </Dialog>
  );
}
