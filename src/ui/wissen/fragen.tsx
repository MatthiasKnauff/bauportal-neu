// Assistent, Schritt 4 „Rückfragen“ (Konzept: „gezielte Rückfragen … nur dort, wo fehlende Informationen einen wesentlichen Einfluss auf das Ergebnis haben“):
// immer die eine Frage, die gerade am meisten bringt, mit den möglichen Antworten, ihrer Häufigkeit und dem, was jede bedeutet. „Weiß ich nicht“ ist immer
// eine Antwort. Welche Frage dran ist und wann Schluss ist, rechnet module/gebaeudewissen/fragen.ts. Eine Antwort ist eine Aussage mit dem Beleg, der als
// „Woher weißt du das?“ gewählt ist. Steht im Plan etwas zur Wand, das die Frage nicht eindeutig beantwortet („Mauerwerk“), steht es im Wortlaut dabei; die KI
// darf dazu eine der Antworten vorschlagen – geklickt wird sie von einem Menschen (Entscheidung von Matthias, 24.12.2026).
import { For, Show, createMemo, createSignal } from 'solid-js';
import { euro0, zahlFest } from '../../kern/werttext';
import type { Wert } from '../../module/gebaeudewissen/aussagen';
import { GRENZE, massVon, rangliste, uebergangen, zuFragen, type Rangfrage } from '../../module/gebaeudewissen/fragen';
import { EINHEIT, NAME, wertText } from '../../module/gebaeudewissen/namen';
import { materialFrage } from '../../module/gebaeudewissen/unterlagen';
import { DACH_IM_PLAN, WAND_IM_PLAN } from '../../module/gebaeudewissen/planwand';
import type { Durchstich, Zweck } from '../../module/gebaeudewissen/wand';
import { kiFragenJson } from '../baukasten/ki';
import { kiAn } from '../baukasten/kistand';
import { belegWaehlen } from '../gebaeudeeingabe';
import type { WissenRechnung } from './rechnung';
import { Ueblich } from './ueblich';

/** Das sieht man am Haus und seiner Umgebung – was üblich war, hilft dabei nicht. */
const NICHT_UEBLICH = new Set(['nachbarn', 'dach_oben', 'unter_eg']);
/** Folgen einer Antwort sind Mittelwerte vieler möglicher Häuser – drei Stellen genügen. */
export const gerundet = (n: number): number => { const s = 10 ** Math.max(0, Math.floor(Math.log10(Math.abs(n) || 1)) - 2); return Math.round(n / s) * s; };
/** Übersprungene Fragen je Gebäude – sie stehen am Ende noch einmal da; gespeichert wird nichts: Es wurde ja nichts gesagt. */
const [uebersprungen, setUebersprungen] = createSignal<ReadonlySet<string>>(new Set());
const FRAGE: Record<string, string> = { bauart: 'Wie ist die Außenwand gebaut?', wandbaustoff: 'Woraus ist die Außenwand gemauert?', dicke_cm: 'Wie dick ist das Mauerwerk?', gedaemmt: 'Ist die Außenwand schon gedämmt?', daemmung_cm: 'Wie dick ist die vorhandene Dämmung der Außenwand?',
  verglasung: 'Welche Verglasung haben die Fenster heute?', rahmen: 'Woraus sind die Fensterrahmen?', dach_oben: 'Was liegt über dem obersten Geschoss?', dach_gedaemmt: 'Ist das Dach schon gedämmt?', dach_daemmung_cm: 'Wie dick ist die vorhandene Dämmung im Dach?',
  ogd_gedaemmt: 'Ist die oberste Geschossdecke schon gedämmt?', ogd_daemmung_cm: 'Wie dick ist die vorhandene Dämmung der obersten Decke?', unter_eg: 'Was liegt unter dem Erdgeschoss?', dachaufbau: 'Was liegt zwischen den Sparren?', oberste_decke: 'Woraus ist die oberste Geschossdecke?', kellerdecke: 'Woraus ist die Kellerdecke?', kd_gedaemmt: 'Ist die Kellerdecke schon gedämmt?',
  kd_daemmung_cm: 'Wie dick ist die vorhandene Dämmung der Kellerdecke?', nachbarn: 'Wie viele Nachbarhäuser sind direkt angebaut?', drempel_m: 'Wie hoch ist die Wand unter der Dachschräge (Drempel)?', dachneigung: 'Wie steil ist das Dach?', heizung: 'Womit wird heute geheizt?',
  lueftung: 'Gibt es eine Lüftungsanlage?', solarthermie: 'Gibt es eine Solarthermie?', photovoltaik: 'Gibt es eine Photovoltaikanlage?' };
