// Kosten aus Excel (wie bisher, Mock XL-0 … XL-8): Menüleiste → Neu → „Aus Excel …“ – die Liste der Kollegen (.xls oder .xlsx) wird im
// Browser gelesen (nie gespeichert), Vorschau mit Summen je Kostengruppe der 1. Ebene und den Befunden, Vorschlag „441 → 444“ annehmen,
// „Als neue Kostenermittlung übernehmen“ legt eine Version an, deren Stand die Beträge sind (1 psch × Betrag; Preis von Hand wie sonst).
// Die Rechnung: module/baukosten/exceleinlesen.ts.
import { For, Show, createSignal } from 'solid-js';
import { excelZellen } from '../kern/tabellendatei';
import { excelLesen, excelMeta, excelZeilen, vorschlagNehmen, type Befund, type BefundArt, type ExcelStand } from '../module/baukosten/exceleinlesen';
import type { Feld } from '../kern/modell';
import { Dialog } from './baukasten/dialog';
import { FeldEingabe } from './baukasten/feld';
import { dateiWaehlen } from './baukasten/dateiwahl';
import { ausfuehrenMehrere, lebende } from './unterbau/abgleich';
import { neueKennung } from './unterbau/api';
import { waehleVersion } from './unterbau/versionswahl';
import { projektId } from './projekt';

/** Schild je Art des Befunds (wie bisher); „umgesetzt“ steht an der Zeile als „war …“. */
export const BEFUND: Record<BefundArt, [string, '' | 'gefahr' | 'warn']> = { rechenfehler: ['Rechenfehler', 'gefahr'], gefahr: ['doppelt?', 'gefahr'], pruefen: ['prüfen', 'warn'],
  luecke: ['Lücke', 'warn'], ohne_aufteilung: ['aus anderer Datei', ''], umgesetzt: ['umgesetzt', ''] };
const REIHE: BefundArt[] = ['rechenfehler', 'gefahr', 'pruefen', 'luecke', 'ohne_aufteilung', 'umgesetzt'];
const euro2 = (v: number) => `${v.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
/** Name einer Kostengruppe (DIN 276) zur Nummer – leer, wenn es sie nicht gibt */
export const kgName = (nr: string) => String(lebende('kostengruppe').find((k) => k.werte.nummer === nr)?.werte.name ?? '');

/** Die Befunde als Liste, nach Art geordnet; mit „→ 444 übernehmen“, wo es einen Vorschlag gibt. */
export function Befunde(p: { befunde: Befund[]; onNach?: (b: Befund) => void }) {
  const sortiert = () => [...p.befunde].sort((a, b) => REIHE.indexOf(a.art) - REIHE.indexOf(b.art));
  return <ul class="kos-befunde"><For each={sortiert()}>{(b) => <li>
    <span class={`kos-schild ${BEFUND[b.art][1]}`}>{BEFUND[b.art][0]}</span> {b.text}
    <Show when={b.nach && p.onNach}>{' '}<button type="button" class="knopf klein" onClick={() => p.onNach!(b)}>→ {b.nach} übernehmen</button></Show>
  </li>}</For></ul>;
}

const [vorschau, setVorschau] = createSignal<ExcelStand | null>(null);
/** „Aus Excel …“: Datei wählen und lesen – dann die Vorschau. */
export const excelEinlesen = () => dateiWaehlen('.xls,.xlsx,.xlsm', async (d) => {
  const s = excelLesen(d.name, await excelZellen(new Uint8Array(await d.arrayBuffer())));
  if (!s.zeilen.length) throw new Error(`In „${d.name}“ stehen keine Beträge mit Kostengruppe (Spalte A dreistellig wie 334, Betrag in der Spalte „netto“).`);
  setVorschau(s);
});

const NAME: Feld = { name: 'name', titel: 'Name der Kostenermittlung', art: 'text' };
/** Vorschau vor dem Übernehmen (einmal in der App eingehängt wie die anderen Fenster). */
export function ExcelVorschau() {
  return <Show when={vorschau()}>{(s) => {
    const [name, setName] = createSignal(`Aus Excel – ${s().datei.replace(/\.[^.]+$/, '')}`.slice(0, 200));
    const je1 = () => { const m = new Map<string, number>(); for (const z of s().zeilen) m.set(`${z.kg[0]}00`, (m.get(`${z.kg[0]}00`) ?? 0) + z.betrag); return [...m].sort(); };
    const hinweise = () => s().befunde.filter((b) => b.art !== 'umgesetzt');
    const ok = () => {
      const pr = projektId(); if (!pr) return;
      const v = neueKennung(), n = name().trim() || 'Aus Excel', erste = !lebende('version').some((x) => x.werte.projekt === pr && x.werte.bereich === 'baukosten' && x.werte.gueltig);
      // Zuschläge: Unvorhergesehenes steckt nicht in der Liste (0 %); die Zeilen der KG 700 sind die Baunebenkosten
      ausfuehrenMehrere([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: pr, bereich: 'baukosten', name: n, gueltig: erste, notiz: '' } },
        { objekt: 'kostenermittlung', art: 'anlegen', objektId: neueKennung(), werte: { projekt: pr, version: v, stufe: 'berechnung', risiko: 0, stand: JSON.stringify(excelZeilen(s())), excel: excelMeta(s()) } }],
      `Kostenberechnung „${s().datei}“ aus Excel eingelesen`);
      waehleVersion(pr, 'baukosten', v);
      setVorschau(null);
    };
    return <Dialog titel="Kostenberechnung aus Excel" onAbbrechen={() => setVorschau(null)} breite={640}
      knoepfe={<><button type="button" class="knopf" onClick={() => setVorschau(null)}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>Als neue Kostenermittlung übernehmen</button></>}>
      <div class="formular">
        <p class="still-text">{s().datei} · {s().zeilen.length} Beträge · Summe netto <b>{euro2(s().summe)}</b> – die Datei wird nur gelesen, nicht gespeichert.</p>
        <table class="kos-summen klein"><tbody><For each={je1()}>{([k, v]) => <tr><td>{k} {kgName(k)}</td><td class="z">{euro2(v)}</td></tr>}</For></tbody></table>
        <Show when={hinweise().length} fallback={<p class="still-text">Keine Auffälligkeiten.</p>}>
          <div class="kos-befunde-rahmen"><Befunde befunde={hinweise()} onNach={(b) => setVorschau(vorschlagNehmen(s(), b))} /></div>
        </Show>
        <Show when={s().befunde.length > hinweise().length}><p class="still-text klein-text">{s().befunde.length - hinweise().length} Kostengruppen von DIN 276:2008 auf 2018 umgesetzt (an den Zeilen „war …“).</p></Show>
        <FeldEingabe feld={NAME} wert={name()} onWert={(w) => setName(String(w ?? ''))} />
      </div>
    </Dialog>;
  }}</Show>;
}
