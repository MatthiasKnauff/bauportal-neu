// Wiki in den Apps (wie bisher): geprüfte Einträge, die zu Worten passen (Gewerk, Leistungen, Gliederung) – als Hinweis über dem LV und im
// Tagesbericht; beim Eintippen einer LV-Position oder Leistung im Bauzeitenplan dazu frühere Mängel aus den Bautagebüchern. Feste Regeln,
// ohne KI: gleiches Wort 2 Punkte, gemeinsamer Wortteil ab 5 Buchstaben 1 (ab 8 wie ein ganzes Wort) – „Kellerabdichtung“ ↔ „Abdichtung“.
// Stichwörter und Kapitel zählen doppelt. Reine Rechnung.
import type { Werte } from '../../kern/modell';
import { wikiStand } from './wiki';

type Z = { id: string; werte: Werte };
const LEER = new Set(['und', 'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einer', 'mit', 'für', 'von', 'aus', 'bei', 'zum', 'zur', 'ohne', 'inkl',
  'sowie', 'oder', 'bzw', 'nach', 'über', 'unter', 'auf', 'als', 'ist', 'sind', 'wird', 'wurde', 'nicht', 'noch', 'auch', 'alle', 'neu',
  'liefern', 'einbauen', 'herstellen', 'montieren', 'erstellen', 'stück', 'gemäß', 'bauseits', 'vorhandene', 'vorhanden']);

export const worte = (s: unknown): Set<string> => new Set(String(s ?? '').toLowerCase().match(/[a-zäöüß0-9]{3,}/g) ?? []);
const stark = (texte: unknown[]) => { const w = new Set<string>(); for (const t of texte) for (const x of worte(t)) if (!LEER.has(x)) w.add(x); return w; };

export function punkte(Q: Set<string>, W: Set<string>): number {
  let t = 0;
  for (const q of Q) {
    if (W.has(q)) { t += 2; continue; }
    if (q.length < 5) continue;
    let teil = 0;
    for (const w of W) if (w.length >= 5 && (w.includes(q) || q.includes(w))) teil = Math.max(teil, Math.min(w.length, q.length));
    t += teil >= 8 ? 2 : teil ? 1 : 0;
  }
  return t;
}

export interface WikiTreffer { id: string; titel: string; kapitel: string; kurz: string; treffer: number }
/** Geprüfte Einträge, die zu den Worten passen – die besten zuerst. */
export function wikiHinweise(eintraege: Z[], pruefungen: { werte: Werte }[], texte: unknown[], n = 3): WikiTreffer[] {
  const Q = stark(texte);
  if (!Q.size) return [];
  const out: WikiTreffer[] = [];
  for (const e of eintraege) {
    if (!wikiStand(e, pruefungen).geprueft) continue;
    const t = 2 * punkte(Q, new Set([...worte(e.werte.stichworte), ...worte(e.werte.kapitel)])) + punkte(Q, worte(e.werte.titel));
    if (t >= 2) out.push({ id: e.id, titel: String(e.werte.titel ?? ''), kapitel: String(e.werte.kapitel ?? ''), kurz: String(e.werte.text ?? '').slice(0, 220), treffer: t });
  }
  return out.sort((a, b) => b.treffer - a.treffer).slice(0, n);
}

export interface MangelTreffer { id: string; text: string; projekt: string; datum: string; bericht: string; treffer: number }
/** Frühere Mängel aus den Bautagebüchern (aller Projekte, die man sehen darf), die zum Text passen – beste, dann neueste zuerst. */
export function fruehereMaengel(eintraege: Z[], berichte: Record<string, Z | undefined>, projektName: (id: string) => string, text: string, n = 5): MangelTreffer[] {
  const Q = stark([text]);
  if (!Q.size) return [];
  const out: MangelTreffer[] = [];
  for (const e of eintraege) {
    if (e.werte.art !== 'mangel' || !e.werte.text) continue;
    const t = punkte(Q, worte(e.werte.text));
    if (t < 2) continue;
    const b = berichte[String(e.werte.bericht ?? '')];
    out.push({ id: e.id, text: String(e.werte.text).slice(0, 200), projekt: projektName(String(e.werte.projekt ?? '')), datum: String(b?.werte.datum ?? ''), bericht: String(b?.werte.nummer ?? ''), treffer: t });
  }
  return out.sort((a, b) => b.treffer - a.treffer || b.datum.localeCompare(a.datum)).slice(0, n);
}
