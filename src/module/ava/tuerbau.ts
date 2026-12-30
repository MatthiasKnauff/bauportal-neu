// Türbauer (Entscheidung 08.12.2026): Türen werden nicht wie Fenster geteilt, sondern Schritt für Schritt zusammengestellt – zwei
// getrennte Bauer für Innentüren und Außentüren (Türart, Flügel und Anschlag, Maße, Türblatt, Lichtausschnitt, Zarge bzw. Rahmen,
// Beschlag, Anforderungen, Zubehör). Die Auswahl steht in den Feldern der Türliste (Zarge, Türblatt, Schloss …); was nur die
// Ansicht braucht (Kante, Lichtausschnitt, Seitenteil, Oberlicht, Modell), steht als JSON im Feld „tuerbau“.
// Normmaß nach DIN 18101 / DIN 18100 aus dem Rohbaumaß: Wandöffnung = Baurichtmaß + 10 mm (Breite) bzw. + 5 mm (Höhe),
// Zargenfalzmaß = Baurichtmaß − 34 / − 17, Türblatt gefälzt − 15 / − 15, stumpf − 41 / − 28.
// Zubehör (Obentürschließer, Türstopper …) wird im LV zu eigenen Positionen. Reine Rechnung: Browser, Server und Tests gleich.
import { zahlLesen } from '../../kern/modell';
import type { Werte } from '../../kern/modell';
import { htmlText } from '../../kern/xml';
import { aufbauVon, blaetter, inMm } from './fensterbau';
import { jsonAus, rundAuf } from '../../kern/werttext';

export type Bauer = 'innen' | 'aussen';
/** Was nur die Ansicht und der Text brauchen (Feld „tuerbau“). */
export interface Tuerbau { kante?: 'gefaelzt' | 'stumpf'; la?: string; seitenteil?: 'links' | 'rechts' | 'beide'; oberlicht?: boolean; modell?: string;
  /** Breite je Seitenteil und Höhe des Oberlichts in mm (ohne: Vorgabe aus dem Elementmaß) */ stB?: number; olH?: number;
  /** Haustür (Recherche 09.12.2026): Füllung des Seitenteils, Briefkasten (Einwurf im Blatt bzw. Durchwurfanlage im Seitenteil, DIN EN 13724) mit Anzahl Fächer,
   *  Klingel/Sprechanlage, Hausnummer, Wärmeschutz (Ud nach GEG) */
  stf?: 'paneel'; brief?: 'schlitz' | 'st'; bk?: number; klingel?: 'taster' | 'tableau' | 'sprech' | 'video'; hnr?: 'ja' | 'licht'; ud?: string }
/** Vorgabe, solange kein Maß eingetragen ist: Seitenteil 22 % der Breite, Oberlicht 16 % der Höhe, je höchstens 450 mm. */
export const seitenteilBreite = (x: Tuerbau, B: number) => (x.seitenteil ? Math.min(Math.max(x.stB || Math.min(450, B * 0.22), 150), Math.max(150, (B - 700) / (x.seitenteil === 'beide' ? 2 : 1))) : 0);
export const oberlichtHoehe = (x: Tuerbau, H: number) => (x.oberlicht ? Math.min(Math.max(x.olH || Math.min(450, H * 0.16), 150), Math.max(150, H - 1900)) : 0);

const t = (w: Werte, k: string) => String(w[k] ?? '').trim();
/** Welcher Bauer zur Art gehört – Fenster haben keinen (Fensterbau). */
export function bauerVon(art: unknown): Bauer | null {
  const a = String(art ?? '').trim().toLowerCase();
  if (!a || a.includes('fenster')) return a ? null : 'innen';
  return /^(außen|aussen|nebeneingang|haus|tor)/.test(a) ? 'aussen' : 'innen';   // wie die Gruppen im LV (tueren.ts tuerGruppe)
}
export function tuerbauVon(w: Werte): Tuerbau {
  let x: Tuerbau = {};
  const y = jsonAus<Tuerbau | null>(t(w, 'tuerbau'), null); if (y && typeof y === 'object') x = y;
  // Häkchen „Oberlicht“ aus der Zeit vor dem Türbauer gilt weiter (ein Seitenteil braucht die Seite – das wählt man neu)
  return !x.oberlicht && t(w, 'ausstattung').split(',').map((k) => k.trim()).includes('oberlicht') ? { ...x, oberlicht: true } : x;
}
/** Zum Speichern: nur, was gesetzt ist – leer wird null (das Feld verschwindet aus der Ausführung). */
export const tuerbauText = (x: Tuerbau): string | null => { const e = Object.entries(x).filter(([, v]) => v !== undefined && v !== '' && v !== false); return e.length ? JSON.stringify(Object.fromEntries(e.sort(([a], [b]) => a.localeCompare(b)))) : null; };

