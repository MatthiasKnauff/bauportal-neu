// Assistent für den Neubau (Entwurf „Neubau: derselbe Assistent, andere Fragen“, entschieden 24.12.2026): Was gebaut werden soll, sagen Gebäudeart, Flächenprogramm
// und Geschosse. Danach ist nichts unbekannt, sondern manches noch nicht entschieden: Statt Rückfragen stehen Entscheidungen da, zuerst die, die am meisten
// ändern, jede mit ihren Folgen. Bis dahin rechnet das Bauportal mit allen üblichen Wegen des Bauteil-Baukastens (Stufe D). Rechnung: module/gebaeudewissen/neubau.ts.
import { For, Index, Show, createMemo, createSignal } from 'solid-js';
import { euro0, zahlBis } from '../../kern/werttext';
import type { Wert as Feldwert } from '../../kern/modell';
import { optionText, standardWahl } from '../../module/gebaeudemodell/baukasten';
import { STUFE, type Wert } from '../../module/gebaeudewissen/aussagen';
import { QUELLE_FLAECHEN } from '../../module/gebaeudewissen/flaechen';
import { GRENZE, massVon, rangliste, type Rangfrage } from '../../module/gebaeudewissen/fragen';
import { innenwandKennwert } from '../../module/gebaeudewissen/haeufigkeiten';
import { LEUTE } from '../../module/bauzeitenplan/arbeiten';
import { NAME, WERT } from '../../module/gebaeudewissen/namen';
import { ABSCHALTBAR } from '../../module/gebaeudewissen/anbau';
import { NEUTEILE, RICHTWERTE, WOHNBAU, fehltImNeubau, koerperArt, neuEigenschaft, ohneNeubaukosten, programmFlaeche, programmLesen, schichtenEigenschaft, type Bereich, type Neubaustueck, type Programmzeile } from '../../module/gebaeudewissen/neubau';
import { spanneAmMarkt } from '../../module/gebaeudewissen/preisstreuung';
import type { Bauteilbild, Durchstich } from '../../module/gebaeudewissen/wand';
import { Dialog } from '../baukasten/dialog';
import { SchichtWahl } from '../baukastenwahl';
import { appOeffnen } from '../sprung';
import { darf } from '../unterbau/api';
import { Erklaerung } from './erklaerung';
import { MASS, gerundet } from './fragen';
import { Huelltafel, OHNE_QUERSCHNITT, mitQuerschnitt, wegeUWert } from './huelle';
import { anbauLesen } from '../../module/gebaeudewissen/anbau';
import { eigeneZeilen } from '../../module/gebaeudewissen/haus';
import { spanne, type Ort, type WissenRechnung } from './rechnung';
import { WeiterDamit } from './weiter';
import { positiveZahl } from '../../kern/modell';

const lies = (t: string): number => positiveZahl(t) ?? 0;
const ENTSCHEIDUNG = { zustand: 'ziel', stufe: 'B', methode: 'entscheidung', quelle: 'Entscheidung' } as const;

