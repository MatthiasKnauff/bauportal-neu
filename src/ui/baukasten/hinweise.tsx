// Baustein „Hinweise“: zeigt die kurzen Meldungen unten, auf Wunsch mit einem Knopf (z. B. Rückgängig).
// Gemeldet wird mit hinweis() aus dem Unterbau (unterbau/meldungen.ts).
import { For } from 'solid-js';
import { meldungSchliessen, meldungen } from '../unterbau/meldungen';
import { Kreuz } from './kreuz';

export function Hinweise() {
  return (
    <div class="hinweise" role="status" aria-live="polite">
      <For each={meldungen}>{(h) => (
        <div class="hinweis" classList={{ fehler: h.art === 'fehler' }}>
          <span>{h.text}</span>
          {h.aktion && <button class="knopf klein auf-dunkel" onClick={() => { h.aktion!.tun(); meldungSchliessen(h.nr); }}>{h.aktion.titel}</button>}
          <Kreuz titel="Hinweis schließen" aufDunkel onZu={() => meldungSchliessen(h.nr)} />
        </div>
      )}</For>
    </div>
  );
}
