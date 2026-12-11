// Baustein Meldesymbol (Wunsch 09.12.2026): Meldungen zu einer Tabelle oder Karte stehen nicht mehr als Zeilen darüber, sondern als
// kleines Warnsymbol mit Anzahl – erst beim Darüberfahren (oder mit dem Fokus, am Handy: Antippen) klappt der Text über dem Inhalt aus.
// So springt nichts, und der Platz gehört dem Inhalt. Ohne Meldungen steht nichts da.
import { For, Show, createSignal, type JSX } from 'solid-js';
import { Zeichen } from './zeichen';

export interface Meldung { titel: string; text: string | string[]; /** Handgriff zur Meldung, z. B. „Abgleichen“ */ knopf?: { titel: string; tun: () => void } }

export function Meldesymbol(p: { meldungen: Meldung[]; name?: string }): JSX.Element {
  const zeilen = (t: string | string[]) => (Array.isArray(t) ? t : [t]);
  // Der Text hängt am Fenster, an der Stelle des Symbols: sitzt das Symbol in einer Zelle, die ihren Inhalt abschneidet (Tabellenkopf),
  // war sonst nichts zu sehen (Fehler 11.12.2026)
  const [ort, setOrt] = createSignal<{ left: string; top: string }>();
  const messen = (e: Event) => { const k = (e.currentTarget as HTMLElement).getBoundingClientRect(); setOrt({ left: `${Math.max(4, Math.min(k.left, innerWidth - 540))}px`, top: `${k.bottom}px` }); };
  return (
    <Show when={p.meldungen.length}>
      <span class="meldesymbol" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()} onPointerEnter={messen} onFocusIn={messen}>
        <button type="button" class="meldesymbol-knopf" aria-label={`${p.name ?? 'Meldungen'}: ${p.meldungen.length} ${p.meldungen.length === 1 ? 'Hinweis' : 'Hinweise'}`}><Zeichen name="mangel" groesse={13} />{p.meldungen.length}</button>
        <span class="meldesymbol-text" role="note" style={ort()}>
          <For each={p.meldungen}>{(m) => <span class="meldesymbol-eintrag"><b>{m.titel}</b><For each={zeilen(m.text)}>{(t) => <span>{t}</span>}</For>
            <Show when={m.knopf}>{(k) => <button type="button" class="knopf klein" onClick={() => k().tun()}>{k().titel}</button>}</Show></span>}</For>
        </span>
      </span>
    </Show>
  );
}
