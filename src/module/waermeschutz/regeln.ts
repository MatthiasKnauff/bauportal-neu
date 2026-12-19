// Wärmeschutz – Regeln des Bauteilnachweises (wie bisher): Bauteilarten, Höchstwerte der Wärmedurchgangskoeffizienten bei Änderung
// bestehender Gebäude (GModG § 36 mit Anlage 7; bis 28.07.2026 GEG § 48 mit Anlage 7, Werte gleich), Referenzgebäude für den Neubau
// (GModG Anlage 1) und weitere Maßstäbe fürs ganze Gebäude (BEG, Effizienzhaus, Passivhaus, Nachbarländer) – je mit Quelle und Stand.
// Dazu: welche Fassung gilt (§ 111 Abs. 2 GModG: Datum des Antrags), Bewertung gegen das Soll und die Schichten eines Aufbaus als
// Rechenmodell (physik.ts). Reine Rechnung – im Browser, auf dem Server und in den Tests gleich.
import { datumText } from '../../kern/datum';
import type { Werte } from '../../kern/modell';
import type { Bauteil, Schicht, Stoff } from './physik';
import { zahlOderNull } from '../../kern/werttext';

export const TYPEN = [
  { wert: 'wand', titel: 'Außenwand', kurz: 'AW' }, { wert: 'steildach', titel: 'Steildach / Dachschräge', kurz: 'D' }, { wert: 'flachdach', titel: 'Flachdach', kurz: 'FD' },
  { wert: 'ogd', titel: 'Oberste Geschossdecke', kurz: 'OGD' }, { wert: 'kellerdecke', titel: 'Kellerdecke (gegen unbeheizt)', kurz: 'KD' },
  { wert: 'bodenplatte', titel: 'Bodenplatte gegen Erdreich', kurz: 'BP' }, { wert: 'erdwand', titel: 'Wand gegen Erdreich', kurz: 'EW' },
  { wert: 'decke_aussen', titel: 'Decke nach unten gegen Außenluft', kurz: 'DA' }, { wert: 'innenwand', titel: 'Wand gegen unbeheizt', kurz: 'IW' },
  { wert: 'fenster', titel: 'Fenster / Fenstertür', kurz: 'F' }, { wert: 'tuer', titel: 'Außentür', kurz: 'T' },
];
/** Fenster und Türen: U aus dem Datenblatt, keine Schichten. */
export const ohneSchichten = (typ: string) => typ === 'fenster' || typ === 'tuer';
/** Aufbauten stehen außen → innen (Decken und Dächer oben → unten): bei Kellerdecke, Bodenplatte und Decke über Außenluft ist oben innen. */
/** Bauteile, deren Schichten von oben nach unten schon innen → außen liegen (sonst kehrt das Rechenmodell die Reihenfolge um) */
export const OBEN_INNEN = ['kellerdecke', 'bodenplatte', 'decke_aussen'];

export interface Massnahme { nr: string; text: string; u19: number; u12: number | null }
// Anlage 7: Höchstwerte nach der Maßnahme am Bauteil – bei ≥ 19 °C und bei 12 bis < 19 °C Innentemperatur (null: keine Anforderung)
const m = (nr: string, text: string, u19: number, u12: number | null): Massnahme => ({ nr, text, u19, u12 });
export const ANLAGE7: Record<string, Massnahme[]> = {
  wand: [m('1a', 'Ersatz oder erstmaliger Einbau', 0.24, 0.35), m('1b', 'Dämmung, Bekleidung, Vorsatzschale außen oder Außenputz erneuern', 0.24, 0.35)],
  dach: [m('5a', 'Dachfläche (auch Gauben), Decke/Wand gegen unbeheizten Dachraum – Ersatz/Einbau', 0.24, 0.35),
    m('5b', 'Dachdeckung mit Lattung/Schalung neu oder Dämmung auf der kalten Seite', 0.24, 0.35), m('5c', 'Abdichtung der Dachfläche ersetzt', 0.20, 0.35)],
  unten: [m('6a', 'gegen Erdreich/unbeheizt – Ersatz oder Einbau', 0.30, null), m('6b', 'außen Bekleidung, Feuchtesperre, Drainage oder Deckenbekleidung kalte Seite', 0.30, null),
    m('6c', 'Fußbodenaufbau auf der beheizten Seite', 0.50, null)],
  aussen: [m('6d', 'Decke nach unten zur Außenluft – Ersatz oder Einbau', 0.24, 0.35), m('6e', 'Decke nach unten zur Außenluft – Bekleidung kalte Seite', 0.24, 0.35)],
  fenster: [m('2a', 'Fenster, Fenstertür – Ersatz, Einbau, Vor-/Innenfenster (Uw)', 1.3, 1.9), m('2b', 'Dachflächenfenster (Uw)', 1.4, 1.9), m('2c', 'nur Verglasung ersetzt (Ug)', 1.1, null),
    m('2d', 'Pfosten-Riegel-Fassade (Uc)', 1.5, 1.9), m('2e', 'Glasdach (Uw/Ug)', 2.0, 2.7), m('2f', 'Fenstertür mit Klapp-, Falt-, Schiebe-, Hebemechanismus (Uw)', 1.6, 1.9),
    m('3a', 'mit Sonderverglasung (Uw)', 2.0, 2.8), m('3b', 'Sonderverglasung ersetzt (Ug)', 1.6, null), m('3c', 'Vorhangfassade mit Sonderverglasung (Uc)', 2.3, 3.0)],
  tuer: [m('4', 'Außentür neu (Türfläche)', 1.8, 1.8)],
};
const GRUPPE_A7: Record<string, string> = { wand: 'wand', innenwand: 'unten', erdwand: 'unten', steildach: 'dach', flachdach: 'dach', ogd: 'dach', kellerdecke: 'unten', bodenplatte: 'unten',
  decke_aussen: 'aussen', fenster: 'fenster', tuer: 'tuer' };
