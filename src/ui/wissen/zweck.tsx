// Assistent, Schritt 3 „Zweck und Ziel“ (Konzept: „Das System fragt nur Informationen ab, die für die gewünschte Berechnung relevant sind“): wofür das
// Ergebnis gebraucht wird – danach richtet sich, was gefragt wird – und was am Ende anders sein soll.
import { For } from 'solid-js';
import { ZWECKE } from '../../module/gebaeudewissen/fragen';
import { ausfuehren } from '../unterbau/abgleich';
import type { WissenRechnung } from './rechnung';

export function Zweck({ w }: { w: WissenRechnung }) {
  const { gebaeude, zwecke } = w;
  const um = (z: string) => { const g = gebaeude(); if (!g) return; const alt = zwecke(), neu = alt.includes(z) ? alt.filter((x) => x !== z) : ZWECKE.map((x) => x.wert as string).filter((x) => x === z || alt.includes(x));
    if (neu.length) ausfuehren({ objekt: 'gebaeude', art: 'aendern', objektId: g.id, werte: { zwecke: neu.join(',') } }, 'Zweck wählen'); };
  return <section class="gw-kasten"><h4>Wofür brauchst du es? <span class="still-text klein-text">mehrere möglich</span></h4>
    <div class="wahl-chips" role="group" aria-label="Zweck"><For each={ZWECKE}>{(z) => <button type="button" aria-pressed={zwecke().includes(z.wert)} classList={{ aktiv: zwecke().includes(z.wert) }} onClick={() => um(z.wert)}>{z.titel}</button>}</For></div>
    <p class="still-text klein-text">Danach richtet sich, was gefragt wird: Bei mehreren zählt die Frage, die bei irgendeinem davon am meisten klärt. Für die Ausschreibung misst sich das an den Kosten der Positionen.</p>
  </section>;
}
