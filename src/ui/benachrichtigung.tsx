// Windows-Benachrichtigungen über den Browser (Edge, Chrome – Wunsch 05.12.2026): auf diesem Gerät eingeschaltet, meldet das Bauportal
// neue Punkte der Arten, die auf „Meldung“ stehen (Verwaltung → Meldungen), in „Alles offen“ und To-dos, die heute fällig werden – gebündelt (höchstens eine Meldung je 5 Minuten) und nur, solange
// ein Fenster des Bauportals offen ist. Was schon gemeldet wurde, merkt sich das Gerät; nach dem Einschalten zählt erst, was danach kommt.
// Klick auf die Meldung holt das Fenster nach vorn und öffnet „Alles offen“. Schon gemeldete Schlüssel merkt sich das Gerät (höchstens 2000).
import { Kartenrahmen } from './baukasten/kartenrahmen';
import { FeldEingabe } from './baukasten/feld';
import { Show, createSignal, onCleanup, type JSX } from 'solid-js';
import { holen, merken } from './unterbau/speicher';
import { hinweis } from './unterbau/meldungen';
import { meineRegeln, offenDaten, offenePunkte, projektStufe } from './allesoffen';
import { kontextVon } from '../module/post/quellen';
import { punktWie } from '../module/post/zutun';
import { teilen } from '../module/post/todo';
import { lebende } from './unterbau/abgleich';
import { appOeffnen } from './sprung';
import { heuteIso } from '../kern/datum';
import { ruf } from './unterbau/api';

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
  const geschlossen = await pushAbgleichen(ja);
  hinweis(ja ? `Benachrichtigungen auf diesem Gerät an${geschlossen ? ' – auch bei geschlossenem Browser' : ''}.` : 'Benachrichtigungen auf diesem Gerät aus.');
}

// Web-Push (Entscheidung 05.12.2026, im Büro unter Verwaltung → Mailserver einstellbar, ab Werk aus): dann meldet sich dieses Gerät beim
// Push-Dienst des Browsers an, und Erinnerungen kommen auch bei geschlossenem Browser (server/webpush.ts, public/sw.js)
const [push, setPush] = createSignal<{ an: boolean; schluessel: string | null; geraete: number } | null>(null);
const bytes = (b64: string) => { const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
async function pushAbgleichen(ja: boolean): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) return false;   // ohne Service Worker (z. B. in der Entwicklung) nur die Meldungen bei offenem Fenster
  const p = await ruf<{ an: boolean; schluessel: string | null; geraete: number }>('/api/push'); setPush(p);
  const abo = await reg.pushManager.getSubscription();
  if (ja && p.an && p.schluessel) {
    const neu = abo ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(p.schluessel) });
    await ruf('/api/push/abo', neu.toJSON());
    return true;
  }
  if (abo) { await ruf('/api/push/ende', { endpoint: abo.endpoint }); await abo.unsubscribe(); }
  return false;
}

/** Was gemeldet werden könnte: Vorschläge und heute fällige To-dos – je ein Schlüssel. */
function kandidaten() {
  const alle = offenePunkte(null), aufgaben = lebende('aufgabe'), rg = meineRegeln();
  const { vorschlaege: v, todos } = teilen(alle, aufgaben);
  // je Art „Meldung“ (05.12.2026) – mit Regler je Projekt und „nur meine To-dos“ (die übernommenen Vorschläge stehen nicht mehr links)
  const uebernommen = new Set(alle.map((x) => x.key).filter((k) => !v.some((y) => y.key === k)));
  const vorschlaege = alle.filter((x) => x.ziel.objekt !== 'aufgabe' && punktWie(x, rg, { stufe: projektStufe, uebernommen, kontext: kontextVon(offenDaten()) }) === 'meldung');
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
  return <Show when={moeglich()}><Kartenrahmen label="Benachrichtigungen in Windows" titel="Benachrichtigungen in Windows (über Edge oder Chrome)">
    <p class="still-text klein-text">Auf diesem Gerät: neue Vorschläge in „Alles offen“ und heute fällige To-dos als Windows-Meldung – gebündelt, höchstens alle 5 Minuten, solange ein Fenster des Bauportals offen ist.</p>
    <FeldEingabe feld={{ name: 'windows_meldungen', titel: 'Windows-Meldungen auf diesem Gerät', art: 'ja_nein' }} wert={an()} onWert={(w) => void benachrichtigungSetzen(w === true)} />
    <Show when={push()?.an}><p class="still-text klein-text">Im Büro eingeschaltet: Erinnerungen kommen auch bei geschlossenem Browser (über den Push-Dienst des Browsers, verschlüsselt).</p></Show>
  </Kartenrahmen></Show>;
}
