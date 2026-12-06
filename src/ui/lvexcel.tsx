// LV als Excel ausgeben und aus Excel/CSV einlesen (Rechnung in module/ava/lvexcel.ts). Einlesen zeigt erst, was kommt
// (Titel, Positionen, schon vorhandene OZ), und legt dann alles mit einem Rückgängig an.
// Dazu das Angebot einer Bieter:in als Excel (OZ und EP) – wie das X84, nur aus einer Tabelle.
import { tabelleLesen } from '../kern/tabellendatei';
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { xlsxSchreiben } from '../kern/xlsx';
import { positionsBefehle } from '../module/ava/angebotimport';
import { lvAlsTabelle, lvAusTabelle, type LvEinlesung } from '../module/ava/lvexcel';
import { Dialog } from './baukasten/dialog';
import { herunterladen } from './baukasten/herunterladen';
import { ausfuehrenMehrere, lebende } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { hinweis } from './unterbau/meldungen';
import { nummerUndName } from '../kern/werttext';

const lvName = (lv: Zeile) => nummerUndName(lv.werte) || 'LV';
const positionen = (lv: string) => lebende('lv_position').filter((q) => q.werte.lv === lv && !q.werte.nachtrag);

export function lvExcelAusgeben(lv: Zeile): void {
  herunterladen(new Blob([xlsxSchreiben(lvAlsTabelle(positionen(lv.id)), 'LV')], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `LV ${lvName(lv)}.xlsx`);
}

const [einlesen, setEinlesen] = createSignal<{ lv: Zeile; datei: string; e: LvEinlesung; nachher?: () => void } | null>(null);
/** Eine schon gewählte (oder ins LV gezogene) Excel- oder CSV-Datei lesen. */
export async function lvExcelDatei(lv: Zeile, d: File): Promise<void> {
  const t = await tabelleLesen(d.name, new Uint8Array(await d.arrayBuffer())); lvTabelleEinlesen(lv, d.name, [t.kopf, ...t.zeilen]);
}
/** Eine Tabelle (Excel, CSV – oder der Vorschlag aus einem Dokument, ui/lvausdatei) ins LV: erst zeigen, was kommt, dann übernehmen. */
export function lvTabelleEinlesen(lv: Zeile, datei: string, zeilen: string[][], nachher?: () => void): void {   // nachher: nach dem Übernehmen (z. B. die Datei ablegen)
  try { setEinlesen({ lv, datei, e: lvAusTabelle(zeilen, positionen(lv.id)), nachher }); } catch (e) { hinweis((e as Error).message, { art: 'fehler' }); }
}

export function LvExcelFenster(): JSX.Element {
  const uebernehmen = () => {
    const x = einlesen()!; setEinlesen(null);
    ausfuehrenMehrere(positionsBefehle(x.lv.id, (x.lv.werte.projekt as string | null) ?? null, x.e.zeilen, neueKennung).befehle, `Excel eingelesen: ${x.datei}`);
    hinweis(`${x.e.titel} Titel und ${x.e.positionen} Positionen eingelesen – rückgängig mit Strg+Z.`);
    x.nachher?.();
  };
  return (
    <Show when={einlesen()}>{(x) => (
      <Dialog titel={`Excel einlesen – ${x().datei}`} onAbbrechen={() => setEinlesen(null)}
        knoepfe={<><button type="button" class="knopf" onClick={() => setEinlesen(null)}>Abbrechen</button><button type="button" class="knopf haupt" disabled={!x().e.zeilen.length} onClick={uebernehmen}>Übernehmen ({x().e.zeilen.length})</button></>}>
        <p>Ins LV <b>{lvName(x().lv)}</b>: {x().e.titel} Titel, {x().e.positionen} Positionen{x().e.zeilen.length - x().e.titel - x().e.positionen ? `, ${x().e.zeilen.length - x().e.titel - x().e.positionen} Hinweise` : ''}.</p>
        <Show when={x().e.doppelt.length}><p class="still-text">Schon im LV, nicht noch einmal ({x().e.doppelt.length}): {x().e.doppelt.slice(0, 12).join(', ')}{x().e.doppelt.length > 12 ? ' …' : ''}</p></Show>
        <ul class="still-text klein-text"><For each={x().e.zeilen.slice(0, 8)}>{(z) => <li>{z.oz} {z.kurztext}{z.menge != null ? ` · ${z.menge.toLocaleString('de-DE')} ${z.einheit}` : ''}</li>}</For>{x().e.zeilen.length > 8 ? <li>…</li> : null}</ul>
      </Dialog>)}</Show>
  );
}

