// Ein Fenster der Seite vom Browser lösen (Wunsch 11.12.2026, wie das kleine Fenster „Zu tun“) – über den Knopf „Loslösen“ oben rechts im
// Fenster (baukasten/hinausknopf), nicht mehr durch Ziehen über den Rand: der Browser stellt ein solches Fenster hin, wo er will, es sprang
// beim Ziehen irgendwohin (Entscheidung 11.12.2026). Bild-im-Bild von Edge und
// Chrome (Document Picture-in-Picture). Das Fenster selbst – dieselben Knoten, dieselben Daten, dieselbe Reaktivität – wandert in das
// Bild-im-Bild-Fenster und beim Schließen wieder zurück. Es liegt über allen Programmen und lässt sich frei auf jeden Bildschirm schieben.
// Der Browser erlaubt je Tab nur eines (Matthias: „nur eins reicht mir aus“) – ein zweites Herausziehen holt das erste zurück.
import { createSignal } from 'solid-js';
import { hinweis } from './meldungen';
import { DelegatedEvents, delegateEvents } from 'solid-js/web';

type Bip = { requestWindow: (o: { width: number; height: number }) => Promise<Window>; window: Window | null };
const bip = (): Bip | undefined => (window as unknown as { documentPictureInPicture?: Bip }).documentPictureInPicture;

/** Wie das Fenster gelöst wird (Entscheidung 14.12.2026): „oben“ als Bild-im-Bild (immer über allen Programmen, der Browser begrenzt die Größe
 *  auf etwa 80 % des Bildschirms) oder „fenster“ als eigenes Browserfenster (frei groß, liegt aber nicht von selbst obenauf). */
export type Loesart = 'oben' | 'fenster';
/** Kann der Browser das? (Edge und Chrome ab 116, nicht Firefox/Safari) */
export const herausziehbar = (): boolean => !!bip();
/** „Loslösen“ gedrückt: geht es, true – sonst sagt ein Hinweis, warum nicht (Fehler 11.12.2026: über http://192.168… tat sich
 *  nichts, weil der Browser Bild-im-Bild nur auf sicheren Seiten – https – anbietet; niemand erfuhr den Grund). */
export function hinausMoeglich(art: Loesart = 'oben'): boolean {
  if (art === 'fenster' || herausziehbar()) return true;
  hinweis(window.isSecureContext ? 'Fenster außerhalb des Browsers gehen nur in Edge und Chrome.'
    : 'Fenster außerhalb des Browsers gehen nur über die sichere Adresse (https://…) – diese Seite ist über http geöffnet, da bietet der Browser das nicht an.');
  return false;
}

/** Das Dokument, in das Auswahllisten, Kalender und Dialoge eines herausgezogenen Fensters gehören (sonst die Seite). */
const [draussen, setDraussen] = createSignal<{ el: HTMLElement; doc: Document } | null>(null);
export const fensterDraussen = draussen;

/** Das Element in ein Bild-im-Bild-Fenster holen; onZurueck läuft, wenn es wieder in der Seite steht (Fenster geschlossen). */
let offen: Window | null = null;   // nur eines je Tab – ob Bild-im-Bild oder eigenes Fenster
// ein eigenes Fenster überlebte sonst die Seite (Bild-im-Bild schließt der Browser selbst)
addEventListener('pagehide', () => offen?.close());
export async function herausziehen(el: HTMLElement, groesse: { b: number; h: number }, onZurueck: () => void, art: Loesart = 'oben'): Promise<boolean> {
  const b = bip(); if (art === 'oben' && !b) return false;
  offen?.close(); b?.window?.close();   // nur eines je Tab: das vorige kommt zurück
  let w: Window | null;
  // der Browser öffnet nur kurz (etwa 5 s) nach einem Klick oder dem Drücken der Maustaste – nach längerem Ziehen lehnt er ab
  // nie größer als der Bildschirm; beim Bild-im-Bild bestimmt der Browser die Stelle (er merkt sich, wohin das Fenster zuletzt geschoben wurde)
  const breit = Math.min(Math.round(groesse.b), Math.round(screen.availWidth * 0.8)), hoch = Math.min(Math.round(groesse.h), Math.round(screen.availHeight * 0.8));
  try { w = art === 'oben' ? await b!.requestWindow({ width: breit, height: hoch }) : window.open('', '_blank', `popup,width=${breit},height=${hoch}`); }
  catch { w = null; }
  if (!w) { hinweis(art === 'oben' ? 'Der Browser hat das Fenster außerhalb nicht geöffnet.' : 'Der Browser hat das Fenster nicht geöffnet – vielleicht blockiert er Popups für diese Seite.'); return false; }
  offen = w;
  if (art === 'fenster') w.document.title = el.getAttribute('aria-label') ?? document.title;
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
    if (offen === w) offen = null;
    setDraussen(null);
    if (platz?.isConnected) platz.insertBefore(el, danach?.parentNode === platz ? danach : null);
    onZurueck();
  }, { once: true });
  return true;
}

/** Das herausgezogene Fenster schließen (es kommt dabei zurück in die Seite). */
export const hereinholen = (el: HTMLElement): void => { if (draussen()?.el === el) offen?.close(); };

/** Wohin ein Portal (Auswahlliste, Kalender, Dialog) gehört: liegt der Auslöser in einem herausgezogenen Fenster, dorthin. */
export const portalZiel = (aus?: Element | null): HTMLElement => {
  const x = draussen();
  if (!x) return document.body;
  // ohne Auslöser (Dialog): dort, wo gerade gearbeitet wird – das herausgezogene Fenster, wenn es den Fokus hat
  return (aus ? x.el.contains(aus) : x.doc.hasFocus()) ? x.doc.body : document.body;
};
