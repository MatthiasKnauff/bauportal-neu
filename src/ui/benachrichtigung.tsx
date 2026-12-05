// Windows-Benachrichtigungen über den Browser (Edge, Chrome – Wunsch 05.12.2026): auf diesem Gerät eingeschaltet, meldet das Bauportal
// neue Vorschläge in „Alles offen“ und To-dos, die heute fällig werden – gebündelt (höchstens eine Meldung je 5 Minuten) und nur, solange
// ein Fenster des Bauportals offen ist. Was schon gemeldet wurde, merkt sich das Gerät; nach dem Einschalten zählt erst, was danach kommt.
// Klick auf die Meldung holt das Fenster nach vorn und öffnet „Alles offen“. Schon gemeldete Schlüssel merkt sich das Gerät (höchstens 2000).
import { FeldEingabe } from './baukasten/feld';
import { Show, createSignal, onCleanup, type JSX } from 'solid-js';
import { holen, merken } from './unterbau/speicher';
import { hinweis } from './unterbau/meldungen';
import { offenePunkte } from './allesoffen';
import { teilen } from '../module/post/todo';
import { lebende } from './unterbau/abgleich';
import { appOeffnen } from './sprung';
import { heuteIso } from '../kern/datum';

const SCHLUESSEL = 'bp.benachrichtigung', GEMELDET = 'bp.benachrichtigung.gemeldet', ABSTAND_MS = 5 * 60_000;
const moeglich = () => typeof window !== 'undefined' && 'Notification' in window;
const [an, setAn] = createSignal(holen(SCHLUESSEL, false) && moeglich() && Notification.permission === 'granted');

export async function benachrichtigungSetzen(ja: boolean): Promise<void> {
  if (ja) {
    if (!moeglich()) { hinweis('Dieser Browser kann keine Benachrichtigungen zeigen.', { art: 'fehler' }); return; }
    const r = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (r !== 'granted') { hinweis('Der Browser hat Benachrichtigungen nicht erlaubt – in den Website-Einstellungen von Edge freigeben.', { art: 'fehler' }); return; }
    merken(GEMELDET, schluessel());   // nur, was ab jetzt kommt
  }
  merken(SCHLUESSEL, ja); setAn(ja);
  hinweis(ja ? 'Benachrichtigungen auf diesem Gerät an.' : 'Benachrichtigungen auf diesem Gerät aus.');
}

/** Was gemeldet werden könnte: Vorschläge und heute fällige To-dos – je ein Schlüssel. */
function kandidaten() {
  const { vorschlaege, todos } = teilen(offenePunkte(null), lebende('aufgabe'));
  const heute = heuteIso();
  return [...vorschlaege.map((x) => ({ k: x.key, t: x.titel })), ...todos.filter((x) => x.art !== 'warte' && x.faellig && x.faellig <= heute).map((x) => ({ k: `f:${x.key}:${heute}`, t: `Fällig: ${x.titel}` }))];
}
const schluessel = () => kandidaten().map((x) => x.k);

/** Läuft einmal in der App: schaut jede Minute nach (nicht bei jeder Änderung – die Rechnung von „Alles offen“ ist nicht umsonst) und meldet
 *  Neues gebündelt, höchstens alle 5 Minuten. */
export function Benachrichtigungen(): JSX.Element {
  let zuletzt = 0;
  const melden = () => {
    if (!an() || Notification.permission !== 'granted' || Date.now() - zuletzt < ABSTAND_MS) return;
    const gemeldet = new Set(holen<string[]>(GEMELDET, [])), neu = kandidaten().filter((x) => !gemeldet.has(x.k));
    if (!neu.length) return;
    merken(GEMELDET, [...gemeldet, ...neu.map((x) => x.k)].slice(-2000));
    zuletzt = Date.now();
    const n = new Notification(neu.length === 1 ? 'Bauportal' : `Bauportal – ${neu.length} neu`, { body: neu.slice(0, 4).map((x) => x.t).join('\n') + (neu.length > 4 ? '\n…' : ''), tag: 'bauportal-offen' });
    n.onclick = () => { window.focus(); appOeffnen('post', 'offen'); n.close(); };
  };
  const takt = setInterval(melden, 60_000);
  onCleanup(() => clearInterval(takt));
  return null;
}

/** Schalter in Mein Konto → Meldungen. */
export function BenachrichtigungSchalter(): JSX.Element {
  return <Show when={moeglich()}>
    <h4>Benachrichtigungen in Windows (über Edge oder Chrome)</h4>
    <p class="still-text klein-text">Auf diesem Gerät: neue Vorschläge in „Alles offen“ und heute fällige To-dos als Windows-Meldung – gebündelt, höchstens alle 5 Minuten, solange ein Fenster des Bauportals offen ist.</p>
    <FeldEingabe feld={{ name: 'windows_meldungen', titel: 'Windows-Meldungen auf diesem Gerät', art: 'ja_nein' }} wert={an()} onWert={(w) => void benachrichtigungSetzen(w === true)} />
  </Show>;
}
