// Baustein „Auswahlliste“: eigene Liste statt der Auswahl des Browsers – mit Suche und Tastatur.
// Die aufgeklappte Liste liegt über allem (am Seitenende eingehängt, fest positioniert): In einem Fenster oder einer Karte,
// die selbst rollt, würde sie sonst abgeschnitten. Reicht der Platz unter dem Knopf nicht, klappt sie nach oben auf.
import { tippen } from '../unterbau/geraet';
import { For, Show, createMemo, createSignal, onMount } from 'solid-js';
import { aufgeklappt } from './aufgeklappt';
import { Portal } from 'solid-js/web';
import { portalZiel } from '../unterbau/ausserhalb';

/** anzahl: rechts neben dem Titel (z. B. Treffer eines Filterwerts) · gruppe: Abschnitt – wechselt sie, steht eine Zwischenzeile (z. B. „Teams“, „Am Projekt beteiligt“) */
export interface Option { wert: string; titel: string; anzahl?: number; gruppe?: string }

/** Stellschraube „neu“: Steht das Gesuchte nicht in der Liste, bietet die Liste „＋ „…“ neu anlegen“ an (z. B. eine neue Firma) – mit dem getippten Text. */
/** Stellschraube „weitere“: oben nur die naheliegenden (z. B. die Beteiligten des Projekts), der Rest erst über die Suche unten in der Liste. */
/** Stellschraube „gewaehlt“: mehrere Werte sind gewählt (z. B. Filter) – sie sind in der Liste markiert, der Knopf zeigt den Platzhalter. */
export function Auswahlliste(p: { id?: string; optionen: Option[]; wert: string | null; onWert: (w: string) => void; gesperrt?: boolean; titel: string; platzhalter?: string; neu?: { titel: string; tun: (text: string) => void }; gewaehlt?: (w: string) => boolean;
  /** Aussehen des Knopfs: wie ein Feld (Vorgabe), als Überschrift (z. B. das LV oben im Kopf), als Kapsel mit Vorsatz (z. B. „Stand: Entwurf“) oder als Chip (Filter) */
  aussehen?: 'feld' | 'titel' | 'kapsel' | 'chip'; vorsatz?: string;
  blass?: boolean;   // Wert gilt nur geerbt (Feld mit „erbt“) – blass und kursiv
  /** als Chip: hervorgehoben, wenn schon etwas gewählt ist (z. B. ein Filter) */
  aktiv?: boolean;
  /** Zahl vorn im Knopf (z. B. wie viele Versionen es gibt) */
  zahl?: number;
  /** Befehle unter der Liste, abgesetzt (z. B. „＋ Neue Version …“, „Umbenennen …“) */
  aktionen?: { titel: string; tun: () => void; gesperrt?: boolean; gefahr?: boolean; hilfe?: string }[];
  /** Rechtsklick auf einen Eintrag (oder auf den Knopf: der gewählte) – z. B. ein Kontextmenü mit Befehlen zu diesem Eintrag */
  kontext?: (e: MouseEvent, wert: string) => void;
  weitere?: { titel: string; optionen: Option[] };
  /** Suchfeld immer (sonst erst ab 9 Einträgen) – z. B. die Projekte */
  suchen?: boolean;
  /** Stellschraube „haken“: vor jedem Eintrag ein Häkchen, das die Liste offen lässt (z. B. mehrere LVs zusammen verschicken) – ein Klick auf den Text wählt wie immer.
   *  bei: nur vor diesen Einträgen (die übrigen werden gewählt, z. B. „wie Position / alle / keine“ neben „mit Maßen“) */
  haken?: { an: (w: string) => boolean; onHaken: (w: string, an: boolean) => void; titel: string; bei?: (w: string) => boolean };
  /** Stellschraube „offenLassen“: ein Klick wählt, die Liste bleibt offen (mehrere Einstellungen in einer Liste, z. B. Ansichten & Fotos im Druck) */
  offenLassen?: boolean;
  /** Stellschrauben der Breite (statt sie von außen per CSS zu überschreiben, 10.12.2026): voll – die ganze Breite des Platzes (z. B. in einer
   *  Tabellenzelle) · wachsen – nimmt in einer Zeile den Rest · breite – fest in px · mindestens – Mindestbreite in px */
  voll?: boolean; wachsen?: boolean; breite?: number; mindestens?: number;
  /** Stellschraube „entfernen“: ✕ an den Einträgen, die es erlauben (z. B. eine gelesene ORCA-Datei wieder aus den Quellen nehmen, 09.12.2026) */
  entfernen?: { titel: string; bei: (w: string) => boolean; tun: (w: string) => void };
  /** Stellschraube „gleichAuf“ (17.12.2026, Tätigkeit beim Hineinziehen in den Zeitstrahl): die Liste ist beim Erscheinen schon offen; onZu: sie ging zu */
  gleichAuf?: boolean; onZu?: () => void;
  /** Stellschraube „neuGriff“: bekommt den Griff „hierher“ (der Knopf der Liste), wenn ihn auch ein Knopf außerhalb auslöst */
  neuGriff?: (hierher: () => void) => void }) {
  const [offen, setOffen] = createSignal(false);
  const [suche, setSuche] = createSignal('');
  const [zeiger, setZeiger] = createSignal(0);
  let wurzel!: HTMLDivElement;
  let fenster: HTMLDivElement | undefined;
  const [lage, setLage] = createSignal<{ links: number; breite: number; oben?: number; unten?: number; hoehe: number }>({ links: 0, breite: 0, hoehe: 300 });
  const messen = () => {
    const w = wurzel.ownerDocument.defaultView ?? window, r = wurzel.getBoundingClientRect(), hoch = w.innerHeight, unten = hoch - r.bottom - 8, oben = r.top - 8;
    const nachOben = unten < 220 && oben > unten, breite = Math.max(r.width, 220);
    // am rechten Rand nicht über den Bildschirm hinaus (19.12.2026: schmale Felder ganz rechts, z. B. Baustoff in der Karte) – dann bündig nach links
    setLage({ links: Math.max(4, Math.min(r.left, w.innerWidth - breite - 8)), breite, hoehe: Math.min(360, nachOben ? oben : unten), ...(nachOben ? { unten: hoch - r.top + 4 } : { oben: r.bottom + 4 }) });
  };
  const passt = (o: Option) => o.titel.toLowerCase().includes(suche().toLowerCase());
  const nahe = createMemo(() => (suche() ? p.optionen.filter(passt) : p.optionen));
  const weiter = createMemo(() => (suche() && p.weitere ? p.weitere.optionen.filter(passt) : []));
  const treffer = createMemo(() => [...nahe(), ...weiter()]);
  const alle = () => [...p.optionen, ...(p.weitere?.optionen ?? [])];
  const neuText = () => { const t = suche().trim(); return p.neu && t && !alle().some((o) => o.titel.toLowerCase() === t.toLowerCase()) ? t : ''; };
  const aktuell = () => alle().find((o) => o.wert === p.wert)?.titel ?? '';
  const mitSuche = () => !!p.suchen || p.optionen.length > 8 || !!p.neu || !!p.weitere;
  // am Handy (16.12.2026, Video: „immer noch hakelig“): ein Blatt über dem sichtbaren Bereich, Suchfeld oben – die Tastatur verkleinert das Blatt,
  // statt die Seite zu schieben (vorher klappte die Liste unter dem Feld auf, das Suchfeld unten, und mit der Tastatur verrutschte alles)
  // „Finger als Hauptzeigegerät“ (pointer: coarse): Handy und iPad – ein Laptop mit Touchscreen hat Maus/Touchpad als Hauptzeigegerät und
  // bekommt die Liste (geprüft 17.12.2026, so gewollt)
  const blatt = tippen();
  const [sicht, setSicht] = createSignal({ oben: 0, hoehe: 600 });
  const sichtMessen = () => { const v = window.visualViewport; setSicht({ oben: v ? v.offsetTop : 0, hoehe: v ? v.height : window.innerHeight }); };
  const zu = () => { setOffen(false); ak.weg(); p.onZu?.(); if (blatt) { window.visualViewport?.removeEventListener('resize', sichtMessen); window.visualViewport?.removeEventListener('scroll', sichtMessen); } };
  const ak = aufgeklappt({ knopf: () => wurzel, feld: () => fenster, messen, zu });
  const auf = () => {
    if (p.gesperrt) return;
    setSuche(''); setZeiger(Math.max(0, p.optionen.findIndex((o) => o.wert === p.wert))); messen(); setOffen(true);
    if (blatt) { sichtMessen(); window.visualViewport?.addEventListener('resize', sichtMessen); window.visualViewport?.addEventListener('scroll', sichtMessen); }
    ak.an();
    // am Handy nicht ins Suchfeld: sonst kommt sofort die Tastatur und schiebt die Seite (die Liste klappte zu) – suchen erst nach Antippen
    queueMicrotask(() => { ((tippen() ? null : fenster?.querySelector('input')) ?? fenster?.querySelector<HTMLElement>('[role=listbox]'))?.focus(); fenster?.querySelector('.gewaehlt')?.scrollIntoView({ block: 'nearest' }); });
  };
  const knopfFokus = () => wurzel.querySelector<HTMLElement>('.auswahlliste-knopf')?.focus();
  p.neuGriff?.(knopfFokus);
  if (p.gleichAuf) onMount(() => queueMicrotask(auf));
  const nimm = (o: Option | undefined) => { if (!o) return; if (p.offenLassen) { p.onWert(o.wert); return; } zu(); if (o.wert !== p.wert) p.onWert(o.wert); knopfFokus(); };
  const neuNehmen = () => { const t = neuText(); zu(); p.neu!.tun(t); };
  const suchfeld = (platzhalter = 'Suchen') => <input type="search" placeholder={platzhalter} aria-label={`${p.titel} suchen`} value={suche()} onInput={(e) => { setSuche(e.currentTarget.value); setZeiger(0); }} />;
  const taste = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setZeiger((z) => Math.min(treffer().length - 1, z + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setZeiger((z) => Math.max(0, z - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (treffer().length) nimm(treffer()[zeiger()]); else if (neuText()) neuNehmen(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zu(); }
    else return;
    fenster?.querySelector('.zeiger')?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <div class={`auswahlliste ${p.aussehen && p.aussehen !== 'feld' ? `als-${p.aussehen}` : ''}`} classList={{ aktiv: !!p.aktiv, blass: !!p.blass, voll: !!p.voll, wachsen: !!p.wachsen }} ref={wurzel}
      style={{ ...(p.breite ? { width: `calc(${p.breite} * var(--px))` } : {}), ...(p.mindestens ? { 'min-width': `calc(${p.mindestens} * var(--px))` } : {}) }}>
      <button type="button" id={p.id} class="auswahlliste-knopf" aria-label={p.id ? undefined : `${p.titel}: ${aktuell() || 'keine Auswahl'}`} aria-haspopup="listbox" aria-expanded={offen()} disabled={p.gesperrt}
        onClick={() => (offen() ? zu() : auf())} onKeyDown={(e) => { if (e.key === 'ArrowDown' && !offen()) { e.preventDefault(); auf(); } }}
        onContextMenu={(e) => { if (p.kontext && p.wert) { e.preventDefault(); p.kontext(e, p.wert); } }}>
        <Show when={p.zahl !== undefined}><span class="auswahlliste-zahl">{p.zahl}</span></Show><Show when={p.vorsatz}><small class="auswahlliste-vorsatz">{p.vorsatz}</small></Show><span classList={{ platzhalter: !aktuell() }}>{aktuell() || p.platzhalter || ''}</span><i>▾</i>
      </button>
      <Show when={offen()}>
        <Portal mount={portalZiel(wurzel)}>
        <div class="auswahlliste-fenster schwebt" classList={{ blatt }} ref={fenster} onKeyDown={taste}
          style={blatt ? { top: `${sicht().oben + 8}px`, height: `${Math.max(200, sicht().hoehe - 16)}px` }
            : { left: `${lage().links}px`, width: `${lage().breite}px`, ...(lage().oben !== undefined ? { top: `${lage().oben}px` } : { bottom: `${lage().unten}px` }), '--liste-hoehe': `${lage().hoehe - (mitSuche() ? 52 : 12)}px` }}>
          <Show when={blatt}><div class="auswahlliste-blattkopf"><b>{p.titel}</b><button type="button" class="knopf klein" onClick={zu}>Fertig</button></div></Show>
          <Show when={mitSuche() && (!p.weitere || blatt)}>{suchfeld(blatt && p.weitere ? `${p.weitere.titel} suchen …` : 'Suchen')}</Show>
          <div role="listbox" tabindex="-1" aria-label={p.titel}>
            <For each={treffer()}>{(o, i) => (<>
              <Show when={i() === nahe().length && p.weitere}><div class="auswahlliste-trenner" role="presentation">{p.weitere!.titel}</div></Show>
              <Show when={o.gruppe && o.gruppe !== treffer()[i() - 1]?.gruppe}><div class="auswahlliste-trenner" role="presentation">{o.gruppe}</div></Show>
              <div role="option" aria-selected={o.wert === p.wert || !!p.gewaehlt?.(o.wert)} classList={{ zeiger: zeiger() === i(), gewaehlt: o.wert === p.wert || !!p.gewaehlt?.(o.wert) }}
                onMouseEnter={() => setZeiger(i())} onClick={() => nimm(o)} onContextMenu={(e) => { if (p.kontext) { e.preventDefault(); zu(); p.kontext(e, o.wert); } }}><Show when={p.haken && (p.haken.bei?.(o.wert) ?? true)}><input type="checkbox" class="auswahl-haken auswahlliste-haken" checked={p.haken!.an(o.wert)} aria-label={`${o.titel}: ${p.haken!.titel}`} title={p.haken!.titel} onClick={(e) => e.stopPropagation()} onChange={(e) => p.haken!.onHaken(o.wert, e.currentTarget.checked)} /></Show>{o.titel}<Show when={o.anzahl !== undefined}><span class="auswahlliste-anzahl">{o.anzahl}</span></Show><Show when={p.entfernen?.bei(o.wert)}><button type="button" class="auswahlliste-weg" title={p.entfernen!.titel} aria-label={`${o.titel}: ${p.entfernen!.titel}`} onClick={(e) => { e.stopPropagation(); p.entfernen!.tun(o.wert); }}>✕</button></Show></div>
            </>)}</For>
            <Show when={neuText()}><div role="option" aria-selected="false" class="auswahlliste-neu" onClick={neuNehmen}>＋ „{neuText()}“ {p.neu!.titel}</div></Show>
            <Show when={!treffer().length && !neuText()}><div class="auswahlliste-leer">{p.weitere && !suche() ? `Noch keine – unten suchen` : 'Kein Treffer'}</div></Show>
          </div>
          <Show when={p.weitere && !blatt}>{suchfeld(`${p.weitere!.titel} suchen …`)}</Show>
          <Show when={p.aktionen?.length}>
            <div class="auswahlliste-aktionen" role="group" aria-label="Befehle">
              <For each={p.aktionen}>{(a) => <button type="button" classList={{ 'gefahr-text': !!a.gefahr }} disabled={a.gesperrt} title={a.hilfe} onClick={() => { zu(); a.tun(); }}>{a.titel}</button>}</For>
            </div>
          </Show>
        </div>
        </Portal>
      </Show>
    </div>
  );
}