export const massnahmen = (typ: string) => ANLAGE7[GRUPPE_A7[typ] ?? 'wand'] ?? [];

// Referenzgebäude Wohngebäude (GModG Anlage 1, Nr. 1.1–1.7)
export const REF: Record<string, number> = { wand: 0.28, erdwand: 0.35, bodenplatte: 0.35, kellerdecke: 0.35, innenwand: 0.35, steildach: 0.20, flachdach: 0.20, ogd: 0.20,
  decke_aussen: 0.28, fenster: 1.3, tuer: 1.8 };
const mal = (f: number) => Object.fromEntries(Object.entries(REF).map(([k, v]) => [k, Math.round(v * f * 100) / 100]));

/** Maßstab fürs ganze Gebäude: „gm7“ = Höchstwert nach der Maßnahme am Bauteil (Anlage 7); sonst je Bauteilgruppe bzw. -art. */
type G = 'wand' | 'dach' | 'unten' | 'erde' | 'aussen' | 'fenster' | 'tuer';
export interface Soll { wert: string; titel: string; kurz: string; gruppe: string; quelle: string; stand: string; je?: Partial<Record<G, number>>; typ?: Record<string, number>; z12?: Partial<Record<G, number>>; z12typ?: Record<string, number> }
export const SOLL: Soll[] = [
  { wert: 'gm7', titel: 'GModG Anlage 7 – Änderung im Bestand', kurz: 'GModG', gruppe: 'Deutschland', quelle: 'GModG § 36 mit Anlage 7 (Höchstwert je Maßnahme am Bauteil)', stand: '29.07.2026' },
  { wert: 'ref', titel: 'GModG Neubau – Referenzgebäude (Anlage 1)', kurz: 'Ref.', gruppe: 'Deutschland', quelle: 'GModG Anlage 1 Nr. 1.1–1.7 (Referenzausführung; der Neubau wird eigentlich über H′T nachgewiesen)', stand: '29.07.2026', typ: { ...REF } },
  { wert: 'beg', titel: 'BEG Einzelmaßnahme – Fördergrenze', kurz: 'BEG', gruppe: 'Deutschland', quelle: 'Richtlinie BEG EM, Anlage Technische Mindestanforderungen Nr. 1.1', stand: '17.07.2026',
    je: { wand: 0.20, dach: 0.14, unten: 0.25, erde: 0.25, aussen: 0.20, fenster: 0.95, tuer: 1.3 }, typ: { erdwand: 0.25, innenwand: 0.25 },
    z12: { wand: 0.25, dach: 0.25, unten: 0.25, erde: 0.25, aussen: 0.25, fenster: 1.3, tuer: 1.6 }, z12typ: { flachdach: 0.20 } },
  { wert: 'eh55', titel: 'Effizienzhaus 55 – Orientierung je Bauteil', kurz: 'EH55', gruppe: 'Deutschland', quelle: 'Referenzgebäude × 0,70 (H′T höchstens 70 % – gilt fürs ganze Gebäude, je Bauteil nur Orientierung)', stand: '22.11.2026', typ: mal(0.70) },
  { wert: 'eh40', titel: 'Effizienzhaus 40 – Orientierung je Bauteil', kurz: 'EH40', gruppe: 'Deutschland', quelle: 'Referenzgebäude × 0,55 (H′T höchstens 55 % – gilt fürs ganze Gebäude, je Bauteil nur Orientierung)', stand: '22.11.2026', typ: mal(0.55) },
  { wert: 'ph', titel: 'Passivhaus – Richtwerte', kurz: 'PH', gruppe: 'Freiwillig', quelle: 'Passivhaus Institut: Fenster Uw ≤ 0,80; opake Hülle ≤ 0,15 als Planungsrichtwert', stand: '22.11.2026',
    je: { wand: 0.15, dach: 0.15, unten: 0.15, erde: 0.15, aussen: 0.15, fenster: 0.80, tuer: 0.80 } },
  { wert: 'at', titel: 'Österreich – OIB-Richtlinie 6, Neubau', kurz: 'AT', gruppe: 'Nachbarländer', quelle: 'OIB-Richtlinie 6, Pkt. 4.4.1', stand: 'Ausgabe 2015',
    je: { wand: 0.35, dach: 0.20, unten: 0.40, erde: 0.40, aussen: 0.20, fenster: 1.40, tuer: 1.70 } },
  { wert: 'ch', titel: 'Schweiz – MuKEn 2014, Neubau / neue Bauteile', kurz: 'CH', gruppe: 'Nachbarländer', quelle: 'MuKEn 2014 Anhang 1 (Einzelbauteilnachweis)', stand: 'MuKEn 2014',
    je: { wand: 0.17, dach: 0.17, unten: 0.25, erde: 0.17, aussen: 0.17, fenster: 1.0, tuer: 1.2 } },
  { wert: 'chum', titel: 'Schweiz – MuKEn 2014, Umbau', kurz: 'CH Umbau', gruppe: 'Nachbarländer', quelle: 'MuKEn 2014 Anhang 2 (Umbauten und Umnutzungen)', stand: 'MuKEn 2014',
    je: { wand: 0.25, dach: 0.25, unten: 0.28, erde: 0.25, aussen: 0.25, fenster: 1.0, tuer: 1.2 } },
];
const GRUPPE_SOLL: Record<string, G> = { wand: 'wand', steildach: 'dach', flachdach: 'dach', ogd: 'dach', kellerdecke: 'unten', bodenplatte: 'erde', erdwand: 'erde', innenwand: 'unten',
  decke_aussen: 'aussen', fenster: 'fenster', tuer: 'tuer' };
