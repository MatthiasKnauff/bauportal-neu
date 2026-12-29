// Zeiten (wie bisher, App „Zeiten“): Arbeitszeit (Kommen, Gehen, Pause, Abwesenheit) und Projektzeiten je Tätigkeit (Leistungsphase).
// Hier die reine Rechnung – im Browser und in den Tests gleich: Sollzeit je Tag (Arbeitstage, Feiertage des Bundeslands), Takt und
// Ordnen der Zeiten (Überschneidungen, Gleiches verbinden), Pause (Lücken, gesetzliche Mindestpause, Vorgabe), Ist, Zeitkonto und Urlaub.
// Gezählt wird erst, was bestätigt ist; Abwesenheiten wirken nach ihrer Art (Urlaub, Krank, Ausgleich, ohne Soll).
import { datumText, plusTage } from '../../kern/datum';
import { feiertage, tagAus, wochentag } from '../bauzeitenplan/kalender';
import { jsonAus, rund2 } from '../../kern/werttext';

/** Aus einer Spanne [von, bis] herausnehmen, was belegt ist – übrig bleiben die freien Stücke. */
export function ohneBelegt(spanne: [number, number], belegt: Iterable<[number, number]>): [number, number][] {
  let teile: [number, number][] = [spanne];
  for (const [v, z] of belegt) teile = teile.flatMap(([a, e]): [number, number][] => (z <= a || v >= e ? [[a, e]] : [...(v > a ? [[a, v] as [number, number]] : []), ...(z < e ? [[z, e] as [number, number]] : [])]));
  return teile;
}

export const ARTEN: [string, string][] = [['lph1', 'LPh 1 Grundlagenermittlung'], ['lph2', 'LPh 2 Vorplanung'], ['lph3', 'LPh 3 Entwurfsplanung'],
  ['lph4', 'LPh 4 Genehmigungsplanung'], ['lph5', 'LPh 5 Ausführungsplanung'], ['lph6', 'LPh 6 Vorbereitung der Vergabe'], ['lph7', 'LPh 7 Mitwirkung bei der Vergabe'],
  ['lph8', 'LPh 8 Objektüberwachung'], ['lph9', 'LPh 9 Objektbetreuung'], ['fahrt', 'Fahrt'], ['buero', 'Büro / Organisation'], ['sonst', 'Sonstiges']];
export const ABW: [string, string][] = [['urlaub', 'Urlaub'], ['urlaub_halb', 'Urlaub (halber Tag)'], ['krank', 'Krank'], ['frei', 'Frei / Ausgleich'],
  ['schule', 'Fortbildung'], ['kind_krank', 'Kind krank'], ['sonderurlaub', 'Sonderurlaub'], ['elternzeit', 'Elternzeit'], ['unbezahlt', 'Unbezahlt frei'], ['berufsschule', 'Berufsschule']];
/** Wirkung je Abwesenheit aufs Zeitkonto: arbeitszeit = Soll erfüllt · urlaub = Soll erfüllt, zieht Urlaub ab · ausgleich = aus dem Zeitkonto
 *  (Soll bleibt, Saldo sinkt) · ohne_soll = kein Soll an dem Tag (Saldo bleibt). */
export const WIRKUNG: Record<string, 'arbeitszeit' | 'urlaub' | 'ausgleich' | 'ohne_soll'> = { urlaub: 'urlaub', urlaub_halb: 'urlaub', krank: 'arbeitszeit', frei: 'ausgleich',
  schule: 'arbeitszeit', kind_krank: 'ohne_soll', sonderurlaub: 'arbeitszeit', elternzeit: 'ohne_soll', unbezahlt: 'ohne_soll', berufsschule: 'arbeitszeit' };
export const TAKTE = [5, 10, 15, 30];
/** Richtung einer Fahrt (Stoppuhr „Fahrt …“ in Zeiten und unterwegs auf der Baustelle) */
export const RICHTUNG: Record<string, string> = { hin: 'zur Baustelle', zurueck: 'zurück ins Büro', andere: 'Fahrt' };
export const PAUSE_LUECKE = 15;   // Minuten: so große Lücken zwischen den Zeiten zählen als Pause

