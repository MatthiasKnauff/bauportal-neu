// Baustein „Baum“ (Platz links): Gliederung mit Anzahl je Knoten, auf- und zuklappbar, mit Tastatur. Aussehen wie im
// bisherigen Bauportal: Kästchen ⊞/⊟ zum Klappen, Ordner für Knoten mit Kindern. „Klappe“ und „Ordner“ nutzt auch die
// Gliederung im Balkenplan – überall dasselbe Bild.
import { For, Show, createMemo, createSignal } from 'solid-js';
import { Zeichen } from './zeichen';

/** Kästchen zum Auf- und Zuklappen einer Ebene. */
export function Klappe(p: { zu: boolean; onKlick: (e: MouseEvent) => void; titel?: string; fokus?: boolean; still?: boolean /* im Baum: der Knoten selbst sagt „aufgeklappt“ */ }) {
  return <button type="button" class="klappe" tabindex={p.fokus ? 0 : -1} aria-hidden={p.still ? 'true' : undefined} aria-label={p.still ? undefined : p.titel ?? (p.zu ? 'Aufklappen' : 'Zuklappen')} aria-expanded={p.still ? undefined : !p.zu}
    title={p.still ? undefined : 'Alt-Klick: mit allem darunter'} onClick={(e) => { e.stopPropagation(); p.onKlick(e); }} classList={{ zu: p.zu }} />;   // Zeichen ▸/▾ aus dem Stil (wie bisher: ein Zeichen für alle Bäume)
}
/** Klappbare Knoten eines Tabellenbaums: Kennung und Ebene (1 = oberste), in der Reihenfolge der Tabelle. */
export interface Klappknoten { id: string; ebene: number }
/** Ebenen wie in Excel (Entscheidung 01.12.2026, in jedem Tabellenbaum gleich, hinten im Kopf der Spalte): „1 2 3 … Alle“ – bis zu
 *  dieser Ebene aufgeklappt; Knoten dieser Ebene und tiefer sind zu, „Alle“ klappt alles auf. */
export function Ebenen(p: { knoten: Klappknoten[]; zu: Set<string>; onZu: (zu: Set<string>) => void; was?: string }) {
  const tiefe = () => Math.max(0, ...p.knoten.map((k) => k.ebene));
  const zuBis = (n: number) => new Set(p.knoten.filter((k) => k.ebene >= n).map((k) => k.id));
  const gleich = (a: Set<string>) => { const z = new Set(p.knoten.filter((k) => p.zu.has(k.id)).map((k) => k.id)); return a.size === z.size && [...a].every((x) => z.has(x)); };
  const knopf = (n: number | null) => {
    const ziel = () => (n === null ? new Set<string>() : zuBis(n)), t = n === null ? `Alle ${p.was ?? 'Ebenen'} aufklappen` : `Bis Ebene ${n} aufklappen`;
    return <button type="button" title={t} aria-label={t} aria-pressed={gleich(ziel())} classList={{ an: gleich(ziel()) }} onClick={(e) => { e.stopPropagation(); p.onZu(ziel()); }}>{n ?? 'Alle'}</button>;
  };
  return <Show when={tiefe()}><span class="ebenen" role="group" aria-label="Aufklappen bis Ebene" onPointerDown={(e) => e.stopPropagation()}>
    <For each={Array.from({ length: tiefe() }, (_, i) => i + 1)}>{(n) => knopf(n)}</For>{knopf(null)}</span></Show>;
}
/** Die Knoten unter einem Knoten (flache Liste in Tabellenreihenfolge: alles Folgende mit tieferer Ebene) – für Alt-Klick und „*“. */
export function darunter(knoten: { id: string; ebene: number }[], id: string): string[] {
  const i = knoten.findIndex((k) => k.id === id); if (i < 0) return [];
  const e = knoten[i]!.ebene, aus: string[] = [];
  for (let k = i + 1; k < knoten.length && knoten[k]!.ebene > e; k++) aus.push(knoten[k]!.id);
  return aus;
}
/** Einen Ast auf- oder zuklappen: mit Alt (wie im Explorer) der Knoten mit allem darunter, sonst nur der Knoten. */
export function astKlappen(zu: Set<string>, knoten: { id: string; ebene: number }[], id: string, ganz: boolean): Set<string> {
  const n = new Set(zu), auf = n.has(id), ids = ganz ? [id, ...darunter(knoten, id)] : [id];
  for (const x of ids) if (auf) n.delete(x); else n.add(x);
  return n;
}
/** Ordner-Symbol für eine Ebene mit Unterpunkten. */
export const Ordner = (p: { offen?: boolean }) => <span class="ordner" classList={{ offen: p.offen }}><Zeichen name="dateien" groesse={15} /></span>;

