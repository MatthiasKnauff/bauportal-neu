// Einstellungen eines einzelnen Eintrags des Büros (Mailserver, Post & Vorgänge, Office) als Felder nebeneinander.
import { For, Show, type JSX } from 'solid-js';
import type { Wert } from '../kern/modell';
import { FeldEingabe } from './baukasten/feld';
import { ausfuehren, sicht } from './unterbau/abgleich';
import { darf, feldVon as feld } from './unterbau/api';

/** Eine Einstellung eines einzelnen Eintrags des Büros (Mailserver, Post & Vorgänge) – gespeichert als Befehl wie überall. */
export function Einzeln(p: { objekt: string; id: string; felder: string[] }): JSX.Element {
  const z = () => sicht[p.objekt]?.[p.id];
  const setzen = (name: string, w: Wert) => ausfuehren({ objekt: p.objekt, art: 'aendern', objektId: p.id, werte: { [name]: w } }, feld(p.objekt, name).titel);
  return <Show when={z()}>{(zeile) => <div class="meld-felder"><For each={p.felder}>{(n) =>
    <FeldEingabe feld={feld(p.objekt, n)} wert={zeile().werte[n] ?? null} gesperrt={!darf(p.objekt, 'schreiben')} onWert={(w) => setzen(n, w)} />}</For></div>}</Show>;
}
