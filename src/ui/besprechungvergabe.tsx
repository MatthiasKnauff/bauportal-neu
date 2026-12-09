// Besprechung & Vergabe (wie im alten Bauportal, Mock „Besprechung“, Entscheidung 09.12.2026): ein Bereich je LV – oben das LV mit dem
// Auftragnehmer als Oval, links die Bieter:innen mit Rang, Wertung und Stand ihres Protokolls, die Karte rechts zeigt das gewählte
// Protokoll (Reiter Am Bildschirm · Auf Papier · Zurück in die Plattform); darunter die Vergabe – vergeben, Bauvertrag erst danach,
// Vergabe aufheben. Die Bausteine sind dieselben wie im Preisspiegel (Wertung, Vergabefenster) und an der Karte des Angebots.
import { For, Show, createEffect, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import type { Mitte } from './baukasten/anpassung';
import { gewaehltesLv } from './avakopf';
import { angeboteVon, name, positionenVon, preiseVon } from './avadaten';
import { wertung, zahl } from '../module/ava/rechnung';
import { VergabeFenster, vergabeAufheben } from './preisspiegel';
import { bauvertragOeffnen, besprechungOeffnen } from './besprechung';
import { lebende } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { geld as eur } from '../kern/werttext';
import { datumText } from '../kern/datum';

/** Stand des Protokolls einer Bieter:in: keins · Entwurf · abgeschlossen */
const STAND = { kein: { zeichen: '○', titel: 'kein Protokoll' }, entwurf: { zeichen: '◐', titel: 'Entwurf' }, fertig: { zeichen: '●', titel: 'abgeschlossen' } };

export function BesprechungVergabe(m: Mitte): JSX.Element {
  const lv = () => gewaehltesLv();
  const ang = createMemo(() => (lv() ? angeboteVon(lv()!.id) : []));
  const w = createMemo(() => {
    const l = lv(); if (!l) return [];
    const pr = preiseVon(ang());
    return wertung(positionenVon(l.id), ang(), (a, p) => { const x = pr.get(`${a}:${p}`)?.werte.ep; return x == null || x === '' ? null : zahl(x); });
  });
  const protokoll = (a: Zeile) => lebende('besprechung').find((b) => b.werte.angebot === a.id);
  // in der Reihenfolge des Rangs (ungewertete und ausgeschlossene hinten) – so blättert auch die Karte
  const zeilen = createMemo(() => ang().map((a) => ({ a, w: w().find((x) => x.angebot === a.id), p: protokoll(a) }))
    .sort((x, y) => (x.w?.rang ?? 999) - (y.w?.rang ?? 999) || name(x.a.werte.bieter).localeCompare(name(y.a.werte.bieter), 'de')));
  createEffect(() => m.setReihe(zeilen().flatMap((z) => (z.p ? [z.p.id] : []))));
  const beauftragt = () => ang().find((a) => a.werte.beauftragt === true);
  const stand = (p: Zeile | undefined) => (!p ? STAND.kein : p.werte.stand === 'abgeschlossen' ? STAND.fertig : STAND.entwurf);
  const [vergabe, setVergabe] = createSignal<Zeile | null>(null);
  const waehlen = (a: Zeile) => { const p = protokoll(a); if (p) m.onWahl(p.id); else if (darf('besprechung', 'schreiben')) besprechungOeffnen(a); };
  return (
    <Show when={lv()} fallback={<p class="still-text bv-leer">Links ein LV wählen.</p>}>{(l) => (
      <div class="bv">
        <div class="bv-kopf"><b>{[l().werte.nummer, l().werte.name].filter(Boolean).join(' ')}</b>
          <Show when={beauftragt()}>{(a) => <span class="pille lvt-firma bv-an" title="Auftragnehmer:in">AN: {name(a().werte.bieter)}</span>}</Show></div>
        <Show when={zeilen().length} fallback={<p class="still-text">Noch keine Angebote – erst unter „Angebote“ eintragen.</p>}>
          <ul class="bv-bieter" role="list">
            <For each={zeilen()}>{(z) => (
              <li classList={{ gewaehlt: !!z.p && m.gewaehlt() === z.p.id, aus: z.a.werte.ausgeschlossen === true }}>
                <button type="button" class="bv-zeile" onClick={() => waehlen(z.a)} title={z.p ? 'Protokoll rechts zeigen' : 'Angebotsbesprechung anlegen'}>
                  <span class="bv-name"><b>{name(z.a.werte.bieter)}</b><Show when={z.a.werte.beauftragt === true}> <span class="pille lvt-firma">beauftragt</span></Show></span>
                  <span class="still-text">{z.w?.rang ? `Rang ${z.w.rang}` : 'nicht gewertet'}{z.w ? ` · ${eur(z.w.nachLass)} €` : ''}</span>
                  <span class="bv-stand" title={stand(z.p).titel}>{stand(z.p).zeichen} {stand(z.p).titel}</span>
                </button>
              </li>
            )}</For>
          </ul>
        </Show>
        <div class="bv-vergabe">
          <h3>Vergabe</h3>
          <Show when={beauftragt()} fallback={<>
            <p class="still-text">Noch nicht vergeben. Der Bauvertrag erscheint erst nach der Vergabe.</p>
            <Show when={darf('angebot', 'schreiben')}><div class="reihe"><For each={zeilen().filter((z) => z.w?.rang && z.a.werte.ausgeschlossen !== true).slice(0, 3)}>{(z) =>
              <button type="button" class="knopf" classList={{ haupt: z.w?.rang === 1 }} onClick={() => setVergabe(z.a)}>An {name(z.a.werte.bieter)} vergeben …</button>}</For></div></Show>
          </>}>{(a) => (
            <div class="bv-auftrag">
              <span>An <b>{name(a().werte.bieter)}</b> vergeben{a().werte.auftragsdatum ? ` am ${datumText(String(a().werte.auftragsdatum))}` : ''}</span>
              <span class="reihe">
                <Show when={darf('bauvertrag', 'schreiben') || lebende('bauvertrag').some((b) => b.werte.angebot === a().id)}>
                  <button type="button" class="knopf" onClick={() => bauvertragOeffnen(a())}>Bauvertrag …</button></Show>
                <Show when={darf('lv', 'schreiben')}><button type="button" class="knopf still" onClick={() => vergabeAufheben(l())}>Vergabe aufheben</button></Show>
              </span>
            </div>
          )}</Show>
        </div>
        <Show when={vergabe()}>{(a) => <VergabeFenster lv={l()} angebot={a()} summe={w().find((x) => x.angebot === a().id)?.nachLass ?? 0} onZu={() => setVergabe(null)} />}</Show>
      </div>
    )}</Show>
  );
}
