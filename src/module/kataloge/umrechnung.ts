// Preise auf heute und auf die Region umrechnen (wie bisher in den Katalogen „Index“ und „Faktor“): Katalogpreis × Baupreisindex heute ÷
// Baupreisindex zum Preisstand des Katalogs × Regionalfaktor des Büros. Index: Wohngebäude (Destatis, Basis 2021 = 100) aus den Katalogen.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Indexwert } from '../gebaeudemodell/kosten';
import { jsonAus } from '../../kern/werttext';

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

/** Umrechnung für ein Projekt: dessen Regionalfaktor, wenn eingetragen, sonst der des Büros (20.12.2026) – im Browser und auf dem Server dieselbe. */
export function umrechnungFuerProjekt(reihe: Indexwert[], stand: unknown, buero: Record<string, unknown> | undefined, projekt: Record<string, unknown> | undefined): Umrechnung {
  const eigen = Number(projekt?.regionalfaktor) > 0 ? Number(projekt!.regionalfaktor) : 0;
  return umrechnung(reihe, String(stand ?? ''), eigen || Number(buero?.regionalfaktor) || 1, eigen ? 'des Projekts' : String(buero?.regionalfaktor_name ?? ''));
}
/** Eine Zeile des Baupreisindex aus ihren gespeicherten Werten. */
export const indexwertAus = (w: Record<string, unknown>): Indexwert => ({ jahr: Number(w.jahr), quartal: String(w.quartal ?? ''), wohn: Number(w.wohn), buero: Number(w.buero), gewerbe: Number(w.gewerbe) });

export const umrechnen = (preis: unknown, u: Umrechnung): number | null =>
  (preis == null || preis === '' || !Number.isFinite(Number(preis)) ? null : Math.round(Number(preis) * u.faktor * 100) / 100);

/** Zuschlag auf Stoff und Gerät in der Kalkulation der Positionsdatenbank (wie bisher: EP = Zeitansatz × Verrechnungslohn + (Stoff + Gerät) × 1,12) */
export const STOFFZUSCHLAG = 0.12;
/** Verrechnungslöhne des Büros (Entscheidung 05.12.2026): €/h je Gewerk der Positionsdatenbank, gespeichert am Büro als JSON. */
export function loehneLesen(t: unknown): Record<string, number> {
  const o = jsonAus<Record<string, unknown>>(t, {});
  return Object.fromEntries(Object.entries(typeof o === 'object' ? o : {}).map(([k, v]) => [k, Number(v)]).filter(([, v]) => Number.isFinite(v as number) && (v as number) > 0));
}
/** Preis einer Katalogposition heute: mit eigenem Verrechnungslohn für das Gewerk der Lohnanteil Zeitansatz × Büro-Lohn (der ist schon von
 *  heute und aus der Region), Stoff und Gerät wie bisher über Index und Regionalfaktor; „von“ und „bis“ im selben Verhältnis zum Mittel.
 *  Ohne eigenen Lohn, Zeitansatz oder Gewerk: der ganze Preis über Index und Regionalfaktor. */
export function preisMitLohn(w: Record<string, unknown>, feld: string, u: Umrechnung, loehne: Record<string, number>): number | null {
  const preis = w[feld], lohn = loehne[String(w.gewerk ?? '')], h = Number(w.stunden), mittel = Number(w.ep_mittel);
  if (!lohn || !(h > 0) || !(mittel > 0) || preis == null || preis === '' || !Number.isFinite(Number(preis))) return umrechnen(preis, u);
  const sg = ((Number(w.stoff) || 0) + (Number(w.geraet) || 0)) * (1 + STOFFZUSCHLAG);
  const neu = h * lohn + sg * u.faktor;
  return Math.round(neu * (Number(preis) / mittel) * 100) / 100;
}
const JE_ZEIT = /^(?:Tag|Mon|(?:St|m²|m)?Wo)$/;
/** Der Zeitansatz, nach dem eine Arbeit dauert (h je Einheit). Was je Tag, Woche oder Monat abgerechnet wird (Baustelleneinrichtung, Bauzaun, Gerüst vorhalten),
 *  läuft neben den Arbeiten her: Es kostet Stunden, verlängert aber keinen Balken. */
export const arbeitszeit = (w: Record<string, unknown> | undefined): number => (JE_ZEIT.test(String(w?.einheit ?? '')) ? 0 : Number(w?.stunden) || 0);
/** Verrechnungslohn, mit dem der Katalog gerechnet hat (aus Preis, Zeitansatz, Stoff und Gerät) – zum Vergleich. */
export function katalogLohn(w: Record<string, unknown>): number | null {
  const h = Number(w.stunden), m = Number(w.ep_mittel);
  if (!(h > 0) || !(m > 0)) return null;
  return Math.round((m - ((Number(w.stoff) || 0) + (Number(w.geraet) || 0)) * (1 + STOFFZUSCHLAG)) / h * 100) / 100;
}