export const sollVon = (wert: unknown) => SOLL.find((s) => s.wert === wert) ?? SOLL[0]!;

/** Höchstwert eines Bauteils nach dem Soll des Nachweises; zone „12“ = Innentemperatur 12 bis < 19 °C. null: keine Anforderung. */
export function hoechstwert(b: { typ: string; massnahme?: string; zone?: string }, soll: unknown, zone: string): number | null {
  const S = sollVon(soll), z = (b.zone || zone) === '12';
  if (S.wert === 'gm7') { const x = massnahmen(b.typ).find((y) => y.nr === b.massnahme); return x ? (z ? x.u12 : x.u19) : null; }
  const g = GRUPPE_SOLL[b.typ] ?? 'wand';
  if (z && S.z12) return S.z12typ?.[b.typ] ?? S.z12[g] ?? null;
  return S.typ?.[b.typ] ?? S.je?.[g] ?? null;
}

/** Bewertung gegen das Soll: ✓✓ deutlich besser (≤ 80 %) · ✓ erfüllt · ⚠ knapp drüber (bis +10 %) · ✗ nicht erfüllt (bis +50 %) · ✗✗ weit drüber. */
export const STUFEN = [{ zeichen: '✓✓', text: 'deutlich besser' }, { zeichen: '✓', text: 'erfüllt' }, { zeichen: '⚠', text: 'knapp drüber' }, { zeichen: '✗', text: 'nicht erfüllt' }, { zeichen: '✗✗', text: 'weit drüber' }];
export function stufe(u: number | null, umax: number | null): { stufe: number; zeichen: string; text: string; prozent: number } | null {
  if (u == null || umax == null) return null;
  const q = Math.round(u * 100) / 100 / umax, e = 1e-9;
  const s = q <= 0.8 + e ? 0 : q <= 1 + e ? 1 : q <= 1.1 + e ? 2 : q <= 1.5 + e ? 3 : 4;
  return { stufe: s, ...STUFEN[s]!, prozent: Math.round(q * 100) };
}

/** Welche Fassung gilt (§ 111 Abs. 2 GModG): Antragsdatum, sonst eingereichter Bauantrag, sonst heute. */
export const GMODG_AB = '2026-07-29';
export function fassung(antrag: string, eingereicht: string, heute: string): { kurz: string; text: string } {
  const d = antrag || eingereicht || heute, wo = antrag ? 'Antragsdatum' : eingereicht ? 'Bauantrag eingereicht' : 'heute, Antrag noch nicht gestellt';
  const tag = datumText(d);
  return d >= GMODG_AB ? { kurz: 'GModG', text: `GModG (seit 29.07.2026) – maßgeblich: ${wo} ${tag}` } : { kurz: 'GEG 2024', text: `GEG 2024 – Antrag vor dem 29.07.2026 (${tag}); Höchstwerte der Anlage 7 sind gleich` };
}

