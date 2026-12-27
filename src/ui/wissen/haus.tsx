// Assistent, Schritt 2 „Das Haus“ (Konzept: „Das System erzeugt automatisch eine erste Gebäudekubatur und typische Bauteile“): was aus den Angaben schon
// folgt – je Bauteil seine Größe und was es sein kann, mit Trefferchance und Belegstufe. Grau ist angenommen. Die Bauteile stehen im Gebäudemodell; hier
// werden sie nur gezeigt.
import { For, Show } from 'solid-js';
import { NAME, wertText } from '../../module/gebaeudewissen/namen';
import type { Stufe } from '../../module/gebaeudewissen/aussagen';
import type { Durchstich } from '../../module/gebaeudewissen/wand';
import { appOeffnen } from '../sprung';
import type { WissenRechnung } from './rechnung';
import { HAUS, Teilzeichen } from './teile';

const prozent = (g: number) => `${(g * 100).toLocaleString('de-DE', { maximumFractionDigits: 0 })} %`;
/** Welche Eigenschaften sagen, was ein Bauteil ist – die erste, zu der es etwas gibt, steht vorn. */
const ZEILEN: { titel: string; arten: string[]; eig: string[] }[] = [
  { titel: 'Außenwände', arten: ['aussenwand', 'dachwand'], eig: ['bauart', 'wandbaustoff', 'gedaemmt'] }, { titel: 'Fenster', arten: ['fenster'], eig: ['verglasung', 'rahmen'] },
  { titel: 'Dach', arten: ['dach'], eig: ['dach_oben', 'dachform', 'dach_gedaemmt', 'dachaufbau'] }, { titel: 'Oberste Geschossdecke', arten: ['decke_oben'], eig: ['dach_oben', 'oberste_decke', 'ogd_gedaemmt'] },
  { titel: 'Kellerdecke', arten: ['kellerdecke'], eig: ['unter_eg', 'kellerdecke', 'kd_gedaemmt'] }, { titel: 'Boden gegen Erdreich', arten: ['boden'], eig: ['unter_eg'] },
  { titel: 'Heizung', arten: ['heizung'], eig: ['heizung'] }, { titel: 'Lüftungsanlage', arten: ['lueftung'], eig: ['lueftung'] }, { titel: 'Solarthermie', arten: ['solarthermie'], eig: ['solarthermie'] }, { titel: 'Photovoltaik', arten: ['photovoltaik'], eig: ['photovoltaik'] },
];

export function Haus({ w, e }: { w: WissenRechnung; e: () => Durchstich }) {
  const { aussagen, zeit, baujahr, gebaeude } = w;
  /** Was zu einer Eigenschaft zu sagen ist: offen – die Möglichkeiten mit ihrer Häufigkeit; sonst der eine Wert mit seiner Belegstufe. */
  const zu = (eig: string): { titel: string; text: string; offen: boolean; stufe: Stufe | null } | null => {
    const o = e().offen.find((x) => x.name.endsWith(`.${eig}`)), titel = (NAME[eig] ?? eig).replace(/\?$/, '');
    if (o && o.moeglich.length > 1) { const l = [...o.moeglich].sort((a, b) => b.gewicht - a.gewicht), vorn = l.slice(0, 3), rest = l.slice(3).reduce((s, x) => s + x.gewicht, 0);
      return { titel, text: `${vorn.map((x) => `${wertText(eig, x.wert)} ${prozent(x.gewicht)}`).join(' · ')}${rest > 0.005 ? ` · anderes ${prozent(rest)}` : ''}`, offen: true, stufe: 'C' }; }
    const a = aussagen()?.aussagen.find((x) => x.eigenschaft === eig && x.zustand === 'bestand' && x.gewicht == null); return a ? { titel, text: wertText(eig, a.wert), offen: false, stufe: a.stufe } : null;
  };
  const zeilen = () => ZEILEN.flatMap((z) => { const b = e().bauteile.filter((x) => z.arten.includes(x.art)); if (!b.length) return [];
    const flaeche = b.reduce((s, x) => s + x.flaeche, 0), was = z.eig.flatMap((x) => zu(x) ?? []), anlage = !z.arten.some((x) => ['aussenwand', 'fenster', 'dach', 'decke_oben', 'kellerdecke', 'boden'].includes(x));
    return [{ titel: z.titel, teile: b.map((x) => x.name), menge: anlage ? '' : `${flaeche.toLocaleString('de-DE', { maximumFractionDigits: 0 })} m²`, was }]; });
  return <section class="gw-kasten teil-tafel" data-teiltafel={HAUS}><h4><Teilzeichen w={w} id={HAUS} />Das Haus steht – so weit es sich sagen lässt</h4>
    <p class="still-text klein-text">{w.ausPlan() ? 'Größe und Kubatur kommen aus dem Plan; was er nicht zeigt, folgt aus deinen Angaben und dem, was' : 'Größe und Kubatur folgen aus deinen Angaben, die Bauteile aus dem, was'} {zeit() ? `bei Baujahr ${baujahr()}` : 'damals'} üblich war. Grau heißt angenommen. Gerechnet wird nicht nur ein Haus, sondern jedes, das nach diesen Angaben möglich ist.</p>
    <table class="tabelle nr-tabelle as-haus as-karten"><colgroup><col style={{ width: '24%' }} /><col style={{ width: '14%' }} /><col /></colgroup>
      <thead><tr><th scope="col"><span>Bauteil</span></th><th scope="col" class="zahl"><span>Menge</span></th><th scope="col"><span>Was es ist</span></th></tr></thead>
      <tbody><For each={zeilen()}>{(z) => <tr><td title={z.teile.join('\n')}>{z.titel}</td><td class="zahl">{z.menge}</td>
        <td><For each={z.was} fallback={<span class="still-text">–</span>}>{(x) => <div class={x.offen ? 'as-offen' : ''}>{x.titel && !z.titel.startsWith(x.titel) ? `${x.titel}: ` : ''}{x.text} <Show when={x.stufe}>{(s) => <span class={`belegstufe stufe-${s().toLowerCase()}`}>{s()}</span>}</Show></div>}</For></td></tr>}</For></tbody></table>
    <p class="still-text klein-text">Diese Bauteile stehen schon im Gebäudemodell – jede Antwort führt sie nach. <button type="button" class="verweis-knopf" onClick={() => appOeffnen('gebaeudemodell', 'bauteile')}>Bauteile ansehen</button> · <button type="button" class="verweis-knopf" onClick={() => appOeffnen('gebaeudemodell', 'modell3d')}>in 3D ansehen</button>{gebaeude()?.werte.nutzung ? '' : ' · Die Gebäudeart ist noch offen – für Wohngebäude rechnet das Bauportal genauer.'}</p>
  </section>;
}
