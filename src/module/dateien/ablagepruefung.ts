// Ablage aufräumen (wie im alten Bauportal, Verwaltung → System, GO 05.12.2026): was auf dem Dateiserver nicht stimmt – nur gelesen,
// verschoben oder gelöscht wird nichts. Reine Auswertung ohne Dateiserver; das Einlesen macht server/ablagepruefung.ts.
// Funde je Art: doppelte Dateien (gleicher Inhalt, auch quer über Projekte), doppelte Ordner, Dateien am falschen Ort (fremdes
// Projektkürzel im Namen), verwaiste Ordner und Projekte ohne Ordner, Ordner der ersten Ebene ohne Projektnummer, alte Stände
// („…_old1“) und leere Ordner (ohne die Ordner der Projektvorlage). „Kein Problem“ merkt sich ein Fund an seinem Schlüssel.
// Zeitraum (06.12.2026): nur Funde, in denen seit dann etwas geändert oder hineinkopiert wurde (Datei: jüngeres aus Änderung und
// Erstellung; Ordner: das jüngste von ihm und den Dateien darunter); verglichen werden nur Größen mit einer jüngeren Datei.
import { ohneUmlaute, nummerUndName } from '../../kern/werttext';
import { PAPIERKORB } from '../../kern/ablageordner';
import { FASSUNGEN } from './office';
import { stamm, unwichtig } from '../projekte/projektordner';

export type FundArt = 'doppelt' | 'ordner' | 'ort' | 'verwaist' | 'ohne_nr' | 'alt' | 'leer';
export const FUND_ARTEN: Record<FundArt, string> = {
  doppelt: 'Doppelte Dateien', ordner: 'Doppelte Ordner', ort: 'Am falschen Ort', verwaist: 'Verwaist', ohne_nr: 'Ohne Projektnummer', alt: 'Alte Stände (_old)', leer: 'Leere Ordner',
};
/** So viele Funde je Art werden gespeichert und gezeigt – gezählt wird alles. */
export const HOECHSTENS = 3000;

/** erstellt: Erstellzeit auf dem Dateiserver – eine Kopie behält das Änderungsdatum des Originals, bekommt aber eine neue Erstellzeit */
export interface Datei { pfad: string; groesse: number; geaendert: string; erstellt?: string }
export interface Fundzeile { pfad: string; groesse: number; geaendert: string; hinweis: string }
export interface Fund { schluessel: string; titel: string; text: string; zeilen: Fundzeile[] }
export interface Auswertung { funde: Record<FundArt, Fund[]>; anzahl: Record<FundArt, number> }
/** Was eine Untersuchung gespeichert hat (Verwaltung → Ablage aufräumen). */
export interface Ergebnis extends Auswertung { zeit: string; wer: string; bereich: 'alles' | 'projekt'; seit?: string; ordner: number; dateien: number; bytes: number; dauer: number; fehlt: string[]; angehalten: boolean }

/** Ordner, die nie mitzählen (Papierkörbe, frühere Fassungen, Systemordner). */
const AUSSEN = new Set(['$recycle.bin', '#recycle', '@eadir', '.snapshot', 'system volume information', PAPIERKORB.toLowerCase(), FASSUNGEN.toLowerCase(), 'papierkorb']);
export const mitzaehlen = (pfad: string) => !pfad.split('/').some((t) => AUSSEN.has(t.toLowerCase())) && !unwichtig(pfad.split('/').at(-1) ?? '');

/** Hauptkürzel am Anfang eines Namens: „A450.7 Kordts“ → „A450“; kein Datum („2026-11-12“) und kein „EG“. */
export const haupt = (name: string) => /^([A-Za-z]{1,3}\d{2,5})(?:\.\d+)*(?=$|[\s._-])/.exec((name ?? '').trim())?.[1]?.toUpperCase() ?? '';
/** Ordnername zum Vergleichen: ohne Kürzel, Groß/Klein, Umlaute und Satzzeichen („A483 8.Fotos+Bautagebuch“ → „8fotosbautagebuch“). */
export const norm = (name: string) => ohneUmlaute(stamm(name)).normalize('NFKD').replace(/[^a-z0-9]/g, '');

/** Schlüssel eines Funds: Art und Pfade (Reihenfolge egal) – bleibt bei der nächsten Untersuchung gleich. */
export function schluessel(art: FundArt, pfade: string[]): string {
  let h = 0x811c9dc5, g = 0x01000193;
  for (const ch of `${art}\n${[...pfade].sort().join('\n')}`) { const c = ch.codePointAt(0)!; h = Math.imul(h ^ c, 0x01000193) >>> 0; g = Math.imul(g ^ c, 0x811c9dc5) >>> 0; }
  return `${art}:${h.toString(16).padStart(8, '0')}${g.toString(16).padStart(8, '0')}`;
}

