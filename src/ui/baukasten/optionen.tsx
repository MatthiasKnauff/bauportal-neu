// Eins aus wenigen, alle auf einen Blick (Prüfung 27.12.2026, vorher je Fenster nachgebaut): „Chipwahl“ – kurze Wörter nebeneinander unter einer
// kleinen Überschrift; „Kartenwahl“ – große Knöpfe mit einem Satz dazu, unter einer Frage. Für längere Listen: Auswahlliste.
import { For, type JSX } from 'solid-js';

/** Stellschrauben: titel (steht darüber), wert, optionen als [Wert, Wort]. */
export function Chipwahl<T extends string | boolean>(p: { titel: string; wert: T | null | undefined; optionen: [T, string][]; onWert: (w: T) => void }): JSX.Element {
  return <div class="rh-feld" role="radiogroup" aria-label={p.titel}><span>{p.titel}</span>
    <span><For each={p.optionen}>{([w, wort]) =>
      <button type="button" role="radio" class="chip" aria-checked={p.wert === w} classList={{ aktiv: p.wert === w }} onClick={() => p.onWert(w)}>{wort}</button>}</For></span></div>;
}

/** Stellschrauben: frage (steht darüber), name (für die Vorlesehilfe), wert, optionen mit Titel und Satz – gesperrt: zu sehen, aber nicht wählbar. */
export function Kartenwahl<T extends string>(p: { frage: string; name: string; wert: T | null | undefined; optionen: { wert: T; titel: string; text: string; gesperrt?: boolean }[]; onWert: (w: T) => void }): JSX.Element {
  return <><p class="feld-titel">{p.frage}</p>
    <div class="beleg-wahl" role="radiogroup" aria-label={p.name}><For each={p.optionen}>{(o) =>
      <button type="button" role="radio" class="beleg-karte mit-satz" aria-checked={p.wert === o.wert} classList={{ aktiv: p.wert === o.wert }} disabled={o.gesperrt} onClick={() => p.onWert(o.wert)}><span><b>{o.titel}</b><br /><small>{o.text}</small></span></button>}</For></div></>;
}
