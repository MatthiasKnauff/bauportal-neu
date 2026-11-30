// Preise auf heute und auf die Region umrechnen (wie bisher in den Baudaten „Index“ und „Faktor“): Katalogpreis × Baupreisindex heute ÷
// Baupreisindex zum Preisstand des Katalogs × Regionalfaktor des Büros. Index: Wohngebäude (Destatis, Basis 2021 = 100) aus den Baudaten.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Indexwert } from '../gebaeudemodell/kosten';

const Q: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };
const wann = (x: Indexwert) => x.jahr * 10 + (Q[x.quartal] ?? 0);

/** Indexwert zu einem Preisstand „JJJJ-MM“ (das Quartal oder das letzte davor, sonst der Jahresdurchschnitt) bzw. „JJJJ“ (Jahresdurchschnitt). */
export function indexZu(reihe: Indexwert[], stand: string): Indexwert | null {
  const m = /^(\d{4})(?:-(\d{2}))?/.exec(stand.trim());
  if (!m) return null;
  const jahr = Number(m[1]);
  if (m[2]) {
    const bis = jahr * 10 + Math.ceil(Number(m[2]) / 3);
    const q = reihe.filter((x) => x.quartal && wann(x) <= bis && x.jahr === jahr).sort((a, b) => wann(b) - wann(a))[0];
    if (q) return q;
  }
  return reihe.find((x) => x.jahr === jahr && !x.quartal) ?? null;
}

/** Der jüngste Quartalswert. */
export const indexHeute = (reihe: Indexwert[]) => [...reihe].filter((x) => x.quartal).sort((a, b) => wann(b) - wann(a))[0] ?? null;

export interface Umrechnung { faktor: number; text: string }
/** Faktor für Preise mit diesem Preisstand; ohne Preisstand oder Index nur der Regionalfaktor. */
export function umrechnung(reihe: Indexwert[], stand: string, regional = 1, regionName = ''): Umrechnung {
  const heute = indexHeute(reihe), basis = indexZu(reihe, stand);
  const r = regional > 0 ? regional : 1;
  const zahl = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 3 });
  const teile: string[] = [];
  let f = r;
  if (heute && basis && basis.wohn > 0) {
    f *= heute.wohn / basis.wohn;
    if (heute !== basis) teile.push(`Baupreisindex ${zahl(basis.wohn)} → ${zahl(heute.wohn)} (${heute.quartal}/${heute.jahr})`);
  }
  if (r !== 1) teile.push(`Regionalfaktor ${zahl(r)}${regionName ? ` ${regionName}` : ''}`);
  return { faktor: f, text: teile.join(' · ') };
}

export const umrechnen = (preis: unknown, u: Umrechnung): number | null =>
  (preis == null || preis === '' || !Number.isFinite(Number(preis)) ? null : Math.round(Number(preis) * u.faktor * 100) / 100);