/** Zeitraum (06.12.2026, wie im alten Bauportal): 1 Tag · 1 Woche · 1 Monat · 1 Jahr zurück, frei ab einem Tag, oder alles. */
export const ZEITRAUM = { tag: '1 Tag', woche: '1 Woche', monat: '1 Monat', jahr: '1 Jahr', frei: 'frei …', alles: 'alles' } as const;
export type Zeitraum = keyof typeof ZEITRAUM;
const TAGE: Partial<Record<Zeitraum, number>> = { tag: 1, woche: 7, monat: 30, jahr: 365 };
/** Zeitraum → Zeitpunkt (ISO) oder '' = alles; frei ohne gültiges Datum → null (die Seite fragt nach dem Datum). */
export function seitAus(zeitraum: unknown, ab: unknown, jetzt = Date.now()): string | null {
  const t = TAGE[zeitraum as Zeitraum];
  if (t) return new Date(jetzt - t * 86400000).toISOString();
  if (zeitraum === 'frei') return typeof ab === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ab) ? new Date(`${ab}T00:00:00`).toISOString() : null;
  return '';
}
/** Datum einer Datei: das jüngere aus Änderung und Erstellung (ms) – eine frische Kopie zählt als neu und nie als Original. */
export const zeitVon = (d: { geaendert: string; erstellt?: string }) => Math.max(Date.parse(d.geaendert) || 0, Date.parse(d.erstellt ?? '') || 0);

/** Dateien gleicher Größe (über 0 Byte) – nur von denen braucht es eine Prüfsumme; mit seit nur Größen, unter denen eine Datei seit dann geändert wurde. */
export function gleicheGroesse(dateien: Datei[], seit = ''): Datei[][] {
  const je = new Map<number, Datei[]>(), ab = seit ? Date.parse(seit) : 0;
  for (const d of dateien) if (d.groesse > 0) je.set(d.groesse, [...(je.get(d.groesse) ?? []), d]);
  return [...je.values()].filter((g) => g.length > 1 && (!ab || g.some((d) => zeitVon(d) >= ab)));
}

const name = (p: string) => p.split('/').at(-1) ?? p;
const eltern = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
/** Hauptkürzel des nächsten Ordners mit Kürzel über einer Datei. */
const kuerzelDarueber = (p: string) => p.split('/').slice(0, -1).reverse().map(haupt).find(Boolean) ?? '';

/** Ähnlichkeit zweier Wörter (Bigramme, 0 … 1) – für „vermutlich Projekt …“. */
function aehnlich(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const bi = (t: string) => { const m = new Map<string, number>(); for (let i = 0; i < t.length - 1; i++) { const x = t.slice(i, i + 2); m.set(x, (m.get(x) ?? 0) + 1); } return m; };
  const x = bi(a), y = bi(b);
  let gleich = 0;
  for (const [k, n] of x) gleich += Math.min(n, y.get(k) ?? 0);
  return (2 * gleich) / Math.max(1, a.length - 1 + b.length - 1);
}

/** Die vermutlich richtige Datei einer Gruppe zuerst: Kürzel im Namen passt zum Ordner, dann die älteste, dann der kürzeste Pfad. */
function richtigZuerst(g: Datei[]): Datei[] {
  const passt = (d: Datei) => { const k = haupt(name(d.pfad)); return k && k === kuerzelDarueber(d.pfad) ? 0 : 1; };
  return [...g].sort((a, b) => passt(a) - passt(b) || zeitVon(a) - zeitVon(b) || a.pfad.length - b.pfad.length || a.pfad.localeCompare(b.pfad));
}
function wieAnders(o: string, d: string): string {
  const to = o.split('/'), td = d.split('/');
  if (to[0] !== td[0]) return haupt(to[0]!) || haupt(td[0]!) ? 'anderes Projekt' : 'anderer Ordner oben';
  if (td.slice(0, -1).some((t, i) => i > 0 && norm(t) && norm(t) === norm(td[i - 1]!))) return 'doppelter Ordner';
  return to.at(-1) !== td.at(-1) ? 'anderer Name' : 'andere Stelle';
}

