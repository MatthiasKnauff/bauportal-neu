// Ablage aufräumen (wie im alten Bauportal, Verwaltung → System, GO 05.12.2026): was auf dem Dateiserver nicht stimmt – nur gelesen,
// verschoben oder gelöscht wird nichts. Reine Auswertung ohne Dateiserver; das Einlesen macht server/ablagepruefung.ts.
// Funde je Art: doppelte Dateien (gleicher Inhalt, auch quer über Projekte), doppelte Ordner, Dateien am falschen Ort (fremdes
// Projektkürzel im Namen), verwaiste Ordner und Projekte ohne Ordner, Ordner der ersten Ebene ohne Projektnummer, alte Stände
// („…_old1“) und leere Ordner (ohne die Ordner der Projektvorlage). „Kein Problem“ merkt sich ein Fund an seinem Schlüssel.
// Zeitraum (06.12.2026): nur Funde, in denen seit dann etwas geändert oder hineinkopiert wurde (Datei: jüngeres aus Änderung und
// Erstellung; Ordner: das jüngste von ihm und den Dateien darunter); verglichen werden nur Größen mit einer jüngeren Datei.
// Neu nach Mock (entschieden 07.12.2026): „Nur in Ordnern mit Änderungen“ (Projektordner ohne Änderung im Zeitraum werden übersprungen,
// die geänderten stehen mit Anzahl und letzter Änderung in der Liste), je Fund eine Empfehlung und – wo es sicher geht – ein Schritt
// zum Ausführen (Pläne & Dateien: verschieben, in den Papierkorb; nur Administrator:innen, nie am Testserver), tiefe Suche über den
// Text der Dateien (PDF, Word, Excel, Mail – ohne Texterkennung): Projektnummer im Dokument passt nicht, Rechnung im Ausschreibungsordner.
import { ohneUmlaute, nummerUndName } from '../../kern/werttext';
import { PAPIERKORB } from '../../kern/ablageordner';
import { FASSUNGEN } from './office';
import { stamm, unwichtig } from '../projekte/projektordner';

export type FundArt = 'doppelt' | 'ordner' | 'ort' | 'inhalt' | 'verwaist' | 'ohne_nr' | 'alt' | 'leer';
export const FUND_ARTEN: Record<FundArt, string> = {
  doppelt: 'Doppelte Datei', ordner: 'Doppelter Ordner', ort: 'Am falschen Ort', inhalt: 'Inhalt passt nicht', verwaist: 'Verwaist', ohne_nr: 'Ohne Projektnummer', alt: 'Alter Stand', leer: 'Leerer Ordner',
};
/** Endungen, deren Text die tiefe Suche liest (wie der Dateidienst /texte). */
export const TEXT_ARTEN = /\.(pdf|docx|xlsx|eml|txt)$/i;
/** So viele Funde je Art werden gespeichert und gezeigt – gezählt wird alles. */
export const HOECHSTENS = 3000;

/** erstellt: Erstellzeit auf dem Dateiserver – eine Kopie behält das Änderungsdatum des Originals, bekommt aber eine neue Erstellzeit */
export interface Datei { pfad: string; groesse: number; geaendert: string; erstellt?: string }
export interface Fundzeile { pfad: string; groesse: number; geaendert: string; hinweis: string }
/** Ein Schritt in Pläne & Dateien (Pfade relativ zum Projektordner) – wie server/ablage.ts Schritt. */
export interface Ablageschritt { art: 'verschieben' | 'loeschen'; projekt: string; pfade: string[]; ziel?: string; zielProjekt?: string }
export interface Fund { schluessel: string; titel: string; text: string; zeilen: Fundzeile[]; art?: FundArt; rat?: string; aktion?: Ablageschritt; tief?: boolean;
  /** der Ordner der ersten Ebene, der zu keinem Projekt gehört – lässt sich als „kein Projektordner“ ausblenden (Wunsch 10.12.2026) */ ohneProjekt?: string }
