// „Drucken nach Format“ (01.12.2026): hat das PDF Seiten in mehreren Papierformaten, wird jedes Format ein eigener Druckauftrag –
// sonst verkleinert der Browser z. B. die A3-Pläne eines Bauantrags auf A4. Das Fenster bleibt offen, bis „Schließen“; jedes
// gedruckte Format bekommt ein grünes Häkchen (gesetzt beim Klick – ob das Papier wirklich herauskam, meldet der Browser nicht).
import { For, Show, createSignal } from 'solid-js';
import { formatGruppen, seitenText, type Formatgruppe } from '../kern/papierformat';
import { Dialog } from './baukasten/dialog';
import { druckeBlob } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';

/** Seitengrößen eines PDFs in pt, so wie die Seite angezeigt wird (gedrehte Seiten getauscht). */
export async function formateVon(blob: Blob): Promise<Formatgruppe[]> {
  const { PDFDocument } = await import('pdf-lib');
  const dok = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true });
  return formatGruppen(dok.getPages().map((s) => { const { width, height } = s.getSize(); return s.getRotation().angle % 180 ? [height, width] : [width, height]; }));
}

/** Nur diese Seiten (Index ab 0) als eigenes PDF. */
async function teilPdf(blob: Blob, seiten: number[]): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib');
  const quelle = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true }), neu = await PDFDocument.create();
  for (const s of await neu.copyPages(quelle, seiten)) neu.addPage(s);
  return new Blob([(await neu.save()).slice()], { type: 'application/pdf' });   // Kopie mit eigenem ArrayBuffer – so will es der Blob
}

/** Das Fenster mit einem Druckauftrag je Format; welche schon gedruckt sind, hält der Aufrufer (bleibt beim Wiederöffnen). */
export function DruckNachFormat(p: { titel: string; blob: Blob; gruppen: Formatgruppe[]; gedruckt: () => Set<string>; onGedruckt: (schluessel: string) => void; onZu: () => void }) {
  const [laeuft, setLaeuft] = createSignal('');
  const naechste = () => p.gruppen.find((g) => !p.gedruckt().has(g.schluessel))?.schluessel;
  const drucken = async (g: Formatgruppe) => {
    setLaeuft(g.schluessel);
    try { druckeBlob(await teilPdf(p.blob, g.seiten)); p.onGedruckt(g.schluessel); }
    catch (err) { hinweis((err as Error).message, { art: 'fehler' }); }
    finally { setLaeuft(''); }
  };
  const gross = () => p.gruppen.filter((g) => g.gross).map((g) => g.name);
  return (
    <Dialog titel={`${p.titel} drucken`} onAbbrechen={p.onZu} knoepfe={<button type="button" class="knopf" onClick={p.onZu}>Schließen</button>}>
      <p>Das PDF hat Seiten in {p.gruppen.length} Formaten. Jedes Format ist ein eigener Druckauftrag, damit nichts verkleinert wird.</p>
      <div class="druckformate">
        <For each={p.gruppen}>{(g, i) => {
          const ok = () => p.gedruckt().has(g.schluessel);
          return (
            <div class="druckformat" classList={{ ok: ok() }}>
              <span><b><Show when={ok()}><span class="druckformat-haken" aria-label="gedruckt">✓</span> </Show>{i() + 1} · {g.name} {g.lage}</b> – {g.seiten.length} {g.seiten.length === 1 ? 'Seite' : 'Seiten'}
                <br /><small class="still-text">Seite {seitenText(g.seiten)}{ok() ? ' · gedruckt' : ''}</small></span>
              <button type="button" class="knopf" classList={{ haupt: naechste() === g.schluessel }} disabled={!!laeuft()} onClick={() => void drucken(g)}>
                {laeuft() === g.schluessel ? 'PDF wird vorbereitet …' : ok() ? 'Nochmal drucken' : `${g.name}-Seiten drucken`}</button>
            </div>);
        }}</For>
      </div>
      <p class="still-text klein-text">Im Druckfenster „Tatsächliche Größe“ und das passende Papier wählen – nicht „An Seite anpassen“.
        <Show when={gross().length}> {gross().join(', ')} druckt das Büro nicht selbst – das PDF an den Plotdienst schicken.</Show></p>
    </Dialog>
  );
}
