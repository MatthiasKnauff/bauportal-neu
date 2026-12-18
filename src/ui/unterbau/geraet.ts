// Das Gerät: Handy oder Rechner – ein Baustein für alle (wie im bisherigen Bauportal schaltet die Handyansicht bis 820 px
// Breite; ein Tablet quer bleibt normal). Dazu die Handystufe der geöffneten App (Beipackzettel „handy“) und das ＋,
// das eine App am Handy in die Leiste unten legt.
import { createSignal } from 'solid-js';
import type { Handystufe } from '../../kern/modul';
import { holen, merken } from './speicher';

export const HANDY_BREITE = 820;
const abfrage = typeof matchMedia === 'function' ? matchMedia(`(max-width: ${HANDY_BREITE}px)`) : null;
/** Eigene Fenster neben dem Bauportal (die Karte aus dem kleinen Fenster „Zu tun“) sind schmal, aber kein Handy: dort gilt immer die
 *  Rechneransicht. Herausgezogene Fenster (unterbau/ausserhalb) setzen die Klasse selbst; das Gerät bleibt dort das der Seite. */
const EIGENES_FENSTER = typeof location !== 'undefined' && /[?&]karte=/.test(location.search);
if (EIGENES_FENSTER && typeof document !== 'undefined') document.documentElement.classList.add('eigenes-fenster');   // für die Stile (stil.css)
const [handy, setHandy] = createSignal(!EIGENES_FENSTER && !!abfrage?.matches);
abfrage?.addEventListener('change', (e) => setHandy(!EIGENES_FENSTER && e.matches));
/** Handy hoch oder quer (18.12.2026, fürs Skizzieren): schmal wie oben – oder niedrig mit Fingerbedienung (ein Handy quer ist breiter als
 *  820 px und gilt sonst als Rechner). */
const abfrageTelefon = typeof matchMedia === 'function' ? matchMedia(`(max-width: ${HANDY_BREITE}px), (max-height: 520px) and (pointer: coarse)`) : null;
const [telefon, setTelefon] = createSignal(!EIGENES_FENSTER && !!abfrageTelefon?.matches);
abfrageTelefon?.addEventListener('change', (e) => setTelefon(!EIGENES_FENSTER && e.matches));
export { telefon };
/** Schmales Fenster (Handy): die Plätze stehen nacheinander, unten die Leiste. */
export { handy };
/** Bedienung mit dem Finger (Handy, Tablet): kein Sprung ins erste Feld (die Tastatur ginge auf und schöbe die Seite), kein eigenes Kontextmenü.
 *  w: das Fenster, in dem gefragt wird (herausgezogene Fenster). */
export const tippen = (w: Window = window): boolean => w.matchMedia('(pointer: coarse)').matches;

const [stufe, setStufe] = createSignal<Handystufe>('voll');
/** Was die geöffnete App am Handy darf – setzt die Oberfläche beim Wechsel der App (Startseite: voll). */
export { stufe as handystufe, setStufe as setHandystufe };
/** Am Handy nur ansehen? Dann gilt jedes Recht zum Ändern als nicht da (die Bausteine fragen ohnehin darf()). */
export const nurAnsehen = () => handy() && (stufe() === 'lesen' || stufe() === 'keine');

export interface HandyPlus { titel: string; tun: () => void }
const [plus, setPlus] = createSignal<HandyPlus | null>(null);
/** Das ＋ der Leiste unten: der Hauptknopf („Neu“) der geöffneten Ansicht – nur in Apps, die am Handy alles können. */
export { plus as handyPlus, setPlus as setHandyPlus };

// Leiste unten: Vorgabe wie im bisherigen Bauportal (Start · Bautagebuch · Post · Adressen · Suche – „Aufgaben“ ist in Post & Vorgänge aufgegangen); fehlt eine App,
// rückt die nächste aus ERSATZ nach – vor die Suche, damit das ＋ immer in der Mitte steht.
export const LEISTE_VORGABE = ['start', 'bautagebuch', 'post', 'adressen', 'suche'];
export const ERSATZ = ['post', 'bautagebuch', 'adressen', 'dateien', 'bauzeitenplan', 'ava'];
/** Die gewählten Plätze aus der Darstellung („start,bautagebuch,…“) – leer: die Vorgabe. */
export const handyleistePlaetze = (w: unknown): string[] => { const l = String(w ?? '').split(',').map((x) => x.trim()).filter(Boolean); return l.length ? l : LEISTE_VORGABE; };

/** Apps mit eigener Handyansicht: am Handy auf „Desktop-Ansicht“ umgeschaltet (wie bisher, je Gerät gemerkt) – zurück über „Handy-Ansicht“. */
const [desktop, setDesktop] = createSignal<string[]>(holen('bp_desktop_apps', []));
export const desktopGewaehlt = (app: string) => desktop().includes(app);
export function desktopWaehlen(app: string, an: boolean): void {
  setDesktop(an ? [...new Set([...desktop(), app])] : desktop().filter((x) => x !== app)); merken('bp_desktop_apps', desktop());
}

/** Tastatur am Handy (wie im bisherigen Bautagebuch, „fitApp“): Die Tastatur legt sich am iPhone über die Seite, statt sie
 *  kleiner zu machen. Der sichtbare Teil steht deshalb als --sicht-oben / --sicht-h bereit (Fenster legen sich hinein, ihre
 *  Knöpfe bleiben über der Tastatur), und solange getippt wird, trägt die Seite „tastatur“ (die Leiste unten geht weg). */
if (typeof window !== 'undefined' && window.visualViewport) {
  const vv = window.visualViewport, r = document.documentElement;
  const tippt = (e: Element | null) => !!e && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName) || (e as HTMLElement).isContentEditable);
  // fokus: das Element mit dem Fokus – beim Verlassen eines Feldes nennt das Ereignis, wohin er geht (vorher 50 ms gewartet, bis es feststand)
  const anpassen = (fokus: Element | null = document.activeElement) => {
    r.style.setProperty('--sicht-oben', `${vv.offsetTop}px`); r.style.setProperty('--sicht-h', `${vv.height}px`);
    r.classList.toggle('tastatur', handy() && tippt(fokus) && vv.height < innerHeight - 120);
  };
  vv.addEventListener('resize', () => anpassen()); vv.addEventListener('scroll', () => anpassen());
  addEventListener('focusin', () => anpassen()); addEventListener('focusout', (e) => anpassen(e.relatedTarget instanceof Element ? e.relatedTarget : null));
  anpassen();
}
