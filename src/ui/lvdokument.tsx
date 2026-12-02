// Reiter „Dokument“ rechts im LV (wie im bisherigen Bauportal): die Dokumente, die beim LV liegen (das LV oder Angebot auf Papier,
// abgelegt mit „Dokument ablegen“ oder beim Lesen aus einer Datei). Oben je Dokument ein Knopf, darunter das Dokument selbst;
// „Erkannte übernehmen …“ liest es (Titel, Positionen, Mengen, Texte) im selben Fenster wie „LV aus einer Datei“.
import { For, Show, createMemo, createResource, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { loesche } from './baukasten/detailkarte';
import { lvAusDokument } from './lvausdatei';
import { lebende } from './unterbau/abgleich';
import { darf, modell } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

/** Die Dokumente eines LV, ältestes zuerst. */
export const lvDokumente = (lv: string): Zeile[] =>
  lebende('dokument').filter((d) => d.werte.bezug_objekt === 'lv' && d.werte.bezug === lv).sort((a, b) => String(a.werte.eingang ?? '').localeCompare(String(b.werte.eingang ?? '')));

const [gewaehlt, setGewaehlt] = createSignal<string | null>(null);

export function LvDokument(p: { lv: Zeile }): JSX.Element {
  const liste = createMemo(() => lvDokumente(p.lv.id));
  const dok = () => liste().find((d) => d.id === gewaehlt()) ?? liste()[liste().length - 1];   // wie bisher: ohne Wahl das neueste
  const [inhalt] = createResource(() => dok()?.id, async (id) => { const r = await fetch(`/api/dokument/original/${id}`, { credentials: 'same-origin' }); if (!r.ok) throw new Error(String(r.status)); return r.blob(); });
  const [liest, setLiest] = createSignal(false);
  const lesen = async () => {
    const d = dok(), b = inhalt(); if (!d || !b) return;
    setLiest(true);
    try { await lvAusDokument(p.lv, new File([b], String(d.werte.name ?? 'Dokument'), { type: b.type })); } finally { setLiest(false); }
  };
  const bild = () => (inhalt()?.type ?? '').startsWith('image/');
  return (
    <div class="lv-dokument">
      <div class="reihe lv-dokument-kopf">
        <For each={liste()}>{(d) => <button type="button" class="knopf klein" classList={{ haupt: d.id === dok()?.id }} title={String(d.werte.name ?? '')} onClick={() => setGewaehlt(d.id)}>{String(d.werte.name ?? '')}</button>}</For>
        <span class="fuellung" />
        <button type="button" class="knopf klein" disabled={!inhalt() || liest()} title="Titel und Positionen (OZ, Kurztext, Menge, Einheit, Langtext, Preise als Schätzung) erkennen und ans LV übernehmen" onClick={() => void lesen()}>{liest() ? 'liest …' : 'Erkannte übernehmen …'}</button>
        <Show when={dok() && darf('dokument', 'loeschen')}><button type="button" class="knopf klein still" title="Dokument vom LV entfernen (Rückgängig wie überall)" aria-label="Dokument entfernen"
          onClick={() => { loesche(modell('dokument'), dok()!); hinweis('Dokument entfernt.'); }}>🗑</button></Show>
      </div>
      <Show when={!inhalt.error} fallback={<p class="fehler-text">Das Dokument lässt sich nicht laden.</p>}>
        <Show when={inhalt()} fallback={<p class="still-text">Lade das Dokument …</p>}>{(b) =>
          <Show when={bild()} fallback={<PdfAnsicht inhalt={b()} titel={String(dok()?.werte.name ?? 'Dokument')} />}>
            <img class="lv-dokument-bild" src={URL.createObjectURL(b())} alt={String(dok()?.werte.name ?? 'Dokument')} />
          </Show>}
        </Show>
      </Show>
    </div>
  );
}
