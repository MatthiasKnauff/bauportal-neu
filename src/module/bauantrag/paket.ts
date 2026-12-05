// Antragspaket (wie bisher, Nachbau 06.12.2026): Reihenfolge der Stücke mit fünf Trennblättern, Deckblatt mit Inhaltsverzeichnis.
// Trennblätter teilen das Paket in Abschnitte (Titel je Antrag änderbar, ↺ zurück zum Standard); ein Trennblatt ohne Stück dahinter
// fällt weg. Ohne gespeicherte Reihenfolge ordnet der Vorschlag: Vordrucke nach 1, Pläne und Unterlagen nach ihrem Inhalt (Lageplan
// → 2, Bauzeichnungen → 3, Beschreibungen und Berechnungen → 4, sonst 5). Neue Stücke kommen ans Ende ihres Abschnitts. Reine Logik.
import { ohneUmlaute } from '../../kern/werttext';

export const TRENNBLAETTER = ['Antrag und Formulare', 'Lageplan und Katasterauszüge', 'Bauzeichnungen', 'Beschreibungen und Berechnungen', 'Nachweise und Sonstiges'];
export const trennKey = (nr: number) => `t${nr}`;
export const istTrenner = (k: string) => /^t[1-5]$/.test(k);

/** Ein Stück des Pakets: Schlüssel (v:… Vordruck, e:… eigene Unterlage, d:… Datei einer Bauvorlage), Art und Titel. */
export interface Stueck { key: string; art: 'vordruck' | 'eigene' | 'datei'; titel: string; gruppe?: string }

/** In welchen Abschnitt ein Stück ohne gespeicherte Lage gehört. */
export function abschnittVon(s: Stueck): number {
  if (s.art === 'vordruck') return 1;
  const t = ohneUmlaute(`${s.gruppe ?? ''} ${s.titel}`);
  if (/lageplan|kataster|flurkarte|liegenschaft|baulast/.test(t)) return 2;
  if (/grundriss|schnitt|ansicht|bauzeichnung|zeichnung|plan\b|pläne|plaene/.test(t)) return 3;
  if (/beschreibung|berechnung|flaeche|bri\b|rauminhalt|kubatur|stellplatz|statistik|kosten/.test(t)) return 4;
  return 5;
}

/** Die Reihenfolge: gespeichert (Schlüssel, mit t1…t5) – was es nicht mehr gibt, fällt weg; Neues kommt ans Ende seines Abschnitts. */
export function paketReihe(stuecke: Stueck[], gespeichert: string[]): string[] {
  const da = new Map(stuecke.map((s) => [s.key, s]));
  const reihe = gespeichert.filter((k) => istTrenner(k) || da.has(k)).filter((k, i, a) => a.indexOf(k) === i);
  for (let n = 1; n <= 5; n++) if (!reihe.includes(trennKey(n))) {   // fehlende Trennblätter: vor das nächste vorhandene mit höherer Nummer
    const nach = reihe.findIndex((k) => istTrenner(k) && Number(k.slice(1)) > n);
    reihe.splice(nach < 0 ? reihe.length : nach, 0, trennKey(n));
  }
  for (const s of stuecke) if (!reihe.includes(s.key)) {
    const nach = reihe.findIndex((k) => istTrenner(k) && Number(k.slice(1)) > abschnittVon(s));
    reihe.splice(nach < 0 ? reihe.length : nach, 0, s.key);
  }
  return reihe;
}

/** Titel der Trennblätter: gespeichert („“ = Standard) – immer fünf. */
export const trennTitel = (gespeichert: string[], nr: number) => (gespeichert[nr - 1] ?? '').trim() || TRENNBLAETTER[nr - 1]!;
export const trennListe = (roh: unknown): string[] => { try { const x = JSON.parse(String(roh ?? '[]')) as unknown; return Array.isArray(x) ? x.map((t) => (typeof t === 'string' ? t : '')).slice(0, 5) : []; } catch { return []; } };
export const schluesselListe = (roh: unknown): string[] => { try { const x = JSON.parse(String(roh ?? '[]')) as unknown; return Array.isArray(x) ? x.filter((t): t is string => typeof t === 'string').slice(0, 300) : []; } catch { return []; } };

/** Was wirklich ins Paket kommt: die eingeschalteten Stücke in Reihenfolge, Trennblätter nur mit mindestens einem Stück dahinter
 *  (durchgezählt 1, 2, 3 … wie sie im Paket stehen). */
export function paketFolge(reihe: string[], an: (k: string) => boolean): ({ trenner: true; key: string; nr: number } | { trenner: false; key: string })[] {
  const aus: ({ trenner: true; key: string; nr: number } | { trenner: false; key: string })[] = [];
  let offen: string | null = null, nr = 0;
  for (const k of reihe) {
    if (istTrenner(k)) { if (an(k)) offen = k; continue; }
    if (!an(k)) continue;
    if (offen) { aus.push({ trenner: true, key: offen, nr: ++nr }); offen = null; }
    aus.push({ trenner: false, key: k });
  }
  return aus;
}
