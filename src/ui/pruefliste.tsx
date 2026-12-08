// Prüfliste je Leistungsphase und Projektabschluss (module/post/pruefliste.ts): Post & Vorgänge → „Prüfliste & Abschluss“ zum Abhaken je
// Projekt; Verwaltung → „Prüfliste Leistungsphasen“ zum Anpassen der Liste des Büros (streichen, eigene Punkte über den Baustein Unterliste).
import { For, Show, createMemo, type JSX } from 'solid-js';
import { datumText, heuteIso } from '../kern/datum';
import { ABSCHLUSS, LPH_ABSCHNITTE, punkteVon, standVon, type Listenpunkt } from '../module/post/pruefliste';
import type { Mitte } from './baukasten/anpassung';
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { Rahmen } from './baukasten/rahmen';
import { Unterliste } from './baukasten/unterliste';
import { druckOeffnen } from './druck';
import { ausfuehren, lebende, sicht, verweisname } from './unterbau/abgleich';
import { darf, ich, neueKennung } from './unterbau/api';

/** Je Projekt: die Abschnitte mit ihren Punkten; ein Haken hält Tag und Person fest. */
export function Pruefliste(p: Mitte): JSX.Element {
  const projekt = () => String(p.fest().projekt ?? '');
  const haken = createMemo(() => lebende('lph_haken').filter((h) => h.werte.projekt === projekt()));
  const anpassungen = () => lebende('lph_punkt');
  const hakenVon = (punkt: string) => haken().find((h) => h.werte.punkt === punkt);
  const setzen = (x: Listenpunkt, an: boolean) => { const h = hakenVon(x.punkt), w = { erledigt: an, am: an ? heuteIso() : null, von: an ? ich().id : null };
    if (h) ausfuehren({ objekt: 'lph_haken', art: 'aendern', objektId: h.id, werte: w }, an ? 'Punkt abhaken' : 'Haken zurücknehmen');
    else ausfuehren({ objekt: 'lph_haken', art: 'anlegen', objektId: neueKennung(), werte: { projekt: projekt(), punkt: x.punkt, ...w } }, 'Punkt abhaken'); };
  const schreiben = () => darf('lph_haken', 'schreiben');
  const pw = () => sicht.projekt?.[projekt()]?.werte;
  const abschlussFertig = () => { const s = standVon(punkteVon(ABSCHLUSS, anpassungen()), haken()); return s.von > 0 && s.erledigt === s.von; };
  return (
    <section class="blatt frei pruefliste">
      <For each={LPH_ABSCHNITTE}>{(a) => {
        const punkte = () => punkteVon(a.k, anpassungen()), stand = () => standVon(punkte(), haken());
        return <Show when={punkte().length}>
          <Kartenrahmen label={a.titel} titel={<>{a.titel} <span class="pille" classList={{ gut: stand().erledigt === stand().von }}>{stand().erledigt} von {stand().von}</span></>}>
            <For each={punkte()}>{(x) => { const h = () => hakenVon(x.punkt);
              return <label class="haken-zeile"><input type="checkbox" checked={h()?.werte.erledigt === true} disabled={!schreiben()} onChange={(e) => setzen(x, e.currentTarget.checked)} /> {x.text}
                <Show when={h()?.werte.erledigt === true && h()?.werte.am}><span class="still-text klein-text"> · {datumText(h()!.werte.am)}{h()!.werte.von ? ` ${verweisname('benutzer', String(h()!.werte.von))}` : ''}</span></Show></label>; }}</For>
            <Show when={a.k === ABSCHLUSS}>
              <div class="knopf-reihe">
                <button type="button" class="knopf klein" onClick={() => druckOeffnen('ava.gewaehrleistung', projekt())}>Gewährleistungsfristen drucken …</button>
                <Show when={darf('projekt', 'schreiben')}>
                  <Show when={pw()?.status !== 'abgeschlossen'} fallback={<span class="pille gut">Projekt abgeschlossen</span>}>
                    <button type="button" class="knopf klein haupt" disabled={!abschlussFertig()} title={abschlussFertig() ? 'Setzt den Status des Projekts auf „Abgeschlossen“' : 'Erst die Punkte des Abschlusses abhaken'}
                      onClick={() => ausfuehren({ objekt: 'projekt', art: 'aendern', objektId: projekt(), werte: { status: 'abgeschlossen' } }, 'Projekt abschließen')}>Projekt abschließen</button>
                  </Show>
                </Show>
              </div>
            </Show>
          </Kartenrahmen>
        </Show>; }}</For>
    </section>
  );
}

/** Verwaltung: die Liste des Büros – Punkte ab Werk streichen („bei uns nicht“), eigene ergänzen. */
export function PrueflisteBuero(): JSX.Element {
  const anpassungen = () => lebende('lph_punkt');
  const schreiben = () => darf('lph_punkt', 'schreiben');
  const streichen = (abschnitt: string, x: Listenpunkt, weg: boolean) => (x.anpassung
    ? ausfuehren({ objekt: 'lph_punkt', art: 'aendern', objektId: x.anpassung, werte: { gestrichen: weg } }, weg ? 'Punkt streichen' : 'Punkt wieder aufnehmen')
    : ausfuehren({ objekt: 'lph_punkt', art: 'anlegen', objektId: neueKennung(), werte: { lph: abschnitt, schluessel: x.punkt.split(':')[1] ?? '', text: null, gestrichen: weg, reihe: 0 } }, 'Punkt streichen'));
  return <Rahmen schluessel="verwaltung.pruefliste" inhalt={<section class="blatt frei pruefliste">
    <p class="still-text klein-text">Gilt für alle Projekte (Post & Vorgänge → Prüfliste & Abschluss). Ab Werk stehen die Grundleistungen der Objektplanung Gebäude, kurz gefasst nach HOAI Anlage 10. Ohne Haken: bei uns nicht.</p>
    <For each={LPH_ABSCHNITTE}>{(a) => (
      <Kartenrahmen label={a.titel} titel={a.titel}>
        <For each={punkteVon(a.k, anpassungen(), true).filter((x) => !x.eigen)}>{(x) =>
          <label class="haken-zeile" classList={{ 'still-text': x.gestrichen }}><input type="checkbox" checked={!x.gestrichen} disabled={!schreiben()} onChange={(e) => streichen(a.k, x, !e.currentTarget.checked)} /> {x.text}</label>}</For>
        <Unterliste titel="Eigene Punkte" objekt="lph_punkt" fest={{ lph: a.k, schluessel: '' }} haupt="text" platzhalter="Eigener Punkt des Büros" />
      </Kartenrahmen>)}</For>
  </section>} />;
}
