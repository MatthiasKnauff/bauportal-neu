// Eigene Preise einer Position (wie bisher in den Katalogen „Eigene Preise“): aus den Vergaben des Büros – der Auftragspreis der
// beauftragten Bieter:in und der Median aller gewerteten Angebote (ab zwei) – und von Hand notierte Preise. Die Vergabepreise
// werden nicht abgelegt, sondern aus den LVs gerechnet: Positionen mit „katalog“ (Nr. aus den Katalogen), Angebotspreise mit Nachlass.
// Es zählen die letzten 5 Jahre; Preise außerhalb von 0,3- bis 3-fach des Katalogpreises gelten als Ausreißer (wie bisher).
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import type { Werte } from '../../kern/modell';
import { rund2, nummerUndName } from '../../kern/werttext';

type E = { id: string; werte: Werte };
export interface Erfahrung { ep: number; datum: string; art: 'auftrag' | 'median' | 'hand'; projekt: string | null; firma: string | null; menge: number | null; notiz: string; lv?: string; id?: string }
export interface Quellen { positionen: E[]; angebote: E[]; preise: E[]; lvs: Record<string, E | undefined>; hand: E[] }

export const JAHRE = 5;
export const median = (xs: number[]): number | null => {
  const v = [...xs].sort((a, b) => a - b), n = v.length;
  return n ? (n % 2 ? v[(n - 1) / 2]! : (v[n / 2 - 1]! + v[n / 2]!) / 2) : null;
};
/** Ab wann Preise zählen: heute vor 5 Jahren (JJJJ-MM-TT). */
export const grenze = (heute: string) => `${Number(heute.slice(0, 4)) - JAHRE}${heute.slice(4, 10)}`;

/** Eigene Preise je Nr. der Position, neueste zuerst. `ref`: Katalogpreis (Mittel) je Nr. für die Ausreißer-Prüfung; `nur`: nur diese Nr. */
export function erfahrungspreise(q: Quellen, heute: string, ref: (code: string) => number | null = () => null, nur?: string): Map<string, Erfahrung[]> {
  const aus = new Map<string, Erfahrung[]>(), ab = grenze(heute);
  const dazu = (code: string, e: Erfahrung) => { if (!e.datum || e.datum >= ab) (aus.get(code) ?? aus.set(code, []).get(code)!).push(e); };
  const passt = (code: string, ep: number) => { const r = ref(code); return ep > 0 && (!r || (ep >= 0.3 * r && ep <= 3 * r)); };
  const preisVon = new Map<string, Map<string, number>>();   // Position → Angebot → EP
  for (const p of q.preise) { const ep = Number(p.werte.ep); if (p.werte.ep != null && ep > 0) (preisVon.get(String(p.werte.position)) ?? preisVon.set(String(p.werte.position), new Map()).get(String(p.werte.position))!).set(String(p.werte.angebot), ep); }
  const angebote = new Map<string, E[]>();
  for (const a of q.angebote) if (a.werte.ausgeschlossen !== true) (angebote.get(String(a.werte.lv)) ?? angebote.set(String(a.werte.lv), []).get(String(a.werte.lv))!).push(a);
  const netto = (a: E, ep: number) => ep * (1 - (Number(a.werte.nachlass) || 0) / 100);
  for (const p of q.positionen) {
    const code = String(p.werte.katalog ?? '').trim();
    if (!code || p.werte.nachtrag || (nur !== undefined && code !== nur)) continue;
    const lv = q.lvs[String(p.werte.lv)], A = angebote.get(String(p.werte.lv)) ?? [], P = preisVon.get(p.id);
    const auftrag = A.find((a) => a.werte.beauftragt === true);
    if (!auftrag || !P) continue;   // erst mit Auftrag zählt eine Vergabe
    const datum = String(auftrag.werte.auftragsdatum ?? auftrag.werte.angebot_vom ?? auftrag.werte.eingang ?? '').slice(0, 10);
    const lvName = nummerUndName(lv?.werte);
    const menge = p.werte.menge == null ? null : Number(p.werte.menge), projekt = String(p.werte.projekt ?? '') || null;
    const ep = P.get(auftrag.id);
    if (ep && passt(code, netto(auftrag, ep))) dazu(code, { ep: rund2(netto(auftrag, ep)), datum, art: 'auftrag', projekt, firma: String(auftrag.werte.bieter ?? '') || null, menge, notiz: `Auftrag · LV ${lvName}`, lv: lv?.id });
    const alle = A.flatMap((a) => { const x = P.get(a.id); return x && passt(code, netto(a, x)) ? [netto(a, x)] : []; });
    if (alle.length >= 2) dazu(code, { ep: rund2(median(alle)!), datum, art: 'median', projekt, firma: null, menge, notiz: `Median ${alle.length} Angebote · LV ${lvName}`, lv: lv?.id });
  }
  for (const h of q.hand) {
    const code = String(h.werte.code ?? '').trim(), ep = Number(h.werte.ep);
    if (code && ep > 0 && (nur === undefined || code === nur)) dazu(code, { ep, datum: String(h.werte.datum ?? ''), art: 'hand', projekt: String(h.werte.projekt ?? '') || null, firma: String(h.werte.firma ?? '') || null, menge: h.werte.menge == null ? null : Number(h.werte.menge), notiz: String(h.werte.notiz ?? ''), id: h.id });
  }
  for (const l of aus.values()) l.sort((a, b) => b.datum.localeCompare(a.datum));
  return aus;
}

/** Median der eigenen Preise (ohne die Mediane der Angebote doppelt zu zählen: Aufträge und von Hand notierte). */
export const eigenerMedian = (l: Erfahrung[]) => median(l.filter((e) => e.art !== 'median').map((e) => e.ep));

/** Welcher Preis beim Übernehmen aus den Katalogen (wie bisher „Preise aus den Baudaten“): Katalog tief · mittel · hoch, Median der eigenen
 *  Preise oder der neueste eigene – 'aus': ohne Preis. Fehlt der gewählte (keine Spanne, keine eigenen Preise), gilt der mittlere. */
export const PREISART = { aus: 'ohne Preise', von: 'Katalog tief', mittel: 'Katalog mittel', bis: 'Katalog hoch', eigen_median: 'Median eigene', eigen_neu: 'Neuester eigener' } as const;
export type Preisart = keyof typeof PREISART;
export function preisNachWahl(art: Preisart, katalog: { von: number | null; mittel: number | null; bis: number | null }, eigene: Erfahrung[]): number | null {
  if (art === 'aus') return null;
  if (art === 'von' && katalog.von != null) return katalog.von;
  if (art === 'bis' && katalog.bis != null) return katalog.bis;
  if (art === 'eigen_neu' && eigene.length) return eigene[0]!.ep;
  if (art === 'eigen_median' && eigene.length) return eigenerMedian(eigene) ?? eigene[0]!.ep;
  return katalog.mittel;
}
