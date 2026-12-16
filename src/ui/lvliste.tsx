// Baustein „LV-Liste“ (wie im bisherigen Bauportal neben Versand, Besprechung …): das Projekt mit der Summe aller LVs, darunter die
// LVs mit Zahl der Positionen und Summe; Klick wählt das LV für die ganze AVA. Daneben der Inhalt der Ansicht.
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { summeGeschaetzt } from '../module/ava/rechnung';
import { lvFolge, lvVon, lvWaehlen } from './avakopf';
import type { Mitte } from './baukasten/anpassung';
import { Klappe, Ordner } from './baukasten/baum';
import { projektId } from './projekt';
import { ausfuehren, lebende, sicht } from './unterbau/abgleich';
import { darf } from './unterbau/api';
import { istText } from '../kern/lvarten';
import { nummerUndName, geld, projektTitel } from '../kern/werttext';
import { positionenVon } from './lvquelle';
import { lvsLoeschen } from './lvloeschen';

// Mehrere LVs markieren (Wunsch 15.12.2026) – ein Baustein für die LV-Liste und den LV-Baum unter „Bearbeiten“: Strg-Klick nimmt eines
// dazu oder heraus, Umschalt-Klick alle bis dorthin – dann Entf oder „Löschen …“; ein einfacher Klick wählt wieder nur eines
const [markiert, setMarkiert] = createSignal<string[]>([]);
export const lvMarkierung = {
  /** die markierten LVs aus dieser Liste – erst ab zwei gilt es als Markierung */
  mehrere: (ids: string[]) => { const m = markiert().filter((id) => ids.includes(id)); return m.length > 1 ? m : []; },
  /** Klick auf ein LV: true, wenn er markiert hat (dann nicht wählen) */
  klick: (e: MouseEvent, id: string, ids: string[], jetzt: string | undefined): boolean => {
    const basis = markiert().length ? markiert() : jetzt ? [jetzt] : [];
    if (e.ctrlKey || e.metaKey) { setMarkiert(basis.includes(id) ? basis.filter((x) => x !== id) : [...basis, id]); return true; }
    if (e.shiftKey && basis.length) { const a = ids.indexOf(basis[basis.length - 1]!), b = ids.indexOf(id); setMarkiert([...new Set([...basis, ...ids.slice(Math.min(a, b), Math.max(a, b) + 1)])]); return true; }
    setMarkiert([]); return false;
  },
  /** Entf löscht die markierten, Esc hebt auf – true, wenn die Taste dafür war */
  taste: (e: KeyboardEvent, ids: string[]): boolean => { const m = lvMarkierung.mehrere(ids); if (!m.length) return false;
    if (e.key === 'Delete' && darf('lv', 'loeschen')) { e.preventDefault(); lvsLoeschen(m); setMarkiert([]); return true; }
    if (e.key === 'Escape') { e.preventDefault(); setMarkiert([]); return true; }
    return false; },
  aufheben: () => setMarkiert([]),
};
/** unter der Liste: „n LVs markiert · Löschen … · Aufheben“ */
export function LvMarkiertLeiste(p: { ids: string[] }): JSX.Element {
  return <Show when={lvMarkierung.mehrere(p.ids).length}><div class="lv-markiert" role="status"><span>{lvMarkierung.mehrere(p.ids).length} LVs markiert</span>
    <Show when={darf('lv', 'loeschen')}><button type="button" class="knopf klein gefahr-text" onClick={() => { lvsLoeschen(lvMarkierung.mehrere(p.ids)); setMarkiert([]); }}>Löschen …</button></Show>
    <button type="button" class="knopf klein" onClick={() => setMarkiert([])}>Aufheben</button></div></Show>;
}


/** Eine Zeile unter einem LV (Stellschraube „unter“, z. B. die Rechnungen des Auftrags wie bisher unter „Rechnungen“). */
export interface LvUnterzeile { id: string; titel: string; marke?: string; klein?: string; wert?: number | null; an?: boolean; onWahl: () => void;
  /** Doppelklick (z. B. die Rechnung im großen Fenster öffnen, wie bisher) */
  onDoppelklick?: () => void;
  /** in einer Gruppe: das LV, zu dem die Zeile gehört (es wird beim Klick gewählt) */
  lv?: string; tief?: boolean }