// ---------- Normmaße ----------
export const NORM_BREITEN = [625, 750, 875, 1000, 1125, 1250], NORM_BREITEN_2FLG = [1250, 1375, 1500, 1625, 1750, 1875, 2000, 2125, 2250, 2375, 2500];
export const NORM_HOEHEN = [1875, 2000, 2125, 2250, 2375, 2500];
export const zweifluegelig = (flg: unknown) => /^2/.test(String(flg ?? ''));
export interface Normmass {
  /** Baurichtmaß (Nennmaß der Tür) */ brm: { b: number; h: number };
  /** Wandöffnung nach DIN 18100 */ wand: { b: number; h: number };
  /** Türblattaußenmaß */ blatt: { b: number; h: number };
  falz: { b: number; h: number };
  /** lichter Durchgang – je nach Zarge, hier für die übliche Umfassungszarge */ licht: { b: number; h: number };
  /** Rohbauöffnung − Wandöffnung nach Norm (0 = passt genau) */ abweichung: { b: number; h: number };
  passt: boolean;
}
/** Das größte Normmaß, das in die Rohbauöffnung passt (5 mm Luft nach unten erlaubt). Ohne passendes Maß: null. */
export function normmass(rohB: unknown, rohH: unknown, flg?: unknown, kante: Tuerbau['kante'] = 'gefaelzt'): Normmass | null {
  const b = inMm(rohB), h = inMm(rohH);
  if (!b || !h) return null;
  const wahl = (liste: number[], roh: number, zugabe: number) => [...liste].reverse().find((n) => n + zugabe <= roh + 5) ?? null;
  const nb = wahl(zweifluegelig(flg) ? NORM_BREITEN_2FLG : NORM_BREITEN, b, 10), nh = wahl(NORM_HOEHEN, h, 5);
  if (!nb || !nh) return null;
  const stumpf = kante === 'stumpf';
  const ab = { b: Math.round(b - (nb + 10)), h: Math.round(h - (nh + 5)) };
  return { brm: { b: nb, h: nh }, wand: { b: nb + 10, h: nh + 5 }, blatt: { b: nb - (stumpf ? 41 : 15), h: nh - (stumpf ? 28 : 15) }, falz: { b: nb - 34, h: nh - 17 },
    licht: { b: nb - 64, h: nh - 32 }, abweichung: ab, passt: Math.abs(ab.b) <= 5 && Math.abs(ab.h) <= 5 };
}
/** Einzelnes Normmaß zu einer Rohbaubreite bzw. -höhe – auch wenn das andere Maß noch fehlt (für die Wahl im Türbauer). */
export function normEinzel(roh: unknown, art: 'b' | 'h', flg?: unknown): number | null {
  const n = inMm(roh), zugabe = art === 'b' ? 10 : 5; if (!n) return null;
  return (art === 'h' ? NORM_HOEHEN : zweifluegelig(flg) ? NORM_BREITEN_2FLG : NORM_BREITEN).find((x) => Math.abs(n - (x + zugabe)) <= 5) ?? null;
}
/** Zeile für LV und Karte: „Baurichtmaß 875 × 2125 mm (DIN 18101), Türblatt gefälzt 860 × 2110 mm“. */
export const normText = (n: Normmass, kante: Tuerbau['kante'] = 'gefaelzt') => `Baurichtmaß ${n.brm.b} × ${n.brm.h} mm (DIN 18101), Türblatt ${kante === 'stumpf' ? 'stumpf' : 'gefälzt'} ${n.blatt.b} × ${n.blatt.h} mm`;
/** Maulweite der Zarge zur Wanddicke (Wand + Putz/Beplankung ist im Maß der Liste schon enthalten). */
export const maulweite = (wand: unknown) => { const n = zahlLesen(wand) ?? NaN; if (!Number.isFinite(n) || n <= 0) return 0; return Math.round(n < 3 ? n * 1000 : n < 100 ? n * 10 : n); };

// ---------- Auswahl je Bauer ----------
export interface Wahl { wert: string; titel?: string; hilfe?: string }
export interface Schritt {
  k: string; titel: string;
  /** Felder der Türliste (ein Wert) bzw. Schlüssel im Feld „tuerbau“ (bau: true) */
  felder: { feld: string; titel: string; bau?: boolean; wahl: Wahl[] }[];
  /** Häkchen der Ausstattung in diesem Schritt */ haken?: string[];
  /** Maße im Türbau (mm), sichtbar sobald „wenn“ gewählt ist */ masse?: { feld: 'stB' | 'olH' | 'bk'; titel: string; wenn: keyof Tuerbau; nur?: string }[];
}
const w = (...x: string[]): Wahl[] => x.map((wert) => ({ wert }));
export const LICHTAUSSCHNITTE: Wahl[] = [{ wert: '', titel: 'ohne' }, { wert: 'schmal', titel: 'schmal, senkrecht', hilfe: 'Streifen an der Schlossseite' }, { wert: 'mitte', titel: 'schmal, mittig' },
  { wert: 'din', titel: 'DIN-Lichtausschnitt', hilfe: 'oberes Drittel, wie bei Zimmertüren üblich' }, { wert: 'gross', titel: 'großflächig' }, { wert: 'quer3', titel: '3 Querfelder' }, { wert: 'bullauge', titel: 'Bullauge' }];