// ---------- Schritt 1: das Flächenprogramm ----------
interface Eingabezeile { was: string; zimmer: string; anzahl: string; flaeche: string }
const leer = (art: string): Eingabezeile => ({ was: art === 'efh' ? 'Haus' : art === 'mfh' ? 'Wohnung' : '', zimmer: '', anzahl: '1', flaeche: '' });
const vorgabe = (z: Programmzeile): Eingabezeile => ({ was: z.was, zimmer: z.zimmer ? zahlBis(z.zimmer, 0) : '', anzahl: zahlBis(z.anzahl, 0), flaeche: zahlBis(z.flaeche, 1) });
/** Was im Neubau-Formular steht – die Gebäudeart kommt von außen (dieselben Knöpfe wie beim Bestand). */
export function programmEingabe(werte: () => Record<string, unknown> | undefined, art: () => string) {
  const [zeilen, setZeilen] = createSignal<Eingabezeile[]>((() => { const l = programmLesen(werte()?.programm).map(vorgabe); return l.length ? l : [leer(art())]; })());
  const [nachbarn, setNachbarn] = createSignal(String(werte()?.nachbarn ?? '') || 'frei');
  const programm = (): Programmzeile[] => zeilen().map((z) => ({ was: z.was.trim() || (WOHNBAU.includes(art()) ? 'Wohnung' : 'Nutzfläche'), zimmer: Math.round(lies(z.zimmer)), anzahl: Math.round(lies(z.anzahl)), flaeche: lies(z.flaeche) })).filter((z) => z.anzahl > 0 && z.flaeche > 0);
  const wohnen = () => WOHNBAU.includes(art());
  return { zeilen, setZeilen, nachbarn, setNachbarn, programm, wohnen,
    fehlt: () => (programm().length ? [] : ['Flächenprogramm (Anzahl und m²)']),
    werte: (): Record<string, Feldwert> => ({ massnahme: 'neubau', programm: JSON.stringify(programm()), wohnflaeche: programmFlaeche(programm()), grundflaeche: null, bgf: null, ...(wohnen() ? { einheiten: programm().reduce((s, z) => s + z.anzahl, 0), nachbarn: nachbarn() } : {}) }) };
}
export type Programmeingabe = ReturnType<typeof programmEingabe>;
export function Flaechenprogramm({ e, art }: { e: Programmeingabe; art: () => string }) {
  const setze = (i: number, feld: keyof Eingabezeile, t: string) => e.setZeilen((l) => l.map((z, j) => (j === i ? { ...z, [feld]: t } : z)));
  const feld = (z: () => Eingabezeile, i: number, name: keyof Eingabezeile, titel: string) => <input type="text" aria-label={`${titel}, Zeile ${i + 1}`} inputmode={name === 'was' ? 'text' : 'decimal'} value={z()[name]} onChange={(ev) => setze(i, name, ev.currentTarget.value)} />;
  return <>
    <h4 class="as-zwischen">Flächenprogramm <span class="still-text klein-text">was du brauchst, nicht wie es geschnitten ist</span></h4>
    <table class="tabelle nr-tabelle as-programm"><thead><tr><th scope="col"><span>Nutzung</span></th><Show when={e.wohnen()}><th scope="col" class="zahl"><span>Zimmer</span></th></Show><th scope="col" class="zahl"><span>Anzahl</span></th><th scope="col" class="zahl"><span>m² je Einheit</span></th><th scope="col" class="zahl"><span>m²</span></th><th scope="col"><span class="nur-vorlesen">Zeile entfernen</span></th></tr></thead>
      <tbody><Index each={e.zeilen()}>{(z, i) => <tr><td>{feld(z, i, 'was', 'Nutzung')}</td><Show when={e.wohnen()}><td class="zahl">{feld(z, i, 'zimmer', 'Zimmer')}</td></Show><td class="zahl">{feld(z, i, 'anzahl', 'Anzahl')}</td><td class="zahl">{feld(z, i, 'flaeche', 'm² je Einheit')}</td>
        <td class="zahl">{zahlBis(lies(z().anzahl) * lies(z().flaeche), 1)}</td><td><Show when={e.zeilen().length > 1}><button type="button" class="knopf klein" aria-label={`Zeile ${i + 1} entfernen`} onClick={() => e.setZeilen((l) => l.filter((_, j) => j !== i))}>–</button></Show></td></tr>}</Index></tbody>
      <tfoot><tr><td>Zusammen</td><Show when={e.wohnen()}><td /></Show><td class="zahl">{e.programm().reduce((s, x) => s + x.anzahl, 0)}</td><td /><td class="zahl"><b>{zahlBis(programmFlaeche(e.programm()), 1)}</b></td><td /></tr></tfoot></table>
    <button type="button" class="knopf klein" onClick={() => e.setZeilen((l) => [...l, leer(art())])}>+ Zeile</button>
    <Show when={e.wohnen()}><div class="fb-zeile"><span class="fb-titel">Direkt angebaut</span><div class="wahl-chips" role="radiogroup" aria-label="Nachbarhäuser">
      <For each={[['frei', 'freistehend'], ['eins', 'ein Nachbarhaus'], ['zwei', 'zwei Nachbarhäuser']] as const}>{([w, t]) => <button type="button" role="radio" aria-checked={e.nachbarn() === w} classList={{ aktiv: e.nachbarn() === w }} onClick={() => e.setNachbarn(w)}>{t}</button>}</For></div></div></Show>
  </>;
}

// ---------- Schritt 2: das Haus ----------
const teilVon = (b: Bauteilbild) => NEUTEILE[anbauLesen(b.element.slice(4)).name as keyof typeof NEUTEILE];
const preisVon = (b: Bauteilbild) => b.teile.reduce((s, t) => s + t.menge * t.preis.mittel, 0);
const EINHEIT: Record<string, string> = { St: 'Stück' };
/** Die Menge eines Teils: jeder Körper einmal, der von derselben Art ist wie der erste – der Fußboden im Erdgeschoss und der in den Geschossen darüber (zwei
 *  Vorlagen) zusammen, die Decke mit ihrem Putz nur einmal, die Heizflächen neben dem Fußboden nicht dazu. */
