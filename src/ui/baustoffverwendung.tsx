// Baustoff: wo er verwendet wird (wie bisher in der Baustoff-Datenbank des Wärmeschutzes) – Aufbauten, deren Schichten auf ihn zeigen,
// mit Projekt; ein Klick öffnet den Aufbau. So sieht man vor dem Ändern eines λ, was sich mit ändert.
import { For, Show, createMemo } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { lebende, lebendeMit, sicht } from './unterbau/abgleich';
import { karteOeffnen } from './unterbau/kartendialog';

export function BaustoffVerwendung(p: { baustoff: Zeile }) {
  const aufbauten = createMemo(() => {
    const ids = new Set(lebendeMit('aufbau_schicht', 'baustoff', p.baustoff.id).map((s) => String(s.werte.aufbau)));
    return lebende('aufbau').filter((a) => ids.has(a.id));
  });
  const projekt = (a: Zeile) => String(sicht.projekt?.[String(a.werte.projekt)]?.werte.name ?? '');
  return (
    <fieldset class="baustoff-verwendung"><legend>Verwendet in</legend>
      <Show when={aufbauten().length} fallback={<p class="still-text">In keinem Aufbau verwendet.</p>}>
        <ul>
          <For each={aufbauten()}>{(a) => (
            <li><button type="button" class="knopf still klein" onClick={() => karteOeffnen({ objekt: 'aufbau', id: a.id, titel: String(a.werte.name ?? 'Aufbau') })}>{String(a.werte.name ?? 'Aufbau')}</button>
              <Show when={projekt(a)}><span class="still-text"> · {projekt(a)}</span></Show></li>
          )}</For>
        </ul>
      </Show>
    </fieldset>
  );
}
