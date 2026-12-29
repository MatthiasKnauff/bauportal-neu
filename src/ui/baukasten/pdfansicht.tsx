// Baustein „PDF-Ansicht“: ein PDF als Seiten in der eigenen Oberfläche (pdf.js) – nie der PDF-Betrachter des Browsers mit seinen
// eigenen Menüs und Einstellungen. Die Seiten passen sich der Breite an; Drucken und Ablegen bleiben beim Druckwerk.
import { For, Show, createResource, createSignal, onCleanup, onMount, type JSX } from 'solid-js';

/** Stellschraube darueber: was über den Seiten liegt (z. B. die Zeichenebene der Skizze) – im selben Kasten wie die Seiten,
 *  je Seite ein Element data-ziel="seite:<n>" als Anker. */
/** Stellschraube aufSeite: was auf einer Seite liegt (z. B. Eingabefelder beim „Im PDF ausfüllen“) – in Prozent der Seite gesetzt. */
/** Stellschraube zoom: 1 = Seitenbreite (ab Werk), größer zum Hineinsehen – der Kasten rollt dann auch seitlich. */
/** Stellschraube seitenleiste: links die Seiten als kleine Bilder zum Springen (wie bisher im Viewer am Rechner, ab drei Seiten). */
export function PdfAnsicht(p: { inhalt: Blob; titel?: string; darueber?: JSX.Element; aufSeite?: (nr: number) => JSX.Element; zoom?: number; seitenleiste?: boolean }) {
  let kasten!: HTMLDivElement;
  const [breite, setBreite] = createSignal(0);
  onMount(() => { const ro = new ResizeObserver(() => setBreite(kasten.clientWidth)); ro.observe(kasten); onCleanup(() => ro.disconnect()); });
  // pdf.js 6: das Ladeobjekt räumt auf (Worker und Dokument) – je PDF eins, das vorige geht beim Wechsel und am Ende
  let laden: { destroy: () => Promise<void> } | undefined;
  const [dok] = createResource(() => p.inhalt, async (b) => {
    // die Fassung für ältere Browser: Die andere verlangt Funktionen, die nur die neuesten kennen (Map.getOrInsertComputed) – auf älteren iPhones, iPads und Rechnern blieb jede PDF leer
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
    void laden?.destroy();
    // die Hilfsdateien liefert der Build unter /pdfjs/ mit (vite.config.ts) – ohne sie bleiben Scans mit JBIG2/JPEG2000 leer (15.12.2026)
    const t = pdfjs.getDocument({ data: new Uint8Array(await b.arrayBuffer()), wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/', cMapUrl: '/pdfjs/cmaps/', standardFontDataUrl: '/pdfjs/standard_fonts/' }); laden = t;
    return t.promise;
  });
  onCleanup(() => void laden?.destroy());
  // nur das fertig geladene Dokument (21.12.2026): beim Wechsel des PDFs lieferte dok() noch das alte, schon weggeräumte – die Seiten
  // zeigten die vorige Datei oder blieben schwarz
  const fertig = () => (dok.state === 'ready' ? dok() : undefined);
  const seiten = () => Array.from({ length: dok.error ? 0 : fertig()?.numPages ?? 0 }, (_, i) => i + 1);   // ein unlesbares PDF hat keine Seiten
  // die Seite oben im Kasten – in der Seitenleiste hervorgehoben
  const [oben, setOben] = createSignal(1);
  const rollen = () => { if (!p.seitenleiste) return; const t = kasten.getBoundingClientRect().top + 40;
    for (const b of kasten.querySelectorAll<HTMLElement>('.pdf-blatt')) if (b.getBoundingClientRect().bottom > t) { setOben(Number(b.dataset.ziel!.slice(6))); return; } };
  const springen = (n: number) => kasten.querySelector(`[data-ziel="seite:${n}"]`)?.scrollIntoView({ block: 'start' });
  const ansicht = (
    <div class="pdf-ansicht" ref={kasten} role="document" aria-label={p.titel ?? 'PDF'} onScroll={rollen}>
      <Show when={!dok.error} fallback={<p class="fehler-text">Das PDF lässt sich nicht anzeigen.</p>}>
        <div class="pdf-seiten"><For each={seiten()}>{(n) => <PdfSeite dok={fertig()!} nr={n} breite={breite() * (p.zoom ?? 1)} auf={p.aufSeite?.(n)} />}</For>{p.darueber}</div>
      </Show>
    </div>
  );
  return (
    <Show when={p.seitenleiste && seiten().length >= 3} fallback={ansicht}>
      <div class="pdf-mit-leiste">
        <nav class="pdf-leiste" aria-label="Seiten"><For each={seiten()}>{(n) =>
          <button type="button" classList={{ aktiv: oben() === n }} aria-label={`Seite ${n}`} onClick={() => springen(n)}>
            <PdfSeite dok={fertig()!} nr={n} breite={136} erstSichtbar /><small>Seite {n}</small></button>}</For></nav>
        {ansicht}
      </div>
    </Show>
  );
}

/** erstSichtbar: erst zeichnen, wenn die Seite zu sehen ist (kleine Bilder der Seitenleiste) */
function PdfSeite(p: { dok: { getPage: (n: number) => Promise<import('pdfjs-dist').PDFPageProxy> }; nr: number; breite: number; auf?: JSX.Element; erstSichtbar?: boolean }) {
  let leinwand!: HTMLCanvasElement;
  let lauf: { cancel: () => void } | null = null, folge = 0;
  const zeichnen = async () => {
    if (!p.breite) return;
    // ein neuer Lauf bricht den vorigen ab – auch den, der noch auf die Seite wartet (sonst malte er später ins Blatt des neuen PDFs)
    lauf?.cancel(); const mein = ++folge;
    const seite = await p.dok.getPage(p.nr).catch(() => null); if (!seite || mein !== folge) return;
    const b0 = seite.getViewport({ scale: 1 }), dpr = window.devicePixelRatio || 1;
    const massstab = (p.breite - 16) / b0.width, vp = seite.getViewport({ scale: massstab * dpr });
    leinwand.width = Math.floor(vp.width); leinwand.height = Math.floor(vp.height);
    leinwand.style.width = `${Math.floor(vp.width / dpr)}px`; leinwand.style.height = `${Math.floor(vp.height / dpr)}px`;
    const r = seite.render({ canvas: leinwand, canvasContext: leinwand.getContext('2d')!, viewport: vp });
    lauf = r; await r.promise.catch(() => { /* abgebrochen: neu gezeichnet */ });
  };
  const [sichtbar, setSichtbar] = createSignal(!p.erstSichtbar);
  onMount(() => { if (sichtbar()) return; const io = new IntersectionObserver((E) => { if (E.some((e) => e.isIntersecting)) { setSichtbar(true); io.disconnect(); } }); io.observe(leinwand); onCleanup(() => io.disconnect()); });
  // neu zeichnen auch bei neuem Dokument (gleiche Seitenzahl: die Seite bleibt stehen und bekam sonst nie das neue PDF)
  const [_] = createResource(() => (sichtbar() ? [p.dok, p.breite, p.nr] as const : false), () => zeichnen());
  return (
    // Stellschraube --blatt: Breite der Seite – was über der Seite liegt (z. B. Korrekturen der Rechnungsprüfung), wächst damit mit
    <div class="pdf-blatt" data-ziel={`seite:${p.nr}`} style={p.breite ? { '--blatt': `${p.breite - 16}px` } : undefined}>
      <canvas ref={leinwand} class="pdf-seite" aria-label={`Seite ${p.nr}`} />
      {p.auf}
    </div>
  );
}
