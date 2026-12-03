// Rechnung prüfen direkt im Dokument (wie bisher, GO 17.11.2026 K1 N1): die Rechnung der Firma, wie sie bei der Rechnung liegt,
// darüber an Ort und Stelle die geprüften Werte – geprüfte Menge, Auftrags-EP und neuer Gesamtpreis rot über der durchgestrichenen
// Zahl der Firma; Netto ebenso und unten „Zahlbetrag lt. Prüfung“. Die Stellen der Zahlen kommen vom Einlesen (rechnungimport.Auslese).
// Nur Anzeige – geprüft wird im Aufmaß wie immer; jede Änderung dort steht sofort hier.
import { For, Show, createMemo, createResource, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { ausleseVon, pruefMarken } from '../module/ava/belegpruefung';
import { abrechnungAus } from '../module/ava/freigabe';
import { PdfAnsicht } from './baukasten/pdfansicht';
import { lebende } from './unterbau/abgleich';

/** Was die Sicht hat, als Abrechnung (dieselbe Rechnung wie im Ausdruck). */
const hole = (o: string, f: string, w: string) => lebende(o).filter((k) => (f === 'id' ? k.id : String(k.werte[f] ?? '')) === w);
export { ausleseVon };
/** Das Dokument der Firma bei der Rechnung (PDF). */
export const dokumentDer = (r: Zeile) => lebende('dokument').filter((d) => d.werte.bezug_objekt === 'rechnung' && d.werte.bezug === r.id && /\.pdf$/i.test(String(d.werte.name ?? '')))
  .sort((a, b) => String(b.werte.eingang ?? '').localeCompare(String(a.werte.eingang ?? '')))[0];

/** Die Rechnung der Firma mit den Korrekturen der Prüfung darüber (Baustein PDF-Ansicht, Stellschraube aufSeite). */
export function RechnungImDokument(p: { r: Zeile }): JSX.Element {
  const dok = createMemo(() => dokumentDer(p.r));
  const [pdf] = createResource(() => dok()?.id, async (id) => (await fetch(`/api/dokument/original/${id}`, { credentials: 'same-origin' })).blob());
  const Z = createMemo(() => { const m = pruefMarken(abrechnungAus(hole, p.r), p.r); return { k: m.korrekturen, z: m.zeichen }; });
  const K = () => Z().k, n = () => K().filter((k) => !k.ohneStrich).length;   // der Zahlbetrag ist keine Korrektur
  const prozent = (x: number) => `${(x * 100).toFixed(3)}%`;
  const auf = (n: number) => <For each={K().filter((k) => k.seite === n)}>{(k) => <>
    <Show when={!k.ohneStrich}><span class="re-dok-strich" style={{ left: prozent(k.rahmen[0]), top: prozent((k.rahmen[1] + k.rahmen[3]) / 2), width: prozent(k.rahmen[2] - k.rahmen[0]) }} /></Show>
    <span class="re-dok-wert" classList={{ summe: !!k.summe }} style={k.ohneStrich ? { right: prozent(1 - k.rahmen[2]), top: prozent(k.rahmen[1]) } : { right: prozent(1 - k.rahmen[2]), bottom: prozent(1 - k.rahmen[1]) }}>{k.text}</span></>}</For>;
  const zeichenAuf = (n: number) => <For each={Z().z.filter((z) => z.seite === n)}>{(z) => <span class="re-dok-zeichen" classList={{ ok: z.ok }} style={{ left: prozent(z.x), top: prozent(z.y) }} aria-label={z.ok ? 'stimmt' : 'korrigiert'}>{z.ok ? '✔' : '✘'}</span>}</For>;
  return (
    <Show when={dok()}>
      <details class="re-dok" open>
        <summary>Rechnung der Firma im Dokument{n() ? ` · ${n()} ${n() === 1 ? 'Korrektur' : 'Korrekturen'}` : ''}<span class="still-text klein-text"> · {String(dok()!.werte.name ?? '')}</span></summary>
        <Show when={ausleseVon(p.r)} fallback={<p class="still-text klein-text">Zu diesem Dokument sind keine Stellen gelesen – die Korrekturen erscheinen, wenn die Rechnung mit „Rechnung einlesen …“ kommt.</p>}>
          <p class="still-text klein-text">Rot über der Zahl der Firma: was die Prüfung ergibt (Aufmaß, Auftragspreise). Geprüft wird im Aufmaß – jede Änderung steht sofort hier.</p>
        </Show>
        <Show when={pdf()} fallback={<p class="still-text">Wird geladen …</p>}>{(b) => <div class="re-dok-seiten"><PdfAnsicht inhalt={b()} titel={String(dok()!.werte.name ?? 'Rechnung')} aufSeite={(n) => <>{auf(n)}{zeichenAuf(n)}</>} /></div>}</Show>
      </details>
    </Show>
  );
}
