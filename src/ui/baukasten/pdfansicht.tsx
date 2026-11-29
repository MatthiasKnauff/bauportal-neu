// Baustein „PDF-Ansicht“: ein PDF als Seiten in der eigenen Oberfläche (pdf.js) – nie der PDF-Betrachter des Browsers mit seinen
// eigenen Menüs und Einstellungen. Die Seiten passen sich der Breite an; Drucken und Ablegen bleiben beim Druckwerk.
import { For, Show, createResource, createSignal, onCleanup, onMount } from 'solid-js';

/** Stellschrauben: ebene – was über einer Seite liegt (SVG-Inhalt in Tausendsteln der Seitenbreite, z. B. eine Skizze);
 *  flaeche – die Fläche mit den Seiten (je Seite ein Element data-ziel="seite:<n>"), z. B. um darauf zu zeichnen. */
export function PdfAnsicht(p: { inhalt: Blob; titel?: string; ebene?: (nr: number) => string; flaeche?: (el: HTMLDivElement) => void }) {
  let kasten!: HTMLDivElement;
  const [breite, setBreite] = createSignal(0);
  onMount(() => { p.flaeche?.(kasten); const ro = new ResizeObserver(() => setBreite(kasten.clientWidth)); ro.observe(kasten); onCleanup(() => ro.disconnect()); });
  // pdf.js 6: das Ladeobjekt räumt auf (Worker und Dokument) – je PDF eins, das vorige geht beim Wechsel und am Ende
  let laden: { destroy: () => Promise<void> } | undefined;
  const [dok] = createResource(() => p.inhalt, async (b) => {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    void laden?.destroy();
    const t = pdfjs.getDocument({ data: new Uint8Array(await b.arrayBuffer()) }); laden = t;
    return t.promise;
  });
  onCleanup(() => void laden?.destroy());
  const seiten = () => Array.from({ length: dok()?.numPages ?? 0 }, (_, i) => i + 1);
  return (
    <div class="pdf-ansicht" ref={kasten} role="document" aria-label={p.titel ?? 'PDF'}>
      <Show when={!dok.error} fallback={<p class="fehler-text">Das PDF lässt sich nicht anzeigen.</p>}>
        <For each={seiten()}>{(n) => <PdfSeite dok={dok()!} nr={n} breite={breite()} ebene={p.ebene} />}</For>
      </Show>
    </div>
  );
}

function PdfSeite(p: { dok: { getPage: (n: number) => Promise<import('pdfjs-dist').PDFPageProxy> }; nr: number; breite: number; ebene?: (nr: number) => string }) {
  let leinwand!: HTMLCanvasElement;
  const [hoch, setHoch] = createSignal(1414);   // Höhe in Tausendsteln der Breite (wie gezeigt, auch gedreht)
  let lauf: { cancel: () => void } | null = null;
  const zeichnen = async () => {
    if (!p.breite) return;
    const seite = await p.dok.getPage(p.nr), b0 = seite.getViewport({ scale: 1 }), dpr = window.devicePixelRatio || 1;
    setHoch(Math.round((b0.height / b0.width) * 1000));
    const massstab = (p.breite - 16) / b0.width, vp = seite.getViewport({ scale: massstab * dpr });
    leinwand.width = Math.floor(vp.width); leinwand.height = Math.floor(vp.height);
    leinwand.style.width = `${Math.floor(vp.width / dpr)}px`; leinwand.style.height = `${Math.floor(vp.height / dpr)}px`;
    lauf?.cancel();
    const r = seite.render({ canvas: leinwand, canvasContext: leinwand.getContext('2d')!, viewport: vp });
    lauf = r; await r.promise.catch(() => { /* abgebrochen: neu gezeichnet */ });
  };
  const [_] = createResource(() => [p.breite, p.nr] as const, () => zeichnen());
  return (
    <div class="pdf-blatt" data-ziel={`seite:${p.nr}`}>
      <canvas ref={leinwand} class="pdf-seite" aria-label={`Seite ${p.nr}`} />
      <Show when={p.ebene}>{(e) => <svg class="pdf-ebene" viewBox={`0 0 1000 ${hoch()}`} aria-hidden="true" innerHTML={e()(p.nr)} />}</Show>
    </div>
  );
}
