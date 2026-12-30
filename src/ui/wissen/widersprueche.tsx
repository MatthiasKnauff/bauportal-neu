// Assistent: wo sich belegte Aussagen am Haus widersprechen (Plan zur KI-Schicht, Schritt 3; Rechnung: module/gebaeudewissen/widerspruch.ts). Der Kasten braucht
// keine KI. Gerechnet wird mit der jüngeren Aussage; wer weiß, welche falsch ist, nimmt sie heraus – mit „Zurück“ ist sie wieder da.
import { For, Show, createMemo } from 'solid-js';
import { ZUSTAENDE, type Aussage } from '../../module/gebaeudewissen/aussagen';
import { NAME, wertText } from '../../module/gebaeudewissen/namen';
import { widersprueche } from '../../module/gebaeudewissen/widerspruch';
import { ausfuehrenMehrere } from '../unterbau/abgleich';
import type { WissenRechnung } from './rechnung';

export function Widersprueche({ w }: { w: WissenRechnung }) {
  const da = createMemo(() => widersprueche(w.gespeichert(), w.belege())), name = (eig: string) => (NAME[eig] ?? eig).replace(/\?$/, '');
  const heraus = (a: Aussage) => ausfuehrenMehrere([{ objekt: 'angabe', art: 'loeschen', objektId: a.id }], `${name(a.eigenschaft)}: ${wertText(a.eigenschaft, a.wert)} herausnehmen`);
  return <Show when={da().length}><section class="gw-kasten" aria-label="Widersprüche"><h4>Hier widersprechen sich die Quellen</h4>
    <For each={da()}>{(x) => <><p class="gw-zeile"><b>{name(x.eigenschaft)}</b>{x.zustand === 'bestand' ? '' : ` (${ZUSTAENDE[x.zustand]})`}</p>
      <ul class="widerspruch"><For each={x.aussagen}>{(a, i) => <li><span class={`belegstufe stufe-${a.stufe.toLowerCase()}`}>{a.stufe}</span> <b>{wertText(a.eigenschaft, a.wert)}</b> <span class="still-text">{a.quelle}{i() ? '' : ' – damit wird gerechnet'}</span>{' '}
        <button type="button" class="verweis-knopf" aria-label={`${wertText(a.eigenschaft, a.wert)} aus „${a.quelle}“ stimmt nicht, herausnehmen`} onClick={() => heraus(a)}>stimmt nicht</button></li>}</For></ul></>}</For>
    <p class="still-text klein-text">Gleich gut belegt: Es gilt die zuletzt eingetragene Angabe. „stimmt nicht“ nimmt eine heraus.</p></section></Show>;
}
