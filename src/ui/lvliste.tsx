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


/** Eine Zeile unter einem LV (Stellschraube „unter“, z. B. die Rechnungen des Auftrags wie bisher unter „Rechnungen“). */
export interface LvUnterzeile { id: string; titel: string; marke?: string; klein?: string; wert?: number | null; an?: boolean; onWahl: () => void }
/** Stellschrauben: zusatz – Text unter dem LV-Namen; wert – Betrag rechts statt der geschätzten Summe (mit wertTitel als Spaltenkopf);
 *  unter – Zeilen unter dem LV (aufklappbar, das gewählte LV ist offen); ohne children steht die Liste allein in der Mitte (breit). */
export function LvListe(p: { m: Mitte; zusatz?: (lv: Zeile) => string; wert?: (lv: Zeile) => number | null; wertTitel?: string; unter?: (lv: Zeile) => LvUnterzeile[]; children?: JSX.Element }): JSX.Element {
  const lvs = () => lebende('lv').filter((l) => l.werte.projekt === projektId() && !l.werte.archiviert).sort(lvFolge);
  const projekt = () => sicht.projekt?.[projektId() ?? '']?.werte;
  const summe = (l: Zeile) => (p.wert ? p.wert(l) ?? 0 : summeGeschaetzt(positionenVon(l.id)));
  const [zu, setZu] = createSignal(false);   // Baum wie bisher: das Projekt klappt seine LVs auf und zu
  // LVs mit Unterzeilen: das gewählte ist offen; was der Benutzer auf- oder zuklappt, gilt in dieser Sitzung
  const [um, setUm] = createSignal<Set<string>>(new Set());
  const offen = (l: Zeile) => (lvVon(p.m)?.id === l.id) !== um().has(l.id);
  const klappen = (l: Zeile) => { const n = new Set(um()); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); setUm(n); };
  const liste = (
    <nav class="lv-liste" classList={{ breit: !p.children }} aria-label="Leistungsverzeichnisse">
      <Show when={p.wertTitel}><div class="lv-liste-kopf"><span>Bezeichnung</span><span>{p.wertTitel}</span></div></Show>
      <div class="lv-liste-projekt"><Klappe zu={zu()} titel={zu() ? 'LVs zeigen' : 'LVs zuklappen'} onKlick={() => setZu(!zu())} /><Ordner offen={!zu()} /><b>{projektTitel(projekt())}</b><span>{geld(lvs().reduce((s, l) => s + summe(l), 0) || null)}</span></div>
      <Show when={!zu()}><For each={lvs()}>{(l) => {
        const unter = () => p.unter?.(l) ?? [];
        return (
          <div class="lv-liste-reihe">
            <button type="button" class="lv-liste-lv" classList={{ an: lvVon(p.m)?.id === l.id && !unter().some((u) => u.an) }} aria-current={lvVon(p.m)?.id === l.id ? 'true' : undefined} onClick={() => lvWaehlen(p.m, l.id)}>
              <Show when={unter().length} fallback={<i class="klappe-platz" />}><Klappe zu={!offen(l)} onKlick={() => klappen(l)} /></Show><Ordner offen={unter().length > 0 && offen(l)} /><span class="lv-liste-text"><b>{nummerUndName(l.werte)}</b>
                <small>{[p.wert ? '' : `${positionenVon(l.id).filter((q) => !istText(q.werte.art)).length} Pos.`, p.zusatz?.(l) ?? ''].filter(Boolean).join(' · ')}</small></span>
              <span class="lv-liste-summe">{geld(summe(l) || null)}</span>
            </button>
            <Show when={unter().length && offen(l)}><For each={unter()}>{(u) => (
              <button type="button" class="lv-liste-unter" classList={{ an: !!u.an }} aria-current={u.an ? 'true' : undefined} onClick={() => { lvWaehlen(p.m, l.id); u.onWahl(); }}>
                <span class="lv-liste-text"><b>{u.titel}{u.marke ? <span class="lv-liste-marke"> {u.marke}</span> : ''}</b><Show when={u.klein}><small>{u.klein}</small></Show></span>
                <span class="lv-liste-summe">{u.wert == null ? '' : geld(u.wert)}</span>
              </button>)}</For></Show>
          </div>);
      }}</For></Show>
      <LvArchiv m={p.m} />
    </nav>);
  return <Show when={p.children} fallback={<div class="lv-geteilt nur-liste">{liste}</div>}><div class="lv-geteilt">{liste}<div class="lv-geteilt-inhalt">{p.children}</div></div></Show>;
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