/** Ein Projektordner mit Änderungen im Zeitraum: wie viele Dateien neu oder geändert, wann zuletzt, wie viele Funde. */
export interface Geaendert { ordner: string; dateien: number; zuletzt: string; funde: number }
export interface Auswertung { funde: Record<FundArt, Fund[]>; anzahl: Record<FundArt, number>; geaendert: Geaendert[]; uebersprungen: number }
/** Was eine Untersuchung gespeichert hat (Verwaltung → Ablage aufräumen). */
export interface Ergebnis extends Auswertung { zeit: string; wer: string; bereich: 'alles' | 'projekt' | 'auswahl'; seit?: string; ordner: number; dateien: number; bytes: number; dauer: number; fehlt: string[]; angehalten: boolean; /** aus der Vorabsuche übernommen: ihr Stand und wie viele Ordner nicht neu gelesen wurden */ vorab?: { zeit: string; ordner: number }; nurGeaendert?: boolean; tief?: boolean }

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
/** Name eines alten Stands: „Bericht_old1.pdf“, „Plan.old“, „Plan.pdf.old2“, Ordner „Fotos_old“ – am Ende des Namens oder vor der Endung. */
export const alterStand = (name: string) => /[._-]old\d*(\.[^.]+)?$/i.test(name);
/** Liegt die Datei in einem alten Stand (als Ordner oder im Dateinamen)? Der ist nie die richtige Fassung. */
const imAltenStand = (pfad: string) => pfad.split('/').some(alterStand);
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
  /** nur Projektordner (erste Ebene) mit einer Änderung im Zeitraum untersuchen */
  nurGeaendert?: boolean;
  /** Projekt (Kennung) je Ordner der ersten Ebene – nur dort gibt es Schritte zum Ausführen */
  ordnerProjekt?: Record<string, string>;
  /** tiefe Suche: Text je Datei */
  texte?: Map<string, string>;
}

const iso = (ms: number) => (ms ? new Date(ms).toISOString() : '');