const mengeVon = (st: Neubaustueck[]) => { const x = st[0]; if (!x) return ''; const art = (k: string | null | undefined) => (k ? koerperArt(k).art : ''), je = new Map<string | null, number>();
  for (const s of st) if (s.einheit === x.einheit) { const da = new Set(je.keys()); for (const y of s.mengen) if (art(y.koerper) === art(x.mengen[0]?.koerper) && !da.has(y.koerper)) je.set(y.koerper, (je.get(y.koerper) ?? 0) + y.menge); }
  const m = [...je.values()].reduce((s, y) => s + y, 0); return `${zahlBis(m, m < 10 && m % 1 ? 1 : 0)} ${EINHEIT[x.einheit] ?? x.einheit}`; };
const BEREICHE: Bereich[] = ['Baustelle', 'Rohbau', 'Hülle', 'Ausbau', 'Technik'];

/** Die Teile, die gebaut werden, nach Bereichen: Menge, Weg, was noch nicht entschieden ist, Kosten – und ihre Schichten zum Wählen. */
/** Ein Neubau, der kein Wohnhaus ist: warum hier keine Kosten stehen, und wo es welche gibt. */
export const KeineNeubaukosten = () => <section class="gw-kasten" role="note"><h4>Für diese Gebäudeart gibt es hier keine Kosten</h4>
  <p class="gw-zeile">Der Assistent kennt im Neubau nur Ein- und Mehrfamilienhäuser. Tragwerk, Hülle und Technik sind hier nach dem Muster eines Wohnhauses angelegt und passen nicht zu Büro, Laden, Halle oder Schule. Größe und Geschosse folgen deinen Angaben, die Bauteile sind nur ein Platzhalter.</p>
  <p class="gw-zeile">Eine erste Zahl geben die Kennwerte in der App Kosten (NHK 2010, je m² Brutto-Grundfläche). Genauer wird es mit einem eingelesenen Plan und eigenen Aufbauten. <button type="button" class="knopf klein" onClick={() => appOeffnen('baukosten', 'kennwerte')}>Kennwerte öffnen</button></p></section>;
export function Teiltafel({ w, teile, sagen }: { w: WissenRechnung; teile: () => Bauteilbild[]; sagen?: Schichtsagen }) {
  const betrag = (n: number) => (ohneNeubaukosten(w.gebaeude()?.werte) ? '–' : euro0(gerundet(n)));
  const [auf, setAuf] = createSignal<Bauteilbild | null>(null);
  return <>
    <table class="tabelle nr-tabelle as-haus as-karten"><colgroup><col style={{ width: '26%' }} /><col style={{ width: '14%' }} /><col /><col style={{ width: '16%' }} /></colgroup>
      <thead><tr><th scope="col"><span>Teil</span></th><th scope="col" class="zahl"><span>Menge</span></th><th scope="col"><span>Wie es gebaut wird</span></th><th scope="col" class="zahl"><span>Kosten netto</span></th></tr></thead>
      <For each={BEREICHE}>{(bereich) => { const l = () => teile().filter((b) => teilVon(b)?.bereich === bereich); return <Show when={l().length}><tbody><tr class="as-bereich"><th scope="rowgroup" colSpan={3}>{bereich}</th><td class="zahl">{betrag(l().reduce((s, b) => s + preisVon(b), 0))}</td></tr>
        <For each={l()}>{(b) => <tr><td>{teilVon(b)?.name ?? b.name}</td><td class="zahl as-menge">{mengeVon(b.neu!.stuecke)}</td><td classList={{ 'as-offen': b.neu!.offen.length > 0 }}>{b.neu!.stuecke.map((s) => s.name).join(' · ') || (ABSCHALTBAR.some((x) => b.element.startsWith(`neu.${x}@`)) ? 'zählt nicht mit' : 'keine Anlage')}{' '}
          <Show when={b.neu!.stufe}>{(s) => <Show when={s() !== 'B'} fallback={<span class="still-text klein-text">festgelegt</span>}><span class={`belegstufe stufe-${s().toLowerCase()}`} title={`${s()} – ${STUFE[s()]}`}>{s()}</span></Show>}</Show>{b.neu!.offen.length ? ' noch nicht entschieden' : ''}
          <Show when={b.neu!.stuecke.length}>{' '}<button type="button" class="verweis-knopf klein-text" onClick={() => setAuf(b)}>Schichten</button></Show></td><td class="zahl">{betrag(preisVon(b))}</td></tr>}</For></tbody></Show>; }}</For></table>
    <Show when={auf()} keyed>{(b) => <Schichten w={w} b={b} onZu={() => setAuf(null)} {...(sagen ? { sagen } : {})} />}</Show></>;
}
export function NeubauHaus({ w, e }: { w: WissenRechnung; e: () => Durchstich }) {
  const teile = createMemo(() => e().bauteile.filter((b) => b.neu)), geschosse = () => w.aussagen()?.geschosse ?? [], offen = () => e().offen.length;
  const gestalt = () => [['dach_oben', 'Dach'], ['unter_eg', 'Keller']].filter(([eig]) => e().offen.some((o) => o.name.endsWith(`.${eig}`))).map(([, t]) => t);
  return <><Show when={ohneNeubaukosten(w.gebaeude()?.werte)}><KeineNeubaukosten /></Show><section class="gw-kasten"><h4>Das Haus, wie es bisher dasteht</h4>
    <p class="still-text klein-text">{geschosse().map((x) => `${x.name} ${zahlBis(x.flaeche, 0)} m²`).join(' · ')}. Der Baukörper folgt aus Flächenprogramm und Geschossen, die Bauteile aus den Vorlagen des Bauteil-Baukastens. Grau ist noch nicht entschieden: Gezeigt wird der erste übliche Weg, gerechnet mit allen{gestalt().length ? ` – auch ${gestalt().join(' und ')} ${gestalt().length > 1 ? 'sind' : 'ist'} noch offen` : ''}.</p>
    <Teiltafel w={w} teile={teile} />
    <Show when={w.aussagen()?.ausgelassen?.length}><p class="gw-warn klein-text">Schon als eigene Bauteile im Gebäudemodell: {w.aussagen()!.ausgelassen!.join(', ')} – der Assistent stellt sie nicht noch einmal daneben und rechnet sie hier nicht mit.</p></Show>
    <p class="still-text klein-text">{offen() ? `${offen()} ${offen() === 1 ? 'Entscheidung ist' : 'Entscheidungen sind'} offen. ` : 'Alles ist entschieden. '}Diese Bauteile stehen schon im Gebäudemodell – jede Entscheidung führt sie nach. <button type="button" class="verweis-knopf" onClick={() => appOeffnen('gebaeudemodell', 'bauteile')}>Bauteile ansehen</button> · <button type="button" class="verweis-knopf" onClick={() => appOeffnen('gebaeudemodell', 'modell3d')}>in 3D ansehen</button></p>
  </section></>;
}

