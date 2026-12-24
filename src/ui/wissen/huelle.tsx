// Assistent – die Hülle eines Neubaus oder Anbaus: je Bauteil sein U-Wert, daneben das Referenzgebäude. Gezeigt wird das Haus, wie es gerade dasteht;
// woraus eine Schicht besteht, sagt der Bauteil-Baukasten. Rechnung: module/gebaeudewissen/neuhuelle.ts.
import { For, Show, createMemo } from 'solid-js';
import { huellverlust, type Huellteil } from '../../module/gebaeudewissen/neuhuelle';
import type { Wert } from '../../module/gebaeudewissen/aussagen';
import type { Durchstich } from '../../module/gebaeudewissen/wand';
import { stufe } from '../../module/waermeschutz/regeln';

const zahl = (n: number, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
/** Nennt der Baukasten zu den Bauteilen überhaupt Querschnitte? Vor Fassung 4 tut er es nicht – dann gibt es keinen U-Wert, und das steht da. */
export const mitQuerschnitt = (l: Huellteil[]): boolean => l.some((t) => t.u != null && t.lagen.length > 0);
export const OHNE_QUERSCHNITT = 'Der Bauteil-Baukasten auf diesem Server nennt noch keine Querschnitte (ab Fassung 4; einzuspielen unter Verwaltung → Updates, sobald sie dort angeboten wird) – ohne sie gibt es keine U-Werte.';

/** Was ein Weg am Wärmeschutz ändert, in einer Zeile: die U-Werte der Bauteile, die zwischen den Wegen verschieden sind. */
export function wegeUWert(e: Durchstich, an: string | null, name: string, wege: Wert[]): Map<Wert, string> {
  const je = wege.map((wert) => ({ wert, l: e.neuhuelle(an, { name, wert }) })), anders = new Set(je.flatMap(({ l }) => l.filter((t) => je.some((x) => x.l.find((y) => y.id === t.id)?.u !== t.u)).map((t) => t.id)));
  return new Map(je.map(({ wert, l }) => [wert, l.filter((t) => anders.has(t.id)).map((t) => `U-Wert ${t.name} ${t.u == null ? 'offen' : zahl(t.u, 2)}`).join(' · ')]));
}

/** Die Bauteile der Hülle mit U-Wert, Referenzgebäude und Bewertung. */
export function Huelltafel({ e, an = null }: { e: () => Durchstich; an?: string | null }) {
  const l = createMemo(() => e().neuhuelle(an)), v = () => huellverlust(l()), fehlt = () => [...new Set(l().flatMap((t) => t.fehlt))], hinweise = () => [...new Set(l().flatMap((t) => t.hinweis ?? []))];
  return <Show when={l().length}><h4 class="as-zwischen">Hülle und U-Werte <span class="still-text klein-text">so, wie es gerade gezeigt wird</span></h4>
    <Show when={mitQuerschnitt(l())} fallback={<p class="gw-warn klein-text">{OHNE_QUERSCHNITT}</p>}>
      <table class="tabelle nr-tabelle as-haus" aria-label="Hülle und U-Werte"><colgroup><col /><col style={{ width: '14%' }} /><col style={{ width: '14%' }} /><col style={{ width: '30%' }} /></colgroup>
        <thead><tr><th scope="col"><span>Bauteil</span></th><th scope="col" class="zahl"><span>Fläche</span></th><th scope="col" class="zahl"><span>U in W/m²K</span></th><th scope="col"><span>Referenzgebäude</span></th></tr></thead>
        <tbody><For each={l()}>{(t) => { const s = stufe(t.u, t.ref); return <tr><td>{t.name}<Show when={t.lagen.length}><br /><span class="still-text klein-text">{t.lagen.map((x) => `${x.text}`).join(' · ')}</span></Show></td><td class="zahl">{t.flaeche == null ? '' : `${zahl(t.flaeche)} m²`}</td><td class="zahl"><b>{t.u == null ? 'offen' : zahl(t.u, 2)}</b></td>
          <td>{zahl(t.ref, 2)}{' '}<Show when={s}>{(x) => <span class={`kos-ampel ${x().stufe < 2 ? 'gut' : x().stufe === 2 ? 'warn' : 'gefahr'}`} title={`${x().prozent} % des Referenzwerts`}>{x().zeichen} {x().text}</span>}</Show></td></tr>; }}</For></tbody></table>
      <p class="gw-zeile">Wärmeverlust durch diese Bauteile: <b>{zahl(v().haus)} W/K</b> – mit den U-Werten des Referenzgebäudes wären es {zahl(v().referenz)} W/K ({zahl((v().haus / (v().referenz || 1)) * 100)} %).</p>
      <For each={hinweise()}>{(x) => <p class="gw-warn klein-text">{x}.</p>}</For>
      <Show when={fehlt().length}><p class="gw-warn klein-text">Ohne U-Wert, weil der Baukasten den Rechenwert nicht nennt: {fehlt().join('; ')}.</p></Show>
      <p class="still-text klein-text">U-Werte nach DIN EN ISO 6946 aus den Schichten, Fenster und Haustür laut Position. Ohne Wärmebrücken und ohne Lüftung, Erdreich und unbeheizte Räume gerechnet wie Außenluft, Bodenbelag nicht mitgezählt. Referenzgebäude: GModG Anlage 1. Das ist eine Orientierung, kein Nachweis – den führt die App Wärmeschutz.</p>
    </Show></Show>;
}
