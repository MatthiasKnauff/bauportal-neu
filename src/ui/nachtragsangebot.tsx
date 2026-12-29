// Nachtragsangebot der Firma übernehmen (wie bisher „Übernehmen ▸ Nachtragsangebot“ in Aufträge): GAEB X84/X86, Excel/CSV oder
// PDF, Scan, Foto, Word lesen, die Positionen zeigen und als EIN Nachtrag übernehmen – die EP der Firma sind die Nachtragspreise.
// Gelesen wird mit denselben Lesern wie beim LV (GAEB, Tabelle, Dokument); der Nachtrag steht danach „angeboten“.
import { Haken } from './baukasten/haken';
import { For, Show, createSignal, type JSX } from 'solid-js';
import type { Zeile } from '../kern/befehl';
import { tabelleLesen } from '../kern/tabellendatei';
import { gaebDekodieren, gaebLesen } from '../module/ava/gaeb';
import { lvAusTabelle } from '../module/ava/lvexcel';
import { gp } from '../module/ava/rechnung';
import { istText } from '../kern/lvarten';
import { nachtragAnlegen } from './avadaten';
import { dateiWaehlen, TABELLEN } from './baukasten/dateiwahl';
import { Dialog } from './baukasten/dialog';
import { DOKUMENTE, vorschlagAus } from './dateilesen';
import { setLvZeiger } from './lvbearbeiten';
import { hinweis } from './unterbau/meldungen';
import { heuteIso } from '../kern/datum';
import { epText, geld as eur } from '../kern/werttext';
import { FeldEingabe } from './baukasten/feld';

interface Posten { an: boolean; kurztext: string; langtext: string; menge: number | null; einheit: string; ep: number | null }
const [offen, setOffen] = createSignal<{ lv: Zeile; datei: string; posten: Posten[] } | null>(null);
const GAEB = '.x84,.x86,.x83,.xml,.p84,.p86,.p83,.X84,.X86,.X83,.P84,.P86,.P83';

async function lesen(d: File): Promise<Posten[]> {
  const endung = d.name.toLowerCase().replace(/^.*\./, '.');
  const P = (x: { art: string; kurztext: string; langtext: string; menge: number | null; einheit: string; ep: number | null }): Posten =>
    ({ an: true, kurztext: x.kurztext, langtext: x.langtext, menge: x.menge, einheit: x.einheit, ep: x.ep });
  if (GAEB.toLowerCase().split(',').includes(endung)) return gaebLesen(gaebDekodieren(new Uint8Array(await d.arrayBuffer()))).posten.filter((x) => !istText(x.art)).map(P);
  if (TABELLEN.split(',').includes(endung)) { const t = await tabelleLesen(d.name, new Uint8Array(await d.arrayBuffer())); return lvAusTabelle([t.kopf, ...t.zeilen]).zeilen.filter((x) => !istText(x.art)).map(P); }
  const g = await vorschlagAus(d); return (g?.vorschlag ?? []).filter((x) => x.art === 'normal').map(P);
}

/** „Übernehmen ▸ Nachtragsangebot“: Datei wählen, lesen, zeigen. */
export function nachtragsangebotEinlesen(lv: Zeile): void {
  dateiWaehlen(`${GAEB},${TABELLEN},${DOKUMENTE}`, async (d) => {
    const posten = await lesen(d);
    if (!posten.length) { hinweis(`In „${d.name}“ wurden keine Positionen gefunden.`, { art: 'fehler' }); return; }
    setOffen({ lv, datei: d.name, posten });
  });
}

export function NachtragsangebotFenster(): JSX.Element {
  return <Show when={offen()} keyed>{(o) => <Fenster {...o} onZu={() => setOffen(null)} />}</Show>;
}

function Fenster(p: { lv: Zeile; datei: string; posten: Posten[]; onZu: () => void }): JSX.Element {
  const [liste, setListe] = createSignal(p.posten);
  const benannt = `Nachtragsangebot ${p.datei.replace(/\.[^.]+$/, '')}`, [name, setName] = createSignal(benannt);
  const angefangen = () => liste() !== p.posten || name() !== benannt;
  const gewaehlt = () => liste().filter((x) => x.an);
  const summe = () => gewaehlt().reduce((s, x) => s + (x.ep == null ? 0 : gp(x.menge ?? 0, x.ep)), 0);
  const umschalten = (i: number) => setListe((l) => l.map((x, k) => (k === i ? { ...x, an: !x.an } : x)));
  const uebernehmen = () => {
    const n = nachtragAnlegen(p.lv, name().trim() || 'Nachtragsangebot', gewaehlt().map((x) => ({ kurztext: x.kurztext, langtext: x.langtext || null, menge: x.menge, einheit: x.einheit || null, ep: x.ep })),
      { stand: 'angeboten', angebot_vom: heuteIso() });
    hinweis(`Nachtrag ${n.nr} mit ${gewaehlt().length} Positionen übernommen (Stand „angeboten“) – prüfen und rechts den Stand setzen.`);
    setLvZeiger(n.titel); p.onZu();
  };
  return (
    <Dialog titel={`Nachtragsangebot – ${p.datei}`} onAbbrechen={p.onZu} geaendert={angefangen}
      knoepfe={<><button type="button" class="knopf" onClick={p.onZu}>Abbrechen</button>
        <button type="button" class="knopf haupt" disabled={!gewaehlt().length} onClick={uebernehmen}>Als Nachtrag übernehmen ({gewaehlt().length})</button></>}>
      <FeldEingabe sofort feld={{ name: 'name', titel: 'Bezeichnung des Nachtrags', art: 'text' }} wert={name()} onWert={(w) => setName(String(w ?? ''))} />
      <ul class="nta-liste" role="list">
        <For each={liste()}>{(x, i) => <li classList={{ aus: !x.an }}><Haken text titel={x.kurztext} wert={x.an} onWert={() => umschalten(i())} />
          <span>{x.menge != null ? `${x.menge.toLocaleString('de-DE')} ${x.einheit}` : ''}{x.ep != null ? ` × ${epText(x.ep)} €` : ' · ohne Preis'}</span></li>}</For>
      </ul>
      <p>Summe netto laut Firma: <b>{eur(summe())} €</b>{gewaehlt().some((x) => x.ep == null) ? ' – Positionen ohne Preis zählen nicht' : ''}</p>
    </Dialog>
  );
}
