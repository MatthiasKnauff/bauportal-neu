// Elektronisch unterschreiben mit sign-me (wie bisher bei Rügen; 06.12.2026 auch beim Bauantrag) – ein Baustein für alle Stellen:
// 1. das PDF als PDF/A laden (sign-me nimmt nur PDF/A, bis 10 MB) · 2. bei sign-me qualifiziert unterschreiben · 3. das unterschriebene PDF
// zurückgeben (Drag & Drop oder Knopf) – der Server prüft es und legt es ab. Darunter die zurückgegebenen PDFs mit ihren Unterschriften.
// Stellschrauben: erklaerung, pdfa (holt das PDF/A), zurueckgeben (schickt die Datei), dokumente (die zurückgegebenen), je Dokument extra.

import { dateienVomRechner } from './dateienziehen';
import { For, Show, createResource, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import { datumText } from '../../kern/datum';
import { darf, ruf } from '../unterbau/api';
import { hinweis, fehlerMelden } from '../unterbau/meldungen';
import { base64, dateiWaehlen } from './dateiwahl';
import { herunterladen } from '../unterbau/herunterladen';

export const SIGN_ME = 'https://cloud.sign-me.de/signature/start';

export interface Signatur { name: string; zeit: string; grund: string; ganz: boolean; inhaber: string; aussteller: string; gueltig_bis: string; qualifiziert: boolean; gueltig: boolean; fehler: string }
/** „D:20261206090000+01'00'“ → 06.12.2026 */
const pdfDatum = (z: string) => { const m = /D:(\d{4})(\d{2})(\d{2})/.exec(z); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; };
export const signaturText = (s: Signatur) => `${s.qualifiziert ? 'qualifiziert ' : ''}unterschrieben von ${s.inhaber || s.name || 'unbekannt'}${pdfDatum(s.zeit) ? ` am ${pdfDatum(s.zeit)}` : ''}${s.aussteller ? ` (Zertifikat von ${s.aussteller})` : ''}`;

/** Ein zurückgegebenes PDF mit seinen Unterschriften (gelesen, wenn es gezeigt wird). */
export function SignaturZeile(p: { dok: Zeile; extra?: JSX.Element }): JSX.Element {
  const [s] = createResource(() => p.dok.id, (id) => ruf<{ signaturen: Signatur[] }>(`/api/dokument/signaturen/${id}`));
  const mangel = (g: Signatur) => (!g.gueltig ? ` – ungültig: ${g.fehler}` : !g.ganz ? ' – danach wurde das PDF noch geändert' : '');
  return (
    <div class="signiert">
      <a href={`/api/dokument/original/${p.dok.id}`} target="_blank" rel="noopener">📄 {String(p.dok.werte.name ?? '')}</a>
      <small class="still-text"> · zurück am {datumText(String(p.dok.werte.eingang ?? ''))}</small> {p.extra}
      <Show when={!s.error} fallback={<small class="feld-fehler"> · Unterschriften nicht lesbar: {(s.error as Error).message}</small>}>
      <Show when={s()} fallback={<small class="still-text"> · Unterschriften werden gelesen …</small>}>{(x) => (
        <ul><For each={x().signaturen}>{(g) => <li classList={{ 'feld-fehler': !!mangel(g) }}>✍ {signaturText(g)}{mangel(g)}</li>}</For></ul>)}</Show></Show>
    </div>
  );
}

export function Unterschreiben(p: { erklaerung: string; pdfa: () => Promise<{ blob: Blob; name: string }>; zurueckgeben: (f: File) => Promise<Signatur[]>;
  dokumente: () => Zeile[]; extra?: (d: Zeile) => JSX.Element }): JSX.Element {
  const [laeuft, setLaeuft] = createSignal(''), [ziel, setZiel] = createSignal(false);
  const pdfa = async () => {
    setLaeuft('pdfa');
    try {
      const { blob, name } = await p.pdfa();
      herunterladen(blob, name.replace(/[\\/:*?"<>|]+/g, '-'), 'application/pdf');
      if (blob.size > 10 * 1024 * 1024) hinweis(`Das PDF/A hat ${Math.round(blob.size / 1024 / 1024)} MB – sign-me nimmt bis 10 MB. Bitte Pläne kleiner speichern oder Teile getrennt unterschreiben.`, { art: 'fehler' });
    } catch (e) { fehlerMelden(e); } finally { setLaeuft(''); }
  };
  const abgeben = async (f: File) => {
    setLaeuft('zurueck');
    try { const s = await p.zurueckgeben(f); hinweis(`Zurück: ${f.name} – ${s[s.length - 1] ? signaturText(s[s.length - 1]!) : 'unterschrieben'}`); }
    catch (e) { fehlerMelden(e); } finally { setLaeuft(''); }
  };
  return (
    <fieldset class="signieren" classList={{ ziel: ziel() }} onDragOver={(e) => { if (dateienVomRechner(e.dataTransfer)) { e.preventDefault(); setZiel(true); } }}
      onDragLeave={() => setZiel(false)} onDrop={(e) => { e.preventDefault(); setZiel(false); const f = e.dataTransfer?.files[0]; if (f) void abgeben(f); }}>
      <legend>Elektronisch unterschreiben (sign-me)</legend>
      <p class="still-text klein-text">{p.erklaerung} Zurückgeben per Drag & Drop oder „Unterschrieben zurückgeben …“.</p>
      <div class="knopf-reihe">
        <button type="button" class="knopf" disabled={!!laeuft()} onClick={() => void pdfa()}>{laeuft() === 'pdfa' ? 'PDF/A entsteht …' : '1. Als PDF/A laden'}</button>
        <a class="knopf" href={SIGN_ME} target="_blank" rel="noopener">2. sign-me öffnen ↗</a>
        <button type="button" class="knopf" disabled={!!laeuft() || !darf('dokument', 'schreiben')} onClick={() => dateiWaehlen('.pdf,application/pdf', abgeben)}>{laeuft() === 'zurueck' ? 'Wird geprüft …' : '3. Unterschrieben zurückgeben …'}</button>
      </div>
      <For each={p.dokumente()}>{(x) => <SignaturZeile dok={x} extra={p.extra?.(x)} />}</For>
    </fieldset>
  );
}

/** Die Datei als Anfrage an den Server (Inhalt base64). */
export const alsAnfrage = async (f: File) => ({ name: f.name, inhalt: await base64(f) });