export const MODELLE: Wahl[] = [{ wert: '', titel: 'glatt' }, { wert: 'lisenen', titel: 'Lisenen (waagerechte Nuten)' }, { wert: 'kassette', titel: 'Kassetten' }, { wert: 'rahmen', titel: 'Rahmentür mit Füllung' }];
const KANTE: Wahl[] = [{ wert: 'gefaelzt', titel: 'gefälzt' }, { wert: 'stumpf', titel: 'stumpf einschlagend' }];
const MASSE_ST: NonNullable<Schritt['masse']> = [{ feld: 'stB', titel: 'Breite Seitenteil (mm)', wenn: 'seitenteil' }, { feld: 'olH', titel: 'Höhe Oberlicht (mm)', wenn: 'oberlicht' }];
const KLINGEL: Wahl[] = [{ wert: '', titel: 'bauseits' }, { wert: 'taster', titel: 'Klingeltaster' }, { wert: 'tableau', titel: 'Klingeltableau' }, { wert: 'sprech', titel: 'mit Sprechanlage' }, { wert: 'video', titel: 'mit Videosprechanlage' }];
const HNR: Wahl[] = [{ wert: '', titel: 'ohne' }, { wert: 'ja', titel: 'Hausnummer' }, { wert: 'licht', titel: 'Hausnummer beleuchtet' }];
const UD: Wahl[] = [{ wert: '1,8', titel: 'Ud ≤ 1,8 (GEG)' }, { wert: '1,3', titel: 'Ud ≤ 1,3 (Förderung)' }, { wert: '1,0', titel: 'Ud ≤ 1,0' }, { wert: '0,8', titel: 'Ud ≤ 0,8 (Passivhaus)' }];
const SEITENTEIL: Wahl[] = [{ wert: '', titel: 'ohne' }, { wert: 'links', titel: 'links' }, { wert: 'rechts', titel: 'rechts' }, { wert: 'beide', titel: 'beidseitig' }];
/** Zubehör: im LV eigene Positionen (Stück je Tür), nicht Teil der Ausführung. */
export const ZUBEHOER: Record<Bauer, string[]> = { innen: ['otsch', 'frl', 'stopper', 'bodend', 'eoeff', 'antrieb', 'zk', 'rm', 'sa', 'kanten'], aussen: ['otsch', 'stopper', 'bodend', 'magnetd', 'buerste', 'eoeff', 'antrieb', 'zk', 'rm', 'sa'] };
export const ZUBEHOER_TEXT: Record<string, { kurz: string; lang: string }> = {
  otsch: { kurz: 'Obentürschließer', lang: 'Obentürschließer mit Gleitschiene nach DIN EN 1154, Schließkraft passend zu Türbreite und -gewicht, Schließgeschwindigkeit und Endschlag einstellbar, liefern und montieren.' },
  frl: { kurz: 'Feststellanlage', lang: 'Feststellanlage für Feuer- und Rauchschutzabschlüsse mit Rauchmelder, Auslösevorrichtung und Feststellung, mit allgemeiner bauaufsichtlicher Zulassung, einschließlich Abnahmeprüfung, liefern und montieren.' },
  stopper: { kurz: 'Türstopper', lang: 'Türstopper mit Gummipuffer, Edelstahl, auf dem fertigen Boden bzw. an der Wand befestigt, liefern und montieren.' },
  bodend: { kurz: 'Absenkbare Bodendichtung', lang: 'Absenkbare Bodendichtung, in die Unterkante des Türblatts eingelassen, selbsttätig auslösend, liefern und einbauen.' },
  magnetd: { kurz: 'Magnet-/Anschlagdichtung an der Schwelle', lang: 'Magnet- bzw. Anschlagdichtung an der Türblattunterkante, mit der Schwelle zusammenwirkend, schlagregen- und winddicht, liefern und einbauen.' },
  buerste: { kurz: 'Bürstendichtung', lang: 'Bürstendichtung an der Türblattunterkante, im Aluminiumprofil, auf die Türbreite abgelängt, liefern und montieren.' },
  eoeff: { kurz: 'Elektrischer Türöffner', lang: 'Elektrischer Türöffner, passend zu Schloss und Zarge, mit Anschluss an die bauseitige Zuleitung, liefern und einbauen.' },
  antrieb: { kurz: 'Drehtürantrieb', lang: 'Elektromechanischer Drehtürantrieb nach DIN 18650 mit Tastern innen und außen und Sicherheitssensorik, einschließlich Inbetriebnahme und Abnahme, liefern und montieren.' },
  zk: { kurz: 'Zutrittskontrolle (Leser)', lang: 'Leser der Zutrittskontrolle neben der Tür mit Anschluss an die bauseitige Zuleitung, abgestimmt mit der Schließ- und Zutrittsplanung, liefern und montieren.' },
  rm: { kurz: 'Riegelschaltkontakt', lang: 'Riegelschaltkontakt zur Verschlussüberwachung, in die Zarge eingebaut, mit Anschluss an die bauseitige Zuleitung, liefern und einbauen.' },
  sa: { kurz: 'Profilzylinder der Schließanlage', lang: 'Profil-Doppelzylinder nach DIN 18252 als Teil der Schließanlage nach Schließplan, passend zur Türdicke, liefern und einbauen.' },
  kanten: { kurz: 'Kantenschutz', lang: 'Kantenschutz aus Edelstahl an der Schloss- und Bandkante des Türblatts, liefern und montieren.' },
};

