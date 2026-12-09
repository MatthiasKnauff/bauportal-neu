// Fundstellen (Wunsch 09.12.2026): alle Stellen eines Suchtexts im Inhalt hervorheben, mit ▲▼ von Fundstelle zu Fundstelle springen.
// Markiert wird über die Hervorhebungen des Browsers (CSS Custom Highlight API) – der Inhalt selbst bleibt unverändert, nichts springt.
// Der Baustein beobachtet den Inhalt und zählt neu, wenn sich dort etwas ändert (z. B. der LV-Baum blendet aus oder klappt auf).
import { Show, createEffect, createSignal, onCleanup } from 'solid-js';

type Hl = { new (...r: Range[]): unknown };
const hl = (): { set(n: string, h: unknown): void; delete(n: string): void } | null => (globalThis.CSS as unknown as { highlights?: never })?.highlights ?? null;
const Highlight = (globalThis as unknown as { Highlight?: Hl }).Highlight;

/** Die Fundstellen der Wörter im Bereich, in Lesereihenfolge (Wörter in beliebiger Groß-/Kleinschreibung). */
export function fundstellenIn(bereich: Element, worte: string[]): Range[] {
  const w = worte.map((x) => x.toLowerCase()).filter(Boolean);
  if (!w.length) return [];
  const raus: Range[] = [];
  const gang = document.createTreeWalker(bereich, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('script, style, .fundstellen-aus') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  for (let n = gang.nextNode(); n; n = gang.nextNode()) {
    const t = (n.nodeValue ?? '').toLowerCase();
    const hier: [number, number][] = [];
    for (const x of w) for (let i = t.indexOf(x); i >= 0; i = t.indexOf(x, i + x.length)) hier.push([i, i + x.length]);
    hier.sort((a, b) => a[0] - b[0]);
    let bis = -1;
    for (const [a, b] of hier) { if (a < bis) continue; const r = document.createRange(); r.setStart(n, a); r.setEnd(n, b); raus.push(r); bis = b; }
  }
  return raus;
}

/** Zähler „n / m“ mit ▲▼ neben einem Suchfeld. `springen` meldet sich mit der Funktion zum Weiterspringen (z. B. für Enter im Suchfeld). */
export function Fundstellen(p: { worte: () => string[]; bereich?: string; springen?: (weiter: (richtung: 1 | -1) => void) => void }) {
  const [stellen, setStellen] = createSignal<Range[]>([]);
  const [nr, setNr] = createSignal(0);
  const ziel = () => document.querySelector(p.bereich ?? '.platz-mitte');
  const zeichnen = () => {
    const h = hl(); if (!h || !Highlight) return;
    const s = stellen(), i = nr();
    h.set('fundstelle', new Highlight(...s));
    if (s[i]) h.set('fundstelle-aktiv', new Highlight(s[i])); else h.delete('fundstelle-aktiv');
  };
  let warten = 0;
  const zaehlen = () => { cancelAnimationFrame(warten); warten = requestAnimationFrame(() => { const b = ziel(); const s = b ? fundstellenIn(b, p.worte()) : []; setStellen(s); if (nr() >= s.length) setNr(0); zeichnen(); }); };
  createEffect(() => { p.worte(); setNr(0); zaehlen(); });
  const beobachter = new MutationObserver(zaehlen);
  createEffect(() => { beobachter.disconnect(); const b = ziel(); if (b && p.worte().length) beobachter.observe(b, { subtree: true, childList: true, characterData: true }); });
  const zeigen = (i: number) => { const s = stellen(); if (!s.length) return; const j = (i + s.length) % s.length; setNr(j); zeichnen();
    s[j]?.startContainer.parentElement?.scrollIntoView({ block: 'center', inline: 'nearest' }); };
  const weiter = (r: 1 | -1) => zeigen(nr() + r);
  p.springen?.(weiter);
  onCleanup(() => { beobachter.disconnect(); cancelAnimationFrame(warten); const h = hl(); h?.delete('fundstelle'); h?.delete('fundstelle-aktiv'); });
  return (
    <Show when={p.worte().length}>
      <span class="fundstellen" aria-live="polite">
        <span class="fundstellen-zahl">{stellen().length ? `${nr() + 1} / ${stellen().length}` : '0 / 0'}</span>
        <button type="button" class="knopf klein still" title="Vorige Fundstelle (Umschalt+Enter)" aria-label="Vorige Fundstelle" disabled={!stellen().length} onClick={() => weiter(-1)}>▲</button>
        <button type="button" class="knopf klein still" title="Nächste Fundstelle (Enter)" aria-label="Nächste Fundstelle" disabled={!stellen().length} onClick={() => weiter(1)}>▼</button>
      </span>
    </Show>
  );
}
