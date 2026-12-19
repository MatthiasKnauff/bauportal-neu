// Ordnungszahl einer Position von Hand ändern (Wunsch 16.12.2026): in Blöcken – je Gliederungsebene ein Block, dann die Positionsnummer
// und die Indexstelle (GAEB, ein Zeichen, z. B. „0030a“). Geht nur, was Sinn ergibt (kern: positionsOzAendern): die Gliederung gibt es,
// die Nummer ist nicht schon vergeben – Lücken sind frei. Die Hinweise hinter der Position wandern mit. Ein Befehl, Rückgängig wie überall.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { lvZeilen, maskeLesen, ozZerlegen, positionsOzAendern } from '../module/ava/lvbaum';
import { ausfuehrenMehrere, lebendeMit, sicht } from './unterbau/abgleich';
import { darf } from './unterbau/api';

export function OzBloecke(p: { pos: Zeile; gesperrt?: boolean }): JSX.Element {
  const lvId = () => String(p.pos.werte.lv ?? '');
  const m = () => maskeLesen(sicht.lv?.[lvId()]?.werte.oz_maske);
  const teile = createMemo(() => ozZerlegen(String(p.pos.werte.oz ?? ''), m()));
  const [entwurf, setEntwurf] = createSignal<{ gliederung: string[]; nummer: string; index: string } | null>(null);
  const [fehler, setFehler] = createSignal('');
  const jetzt = () => entwurf() ?? teile();
  const schreiben = () => !p.gesperrt && darf('lv_position', 'schreiben');
  const setzen = (t: { gliederung: string[]; nummer: string; index: string }) => setEntwurf({ gliederung: [...t.gliederung], nummer: t.nummer, index: t.index });
  const uebernehmen = () => {
    const e = entwurf(); if (!e) return;
    const r = positionsOzAendern(lvZeilen(lebendeMit('lv_position', 'lv', lvId())), p.pos.id, e, m());
    if (r.fehler !== undefined) { setFehler(r.fehler); return; }
    setFehler(''); setEntwurf(null);
    const a = r.aenderungen;
    if (a.size) ausfuehrenMehrere([...a].map(([id, oz]) => ({ objekt: 'lv_position', art: 'aendern' as const, objektId: id, werte: { oz } })), 'OZ');
  };
  const taste = (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); uebernehmen(); } else if (e.key === 'Escape') { setEntwurf(null); setFehler(''); } };
  const block = (wert: () => string, setze: (v: string) => void, stellen: number, label: string, cls = '', platzhalter?: string) =>
    <input class={`oz-block ${cls}`} placeholder={platzhalter} title={platzhalter ? label : undefined} style={{ width: `calc(${Math.max(stellen, 1) + 1.6}ch + 12px)` }} value={wert()} maxLength={stellen + 1} aria-label={label}
      readOnly={!schreiben()} onInput={(e) => setze(e.currentTarget.value)} onKeyDown={taste}
      // übernommen wird erst, wenn der Fokus die Blöcke verlässt – Nummer und Index zusammen sind eine Änderung (ein Rückgängig)
      onBlur={(e) => { const nach = e.relatedTarget as HTMLElement | null; if (!nach || nach.closest('.oz-bloecke') !== e.currentTarget.closest('.oz-bloecke')) uebernehmen(); }} />;
  return (
    <div class="oz-bloecke" classList={{ fehler: !!fehler() }}>
      <span class="oz-titel">Ordnungszahl</span>
      <span class="oz-reihe">
        <For each={jetzt().gliederung}>{(g, i) => <>
          {block(() => jetzt().gliederung[i()] ?? g, (v) => { const t = jetzt(); setzen({ ...t, gliederung: t.gliederung.map((x, k) => (k === i() ? v : x)) }); }, m().titel[i()] ?? 2, `Gliederung Ebene ${i() + 1}`)}
          <span class="oz-punkt">.</span></>}</For>
        {block(() => jetzt().nummer, (v) => setzen({ ...jetzt(), nummer: v }), m().position, 'Positionsnummer', 'nummer')}
        {/* die Indexstelle immer (Entscheidung 19.12.2026, vorher nur, wo eine war) – leer mit Platzhalter „a“, damit erkennbar ist, wofür sie da ist */}
        {block(() => jetzt().index, (v) => setzen({ ...jetzt(), index: v }), 0, 'Indexstelle, z. B. „a“ für 0030a (leer: keine)', 'index', 'a')}
      </span>
      <Show when={fehler()}><span class="oz-fehler" role="alert">{fehler()}</span></Show>
    </div>
  );
}