export const SCHRITTE: Record<Bauer, Schritt[]> = {
  innen: [
    { k: 'art', titel: 'Türart', felder: [{ feld: 'art', titel: 'Art', wahl: w('Innentür', 'Wohnungseingangstür', 'Funktionstür', 'Brandschutztür', 'Rauchschutztür', 'Schallschutztür', 'Schiebetür', 'Ganzglastür', 'Stahltür') }] },
    { k: 'flg', titel: 'Flügel und Anschlag', felder: [{ feld: 'flg', titel: 'Flügel', wahl: w('1-flg.', '2-flg.', '2-flg. ungleich', 'Schiebetür', 'Pendeltür') }, { feld: 'din', titel: 'Öffnungsrichtung', wahl: [{ wert: 'DIN L', titel: 'DIN links' }, { wert: 'DIN R', titel: 'DIN rechts' }] }] },
    { k: 'blatt', titel: 'Türblatt', felder: [{ feld: 'kante', titel: 'Kante', bau: true, wahl: KANTE }, { feld: 'blatt', titel: 'Einlage', wahl: w('Röhrenspan', 'Vollspan', 'Holz massiv', 'Stahl doppelwandig', 'Ganzglas ESG', 'Brandschutzeinlage') },
      { feld: 'oberfl', titel: 'Oberfläche', wahl: w('CPL', 'HPL', 'Lack weiß', 'Lack RAL nach Wahl', 'Furnier', 'pulverbeschichtet', 'grundiert') }] },
    { k: 'licht', titel: 'Lichtausschnitt', felder: [{ feld: 'la', titel: 'Lichtausschnitt', bau: true, wahl: LICHTAUSSCHNITTE }, { feld: 'glas', titel: 'Verglasung', wahl: w('Klarglas VSG', 'Satinato ESG', 'Brandschutzglas', 'Drahtglas') }] },
    { k: 'zarge', titel: 'Zarge', felder: [{ feld: 'zarge', titel: 'Zarge', wahl: w('Holz-Umfassungszarge', 'Holz-Blockzarge', 'Stahl-Umfassungszarge', 'Stahl-Eckzarge', 'Stahl-Blockzarge', 'Ganzglas-Beschläge', 'zargenlos (flächenbündig)') },
      { feld: 'seitenteil', titel: 'Seitenteil', bau: true, wahl: SEITENTEIL }, { feld: 'oberlicht', titel: 'Oberlicht', bau: true, wahl: [{ wert: '', titel: 'ohne' }, { wert: 'ja', titel: 'mit Oberlicht' }] }], masse: MASSE_ST },
    { k: 'beschlag', titel: 'Beschlag', felder: [{ feld: 'beschlag', titel: 'Garnitur', wahl: w('Drücker/Drücker Edelstahl', 'Drücker/Drücker Alu', 'Drücker/Knauf', 'Stoßgriff', 'Muschelgriff') }, { feld: 'schloss', titel: 'Schloss', wahl: w('BB', 'PZ', 'WC', 'Panik', 'Motorschloss', 'ohne') }] },
    { k: 'anf', titel: 'Anforderungen', felder: [{ feld: 'brand', titel: 'Brand- und Rauchschutz', wahl: w('T30', 'T30-RS', 'T90', 'T90-RS', 'RS', 'EI2 30', 'EI2 90') }, { feld: 'schall', titel: 'Schallschutz', wahl: w('27 dB', '32 dB', '37 dB', '42 dB', '47 dB') },
      { feld: 'rc', titel: 'Einbruchhemmung', wahl: w('RC2', 'RC3', 'RC4') }, { feld: 'klima', titel: 'Klimaklasse', wahl: w('I', 'II', 'III') }], haken: ['bf', 'schwelle', 'nass', 'lueft', 'panik', 'notaus'] },
    { k: 'zub', titel: 'Zubehör', felder: [], haken: ZUBEHOER.innen },
  ],
  aussen: [
    { k: 'art', titel: 'Türart', felder: [{ feld: 'art', titel: 'Art', wahl: w('Haustür', 'Nebeneingangstür', 'Außentür') }] },
    // Element und Anschlag, Seitenteil, Oberlicht, Lichtausschnitt und Briefkasten: im Fensterbauer (Wunsch 09.12.2026) – Felder der Ansicht
    { k: 'rahmen', titel: 'Rahmen und Türblatt', felder: [{ feld: 'zarge', titel: 'Rahmen', wahl: w('Alu-Rahmen', 'Kunststoff-Rahmen', 'Holz-Rahmen', 'Holz-Alu-Rahmen', 'Stahl-Rahmen thermisch getrennt') },
      { feld: 'blatt', titel: 'Türblatt', wahl: w('Alu-Rahmen mit Füllung', 'flügelüberdeckende Füllung', 'Holz massiv', 'Stahl doppelwandig', 'Ganzglas ESG') }, { feld: 'modell', titel: 'Modell', bau: true, wahl: MODELLE },
      { feld: 'oberfl', titel: 'Oberfläche', wahl: w('pulverbeschichtet', 'Lack RAL nach Wahl', 'Lack weiß', 'Furnier', 'Dekorfolie') }] },
    { k: 'licht', titel: 'Verglasung', felder: [{ feld: 'glas', titel: 'Glas', wahl: w('Wärmeschutzglas 3-fach', 'Wärmeschutzglas 3-fach, VSG', 'Satinato', 'Ornamentglas') }] },
    { k: 'beschlag', titel: 'Beschlag', felder: [{ feld: 'beschlag', titel: 'Garnitur', wahl: w('Stoßgriff außen / Drücker innen', 'Knauf außen / Drücker innen', 'Drücker/Drücker Edelstahl') }, { feld: 'schloss', titel: 'Schloss', wahl: w('PZ Mehrfachverriegelung', 'PZ', 'Motorschloss', 'Panik') }] },
    { k: 'eingang', titel: 'Klingel und Hausnummer', felder: [{ feld: 'klingel', titel: 'Klingel', bau: true, wahl: KLINGEL }, { feld: 'hnr', titel: 'Hausnummer', bau: true, wahl: HNR }] },
    { k: 'anf', titel: 'Anforderungen', felder: [{ feld: 'ud', titel: 'Wärmeschutz', bau: true, wahl: UD }, { feld: 'rc', titel: 'Einbruchhemmung', wahl: w('RC2', 'RC3', 'RC4') }, { feld: 'klima', titel: 'Klimaklasse', wahl: w('II', 'III') }, { feld: 'schall', titel: 'Schallschutz', wahl: w('32 dB', '37 dB', '42 dB') }], haken: ['bf', 'schwelle', 'panik', 'notaus'] },
    { k: 'zub', titel: 'Zubehör', felder: [], haken: ZUBEHOER.aussen },
  ],
};
/** Wert eines Auswahlfelds (Feld der Liste oder Schlüssel im Türbau). */
export function wertVon(werte: Werte, f: Schritt['felder'][number]): string {
  if (!f.bau) return t(werte, f.feld);
  const x = tuerbauVon(werte)[f.feld as keyof Tuerbau];
  return x === true ? 'ja' : String(x ?? '') || (f.feld === 'kante' ? 'gefaelzt' : '');
}
/** Was beim Wählen gespeichert wird: Feld der Liste – bzw. der Türbau, dazu die passenden Häkchen der Ausstattung (Lichtausschnitt, Seitenteil, Oberlicht). */
export function wahlSetzen(werte: Werte, f: Schritt['felder'][number], wert: string): Werte {
  if (!f.bau) return { [f.feld]: wert || null };
  const bau = { ...tuerbauVon(werte) } as Record<string, unknown>;
  if (f.feld === 'oberlicht') bau.oberlicht = wert === 'ja' ? true : undefined; else bau[f.feld] = wert || undefined;
  if (f.feld === 'kante' && wert === 'gefaelzt') bau.kante = undefined;
  if (f.feld === 'brief' && wert === 'st' && !bau.seitenteil) bau.seitenteil = t(werte, 'din') === 'DIN R' ? 'links' : 'rechts';   // die Anlage sitzt im Seitenteil – an der Schlossseite, wenn noch keins gewählt ist
  if (f.feld === 'brief' && wert !== 'st') bau.bk = undefined;
  if (f.feld === 'seitenteil' && !wert) { bau.stB = undefined; bau.stf = undefined; if (bau.brief === 'st') { bau.brief = undefined; bau.bk = undefined; } }
  if (f.feld === 'oberlicht' && wert !== 'ja') bau.olH = undefined;   // gefälzt ist der Normalfall – steht nicht im Feld
  const haken = new Set(t(werte, 'ausstattung').split(',').map((x) => x.trim()).filter(Boolean));
  const um = (k: string, an: boolean) => { if (an) haken.add(k); else haken.delete(k); };
  if (f.feld === 'la') um('licht', !!wert);
  um('seitenteil', !!bau.seitenteil);
  if (f.feld === 'oberlicht') um('oberlicht', wert === 'ja');
  return { tuerbau: tuerbauText(bau as Tuerbau), ausstattung: [...haken].join(',') || null };
}
/** Ein Maß des Türbaus setzen (mm bzw. Anzahl) – leer nimmt wieder die Vorgabe. */
/** Die Maße der Maßkette in der Türansicht: Gesamtbreite/-höhe, Seitenteil, Oberlicht und die Tür dazwischen */
export type TuerMass = 'b' | 'h' | 'stB' | 'olH' | 'tuerB' | 'tuerH';
/** Ein Maß der Kette geändert (Türbauer): die Werte für das Element – die Tür dazwischen ändert das Gesamtmaß, Seitenteil und Oberlicht bleiben */
export function kettenMass(werte: Werte, mass: TuerMass, mm: number): Werte {
  const B = inMm(werte.b) || 885, H = inMm(werte.h) || 2130, bau = tuerbauVon(werte);
  if (mass === 'b' || mass === 'h') return { [mass]: mm };
  if (mass === 'stB' || mass === 'olH') return massSetzen(werte, mass, mm);
  if (mass === 'tuerB') return { b: Math.round(mm + seitenteilBreite(bau, B) * (bau.seitenteil === 'beide' ? 2 : bau.seitenteil ? 1 : 0)) };
  return { h: Math.round(mm + oberlichtHoehe(bau, H)) };
}
export function massSetzen(werte: Werte, feld: 'stB' | 'olH' | 'bk', wert: number | null): Werte {
  const bau = { ...tuerbauVon(werte) }; bau[feld] = wert && wert > 0 ? Math.round(wert) : undefined;
  return { tuerbau: tuerbauText(bau) };
}
/** Zeilen des Türbaus für den LV-Text (was nicht schon in den Feldern steht). */
export function tuerbauZeilen(werte: Werte): string[] {
  const x = tuerbauVon(werte), z: string[] = [], aussen = bauerVon(werte.art) === 'aussen';
  const titel = (liste: Wahl[], v: string) => liste.find((o) => o.wert === v)?.titel ?? v;
  if (x.kante === 'stumpf') z.push('Kante: stumpf einschlagend');
  if (x.modell) z.push(`Modell: ${titel(MODELLE, x.modell)}`);
  if (x.la && !aussen) z.push(`Lichtausschnitt: ${titel(LICHTAUSSCHNITTE, x.la)}`);
  // Haustür: Seitenteil, Oberlicht, Lichtausschnitt und Briefkasten stehen im Aufbau (Fensterbauer, aufbauText) – die Klingel zählt dessen Brieffächer
  const briefe = aussen ? blaetter(aufbauVon(werte).feld).filter((k) => k.fuell === 'brief').reduce((n, k) => n + Math.max(1, k.bk ?? 1), 0) : 0;
  const B = inMm(werte.b), H = inMm(werte.h), fach = Math.max(1, briefe || (x.bk ?? 1));
  if (x.seitenteil && !aussen) z.push(`Seitenteil: ${titel(SEITENTEIL, x.seitenteil)}, ${x.stf === 'paneel' ? 'geschlossen mit wärmegedämmtem Paneel' : 'verglast'}${B ? `, Breite ${x.seitenteil === 'beide' ? 'je ' : ''}${Math.round(seitenteilBreite(x, B))} mm` : ''}`);
  if (x.oberlicht && !aussen) z.push(`Oberlicht: verglast${H ? `, Höhe ${Math.round(oberlichtHoehe(x, H))} mm` : ''}`);
  if (x.brief === 'schlitz' && !aussen) z.push('Briefeinwurf im Türblatt: Einwurfklappe außen, Innenklappe, wärmegedämmt, Einwurf nach DIN EN 13724');
  if (x.brief === 'st' && !aussen) z.push(`Briefkastenanlage im Seitenteil: Durchwurfanlage mit ${fach} ${fach === 1 ? 'Brieffach' : 'Brieffächern'} nach DIN EN 13724 (Einwurf mind. 230 mm breit, für C4), Einwurf außen, Entnahme innen, thermisch getrennt und wärmegedämmt, Namensschilder, Entnahmetüren mit Zylinderschloss; Mitte der Einwürfe zwischen 700 und 1700 mm über dem Boden`);
  if (x.klingel) z.push(`Klingel: ${{ taster: 'Klingeltaster mit Namensschild', tableau: `Klingeltableau mit ${fach} ${fach === 1 ? 'Taster' : 'Tastern'} und Namensschildern`, sprech: `Klingeltableau mit ${fach} ${fach === 1 ? 'Taster' : 'Tastern'}, Namensschildern und Sprechstelle (Türsprechanlage), Leerrohr und Anschluss an die bauseitige Zuleitung`, video: `Klingeltableau mit ${fach} ${fach === 1 ? 'Taster' : 'Tastern'}, Namensschildern, Sprechstelle und Kamera (Videosprechanlage), Leerrohr und Anschluss an die bauseitige Zuleitung` }[x.klingel]}${briefe || (x.brief === 'st' && !aussen) ? ', in die Briefkastenanlage eingebaut' : ''}`);
  if (x.hnr) z.push(`Hausnummer: ${x.hnr === 'licht' ? 'hinterleuchtet' : 'graviert bzw. aufgesetzt'}`);
  if (x.ud) z.push(`Wärmeschutz: Ud ≤ ${x.ud} W/(m²K) für das ganze Element, Nachweis des Herstellers`);
  if (bauerVon(werte.art) === 'aussen') z.push('Außentür nach DIN EN 14351-1 mit CE-Kennzeichnung; Schlagregendichtheit, Luftdurchlässigkeit und Windlast nach Lage des Gebäudes mit Prüfzeugnis');
  return z;
}
/** Rückweg zu tuerbauZeilen (09.12.2026): Zeilen „Merkmal: Wert“, die im LV geändert wurden, zurück in den Türbau. alt/neu: Merkmal → Wert
 *  aus dem erzeugten und dem geänderten Text. Gibt den geänderten Türbau – oder null, wenn keine seiner Zeilen anders ist. */
