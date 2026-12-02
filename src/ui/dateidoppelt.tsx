// „Pläne und Dateien → Doppelte Dateien“ (Dubletten-Schutz, Punkt 44, 02.12.2026): die Aufräumliste – Dateien mit gleichem
// Inhalt im Projektordner, je Inhalt alle Stellen – und was am Portal vorbei geändert wurde. Nur anzeigen und öffnen;
// löschen oder zusammenführen macht der Mensch. „Projektordner abgleichen“ liest den Ordner neu (am Server, nur lesend):
// Größe und Änderung zuerst, gerechnet wird nur bei gleicher Größe; Umbenanntes erkennt der Abgleich am Inhalt.
import { For, Show, createResource, createSignal } from 'solid-js';
import { Rahmen } from './baukasten/rahmen';
import { dateiZeigen } from './baukasten/ansehen';
import { gewaehltesProjekt } from './projekt';
import { groesse } from './ordnerfenster';
import { ruf } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

interface Uebersicht { doppelt: { summe: string; groesse: number | null; dateien: { ort: string; pfad: string }[] }[]; geaendert: { pfad: string; geaendert: string | null }[] }
interface Abgleich { dateien: number; gerechnet: number; umbenannt: { von: string; nach: string }[]; weg: number; geaendert: string[] }

export function DoppelteDateien() {
  const projekt = gewaehltesProjekt;
  const [stand, { refetch }] = createResource(() => projekt()?.id, (id) => ruf<Uebersicht>(`/api/datei/uebersicht?projekt=${id}`));
  const [laeuft, setLaeuft] = createSignal(false);
  const [letzter, setLetzter] = createSignal<Abgleich | null>(null);
  const abgleichen = async () => {
    const p = projekt(); if (!p || laeuft()) return;
    setLaeuft(true);
    try { setLetzter(await ruf<Abgleich>('/api/datei/abgleich', { projekt: p.id })); void refetch(); }
    catch (e) { hinweis((e as Error).message, { art: 'fehler' }); }
    finally { setLaeuft(false); }
  };
  const adresse = (pfad: string, laden = false) => `/api/ablage/datei?projekt=${projekt()!.id}&pfad=${encodeURIComponent(pfad)}${laden ? '&laden=1' : ''}`;
  const zeigen = (pfade: string[], pfad: string) => dateiZeigen(pfade.map((x) => ({ name: x, url: adresse(x), laden: adresse(x, true) })), pfad);
  const gesehen = async (pfad: string) => { await ruf('/api/datei/gesehen', { projekt: projekt()!.id, pfad }); void refetch(); };
  const leer = (t: string) => <div class="mitte"><p class="still-text">{t}</p></div>;
  return (
    <Show when={projekt()} fallback={<Rahmen schluessel="dateien.doppelt" inhalt={leer('Bitte oben ein Projekt wählen.')} />}>
      <Rahmen schluessel="dateien.doppelt"
        knoepfe={[{ titel: laeuft() ? 'Wird abgeglichen …' : 'Projektordner abgleichen', zeichen: 'aktualisieren', gruppe: 'Abgleich', gesperrt: laeuft(), tun: () => void abgleichen() }]}
        inhalt={<div class="blatt dd">
          <Show when={letzter()}>{(l) => <p class="still-text klein-text">Abgeglichen: {l().dateien} Dateien, {l().gerechnet} mit Prüfsumme
            {l().umbenannt.length ? ` · ${l().umbenannt.length} umbenannt/verschoben – die Einträge folgen der Datei` : ''}{l().weg ? ` · ${l().weg} nicht mehr da` : ''}.</p>}</Show>
          <h3>Gleicher Inhalt mehrfach <span class="still-text">{stand()?.doppelt.length ?? ''}</span></h3>
          <p class="still-text klein-text">Gerechnet wird nur bei gleicher Größe – vor dem ersten Abgleich stehen hier nur Dateien, die über das Bauportal abgelegt wurden.</p>
          <Show when={stand()?.doppelt.length} fallback={<p class="still-text">{stand.loading ? 'Wird geladen …' : 'Keine doppelten Dateien gefunden.'}</p>}>
            <For each={stand()!.doppelt}>{(g) => (
              <div class="dd-gruppe">
                <div class="dd-kopf"><b>{g.dateien.length}×</b> <span class="still-text">{g.groesse != null ? groesse(g.groesse) : ''} · gleicher Inhalt</span></div>
                <For each={g.dateien}>{(d) => (
                  <Show when={d.ort === 'ablage'} fallback={<span class="dd-datei still-text">{d.pfad.replace(/^[0-9a-f]{16}-/, '')} <small>(im Bauportal)</small></span>}>
                    <button type="button" class="dd-datei verweis-knopf" title="Ansehen" onClick={() => zeigen(g.dateien.filter((x) => x.ort === 'ablage').map((x) => x.pfad), d.pfad)}>{d.pfad}</button>
                  </Show>
                )}</For>
              </div>
            )}</For>
          </Show>
          <h3>Am Portal vorbei geändert <span class="still-text">{stand()?.geaendert.length ?? ''}</span></h3>
          <Show when={stand()?.geaendert.length} fallback={<p class="still-text">Nichts – oder noch nicht abgeglichen.</p>}>
            <For each={stand()!.geaendert}>{(x) => (
              <div class="dd-zeile"><button type="button" class="verweis-knopf" onClick={() => zeigen([x.pfad], x.pfad)}>{x.pfad}</button>
                <button type="button" class="knopf klein" title="Aus der Liste nehmen" onClick={() => void gesehen(x.pfad)}>Gesehen</button></div>
            )}</For>
          </Show>
        </div>} />
    </Show>
  );
}
