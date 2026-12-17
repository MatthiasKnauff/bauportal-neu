// Baustein Löschassistent (Wunsch 17.12.2026, Mock „Löschassistent“): ein Fenster für jedes Löschen mit Kette. Es zeigt die Kette des
// Eintrags (kern/loeschkette.ts) – am Rechner als Bild von links nach rechts, am Handy als eingerückte Liste (derselbe Baustein, Stellschraube
// über die Bildschirmbreite). Vorgewählt ist der Eintrag mit allem, was daran hängt; jede andere Stufe lässt sich dazunehmen. Ein Schritt in den
// Papierkorb, ein Rückgängig. Er ersetzt die eigenen Fenster „LV löschen“, „Auftrag löschen“, „Bieter:in entfernen“, „Rechnung in den Papierkorb“.
// Stellschrauben je Objekt (loeschKette): weitere Kinder, eine Bestätigung durch Eintippen, Befehle, die beim Löschen mitgehen.
import { For, Show, createMemo, createSignal, type JSX } from 'solid-js';
import type { Vorlage, Zeile } from '../../kern/befehl';
import { ketteVon, umschalten, type Knoten, type Ref } from '../../kern/loeschkette';
import { Dialog } from './dialog';
import { ausfuehrenMehrere, lebende, objektname, rueckgaengig, sicht } from '../unterbau/abgleich';
import { darf, zustand } from '../unterbau/api';
import { hinweis } from '../unterbau/meldungen';
import { handy } from '../unterbau/geraet';

export interface KettenSchraube {
  /** Kinder, die sich nicht aus einem Verweis ergeben (z. B. Nachträge und Rechnungen des beauftragten Angebots) */
  kinder?: (z: Zeile) => Ref[];
  /** was eingetippt werden muss, wenn dieser Eintrag mitgeht (z. B. geprüfte Rechnung: der Name der Firma) – sonst nichts */
  bestaetigen?: (z: Zeile) => string | undefined;
  /** Befehle, die mitgehen, wenn dieser Eintrag gelöscht wird (z. B. die Beauftragung am LV zurücknehmen) */
  dazu?: (z: Zeile, alle: Set<string>) => Vorlage[];
  /** Zusatz zum Namen in der Kette (z. B. „beauftragt“, „geprüft · 4.820,00 €“) */
  info?: (z: Zeile) => string;
}
export const loeschKette: Record<string, KettenSchraube> = {};

const [offen, setOffen] = createSignal<Ref | null>(null);
/** Den Assistenten für diesen Eintrag öffnen. */
export const loeschAssistent = (start: Ref): void => { setOffen(start); };
/** Hängt etwas daran (dann der Assistent, sonst einfach löschen)? */
export const hatKette = (start: Ref): boolean => { const k = kette(start); return !!k && k.knoten.length > 1; };

const modelleVon = (objekt: string) => zustand()?.module.find((m) => m.objekte.some((o) => o.name === objekt))?.objekte ?? [];
const zeile = (objekt: string, id: string) => sicht[objekt]?.[id];
function kette(start: Ref) {
  const modelle = modelleVon(start.objekt); if (!modelle.length) return null;
  return ketteVon({ modelle, zeilen: (o) => lebende(o), name: (o, z) => { const m = modelle.find((x) => x.name === o)!; return `${m.titel}: ${objektname(m, z.werte)}`; },
    extraKinder: (o, z) => loeschKette[o]?.kinder?.(z as Zeile) ?? [] }, start);
}

export function LoeschAssistentFenster(): JSX.Element {
  return <Show when={offen()} keyed>{(s) => <Fenster start={s} onZu={() => setOffen(null)} />}</Show>;
}