/** Je Schicht eine andere Option der Vorlage wählen (Baustein „SchichtWahl“) – gespeichert als Entscheidung je Vorlage; sie gilt überall, wo die Vorlage am Haus vorkommt.
 *  `sagen`: Im Bestand gilt sie für den Bereich, an dem gearbeitet wird (Wohnung, Geschoss, ganzes Haus, Anbau). */
export interface Schichtsagen { eigenschaft: (vorlage: string) => string; gesagt: (vorlage: string) => boolean; an?: Ort; text: string }
export function Schichten({ w, b, onZu, sagen }: { w: WissenRechnung; b: Bauteilbild; onZu: () => void; sagen?: Schichtsagen }) {
  // eine Vorlage, die zweimal mit verschiedenen Teilen vorkommt (WC und Waschbecken), hat ihre Teile schon – sie steht nicht zur Wahl
  const vorlagen = w.preise()?.vorlagen?.bau ?? {}, stuecke = b.neu!.stuecke.filter((s, _i, l) => l.filter((x) => x.vorlage === s.vorlage).length === 1);
  const eigenschaft = sagen?.eigenschaft ?? schichtenEigenschaft, wie = { ...ENTSCHEIDUNG, ...(sagen?.an ? { an: sagen.an } : {}) }, gesagt = (v: string) => (sagen ? sagen.gesagt(v) : !!w.eigene(schichtenEigenschaft(v)));
  // was gerade gilt: der Text je Schicht, wie ihn die Rechnung genommen hat (die Größe eines Geräts hängt am Haus)
  const jetzt = (s: Neubaustueck): number[] => { const d = vorlagen[s.vorlage]!.daten, ueblich = standardWahl(d); return d.schichten.map((x, i) => { const da = s.schichten.find((l) => l.name === x.name), j = da ? x.optionen.findIndex((o) => optionText(o) === da.text) : x.optionen.findIndex((o) => !o.teile.length); return j >= 0 ? j : ueblich[i]!; }); };
  const anfang = stuecke.map(jetzt), [wahl, setWahl] = createSignal(anfang);
  const anders = (i: number) => wahl()[i]!.some((x, j) => x !== anfang[i]![j]);
  const ok = () => { stuecke.forEach((s, i) => { if (anders(i)) w.setze(eigenschaft(s.vorlage), wahl()[i]!.map((j, n) => vorlagen[s.vorlage]!.daten.schichten[n]!.optionen[j]!.k).join('|'), { ...wie, titel: `Schichten wählen: ${s.name}` }); }); onZu(); };
  const zurueck = (s: Neubaustueck) => { w.setze(eigenschaft(s.vorlage), '', { ...wie, titel: `Übliche Schichten: ${s.name}` }); onZu(); };
  return <Dialog titel={`${b.name}: Schichten`} breit onAbbrechen={onZu} geaendert={() => stuecke.some((_, i) => anders(i))}
    knoepfe={<><button type="button" class="knopf" onClick={onZu}>Abbrechen</button><button type="button" class="knopf haupt" onClick={ok}>OK</button></>}>
    <For each={stuecke.filter((s) => vorlagen[s.vorlage]?.daten.schichten.length)}>{(s) => { const i = stuecke.indexOf(s); return <section class="gw-zeile"><h4>{s.name} <Show when={gesagt(s.vorlage)}><button type="button" class="verweis-knopf klein-text" onClick={() => zurueck(s)}>zurück zu den üblichen</button></Show></h4>
      <SchichtWahl daten={vorlagen[s.vorlage]!.daten} wahl={wahl()[i]!} einheit={s.einheit} onWahl={(x) => setWahl((l) => l.map((y, j) => (j === i ? x : y)))} /></section>; }}</For>
    <p class="still-text klein-text">Vorgewählt ist die übliche Option des Baukastens, bei Geräten die nach der Größe des Hauses. {sagen?.text ?? 'Die Wahl gilt überall am Haus, wo diese Vorlage vorkommt.'}</p>
  </Dialog>;
}

