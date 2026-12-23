// Baustein „Belegstufe“: der Buchstabe A–D neben einem Wert, dessen Feld auf einen Beleg zeigt (Gebäudemodell: errechnet aus der geltenden
// Aussage). Entscheidung von Matthias zum Entwurf, 23.12.2026: neben jedem Wert in der Liste. Beim Darüberfahren: Stufe im Wortlaut und Quelle.
import { Show } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import { sicht } from '../unterbau/abgleich';

/** Die vier Stufen im Wortlaut des Konzepts. */
export const STUFE_TEXT: Record<string, string> = { A: 'gemessen oder dokumentiert', B: 'aus Plänen oder Unterlagen übernommen', C: 'aus Regeln und Typologien abgeleitet', D: 'geschätzt oder unbekannt' };

/** Der Beleg, auf den ein Feld eines Eintrags zeigt – wenn es ihn (noch) gibt. */
export const belegVon = (z: Zeile, feld: string): Zeile | undefined => { const id = z.beleg?.[feld], b = id ? sicht.beleg?.[id] : undefined; return b && !b.geloescht ? b : undefined; };

/** Stellschraube: was ein Klick auf den Buchstaben öffnet (Gebäudemodell: die Eigenschaftskarte des Werts). */
let klick: ((z: Zeile, feld: string) => void) | null = null;
export const beiBelegstufe = (f: typeof klick): void => { klick = f; };

/** `beleg` (Stellschraube): die Kennung des Belegs, wenn der gezeigte Wert nicht der des Felds ist (z. B. der Wert eines anderen Zustands). */
export function Belegstufe(p: { zeile: Zeile; feld: string; beleg?: string }) {
  const belegZeile = () => { if (p.beleg === undefined) return belegVon(p.zeile, p.feld); const b = sicht.beleg?.[p.beleg]; return b && !b.geloescht ? b : undefined; };
  const stufe = () => String(belegZeile()?.werte.stufe ?? '');
  return <Show when={STUFE_TEXT[stufe()]}>
    <button type="button" class={`belegstufe stufe-${stufe().toLowerCase()}`} aria-label={`Belegstufe ${stufe()} – was dazu gesagt ist`}
      title={`${stufe()} – ${STUFE_TEXT[stufe()]} · ${String(belegZeile()?.werte.quelle ?? '')}`} onClick={() => klick?.(p.zeile, p.feld)}>{stufe()}</button>
  </Show>;
}