/** Arbeitszeit eines Wochentags: von, bis, Pause ab (pb) und Dauer (pd, Minuten). */
export interface Wochentag { von: string; bis: string; pb: string; pd: number }
export type Arbeitszeit = Record<string, Wochentag>;   // „0“ = Montag … „6“ = Sonntag
/** Vorgabe des Büros (wie bisher): Mo–Do 08:00–16:30 mit 30 Minuten Pause ab 13:00, Fr 08:00–14:00 ohne Pause. */
export const ARBEITSZEIT_AB_WERK: Arbeitszeit = { 0: { von: '08:00', bis: '16:30', pb: '13:00', pd: 30 }, 1: { von: '08:00', bis: '16:30', pb: '13:00', pd: 30 },
  2: { von: '08:00', bis: '16:30', pb: '13:00', pd: 30 }, 3: { von: '08:00', bis: '16:30', pb: '13:00', pd: 30 }, 4: { von: '08:00', bis: '14:00', pb: '', pd: 0 } };

/** Arbeitszeitmodell einer Person (zeit_person); leere Angaben: wie das Büro. */
export interface Person { soll_woche: number; tage: string; urlaub: number; saldo_start: number; ab: string; aus: boolean; arbeitszeit: Arbeitszeit | null; uebertrag: number }
export const PERSON_AB_WERK: Person = { soll_woche: 40, tage: '01234', urlaub: 30, saldo_start: 0, ab: '', aus: false, arbeitszeit: null, uebertrag: 0 };

/** Ein Tag (zeit_tag) und eine Zeit (zeit_eintrag) – Uhrzeiten als „HH:MM“. */
export interface Tag { tag: string; kommen: string; gehen: string; pause: number | null; pausen: [number, number][] | null; abw: string; notiz: string; bestaetigt: string }
/** Pausen eines Tages als Zeiträume (Minuten) aus dem Feld „pausen“ – null: keine gesetzt (dann gilt die Vorgabe). */
export function pausenLesen(t: unknown): [number, number][] | null {
  if (t == null || t === '') return null;
  const v = jsonAus<unknown>(t, null); return Array.isArray(v) ? (v as unknown[]).filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]) && (x[1] as number) > (x[0] as number)).slice(0, 6).sort((a, b) => a[0] - b[0]) : null;
}
export interface Eintrag { id?: string; von: string; bis: string; projekt: string; art: string; notiz: string; quelle: string }

export const minuten = (s: unknown): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && v <= 24 * 60 ? v : null;
};
export const hm = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** Eingabe wie „8“, „830“, „8.30“, „8:30“ → „08:30“; sonst null. */
export function uhrzeitLesen(t: string): string | null {
  const s = t.trim().replace(/[.,h]/g, ':');
  const m = /^(\d{1,2})(?::?(\d{2}))?$/.exec(s);
  if (!m) return null;
  const v = Number(m[1]) * 60 + Number(m[2] ?? 0);
  return Number(m[2] ?? 0) < 60 && v <= 24 * 60 ? hm(v) : null;
}
/** Minuten als Dauer „7:45“ (mit Vorzeichen für den Saldo). */
export const dauer = (m: number, vorzeichen = false): string => `${m < 0 ? '−' : vorzeichen && m > 0 ? '+' : ''}${Math.floor(Math.abs(m) / 60)}:${String(Math.abs(m) % 60).padStart(2, '0')}`;

