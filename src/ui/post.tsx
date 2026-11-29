// Post & Vorgänge in der Oberfläche: was ein Vorgang ab Werk mitbringt (Datum, wer, Satz der Art) und der Satz im Schreiben an die Firma.
import { Show } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Werte } from '../kern/modell';
import { VORGANGSARTEN } from '../module/post/beipackzettel';
import { ausfuehren } from './unterbau/abgleich';
import { darf, ich } from './unterbau/api';

/** Der Satz der Art im Schreiben an die Firma (z. B. Anordnung nach § 4 Abs. 1 Nr. 3 VOB/B) – leer bei Notizen. */
export const satzDerArt = (art: unknown) => VORGANGSARTEN.find((a) => a.wert === art)?.satz ?? '';

/** Neuer Vorgang: heute, von mir, als Gesprächsnotiz. */
export const vorgangVorgabe = (): Werte => ({ art: 'gespraech', datum: new Date().toLocaleDateString('sv'), uhrzeit: new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), von: ich().id });

/** Unter der Einleitung: passt sie nicht zur Art, lässt sich der Satz der Art einsetzen (wie bisher der Mustertext je Art). */
export function EinleitungDerArt(p: { z: Zeile }) {
  const satz = () => satzDerArt(p.z.werte.art);
  return (
    <Show when={darf('postvorgang', 'schreiben') && satz() && String(p.z.werte.einleitung ?? '') !== satz()}>
      <button type="button" class="knopf klein still" onClick={() => ausfuehren({ objekt: 'postvorgang', art: 'aendern', objektId: p.z.id, werte: { einleitung: satz() } }, 'Satz der Art einsetzen')}>
        Satz zur Art einsetzen: „{satz().slice(0, 60)}…“</button>
    </Show>
  );
}