/** Baustoff (Katalog) → Rechenstoff; λ von Hand an der Schicht geht vor, μ/sd von Hand auch. Ohne Baustoff: λ der Schicht, μ 1. */
export function stoffAus(b: Werte | undefined, schicht?: Werte): Stoff {
  return { name: String(schicht?.material || b?.name || 'Schicht'), lambda: zahlOderNull(schicht?.lambda) ?? zahlOderNull(b?.lambda), rho: zahlOderNull(b?.rho) ?? 0, mu: zahlOderNull(schicht?.mu) ?? zahlOderNull(b?.mu) ?? 1,
    c: zahlOderNull(b?.c) ?? 1000, sd: zahlOderNull(schicht?.sd) ?? zahlOderNull(b?.sd), luft: b?.luft === true, belueftet: b?.belueftet === true, holz: (b?.holz as Stoff['holz']) || '', farbe: String(b?.farbe ?? '') };
}
/** Schichten eines Aufbaus (aufbau_schicht, Dicke in cm) → Rechenmodell (innen → außen, Dicke in m). */
export function rechenmodell(typ: string, schichten: Werte[], baustoff: (id: unknown) => Werte | undefined): Bauteil {
  const S: Schicht[] = [...schichten].sort((a, b) => Number(a.reihe ?? 0) - Number(b.reihe ?? 0)).filter((s) => Number(s.dicke) > 0).map((s) => {
    const breite = Number(s.gefach_breite) || 0, abstand = Number(s.gefach_abstand) || 0, g = s.gefach_baustoff ? baustoff(s.gefach_baustoff) : undefined;
    return { stoff: stoffAus(baustoff(s.baustoff), s), d: Number(s.dicke) / 100,
      ...(g && breite > 0 && abstand > 0 ? { gefach: { stoff: stoffAus(g), anteil: Math.min(1, breite / abstand), flucht: s.gefach_flucht === true } } : {}) };
  });
  return { typ, schichten: OBEN_INNEN.includes(typ) ? S : S.reverse() };
}
/** Was fehlt, damit gerechnet werden kann (jede Schicht braucht λ – außer Luftschichten). */
export const fehlt = (b: Bauteil) => b.schichten.filter((s) => !s.stoff.luft && !(s.stoff.lambda && s.stoff.lambda > 0)).map((s) => s.stoff.name);
/** Bauteilart des Gebäudemodells → Art im Wärmeschutz (Vorschlag; im Nachweis wählbar – z. B. Decke: oberste Geschossdecke oder Kellerdecke).
 *  dachform: die des Gebäudes – ein Dach am Gebäude mit Flachdach ist ein Flachdach (19.12.2026, vorher immer Steildach). */
export function typVonArt(art: unknown, dachform?: unknown): string {
  switch (art) {
    case 'innenwand': return 'innenwand';
    case 'dach': return dachform === 'flach' ? 'flachdach' : 'steildach';
    case 'decke': return 'ogd';
    case 'bodenplatte': case 'fundament': return 'bodenplatte';
    case 'fenster': return 'fenster';
    case 'tuer': return 'tuer';
    default: return 'wand';
  }
}

/** Wie viel dicker die Dämmung werden muss, damit U das Soll erreicht (wie bisher „fehlt: x cm → Dämmung dicker“): die Schicht mit dem
 *  kleinsten λ (keine Luftschicht) bekommt den fehlenden Widerstand ΔR = 1/Umax − 1/U, Dicke Δd = ΔR · λ, auf 0,5 cm aufgerundet.
 *  index: Stelle im Rechenmodell (innen → außen); null, wenn das Soll schon erreicht ist oder es keine Dämmschicht gibt. */
export function daemmungFehlt(b: Bauteil, u: number | null, umax: number | null): { index: number; cm: number; name: string } | null {
  if (u == null || umax == null || u <= umax) return null;
  let index = -1, lambda = Infinity;
  b.schichten.forEach((s, i) => { const l = s.stoff.lambda; if (!s.stoff.luft && l && l > 0 && l < lambda) { lambda = l; index = i; } });
  if (index < 0) return null;
  const cm = Math.ceil((1 / umax - 1 / u) * lambda * 100 * 2 - 1e-9) / 2;
  return { index, cm: Math.max(0.5, cm), name: b.schichten[index]!.stoff.name };
}

/** Art des Aufbaus im Gebäudemodell zu einer Bauteilart des Wärmeschutzes (neuer Aufbau, Übernahme) */
export const AUFBAU_ART: Record<string, string> = { wand: 'aussenwand', steildach: 'dach', flachdach: 'dach', ogd: 'decke', kellerdecke: 'decke', decke_aussen: 'decke', bodenplatte: 'bodenplatte', erdwand: 'aussenwand', innenwand: 'innenwand' };
