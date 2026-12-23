// Baustein „Belegstufe“: der Buchstabe A–D neben einem Wert, dessen Feld auf einen Beleg zeigt (Gebäudemodell: errechnet aus der geltenden
// Aussage). Entscheidung von Matthias zum Entwurf, 23.12.2026: neben jedem Wert in der Liste. Beim Darüberfahren: Stufe im Wortlaut und Quelle.
import { Show } from 'solid-js';
import type { Zeile } from '../../kern/befehl';
import { sicht } from '../unterbau/abgleich';

/** Die vier Stufen im Wortlaut des Konzepts. */
export const STUFE_TEXT: Record<string, string> = { A: 'gemessen oder dokumentiert', B: 'aus Plänen oder Unterlagen übernommen', C: 'aus Regeln und Typologien abgeleitet', D: 'geschätzt oder unbekannt' };

/** Der Beleg, auf den ein Feld eines Eintrags zeigt – wenn es ihn (noch) gibt. */
export const belegVon = (z: Zeile, feld: string): Zeile | undefined => { const id = z.beleg?.[feld], b = id ? sicht.beleg?.[id] : undefined; return b && !b.geloescht ? b : undefined; };

export function Belegstufe(p: { zeile: Zeile; feld: string }) {
  const stufe = () => String(belegVon(p.zeile, p.feld)?.werte.stufe ?? '');
  return <Show when={STUFE_TEXT[stufe()]}>
    <span class={`belegstufe stufe-${stufe().toLowerCase()}`} title={`${stufe()} – ${STUFE_TEXT[stufe()]} · ${String(belegVon(p.zeile, p.feld)?.werte.quelle ?? '')}`}>{stufe()}</span>
  </Show>;
}