// ---------- Schritt 4: Entscheidungen statt Rückfragen ----------
const FRAGE: Record<string, string> = { dach_oben: 'Was kommt über das oberste volle Geschoss?', unter_eg: 'Mit Keller oder ohne?', [neuEigenschaft('aussenwand')]: 'Wie werden die Außenwände gebaut?', [neuEigenschaft('fenster')]: 'Woraus sind die Fenster?', [neuEigenschaft('innenwand')]: 'Wie werden die Innenwände gebaut?',
  [neuEigenschaft('decke')]: 'Wie werden die Decken gebaut?', [neuEigenschaft('kellerwand')]: 'Wie werden die Kellerwände gebaut?', [neuEigenschaft('flachdach')]: 'Wie wird das Flachdach gebaut?', [neuEigenschaft('dachtragwerk')]: 'Welcher Dachstuhl?', [neuEigenschaft('dachdeckung')]: 'Womit wird das Dach gedeckt?',
  [neuEigenschaft('treppe')]: 'Woraus ist die Treppe?', [neuEigenschaft('waermeverteilung')]: 'Fußbodenheizung oder Heizkörper?', [neuEigenschaft('boden')]: 'Welcher Fußboden?', [neuEigenschaft('heizung')]: 'Womit wird geheizt?', [neuEigenschaft('lueftung')]: 'Lüftungsanlage oder Fensterlüftung?' };
const GESTALT = ['dach_oben', 'unter_eg'], IN_WORTEN: Record<string, string> = { ausgebaut: 'geneigtes Dach mit ausgebautem Dachgeschoss', kalt: 'geneigtes Dach, unbeheizter Dachraum', nichts: 'Flachdach', kein_keller: 'ohne Keller, auf Bodenplatte', keller_kalt: 'mit Keller, unbeheizt', ohne: 'zählt nicht mit' };