export interface Knoten { id: string; titel: string; anzahl?: number; kinder?: Knoten[]; hatKinder?: boolean /* Kinder werden erst beim Aufklappen geholt */ }

export function Baum(p: {
  titel: string; knoten: Knoten[]; gewaehlt: string; onWahl: (id: string) => void; symbol?: (k: Knoten) => string | undefined;
  onAuf?: (id: string) => void;         // beim Aufklappen – z. B. um die Kinder zu holen
  offen?: string[];                     // zu Beginn aufgeklappt (z. B. der Weg zu einem vorgeschlagenen Ordner)
}) {
  // Die oberste Ebene ist immer offen, alles darunter zunächst zu – Aufklappen öffnet so nur die nächste Stufe.
  // Gemerkt wird nur, was der Benutzer aufgeklappt hat.
  const [um, setUm] = createSignal<Set<string>>(new Set((p.offen ?? []).filter((id) => !p.knoten.some((k) => k.id === id))));
  const oben = () => new Set(p.knoten.map((k) => k.id));
  const zu = () => ({ has: (id: string) => (oben().has(id) ? um().has(id) : !um().has(id)) });
  const eltern = (k: Knoten) => !!k.kinder?.length || !!k.hatKinder;
  const sichtbar = createMemo(() => {
    const aus: { k: Knoten; tiefe: number }[] = [];
    const lauf = (liste: Knoten[], tiefe: number) => { for (const k of liste) { aus.push({ k, tiefe }); if (k.kinder?.length && !zu().has(k.id)) lauf(k.kinder, tiefe + 1); } };
    lauf(p.knoten, 0);
    return aus;
  });
  const klappe = (id: string, auf?: boolean) => {
    const istZu = zu().has(id);
    if (auf !== undefined && auf !== istZu) return;   // schon im gewünschten Zustand
    setUm((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
    if (istZu) p.onAuf?.(id);
  };
  const taste = (e: KeyboardEvent) => {
    const l = sichtbar(); const i = l.findIndex((x) => x.k.id === p.gewaehlt); const hier = l[i];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = l[Math.max(0, Math.min(l.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) p.onWahl(n.k.id); }
    else if (e.key === 'ArrowRight' && hier && eltern(hier.k)) { e.preventDefault(); klappe(hier.k.id, true); }
    else if (e.key === 'ArrowLeft' && hier) {
      e.preventDefault();
      if (eltern(hier.k) && !zu().has(hier.k.id)) klappe(hier.k.id, false);
      else { for (let k = i - 1; k >= 0; k--) if (l[k]!.tiefe < hier.tiefe) { p.onWahl(l[k]!.k.id); break; } }
    }
  };
  return (
    <div class="baum" role="tree" aria-label={p.titel} tabindex="0" onKeyDown={taste}>
      <For each={sichtbar()}>{(x) => (
        <div role="treeitem" aria-selected={p.gewaehlt === x.k.id} aria-expanded={eltern(x.k) ? !zu().has(x.k.id) : undefined}
          class="baum-zeile" classList={{ gewaehlt: p.gewaehlt === x.k.id }} style={{ 'padding-left': `calc(${6 + x.tiefe * 16} * var(--px))` }} onClick={() => p.onWahl(x.k.id)}>
          <Show when={eltern(x.k)} fallback={<i class="klappe-platz" />}>
            <Klappe still zu={zu().has(x.k.id)} onKlick={() => klappe(x.k.id)} />
          </Show>
          <Show when={p.symbol?.(x.k)} fallback={<Show when={eltern(x.k)}><Ordner offen={!zu().has(x.k.id)} /></Show>}>{(s) => <span class="baum-symbol" aria-hidden="true">{s()}</span>}</Show>
          <span class="baum-titel">{x.k.titel}</span>
          <Show when={x.k.anzahl !== undefined}><span class="baum-anzahl">{x.k.anzahl}</span></Show>
        </div>
      )}</For>
    </div>
  );
}
