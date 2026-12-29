// Schätzpreise für Positionen ohne Katalognummer (Entscheidung 18.12.2026, z. B. von ausschreiben.de gezogen): die ähnlichste Position der
// Baudaten – gleiche Einheit, Kurztext nah – liefert den Preis nach der Wahl der Kopierquelle (Katalog tief · mittel · hoch, eigene Preise).
// Ab 60 % Nähe (wie bei den eigenen Preisen) gilt sie automatisch, darunter werden die drei ähnlichsten zur Wahl gestellt.
// Woher der Preis kommt, steht an der Position (ep_herkunft) und gilt, solange der EP derselbe ist. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import { einheitGleich } from '../../kern/einheiten';
import { AEHNLICH_AB, PREISART, textNaehe, type Preisart } from './erfahrung';
import { rund2 } from '../../kern/werttext';
import { netzpreisLesen, type Netzpreis } from '../../kern/preisrecherche';

export type Kandidat = { id: string; werte: Werte; naehe: number };
/** Die ähnlichsten Katalogpositionen zu Kurztext und Einheit (ohne Einheit: jede), nächste zuerst – höchstens `anzahl`. */
export function aehnlicheKatalogpositionen(kurz: string, einheit: string, zeilen: { id: string; werte: Werte }[], anzahl = 3): Kandidat[] {
  const eh = einheit.trim() ? einheitGleich(einheit) : '';
  return zeilen.filter((z) => !eh || einheitGleich(String(z.werte.einheit ?? '')) === eh)
    .map((z) => ({ id: z.id, werte: z.werte, naehe: rund2(textNaehe(kurz, String(z.werte.kurz ?? ''))) }))
    .sort((a, b) => b.naehe - a.naehe).slice(0, anzahl);   // Nähe 0 bleibt: die Suche am Server fand gemeinsame Wortstämme (Innenwandputz – Innenputz)
}
/** Gilt der beste Treffer ohne Rückfrage? */
export const automatisch = (k: Kandidat[]) => !!k[0] && k[0].naehe >= AEHNLICH_AB;

export type SchaetzHerkunft = { id: string; name: string; naehe: number; art: Preisart; ep: number };
export const schaetzName = (w: Werte) => [String(w.katalog ?? ''), String(w.code ?? ''), String(w.kurz ?? '')].filter(Boolean).join(' · ');
/** Die Werte für die Position: EP, Herkunft und – fehlt sie an der Position – die Einheit der Katalogposition. null: die Position hat keinen Preis. */
export function schaetzWerte(k: Kandidat, ep: number | null, art: Preisart, einheitDa: boolean): Werte | null {
  if (ep == null) return null;
  const h: SchaetzHerkunft = { id: k.id, name: schaetzName(k.werte), naehe: k.naehe, art, ep };
  return { ep, ep_herkunft: JSON.stringify(h), ...(einheitDa ? {} : { einheit: einheitGleich(String(k.werte.einheit ?? '')) }) };
}
/** Herkunft des Schätzpreises – nur, solange der EP noch der geschätzte ist (von Hand geändert: der eigene Preis). */
export function schaetzHerkunft(w: Werte): SchaetzHerkunft | null {
  const t = w.ep_herkunft; if (typeof t !== 'string' || !t.startsWith('{')) return null;
  try { const h = JSON.parse(t) as SchaetzHerkunft; return h && typeof h.name === 'string' && Number(w.ep) === h.ep ? h : null; } catch { return null; }
}
/** Preis aus dem Internet an einer Position (kern/preisrecherche.ts) – im selben Feld, ebenso nur, solange der EP noch derselbe ist. */
export const netzHerkunft = (w: Werte): Netzpreis | null => { const n = netzpreisLesen(w.ep_herkunft); return n && n.ep === Number(w.ep) ? n : null; };
/** Hat das Programm den EP selbst geschätzt (ähnliche Position)? Einen Preis aus dem Internet hat jemand bewusst übernommen: Er zählt wie ein eigener und bleibt stehen. */
export const selbstGeschaetzt = (w: Werte): boolean => !!w.ep_herkunft && !netzpreisLesen(w.ep_herkunft);
export const schaetzText = (h: SchaetzHerkunft) => `Schätzpreis von einer ähnlichen Position der Baudaten: ${h.name} (${Math.round(h.naehe * 100)} % ähnlich, ${PREISART[h.art]}) – bitte prüfen.`;
