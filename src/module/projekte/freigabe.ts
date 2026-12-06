// Partnerportal: was eine Freigabe zeigt – reine Rechnung, im Browser (Vorschau beim Freigeben) und auf dem Server (server/partner.ts)
// gleich. Bauzeitenplan wie bisher: Fortschritt an/aus, Meilensteine an/aus, nur ein Gewerk.
import type { Werte } from '../../kern/modell';
import type { Plan } from '../bauzeitenplan/plan';

/** Was zu sehen ist (Bauzeitenplan): ab Werk mit Fortschritt und Meilensteinen, alle Gewerke. */
export interface Freigabeoptionen { fortschritt: boolean; meilensteine: boolean; gewerk: string }
export const OPTIONEN_AB_WERK: Freigabeoptionen = { fortschritt: true, meilensteine: true, gewerk: '' };

/** Die gespeicherten Daten eines Bauzeitenplans (fester Stand einer Freigabe, sonst aus der Version gelesen). */
export interface Planquelle { vorgaenge: { id: string; werte: Werte }[]; links: { id: string; werte: Werte }[]; zeitplan: Werte; frei: { id: string; werte: Werte }[] }

export function freigabeOptionen(f: Werte): Freigabeoptionen {
  let o: Partial<Freigabeoptionen> = {};
  try { o = JSON.parse(String(f.optionen || '{}')) as Partial<Freigabeoptionen>; } catch { /* ab Werk */ }
  return { fortschritt: o.fortschritt !== false, meilensteine: o.meilensteine !== false, gewerk: typeof o.gewerk === 'string' ? o.gewerk : '' };
}

/** Der Plan, wie die Partner:in ihn sieht: nur ein Gewerk (ohne Gruppen), ohne Meilensteine, ohne Fortschritt – je nach Freigabe. */
export function planFuerPartner(plan: Plan, o: Freigabeoptionen): Plan {
  const zeilen = plan.zeilen
    .filter((z) => !o.gewerk || (!z.termin.gruppe && z.gewerk === o.gewerk))
    .filter((z) => o.meilensteine || z.termin.gruppe || z.dauer > 0)
    .map((z) => ({ ...z, ebene: o.gewerk ? 0 : z.ebene, fortschritt: o.fortschritt ? z.fortschritt : 0 }));
  const da = new Set(zeilen.map((z) => z.id));
  return { ...plan, zeilen, links: plan.links.filter((l) => da.has(l.von) && da.has(l.nach)) };
}

/** Ein neuer Schlüssel für einen Link: 32 Zeichen aus dem Zufall des Geräts (URL-tauglich). */
export function neuerSchluessel(): string {
  const b = new Uint8Array(24); crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Freigegebene Dateien (Pläne, Dokumente, Fotos): Pfade im Projektordner – nichts mit „..“, nichts Leeres. */
export interface FreigabeDatei { pfad: string; name: string }
export function freigabeDateien(f: Werte): FreigabeDatei[] {
  let l: unknown = [];
  try { l = JSON.parse(String(f.ziel || '[]')); } catch { return []; }
  return (Array.isArray(l) ? l : []).filter((d): d is FreigabeDatei => !!d && typeof d.pfad === 'string' && typeof d.name === 'string' && !!d.pfad && !d.pfad.split(/[\\/]+/).includes('..'))
    .map((d) => ({ pfad: d.pfad, name: d.name }));
}

/** Fester Stand einer Kostenermittlung (Partnerportal): Titel, Unterzeile und die Tabellen wie im Ausdruck (Zusammenfassung, DIN 276). */
export interface Tabellenstand { titel: string; unter: string; tabellen: { titel?: string; spalten: { titel: string; rechts?: boolean }[]; zeilen: { zellen: string[] }[] }[];
  /** Tagesbericht: die freigegebenen Fotos (Kennung, Beschriftung) – das Partnerportal zeigt nur ihre Vorschaubilder */
  fotos?: { id: string; text: string }[] }
export function tabellenstand(f: Werte): Tabellenstand | null {
  try {
    const d = JSON.parse(String(f.stand || 'null')) as Tabellenstand | null;
    return d && Array.isArray(d.tabellen) ? { titel: String(d.titel ?? ''), unter: String(d.unter ?? ''), tabellen: d.tabellen.filter((t) => t && Array.isArray(t.spalten) && Array.isArray(t.zeilen)),
      fotos: (Array.isArray(d.fotos) ? d.fotos : []).filter((x) => x && typeof x.id === 'string').map((x) => ({ id: x.id, text: String(x.text ?? '') })) } : null;
  } catch { return null; }
}

/** Neuer Plan-Index (wie bisher geplant: „auch für Bauherr:in?“): Links, die noch einen älteren Stand dieses Plans zeigen (und nicht den
 *  neuesten) – mit der Liste, in der der alte Stand durch den neuesten ersetzt ist. staende: neuester zuerst. Nur gültige Links. */
export function aeltererStandFreigegeben(freigaben: { id: string; werte: Werte }[], staende: { index: string; pfad: string }[], heute: string):
  { id: string; name: string; index: string; ziel: string }[] {
  const neu = staende[0]; if (!neu) return [];
  const aus: { id: string; name: string; index: string; ziel: string }[] = [];
  for (const f of freigaben) {
    const w = f.werte;
    if (!['plaene', 'dokumente'].includes(String(w.inhalt)) || w.zurueckgezogen === true || (w.gueltig_bis && String(w.gueltig_bis).slice(0, 10) < heute)) continue;
    const L = freigabeDateien(w);
    if (L.some((d) => d.pfad === neu.pfad)) continue;
    const alt = staende.slice(1).find((s) => L.some((d) => d.pfad === s.pfad));
    if (!alt) continue;
    const name = neu.pfad.split('/').pop() ?? neu.pfad;
    aus.push({ id: f.id, name: String(w.name ?? ''), index: alt.index, ziel: JSON.stringify(L.map((d) => (d.pfad === alt.pfad ? { pfad: neu.pfad, name } : d))) });
  }
  return aus;
}