/** Stellschrauben: zusatz – Text unter dem LV-Namen; wert – Betrag rechts statt der geschätzten Summe (mit wertTitel als Spaltenkopf);
 *  unter – Zeilen unter dem LV (aufklappbar, das gewählte LV ist offen); ohne children steht die Liste allein in der Mitte (breit). */
export function LvListe(p: { m: Mitte; zusatz?: (lv: Zeile) => string; wert?: (lv: Zeile) => number | null; wertTitel?: string; unter?: (lv: Zeile) => LvUnterzeile[]; children?: JSX.Element;
  /** Stellschraube: eine Gruppe über den LVs (z. B. „Rechnungen ohne Auftrag“, 15.12.2026) – ihre LVs stehen nicht noch einmal in der Liste, nur ihre Zeilen */
  gruppe?: { titel: string; gehoert: (lv: Zeile) => boolean; zeilen: () => LvUnterzeile[] };
  /** Stellschraube (16.12.2026): was ohne ein LV und ohne Zeilen der Gruppe steht – sonst stünde der Projektordner allein da */
  leer?: JSX.Element }): JSX.Element {
  const lvs = () => p.m.alle().filter((l) => l.werte.projekt === projektId() && !l.werte.archiviert && !p.gruppe?.gehoert(l)).sort(lvFolge);   // die LVs dieser Ansicht (Stellschraube „nur“)
  const projekt = () => sicht.projekt?.[projektId() ?? '']?.werte;
  const summe = (l: Zeile) => (p.wert ? p.wert(l) ?? 0 : summeGeschaetzt(positionenVon(l.id)));
  const [zu, setZu] = createSignal(false);   // Baum wie bisher: das Projekt klappt seine LVs auf und zu
  // LVs mit Unterzeilen: das gewählte ist offen; was der Benutzer auf- oder zuklappt, gilt in dieser Sitzung
  const [um, setUm] = createSignal<Set<string>>(new Set());
  const offen = (l: Zeile) => (lvVon(p.m)?.id === l.id) !== um().has(l.id);
  const ids = () => lvs().map((x) => x.id), mehrere = () => lvMarkierung.mehrere(ids());
  const klick = (e: MouseEvent, l: Zeile) => { if (!lvMarkierung.klick(e, l.id, ids(), lvVon(p.m)?.id)) lvWaehlen(p.m, l.id); };
  const taste = (e: KeyboardEvent) => void lvMarkierung.taste(e, ids());
  const klappen = (l: Zeile) => { const n = new Set(um()); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); setUm(n); };
  const liste = (
    <nav class="lv-liste" classList={{ breit: !p.children }} aria-label="Leistungsverzeichnisse" onKeyDown={taste}>
      <Show when={p.wertTitel}><div class="lv-liste-kopf"><span>Bezeichnung</span><span>{p.wertTitel}</span></div></Show>
      <Show when={p.gruppe && p.gruppe.zeilen().length}><div class="lv-liste-gruppe"><div class="lv-liste-gruppe-kopf">{p.gruppe!.titel}</div>
        <For each={p.gruppe!.zeilen()}>{(u) => (
          <button type="button" class="lv-liste-unter" classList={{ an: !!u.an, tief: !!u.tief }} aria-current={u.an ? 'true' : undefined} onClick={() => { if (u.lv) lvWaehlen(p.m, u.lv); u.onWahl(); }} onDblClick={() => u.onDoppelklick?.()}>
            <span class="lv-liste-text"><b>{u.titel}{u.marke ? <span class="lv-liste-marke"> {u.marke}</span> : ''}</b><Show when={u.klein}><small>{u.klein}</small></Show></span>
            <span class="lv-liste-summe">{u.wert == null ? '' : geld(u.wert)}</span>
          </button>)}</For></div></Show>
      <div class="lv-liste-projekt"><Klappe zu={zu()} titel={zu() ? 'LVs zeigen' : 'LVs zuklappen'} onKlick={() => setZu(!zu())} /><Ordner offen={!zu()} /><b>{projektTitel(projekt())}</b><span>{geld(lvs().reduce((s, l) => s + summe(l), 0) || null)}</span></div>
      <Show when={!zu()}><For each={lvs()}>{(l) => {
        const unter = () => p.unter?.(l) ?? [];
        return (
          <div class="lv-liste-reihe">
            <button type="button" class="lv-liste-lv" classList={{ an: lvVon(p.m)?.id === l.id && !unter().some((u) => u.an), markiert: mehrere().includes(l.id) }} aria-current={lvVon(p.m)?.id === l.id ? 'true' : undefined}
              aria-pressed={mehrere().length ? mehrere().includes(l.id) : undefined} onClick={(e) => klick(e, l)}>
              <Show when={unter().length} fallback={<i class="klappe-platz" />}><Klappe zu={!offen(l)} onKlick={() => klappen(l)} /></Show><Ordner offen={unter().length > 0 && offen(l)} /><span class="lv-liste-text"><b>{nummerUndName(l.werte)}</b>
                <small>{[p.wert ? '' : `${positionenVon(l.id).filter((q) => !istText(q.werte.art)).length} Pos.`, p.zusatz?.(l) ?? ''].filter(Boolean).join(' · ')}</small></span>
              <span class="lv-liste-summe">{geld(summe(l) || null)}</span>
            </button>
            <Show when={unter().length && offen(l)}><For each={unter()}>{(u) => (
              <button type="button" class="lv-liste-unter" classList={{ an: !!u.an }} aria-current={u.an ? 'true' : undefined} onClick={() => { lvWaehlen(p.m, l.id); u.onWahl(); }} onDblClick={() => u.onDoppelklick?.()}>
                <span class="lv-liste-text"><b>{u.titel}{u.marke ? <span class="lv-liste-marke"> {u.marke}</span> : ''}</b><Show when={u.klein}><small>{u.klein}</small></Show></span>
                <span class="lv-liste-summe">{u.wert == null ? '' : geld(u.wert)}</span>
              </button>)}</For></Show>
          </div>);
      }}</For></Show>
      <LvMarkiertLeiste ids={ids()} />
      <LvArchiv m={p.m} />
    </nav>);
  const leer = () => !!p.leer && !lvs().length && !p.gruppe?.zeilen().length && !lebende('lv').some((l) => l.werte.projekt === projektId() && l.werte.archiviert);
  return <Show when={!leer()} fallback={p.leer}><Show when={p.children} fallback={<div class="lv-geteilt nur-liste">{liste}</div>}><div class="lv-geteilt">{liste}<div class="lv-geteilt-inhalt">{p.children}</div></div></Show></Show>;
}