export function auswerten(q: Pruefdaten): Auswertung {
  const funde = Object.fromEntries(Object.keys(FUND_ARTEN).map((k) => [k, [] as Fund[]])) as Record<FundArt, Fund[]>, ab = q.seit ? Date.parse(q.seit) : 0;
  const anzahl = Object.fromEntries(Object.keys(FUND_ARTEN).map((k) => [k, 0])) as Record<FundArt, number>;
  const fund = (art: FundArt, titel: string, text: string, zeilen: Fundzeile[], rat?: string, aktion?: Ablageschritt, tief?: boolean, immer?: boolean) => {
    if (!immer && ab && !zeilen.some((z) => (Date.parse(z.geaendert) || 0) >= ab)) return;   // Zeitraum: nichts seit dann geändert
    anzahl[art]++;
    if (funde[art].length >= HOECHSTENS) return;
    const f: Fund = { schluessel: schluessel(art, zeilen.length ? zeilen.map((z) => z.pfad) : [titel]), titel, text, zeilen, art,
      ...(rat ? { rat } : {}), ...(aktion ? { aktion } : {}), ...(tief ? { tief } : {}) };
    funde[art].push(f);
    return f;
  };
  const eigen = new Set(q.eigene ?? []), fremd = (pfad: string) => !eigen.has(pfad.split('/')[0]!);   // Ordner des Bauportals selbst: nicht untersuchen
  const alleDateien = q.dateien.filter((d) => mitzaehlen(d.pfad) && fremd(d.pfad)), alleOrdner = q.ordner.filter((o) => o && mitzaehlen(o) && fremd(o) && !/projektvorlage/i.test(o.split('/')[0]!));
  // Projektordner mit Änderungen im Zeitraum (Dateien neu oder geändert); „nur in Ordnern mit Änderungen“: die anderen übersprungen
  const top = (p: string) => p.split('/')[0]!, geaendertJe = new Map<string, { dateien: number; zuletzt: number }>();
  for (const d of alleDateien) {
    const z = zeitVon(d); if (!d.pfad.includes('/') || (ab && z < ab)) continue;
    const t = top(d.pfad), x = geaendertJe.get(t) ?? { dateien: 0, zuletzt: 0 }; x.dateien++; x.zuletzt = Math.max(x.zuletzt, z); geaendertJe.set(t, x);
  }
  const imBereich = (p: string) => !q.nurGeaendert || !ab || geaendertJe.has(top(p));
  const dateien = alleDateien.filter((d) => imBereich(d.pfad)), ordner = alleOrdner.filter(imBereich);
  const tops = [...new Set(alleOrdner.filter((o) => !o.includes('/')))];
  const projektVon = (p: string) => q.ordnerProjekt?.[top(p)];
  const rel = (p: string) => p.slice(top(p).length + 1);
  const ordnerDa = new Set(alleOrdner);
  /** Ordner eines anderen Projekts für einen Pfad: derselbe Unterordner dort, falls es ihn gibt */
  const zielBei = (kuerzel: string, p: string) => {
    const t = tops.find((o) => haupt(o) === kuerzel); if (!t) return null;
    const unter = eltern(rel(p)), ziel = unter && ordnerDa.has(`${t}/${unter}`) ? unter : '';
    return { top: t, ziel, projekt: q.ordnerProjekt?.[t] };
  };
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

  const ohne = (f: Fund | undefined, ordner: string) => { if (f) f.ohneProjekt = ordner; };
  /** Der Ordner gehört zu keinem Projekt im Bauportal: ohne Projekt gibt es keinen Papierkorb, also keinen Knopf – der Rat sagt, warum. */
  const ohneProjekt = (p: string, was: string) => `der Ordner „${top(p)}“ gehört zu keinem Projekt im Bauportal – am Projekt diesen Ordner wählen, dann räumt das Bauportal hier auf (${was})`;
  // doppelte Dateien: gleicher Inhalt – die größte Verschwendung zuerst
  const je = new Map<string, Datei[]>();
  // (alte Stände zählen hier nicht mit – sie stehen eigens unter „Alter Stand“)
  for (const d of dateien) { const s = q.summen.get(d.pfad); if (s && !imAltenStand(d.pfad)) je.set(s, [...(je.get(s) ?? []), d]); }
  for (const g of [...je.values()].filter((g) => g.length > 1).sort((a, b) => b[0]!.groesse * (b.length - 1) - a[0]!.groesse * (a.length - 1))) {
    const r = richtigZuerst(g), kopien = r.slice(1).filter((d) => top(d.pfad) === top(r[0]!.pfad)), pr = projektVon(r[0]!.pfad);
    const z = [zeile(r[0]!, 'vermutlich richtig'), ...r.slice(1).map((d) => zeile(d, wieAnders(r[0]!.pfad, d.pfad)))];
    if (kopien.length === r.length - 1 && pr) fund('doppelt', `${name(r[0]!.pfad)} · ${r.length} Kopien`, '', z, `${kopien.length === 1 ? 'die Kopie' : `die ${kopien.length} Kopien`} in den Papierkorb, „${name(r[0]!.pfad)}“ bleibt`,
      { art: 'loeschen', projekt: pr, pfade: kopien.map((d) => rel(d.pfad)) });
    // alles im selben Ordner, aber der gehört zu keinem Projekt im Bauportal: ohne Projekt gibt es keinen Papierkorb, also keinen Knopf
    else if (kopien.length === r.length - 1) ohne(fund('doppelt', `${name(r[0]!.pfad)} · ${r.length} Kopien`, '', z, ohneProjekt(r[0]!.pfad, 'Kopien in den Papierkorb')), top(r[0]!.pfad));
    else fund('doppelt', `${name(r[0]!.pfad)} · ${r.length} Kopien`, '', z, 'prüfen, welche Fassung gilt – Kopien in anderen Projekten von Hand entfernen');
  }

  // doppelte Ordner: Geschwister mit gleichem Namen bis auf Kürzel und Schreibweise, Ordner im gleichnamigen Ordner, gleicher Inhalt
  const gemeldet = new Set<string>(), geschwister = new Map<string, string[]>();
  for (const o of ordner) { const k = norm(name(o)); if (k.length >= 3) { const s = `${eltern(o)}\n${k}`; geschwister.set(s, [...(geschwister.get(s) ?? []), o]); } }
  for (const gl of geschwister.values()) if (gl.length > 1) {
    const s = [...gl].sort();
    fund('ordner', s.map(name).join(' · '), 'gleicher Name bis auf Kürzel und Schreibweise', s.map(ordnerzeile), 'von Hand zusammenführen: den Inhalt in einen Ordner, den anderen danach löschen'); s.forEach((o) => gemeldet.add(o));
  }
  for (const o of ordner) {
    const v = eltern(o);
    if (v && !gemeldet.has(o) && norm(name(o)) && norm(name(o)) === norm(name(v))) { fund('ordner', `${name(o)} im gleichnamigen Ordner`, 'Ordner im Ordner mit demselben Namen', [ordnerzeile(o)], 'den Inhalt eine Ebene höher legen, den leeren Ordner löschen'); gemeldet.add(o); }
  }
  const inhalt = new Map<string, string[]>();
  for (const [o, h] of abdruck) if ((unter.get(o) ?? 0) >= 3) { const k = `${unter.get(o)}:${h}`; inhalt.set(k, [...(inhalt.get(k) ?? []), o]); }
  for (const roh of inhalt.values()) {
    const gl = roh.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)).filter((o, _, alle) => !alle.some((x) => x !== o && o.startsWith(`${x}/`)));
    if (gl.length > 1 && !gl.every((o) => gemeldet.has(o))) fund('ordner', `${name(gl[0]!)} · gleicher Inhalt an ${gl.length} Stellen`, `${unter.get(gl[0]!)} gleiche Dateien`, gl.map(ordnerzeile), 'eine Stelle behalten, die anderen von Hand löschen');
  }

  // Empfehlung „zum Projekt mit dem Kürzel“: derselbe Unterordner dort, sonst dessen Projektordner
  const rueber = (p: string, k: string): [string, Ablageschritt?] => {
    const z = zielBei(k, p), pr = projektVon(p);
    if (!z) return [`in den Ordner von ${k} verschieben (dort gibt es keinen Projektordner)`];
    const wohin = z.ziel ? `${z.top}/${z.ziel}` : z.top;
    return [`nach „${wohin}“ verschieben`, pr && z.projekt ? { art: 'verschieben', projekt: pr, pfade: [rel(p)], ziel: z.ziel, zielProjekt: z.projekt } : undefined];
  };
  // am falschen Ort: fremdes Projektkürzel im Dateinamen
  for (const d of dateien) {
    const k = haupt(name(d.pfad)), o = kuerzelDarueber(d.pfad);
    if (k && o && k !== o) fund('ort', name(d.pfad), `Kürzel ${k} im Namen, liegt bei ${o}`, [zeile(d, `gehört vermutlich zu ${k}`)], ...rueber(d.pfad, k));
  }

  // tiefe Suche: was im Text steht – fremde Projektnummer (mindestens zweimal, die eigene gar nicht), Rechnung im Ausschreibungsordner
  if (q.texte) {
    const codes = new Set(q.projekte.map((p) => haupt(p.nummer)).filter(Boolean));
    for (const d of dateien) {
      const t = q.texte.get(d.pfad); if (!t) continue;
      const eigen = kuerzelDarueber(d.pfad), zahl = new Map<string, number>();
      for (const m of t.matchAll(/\b([A-Z]{1,3}\d{2,5})\b/g)) if (codes.has(m[1]!)) zahl.set(m[1]!, (zahl.get(m[1]!) ?? 0) + 1);
      const [fremdK, n] = [...zahl].filter(([k]) => k !== eigen).sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
      if (eigen && fremdK && n >= 2 && !zahl.get(eigen) && haupt(name(d.pfad)) !== fremdK) {
        fund('inhalt', name(d.pfad), `Im Dokument steht ${n}× ${fremdK}, liegt bei ${eigen}`, [zeile(d, `gehört vermutlich zu ${fremdK}`)], ...rueber(d.pfad, fremdK), true);
        continue;
      }
      const kopf = t.slice(0, 1500);
      if (/ausschreibung|angebot/i.test(eltern(d.pfad)) && /(abschlags|schluss|teilschluss)rechnung|rechnungs-?\s?(nr|nummer)/i.test(kopf) && !/\bangebot\b/i.test(kopf.slice(0, 400))) {
        const ziel = ordner.filter((o) => top(o) === top(d.pfad) && /rechnung/.test(norm(name(o)))).sort((a, b) => a.length - b.length)[0], pr = projektVon(d.pfad);
        fund('inhalt', name(d.pfad), 'Rechnung im Ordner der Ausschreibung', [zeile(d, 'eine Rechnung')], ziel ? `nach „${ziel}“ verschieben` : 'in den Ordner der Rechnungsprüfung verschieben',
          ziel && pr ? { art: 'verschieben', projekt: pr, pfade: [rel(d.pfad)], ziel: rel(ziel) } : undefined, true);
      }
    }
  }

  // erste Ebene: verwaiste Projektordner, Ordner ohne Projektnummer, Projekte ohne Ordner
  if (!q.nurEiner) {
    const codes = new Set(q.projekte.map((p) => haupt(p.nummer)).filter(Boolean));
    const oben = ordner.filter((o) => !o.includes('/')).sort((a, b) => a.localeCompare(b, 'de'));
    const eingetragen = new Set(q.projekte.map((p) => (p.ordner ?? '').split('/')[0]!).filter(Boolean));   // am Projekt gewählter Ordner gehört dazu
    for (const o of oben) {
      if (eingetragen.has(o)) continue;
      const k = haupt(o);
      if (k && !codes.has(k)) ohne(fund('verwaist', o, 'Projektordner ohne Projekt im Bauportal', [ordnerzeile(o)], 'Projekt im Bauportal anlegen oder den Ordner ins Archiv legen'), o);
      else if (!k) {
        const n = norm(o), best = q.projekte.map((p) => ({ p, r: aehnlich(n, norm(p.name)) })).sort((a, b) => b.r - a.r)[0];
        ohne(fund('ohne_nr', o, best && best.r >= 0.6 ? `vermutlich ${nummerUndName(best.p)}` : 'kein passendes Projekt gefunden', [ordnerzeile(o)],
          best && best.r >= 0.6 ? `auf dem Dateiserver in „${haupt(best.p.nummer)} ${o}“ umbenennen` : 'Projektnummer voranstellen oder ins Archiv legen'), o);
      }
    }
    const da = new Set(oben.map(haupt));
    for (const p of q.projekte) {
      const k = haupt(p.nummer);
      if (k && !p.archiviert && !da.has(k) && !p.ordner) fund('verwaist', nummerUndName(p), 'Projekt im Bauportal ohne Ordner auf dem Dateiserver', [{ pfad: nummerUndName(p), groesse: 0, geaendert: '', hinweis: 'Ordner fehlt' }], 'am Projekt den Ordner wählen oder anlegen');
    }
  }

  const weg = (p: string): Ablageschritt | undefined => { const pr = projektVon(p); return pr && p.includes('/') ? { art: 'loeschen', projekt: pr, pfade: [rel(p)] } : undefined; };

  // alte Stände („…_old1“, „….old“ – 08.12.2026: immer zum Löschen vorschlagen, auch wenn sie lange vor dem Zeitraum entstanden sind):
  // ein alter Ordner als Ganzes, sonst die einzelne Datei
  const altOrdner = ordner.filter((o) => o.includes('/') && alterStand(name(o)) && !imAltenStand(eltern(o)));
  for (const o of altOrdner) fund('alt', name(o), 'alter Stand (Ordner)', [ordnerzeile(o)], weg(o) ? 'in den Papierkorb' : ohneProjekt(o, 'in den Papierkorb'), weg(o), false, true);
  for (const d of dateien) if (d.pfad.includes('/') && alterStand(name(d.pfad)) && !imAltenStand(eltern(d.pfad))) fund('alt', name(d.pfad), 'alter Stand', [zeile(d)], weg(d.pfad) ? 'in den Papierkorb' : ohneProjekt(d.pfad, 'in den Papierkorb'), weg(d.pfad), false, true);

  // leere Ordner: nur der oberste, ohne die Ordner der Projektvorlage
  const gewollt = new Set(q.vorlage.map((v) => norm(name(v))).filter(Boolean));
  const leer = new Set(ordner.filter((o) => o.includes('/') && !unter.get(o) && !gewollt.has(norm(name(o)))));
  for (const o of [...leer].sort()) if (!leer.has(eltern(o))) fund('leer', name(o), 'nicht aus der Projektvorlage', [{ pfad: o, groesse: 0, geaendert: iso(neu.get(o) ?? 0), hinweis: 'leer' }], 'in den Papierkorb', weg(o));

  // geänderte Projektordner mit der Zahl ihrer Funde, das Neueste zuerst
  const fundeJe = new Map<string, number>();
  for (const l of Object.values(funde)) for (const f of l) for (const t of new Set(f.zeilen.map((z) => top(z.pfad)))) fundeJe.set(t, (fundeJe.get(t) ?? 0) + 1);
  const geaendert = [...geaendertJe].map(([o, x]) => ({ ordner: o, dateien: x.dateien, zuletzt: iso(x.zuletzt), funde: fundeJe.get(o) ?? 0 })).sort((a, b) => b.zuletzt.localeCompare(a.zuletzt));
  const uebersprungen = q.nurGeaendert && ab ? tops.filter((t) => !geaendertJe.has(t)).length : 0;
  return { funde, anzahl, geaendert, uebersprungen };
}
