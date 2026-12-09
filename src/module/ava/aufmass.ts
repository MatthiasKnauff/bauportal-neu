// Aufmaß je Rechnung (wie im bisherigen Bauportal, einfacher gebaut): ein Eintrag „aufmass“ ist eine Rechenzeile einer Position –
// Rechenweg, Datum, Ort. Ohne Rechnung ist sie „laufend“ (gehört zur offenen Rechnung); beim Abschließen der Prüfung bekommt sie
// die Rechnung und steht danach fest. Abschlags- und Schlussrechnungen (Kette „Hauptauftrag“) sowie Nachtragsrechnungen
// (Kette „Nachtrag“) bauen aufeinander auf: ihr Stand ist alles bis zu ihnen, ihr Zuwachs das seit der vorigen geprüften.
// Stundenlohnrechnungen stehen für sich (nur ihre eigenen Zeilen).
// Der Rechenweg folgt einer Regel (09.12.2026, überall gleich – Tabelle, Karte, Schritt für Schritt): ohne Vorzeichen getippt ist er
// der Stand (bis einschließlich dieser Rechnung) – gespeichert mit dem Stand davor als „basis“, die Zeile trägt die Differenz bei;
// mit „+“ oder „−“ davor ist er der Zuwachs (−10 = 10 weniger als bisher). Eine Beschriftung vor dem Doppelpunkt zählt nicht mit.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import { rechenweg } from '../../kern/rechenweg';
import type { Werte } from '../../kern/modell';
import { EINZELN, nachLfd, zahl } from './rechnung';
import { zahlOderNull } from '../../kern/werttext';

type E = { id: string; werte: Werte };
export type Kette = 'haupt' | 'nachtrag';

/** Kette einer Rechnung – null: steht für sich (Stundenlohn, Einzelrechnung ohne LV, Freigabe der Sicherheit). */
export const ketteVon = (r: E): Kette | null => (EINZELN.has(String(r.werte.art)) ? null : r.werte.art === 'nachtrag' ? 'nachtrag' : 'haupt');
export const geprueft = (r: E) => r.werte.status === 'geprueft' || r.werte.status === 'bezahlt';

/** Rechnungen eines LV in ihrer Reihenfolge: die laufende Nummer im Auftrag (module/ava/rechnung.ts nachLfd). */
export function reihe<T extends E>(rechnungen: T[]): T[] {
  return [...rechnungen].sort(nachLfd);
}

const rund4 = (x: number) => Math.round(x * 10000) / 10000;
/** Anerkannter Anteil der Zeile (0–1); leer oder unsinnig = ganz. Beispiel: Grobinstallation zu 70 % – die Menge zählt zu 70 %, also auch ihr Wert zum EP. */
export const anteilVon = (z: E): number => { const a = zahlOderNull(z.werte.anteil); return a == null || a < 0 || a > 100 ? 1 : a / 100; };
/** Der Anteil als Text für Rechenweg-Spalten („ · zu 70 %“), leer bei 100 %. */
export const anteilText = (z: E): string => (anteilVon(z) === 1 ? '' : ` · zu ${String(Math.round(anteilVon(z) * 1000) / 10).replace('.', ',')} %`);
/** Menge, die eine Rechenzeile beiträgt (null: Rechenweg nicht lesbar) – die aufgemessene Menge mal den anerkannten Anteil. */
/** Mit Vorzeichen getippt (nach einer Beschriftung „Wand Nord:“) – dann ist es ein Zuwachs. */
export const mitVorzeichen = (t: string) => /^[+\-−–]/.test((t.includes(':') ? t.slice(t.lastIndexOf(':') + 1) : t).trim());
const ohnePlus = (t: string) => t.replace(/^(.*:)?\s*\+\s*/, '$1');
export function beitrag(z: E): number | null {
  const t = String(z.werte.rechenweg ?? '').trim();
  if (!t) return 0;
  const a = anteilVon(z), stand = z.werte.basis != null && z.werte.basis !== '';   // Stand-Zeilen tragen den Stand davor
  if (!stand && mitVorzeichen(t)) { const v = rechenweg(ohnePlus(t)).summe; return v == null ? null : rund4(v * a); }
  const s = rechenweg(t).summe;
  return s == null ? null : rund4(s * a - zahl(z.werte.basis));
}
/** Rechenzeile so, wie sie getippt wurde (Stand ohne Zeichen, Zuwachs mit „+“). */
export const getippt = (z: E) => String(z.werte.rechenweg ?? '');

/** Zeilen, die zu einer Rechnung zählen: für eine kumulierende alle der Kette bis zu ihr (und die laufenden, solange sie offen ist),
 *  für eine Stundenlohnrechnung nur ihre eigenen. Ohne Rechnung: alle laufenden und alle festen der Hauptkette. */