export function Entscheidungen({ w, e }: { w: WissenRechnung; e: () => Durchstich }) {
  // ohne Querschnitte im Baukasten gibt es keinen Wärmeverlust: Dann wird nach Kosten und Dauer gereiht
  const rechnetWaerme = createMemo(() => mitQuerschnitt(e().neuhuelle(w.neubau() ? null : w.anbauten()[0]?.id ?? null)));
  const masse = createMemo(() => { const m = massVon(w.zwecke()).filter((x) => x !== 'waerme' || (w.neubau() && rechnetWaerme())); return m.length ? m : ['kosten' as const]; });
  const rang = createMemo(() => rangliste(e(), masse()).map((f) => ({ ...f, eigenschaft: f.eigenschaft.replace(/^ziel_/, '') })).filter((f) => w.neubau() || f.eigenschaft.startsWith('neu_'))), viel = () => rang().filter((f) => f.anteil >= GRENZE), wenig = () => rang().filter((f) => f.anteil < GRENZE);
  /** Wie ein Weg heißt: aus seiner Vorlage – über alle Fälle gesucht, mit und ohne Keller. */
  const wegName = createMemo(() => new Map(w.elemente().flatMap((x) => (x.neu ? x.neu.teil.wege.map((y, i): [string, string] => [`${neuEigenschaft(x.neu!.teil.teil)}\u0000${y.wert}`, x.neu!.titel[i]!]) : []))));
  const text = (eig: string, wert: Wert) => wegName().get(`${eig}\u0000${wert}`) ?? IN_WORTEN[String(wert)] ?? WERT[String(wert)] ?? String(wert), name = (eig: string) => { const x = anbauLesen(eig), an = x.teil && w.anbauten().find((t) => t.id === x.teil); return `${{ dach_oben: 'Dach', unter_eg: 'Keller' }[x.name] ?? NAME[x.name] ?? x.name}${an ? ` · ${an.name}` : ''}`; };
  /** Eine Entscheidung zu einem Anbau hängt an ihm, eine zum Neubau am Gebäude. */
  const setze = (eig: string, wert: string, titel: string) => { const x = anbauLesen(eig); w.setze(x.name, wert, { ...ENTSCHEIDUNG, titel, ...(x.teil ? { an: { art: 'gebaeudeteil', id: x.teil } } : {}) }); };
  const waehle = (eig: string, wert: Wert) => setze(eig, String(wert), `${name(eig)}: ${text(eig, wert)}`), darfs = () => darf('bauteil', 'schreiben');
  const gesagt = (zeilen: { werte: Record<string, unknown> }[], an = '') => zeilen.filter((z) => z.werte.zustand === 'ziel' && ((w.neubau() && GESTALT.includes(String(z.werte.eigenschaft))) || (String(z.werte.eigenschaft) in NAME && String(z.werte.eigenschaft).startsWith('neu_')))).map((z) => ({ eig: `${String(z.werte.eigenschaft)}${an}`, wert: String(z.werte.wort) }));
  const entschieden = createMemo(() => [...gesagt(w.gespeichert()), ...w.anbauten().flatMap((t) => gesagt(eigeneZeilen(t.zeilen, w.belege()), `@${t.id}`))]);
  const karte = (f: Rangfrage) => { const k = f.je.find((x) => x.mass === 'kosten') ?? f.je[0]!, tief = Math.min(...k.folgen.map((x) => x.mittel)), dazu = f.je.filter((x) => x !== k && (x.mass !== 'waerme' || Math.max(...x.folgen.map((y) => y.mittel)) - Math.min(...x.folgen.map((y) => y.mittel)) > 0.5));   // was an der Hülle nichts ändert, sagt zum Wärmeverlust nichts
    const uWerte = createMemo(() => (GESTALT.includes(f.eigenschaft) ? new Map<Wert, string>() : wegeUWert(e(), anbauLesen(f.eigenschaft).teil, f.name, f.moeglich.map((m) => m.wert))));
    // in der Reihenfolge des Baukastens – so steht der gezeigte Weg vorn; ein Weg ohne Folge ließ sich nicht rechnen
    return <section class="gw-kasten as-frage" aria-label={`Entscheidung: ${name(f.eigenschaft)}`}>
      <p class="still-text klein-text as-frage-kopf">{f === viel()[0] ? 'Ändert gerade am meisten' : f.anteil < 0.005 ? 'Ändert kaum etwas' : ''}{f.anteil >= 0.005 ? `${f === viel()[0] ? ' · ' : ''}${zahlBis(f.anteil * 100, 0)} % der offenen Spanne` : ''}{GESTALT.includes(f.eigenschaft) ? ' · daran hängen weitere Entscheidungen' : ''}</p>
      <h4>{FRAGE[anbauLesen(f.eigenschaft).name] ?? name(f.eigenschaft)}{anbauLesen(f.eigenschaft).teil ? <span class="still-text klein-text"> {name(f.eigenschaft).split(' · ').at(-1)}</span> : ''}</h4>
      <div class="as-antworten"><For each={f.moeglich}>{(m) => { const folge = k.folgen.find((x) => x.wert === m.wert); return <button type="button" class="as-antwort" disabled={!darfs() || !folge} onClick={() => waehle(f.eigenschaft, m.wert)}>
        <b>{text(f.eigenschaft, m.wert)}</b><span>{folge && k.mass === 'kosten' ? (folge.mittel - tief < 0.5 ? 'am günstigsten' : gerundet(folge.mittel) === gerundet(tief) ? 'etwa gleich' : `+ ${euro0(gerundet(folge.mittel - tief))}`) : ''}</span><small>{folge ? `→ das ganze Haus ${[k, ...dazu].flatMap((x) => { const y = x.folgen.find((z) => z.wert === m.wert); return y ? [`${x.mass === 'waerme' ? 'verliert ' : ''}${MASS[x.mass].folge(y.mittel)}`] : []; }).join(' · ')}` : 'lässt sich an diesem Haus nicht rechnen – der Baukasten hat keine passende Größe'}</small>
        <Show when={folge && uWerte().get(m.wert)}>{(x) => <small>{x()}</small>}</Show></button>; }}</For></div>
    </section>; };
  return <>
    <Show when={rang().length} fallback={<section class="gw-kasten"><h4>Alles entschieden</h4><p class="still-text">Jeder Teil {w.neubau() ? 'des Hauses' : w.aufstockung() ? 'der neuen Geschosse' : 'des Anbaus'} hat seinen Weg. Einzelne Schichten lassen sich in Schritt 2 noch ändern.</p></section>}>
      <For each={viel()}>{karte}</For>
      <Show when={wenig().length}><details class="as-weitere" open={!viel().length}><summary>{wenig().length} weitere {wenig().length === 1 ? 'Entscheidung' : 'Entscheidungen'}, die je unter {zahlBis(GRENZE * 100, 0)} % ändern: {wenig().map((f) => name(f.eigenschaft)).join(', ')}</summary><For each={wenig()}>{karte}</For></details></Show></Show>
    <Show when={entschieden().length}><section class="gw-kasten"><h4>Schon entschieden</h4><For each={entschieden()}>{(x) => <p class="gw-zeile">{name(x.eig)}: <b>{text(x.eig, x.wert)}</b> <span class="still-text klein-text">festgelegt</span> <Show when={darfs()}><button type="button" class="verweis-knopf klein-text" onClick={() => setze(x.eig, '', `${name(x.eig)} wieder offen`)}>wieder öffnen</button></Show></p>}</For></section></Show>
    <p class="still-text klein-text">Die Beträge sind Mittelwerte über alles, was noch offen ist. Alle Wege zählen gleich – wie oft sie gebaut werden, sagt keine Quelle. {rechnetWaerme() ? 'Der Wärmeverlust ist U-Wert mal Fläche aller Bauteile der Hülle, ohne Wärmebrücken und ohne Lüftung.' : OHNE_QUERSCHNITT}</p>
  </>;
}

