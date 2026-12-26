// Assistent – Gebäudeteile sichtbar machen (Entwurf „Gebäudeteile im Assistenten herausheben“, Entscheidungen von Matthias, 26.12.2026, 22:1x:
// T1 Register mit Haken zur gemeinsamen Anzeige · T2 ein farbiges Zeichen je Gebäudeteil, überall dasselbe · T3 nach dem Hinzufügen rollt die
// Ansicht zum neuen Teil · T4 Kosten je Gebäudeteil im Ergebnis). Das Haus selbst ist der erste Teil; Anbau und Aufstockung folgen in ihrer Reihenfolge.
import { For, Show, createSignal } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import { euro0 } from '../../kern/werttext';
import { anbauLesen, anbauVon, aufgesetztVon, istAnbauElement, istErzeugt } from '../../module/gebaeudewissen/anbau';
import type { Durchstich } from '../../module/gebaeudewissen/wand';
import { lebendeMit, sicht } from '../unterbau/abgleich';
import { gerundet } from './fragen';
import type { WissenRechnung } from './rechnung';

/** Die Kennung des Hauses selbst im Register. */
export const HAUS = 'haus';
const FARBEN = 4;   // Farben für weitere Teile (Stil: .tz-1 … .tz-4); das Haus ist .tz-0
/** Die Nummer der Farbe eines Gebäudeteils: nach seiner Stelle unter den Teilen des Hauses – überall dieselbe. */
const farbe = (teile: { id: string }[], id: string): number => { const i = teile.findIndex((t) => t.id === id); return i < 0 ? 0 : 1 + (i % FARBEN); };
const Zeichen = (p: { teile: { id: string }[]; id: string; titel?: string }) => <span class={`teilzeichen tz-${farbe(p.teile, p.id)}`} title={p.titel} aria-hidden="true" />;
/** Das farbige Zeichen vor dem Namen eines Gebäudeteils. Nur wo es mehrere Teile gibt, sagt es etwas. */
export const Teilzeichen = (p: { w: WissenRechnung; id: string }) => <Show when={p.w.anbauten().length}><Zeichen teile={p.w.anbauten()} id={p.id} /></Show>;

// Dasselbe Zeichen in der Bauteilliste des Gebäudemodells (T2: „überall dasselbe“): dort ohne die Rechnung des Assistenten, nur aus den Zeilen, die dastehen.
/** Die weiteren Teile eines Gebäudes (Anbau, Aufstockung) in der Reihenfolge, nach der der Assistent sie färbt. */
const teileVon = (gebaeude: string): Zeile[] => (gebaeude ? lebendeMit('gebaeudeteil', 'gebaeude', gebaeude).filter((t) => istErzeugt(t.werte)) : []);
/** Vor dem Namen eines Bauteils: zu welchem Gebäudeteil es gehört. Hat sein Gebäude keine weiteren Teile, steht nichts da. */
export function BauteilTeilzeichen(p: { zeile: Zeile }) {
  const geschoss = () => sicht.geschoss?.[String(p.zeile.werte.geschoss ?? '')]?.werte;
  const teile = () => teileVon(String(p.zeile.werte.gebaeude || geschoss()?.gebaeude || ''));
  const id = () => anbauVon(p.zeile.werte.kennung) ?? aufgesetztVon(geschoss()) ?? HAUS;
  return <Show when={teile().length}><Zeichen teile={teile()} id={id()} titel={String(teile().find((t) => t.id === id())?.werte.name || 'Haus')} /></Show>;
}
/** Einmal über der Liste: was die Zeichen heißen – je Gebäude der Version, das weitere Teile hat. */
export function Teillegende(p: { version: string }) {
  const gebaeude = () => lebendeMit('gebaeude', 'version', p.version).map((g) => ({ g, teile: teileVon(g.id) })).filter((x) => x.teile.length), mehrere = () => gebaeude().length > 1;
  return <For each={gebaeude()}>{(x) => <div class="legendenzeile"><span class="objektlegende teillegende" aria-label="Gebäudeteile"><Show when={mehrere()}><b>{String(x.g.werte.name ?? '')}</b></Show>
    <span><Zeichen teile={x.teile} id={HAUS} />Haus</span><For each={x.teile}>{(t) => <span><Zeichen teile={x.teile} id={t.id} />{String(t.werte.name || 'Anbau')}</span>}</For></span></div>}</For>;
}