export interface Pruefdaten {
  dateien: Datei[];
  ordner: string[];
  /** Prüfsumme je Pfad (nur für Dateien gleicher Größe) */
  summen: Map<string, string>;
  /** Projekte des Bauportals: Nummer, Name, archiviert, der eingetragene Ordner (falls einer gewählt ist) */
  projekte: { nummer: string; name: string; archiviert?: boolean; ordner?: string }[];
  /** Namen der Ordner in der Projektvorlage – leer sind die gewollt */
  vorlage: string[];
  /** Ordner der ersten Ebene, die das Bauportal selbst anlegt (z. B. die Datensicherung) – kein Fund */
  eigene?: string[];
  /** nur ein Projektordner untersucht: keine Aussagen über die erste Ebene (verwaist, ohne Nummer) */
  nurEiner?: boolean;
  /** Änderungszeit der Ordner (ISO) – ein Ordnerfund trägt das jüngste Datum von ihm und den Dateien darunter */
  ordnerzeit?: Record<string, string>;
  /** Zeitraum: nur Funde mit einer Änderung seit dann (ISO); leer = alles */
  seit?: string;
}

const iso = (ms: number) => (ms ? new Date(ms).toISOString() : '');

export function auswerten(q: Pruefdaten): Auswertung {
  const funde = Object.fromEntries(Object.keys(FUND_ARTEN).map((k) => [k, [] as Fund[]])) as Record<FundArt, Fund[]>, ab = q.seit ? Date.parse(q.seit) : 0;
  const anzahl = Object.fromEntries(Object.keys(FUND_ARTEN).map((k) => [k, 0])) as Record<FundArt, number>;
  const fund = (art: FundArt, titel: string, text: string, zeilen: Fundzeile[]) => {
    if (ab && !zeilen.some((z) => (Date.parse(z.geaendert) || 0) >= ab)) return;   // Zeitraum: nichts seit dann geändert
    anzahl[art]++;
    if (funde[art].length < HOECHSTENS) funde[art].push({ schluessel: schluessel(art, zeilen.length ? zeilen.map((z) => z.pfad) : [titel]), titel, text, zeilen });
  };
  const eigen = new Set(q.eigene ?? []), fremd = (pfad: string) => !eigen.has(pfad.split('/')[0]!);   // Ordner des Bauportals selbst: nicht untersuchen
  const dateien = q.dateien.filter((d) => mitzaehlen(d.pfad) && fremd(d.pfad)), ordner = q.ordner.filter((o) => o && mitzaehlen(o) && fremd(o) && !/projektvorlage/i.test(o.split('/')[0]!));
  const zeile = (d: Datei, hinweis = ''): Fundzeile => ({ pfad: d.pfad, groesse: d.groesse, geaendert: iso(zeitVon(d)), hinweis });

  // Dateien darunter (gesamt) und je Ordner ein Fingerabdruck seines Inhalts (Pfad darin und Größe, Reihenfolge egal)
  const unter = new Map<string, number>(), abdruck = new Map<string, number>();
  const neu = new Map<string, number>(Object.entries(q.ordnerzeit ?? {}).map(([o, z]) => [o, Date.parse(z) || 0]));   // jüngstes Datum je Ordner
  for (const d of dateien) {
    const t = d.pfad.split('/'), z = zeitVon(d);
    for (let i = 1; i < t.length; i++) {
      const o = t.slice(0, i).join('/'), rest = `${t.slice(i).join('/')}\0${d.groesse}`;
      let h = 0x811c9dc5; for (const ch of rest) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
      unter.set(o, (unter.get(o) ?? 0) + 1); abdruck.set(o, ((abdruck.get(o) ?? 0) ^ h) >>> 0);
      if (z > (neu.get(o) ?? 0)) neu.set(o, z);
    }
  }
  const ordnerzeile = (o: string): Fundzeile => ({ pfad: o, groesse: 0, geaendert: iso(neu.get(o) ?? 0), hinweis: `${unter.get(o) ?? 0} Dateien` });

  // doppelte Dateien: gleicher Inhalt – die größte Verschwendung zuerst
  const je = new Map<string, Datei[]>();
  for (const d of dateien) { const s = q.summen.get(d.pfad); if (s) je.set(s, [...(je.get(s) ?? []), d]); }
  for (const g of [...je.values()].filter((g) => g.length > 1).sort((a, b) => b[0]!.groesse * (b.length - 1) - a[0]!.groesse * (a.length - 1))) {
    const r = richtigZuerst(g);
    fund('doppelt', `${name(r[0]!.pfad)} · ${r.length} Kopien`, '', [zeile(r[0]!, 'vermutlich richtig'), ...r.slice(1).map((d) => zeile(d, wieAnders(r[0]!.pfad, d.pfad)))]);
  }

  // doppelte Ordner: Geschwister mit gleichem Namen bis auf Kürzel und Schreibweise, Ordner im gleichnamigen Ordner, gleicher Inhalt
  const gemeldet = new Set<string>(), geschwister = new Map<string, string[]>();
  for (const o of ordner) { const k = norm(name(o)); if (k.length >= 3) { const s = `${eltern(o)}\n${k}`; geschwister.set(s, [...(geschwister.get(s) ?? []), o]); } }
  for (const gl of geschwister.values()) if (gl.length > 1) {
    const s = [...gl].sort();
    fund('ordner', s.map(name).join(' · '), 'gleicher Name bis auf Kürzel und Schreibweise', s.map(ordnerzeile)); s.forEach((o) => gemeldet.add(o));
  }
  for (const o of ordner) {
    const v = eltern(o);
    if (v && !gemeldet.has(o) && norm(name(o)) && norm(name(o)) === norm(name(v))) { fund('ordner', `${name(o)} im gleichnamigen Ordner`, 'Ordner im Ordner mit demselben Namen', [ordnerzeile(o)]); gemeldet.add(o); }
  }
  const inhalt = new Map<string, string[]>();
  for (const [o, h] of abdruck) if ((unter.get(o) ?? 0) >= 3) { const k = `${unter.get(o)}:${h}`; inhalt.set(k, [...(inhalt.get(k) ?? []), o]); }
  for (const roh of inhalt.values()) {
    const gl = roh.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)).filter((o, _, alle) => !alle.some((x) => x !== o && o.startsWith(`${x}/`)));
    if (gl.length > 1 && !gl.every((o) => gemeldet.has(o))) fund('ordner', `${name(gl[0]!)} · gleicher Inhalt an ${gl.length} Stellen`, `${unter.get(gl[0]!)} gleiche Dateien`, gl.map(ordnerzeile));
  }

  // am falschen Ort: fremdes Projektkürzel im Dateinamen
  for (const d of dateien) {
    const k = haupt(name(d.pfad)), o = kuerzelDarueber(d.pfad);
    if (k && o && k !== o) fund('ort', name(d.pfad), `Kürzel ${k} im Namen, liegt bei ${o}`, [zeile(d, `gehört vermutlich zu ${k}`)]);
  }

  // erste Ebene: verwaiste Projektordner, Ordner ohne Projektnummer, Projekte ohne Ordner
  if (!q.nurEiner) {
    const codes = new Set(q.projekte.map((p) => haupt(p.nummer)).filter(Boolean));
    const oben = ordner.filter((o) => !o.includes('/')).sort((a, b) => a.localeCompare(b, 'de'));
    const eingetragen = new Set(q.projekte.map((p) => (p.ordner ?? '').split('/')[0]!).filter(Boolean));   // am Projekt gewählter Ordner gehört dazu
    for (const o of oben) {
      if (eingetragen.has(o)) continue;
      const k = haupt(o);
      if (k && !codes.has(k)) fund('verwaist', o, 'Projektordner ohne Projekt im Bauportal', [ordnerzeile(o)]);
      else if (!k) {
        const n = norm(o), best = q.projekte.map((p) => ({ p, r: aehnlich(n, norm(p.name)) })).sort((a, b) => b.r - a.r)[0];
        fund('ohne_nr', o, best && best.r >= 0.6 ? `vermutlich ${nummerUndName(best.p)}` : 'kein passendes Projekt gefunden', [ordnerzeile(o)]);
      }
    }
    const da = new Set(oben.map(haupt));
    for (const p of q.projekte) {
      const k = haupt(p.nummer);
      if (k && !p.archiviert && !da.has(k) && !p.ordner) fund('verwaist', nummerUndName(p), 'Projekt im Bauportal ohne Ordner auf dem Dateiserver', [{ pfad: nummerUndName(p), groesse: 0, geaendert: '', hinweis: 'Ordner fehlt' }]);
    }
  }

  // alte Stände (Bautagebuch „…_old1.pdf“, alte Fototag-Ordner „…_old2“)
  const ALT = /_old\d*$/i;
  for (const d of dateien) { const n = name(d.pfad); if (/\.pdf$/i.test(n) && ALT.test(n.slice(0, -4))) fund('alt', n, 'alter Stand des Bautagebuchs', [zeile(d)]); }
  for (const o of ordner) if (ALT.test(name(o))) fund('alt', name(o), 'alter Fototag-Ordner', [ordnerzeile(o)]);

  // leere Ordner: nur der oberste, ohne die Ordner der Projektvorlage
  const gewollt = new Set(q.vorlage.map((v) => norm(name(v))).filter(Boolean));
  const leer = new Set(ordner.filter((o) => o.includes('/') && !unter.get(o) && !gewollt.has(norm(name(o)))));
  for (const o of [...leer].sort()) if (!leer.has(eltern(o))) fund('leer', name(o), '', [{ pfad: o, groesse: 0, geaendert: iso(neu.get(o) ?? 0), hinweis: 'leer' }]);
  return { funde, anzahl };
}
