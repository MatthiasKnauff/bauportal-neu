// Reiter „Nachrichten“ rechts in der Ausschreibung (Wunsch 11.12.2026, neben Details · Kataloge · Bauteile): was zu diesem LV online
// eingegangen ist – Angebot, Rechnung, Nachtrag, Bieterfrage, Fristbitte, Unterlagen (zentraler Eingang, server/onlineeingang.ts).
// Der Reiter ist rot, solange Ungesehenes da ist, und blinkt bei frisch Eingegangenem. Ein Klick auf die Zeile führt in die Ansicht, in der
// man damit arbeitet, und hakt sie für mich ab („gesehen“ je Person).
import { For, Show, createRoot, createSignal, type JSX } from 'solid-js';
import { vomServer } from './unterbau/vomserver';
import type { OnlineEingang } from '../module/post/online';
import type { Zeile } from '../kern/befehl';
import { ruf } from './unterbau/api';
import { fehlerMelden } from './unterbau/meldungen';
import { appOeffnen } from './sprung';

const FRISCH_MS = 10 * 60 * 1000, ABFRAGE_MS = 45 * 1000;
// ein Stand für das gerade gezeigte LV: der Reiter (Marke) und die Liste lesen dasselbe
const [lvId, setLvId] = createSignal<string | null>(null), [jetzt, setJetzt] = createSignal(Date.now());
const [stand, { refetch, mutate }] = createRoot(() => vomServer(lvId, (id) => ruf<{ eingaenge: OnlineEingang[] }>(`/api/online/eingang?lv=${encodeURIComponent(id)}`).then((r) => r.eingaenge), [] as OnlineEingang[]));
let uhr: ReturnType<typeof setInterval> | undefined;
/** Welches LV rechts gezeigt wird – ab dann wird regelmäßig nachgesehen (nur solange das Fenster zu sehen ist). */
export function nachrichtenFuer(lv: Zeile | undefined): void {
  if ((lv?.id ?? null) !== lvId()) setLvId(lv?.id ?? null);
  uhr ??= setInterval(() => { setJetzt(Date.now()); if (lvId() && document.visibilityState === 'visible') void refetch(); }, ABFRAGE_MS);
}
const offene = () => (stand() ?? []).filter((x) => !x.gesehen);
/** Marke am Reiter: rot bei Ungesehenem, blinkend, wenn es frisch ist. */
export const nachrichtenMarke = (): string | undefined => { const o = offene(); return !o.length ? undefined : o.some((x) => jetzt() - Date.parse(x.zeit) < FRISCH_MS) ? 'rot blinkt' : 'rot'; };
export const nachrichtenTitel = (): string => (offene().length ? `Nachrichten ${offene().length}` : 'Nachrichten');

const gesehen = (ids: string[], an = true) => { if (!ids.length) return;
  mutate((stand() ?? []).map((x) => (ids.includes(x.id) ? { ...x, gesehen: an } : x)));
  void ruf('/api/online/gesehen', { ids, gesehen: an }).catch((e) => { fehlerMelden(e); refetch(); }); };
const zeitText = (z: string) => { const d = new Date(z), heute = new Date().toDateString() === d.toDateString();
  return heute ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }); };

export function LvNachrichten(p: { lv: Zeile }): JSX.Element {
  nachrichtenFuer(p.lv);
  return <div class="lvn">
    <Show when={(stand() ?? []).length} fallback={<p class="still-text">{stand.loading ? 'Wird gelesen …' : 'Zu diesem LV ist online noch nichts eingegangen. Hier steht, was Bieter:innen und die beauftragte Firma über ihren Link einreichen: Angebot, Bieterfrage, Rechnung, Nachtrag, Unterlagen.'}</p>}>
      <p class="lvn-kopf"><span class="still-text">{offene().length ? `${offene().length} ungesehen` : 'alles gesehen'}</span>
        <Show when={offene().length}><button type="button" class="knopf klein" onClick={() => gesehen(offene().map((x) => x.id))}>Alle gesehen</button></Show></p>
      <For each={stand()}>{(x) => <div class="lvn-zeile" classList={{ neu: !x.gesehen, frisch: !x.gesehen && jetzt() - Date.parse(x.zeit) < FRISCH_MS }}>
        <button type="button" class="lvn-haupt" title="Öffnet die Ansicht dazu und hakt die Nachricht für mich ab" onClick={() => { gesehen([x.id]); appOeffnen('ava', x.ansicht); }}>
          <span class="lvn-oben"><span class={`pille lvn-art lvn-${x.art}`}>{x.wort}</span><b>{x.titel}</b><small>{zeitText(x.zeit)}</small></span>
          <span class="lvn-von">{x.von}</span><Show when={x.text}><span class="lvn-text">{x.text}</span></Show></button>
        <button type="button" class="lvn-haken" aria-label={x.gesehen ? 'Als ungesehen markieren' : 'Gesehen'} title={x.gesehen ? 'Wieder als ungesehen markieren' : 'Gesehen – abhaken'} onClick={() => gesehen([x.id], !x.gesehen)}>{x.gesehen ? '✓' : '○'}</button>
      </div>}</For>
    </Show>
  </div>;
}