export function zeilenBis<T extends E>(zeilen: T[], rechnungen: E[], r: E | null): T[] {
  const R = reihe(rechnungen), nach = new Map(R.map((x, i) => [x.id, i]));
  if (r && ketteVon(r) === null) return zeilen.filter((z) => z.werte.rechnung === r.id);
  const k = r ? ketteVon(r) : 'haupt', bis = r ? nach.get(r.id)! : Infinity;
  return zeilen.filter((z) => {
    if (!z.werte.rechnung) return !r || !geprueft(r);   // laufend: gehört zur offenen Rechnung
    const x = R[nach.get(String(z.werte.rechnung)) ?? -1];
    return !!x && ketteVon(x) === k && nach.get(x.id)! <= bis;
  });
}

/** Stand je Position (Summe der Beiträge) aus diesen Zeilen. */
export function standAus(zeilen: E[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const z of zeilen) { const b = beitrag(z); if (b != null) m.set(String(z.werte.position), Math.round(((m.get(String(z.werte.position)) ?? 0) + b) * 10000) / 10000); }
  return m;
}
/** Stand bis zur vorigen geprüften Rechnung derselben Kette (Spalte „bis …“). */
export function vorige<T extends E>(rechnungen: T[], r: E | null): T | null {
  if (r && ketteVon(r) === null) return null;
  const R = reihe(rechnungen), k = r ? ketteVon(r) : 'haupt', bis = r ? R.findIndex((x) => x.id === r.id) : R.length;
  return R.slice(0, bis).filter((x) => ketteVon(x) === k && geprueft(x)).at(-1) ?? null;
}

/** Die Rechnung, um die es in der Aufmaßprüfung geht: die offene (älteste), sonst die letzte. */
export function aktuelleRechnung<T extends E>(rechnungen: T[]): T | null {
  const R = reihe(rechnungen);
  return R.find((x) => !geprueft(x)) ?? R.at(-1) ?? null;
}

/** Neue Rechenzeile aus einer Eingabe: mit „+“/„−“ = Zuwachs, sonst Stand (basis = Stand ohne diese Zeile). null: nicht lesbar. */
export function zeileAus(eingabe: string, standOhne: number): { rechenweg: string; basis: number | null; beitrag: number } | null {
  const t = eingabe.trim(); if (!t) return null;
  if (mitVorzeichen(t)) { const v = rechenweg(ohnePlus(t)).summe; return v == null ? null : { rechenweg: t, basis: null, beitrag: v }; }
  const v = rechenweg(t).summe; if (v == null) return null;
  return { rechenweg: t, basis: Math.round(standOhne * 10000) / 10000, beitrag: rund4(v - standOhne) };
}

/** Ein Stand unter 0 gibt es nicht (Fehler 09.12.2026: „− 15“ bei bisher 1 ergab −14) – Text für die Meldung, sonst null. */
export function unterNull(z: { beitrag: number }, standOhne: number): string | null {
  const neu = rund4(standOhne + z.beitrag);
  return neu < -1e-9 ? `Der Stand wäre ${String(neu).replace('.', ',')} – unter 0 geht nicht. „+“ oder „−“ davor ändert den bisherigen Stand (${String(rund4(standOhne)).replace('.', ',')}), eine Zahl ohne Vorzeichen ist der neue Stand.` : null;
}

/** Prüfstand je Position: ✓ Menge der Firma = aufgemessen, ✗ weicht ab, ○ noch nichts aufgemessen. */
export type Pruef = 'stimmt' | 'abweichend' | 'offen';
export function pruefung(firma: number | null | undefined, stand: number | undefined): Pruef {
  if (stand == null) return 'offen';
  if (firma == null) return 'abweichend';
  return Math.abs(firma - stand) < 0.0005 ? 'stimmt' : 'abweichend';
}

