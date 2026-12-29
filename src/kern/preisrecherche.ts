// Preisrecherche (Plan zur KI-Schicht, freigegeben 29.12.2026): was hinausgeht und wie die Antwort gelesen wird – reine Rechnung. Hinaus gehen nur
// Leistung, Einheit, Menge und das Bundesland. Gelesen wird streng: Ohne Fundstelle, ohne Zahl oder mit anderer Einheit gibt es keinen Preis zum Übernehmen.
import { einheitGleich } from './einheiten';
import { euro, mengeText, rund2, zahlOderNull } from './werttext';

export interface NetzQuelle { url: string; titel: string; stelle: string }
/** Fundstellen einer Suche mit ihrem Tag; vorschlaege: Suchvorschläge, die Google zur Antwort verlangt. */
export interface Netzfund { quellen: NetzQuelle[]; vorschlaege?: string; am: string }
export interface Preisfrage { leistung: string; einheit: string; menge: number | null; land?: string }
/** von und bis, wie sie in den Quellen stehen; netto: null, wenn dort nicht steht, ob mit oder ohne Umsatzsteuer; einbau: false = nur Material. */
export interface Preisfund { von: number; bis: number; einheit: string; netto: boolean | null; einbau: boolean | null; jahr: number | null }
/** So steht ein übernommener Preis am Eintrag: Spanne netto, der übernommene Wert und woher er kommt. */
export interface Netzpreis { ep: number; von: number; bis: number; am: string; text: string; jahr: number | null; quellen: { url: string; titel: string }[] }

export const LEISTUNG_LAENGE = 300;
export const preisFrage = (f: Preisfrage): string => [`Leistung: ${f.leistung.replace(/\s+/g, ' ').trim()}`, `Einheit: ${f.einheit}`, f.menge ? `Menge: ${mengeText(f.menge)} ${f.einheit}` : '', f.land ? `Region: ${f.land}` : ''].filter(Boolean).join('\n');

/** Die Antwort: erst Sätze, in der letzten Zeile die Zahlen als JSON. fund: null, wenn keine brauchbaren Zahlen dastehen. */
export function preisLesen(antwort: string): { text: string; fund: Preisfund | null } {
  const m = /\{[^{}]*\}(?![\s\S]*\{)/.exec(antwort);
  const text = (m ? antwort.slice(0, m.index) : antwort).replace(/```(?:json)?\s*$/, '').trim();
  let j: Record<string, unknown>; try { j = JSON.parse(m?.[0] ?? '') as Record<string, unknown>; } catch { return { text, fund: null }; }
  const zahl = (w: unknown) => (typeof w === 'number' ? zahlOderNull(w) : null), jaNein = (w: unknown) => (typeof w === 'boolean' ? w : null);
  const a = zahl(j.von), b = zahl(j.bis) ?? a, einheit = String(j.einheit ?? '').trim(), jahr = zahl(j.jahr);
  if (a == null || b == null || a <= 0 || b <= 0 || !einheit) return { text, fund: null };
  return { text, fund: { von: Math.min(a, b), bis: Math.max(a, b), einheit, netto: jaNein(j.netto), einbau: jaNein(j.einbau), jahr: jahr && Number.isInteger(jahr) ? jahr : null } };
}

/** Warum sich ein Fund nicht übernehmen lässt – leer: es geht. */
export function preisHindernis(f: Preisfund, einheit: string, quellen: number): string {
  if (!quellen) return 'Zu dieser Antwort gibt es keine Fundstelle, deshalb lässt sie sich nicht übernehmen.';
  if (einheitGleich(f.einheit).toLowerCase() !== einheitGleich(einheit).toLowerCase()) return `Der Preis gilt je ${f.einheit}, gebraucht wird er je ${einheit}. Er lässt sich deshalb nicht übernehmen.`;
  if (f.einbau === false) return 'Die Quellen nennen nur den Materialpreis, ohne Einbau. Er lässt sich deshalb nicht übernehmen.';
  return '';
}
/** Spanne ohne Umsatzsteuer; mitte: der Vorschlag für den Einheitspreis (die Mitte der Spanne – eine eigene Wahl, änderbar). */
export function nettoSpanne(f: Preisfund, netto: boolean, ust: number): { von: number; bis: number; mitte: number } {
  const t = netto ? 1 : 1 + ust, von = rund2(f.von / t), bis = rund2(f.bis / t);
  return { von, bis, mitte: rund2((von + bis) / 2) };
}
export function netzpreisLesen(roh: unknown): Netzpreis | null {
  if (typeof roh !== 'string' || !roh.startsWith('{')) return null;
  try { const h = JSON.parse(roh) as Netzpreis; return h && Array.isArray(h.quellen) && typeof h.am === 'string' && [h.ep, h.von, h.bis].every((x) => Number.isFinite(x)) ? h : null; } catch { return null; }
}
export const spanneText = (h: { von: number; bis: number }): string => (h.von === h.bis ? euro(h.von) : `${euro(h.von)} bis ${euro(h.bis)}`);