function Fenster(p: { start: Ref; onZu: () => void }) {
  const k = createMemo(() => kette(p.start));
  const [wahl, setWahl] = createSignal<Set<string>>(k()?.unter([p.start.id]) ?? new Set([p.start.id]));
  const [getippt, setGetippt] = createSignal('');
  const n = (x: Knoten) => x.ids.filter((id) => wahl().has(id)).length;
  const info = (x: Knoten) => (x.ids.length === 1 ? loeschKette[x.objekt]?.info?.(zeile(x.objekt, x.ids[0]!)!) ?? '' : '');
  const objektVon = (id: string) => k()?.objektVon(id) ?? '';
  // Bestätigung: was mitgeht und eingetippt werden muss (z. B. geprüfte Rechnung → Firmenname)
  const bestaetigen = createMemo(() => [...new Set([...wahl()].flatMap((id) => { const o = objektVon(id), z = zeile(o, id); const t = z ? loeschKette[o]?.bestaetigen?.(z) : undefined; return t ? [t] : []; }))]);
  // einmal eintippen genügt (der erste Name) – bei mehreren Firmen steht der erste
  const bestaetigt = () => !bestaetigen().length || getippt().trim().toLowerCase() === bestaetigen()[0]!.trim().toLowerCase();
  const darfAlle = () => [...wahl()].every((id) => darf(objektVon(id), 'loeschen'));
  const schnell = (art: 'nur' | 'mit' | 'kette') => { const kk = k(); if (!kk) return;
    setWahl(art === 'nur' ? new Set([p.start.id]) : art === 'mit' ? kk.unter([p.start.id]) : kk.unter(kk.knoten[0]?.ids ?? [])); };
  const los = () => {
    const ids = k()?.ordnen(wahl()) ?? [...wahl()]; if (!ids.length || !bestaetigt()) return;
    const dazu = ids.flatMap((id) => { const o = objektVon(id), z = zeile(o, id); return z ? loeschKette[o]?.dazu?.(z, wahl()) ?? [] : []; });
    const titel = k()?.knoten.find((x) => x.key === k()!.startKey)?.titel ?? 'Eintrag';
    p.onZu();
    ausfuehrenMehrere([...dazu, ...ids.map((id): Vorlage => ({ objekt: objektVon(id), art: 'loeschen', objektId: id }))], `Löschen: ${titel}${ids.length > 1 ? ` und ${ids.length - 1} weitere` : ''}`);
    hinweis(`${ids.length} ${ids.length === 1 ? 'Eintrag' : 'Einträge'} im Papierkorb.`, { aktion: { titel: 'Rückgängig', tun: rueckgaengig } });
  };
  const kaestchen = (x: Knoten) => (
    <label class="la-knoten" classList={{ hier: x.key === k()?.startKey, weg: n(x) === x.ids.length, teil: n(x) > 0 && n(x) < x.ids.length }}>
      <input type="checkbox" checked={n(x) === x.ids.length} ref={(el) => { el.indeterminate = n(x) > 0 && n(x) < x.ids.length; }} onChange={() => setWahl(umschalten(k()!, wahl(), x.key))} />
      <span><b>{x.titel}</b><Show when={x.key === k()?.startKey}> <small class="la-hier">hier geöffnet</small></Show><Show when={info(x)}><br /><small class="still-text">{info(x)}</small></Show></span>
    </label>);
  // Bild: je Tiefe eine Spalte (von links nach rechts)
  const spalten = createMemo(() => { const l: Knoten[][] = []; for (const x of k()?.knoten ?? []) (l[x.tiefe] ??= []).push(x); return l; });
  return (
    <Dialog titel="Löschen" breit onAbbrechen={p.onZu}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button>
        <button type="button" class="knopf gefahr" disabled={!wahl().size || !bestaetigt() || !darfAlle()} onClick={los}>{wahl().size} {wahl().size === 1 ? 'Eintrag' : 'Einträge'} in den Papierkorb</button></>}>
      <p class="still-text">Was soll in den Papierkorb? Vorgewählt ist, wo du gerade bist, mit allem, was daran hängt.</p>
      <div class="auswahl segment" role="group" aria-label="Schnellwahl">
        <button type="button" onClick={() => schnell('nur')}>nur das Gewählte</button>
        <button type="button" onClick={() => schnell('mit')}>mit allem, was daran hängt</button>
        <button type="button" onClick={() => schnell('kette')}>die ganze Kette</button>
      </div>
      <Show when={!handy()} fallback={<div class="la-liste"><For each={k()?.knoten ?? []}>{(x) => <div style={{ 'margin-left': `${x.tiefe * 18}px` }}>{kaestchen(x)}</div>}</For></div>}>
        <div class="la-bild"><For each={spalten()}>{(sp, i) => <><Show when={i()}><span class="la-pfeil" aria-hidden="true">→</span></Show><div class="la-spalte"><For each={sp}>{kaestchen}</For></div></>}</For></div>
      </Show>
      <Show when={bestaetigen().length}>
        <div class="feld"><label for="la-bestaetigen">Zur Bestätigung eintippen: „{bestaetigen()[0]}“ (geprüfte oder bezahlte Rechnung dabei)</label>
          <input id="la-bestaetigen" value={getippt()} onInput={(e) => setGetippt(e.currentTarget.value)} /></div>
      </Show>
      <Show when={!darfAlle()}><p class="hinweis-kasten">Für einen Teil der Auswahl fehlt dir das Recht zum Löschen.</p></Show>
      <p class="still-text klein-text">Ein Schritt, ein Rückgängig – alles liegt danach im Papierkorb.</p>
    </Dialog>
  );
}
