// Baustein „Kopfleiste“: ganz oben, dunkel – „Bauportal“ (zur Startseite), das aktuelle Modul, Speicherstand, Benutzermenü.
// Rückgängig und Wiederholen stehen nicht hier (zu eng), sondern am Anfang der Menüleiste.
import { AppSymbol, Zeichen } from './zeichen';
import { For, Show, createSignal, type JSX } from 'solid-js';
import { zeigeMenueUnter, type Menuepunkt } from './kontextmenue';
import type { Rueckgaengig } from './menueleiste';
import { Dialog } from './dialog';

export function Kopfleiste(p: {
  marke: string;
  /** Stellschraube: das Logo des Büros vor dem Namen (ui/kopflogo.tsx) */
  logo?: JSX.Element;
  aktuell?: string;        // Name des Moduls, in dem man gerade ist – auf der Startseite leer
  aktuellId?: string; aktuellZeichen?: string;   // Kennung und Zeichen – am Handy steht statt des Namens das Zeichen der App (wie bisher)
  /** am Handy wie bisher: ↶ mit der Zahl der Schritte im Kopf, Tippen öffnet die Schritte als Blatt von unten (am Rechner steht es in der Menüleiste) */
  rueckgaengig?: Rueckgaengig;
  onStart: () => void;     // zurück zur Startseite mit den Kacheln
  status: { text: string; art: 'gut' | 'wartet' | 'getrennt' };
  benutzer: string; benutzerMenue: Menuepunkt[]; menueFuss?: string;
  /** Das gewählte Projekt (Name, darunter die Anschrift) – links nach dem Ort, Klick öffnet die Projektwahl. */
  projekt?: JSX.Element;
  onSuche?: () => void;                                   // Suche über alles (Strg+K)
  apps?: { id: string; titel: string; kurz?: string; zeichen?: string; ansicht?: string }[]; onApp?: (id: string, ansicht?: string) => void;   // App-Wechsler
  /** wie bisher: das Eck oben rechts an jeder App öffnet sie in einem neuen Tab – die Adresse dazu */
  appAdresse?: (id: string, ansicht?: string) => string;
  aktuellAnsicht?: string;
  projektName?: string;   // bleibt beim App-Wechsel gewählt
  hilfe?: () => Menuepunkt[];                             // „?“ wie bisher als Menü: Hilfe, Was ist neu, Frage stellen, Fehler melden …
  hilfeNeu?: number;                                      // so viele Neuigkeiten sind noch ungesehen – Punkt am „?“ (wie bisher „neu für dich“)
  onEinstellungen?: () => void;                           // ⚙ Einstellungen (wie bisher, neben dem Konto)
  /** Stellschraube KI-Modus (20.12.2026): Schalter ✨ – an/aus je Person; fehlt, wenn die Verwaltung keine KI eingeschaltet hat */
  ki?: { an: boolean; da: boolean; onWechsel: (an: boolean) => void; /** KI-Gespräch öffnen – der Knopf steht da, solange die KI an ist (29.12.2026) */ onGespraech?: () => void; /** false: der Schalter steht woanders (am Handy im Menü der Person – oben ist kein Platz für beide) */ schalter?: boolean };
}) {
  const [apps, setApps] = createSignal(false);
  const [menue, setMenue] = createSignal(false);
  const [schritte, setSchritte] = createSignal(false);
  const rg = () => p.rueckgaengig;
  const zahl = () => rg()?.zahl?.() ?? 0;
  return (
    <header class="kopf">
      <nav aria-label="Wo bin ich">
        <button class="marke" title="Zur Startseite" onClick={p.onStart}><Zeichen name="start" groesse={18} />{p.logo}<span class="marke-text">{p.marke}</span></button>
        <span class="trenner" aria-hidden="true">/</span><span class="modulname" aria-current="page">{p.aktuell ?? 'Startseite'}</span>
        <Show when={p.aktuellId}>{(id) => <span class="kopf-app" title={p.aktuell} aria-hidden="true"><AppSymbol id={id()} zeichen={p.aktuellZeichen} groesse={18} /></span>}</Show>
        {p.projekt}
      </nav>
      <Show when={p.onSuche}><button class="kopf-suche" onClick={p.onSuche} aria-label="Suchen" title="Suche über alles (Strg+K)">🔍 <span>Suchen …</span><kbd>Strg K</kbd></button></Show>
      <span class="status kopf-status" role="status" title={p.status.text} classList={{ getrennt: p.status.art === 'getrennt', wartet: p.status.art === 'wartet', gut: p.status.art === 'gut' }}><i /><span class="nur-vorlesen">{p.status.text}</span></span>
      <Show when={rg() && (rg()!.zurueck() || rg()!.vor())}>
        <button class="kopf-rund kopf-undo" aria-haspopup="dialog" aria-label={`Rückgängig – ${zahl()} ${zahl() === 1 ? 'Schritt' : 'Schritte'}`} title="Rückgängig" onClick={() => setSchritte(true)}>↶<Show when={zahl()}><i>{zahl()}</i></Show></button>
      </Show>
      <Show when={schritte() && rg()}>{(r) => (
        <Dialog titel="Rückgängig" breite={540} onAbbrechen={() => setSchritte(false)} knoepfe={<>
          {/* Dialoge schließen nur über Knöpfe – blieben Schritte übrig, gab es keinen Weg hinaus (15.12.2026) */}
          <button type="button" class="knopf" onClick={() => setSchritte(false)}>Schließen</button>
          <button type="button" class="knopf" disabled={!r().vor()} onClick={() => r().onVor()}>↷ Wiederholen</button>
          <button type="button" class="knopf haupt" disabled={!r().zurueck()} onClick={() => { r().onZurueck(); if (!r().zurueck()) setSchritte(false); }}>↶ Letzten Schritt zurück</button></>}>
          <div class="undo-blatt" role="list">
            <For each={r().letzte?.(20) ?? []} fallback={<p class="still-text">Nichts mehr rückgängig zu machen.</p>}>{(t, i) => (
              <button type="button" role="listitem" class="undo-schritt" onClick={() => { r().onBis?.(i() + 1); setSchritte(false); }}><span>{t}</span><Show when={i()}><small>und {i()} danach</small></Show></button>)}</For>
          </div>
          <p class="still-text klein-text">Tippen auf einen Schritt: bis dahin zurück</p>
          <Show when={r().aeltere}>{(a) => <button type="button" class="knopf klein still" onClick={() => { setSchritte(false); a()(); }}>🕘 Ältere Stände …</button>}</Show>
        </Dialog>)}</Show>
      <Show when={p.ki?.da && p.ki.an && p.ki.onGespraech}><button class="kopf-rund kopf-ohne-rand" aria-label="KI-Gespräch" title="Mit der KI sprechen oder schreiben: nachsehen, eintragen, im Internet suchen" onClick={() => p.ki!.onGespraech!()}><Zeichen name="satz" groesse={17} /></button></Show>
      <Show when={p.ki?.da && p.ki.schalter !== false}><button class="kopf-rund kopf-ki" classList={{ aus: !p.ki!.an }} role="switch" aria-checked={p.ki!.an} aria-label="KI-Modus" title={p.ki!.an ? 'KI-Modus an – Vorschläge der KI überall, wo ✨ steht. Klick schaltet aus.' : 'KI-Modus aus – Klick schaltet die Vorschläge der KI wieder ein.'} onClick={() => p.ki!.onWechsel(!p.ki!.an)}>✨</button></Show>
      <Show when={p.hilfe}><button class="kopf-rund kopf-hilfe" aria-label="Hilfe und Änderungen" aria-haspopup="menu" title={p.hilfeNeu ? `Hilfe und Änderungen – ${p.hilfeNeu} neu für dich` : 'Hilfe und Änderungen'} onClick={(e) => zeigeMenueUnter(e.currentTarget, p.hilfe!())}>?<Show when={p.hilfeNeu}><i class="kopf-neu" aria-label={`${p.hilfeNeu} neu`} /></Show></button></Show>
      <Show when={p.apps?.length}>
        <div class="menue">
          <button class="kopf-rund kopf-ohne-rand" aria-label="Apps" title="Zu einer anderen App" aria-haspopup="menu" aria-expanded={apps()} onClick={() => setApps(!apps())}><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><g fill="currentColor">{[4, 12, 20].flatMap((y) => [4, 12, 20].map((x) => <circle cx={x} cy={y} r="2.2" />))}</g></svg></button>
          <Show when={apps()}>
            <div class="menue-liste apps-liste" role="menu" onClick={() => setApps(false)}>
              <div class="apps-kopf">Apps<Show when={p.projektName}> · Projekt <b>{p.projektName}</b> bleibt gewählt</Show></div>
              <div class="apps-raster">
                <div class="apps-zelle"><button role="menuitem" class="apps-eintrag" classList={{ an: !p.aktuellId }} aria-current={!p.aktuellId ? 'page' : undefined} title="Startseite" onClick={() => p.onStart?.()}><AppSymbol id="start" zeichen="start" groesse={16} /><span>Start</span></button>
                  <Show when={p.appAdresse}><a class="apps-tab" href={p.appAdresse!('')} target="_blank" rel="noopener" title="In neuem Tab öffnen" aria-label="Startseite in neuem Tab öffnen" onClick={(e) => e.stopPropagation()} /></Show></div>
                <For each={p.apps}>{(a) => { const an = () => p.aktuellId === a.id && (!a.ansicht || p.aktuellAnsicht === a.ansicht) && !(!a.ansicht && p.apps!.some((x) => x.id === a.id && x.ansicht && x.ansicht === p.aktuellAnsicht));
                  return <div class="apps-zelle"><button role="menuitem" class="apps-eintrag" classList={{ an: an() }} aria-current={an() ? 'page' : undefined} title={a.titel} onClick={() => p.onApp?.(a.id, a.ansicht)}><AppSymbol id={a.id} zeichen={a.zeichen} groesse={16} /><span>{a.kurz ?? a.titel}</span></button>
                    <Show when={p.appAdresse}><a class="apps-tab" href={p.appAdresse!(a.id, a.ansicht)} target="_blank" rel="noopener" title="In neuem Tab öffnen" aria-label={`${a.titel} in neuem Tab öffnen`} onClick={(e) => e.stopPropagation()} /></Show></div>; }}</For>
              </div>
            </div>
          </Show>
        </div>
      </Show>
      <Show when={p.onEinstellungen}><button class="kopf-rund kopf-ohne-rand" aria-label="Einstellungen" title="Einstellungen" onClick={() => p.onEinstellungen!()}><Zeichen name="einstellungen" groesse={17} /></button></Show>
      <div class="menue">
        <button class="knopf still kopf-person" aria-label={p.benutzer} aria-haspopup="menu" aria-expanded={menue()} onClick={() => setMenue(!menue())}><span class="kopf-kreis" aria-hidden="true">{p.benutzer.slice(0, 1).toUpperCase()}</span><span class="kopf-name">{p.benutzer}</span></button>
        <Show when={menue()}>
          <div class="menue-liste" role="menu" onClick={() => setMenue(false)}>
            <For each={p.benutzerMenue}>{(m) => <button role="menuitem" onClick={m.tun}>{m.titel}</button>}</For>
            <Show when={p.menueFuss}><div class="menue-fuss">{p.menueFuss}</div></Show>
          </div>
        </Show>
      </div>
    </header>
  );
}