/** Zeilen des Türbaus, die tuerbauAusZeilen aus dem LV-Text zurückliest – sie sind kein freier Text. */
export const TUERBAU_TITEL = ['Kante', 'Modell', 'Lichtausschnitt', 'Seitenteil', 'Oberlicht', 'Briefkastenanlage im Seitenteil', 'Wärmeschutz'];
export function tuerbauAusZeilen(alt: Map<string, string>, neu: Map<string, string>, vorher: Tuerbau): Tuerbau | null {
  const x: Tuerbau = { ...vorher }; let anders = false;
  const geaendert = (k: string) => (alt.get(k) ?? '') !== (neu.get(k) ?? '');
  const wert = (liste: Wahl[], text: string) => liste.find((o) => (o.titel ?? o.wert).toLowerCase() === text.trim().toLowerCase())?.wert;
  const zahl = (text: string, vor: RegExp) => { const m = vor.exec(text); return m ? Math.round(Number(m[1]!.replace(/\./g, '').replace(',', '.'))) || undefined : undefined; };
  if (geaendert('Kante')) { anders = true; x.kante = /stumpf/i.test(neu.get('Kante') ?? '') ? 'stumpf' : undefined; }
  if (geaendert('Modell')) { const v = wert(MODELLE, neu.get('Modell') ?? ''); if (v !== undefined || !neu.has('Modell')) { anders = true; x.modell = v || undefined; } }
  if (geaendert('Lichtausschnitt')) { const v = wert(LICHTAUSSCHNITTE, neu.get('Lichtausschnitt') ?? ''); if (v !== undefined || !neu.has('Lichtausschnitt')) { anders = true; x.la = v || undefined; } }
  if (geaendert('Seitenteil')) {
    const tx = neu.get('Seitenteil'); anders = true;
    if (!tx) { x.seitenteil = undefined; x.stB = undefined; x.stf = undefined; if (x.brief === 'st') { x.brief = undefined; x.bk = undefined; } }
    else { const seite = /beid/i.test(tx) ? 'beide' : /links/i.test(tx) ? 'links' : /rechts/i.test(tx) ? 'rechts' : x.seitenteil; if (seite) x.seitenteil = seite;
      x.stf = /paneel|geschlossen/i.test(tx) ? 'paneel' : undefined; const b = zahl(tx, /Breite\s+(?:je\s+)?([\d.,]+)\s*mm/i); if (b) x.stB = b; }
  }
  if (geaendert('Oberlicht')) { const tx = neu.get('Oberlicht'); anders = true; if (!tx) { x.oberlicht = undefined; x.olH = undefined; } else { x.oberlicht = true; const h = zahl(tx, /Höhe\s+([\d.,]+)\s*mm/i); if (h) x.olH = h; } }
  if (geaendert('Briefkastenanlage im Seitenteil')) { const n = zahl(neu.get('Briefkastenanlage im Seitenteil') ?? '', /mit\s+(\d+)\s+Brief/i); if (n) { anders = true; x.bk = n; } }
  if (geaendert('Wärmeschutz')) { const m = /Ud\s*≤\s*([\d.,]+)/.exec(neu.get('Wärmeschutz') ?? ''); anders = true; x.ud = m ? m[1]!.replace('.', ',') : undefined; }
  return anders ? x : null;
}
/** Zubehör einer Tür (angehakt und für ihren Bauer als eigene Position vorgesehen). */
export function zubehoerVon(werte: Werte): string[] {
  const b = bauerVon(werte.art); if (!b) return [];
  const hat = new Set(t(werte, 'ausstattung').split(',').map((x) => x.trim()).filter(Boolean));
  return ZUBEHOER[b].filter((k) => hat.has(k));
}
/** Alle Kürzel, die als Zubehör eigene Positionen werden. */
export const ZUBEHOER_ALLE = new Set([...ZUBEHOER.innen, ...ZUBEHOER.aussen]);