// Welche Teile Schritt 2 gerade zeigt: leer = alle. Gilt, solange der Assistent offen ist.
const [nur, setNur] = createSignal<string[]>([]);
/** Ist dieser Teil in Schritt 2 zu sehen? */
export const teilZeigen = (id: string): boolean => !nur().length || nur().includes(id);
/** Der gerade angelegte Teil – einige Sekunden hervorgehoben. */
const [neu, setNeu] = createSignal<string | null>(null);
export const istNeu = (id: string): boolean => neu() === id;
let uhr: ReturnType<typeof setTimeout> | undefined;
/** Ein Teil ist dazugekommen: hervorheben und ins Bild holen (er kommt aus einem Fenster zurück, nicht aus einem Klick in der Liste). */
export function teilAngelegt(id: string): void {
  setNeu(id); clearTimeout(uhr); uhr = setTimeout(() => setNeu(null), 8000);
  requestAnimationFrame(() => document.querySelector(`[data-teil="${id}"]`)?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
}
/** Zu Schritt 2 wechseln und dort nur diesen Teil zeigen – der Assistent meldet an, wie er dorthin geht. */
export const teilAnsehen: { gehe?: () => void } = {};
export function zuTeil(id: string): void {
  setNur([id]); teilAnsehen.gehe?.();
  requestAnimationFrame(() => document.querySelector(`[data-teiltafel="${id}"]`)?.scrollIntoView({ block: 'start' }));
}

/** Schritt 2: das Register der Gebäudeteile. Ein Klick auf den Namen zeigt nur diesen Teil, der Haken daneben nimmt ihn zur gemeinsamen Anzeige dazu
 *  oder heraus; „alle“ zeigt wieder alles. */
export function Teilregister(p: { w: WissenRechnung }) {
  const alle = () => [{ id: HAUS, name: 'Haus (Bestand)' }, ...p.w.anbauten().map((t) => ({ id: t.id, name: t.name }))];
  const an = (id: string) => teilZeigen(id);
  const haken = (id: string) => { const jetzt = alle().map((t) => t.id).filter(an), dann = jetzt.includes(id) ? jetzt.filter((x) => x !== id) : [...jetzt, id];
    if (dann.length) setNur(dann.length === alle().length ? [] : dann); };
  return <Show when={p.w.anbauten().length}><div class="teilregister" role="group" aria-label="Gebäudeteile">
    <For each={alle()}>{(t) => <span class="teilreiter" classList={{ an: an(t.id) }}>
      <input type="checkbox" checked={an(t.id)} aria-label={`${t.name} anzeigen`} onChange={() => haken(t.id)} />
      <button type="button" aria-pressed={nur().length === 1 && nur()[0] === t.id} title="nur diesen Teil zeigen" onClick={() => setNur([t.id])}><Teilzeichen w={p.w} id={t.id} />{t.name}</button></span>}</For>
    <Show when={nur().length}><button type="button" class="verweis-knopf klein-text" onClick={() => setNur([])}>alle zeigen</button></Show></div></Show>;
}

const summe = (e: Durchstich, passt: (element: string) => boolean) => e.bauteile.filter((b) => passt(b.element)).reduce((s, b) => s + b.teile.reduce((x, t) => x + t.menge * t.preis.mittel, 0), 0);
/** Ergebnis: was je Gebäudeteil zusammenkommt – für das gezeigte Haus (den häufigsten Fall), deshalb „rund“ und neben der Spanne oben. */
export function Teilkosten(p: { w: WissenRechnung; e: () => Durchstich }) {
  const zeilen = () => [{ id: HAUS, name: 'Haus (Bestand)', betrag: summe(p.e(), (el) => !istAnbauElement(el)) },
    ...p.w.anbauten().map((t) => ({ id: t.id, name: t.name, betrag: summe(p.e(), (el) => istAnbauElement(el) && anbauLesen(el).teil === t.id) }))];
  return <Show when={p.w.anbauten().length}><section class="gw-kasten" aria-label="Kosten je Gebäudeteil"><h4>Kosten je Gebäudeteil <span class="still-text klein-text">netto, für das gezeigte Haus</span></h4>
    <table class="tabelle nr-tabelle teilkosten"><tbody>
      <For each={zeilen()}>{(z) => <tr><td><Teilzeichen w={p.w} id={z.id} />{z.name}</td><td class="zahl">rund {euro0(gerundet(z.betrag))}</td></tr>}</For></tbody>
      <tfoot><tr><td>Zusammen</td><td class="zahl"><b>rund {euro0(gerundet(zeilen().reduce((s, z) => s + z.betrag, 0)))}</b></td></tr></tfoot></table>
    <p class="still-text klein-text">Die Spanne oben rechnet mit allen möglichen Häusern, diese Aufteilung mit dem häufigsten – die Summen können deshalb etwas auseinanderliegen.</p></section></Show>;
}
