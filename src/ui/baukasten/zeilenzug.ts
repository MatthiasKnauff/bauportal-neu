// Baustein „Zeilen ziehen“: gewählte Zeilen mit der Maus an eine andere Stelle ziehen – überall gleich (LV, Bauzeitenplan).
// Die ganze Zeile ist der Griff (erst ab ein paar Pixeln Weg wird gezogen, ein Klick bleibt ein Klick); sind mehrere gewählt,
// wandern alle; mit Strg wird kopiert. Hält man über einem zugeklappten Punkt kurz still, klappt er auf. Am Rand rollt die
// Fläche mit; Esc bricht ab. Wohin es geht und was beim Loslassen geschieht, sagt die Ansicht.

import { ziehenAmFenster } from '../unterbau/ziehen';

/** Kurz stillhalten über einem zugeklappten Punkt, dann klappt er auf (ms). */
export const AUFKLAPPEN_NACH = 600;
const SCHWELLE = 6;

export interface Zug<Z> { ids: string[]; ziel: Z; kopie: boolean }

export function zeilenZiehen<Z>(o: {
  start: PointerEvent;
  /** die gezogenen Kennungen – erst wenn wirklich gezogen wird (vorher ggf. die angefasste Zeile wählen) */
  ids: () => string[];
  /** Ziel unter der Maus (oder keins) */
  ziel: (ev: PointerEvent) => Z | null;
  /** zum Zeichnen der Einfügelinie: der Zug, solange er läuft; null am Ende */
  onZug: (z: Zug<Z> | null) => void;
  onAblegen: (z: Zug<Z>) => void;
  /** zugeklappter Punkt unter der Maus (Kennung) – und wie er aufklappt */
  zu?: (ev: PointerEvent) => string | null; aufklappen?: (id: string) => void;
  /** rollt am oberen/unteren Rand mit */
  rollen?: HTMLElement;
  /** Stellschraube „waagerecht“ (17.12.2026, Register nebeneinander): gezogen wird ab ein paar Pixeln Weg zur Seite */
  waagerecht?: boolean;
}): void {
  const y0 = o.start.clientY, x0 = o.start.clientX;
  let zug: Zug<Z> | null = null, ids: string[] | null = null, letzte: PointerEvent | null = null;
  let warten: { id: string; uhr: ReturnType<typeof setTimeout> } | null = null;
  const stillhalten = (ev: PointerEvent) => {
    const id = o.zu?.(ev) ?? null;
    if (warten && warten.id === id) return;
    if (warten) clearTimeout(warten.uhr);
    warten = id && o.aufklappen ? { id, uhr: setTimeout(() => { o.aufklappen!(id); warten = null; if (letzte) bewegt(letzte); }, AUFKLAPPEN_NACH) } : null;
  };
  const bewegt = (ev: PointerEvent) => {
    letzte = ev;
    if (!ids) { if (Math.abs(o.waagerecht ? ev.clientX - x0 : ev.clientY - y0) < SCHWELLE) return; ids = o.ids(); }
    const z = o.ziel(ev);
    if (z !== null) { zug = { ids, ziel: z, kopie: ev.ctrlKey || ev.metaKey }; o.onZug(zug); }
    stillhalten(ev);
  };
  const rand = setInterval(() => {
    if (!o.rollen || !letzte || !ids) return;
    const r = o.rollen.getBoundingClientRect(), d = letzte.clientY < r.top + 30 ? -12 : letzte.clientY > r.bottom - 30 ? 12 : 0;
    if (d) { o.rollen.scrollTop += d; bewegt(letzte); }
  }, 30);
  const ende = () => { clearInterval(rand); if (warten) clearTimeout(warten.uhr); o.onZug(null); };
  ziehenAmFenster(bewegt, (ev) => { const z = zug; ende(); if (ids) klickNachZugSchlucken(ev.view ?? window); if (z) { z.kopie = ev.ctrlKey || ev.metaKey; o.onAblegen(z); } }, o.start, () => { if (!ids) return false; zug = null; ende(); return true; });
}

/** Nach einem echten Zug schickt der Browser beim Loslassen noch einen Klick auf die Zeile darunter – der ist kein Klick und wird
 *  geschluckt (vorher im Bauzeitenplan selbst mit Merker und Zeitgeber, in den anderen Ansichten gar nicht). Kommt keiner (Maus über
 *  etwas anderem losgelassen), gilt die Sperre nur bis zum nächsten Drücken. */
function klickNachZugSchlucken(w: Window): void {
  const klick = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); weg(); };
  const weg = () => { w.removeEventListener('click', klick, true); w.removeEventListener('pointerdown', weg, true); };
  w.addEventListener('click', klick, true); w.addEventListener('pointerdown', weg, true);
}
