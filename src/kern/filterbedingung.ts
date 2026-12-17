// Filterbedingung wie im bisherigen Bauportal: je Art (Gewerk, Ort, Projekt …) beliebig viele Werte, innerhalb einer Art
// mit ODER oder UND verknüpft, die Arten untereinander mit UND oder ODER (von links nach rechts gelesen); ein Wert kann
// NICHT sein (ausschließen). Reine Logik ohne Oberfläche – die Filterkästen und das Suchfeld bauen darauf.

export type Verknuepfung = 'und' | 'oder';
import { umkreisKurz, umkreisText, type Umkreis } from './umkreis';

export interface FilterWert { w: string; nicht: boolean; enthaelt?: boolean; km?: number; um?: string }   // um: Ort als Mitte des Umkreises (leer: die Baustelle)   // enthaelt: Teil des Textes (Filter im Spaltenkopf), sonst der ganze Wert; km: im Umkreis der Baustelle (w leer)
export interface FilterGruppe { art: string; op: Verknuepfung; werte: FilterWert[] }
export interface Bedingung { gruppen: FilterGruppe[]; zwischen: Verknuepfung[] }   // zwischen[i]: zwischen Gruppe i und i+1

export const LEER: Bedingung = { gruppen: [], zwischen: [] };
const klein = (s: string) => s.toLocaleLowerCase('de');

/** Zahlenbereich aus einem getippten Filter (wie bisher „Preis von – bis“): „> 100“, „>= 100“, „< 50“, „≤ 50“, „100 - 200“ (mit Leerzeichen), „100 – 200“.
 *  Komma als Dezimalzeichen, Punkte als Tausender. Eine einzelne Zahl ohne Zeichen bleibt ein Text („enthält“) – null. */