// ---------- Schritt 5: Ergebnis ----------
const GRUPPE: Record<string, string> = { 310: 'Baugrube, Erdbau', 320: 'Gründung, Unterbau', 330: 'Außenwände', 340: 'Innenwände', 350: 'Decken', 360: 'Dächer', 390: 'Sonstiges, Baustelle', 410: 'Abwasser, Wasser, Gas', 420: 'Wärmeversorgung', 430: 'Lüftung', 440: 'Elektrische Anlagen', 450: 'Kommunikation', 456: 'Melder' };
export function NeubauErgebnis({ w, e }: { w: WissenRechnung; e: () => Durchstich }) {
  const wohnen = () => WOHNBAU.includes(String(w.gebaeude()?.werte.nutzung ?? '')), flaeche = () => programmFlaeche(programmLesen(w.gebaeude()?.werte.programm));
  const je = createMemo(() => { const m = new Map<string, number>(); for (const b of e().bauteile) for (const s of b.neu?.stuecke ?? []) { const kg = `${s.vorlage.slice(0, 2)}0`, alle = s.schichten.flatMap((l) => l.teile);
    m.set(kg, (m.get(kg) ?? 0) + s.mengen.reduce((x, y) => x + (y.leisten?.teile ?? alle).reduce((z, [code, f]) => z + y.menge * f * (w.preise()?.je.get(code)?.mittel ?? 0), 0), 0)); } return [...m].sort(([a], [b]) => a.localeCompare(b)); });
  const summe = () => je().reduce((s, [, x]) => s + x, 0);
  const ausgelassen = () => w.aussagen()?.ausgelassen ?? [];
  return <>
    <section class="gw-kasten"><h4>Ergebnis <span class="still-text klein-text">über alle offenen Entscheidungen · Spanne = 10 bis 90 %</span></h4>
      <div class="gw-zahlen">
        <div><span class="still-text klein-text">Kosten netto</span><b>{e().kostenMarkt ? `${euro0(gerundet(e().kostenMarkt!.von))} bis ${euro0(gerundet(e().kostenMarkt!.bis))}` : '–'}</b><span class="klein-text">mittel {euro0(gerundet(e().kosten?.mitte ?? 0))}</span></div>
        <Show when={!ausgelassen().length}><div><span class="still-text klein-text">je m² {wohnen() ? 'Wohnfläche' : 'Nutzfläche'}</span><b>{e().kosten ? euro0(gerundet(e().kosten!.mitte / flaeche())) : '–'}</b><span class="klein-text">bei {zahlBis(flaeche(), 0)} m²</span></div></Show>
        <div><span class="still-text klein-text">Arbeit ({LEUTE} Leute)</span><b>{spanne(e().tage, (n) => zahlBis(Math.ceil(n), 0))}</b><span class="klein-text">Arbeitstage nacheinander</span></div></div>
      <Show when={ausgelassen().length}><p class="gw-warn klein-text"><b>Das sind nicht die Kosten des ganzen Hauses.</b> Es fehlen: {ausgelassen().join(', ')} – sie stehen als eigene Bauteile im Gebäudemodell (aus dem Plan oder von Hand), der Assistent rechnet sie nicht noch einmal. Ihre Kosten kommen in der App Kosten aus ihren Aufbauten; nennt ein Aufbau noch keine Positionen, wähle unter „Aufbauten“ einen aus dem Baukasten.</p></Show>
      <Show when={!w.preise()?.markt}><p class="gw-warn klein-text">Der Katalog „Streuung der Angebotspreise“ ist auf diesem Server nicht eingespielt (Verwaltung → Updates → Einspielen) – ohne ihn gibt es keine Spanne der Kosten.</p></Show>
      <Show when={e().kosten && w.preise()?.markt}>{(m) => <p class="klein-text gw-zeile"><b>Woher die Spanne kommt:</b> {e().offen.length ? `noch nicht entschieden: ${euro0(gerundet(e().kosten!.von))} bis ${euro0(gerundet(e().kosten!.bis))}` : 'entschieden ist alles'}; Preis am Markt: {spanneAmMarkt(m()).map((f) => euro0(gerundet(e().kosten!.mitte * f))).join(' bis ')} <span class="still-text">– {m().quelle}</span></p>}</Show>
    </section>
    <Erklaerung w={w} e={e} />
    <Show when={e().luecken.length}><p class="gw-warn klein-text">{e().nichtRechenbar > 0 ? 'Nicht jeder Weg ließ sich rechnen, er fehlt in der Spanne: ' : 'Was dem Katalog für dieses Ergebnis fehlt: '}{e().luecken.join('; ')}.</p></Show>
    <Show when={e().ohnePreis.length}><p class="gw-warn klein-text">In der Positionsdatenbank fehlen Nummern, die diese Rechnung braucht: {e().ohnePreis.join(', ')}.</p></Show>
    <section class="gw-kasten"><h4>Kosten nach DIN 276 <span class="still-text klein-text">des gezeigten Hauses, Mittelwerte netto</span></h4>
      <table class="tabelle nr-tabelle as-haus"><thead><tr><th scope="col"><span>Kostengruppe</span></th><th scope="col" class="zahl"><span>Betrag</span></th><th scope="col" class="zahl"><span>Anteil</span></th></tr></thead>
        <tbody><For each={je()}>{([kg, x]) => <tr><td>{kg} {GRUPPE[kg] ?? ''}</td><td class="zahl">{euro0(gerundet(x))}</td><td class="zahl">{zahlBis((x / (summe() || 1)) * 100, 0)} %</td></tr>}</For></tbody>
        <tfoot><tr><td>Zusammen</td><td class="zahl"><b>{euro0(gerundet(summe()))}</b></td><td /></tr></tfoot></table>
      <p class="still-text klein-text">Die Kostenschätzung, die du abgibst, entsteht in der App Kosten – sie liest dieselben Leistungen aus dem Gebäudemodell. <button type="button" class="verweis-knopf" onClick={() => appOeffnen('baukosten')}>Kosten öffnen</button></p></section>
    <section class="gw-kasten"><Huelltafel e={e} /></section>
    <section class="gw-kasten"><h4>Was nicht enthalten ist</h4><p class="gw-zeile">{fehltImNeubau(wohnen()).join(' · ')}. Räume und Grundriss entstehen aus dem Flächenprogramm noch nicht.</p>
      <p class="still-text klein-text">{wohnen() ? `Die Flächen folgen aus dem Flächenprogramm nach ${QUELLE_FLAECHEN} – aus bestehenden Häusern abgeleitet, Stufe C.` : 'Die Flächen folgen aus dem Flächenprogramm nach eigenen Richtwerten (Stufe D).'} Die Innenwände folgen aus einem Kennwert: {zahlBis(Number(innenwandKennwert(w.haeufigkeiten())?.wert), 2)} m² je m² Brutto-Grundfläche ({innenwandKennwert(w.haeufigkeiten())?.werk}) – die Streuung ist groß, im Einzelfall ist es halb oder anderthalbmal so viel. Eigene Richtwerte ohne Quelle: {RICHTWERTE}. Wie weit das Haus davon abweicht, ist in der Spanne nicht enthalten – ein Entwurf (Plan einlesen) ersetzt die Schätzung. Baugrund, Statik, Brandschutz und Genehmigung prüft die Rechnung nicht.</p></section>
    <WeiterDamit />
  </>;
}
