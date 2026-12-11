// Ein Fenster der Seite aus dem Browser herausziehen (Wunsch 11.12.2026, wie das kleine Fenster „Zu tun“): Bild-im-Bild von Edge und
// Chrome (Document Picture-in-Picture). Das Fenster selbst – dieselben Knoten, dieselben Daten, dieselbe Reaktivität – wandert in das
// Bild-im-Bild-Fenster und beim Schließen wieder zurück. Es liegt über allen Programmen und lässt sich frei auf jeden Bildschirm schieben.
// Der Browser erlaubt je Tab nur eines (Matthias: „nur eins reicht mir aus“) – ein zweites Herausziehen holt das erste zurück.
import { createSignal } from 'solid-js';
import { hinweis } from './meldungen';
import { DelegatedEvents, delegateEvents } from 'solid-js/web';

type Bip = { requestWindow: (o: { width: number; height: number; preferInitialWindowPlacement?: boolean }) => Promise<Window>; window: Window | null };
const bip = (): Bip | undefined => (window as unknown as { documentPictureInPicture?: Bip }).documentPictureInPicture;

/** Kann der Browser das? (Edge und Chrome ab 116, nicht Firefox/Safari) */
export const herausziehbar = (): boolean => !!bip();
/** Über den Rand hinaus losgelassen: geht es, true – sonst sagt ein Hinweis, warum nicht (Fehler 11.12.2026: über http://192.168… tat sich
 *  nichts, weil der Browser Bild-im-Bild nur auf sicheren Seiten – https – anbietet; niemand erfuhr den Grund). */
export function hinausMoeglich(): boolean {
  if (herausziehbar()) return true;
  hinweis(window.isSecureContext ? 'Fenster außerhalb des Browsers gehen nur in Edge und Chrome.'
    : 'Fenster außerhalb des Browsers gehen nur über die sichere Adresse (https://…) – diese Seite ist über http geöffnet, da bietet der Browser das nicht an.');
  return false;
}

/** Das Dokument, in das Auswahllisten, Kalender und Dialoge eines herausgezogenen Fensters gehören (sonst die Seite). */
const [draussen, setDraussen] = createSignal<{ el: HTMLElement; doc: Document } | null>(null);
export const fensterDraussen = draussen;

/** Ist die Maus am Rand der Seite angekommen (oder schon darüber)? Dort geht ein gezogenes Fenster hinaus – nicht erst beim Loslassen
 *  außerhalb: das Loslassen außerhalb des Browsers kommt nicht auf jedem Rechner bei der Seite an (Fehler 11.12.2026 – das Fenster blieb
 *  dann an der Maus hängen und nichts ging auf). */
export const amRandDerSeite = (x: number, y: number): boolean => x <= 1 || y <= 1 || x >= innerWidth - 2 || y >= innerHeight - 2;

/** Liegt der Punkt außerhalb des Browserfensters? (Ziehen mit gefangenem Zeiger meldet auch Lagen außerhalb) */
export const ausserhalbDerSeite = (x: number, y: number): boolean => x < 0 || y < 0 || x >= innerWidth || y >= innerHeight;

/** Das Element in ein Bild-im-Bild-Fenster holen; onZurueck läuft, wenn es wieder in der Seite steht (Fenster geschlossen). */
export async function herausziehen(el: HTMLElement, groesse: { b: number; h: number }, onZurueck: () => void): Promise<boolean> {
  const b = bip(); if (!b) return false;
  b.window?.close();   // nur eines je Tab: das vorige kommt zurück
  let w: Window;
  // der Browser öffnet nur kurz (etwa 5 s) nach einem Klick oder dem Drücken der Maustaste – nach längerem Ziehen lehnt er ab
  // preferInitialWindowPlacement: der Browser merkt sich sonst, wo das letzte Fenster außerhalb stand und wie groß es war – auch wenn das
  // (anderer Bildschirm, an den Rand geschoben) gar nicht mehr im Bild liegt: das Fenster „verschwand im Nichts“ (Fehler 11.12.2026).
  // So öffnet es immer an der Stelle des Browsers für neue Fenster, ganz sichtbar; nie größer als der Bildschirm.
  const breit = Math.min(Math.round(groesse.b), Math.round(screen.availWidth * 0.8)), hoch = Math.min(Math.round(groesse.h), Math.round(screen.availHeight * 0.8));
  try { w = await b.requestWindow({ width: breit, height: hoch, preferInitialWindowPlacement: true }); }
  catch { hinweis('Der Browser hat das Fenster außerhalb nicht geöffnet.'); return false; }
  const d = w.document;
  // Aussehen wie in der Seite: dieselben Stilblätter, dieselben Klassen und Variablen an html und body (Design, Dunkel, Größe)
  for (const s of document.querySelectorAll('link[rel="stylesheet"], style')) d.head.append(s.cloneNode(true));
  for (const a of document.documentElement.attributes) d.documentElement.setAttribute(a.name, a.value);
  d.body.className = document.body.className; d.body.classList.add('ausserhalb');
  d.documentElement.classList.add('eigenes-fenster');   // schmal heißt hier nicht Handy (stil.css)
  delegateEvents([...DelegatedEvents], d);   // Klicks der Oberfläche laufen über das Dokument (Solid) – auch im neuen
  const platz = el.parentNode, danach = el.nextSibling;
  d.body.append(el);
  setDraussen({ el, doc: d });
  w.addEventListener('pagehide', () => {
    setDraussen(null);
    if (platz?.isConnected) platz.insertBefore(el, danach?.parentNode === platz ? danach : null);
    onZurueck();
  }, { once: true });
  return true;
}

/** Das herausgezogene Fenster schließen (es kommt dabei zurück in die Seite). */
export const hereinholen = (el: HTMLElement): void => { if (draussen()?.el === el) bip()?.window?.close(); };

/** Wohin ein Portal (Auswahlliste, Kalender, Dialog) gehört: liegt der Auslöser in einem herausgezogenen Fenster, dorthin. */
export const portalZiel = (aus?: Element | null): HTMLElement => {
  const x = draussen();
  if (!x) return document.body;
  // ohne Auslöser (Dialog): dort, wo gerade gearbeitet wird – das herausgezogene Fenster, wenn es den Fokus hat
  return (aus ? x.el.contains(aus) : x.doc.hasFocus()) ? x.doc.body : document.body;
};
