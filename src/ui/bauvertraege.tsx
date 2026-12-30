// Bauverträge nach dem Mock (Entscheidung 10.12.2026, Muster wie das Protokoll der Angebotsbesprechung): links die vergebenen Aufträge
// des Projekts mit dem Stand ihres Vertrags, daneben groß der Vertrag – „Am Bildschirm“ ausfüllen, „Auf Papier“ das Druckbild.
// Gleiche Bausteine wie „Besprechung & Vergabe“ (Liste .bv-bieter, Detailkarte mit Stellschraube „breit“).
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Mitte, Kartenteile } from './baukasten/anpassung';
import { Detailkarte } from './baukasten/detailkarte';
import { gewaehltesLv } from './avakopf';
import { name } from './avadaten';
import { bauvertragVon } from './besprechung';
import { projektId } from './projekt';
import { lebende, sicht } from './unterbau/abgleich';
import { darf, modell } from './unterbau/api';
import { datumText } from '../kern/datum';

const STAND = { kein: '○ kein Vertrag', da: '◐ angelegt', papier: '● unterschrieben eingelesen' };

/** karte: was das Objekt in jeder Karte bringt (Stellschrauben aus ansichten.tsx) */
export function Bauvertraege(m: Mitte & { karte: Kartenteile }): JSX.Element {
  const projekt = () => projektId();
  // die vergebenen Aufträge – mit gewähltem LV nur dessen, sonst alle des Projekts
  const auftraege = createMemo(() => lebende('angebot').filter((a) => a.werte.beauftragt === true && a.werte.projekt === projekt() && (!gewaehltesLv() || a.werte.lv === gewaehltesLv()!.id))
    .sort((a, b) => String(sicht.lv?.[String(a.werte.lv)]?.werte.nummer ?? '').localeCompare(String(sicht.lv?.[String(b.werte.lv)]?.werte.nummer ?? ''), 'de', { numeric: true })));
  const vertrag = (a: Zeile) => lebende('bauvertrag').find((b) => b.werte.angebot === a.id);
  const stand = (a: Zeile) => { const v = vertrag(a); if (!v) return STAND.kein; return lebende('dokument').some((d) => d.werte.bezug === v.id) ? STAND.papier : STAND.da; };
  const [wahl, setWahl] = createSignal<string | null>(m.gewaehlt() ? String(lebende('bauvertrag').find((b) => b.id === m.gewaehlt())?.werte.angebot ?? '') || null : null);
  const gewaehlt = createMemo(() => auftraege().find((a) => a.id === wahl()) ?? auftraege()[0]);
  const lvName = (a: Zeile) => { const l = sicht.lv?.[String(a.werte.lv)]?.werte; return l ? [l.nummer, l.name].filter(Boolean).join(' ') : ''; };
  return (
    <div class="bv">
      <div class="bv-links">
        <div class="bv-kopf"><b>Aufträge</b><span class="still-text">vergeben, mit Vertrag</span></div>
        <Show when={auftraege().length} fallback={<p class="still-text">Noch nichts vergeben – vergeben wird unter „Besprechung & Vergabe“.</p>}>
          <ul class="bv-bieter" role="list">
            <For each={auftraege()}>{(a) => (
              <li classList={{ gewaehlt: gewaehlt()?.id === a.id }}>
                <button type="button" class="bv-zeile" onClick={() => setWahl(a.id)} title="Vertrag daneben zeigen">
                  <span class="bv-name"><b>{name(a.werte.bieter)}</b><br /><small class="still-text">{lvName(a)}{a.werte.auftragsdatum ? ` · ${datumText(String(a.werte.auftragsdatum))}` : ''}</small></span>
                  <span />
                  <span class="bv-stand">{stand(a)}</span>
                </button>
              </li>
            )}</For>
          </ul>
        </Show>
        <p class="still-text klein-text">Klick wählt den Auftrag – daneben steht sein Vertrag.</p>
      </div>
      <div class="bv-rechts">
        <Show when={gewaehlt()}>{(a) => (
          <Show when={vertrag(a())} fallback={
            <div class="bv-wege"><div><b>Noch kein Vertrag</b><span>Aus Auftrag, Protokoll der Angebotsbesprechung und Projekt vorausgefüllt – jeder Text bleibt änderbar.</span>
              <Show when={darf('bauvertrag', 'schreiben')}><button type="button" class="knopf haupt" onClick={() => bauvertragVon(a())}>Vertrag anlegen</button></Show></div></div>}>
            {(v) => <Detailkarte modell={modell('bauvertrag')} zeile={sicht.bauvertrag?.[v().id] ?? v()} {...m.karte('bauvertrag')} breit
              kopfTitel={() => `Bauvertrag · ${name(a().werte.bieter)}`} verborgen={['projekt', 'lv', 'angebot']} />}
          </Show>
        )}</Show>
      </div>
    </div>
  );
}