// ---------- Rechnungen eines Auftrags ----------
const ARTNAME: Record<string, string> = { abschlag: 'Abschlagsrechnung', schluss: 'Schlussrechnung', nachtrag: 'Nachtragsrechnung', stundenlohn: 'Stundenlohnrechnung', einzel: 'Rechnung', sicherheit: 'Freigabe der Sicherheit' };
/** Name wie im bisherigen Bauportal: „2. Abschlagsrechnung“ (gezählt je Art), die Schlussrechnung ohne Nummer. */
export function rechnungTitel(r: E, rechnungen: E[]): string {
  const eigen = String(r.werte.bezeichnung ?? '').trim();
  if (eigen) return eigen;
  const art = String(r.werte.art || 'abschlag');
  if (art === 'schluss') return 'Schlussrechnung';
  const n = reihe(rechnungen.filter((x) => String(x.werte.art || 'abschlag') === art)).findIndex((x) => x.id === r.id) + 1;
  return `${n || ''}${n ? '. ' : ''}${ARTNAME[art] ?? 'Rechnung'}`;
}
/** Kurzname wie bisher in Spaltenköpfen und Knöpfen („bis 7. AR“, „SR (Stand)“) – gezählt je Art wie der Name; ein eigener Name gilt auch hier. */
const KURZ: Record<string, string> = { abschlag: 'AR', schluss: 'SR', nachtrag: 'NR', stundenlohn: 'StR', einzel: 'Rg.', sicherheit: 'Sicherheit' };
export function rechnungKurz(r: E, rechnungen: E[]): string {
  const eigen = String(r.werte.bezeichnung ?? '').trim();
  if (eigen) return eigen;
  const art = String(r.werte.art || 'abschlag');
  if (art === 'schluss') return 'SR';
  const n = reihe(rechnungen.filter((x) => String(x.werte.art || 'abschlag') === art)).findIndex((x) => x.id === r.id) + 1;
  return `${n ? `${n}. ` : ''}${KURZ[art] ?? 'Rg.'}`;
}
/** Hält eine offene Rechnung derselben Kette eine neue dieser Art auf? (Kumulierte Rechnungen bauen aufeinander auf – erst die offene
 *  prüfen. Eine zweite Schlussrechnung gibt es nicht. Stundenlohn steht für sich.) */
export function neueGesperrt(rechnungen: E[], art: string): string | null {
  if (EINZELN.has(art)) return null;
  if (art === 'schluss' && rechnungen.some((r) => r.werte.art === 'schluss')) return 'Es gibt schon eine Schlussrechnung.';
  if (art === 'abschlag' && rechnungen.some((r) => r.werte.art === 'schluss')) return 'Nach der Schlussrechnung gibt es keine Abschlagsrechnung mehr.';
  const k = art === 'nachtrag' ? 'nachtrag' : 'haupt';
  const offen = reihe(rechnungen).find((r) => ketteVon(r) === k && !geprueft(r));
  return offen ? `Erst ${rechnungTitel(offen, rechnungen)}${offen.werte.nummer ? ` (Nr. ${String(offen.werte.nummer)})` : ''} fertig prüfen – die neue baut auf ihr auf.` : null;
}
/** Prüffrist (VOB/B § 16): Schlussrechnung 30 Tage, sonst 21 Tage nach Eingang. */
export function pruefFrist(eingang: unknown, art: unknown): string {
  const t = String(eingang ?? ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return '';
  const d = new Date(`${t}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + (art === 'schluss' ? 30 : 21));
  return d.toISOString().slice(0, 10);
}
/** Summe der Zeilen von Hand (Stundenzettel, Positionen ohne Aufmaß). */
export const zeilenSumme = (zeilen: E[]) => Math.round(zeilen.reduce((s, z) => s + zahl(z.werte.menge) * zahl(z.werte.ep), 0) * 100) / 100;
/** Wird diese Rechnung über das Aufmaß geprüft? Stundenlohn und Einzelrechnung nie, sonst wie eingestellt (ab Werk: nach Aufmaß). */
export const nachAufmass = (r: E) => !EINZELN.has(String(r.werte.art)) && r.werte.pruefweg !== 'ohne';
/** Abgerechnet (netto, vor Nachlass): je Kette der Stand der letzten geprüften Rechnung, dazu alle geprüften Stundenlohnrechnungen.
 *  Die Freigabe der Sicherheit ist keine neue Leistung – sie zählt hier nicht (wie bisher). */
export function abgerechnetAus(rechnungen: E[]): number {
  const R = reihe(rechnungen).filter(geprueft), st = (r: E) => zahl(r.werte.geprueft ?? r.werte.betrag);
  const letzte = (k: Kette) => R.filter((r) => ketteVon(r) === k).at(-1);
  return Math.round(((letzte('haupt') ? st(letzte('haupt')!) : 0) + (letzte('nachtrag') ? st(letzte('nachtrag')!) : 0) + R.filter((r) => ketteVon(r) === null && r.werte.art !== 'sicherheit').reduce((s, r) => s + st(r), 0)) * 100) / 100;
}

/** Mehrmenge im Aufmaß (Einstellung des Büros, wie bisher): gelb ab „aufmass_gelb_ab“ % über der LV-Menge (ab Werk gleich die
 *  erste Mehrmenge), rot ab „aufmass_rot_ab“ % (ab Werk 10 % – VOB/B § 2 Abs. 3). */
export function mehrmenge(stand: number, lvMenge: number, buero?: Werte): 'gelb' | 'rot' | undefined {
  if (!stand || !lvMenge) return undefined;
  const ueber = Math.round((stand / lvMenge - 1) * 1e8) / 1e6, z = (w: unknown, v: number) => (w == null || w === '' ? v : Number(w));
  return ueber > z(buero?.aufmass_rot_ab, 10) ? 'rot' : ueber > z(buero?.aufmass_gelb_ab, 0) ? 'gelb' : undefined;
}
