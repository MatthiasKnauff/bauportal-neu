// Baustein Reihenliste: eine kurze Liste, deren Reihenfolge man per Drag & Drop ändert (⋮⋮ links, die ganze Zeile ist der Griff) –
// z. B. die Ebenen der Grundstückskarte oder die Stücke des Antragspakets. Gezogen wird mit dem Baustein „Zeilen ziehen“;
// Eingaben in der Zeile (Haken, Regler, Textfelder, Knöpfe) bleiben bedienbar. Was die Zeile zeigt, sagt die Ansicht.
import { For, Show, createSignal, type JSX } from 'solid-js';
import { zeilenZiehen } from './zeilenzug';

export function Reihenliste(p: {
  ids: string[];
  /** Beschriftung für Vorlesegeräte, z. B. „Ebenen (oben liegt oben)“ */
  label: string;
  zeile: (id: string) => JSX.Element;
  /** zusätzliche Klassen je Zeile (z. B. „an“ für eingeschaltete) */
  zeilenKlassen?: (id: string) => Record<string, boolean>;
  /** die neue Reihenfolge nach dem Loslassen */
  onReihe: (ids: string[]) => void;
  /** nicht ziehbar (z. B. eingereichter Antrag) */
  gesperrt?: boolean;
  klasse?: string;
  /** feste Zeilen (z. B. Zwischenüberschriften „Abzüge brutto“): nicht ziehbar, aber man kann davor und dahinter ablegen */
  fest?: (id: string) => boolean;
}): JSX.Element {
  let liste!: HTMLOListElement;
  const [linie, setLinie] = createSignal<number | null>(null);
  const ziel = (ev: PointerEvent) => { const L = [...liste.querySelectorAll<HTMLElement>(':scope > li:not(.linie-ende)')]; const i = L.findIndex((li) => { const r = li.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; }); return i < 0 ? L.length : i; };
  const greifen = (ev: PointerEvent, id: string) => {
    if (p.gesperrt || p.fest?.(id) || ev.button !== 0 || (ev.target as HTMLElement).closest('input, a, button, select, textarea')) return;
    ev.preventDefault();   // kein Markieren von Text beim Ziehen
    zeilenZiehen<number>({ start: ev, ids: () => [id], ziel, onZug: (z) => setLinie(z ? z.ziel : null),
      onAblegen: (z) => { setLinie(null); const alt = p.ids.indexOf(id), o = p.ids.filter((x) => x !== id); o.splice(z.ziel > alt ? z.ziel - 1 : z.ziel, 0, id); if (o.join('\n') !== p.ids.join('\n')) p.onReihe(o); } });
  };
  return (
    <ol class={`reihenliste ${p.klasse ?? ''}`} classList={{ gesperrt: !!p.gesperrt }} ref={liste} aria-label={p.label}>
      <For each={p.ids}>{(id, i) => (
        <li classList={{ ...(p.zeilenKlassen?.(id) ?? {}), linie: linie() === i(), fest: !!p.fest?.(id) }} onPointerDown={(ev) => greifen(ev, id)} title={p.gesperrt || p.fest?.(id) ? undefined : 'Zum Umstellen ziehen'}>
          <Show when={!p.gesperrt && !p.fest?.(id)}><span class="reihenliste-griff" aria-hidden="true">⋮⋮</span></Show>
          {p.zeile(id)}
        </li>)}</For>
      <Show when={linie() === p.ids.length}><li class="linie-ende" aria-hidden="true" /></Show>
    </ol>
  );
}