/** Baustein „Archiv“ unter den LVs (wie bisher in jedem Baum der AVA): zugeklappt „Archiv n“, offen je archiviertem LV
 *  der Name (Klick öffnet es) und „Zurückholen“. ausser: das gerade offene LV (steht schon im Baum). */
export function LvArchiv(p: { m: Mitte; ausser?: string }): JSX.Element {
  const liste = () => lebende('lv').filter((l) => l.werte.projekt === projektId() && l.werte.archiviert && l.id !== p.ausser).sort(lvFolge);
  const [auf, setAuf] = createSignal(false);
  const zurueck = (l: Zeile) => ausfuehren({ objekt: 'lv', art: 'aendern', objektId: l.id, werte: { archiviert: false } }, `LV „${String(l.werte.name ?? '')}“ zurückholen`);
  return (
    <Show when={liste().length}>
      <div class="lv-archiv">
        <div class="lv-archiv-kopf" title="Archivierte LVs – alles bleibt erhalten" onClick={() => setAuf(!auf())}>
          <Klappe zu={!auf()} fokus titel={auf() ? 'Archiv zuklappen' : 'Archiv zeigen'} onKlick={() => setAuf(!auf())} /><Ordner offen={auf()} /><b>Archiv</b><small>{liste().length}</small></div>
        <Show when={auf()}><For each={liste()}>{(l) => (
          <div class="lv-archiv-lv"><button type="button" class="lv-archiv-name" onClick={() => lvWaehlen(p.m, l.id)}>{nummerUndName(l.werte)}</button>
            <Show when={darf('lv', 'schreiben')}><button type="button" class="knopf klein" title="Wieder in die Listen holen" onClick={() => zurueck(l)}>Zurückholen</button></Show></div>)}</For></Show>
      </div>
    </Show>
  );
}
