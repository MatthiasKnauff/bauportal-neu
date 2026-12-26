// Partnerportal: was eine Freigabe zeigt – reine Rechnung, im Browser (Vorschau beim Freigeben) und auf dem Server (server/partner.ts)
// gleich. Bauzeitenplan wie bisher: Fortschritt an/aus, Meilensteine an/aus, nur bestimmte Gewerke (08.12.2026: mehrere).
import type { Werte } from '../../kern/modell';
import type { Plan } from '../bauzeitenplan/plan';
import { jsonAus } from '../../kern/werttext';

/** Was zu sehen ist (Bauzeitenplan): ab Werk mit Fortschritt und Meilensteinen, alle Gewerke. */
export interface Freigabeoptionen { fortschritt: boolean; meilensteine: boolean; /** nur diese Gewerke – leer: alle */ gewerke: string[] }
export const OPTIONEN_AB_WERK: Freigabeoptionen = { fortschritt: true, meilensteine: true, gewerke: [] };

/** Die gespeicherten Daten eines Bauzeitenplans (fester Stand einer Freigabe, sonst aus der Version gelesen). */
export interface Planquelle { vorgaenge: { id: string; werte: Werte }[]; links: { id: string; werte: Werte }[]; zeitplan: Werte; frei: { id: string; werte: Werte }[]; /** Bundesland der Baustelle, als der Stand festgehalten wurde */ land?: string }

export function freigabeOptionen(f: Werte): Freigabeoptionen {
  const o = jsonAus<Partial<Freigabeoptionen> & { gewerk?: unknown }>(f.optionen, {});   // gewerk: Freigaben bis 08.12.2026 kannten nur ein Gewerk
  return { fortschritt: o.fortschritt !== false, meilensteine: o.meilensteine !== false, 
    gewerke: Array.isArray(o.gewerke) ? o.gewerke.filter((g): g is string => typeof g === 'string' && !!g) : typeof o.gewerk === 'string' && o.gewerk ? [o.gewerk] : [] };
}

/** Der Plan, wie die Partner:in ihn sieht: nur die gewählten Gewerke (ohne Gruppen), ohne Meilensteine, ohne Fortschritt – je nach Freigabe. */
export function planFuerPartner(plan: Plan, o: Freigabeoptionen): Plan {
  const nur = o.gewerke.length ? new Set(o.gewerke) : null;
  const zeilen = plan.zeilen
    .filter((z) => !nur || (!z.termin.gruppe && nur.has(z.gewerk)))
    .filter((z) => o.meilensteine || z.termin.gruppe || z.dauer > 0)
    .map((z) => ({ ...z, ebene: nur ? 0 : z.ebene, fortschritt: o.fortschritt ? z.fortschritt : 0 }));
  const da = new Set(zeilen.map((z) => z.id));
  return { ...plan, zeilen, links: plan.links.filter((l) => da.has(l.von) && da.has(l.nach)) };
}

/** Ein neuer Schlüssel für einen Link: 32 Zeichen aus dem Zufall des Geräts (URL-tauglich). */
export function neuerSchluessel(): string {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Plan zum Einzeichnen (18.12.2026): die eine Datei im Projektordner – nichts mit „..“, nur PDF; null: taugt nicht. */
export interface FreigabeDatei { pfad: string; name: string }
export function skizzeDatei(f: Werte): FreigabeDatei | null {
  let d: unknown = null;
  try { d = JSON.parse(String(f.ziel || 'null')); } catch { return null; }
  if (!d || typeof d !== 'object') return null;
  const { pfad, name } = d as Record<string, unknown>;
  return typeof pfad === 'string' && typeof name === 'string' && pfad && !pfad.split(/[\\/]+/).includes('..') && /\.pdf$/i.test(pfad) ? { pfad, name } : null;
}