// ---------- Ansicht ----------
const FARBE = (oberfl: string, blatt: string): string => {
  const o = `${oberfl} ${blatt}`.toLowerCase();
  if (o.includes('ganzglas')) return '#dff0f7';
  if (/furnier|holz massiv|dekor/.test(o)) return '#dcbf94';
  if (/pulver|ral|grundiert|stahl/.test(o)) return '#b9c1c8';
  return '#f6f5f1';
};
const r = (n: number) => rundAuf(n, 1);
/** Ansicht der Tür von der Bandseite (die Seite, zu der sie aufgeht): Zarge, Blatt, Bänder, Griff, Lichtausschnitt, Seitenteil, Oberlicht – mit Maßen. */
export function tuerSvg(werte: Werte, platz = 260, mitMass = true, kennung = 't'): string {
  const B = inMm(werte.b) || 885, H = inMm(werte.h) || 2130, bau = tuerbauVon(werte), bauer = bauerVon(werte.art) ?? 'innen';
  const teilig = !!bau.seitenteil || !!bau.oberlicht, rand = mitMass ? (teilig ? 52 : 34) : 4, s = Math.min((platz - 2 * rand) / B, (platz * 1.25 - 2 * rand) / H);
  const W = r(B * s + 2 * rand), HH = r(H * s + 2 * rand), x0 = rand, y0 = rand;
  const glas = '#cfe6f1', linie = '#333', z = bauer === 'aussen' ? 70 : 45;   // Ansichtsbreite Rahmen bzw. Zarge
  const zweifl = zweifluegelig(werte.flg), schiebe = /schiebe/i.test(`${t(werte, 'flg')} ${t(werte, 'art')}`), ganzglas = /ganzglas/i.test(`${t(werte, 'blatt')} ${t(werte, 'art')}`);
  const stB = seitenteilBreite(bau, B), olH = oberlichtHoehe(bau, H);
  const links = bau.seitenteil === 'links' || bau.seitenteil === 'beide' ? stB : 0, rechts = bau.seitenteil === 'rechts' || bau.seitenteil === 'beide' ? stB : 0;
  const teile: string[] = [];
  const kasten = (x: number, y: number, b: number, h: number, fill: string, sw = 1) => teile.push(`<rect x="${r(x0 + x * s)}" y="${r(y0 + y * s)}" width="${r(b * s)}" height="${r(h * s)}" fill="${fill}" stroke="${linie}" stroke-width="${sw}"/>`);
  // Rahmen / Zarge über das ganze Element, darin Seitenteile, Oberlicht und die Tür
  kasten(0, 0, B, H, '#e9e7e1', 1.2);
  const stFarbe = bau.stf === 'paneel' ? '#dcdad3' : glas, stH = H - z - (bauer === 'aussen' ? 25 : 0);
  if (links) kasten(z, z, links - z, stH, stFarbe);
  if (rechts) kasten(B - rechts, z, rechts - z, stH, stFarbe);
  // Briefkastenanlage im Seitenteil (an der Schlossseite, sonst im vorhandenen): Fächer zwischen 700 und 1700 mm über dem Boden, darüber das Klingeltableau
  if (bau.brief === 'st' && (links || rechts)) {
    const rechtsDrin = rechts && (t(werte, 'din') !== 'DIN R' || !links), sx0 = rechtsDrin ? B - rechts : z, sb = (rechtsDrin ? rechts : links) - z;
    // Regel (09.12.2026): das Klingel-/Briefkastenfeld teilt das Glas bzw. Paneel über die ganze Breite – nie läuft die Füllung darum herum
    const n = Math.max(1, bau.bk ?? 1), bx = sx0, bb = sb, hoch = Math.min(1000, n * 130), fy = H - 700 - hoch, kopf = bau.klingel ? 200 : 0, ay = Math.max(z + 40, fy - kopf);
    kasten(bx, ay, bb, hoch + kopf, '#c8ccd0', 1);
    for (let i = 0; i < n; i++) kasten(bx + bb * 0.1, fy + hoch * i / n + hoch / n * 0.3, bb * 0.8, Math.min(34, hoch / n * 0.3), '#555', 0.4);
    if (bau.klingel) for (let i = 0; i < Math.min(n, 6); i++) teile.push(`<circle cx="${r(x0 + (bx + bb * (0.2 + 0.6 * (Math.min(n, 6) === 1 ? 0.5 : i / (Math.min(n, 6) - 1)))) * s)}" cy="${r(y0 + (ay + 100) * s)}" r="${r(Math.max(22 * s, 1.6))}" fill="#fff" stroke="${linie}" stroke-width="0.6"/>`);
  }
  const tx = links + (links ? 0 : z), tb = B - links - rechts - (links ? 0 : z) - (rechts ? 0 : z);
  const lx = links ? links + z / 2 : tx, lb = links || rechts ? B - links - rechts - (links ? z / 2 : z) - (rechts ? z / 2 : z) : tb;
  if (olH) kasten(lx, z, lb, olH - z, glas);
  const ty = olH ? olH + z / 2 : z, th = H - ty - (bauer === 'aussen' ? 25 : 8);   // Schwelle außen, Bodenluft innen
  const farbe = FARBE(t(werte, 'oberfl'), `${t(werte, 'blatt')} ${t(werte, 'art')}`);
  const bandLinks = t(werte, 'din') !== 'DIN R';
  const fluegel = (x: number, b: number, bandL: boolean, griff: boolean) => {
    kasten(x, ty, b, th, ganzglas ? glas : farbe, 1.1);
    // Modell (Außentür): Nuten bzw. Kassetten
    if (bau.modell === 'lisenen') for (let i = 1; i <= 4; i++) teile.push(`<line x1="${r(x0 + (x + 30) * s)}" y1="${r(y0 + (ty + th * i / 5) * s)}" x2="${r(x0 + (x + b - 30) * s)}" y2="${r(y0 + (ty + th * i / 5) * s)}" stroke="#777" stroke-width="0.8"/>`);
    if (bau.modell === 'kassette') { kasten(x + b * 0.14, ty + th * 0.08, b * 0.72, th * 0.38, 'none', 0.8); kasten(x + b * 0.14, ty + th * 0.54, b * 0.72, th * 0.38, 'none', 0.8); }
    if (bau.modell === 'rahmen') kasten(x + 110, ty + 110, b - 220, th - 220, 'none', 0.8);
    // Lichtausschnitt
    const sx = bandL ? x + b - 150 - Math.min(230, b * 0.27) : x + Math.min(230, b * 0.27);   // Streifen an der Schlossseite, ein gutes Stück vom Rand (Wunsch 08.12.2026)
    if (bau.la === 'schmal') kasten(sx, ty + th * 0.12, 150, th * 0.62, glas);
    if (bau.la === 'mitte') kasten(x + b / 2 - 90, ty + th * 0.12, 180, th * 0.62, glas);
    if (bau.la === 'din') kasten(x + b * 0.2, ty + th * 0.1, b * 0.6, th * 0.34, glas);
    if (bau.la === 'gross') kasten(x + b * 0.16, ty + th * 0.08, b * 0.68, th * 0.78, glas);
    if (bau.la === 'quer3') for (let i = 0; i < 3; i++) kasten(x + b * 0.2, ty + th * (0.12 + i * 0.2), b * 0.6, th * 0.14, glas);
    if (bau.la === 'bullauge') teile.push(`<circle cx="${r(x0 + (x + b / 2) * s)}" cy="${r(y0 + (ty + th * 0.3) * s)}" r="${r(Math.min(b * 0.24, 220) * s)}" fill="${glas}" stroke="${linie}" stroke-width="1"/>`);
    if (bau.brief === 'schlitz' && griff) kasten(x + b / 2 - 130, ty + th - 1000, 260, 40, '#555', 0.5);   // Briefeinwurf im Türblatt
    // Bänder (nicht bei Schiebetüren): zwei, bei Außentüren und hohen Türen drei
    if (!schiebe) { const n = bauer === 'aussen' || th > 2200 ? 3 : 2, bx = bandL ? x - 12 : x + b - 12;
      for (let i = 0; i < n; i++) kasten(bx, ty + (n === 2 ? [240, th - 400][i]! : [240, th / 2 - 80, th - 400][i]!), 24, 160, '#666', 0.5); }
    // Griff auf 1050 mm über dem Boden an der Schlossseite
    if (griff) { const gx = bandL ? x + b - 95 : x + 60, gy = ty + th - 1050, beschlag = t(werte, 'beschlag').toLowerCase();
      if (schiebe || beschlag.includes('muschel')) kasten(gx, gy - 90, 40, 180, '#888', 0.6);
      else if (beschlag.startsWith('stoßgriff')) kasten(gx, gy - 500, 34, 1000, '#888', 0.6);
      else if (beschlag.startsWith('knauf')) teile.push(`<circle cx="${r(x0 + (gx + 18) * s)}" cy="${r(y0 + gy * s)}" r="${r(34 * s)}" fill="#888" stroke="${linie}" stroke-width="0.6"/>`);
      else { kasten(gx - 4, gy - 30, 30, 150, '#aaa', 0.5); kasten(bandL ? gx - 110 : gx + 12, gy - 11, 120, 22, '#888', 0.6); } }
  };
  if (zweifl && !schiebe) { const geh = /ungleich/.test(t(werte, 'flg')) ? tb * 0.64 : tb / 2;
    if (bandLinks) { fluegel(tx, geh, true, true); fluegel(tx + geh, tb - geh, false, false); } else { fluegel(tx + tb - geh, geh, false, true); fluegel(tx, tb - geh, true, false); } }
  else fluegel(tx, tb, bandLinks, true);
  if (schiebe) { const y = y0 + (ty + th / 2) * s, xa = x0 + (tx + tb * 0.3) * s, xb = x0 + (tx + tb * 0.7) * s, [v, n] = bandLinks ? [xb, xa] : [xa, xb];
    teile.push(`<path d="M${r(v)} ${r(y)} L${r(n)} ${r(y)} M${r(n + (bandLinks ? 7 : -7))} ${r(y - 5)} L${r(n)} ${r(y)} L${r(n + (bandLinks ? 7 : -7))} ${r(y + 5)}" fill="none" stroke="${linie}" stroke-width="1.2"/>`); }
  if (bauer === 'aussen') teile.push(`<rect x="${r(x0)}" y="${r(y0 + (H - 25) * s)}" width="${r(B * s)}" height="${r(25 * s)}" fill="#8c8c8c" stroke="${linie}" stroke-width="0.6"/>`);
  if (mitMass) {
    const yb = y0 + H * s + 16, xr = x0 + B * s + 16, f = 'font-family="sans-serif" font-size="11" fill="#1e1e1e" text-anchor="middle"';
    const klein = f.replace('font-size="11"', 'font-size="9.5"');
    // Maßkette: mit Seitenteil bzw. Oberlicht zuerst die Teile, außen das Gesamtmaß
    const kette = (von: number, bis: number, y: number, zahl: number, ff: string, mass: TuerMass) => teile.push(`<line x1="${r(x0 + von * s)}" y1="${r(y)}" x2="${r(x0 + bis * s)}" y2="${r(y)}" stroke="${linie}" stroke-width="0.8"/>`
      + [von, bis].map((q) => `<line x1="${r(x0 + q * s)}" y1="${r(y - 3)}" x2="${r(x0 + q * s)}" y2="${r(y + 3)}" stroke="${linie}" stroke-width="0.8"/>`).join('') + `<text x="${r(x0 + (von + bis) / 2 * s)}" y="${r(y + 12)}" ${ff} data-mass="${mass}" data-mm="${Math.round(zahl)}">${Math.round(zahl)}</text>`);
    const ketteH = (von: number, bis: number, x: number, zahl: number, ff: string, mass: TuerMass) => teile.push(`<line x1="${r(x)}" y1="${r(y0 + von * s)}" x2="${r(x)}" y2="${r(y0 + bis * s)}" stroke="${linie}" stroke-width="0.8"/>`
      + [von, bis].map((q) => `<line x1="${r(x - 3)}" y1="${r(y0 + q * s)}" x2="${r(x + 3)}" y2="${r(y0 + q * s)}" stroke="${linie}" stroke-width="0.8"/>`).join('') + `<text x="${r(x + 11)}" y="${r(y0 + (von + bis) / 2 * s)}" ${ff} transform="rotate(-90 ${r(x + 11)} ${r(y0 + (von + bis) / 2 * s)})" data-mass="${mass}" data-mm="${Math.round(zahl)}">${Math.round(zahl)}</text>`);
    // jede Zahl mit ihrem Maß (data-mass) – im Türbauer anklicken und eintippen (Baustein Maßplatz, 17.12.2026)
    if (links || rechts) { if (links) kette(0, links, yb, links, klein, 'stB'); kette(links, B - rechts, yb, B - links - rechts, klein, 'tuerB'); if (rechts) kette(B - rechts, B, yb, rechts, klein, 'stB'); }
    kette(0, B, links || rechts ? yb + 18 : yb, B, f, 'b');
    if (olH) { ketteH(0, olH, xr, olH, klein, 'olH'); ketteH(olH, H, xr, H - olH, klein, 'tuerH'); }
    ketteH(0, H, olH ? xr + 18 : xr, H, f, 'h');
    if (!schiebe && t(werte, 'din')) teile.push(`<text x="${r(x0 + B * s / 2)}" y="${r(y0 - 8)}" ${f}>${htmlText(t(werte, 'din'))}</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${HH}" width="${W}" height="${HH}" role="img" aria-label="Ansicht der Tür" data-k="${htmlText(kennung)}">${teile.join('')}</svg>`;
}
