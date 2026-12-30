// Baustein „Umschalter“: eine Pille mit zwei bis vier Bereichen, einer davon an – so schalten die Handyansichten (Ausschreibung, Kosten,
// Terminplan, Honorar, Bautagebuch) zwischen ihren Teilen um.
import { For, Show, type JSX } from 'solid-js';
import { Zeichen, type Zeichenname } from './zeichen';

/** zeichen: ein Symbol vor dem Titel; klasse: für den Abstand an seiner Stelle */
export function Umschalter<K extends string>(p: { bereiche: readonly { wert: K; titel: string; zeichen?: Zeichenname }[]; wert: K; onWert: (k: K) => void; klasse?: string }): JSX.Element {
  return <div class={`ph-umschalter ${p.klasse ?? ''}`} role="tablist">
    <For each={p.bereiche}>{(b) => <button type="button" role="tab" aria-selected={p.wert === b.wert} classList={{ an: p.wert === b.wert }} onClick={() => p.onWert(b.wert)}>
      <Show when={b.zeichen}>{(z) => <><Zeichen name={z()} groesse={15} /> </>}</Show>{b.titel}</button>}</For>
  </div>;
}
