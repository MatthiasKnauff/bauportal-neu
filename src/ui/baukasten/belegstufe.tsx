// Baustein „Belegstufe“: der Buchstabe A–D neben einem Wert, dessen Feld auf einen Beleg zeigt (Gebäudemodell: errechnet aus der geltenden
// Aussage). Entscheidung von Matthias zum Entwurf, 23.12.2026: neben jedem Wert in der Liste. Beim Darüberfahren: Stufe im Wortlaut und Quelle.
import { Show, type JSX } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import { sicht } from '../unterbau/abgleich';

/** Die vier Stufen im Wortlaut des Konzepts. */
export const STUFE_TEXT: Record<string, string> = { A: 'gemessen oder dokumentiert', B: 'aus Plänen oder Unterlagen übernommen', C: 'aus Regeln und Typologien abgeleitet', D: 'geschätzt oder unbekannt' };

/** Der Beleg, auf den ein Feld eines Eintrags zeigt – wenn es ihn (noch) gibt. */
export const belegVon = (z: Zeile, feld: string): Zeile | undefined => { const id = z.beleg?.[feld], b = id ? sicht.beleg?.[id] : undefined; return b && !b.geloescht ? b : undefined; };

/** Stellschraube: was ein Klick auf den Buchstaben öffnet (Gebäudemodell: die Eigenschaftskarte des Werts). */
let klick: ((z: Zeile, feld: string) => void) | null = null;
export const beiBelegstufe = (f: typeof klick): void => { klick = f; };

/** Stellschraube: ein Wert ohne Beleg, der trotzdem eine Stufe hat (Gebäudemodell: vom Programm nach eigenen Richtwerten geschätzt – D). */
let ohne: ((z: Zeile, feld: string) => string | null) | null = null;
export const beiOhneBeleg = (f: typeof ohne): void => { ohne = f; };
/** Hat der Wert eine Stufe – aus einem Beleg oder ohne? */
export const hatStufe = (z: Zeile, feld: string): boolean => !!z.beleg?.[feld] || !!ohne?.(z, feld);

/** `beleg` (Stellschraube): die Kennung des Belegs, wenn der gezeigte Wert nicht der des Felds ist (z. B. der Wert eines anderen Zustands). `onKlick`
 *  (Stellschraube): wohin der Klick führt, wo es die Eigenschaftskarte nicht gibt (Baukosten: ins Gebäudemodell). */
export function Belegstufe(p: { zeile: Zeile; feld: string; beleg?: string; onKlick?: () => void }) {
  const belegZeile = () => { if (p.beleg === undefined) return belegVon(p.zeile, p.feld); const b = sicht.beleg?.[p.beleg]; return b && !b.geloescht ? b : undefined; };
  const stufe = () => String(belegZeile()?.werte.stufe ?? (p.beleg === undefined ? ohne?.(p.zeile, p.feld) : null) ?? '');
  return <Show when={STUFE_TEXT[stufe()]}>
    <button type="button" class={`belegstufe stufe-${stufe().toLowerCase()}`} aria-label={`Belegstufe ${stufe()} – was dazu gesagt ist`}
      title={`${stufe()} – ${STUFE_TEXT[stufe()]} · ${String(belegZeile()?.werte.quelle ?? 'eigener Richtwert, ohne Quelle')}`} onClick={() => (p.onKlick ? p.onKlick() : klick?.(p.zeile, p.feld))}>{stufe()}</button>
  </Show>;
}

/** Der Buchstabe allein, wo die Stufe schon dasteht (LV: die schwächste der Bauteile, aus denen die Menge kommt). `woher`: ergänzt den Hinweis. */
export const Stufe = (p: { stufe: string; woher: string; onKlick?: () => void }) => <Show when={STUFE_TEXT[p.stufe]}>
  <Show when={p.onKlick} fallback={<span class={`belegstufe stufe-${p.stufe.toLowerCase()}`} title={`${p.stufe} – ${STUFE_TEXT[p.stufe]} · ${p.woher}`}>{p.stufe}</span>}>
    <button type="button" class={`belegstufe stufe-${p.stufe.toLowerCase()}`} aria-label={`Belegstufe ${p.stufe} – was dazu gesagt ist`} title={`${p.stufe} – ${STUFE_TEXT[p.stufe]} · ${p.woher}`} onClick={(e) => { e.stopPropagation(); p.onKlick!(); }}>{p.stufe}</button></Show>
</Show>;

/** Stellschraube: was bei einem Wert steht, der noch offen ist – seine Trefferchance („45 %“) oder „offen“, wenn er noch zu entscheiden ist (Neubau) –, null, wenn er feststeht
 *  (Gebäudemodell: der angenommene Aufbau). */
let chance: ((z: Zeile, feld: string) => string | null) | null = null;
export const beiOffen = (f: typeof chance): void => { chance = f; };
/** Steht dieser Wert noch nicht fest? */
export const istOffen = (z: Zeile, feld: string): boolean => (chance?.(z, feld) ?? null) !== null;
/** Ein Wert mit seiner Belegstufe; ist er noch offen, steht der wahrscheinlichste grau da, mit seiner Trefferchance (Entscheidung von
 *  Matthias zum Entwurf, 23.12.2026). Spanne und Möglichkeiten zeigt die Karte, die ein Klick auf die Stufe öffnet. */
export function WertMitBeleg(p: { zeile: Zeile; feld: string; /** Stellschraube: was vor dem Wert steht und nie gekürzt wird (Objektzeichen) */ vor?: JSX.Element; children: JSX.Element }) {
  const c = () => chance?.(p.zeile, p.feld) ?? null;
  // ein langer Wert wird gekürzt, Trefferchance und Stufe bleiben stehen
  return <span class="wert-beleg" classList={{ 'wert-offen': c() !== null }}>{p.vor}<span class="wb-text" title={c() === null ? undefined : c()!.endsWith('%') ? 'Noch offen: der wahrscheinlichste Wert mit seiner Trefferchance' : 'Noch nicht entschieden: gezeigt wird einer der üblichen Wege'}>{p.children}</span>
    <Wertstand zeile={p.zeile} feld={p.feld} /></span>;
}
/** Nur Trefferchance und Belegstufe – wo der Wert selbst in einem Eingabefeld steht (Schichten in der Karte des Aufbaus). */
export function Wertstand(p: { zeile: Zeile; feld: string }) {
  return <><Show when={chance?.(p.zeile, p.feld) ?? null}>{(c) => <span class="wb-chance">· {c()}</span>}</Show><Belegstufe zeile={p.zeile} feld={p.feld} /></>;
}