export function zahlBereich(text: string): { von: number | null; bis: number | null } | null {
  const z = (s: string) => { const t = s.trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
  const t = text.trim();
  const m = /^(>=|<=|≥|≤|>|<)\s*(.+)$/.exec(t);
  if (m) { const n = z(m[2]!); if (!Number.isFinite(n)) return null; return m[1]!.startsWith('>') || m[1] === '≥' ? { von: n, bis: null } : { von: null, bis: n }; }
  const b = /^(.+?)\s*(?:\s-\s|–|—|\.\.)\s*(.+)$/.exec(t);   // „100 - 200“ mit Leerzeichen (sonst wäre „2026-11“ ein Bereich)
  if (b) { const a = z(b[1]!), c = z(b[2]!); return Number.isFinite(a) && Number.isFinite(c) ? { von: Math.min(a, c), bis: Math.max(a, c) } : null; }
  return null;
}
const imBereich = (w: string, r: { von: number | null; bis: number | null }) => { const n = Number(String(w).replace(',', '.')); return w !== '' && Number.isFinite(n) && (r.von == null || n >= r.von) && (r.bis == null || n <= r.bis); };
const gleich = (a: string, b: string) => klein(a) === klein(b);

/** Passt ein Eintrag? werteVon(art) liefert die Werte des Eintrags in dieser Art; titel(art, w) wie sie angezeigt werden
 *  (z. B. der Name zu einer Kennung) – „enthält …“ sucht im angezeigten Text, wie man ihn getippt hat. abstand(art): Entfernung des
 *  Eintrags zur Baustelle in km (null: unbekannt – passt dann nicht in einen Umkreis). */
export function erfuellt(b: Bedingung, werteVon: (art: string) => string[], titel: (art: string, w: string) => string = (_a, w) => w, abstand: (art: string, um?: string) => number | null = () => null): boolean {
  let erg: boolean | null = null;
  b.gruppen.forEach((g, i) => {
    const roh = werteVon(g.art), hat = roh.map(klein), gezeigt = roh.map((w) => klein(titel(g.art, w)));
    const r = g.werte.map((v) => { const zb = v.enthaelt ? zahlBereich(v.w) : null;
      return (v.km ? (abstand(g.art, v.um) ?? Infinity) <= v.km : zb ? roh.some((w) => imBereich(w, zb)) : v.enthaelt ? gezeigt.some((h) => h.includes(klein(v.w))) : hat.includes(klein(v.w))) !== v.nicht; });
    const x = g.op === 'und' ? r.every(Boolean) : r.some(Boolean);
    erg = erg === null ? x : (b.zwischen[i - 1] ?? 'und') === 'oder' ? erg || x : erg && x;
  });
  return erg !== false;
}

const ohne = (b: Bedingung, i: number): Bedingung => ({ gruppen: b.gruppen.filter((_, k) => k !== i), zwischen: b.zwischen.filter((_, k) => k !== Math.max(0, i - 1)) });

/** Klick links: steht der Wert schon drin, geht er heraus; sonst dazu (in derselben Art mit deren Verknüpfung, neue Art mit UND). */
export function umschalten(b: Bedingung, art: string, w: string, nicht = false): Bedingung {
  const i = b.gruppen.findIndex((g) => g.art === art);
  if (i < 0) return { gruppen: [...b.gruppen, { art, op: 'oder', werte: [{ w, nicht }] }], zwischen: b.gruppen.length ? [...b.zwischen, 'und'] : b.zwischen };
  const g = b.gruppen[i]!, k = g.werte.findIndex((v) => gleich(v.w, w));
  if (k < 0) return { ...b, gruppen: b.gruppen.map((x, n) => (n === i ? { ...x, werte: [...x.werte, { w, nicht }] } : x)) };
  return wertWeg(b, i, k);
}

/** Einen Wert entfernen (die leere Art geht mit). */
export function wertWeg(b: Bedingung, i: number, k: number): Bedingung {
  const g = b.gruppen[i]!;
  if (g.werte.length <= 1) return ohne(b, i);
  return { ...b, gruppen: b.gruppen.map((x, n) => (n === i ? { ...x, werte: x.werte.filter((_, m) => m !== k) } : x)) };
}
export const gruppeWeg = (b: Bedingung, i: number): Bedingung => (b.gruppen[i] ? ohne(b, i) : b);
export const artWeg = (b: Bedingung, art: string): Bedingung => gruppeWeg(b, b.gruppen.findIndex((g) => g.art === art));
/** Klick auf einen Wert: NICHT ↔ normal. */
export const nichtWechseln = (b: Bedingung, i: number, k: number): Bedingung =>
  ({ ...b, gruppen: b.gruppen.map((x, n) => (n === i ? { ...x, werte: x.werte.map((v, m) => (m === k ? { ...v, nicht: !v.nicht } : v)) } : x)) });
/** Klick auf das Wort in einer Art: ODER ↔ UND. */
export const opWechseln = (b: Bedingung, i: number): Bedingung =>
  ({ ...b, gruppen: b.gruppen.map((x, n) => (n === i ? { ...x, op: x.op === 'oder' ? 'und' : 'oder' } : x)) });
/** Klick auf das Wort zwischen zwei Arten: UND ↔ ODER. */
export const zwischenWechseln = (b: Bedingung, i: number): Bedingung =>
  ({ ...b, zwischen: b.gruppen.slice(1).map((_, n) => (n === i ? ((b.zwischen[n] ?? 'und') === 'und' ? 'oder' : 'und') : (b.zwischen[n] ?? 'und'))) });

/** Die Werte einer Art, die eingeschlossen sind (ohne NICHT) – z. B. für die Markierung links. */
export const werteIn = (b: Bedingung, art: string): string[] => b.gruppen.find((g) => g.art === art)?.werte.filter((v) => !v.nicht).map((v) => v.w) ?? [];
export const hat = (b: Bedingung, art: string, w: string): boolean => !!b.gruppen.find((g) => g.art === art)?.werte.some((v) => gleich(v.w, w));

const WORT: Record<Verknuepfung, string> = { und: 'UND', oder: 'ODER' };
/** Die ganze Bedingung als Satz, z. B. „Art: Firma UND (Gewerk: Dachdecker ODER NICHT Zimmerer)“. */
export function satz(b: Bedingung, titel: (art: string) => string, wertTitel: (art: string, w: string) => string = (_, w) => w): string {
  return b.gruppen.map((g, i) => {
    const t = g.werte.map((v) => (v.nicht ? 'NICHT ' : '') + wertText(v, (w) => wertTitel(g.art, w))).join(` ${WORT[g.op]} `);
    return (i ? `${WORT[b.zwischen[i - 1] ?? 'und']} ` : '') + `${titel(g.art)}: ${g.werte.length > 1 ? `(${t})` : t}`;
  }).join(' ');
}
export const wort = (v: Verknuepfung) => WORT[v];
/** Ein Wert, wie er im Kasten und im Satz steht. */
/** kurz: im Filterkasten (Umkreis als „+10 km“), sonst wie im Satz darunter */
export const wertText = (v: FilterWert, titel: (w: string) => string, kurz = false): string => (v.km ? (kurz ? umkreisKurz : umkreisText)({ km: v.km, um: v.um ?? '' }) : v.enthaelt ? `enthält „${v.w}“` : titel(v.w));

/** Umkreis zu einer Art (Spalte Ort): ersetzt einen schon gesetzten Umkreis dieser Art. */
export function umkreisDazu(b: Bedingung, art: string, u: Umkreis): Bedingung {
  const wert: FilterWert = { w: '', nicht: false, km: u.km, ...(u.um ? { um: u.um } : {}) };
  const i = b.gruppen.findIndex((g) => g.art === art);
  if (i < 0) return { gruppen: [...b.gruppen, { art, op: 'oder', werte: [wert] }], zwischen: b.gruppen.length ? [...b.zwischen, 'und'] : b.zwischen };
  return { ...b, gruppen: b.gruppen.map((g, n) => (n === i ? { ...g, werte: [...g.werte.filter((v) => !v.km), wert] } : g)) };
}

/** Spaltenfilter sammeln: „enthält text“ kommt zu den Werten dieser Art dazu (mit ODER), schon vorhandene bleiben. */
export function enthaeltDazu(b: Bedingung, art: string, text: string): Bedingung {
  const wert = { w: text.trim(), nicht: false, enthaelt: true };
  if (!wert.w) return b;
  const i = b.gruppen.findIndex((g) => g.art === art);
  if (i < 0) return { gruppen: [...b.gruppen, { art, op: 'oder', werte: [wert] }], zwischen: b.gruppen.length ? [...b.zwischen, 'und'] : b.zwischen };
  if (b.gruppen[i]!.werte.some((v) => v.enthaelt && gleich(v.w, wert.w))) return b;
  return { ...b, gruppen: b.gruppen.map((g, n) => (n === i ? { ...g, werte: [...g.werte, wert] } : g)) };
}

/** Passt der Text einer Zelle zum Spaltenfilter? „< 100“, „<= 5“, „> 3“, „= 12,5“ vergleichen Zahlen (deutsche Schreibweise), sonst müssen alle Wörter vorkommen. */
export function spalteFilterPasst(zelle: string, filter: string): boolean {
  const m = /^\s*(<=|>=|<|>|=)\s*(-?[\d.]*,?\d+)\s*$/.exec(filter);
  if (m) { const n = (x: string) => Number(x.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')), a = n(zelle), b = n(m[2]!); if (!/\d/.test(zelle) || Number.isNaN(a)) return false;
    return m[1] === '<' ? a < b : m[1] === '<=' ? a <= b : m[1] === '>' ? a > b : m[1] === '>=' ? a >= b : a === b; }
  const t = zelle.toLowerCase(); return filter.toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w));
}
