// Assistent, Ergebnis: „In Worten erklären“ (KI-Schicht) – woher die Spanne kommt und welche Angabe sie am meisten verkleinert. Die KI formuliert nur, was der
// Assistent gerechnet hat; nennt sie eine Zahl, die dort nicht steht, wird ihr Text nicht gezeigt. Gespeichert wird nichts, und ohne KI fehlt nur der Kasten.
import { For, Show, createMemo, createSignal } from 'solid-js';
import { euro0 } from '../../kern/werttext';
import { anbauLesen } from '../../module/gebaeudewissen/anbau';
import { erklaerText, fremdeZahlen, type OffeneAngabe } from '../../module/gebaeudewissen/erklaerung';
import { GRENZE, ZWECKE, massVon, rangliste } from '../../module/gebaeudewissen/fragen';
import { NAME, wertText } from '../../module/gebaeudewissen/namen';
import { spanneAmMarkt } from '../../module/gebaeudewissen/preisstreuung';
import type { Durchstich } from '../../module/gebaeudewissen/wand';
import { kiAn, kiFragen } from '../baukasten/ki';
import { hinweis } from '../unterbau/meldungen';
import { MASS, gerundet } from './fragen';
import { spanne, type WissenRechnung } from './rechnung';

const zahl = (n: number, stellen = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
const geld = (n: number) => euro0(gerundet(n));

export function Erklaerung({ w, e }: { w: WissenRechnung; e: () => Durchstich }) {
  const projekt = () => String(w.gebaeude()?.werte.projekt ?? ''), geplant = (eig: string) => eig.startsWith('ziel_');
  const name = (eig: string) => { const x = anbauLesen(eig.replace(/^ziel_/, '')), an = w.anbauten().find((t) => t.id === x.teil); return `${(w.neubau() ? { dach_oben: 'Dach', unter_eg: 'Keller' }[x.name] : undefined) ?? NAME[x.name] ?? x.name}${an ? ` (${an.name})` : ''}`; };
  const wege = createMemo(() => new Map(w.elemente().flatMap((x) => (x.neu ? x.neu.teil.wege.map((y, i): [string, string] => [y.wert, x.neu!.titel[i]!]) : []))));
  const offen = (): OffeneAngabe[] => rangliste(e(), massVon(w.zwecke())).filter((f) => f.anteil >= GRENZE).sort((a, b) => b.anteil - a.anteil).slice(0, 4).map((f) => { const k = f.je.reduce((a, b) => (b.anteil > a.anteil ? b : a));
    return { name: name(f.eigenschaft), klaert: `${zahl(k.anteil * 100)} % der Unsicherheit ${MASS[k.mass].bei}`, antworten: k.folgen.slice(0, 4).map((x) => `${geplant(f.eigenschaft) || w.neubau() ? wege().get(String(x.wert)) ?? wertText(f.eigenschaft, x.wert) : wertText(f.eigenschaft, x.wert)}: ${MASS[k.mass].folge(x.mittel)}`) }; });
  const gefragt = createMemo(() => {
    const d = e(), k = d.kosten?.mitte ? d.kosten : null, markt = w.preise()?.markt, u = (titel: string, heute: Durchstich['uZiel'], danach: Durchstich['uZiel']): [string, string][] => (heute ? [[`U-Wert ${titel} heute`, `${spanne(heute, (n) => zahl(n, 2))} W/(m²K)`], ...(danach && spanne(heute, (n) => zahl(n, 2)) !== spanne(danach, (n) => zahl(n, 2)) ? [[`U-Wert ${titel} danach`, `${spanne(danach, (n) => zahl(n, 2))} W/(m²K)`] as [string, string]] : [])] : []);
    return erklaerText({
      haus: [w.neubau() ? 'Neubau' : 'bestehendes Gebäude', ...(w.neubau() || !w.baujahr() ? [] : [`Baujahr ${w.baujahr()}`])],
      zwecke: ZWECKE.filter((z) => w.zwecke().includes(z.wert)).map((z) => z.titel),
      geplant: w.neubau() ? ['das ganze Haus'] : [...new Set(d.aenderungen.filter((x) => x.vergleich.bauteil !== 'bleibt').map((x) => `${x.bauteil}${x.ort ? ` (${x.ort})` : ''}`))].concat(w.anbauten().map((t) => t.name)),
      werte: [...(k ? [['Kosten netto', `${spanne(d.kostenMarkt ?? k, geld)}, mittel ${geld(k.mitte)}`], ['Dauer', `${spanne(d.tage, (n) => zahl(Math.ceil(n)))} Arbeitstage`]] as [string, string][] : [['Kosten', 'noch keine, weil nichts geplant ist'] as [string, string]]), ...(w.neubau() ? [] : [...u('Außenwand', d.uBestand, d.uZiel), ...u('Dach', d.uDachBestand, d.uDachZiel), ...u('Fenster', d.uFensterBestand, d.uFensterZiel)])],
      spanne: k ? [[w.neubau() ? 'was noch nicht entschieden ist' : 'was am Bestand noch offen ist', geld(k.von) === geld(k.bis) ? 'ändert die Kosten nicht' : spanne(k, geld)], ...(markt ? [['wie weit die Preise am Markt streuen', spanneAmMarkt(markt).map((f) => geld(k.mitte * f)).join(' bis ')] as [string, string]] : [])] : [],
      entscheidungen: w.neubau(), offen: offen(),
      hinweise: [...(['aussenwand', 'dachwand', 'dach', 'decke_oben'].some(w.geschaetzt) ? ['Flächen sind geschätzt; wie weit sie streuen, ist in der Spanne nicht enthalten.'] : []), ...(d.luecken.length ? ['Im Katalog fehlt etwas für dieses Ergebnis, die Kosten sind nicht vollständig.'] : [])],
    });
  });
  const [antwort, setAntwort] = createSignal<{ zu: string; text: string } | null>(null), [fragt, setFragt] = createSignal(false);
  // ändert sich das Ergebnis, passt der Text nicht mehr dazu – dann steht wieder der Knopf da
  const passt = () => { const a = antwort(); return a?.zu === gefragt() ? a : null; };
  const fragen = async () => {
    const zu = gefragt(); setFragt(true); const text = (await kiFragen('ergebnis_erklaeren', zu, { projekt: projekt() }))?.trim(); setFragt(false); if (!text) return;
    const fremd = fremdeZahlen(text, zu);
    if (fremd.length) { hinweis(`Die KI hat eine Zahl genannt, die nicht im Ergebnis steht (${fremd.slice(0, 3).join('; ')}) – ihr Text wird deshalb nicht gezeigt. Bitte noch einmal versuchen.`, { art: 'fehler' }); return; }
    setAntwort({ zu, text });
  };
  return <Show when={kiAn(projekt())}><section class="gw-kasten" aria-label="Erklärung"><h4>In Worten</h4>
    <Show when={passt()} fallback={<p class="gw-zeile"><button type="button" class="knopf klein" disabled={fragt()} onClick={() => void fragen()}>{fragt() ? 'Die KI schreibt …' : '✨ Ergebnis erklären lassen'}</button> <span class="still-text klein-text">woher die Spanne kommt und was sie am meisten verkleinert</span></p>}>{(a) => <>
      <For each={a().text.split(/\n+/)}>{(z) => <p class="gw-zeile">{z}</p>}</For>
      <p class="still-text klein-text">Von der KI formuliert. Gerechnet hat das Bauportal, die Beträge sind gerundet.</p></>}</Show></section></Show>;
}
