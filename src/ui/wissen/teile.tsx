// Assistent – Gebäudeteile sichtbar machen (Entwurf „Gebäudeteile im Assistenten herausheben“, Entscheidungen von Matthias, 26.12.2026, 22:1x:
// T1 Register mit Haken zur gemeinsamen Anzeige · T2 ein farbiges Zeichen je Gebäudeteil, überall dasselbe · T3 nach dem Hinzufügen rollt die
// Ansicht zum neuen Teil · T4 Kosten je Gebäudeteil im Ergebnis). Das Haus selbst ist der erste Teil; Anbau und Aufstockung folgen in ihrer Reihenfolge.
import { For, Show, createSignal } from 'solid-js';
import { euro0 } from '../../kern/werttext';
import { anbauLesen, istAnbauElement } from '../../module/gebaeudewissen/anbau';
import type { Durchstich } from '../../module/gebaeudewissen/wand';
import { Register, Teilzeichen as Zeichen, einheit } from '../gebaeudeteile';
import { gerundet } from './fragen';
import type { WissenRechnung } from './rechnung';

/** Die Kennung des Hauses selbst im Register. */
export const HAUS = 'haus';
/** Das Zeichen eines Gebäudeteils in der Rechnung des Assistenten – dasselbe wie in allen Listen (ui/gebaeudeteile.tsx). */
export const Teilzeichen = (p: { w: WissenRechnung; id: string }) => <Zeichen von={einheit(p.w.version(), p.id === HAUS ? p.w.gebaeude()?.id : p.id)} stumm />;
/** Wie das Haus selbst heißt: „Haus“, bei mehreren Gebäuden mit seinem Namen. */
export const hausName = (w: WissenRechnung): string => `${einheit(w.version(), w.gebaeude()?.id)?.name ?? 'Haus'} (Bestand)`;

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

/** Schritt 2: das Register der Gebäudeteile. */
export const Teilregister = (p: { w: WissenRechnung }) => <Show when={p.w.anbauten().length}><Register gewaehlt={nur()} onWahl={setNur}
  eintraege={[{ id: HAUS, name: hausName(p.w), von: einheit(p.w.version(), p.w.gebaeude()?.id) }, ...p.w.anbauten().map((t) => ({ id: t.id, name: t.name, von: einheit(p.w.version(), t.id) }))]} /></Show>;

const summe = (e: Durchstich, passt: (element: string) => boolean) => e.bauteile.filter((b) => passt(b.element)).reduce((s, b) => s + b.teile.reduce((x, t) => x + t.menge * t.preis.mittel, 0), 0);
/** Ergebnis: was je Gebäudeteil zusammenkommt – für das gezeigte Haus (den häufigsten Fall), deshalb „rund“ und neben der Spanne oben. */
export function Teilkosten(p: { w: WissenRechnung; e: () => Durchstich }) {
  const zeilen = () => [{ id: HAUS, name: hausName(p.w), betrag: summe(p.e(), (el) => !istAnbauElement(el)) },
    ...p.w.anbauten().map((t) => ({ id: t.id, name: t.name, betrag: summe(p.e(), (el) => istAnbauElement(el) && anbauLesen(el).teil === t.id) }))];
  return <Show when={p.w.anbauten().length}><section class="gw-kasten" aria-label="Kosten je Gebäudeteil"><h4>Kosten je Gebäudeteil <span class="still-text klein-text">netto, für das gezeigte Haus</span></h4>
    <table class="tabelle nr-tabelle teilkosten"><tbody>
      <For each={zeilen()}>{(z) => <tr><td><Teilzeichen w={p.w} id={z.id} />{z.name}</td><td class="zahl">rund {euro0(gerundet(z.betrag))}</td></tr>}</For></tbody>
      <tfoot><tr><td>Zusammen</td><td class="zahl"><b>rund {euro0(gerundet(zeilen().reduce((s, z) => s + z.betrag, 0)))}</b></td></tr></tfoot></table>
    <p class="still-text klein-text">Die Spanne oben rechnet mit allen möglichen Häusern, diese Aufteilung mit dem häufigsten – die Summen können deshalb etwas auseinanderliegen.</p></section></Show>;
}