/** Kalender des Büros: Bundesland (gesetzliche Feiertage) und die eigenen arbeitsfreien Tage aus den Einstellungen (Wunsch 14.12.2026). */
export interface Kalender { land: string; frei: Map<string, string> }
const DATUM = /(\d{1,2})\.(\d{1,2})\.(\d{4})/;
const iso = (m: RegExpMatchArray) => `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
/** Arbeitsfreie Tage, je Zeile „24.12.2026 Heiligabend“ oder ein Zeitraum „27.12.2026 – 30.12.2026 Betriebsruhe“ (auch „-“ oder „bis“);
 *  ohne Text heißt der Tag „arbeitsfrei“. Zeilen ohne Datum zählen nicht. */
export function freieTageLesen(t: unknown): Map<string, string> {
  const aus = new Map<string, string>();
  for (const zeile of String(t ?? '').split(/\r?\n/)) {
    const m = zeile.match(new RegExp(`^\\s*${DATUM.source}(?:\\s*(?:–|-|bis)\\s*${DATUM.source})?\\s*(.*)$`));
    if (!m) continue;
    const von = iso(m), bis = m[4] ? iso([m[0], m[4], m[5], m[6]] as unknown as RegExpMatchArray) : von, name = m[7]!.trim() || 'arbeitsfrei';
    if (bis < von || tagAus(bis) - tagAus(von) > 366) continue;
    for (const d of tage(von, bis)) aus.set(d, name);
  }
  return aus;
}
export const kalenderVon = (land: string, freieTage?: unknown): Kalender => ({ land, frei: freieTageLesen(freieTage) });
const feiertagCache = new Map<string, Map<number, string>>();
/** Feiertag oder arbeitsfreier Tag des Büros am Tag – Name oder ''. */
export function feiertag(tag: string, k: Kalender): string {
  const f = k.frei.get(tag); if (f) return f;
  const s = `${tag.slice(0, 4)}:${k.land}`;
  if (!feiertagCache.has(s)) feiertagCache.set(s, feiertage(Number(tag.slice(0, 4)), k.land));
  return feiertagCache.get(s)!.get(tagAus(tag)) ?? '';
}
/** Sollzeit eines Tages in Minuten: Wochenstunden gleich auf die Arbeitstage verteilt; Feiertage, arbeitsfreie Tage des Büros und freie Wochentage ohne Soll. */
export function sollMin(p: Person, tag: string, k: Kalender): number {
  if (!p.tage.includes(String(wochentag(tagAus(tag)))) || feiertag(tag, k)) return 0;
  if (p.ab && tag < p.ab) return 0;
  return Math.round((p.soll_woche * 60) / Math.max(1, p.tage.length));
}
/** Arbeitszeit des Wochentags (eigene, sonst die des Büros). */
export const arbeitszeitAm = (p: Person, buero: Arbeitszeit, tag: string): Wochentag | null => (p.arbeitszeit ?? buero)[String(wochentag(tagAus(tag)))] ?? null;

/** Gesetzliche Mindestpause (ArbZG § 4) zur Arbeitszeit ohne Pause. */
export const gesetz = (netto: number) => (netto > 9 * 60 ? 45 : netto > 6 * 60 ? 30 : 0);
/** Minute auf den Takt runden. */
export const runden = (m: number, t: number) => Math.floor((m + Math.floor(t / 2)) / t) * t;

/** Pause aus den Zeiten: Lücken ab 15 Minuten zwischen Kommen und Gehen, mindestens die gesetzliche Pause. Nach dem letzten Block bis
 *  „Gehen“ ist keine Pause (Arbeit ohne Plattform, z. B. Telefon). */
export function pauseAus(spannen: [number, number][], kommen: number | null, gehen: number | null): number {
  if (kommen == null || gehen == null || gehen <= kommen) return 0;
  let lueck = 0, ende = kommen;
  for (const [a, b] of [...spannen].sort((x, y) => x[0] - y[0])) { if (a - ende >= PAUSE_LUECKE) lueck += a - ende; ende = Math.max(ende, b); }
  return Math.max(lueck, gesetz(gehen - kommen - lueck));
}

/** Zeiten eines Tages ordnen: auf den Takt runden (jede mindestens einen Takt), Überschneidungen auflösen – die zuletzt geänderte
 *  (vorrang) behält ihre Zeit, die anderen werden gekürzt, geteilt oder fallen weg –, gleiches Projekt und gleiche Tätigkeit direkt
 *  hintereinander werden eine Zeile. Ergebnis: die Zeiten (geteilte Stücke ohne id) und die ids, die wegfallen. */
export function ordnen(E: Eintrag[], t: number, vorrang?: string): { zeiten: Eintrag[]; weg: string[] } {
  const rund = (v: number, z: number): [number, number] => { const a = Math.max(0, Math.min(24 * 60 - t, runden(v, t))); return [a, Math.max(a + t, Math.min(24 * 60, runden(z, t)))]; };
  const items = E.map((e, i) => ({ e, i, r: rund(minuten(e.von) ?? 0, minuten(e.bis) ?? 0) }));
  items.sort((x, y) => Number(y.e.id === vorrang && !!vorrang) - Number(x.e.id === vorrang && !!vorrang) || y.i - x.i);   // Geändertes zuerst, dann das Spätere
  const belegt: [number, number][] = [], aus: { e: Eintrag; a: number; b: number; teil: number }[] = [], weg: string[] = [];
  for (const x of items) {
    let teile = ohneBelegt(x.r, belegt);
    teile = teile.filter(([a, e]) => e - a >= t);
    if (!teile.length) { if (x.e.id) weg.push(x.e.id); continue; }
    teile.forEach(([a, e], k) => { aus.push({ e: x.e, a, b: e, teil: k }); belegt.push([a, e]); });
  }
  aus.sort((x, y) => x.a - y.a);
  const fertig: { e: Eintrag; a: number; b: number; teil: number }[] = [];
  for (const x of aus) {
    const y = fertig.at(-1);
    if (y && y.b === x.a && y.e.projekt === x.e.projekt && y.e.art === x.e.art) {
      if (x.e.notiz && !y.e.notiz.includes(x.e.notiz)) y.e = { ...y.e, notiz: `${y.e.notiz} · ${x.e.notiz}`.replace(/^ · /, '').slice(0, 300) };
      y.b = x.b;
      if (x.e.id && x.teil === 0 && x.e.id !== y.e.id) { if (x.e.id === vorrang && y.e.id) { weg.push(y.e.id); y.e = { ...y.e, id: x.e.id }; } else weg.push(x.e.id); }
    } else fertig.push({ ...x });
  }
  return { zeiten: fertig.map((x) => ({ ...x.e, id: x.teil ? undefined : x.e.id, von: hm(x.a), bis: hm(x.b) })), weg: [...new Set(weg)] };
}

/** Gutschrift einer Abwesenheit auf die Sollzeit des Tages. */
export function gutschrift(abw: string, soll: number): number {
  if (!abw) return 0;
  if (abw === 'urlaub_halb') return Math.round(soll / 2);
  return WIRKUNG[abw] === 'ausgleich' ? 0 : soll;
}
/** Soll eines Tages mit Abwesenheit „ohne Soll“ (Elternzeit, unbezahlt …): 0. */
export const sollMitAbw = (soll: number, abw: string) => (abw && WIRKUNG[abw] === 'ohne_soll' ? 0 : soll);

export interface Tagesrechnung {
  tag: string; feiertag: string; soll: number; kommen: string; gehen: string; pause: number; pauseAuto: boolean; arbeit: number; ist: number; projekt: number;
  abw: string; bestaetigt: boolean; kommenVorgabe: string; gehenVorgabe: string; kommenFest: boolean; gehenFest: boolean;
  /** Pausen als Zeiträume: selbst gesetzt (pausenFest) oder die Vorgabe der Arbeitszeit (wie bisher, erst wenn etwas erfasst ist) */
  pausen: [number, number][]; pausenFest: boolean;
}
/** Bereiche herausschneiden; Reste unter mindestens Minuten fallen weg. */
export function ohne(L: [number, number][], belegt: [number, number][], mindestens = 1): [number, number][] {
  return L.flatMap((b) => {
    return ohneBelegt(b, belegt).filter(([a, e]) => e - a >= mindestens);
  });
}
/** Ein Tag: Kommen und Gehen (eingetragen, sonst aus den Zeiten), Pause (eingetragen, sonst Lücken bzw. gesetzlich), Arbeit, Ist mit
 *  Gutschrift der Abwesenheit, Summe der Projektzeiten. Kommen/Gehen-Vorgabe: die Arbeitszeit des Wochentags. */
export function tagRechnen(p: Person, kal: Kalender, buero: Arbeitszeit, tag: string, T: Partial<Tag> | undefined, E: Eintrag[]): Tagesrechnung {
  const spannen = E.map((e) => [minuten(e.von), minuten(e.bis)] as const).filter((x): x is [number, number] => x[0] != null && x[1] != null && x[1] > x[0]);
  const abw = String(T?.abw ?? ''), soll = sollMitAbw(sollMin(p, tag, kal), abw);
  const az = soll && !abw ? arbeitszeitAm(p, buero, tag) : null;
  const kommen = minuten(T?.kommen) ?? (spannen.length ? Math.min(...spannen.map((s) => s[0])) : null);
  const gehen = minuten(T?.gehen) ?? (spannen.length ? Math.max(...spannen.map((s) => s[1])) : null);
  // Pausen: selbst gesetzt, sonst die Vorgabe der Arbeitszeit des Tages – erst wenn etwas erfasst ist, zwischen Kommen und Gehen, nicht über Zeiten
  const fest = T?.pausen ?? null;
  const pb = minuten(az?.pb), pd = az?.pd ?? 0;
  const pausen = fest ?? (pb != null && pd && (spannen.length || T?.kommen || T?.gehen) && kommen != null && gehen != null && kommen <= pb && pb + pd <= gehen ? ohne([[pb, pb + pd]], spannen) : []);
  // zählt nur, was zwischen Kommen und Gehen liegt
  const pauseAuto = T?.pause == null, summe = kommen != null && gehen != null ? pausen.reduce((s, [a, b]) => s + Math.max(0, Math.min(b, gehen) - Math.max(a, kommen)), 0) : 0;
  const pause = !pauseAuto ? Number(T!.pause) : pausen.length ? Math.max(summe, gesetz(kommen != null && gehen != null ? gehen - kommen - summe : 0)) : pauseAus(spannen, kommen, gehen);
  const arbeit = kommen != null && gehen != null ? Math.max(0, gehen - kommen - pause) : 0;
  return { tag, feiertag: feiertag(tag, kal), soll, kommen: kommen != null ? hm(kommen) : '', gehen: gehen != null ? hm(gehen) : '', pause, pauseAuto, arbeit,
    ist: arbeit + gutschrift(abw, soll), projekt: spannen.reduce((s, [a, b]) => s + b - a, 0), abw, bestaetigt: !!T?.bestaetigt,
    kommenVorgabe: az?.von ?? '', gehenVorgabe: az?.bis ?? '', kommenFest: !!minuten(T?.kommen), gehenFest: !!minuten(T?.gehen), pausen, pausenFest: fest != null };
}

/** Ist eines bestätigten oder abwesenden Tages aus seiner Zeile (Kommen − Gehen − Pause, dazu die Gutschrift). */
export function istAusTag(p: Person, kal: Kalender, T: Partial<Tag>): number {
  // Elternzeit, unbezahlt, Kind krank: kein Soll, also auch keine Gutschrift (29.12.2026 – vorher wuchs das Zeitkonto je Tag um das Soll)
  const abw = String(T.abw ?? ''), soll = sollMitAbw(sollMin(p, T.tag!, kal), abw), k = minuten(T.kommen), g = minuten(T.gehen);
  const arbeit = T.bestaetigt && k != null && g != null ? Math.max(0, g - k - (Number(T.pause) || 0)) : 0;
  return arbeit + gutschrift(abw, soll);
}
/** Tage im Zeitraum (ISO, beide einschließlich). */
export function tage(von: string, bis: string): string[] {
  const aus: string[] = [];
  for (let d = tagAus(von); d <= tagAus(bis); d++) aus.push(new Date(d * 864e5).toISOString().slice(0, 10));
  return aus;
}

export interface Konto { saldo: number; urlaubAnspruch: number; urlaubGenommen: number; urlaubGeplant: number; urlaubRest: number; krank: number; offen: string[] }
/** Zeitkonto bis heute (wie bisher): Startwert + je bestätigtem oder abwesendem Tag Ist − Soll (offene Tage zählen erst nach dem Bestätigen);
 *  Urlaub im Jahr (`jahr`, sonst das laufende): genommen (bis heute) und geplant (danach), Rest mit dem Übertrag aus dem Vorjahr – der gehört nur zum laufenden Jahr; offene Arbeitstage der letzten 31 Tage
 *  (ab „ab“, sonst ab dem ersten erfassten Tag). */
export function konto(p: Person, kal: Kalender, T: Partial<Tag>[], heute: string, mitArbeit: Set<string> = new Set(), jahr = heute.slice(0, 4)): Konto {
  let saldo = Math.round(p.saldo_start * 60);
  for (const r of T) {
    if (!r.tag || r.tag > heute || (p.ab && r.tag < p.ab)) continue;
    if (r.bestaetigt || r.abw) saldo += istAusTag(p, kal, r) - sollMitAbw(sollMin(p, r.tag, kal), String(r.abw ?? ''));
  }
  const uebertrag = jahr === heute.slice(0, 4) ? p.uebertrag : 0, u = (r: Partial<Tag>) => (r.abw === 'urlaub_halb' ? 0.5 : WIRKUNG[String(r.abw)] === 'urlaub' ? 1 : 0);
  const imJahr = T.filter((r) => r.tag?.startsWith(jahr) && r.abw && sollMin(p, r.tag, kal));
  const genommen = imJahr.filter((r) => r.tag! <= heute).reduce((s, r) => s + u(r), 0), geplant = imJahr.filter((r) => r.tag! > heute).reduce((s, r) => s + u(r), 0);
  const fertig = new Set(T.filter((r) => r.bestaetigt || r.abw).map((r) => r.tag!));
  const von = new Date((tagAus(heute) - 31) * 864e5).toISOString().slice(0, 10), gestern = new Date((tagAus(heute) - 1) * 864e5).toISOString().slice(0, 10);
  // ohne „ab“: ab dem ersten Tag, an dem die Zeiterfassung etwas gesehen hat (wie bisher) – vorher ist nichts offen
  const beginn = p.ab || [...T.map((r) => r.tag ?? ''), ...mitArbeit].filter(Boolean).sort()[0] || '';
  const offen = p.aus || !beginn ? [] : tage(beginn > von ? beginn : von, gestern).filter((t) => !fertig.has(t) && (sollMin(p, t, kal) > 0 || mitArbeit.has(t))).reverse();
  return { saldo, urlaubAnspruch: p.urlaub + uebertrag, urlaubGenommen: genommen, urlaubGeplant: geplant, urlaubRest: p.urlaub + uebertrag - genommen - geplant,
    krank: imJahr.filter((r) => r.abw === 'krank').length, offen };
}

/** Werte einer Person aus ihrer Zeile (zeit_person); Leeres wie ab Werk. */
export function personAus(w: Record<string, unknown> | undefined): Person {
  if (!w) return { ...PERSON_AB_WERK };
  const z = (k: keyof Person, v: number) => (w[k] == null || w[k] === '' || !Number.isFinite(Number(w[k])) ? v : Number(w[k]));
  const j = jsonAus<Arbeitszeit | null>(w.arbeitszeit, null), az = j && typeof j === 'object' && Object.keys(j).length ? j : null;
  return { soll_woche: z('soll_woche', 40), tage: String(w.tage ?? '').replace(/[^0-6]/g, '') || '01234', urlaub: z('urlaub', 30), saldo_start: z('saldo_start', 0),
    ab: String(w.ab ?? ''), aus: !!w.aus, arbeitszeit: az, uebertrag: z('uebertrag', 0) };
}
export const arbeitszeitLesen = (t: unknown): Arbeitszeit => { const j = jsonAus<Arbeitszeit | null>(t, null); return j && typeof j === 'object' && Object.keys(j).length ? j : ARBEITSZEIT_AB_WERK; };

export const NACHWEIS_KOPF = ['Mitarbeiter:in', 'Datum', 'Tag', 'Kommen', 'Gehen', 'Pause', 'Arbeitszeit', 'Soll', 'Abwesenheit / Feiertag', 'bestätigt'];
const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const std = (m: number) => rund2(m / 60);
/** Arbeitszeitnachweis eines Monats für eine Person (wie bisher, für Lohn/Steuerbüro): je Tag mit Soll, Abwesenheit oder Bestätigung
 *  Kommen, Gehen, Pause, Arbeitszeit (Stunden), Soll, Abwesenheit bzw. Feiertag und ob bestätigt („offen“: Arbeitstag ohne Bestätigung). */
export function nachweisZeilen(name: string, p: Person, kal: Kalender, monat: string, T: Partial<Tag>[]): (string | number)[][] {
  const j = Number(monat.slice(0, 4)), m = Number(monat.slice(5, 7));
  const letzter = new Date(Date.UTC(j, m, 0)).toISOString().slice(0, 10), je = new Map(T.map((t) => [t.tag, t]));
  const abwName = new Map(ABW);
  return tage(`${monat}-01`, letzter).flatMap((t) => {
    const r = je.get(t), abw = String(r?.abw ?? ''), fest = !!r?.bestaetigt, soll = sollMitAbw(sollMin(p, t, kal), abw);
    if (!fest && !abw && !soll) return [];
    const k = minuten(r?.kommen), g = minuten(r?.gehen), pause = Number(r?.pause) || 0;
    return [[name, datumText(t), WT[new Date(`${t}T12:00:00Z`).getUTCDay()]!, fest ? String(r!.kommen ?? '') : '', fest ? String(r!.gehen ?? '') : '',
      fest ? std(pause) : '', fest && k != null && g != null ? std(Math.max(0, g - k - pause)) : '', std(soll), abw ? abwName.get(abw) ?? abw : feiertag(t, kal),
      fest ? 'ja' : abw || !soll ? '' : 'offen']];
  });
}

/** Abwesenheitskalender (wie bisher, „Mitarbeiter:in“): Kürzel je Art; „weg“ = bei Kolleg:innen ohne Grund, „beantragt“ = offener Antrag. */
export const TEAM_ART: Record<string, [string, string]> = { urlaub: ['U', 'Urlaub'], urlaub_halb: ['½', 'halber Urlaubstag'], krank: ['K', 'krank'], frei: ['F', 'Frei / Ausgleich'],
  schule: ['B', 'Fortbildung'], kind_krank: ['KK', 'Kind krank'], sonderurlaub: ['S', 'Sonderurlaub'], elternzeit: ['E', 'Elternzeit'], unbezahlt: ['–', 'unbezahlt frei'],
  berufsschule: ['BS', 'Berufsschule'], beantragt: ['?', 'Urlaub beantragt'], weg: ['', 'nicht da'] };
/** Eine Zeile des Kalenders: Abwesenheiten des Monats – mit Grund nur, wenn man ihn sehen darf; offene Anträge an den Arbeitstagen. */
export function teamTage(p: Person, kal: Kalender, monat: string, T: { tag: string; abw: string }[], offen: { von: string; bis: string }[], sieht: boolean): Record<string, string> {
  const j = Number(monat.slice(0, 4)), m = Number(monat.slice(5, 7)), erster = `${monat}-01`, letzter = new Date(Date.UTC(j, m, 0)).toISOString().slice(0, 10);
  const aus: Record<string, string> = {};
  for (const t of T) if (t.abw && t.tag >= erster && t.tag <= letzter) aus[t.tag] = sieht ? t.abw : 'weg';
  if (sieht) for (const a of offen) for (const t of tage(a.von > erster ? a.von : erster, a.bis < letzter ? a.bis : letzter)) if (!aus[t] && sollMin(p, t, kal) > 0) aus[t] = 'beantragt';
  return aus;
}

/** Wer über einen Urlaubsantrag entscheidet (wie bisher): die vorgesetzte Person, wenn sie Urlaub entscheiden darf – sonst alle, die es
 *  dürfen. Nie die Person selbst, außer niemand sonst darf es. */
export function entscheider(antragsteller: string, vorgesetzt: string | null | undefined, mitRecht: string[]): string[] {
  if (vorgesetzt && vorgesetzt !== antragsteller && mitRecht.includes(vorgesetzt)) return [vorgesetzt];
  const andere = mitRecht.filter((x) => x !== antragsteller);
  return andere.length ? andere : mitRecht;
}

/** Tätigkeit beim Hineinziehen eines Projekts (Wunsch 17.12.2026, ein Kärtchen je Projekt): stand in den letzten zwei Wochen beim
 *  Projekt immer dieselbe Tätigkeit, gilt sie ohne Rückfrage; sonst wird gefragt – vorgewählt die zuletzt erfasste (ohne: LPh 5).
 *  eintraege: meine Zeiteinträge. */
export function artFuerProjekt(eintraege: { tag: unknown; projekt: unknown; art: unknown; von?: unknown }[], projekt: string, heute: string, tage = 14): { art: string; fragen: boolean } {
  const ab = plusTage(heute, -tage);
  const beim = eintraege.filter((e) => String(e.projekt ?? '') === projekt && String(e.art ?? '')).sort((a, b) => `${String(a.tag)} ${String(a.von ?? '')}`.localeCompare(`${String(b.tag)} ${String(b.von ?? '')}`));
  const zuletzt = String(beim.at(-1)?.art ?? '') || 'lph5';
  const neu = beim.filter((e) => String(e.tag) >= ab && String(e.tag) <= heute);
  return neu.length && neu.every((e) => e.art === neu[0]!.art) ? { art: String(neu[0]!.art), fragen: false } : { art: zuletzt, fragen: true };
}