export const MASS: Record<Zweck, { bei: string; folge: (n: number) => string }> = { kosten: { bei: 'bei den Kosten', folge: (n) => `rund ${euro0(gerundet(n))}` }, waerme: { bei: 'beim Wärmeverlust der Hülle', folge: (n) => `rund ${zahlFest(n)} W/K` }, tage: { bei: 'bei der Dauer', folge: (n) => `rund ${zahlFest(Math.ceil(n))} Arbeitstage` } };

export function Rueckfragen({ w, e }: { w: WissenRechnung; e: () => Durchstich }) {
  const { gebaeude, zwecke, vorOrt, antwortBeleg: beleg, gespeichert, belege } = w, projekt = () => String(gebaeude()?.werte.projekt ?? '');
  // was geplant und noch nicht entschieden ist (ein Anbau), ist keine Rückfrage an den Bestand
  const rang = createMemo(() => rangliste(e(), massVon(zwecke())).filter((f) => !f.eigenschaft.startsWith('ziel_')));
  const offen = createMemo(() => zuFragen(rang(), e().offen, uebersprungen())), jetzt = () => offen()[0];
  const weg = createMemo(() => uebergangen(e().offen, uebersprungen())), spaeter = createMemo(() => rang().filter((f) => weg().has(f.name) && f.anteil >= GRENZE)), wenig = createMemo(() => rang().filter((f) => f.anteil < GRENZE && !offen().includes(f)));
  const klaert = (f: Rangfrage) => f.je.filter((x) => x.anteil >= 0.005).map((x) => `${zahlFest(x.anteil * 100)} % der Unsicherheit ${MASS[x.mass].bei}`).join(' und ');
  // was im Plan dazu steht – und was die KI daraus liest (nur ein Vorschlag: Er hebt eine Antwort hervor)
  const imPlan = (f: Rangfrage) => (WAND_IM_PLAN.includes(f.eigenschaft) ? w.aussagen()?.wandImPlan : DACH_IM_PLAN.includes(f.eigenschaft) ? w.aussagen()?.dachImPlan : null) ?? [];
  const [vorschlag, setVorschlag] = createSignal<{ frage: string; wert: Wert | null; text: string } | null>(null), [fragt, setFragt] = createSignal(false);
  const deuten = async (f: Rangfrage) => {
    setFragt(true);
    const m = f.moeglich.slice(0, 10), j = await kiFragenJson<{ nr?: unknown; p?: unknown; grund?: unknown }>('material_deuten', materialFrage(FRAGE[f.eigenschaft] ?? NAME[f.eigenschaft] ?? f.eigenschaft, String(w.baujahr()), imPlan(f).map((x) => x.text), m.map((x) => wertText(f.eigenschaft, x.wert))), { projekt: projekt() });
    setFragt(false); if (!j) return;
    const x = m[Number(j.nr) - 1], grund = String(j.grund ?? '').slice(0, 200);
    setVorschlag({ frage: f.name, wert: x?.wert ?? null, text: x ? `${wertText(f.eigenschaft, x.wert)} (${zahlFest(Math.min(1, Math.max(0, Number(j.p) || 0)) * 100)} %)${grund ? ` – ${grund}` : ''}` : `Dazu sagt der Plan nichts${grund ? ` – ${grund}` : ''}` });
  };
  const dazu = (f: Rangfrage) => { const v = vorschlag(); return v?.frage === f.name ? v : null; };
  const antworten = (f: Rangfrage, wert: Wert) => vorOrt(f.eigenschaft, `${NAME[f.eigenschaft] ?? f.eigenschaft} setzen`, typeof wert === 'number' ? EINHEIT[f.eigenschaft] ?? '' : undefined)(wert as string | number);
  const weissNicht = (f: Rangfrage) => setUebersprungen((s) => new Set([...s, f.name]));
  const zeile = (f: Rangfrage) => <p class="gw-zeile"><b>{NAME[f.eigenschaft] ?? f.eigenschaft}</b> <span class="klein-text">{klaert(f) ? `klärt ${klaert(f)}` : 'davon hängt ab, was danach gefragt wird'}</span></p>;
  // was jemand gesagt hat oder festgestellt ist – mit seinem Beleg, ohne die Annahmen der Bibliotheken
  const gesagt = createMemo(() => gespeichert().filter((z) => z.werte.zustand === 'bestand').map((z) => { const b = belege().get(String(z.werte.beleg ?? '')), eig = String(z.werte.eigenschaft); return { eig, text: wertText(eig, (z.werte.zahl != null ? Number(z.werte.zahl) : String(z.werte.wort ?? ''))), stufe: b?.stufe ?? 'D', quelle: b?.quelle ?? '' }; }).concat(w.planSagt().map((x) => ({ eig: x.eigenschaft, text: wertText(x.eigenschaft, x.wert), stufe: x.stufe, quelle: x.quelle }))));
  // Die Dachform entscheidet über Dachfläche und Giebel. Eine Häufigkeit dafür gibt es nicht, also ordnet keine Rechnung sie ein: Sie kommt zuerst, sobald feststeht, dass das Dach geneigt ist – außer das alte Dach geht mit einer Aufstockung weg
  const DACHFORM = 'bestand.dachform', geneigt = () => ['ausgebaut', 'kalt'].includes(w.dachOben()) && !w.dachformGesagt() && !!e().bauteile.length && !w.dachAusPlan() && !w.aufstockung();
  const nachForm = () => geneigt() && !uebersprungen().has(DACHFORM), formUnbekannt = () => geneigt() && uebersprungen().has(DACHFORM);
  const danach = () => offen().slice(nachForm() ? 0 : 1);
  const Woher = () => <p class="gw-zeile klein-text">Woher weißt du das? <Show when={beleg()} fallback={<><span class="still-text">Das fragt das Bauportal bei der ersten Antwort.</span> <button type="button" class="verweis-knopf" onClick={() => belegWaehlen(projekt())}>jetzt wählen</button></>}>{(b) => <><span class={`belegstufe stufe-${b().stufe.toLowerCase()}`}>{b().stufe}</span> {b().quelle} <button type="button" class="verweis-knopf" onClick={() => belegWaehlen(projekt())}>ändern</button></>}</Show></p>;
  return <>
    <Show when={nachForm()}><section class="gw-kasten as-frage" aria-label="Rückfrage"><p class="still-text klein-text as-frage-kopf">Zuerst das – daran hängen Dachfläche und Giebel</p><h4>Welche Form hat das Dach?</h4>
      <div class="as-antworten"><For each={['sattel', 'walm', 'pult']}>{(f) => <button type="button" class="as-antwort" onClick={() => vorOrt('dachform', 'Dachform setzen')(f)}><b>{wertText('dachform', f)}</b></button>}</For>
        <button type="button" class="as-antwort still" onClick={() => setUebersprungen((s) => new Set([...s, DACHFORM]))}><b>weiß ich nicht</b><small>bleibt offen, gerechnet wird mit einem Satteldach</small></button></div><Woher /></section></Show>
    <Show when={!nachForm()}><Show when={jetzt()} keyed fallback={<section class="gw-kasten"><h4>Keine Rückfrage mehr, die sich lohnt</h4>
      <p class="still-text">{rang().some((f) => f.anteil > 0) || spaeter().length ? `Was noch offen ist, klärt jeweils weniger als ${zahlFest(GRENZE * 100)} % der Unsicherheit${spaeter().length ? ' – oder du weißt es nicht' : ''}.` : massVon(zwecke()).includes('waerme') ? 'Alles, was für dieses Ergebnis zählt, ist gesagt.' : e().kosten?.mitte ? 'Was am Haus noch offen ist, ändert an diesem Ergebnis nichts.' : 'Noch ist nichts geplant – ohne Ziel kostet es nichts, und keine Angabe ändert etwas. Ein Ziel steht in Schritt 3.'} Genauer wird es jetzt am ehesten mit einem Plan: Er ersetzt die geschätzten Flächen.</p></section>}>{(f) =>
      <section class="gw-kasten as-frage" aria-label="Rückfrage">
        <p class="still-text klein-text as-frage-kopf">{offen().some((x) => x.anteil > f.anteil) ? 'Zuerst das – daran hängen die nächsten Fragen' : 'Bringt gerade am meisten'}{offen().length > 1 ? ` · danach noch ${offen().length - 1}` : ''}</p>
        <h4>{FRAGE[f.eigenschaft] ?? `${NAME[f.eigenschaft] ?? f.eigenschaft}?`}</h4>
        <Show when={imPlan(f).length}><p class="gw-zeile klein-text as-im-plan">Im Plan steht: <For each={imPlan(f).slice(0, 3)}>{(x, i) => <>{i() ? '; ' : ''}<b>{x.text}</b> <span class="still-text">({x.waende.slice(0, 3).join(', ')}{x.waende.length > 3 ? ` und ${x.waende.length - 3} weitere` : ''})</span></>}</For>
          {' '}<Show when={kiAn(projekt())}><button type="button" class="knopf klein" disabled={fragt()} onClick={() => void deuten(f)}>{fragt() ? 'Die KI liest …' : '✨ Was ist gemeint?'}</button></Show></p></Show>
        <Show when={dazu(f)}>{(v) => <p class="gw-zeile klein-text" role="status">Vorschlag der KI: {v().text}{v().wert != null ? ' – gilt erst, wenn du die Antwort anklickst.' : ''}</p>}</Show>
        <div class="as-antworten"><For each={f.moeglich.slice(0, 10)}>{(m) => <button type="button" class="as-antwort" classList={{ vorgeschlagen: dazu(f)?.wert === m.wert }} onClick={() => antworten(f, m.wert)}>
          <b>{wertText(f.eigenschaft, m.wert)}</b><span>{zahlFest(m.gewicht * 100)} %</span><small>{f.je.flatMap((x) => { const y = x.anteil >= 0.005 ? x.folgen.find((z) => z.wert === m.wert) : undefined; return y ? [`→ ${MASS[x.mass].folge(y.mittel)}`] : []; }).join(' · ')}</small></button>}</For>
          <button type="button" class="as-antwort still" onClick={() => weissNicht(f)}><b>weiß ich nicht</b><small>bleibt offen, gerechnet wird mit allen Möglichkeiten</small></button></div>
        <Woher />
        <Show when={!NICHT_UEBLICH.has(f.eigenschaft)}><Ueblich w={w} projekt={projekt()} frage={FRAGE[f.eigenschaft] ?? NAME[f.eigenschaft] ?? f.eigenschaft} antworten={f.moeglich.slice(0, 10).map((m) => wertText(f.eigenschaft, m.wert))} /></Show>
        <p class="still-text klein-text">Klärt {klaert(f)}. Etwas anderes als hier steht? Unten unter „Weitere Angaben“. Quelle der Häufigkeiten: {f.quelle}</p>
      </section>}</Show></Show>
    <Show when={danach().length || spaeter().length || formUnbekannt() || wenig().length}><section class="gw-kasten"><h4>{danach().length ? 'Was danach kommt' : 'Was offen bleibt'}</h4>
      <For each={danach()}>{zeile}</For>
      <Show when={spaeter().length || formUnbekannt()}><p class="gw-zeile still-text klein-text">Weißt du nicht: {[...(formUnbekannt() ? ['Dachform'] : []), ...spaeter().map((f) => NAME[f.eigenschaft] ?? f.eigenschaft)].join(', ')} <button type="button" class="verweis-knopf" onClick={() => setUebersprungen(new Set<string>())}>noch einmal fragen</button></p></Show>
      <Show when={wenig().length}><p class="gw-zeile still-text klein-text">Bringt weniger als {zahlFest(GRENZE * 100)} %: {wenig().map((f) => NAME[f.eigenschaft] ?? f.eigenschaft).join(', ')}</p></Show>
      <p class="still-text klein-text">Der Anteil sagt, wie viel der Streuung des Ergebnisses im Mittel wegfällt, wenn die Angabe bekannt ist (gemessen an der Varianz). Gemeint ist nur, was am Gebäude offen ist – die Preisstreuung am Markt bleibt bis zur Vergabe. Die Grenze von {zahlFest(GRENZE * 100)} % ist gesetzt, nicht belegt.</p>
    </section></Show>
    <Show when={gesagt().length}><section class="gw-kasten"><h4>Schon gesagt</h4>
      <p class="gw-zeile klein-text"><For each={gesagt()}>{(x, i) => <span title={x.quelle}>{i() ? ' · ' : ''}{(NAME[x.eig] ?? x.eig).replace(/\?$/, '')}: <b>{x.text}</b> <span class={`belegstufe stufe-${x.stufe.toLowerCase()}`}>{x.stufe}</span></span>}</For></p>
      <p class="still-text klein-text">Ändern: unter „Weitere Angaben“ – oder mit „Zurück“ oben links die letzte Antwort zurücknehmen.</p></section></Show>
  </>;
}
