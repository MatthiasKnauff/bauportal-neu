// Fensterbau (Entscheidung 06.12.2026, wie Schüco Polyplan): ein Element aus Elementtyp, Form und Teilung. Die Teilung ist ein Baum:
// ein Feld ist entweder ein Blatt (Öffnungsart, Füllung Glas oder Paneel, Sprossen) oder senkrecht/waagerecht in Teile geteilt
// (mit Pfosten bzw. Kämpfer, oder als Stulp ohne Pfosten). Daraus entstehen die Ansicht von innen (Öffnungszeichen mit der Spitze zur
// Griffseite, „+“ = Festverglasung), die Kurzbeschreibung für die Liste und der Text der LV-Position.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import { zahlLesen } from '../../kern/modell';
import { htmlText } from '../../kern/xml';
import { jsonAus, zahlBis, rundAuf } from '../../kern/werttext';

export type Art = 'fest' | 'dk_l' | 'dk_r' | 'd_l' | 'd_r' | 'k' | 'klapp' | 's_l' | 's_r' | 'hs_l' | 'hs_r' | 'tuer_l' | 'tuer_r';
export type Typ = 'fenster' | 'schwelle' | 'tuer' | 'hst' | 'schiebe' | 'haustuer';
export type Form = 'rechteck' | 'schraeg' | 'rundbogen' | 'segment' | 'rund' | 'dreieck';
/** Füllung: Glas (ohne Angabe; beim Türflügel der Haustür das Türblatt), Paneel, Briefkastenanlage (Haustür, mit bk Fächern) bzw. beim
 *  Türflügel der Haustür „glas“ = Ganzglas. la: Lichtausschnitt im Türblatt, einwurf: Briefeinwurf im Türblatt (Haustür, 09.12.2026). */
export interface Blatt { id: string; art: Art; fuell?: 'paneel' | 'brief' | 'glas'; sprossen?: string /* „senkrecht x waagerecht“, z. B. 1x1 */; la?: string; einwurf?: boolean; bk?: number }
export interface Teilung { id: string; t: 'v' | 'h'; stulp?: boolean; teile: { g: number; k: Feld }[] }
export type Feld = Blatt | Teilung;
export interface Aufbau { typ: Typ; form: Form; fm?: number /* Höhe links (schräg) bzw. Stichhöhe (Segmentbogen) in mm */; feld: Feld;
  /** Haustür: Türblatt aus der Liste (Feld „blatt“) – nur zum Zeichnen, aufbauVon setzt es, gespeichert wird es nicht (14.12.2026) */
  blatt?: string;
  /** Haustür: Klingel aus dem Türbauer (Feld „tuerbau“) – nur zum Zeichnen der Taster an der Briefkastenanlage, nicht gespeichert (14.12.2026) */
  klingel?: string }

export const ARTEN: Record<Art, string> = { fest: 'Festverglasung', dk_l: 'Dreh-Kipp, Band links', dk_r: 'Dreh-Kipp, Band rechts', d_l: 'Dreh, Band links', d_r: 'Dreh, Band rechts',
  k: 'Kipp', klapp: 'Klapp', s_l: 'Schiebe nach links', s_r: 'Schiebe nach rechts', hs_l: 'Hebe-Schiebe nach links', hs_r: 'Hebe-Schiebe nach rechts', tuer_l: 'Tür, Band links', tuer_r: 'Tür, Band rechts' };
const KURZ: Record<Art, string> = { fest: 'F', dk_l: 'DK l', dk_r: 'DK r', d_l: 'D l', d_r: 'D r', k: 'K', klapp: 'Kl', s_l: 'S ←', s_r: 'S →', hs_l: 'HS ←', hs_r: 'HS →', tuer_l: 'Tür l', tuer_r: 'Tür r' };
export const TYPEN: Record<Typ, string> = { fenster: 'Fenster / Fenstertür', schwelle: 'Fenstertür mit Schwelle', tuer: 'Tür', hst: 'Hebeschiebetür', schiebe: 'Schiebefenster', haustuer: 'Haustür / Außentür' };
export const FORMEN: Record<Form, string> = { rechteck: 'Rechteckig', schraeg: 'Schräg', rundbogen: 'Rundbogen', segment: 'Segmentbogen', rund: 'Rund', dreieck: 'Dreieck' };
/** Welche Öffnungsarten ein Elementtyp kennt (die erste nach „fest“ ist die Vorgabe). */
export const ARTEN_JE_TYP: Record<Typ, Art[]> = { fenster: ['fest', 'dk_l', 'dk_r', 'd_l', 'd_r', 'k', 'klapp'], schwelle: ['fest', 'dk_l', 'dk_r', 'd_l', 'd_r', 'k'],
  tuer: ['fest', 'tuer_l', 'tuer_r', 'k'], hst: ['fest', 'hs_l', 'hs_r'], schiebe: ['fest', 's_l', 's_r'], haustuer: ['fest', 'tuer_l', 'tuer_r'] };
export const SPROSSEN: [string, string][] = [['', 'keine'], ['0x1', '1 waagerecht'], ['1x0', '1 senkrecht'], ['1x1', 'Kreuz'], ['1x2', '2 × 3 Felder'], ['2x2', '3 × 3 Felder']];
/** Profilmaße (mm) für die Ansicht – keine Statik, nur das Bild. */
export const RAHMEN = 70, PFOSTEN = 80, FLUEGEL = 60, SPROSSE = 26, SCHWELLE = 25;
// Zwischen zwei Flügeln ist der Pfosten bzw. Riegel 40 % schmaler (Wunsch 08.12.2026): dort stehen schon die beiden Flügelrahmen daneben
export const PFOSTEN_FLUEGEL = PFOSTEN * 0.6;

let zaehler = 0;
export const neueId = () => `f${Date.now().toString(36)}${(zaehler++).toString(36)}`;
const B = (art: Art, x: Partial<Blatt> = {}): Blatt => ({ id: neueId(), art, ...x });
const T = (t: 'v' | 'h', teile: [number, Feld][], stulp = false): Teilung => ({ id: neueId(), t, ...(stulp ? { stulp } : {}), teile: teile.map(([g, k]) => ({ g, k })) });
export const istBlatt = (k: Feld): k is Blatt => 'art' in k;

/** Teilungsvorlagen wie in Polyplan (Gewichte in mm, sie werden auf das Element verteilt). */
export const VORLAGEN: { k: string; titel: string; bau: (typ: Typ, h: number) => Feld }[] = [
  { k: 'ein', titel: 'einteilig', bau: (typ) => B(typ === 'tuer' ? 'tuer_r' : typ === 'hst' ? 'hs_r' : typ === 'schiebe' ? 's_r' : 'dk_l') },
  { k: '2x1', titel: 'zweiteilig 2×1', bau: (typ) => T('v', [[1, B(typ === 'hst' ? 'hs_r' : typ === 'schiebe' ? 's_r' : 'dk_r')], [1, B(typ === 'hst' || typ === 'schiebe' ? 'fest' : 'dk_l')]]) },
  { k: 'stulp', titel: 'Stulpfenster', bau: () => T('v', [[1, B('d_l')], [1, B('dk_r')]], true) },
  { k: '3x1', titel: 'dreiteilig 3×1', bau: () => T('v', [[1, B('dk_r')], [1, B('fest')], [1, B('dk_l')]]) },
  { k: '1x2', titel: 'zweiteilig 1×2', bau: () => T('h', [[1, B('fest')], [1, B('dk_l')]]) },
  { k: 'unter', titel: 'mit Unterlicht', bau: (_t, h) => T('h', [[Math.max(h - 500, 300), B('dk_l')], [500, B('fest')]]) },
  { k: 'ober', titel: 'mit Oberlicht', bau: (_t, h) => T('h', [[450, B('k')], [Math.max(h - 450, 300), B('dk_l')]]) },
  { k: 'stulp4', titel: 'Stulp vierteilig, geteilte Brüstung', bau: (_t, h) => T('h', [[Math.max(h - 550, 300), T('v', [[1, B('d_l')], [1, B('dk_r')]], true)], [550, T('v', [[1, B('fest')], [1, B('fest')]])]]) },
  { k: 'bock_l', titel: 'Bockfenster links', bau: (_t, h) => T('v', [[1, T('h', [[450, B('k')], [Math.max(h - 450, 300), B('dk_r')]])], [1, B('dk_l')]]) },
  { k: 'bock_r', titel: 'Bockfenster rechts', bau: (_t, h) => T('v', [[1, B('dk_r')], [1, T('h', [[450, B('k')], [Math.max(h - 450, 300), B('dk_l')]])]]) },
  { k: 'bock_m', titel: 'Bockfenster mitte', bau: (_t, h) => T('v', [[1, B('dk_r')], [1, T('h', [[450, B('k')], [Math.max(h - 450, 300), B('fest')]])], [1, B('dk_l')]]) },
];

/** Haustür (Wunsch 09.12.2026: wie der Fensterbauer): Türflügel, Seitenteile und Oberlicht als Felder – Pfosten ziehen, Maße der Kette eintippen. */
const ST = 420, OL = 400;
export const HAUSTUER_VORLAGEN: typeof VORLAGEN = [
  { k: 'ht', titel: 'Tür', bau: () => B('tuer_l') },
  { k: 'ht_stl', titel: 'Seitenteil links', bau: () => T('v', [[ST, B('fest')], [1000, B('tuer_l')]]) },
  { k: 'ht_str', titel: 'Seitenteil rechts', bau: () => T('v', [[1000, B('tuer_r')], [ST, B('fest')]]) },
  { k: 'ht_st2', titel: 'Seitenteile beidseitig', bau: () => T('v', [[ST, B('fest')], [1000, B('tuer_l')], [ST, B('fest')]]) },
  { k: 'ht_ol', titel: 'mit Oberlicht', bau: (_t, h) => T('h', [[OL, B('fest')], [Math.max(h - OL, 1800), B('tuer_l')]]) },
  { k: 'ht_stol', titel: 'Seitenteil und Oberlicht', bau: (_t, h) => T('h', [[OL, B('fest')], [Math.max(h - OL, 1800), T('v', [[ST, B('fest')], [1000, B('tuer_l')]])]]) },
  { k: 'ht_2', titel: 'zweiflügelig', bau: () => T('v', [[1, B('tuer_l')], [1, B('tuer_r')]], true) },
];
/** Hebeschiebetür und Schiebefenster (12.12.2026): die üblichen Schemata – Schiebeflügel laufen vor dem festen Feld. */
const SCHIEBE_VORLAGEN: typeof VORLAGEN = (() => {
  // die üblichen Öffnungsschemata der Hersteller (Vorlage 13.12.2026); r/l = Schieberichtung des Flügels, blass gezeichnete Felder dort = Wandtasche
  const s = (typ: Typ, r: 'r' | 'l') => B(typ === 'hst' ? `hs_${r}` : `s_${r}`), F = () => B('fest');
  return [
    { k: 'ein', titel: 'einteilig', bau: (typ) => s(typ, 'r') },
    { k: '2x1', titel: 'Schema A, zweiteilig, symmetrisch', bau: (typ) => T('v', [[1, s(typ, 'r')], [1, F()]]) },
    { k: 'hs_a_asym', titel: 'Schema A, zweiteilig, asymmetrisch', bau: (typ) => T('v', [[1, s(typ, 'r')], [2, F()]]) },
    { k: 'hs_a_3', titel: 'Schema A, dreiteilig', bau: (typ) => T('v', [[1, s(typ, 'r')], [1, F()], [1, F()]]) },
    { k: 'hs_c', titel: 'Schema C, vierteilig, Mitte öffnend', bau: (typ) => T('v', [[1, F()], [1, s(typ, 'l')], [1, s(typ, 'r')], [1, F()]]) },
    { k: 'hs_k', titel: 'Schema K, vierteilig, außen öffnend', bau: (typ) => T('v', [[1, s(typ, 'r')], [1, F()], [1, F()], [1, s(typ, 'l')]]) },
    { k: 'hs_ga', titel: 'Schema G-A, dreiteilig, Mitte schiebend', bau: (typ) => T('v', [[1, F()], [1, s(typ, 'l')], [1, F()]]) },
    { k: 'hs_d', titel: 'Schema D, Flügel in die Wandtasche', bau: (typ) => s(typ, 'l') },
    { k: 'hs_f', titel: 'Schema F, zwei Flügel in die Wandtaschen', bau: (typ) => T('v', [[1, s(typ, 'l')], [1, s(typ, 'r')]]) },
    { k: 'ober', titel: 'mit Oberlicht', bau: (typ, h) => T('h', [[450, F()], [Math.max(h - 450, 300), T('v', [[1, s(typ, 'r')], [1, F()]])]]) },
  ];
})();
/** Die Teilungsvorlagen zum Elementtyp. */
export const vorlagenFuer = (typ: Typ) => (typ === 'haustuer' ? HAUSTUER_VORLAGEN : typ === 'hst' || typ === 'schiebe' ? SCHIEBE_VORLAGEN : VORLAGEN);
/** Haustür, Nebeneingangs- oder Außentür (wie bauerVon in tuerbau.ts – dort wird von hier gelesen, nicht umgekehrt). */
const istHaustuer = (art: unknown) => /^(außen|aussen|nebeneingang|haus|tor)/.test(String(art ?? '').trim().toLowerCase());

/** Maß in m oder mm → mm (wie in der Türliste: bis 20 sind es Meter). */
export const inMm = (v: unknown): number => { const n = zahlLesen(v) ?? NaN; return Number.isFinite(n) && n > 0 ? (n > 20 ? n : n * 1000) : 0; };
/** Breite und Höhe eines Fensters in mm – ohne eingetragene Maße die Vorgabe, mit der Fensterbau und LV-Ansicht zeichnen. */
export const fensterMasse = (w: { b?: unknown; h?: unknown }): { b: number; h: number } => ({ b: inMm(w.b) || 1230, h: inMm(w.h) || 1480 });

/** Welche Bauarten zur Art der Liste passen (Wunsch 07.12.2026: nur Passendes zur Wahl) – ohne Art alle. */
export function typenZurArt(art: unknown): Typ[] {
  const a = String(art ?? '').toLowerCase();
  if (!a) return Object.keys(TYPEN) as Typ[];
  if (a.includes('hebeschiebe')) return ['hst', 'schiebe', 'schwelle'];
  if (a.includes('fenstertür')) return ['fenster', 'schwelle', 'hst'];
  if (a.includes('fenster')) return ['fenster', 'schiebe'];
  return istHaustuer(art) ? ['haustuer'] : ['tuer'];
}
/** Elementtyp aus der Art der Türliste (Vorgabe, solange nichts gebaut ist). */
export function typAusArt(art: unknown): Typ {
  const a = String(art ?? '').toLowerCase();
  if (a.includes('hebeschiebe')) return 'hst';
  if (a.includes('schiebefenster')) return 'schiebe';
  if (a.includes('fenstertür')) return 'fenster';
  if (a.includes('fenster')) return 'fenster';
  return istHaustuer(art) ? 'haustuer' : 'tuer';
}
/** Öffnungsart aus den Angaben der Liste (Anschlag DIN L/R) – für die Vorgabe eines neuen Aufbaus. */
function artAus(w: Record<string, unknown>, typ: Typ): Art {
  const din = String(w.din ?? ''), r = din === 'DIN R';
  if (typ === 'tuer' || typ === 'haustuer') return r ? 'tuer_r' : 'tuer_l';
  if (typ === 'hst') return 'hs_r';
  if (typ === 'schiebe') return 's_r';
  return r ? 'dk_r' : 'dk_l';
}

/** Der Aufbau einer Zeile der Fenster- & Türliste: gespeichert (Feld „aufbau“) oder aus Art, Flügel und Anschlag vorgeschlagen. */
export function aufbauVon(w: Record<string, unknown>): Aufbau {
  const kl = jsonAus<{ klingel?: string } | null>(w.tuerbau, null)?.klingel;
  const blatt = { ...(w.blatt ? { blatt: String(w.blatt) } : {}), ...(kl ? { klingel: kl } : {}) };
  const a = jsonAus<Aufbau | null>(w.aufbau, null); if (a && a.feld && a.typ && a.form) { const { blatt: _alt, klingel: _kl, ...rest } = a; return { ...rest, ...blatt }; }
  const typ = typAusArt(w.art), art = artAus(w, typ), flg = String(w.flg ?? '');
  if (typ === 'haustuer') return { typ, form: 'rechteck', feld: haustuerAusTuerbau(w, art), ...blatt };
  const zwei = flg.startsWith('2-flg');
  const feld = zwei ? (typ === 'tuer' ? T('v', [[1, B('tuer_l')], [1, B('tuer_r')]], true) : T('v', [[1, B('d_l')], [1, B('dk_r')]], true)) : B(art);
  return { typ, form: 'rechteck', feld };
}

/** Haustür ohne gespeicherten Aufbau: aus dem bisherigen Türbauer (Seitenteil, Oberlicht, Maße, Füllung, Briefkasten, Lichtausschnitt). */
function haustuerAusTuerbau(w: Record<string, unknown>, art: Art): Feld {
  const x = jsonAus<Record<string, unknown> | null>(w.tuerbau, null) ?? {};
  const zwei = String(w.flg ?? '').startsWith('2-flg');
  const tuer = zwei ? T('v', [[1, B('tuer_l')], [1, B('tuer_r')]], true) : B(art, { ...(x.la ? { la: String(x.la) } : {}), ...(x.brief === 'schlitz' ? { einwurf: true } : {}) });
  const st = Number(x.stB) || ST, seite = String(x.seitenteil ?? ''), rechtsBrief = String(w.din ?? '') !== 'DIN R';
  const teil = (brief: boolean) => B('fest', brief ? { fuell: 'brief', bk: Math.max(1, Number(x.bk) || 1) } : x.stf === 'paneel' ? { fuell: 'paneel' } : {});
  const mitBrief = x.brief === 'st';
  let feld: Feld = tuer;
  if (seite === 'links') feld = T('v', [[st, teil(mitBrief)], [1000, tuer]]);
  else if (seite === 'rechts') feld = T('v', [[1000, tuer], [st, teil(mitBrief)]]);
  else if (seite === 'beide') feld = T('v', [[st, teil(mitBrief && !rechtsBrief)], [1000, tuer], [st, teil(mitBrief && rechtsBrief)]]);
  if (x.oberlicht) { const H = inMm(w.h) || 2300, ol = Number(x.olH) || OL; feld = T('h', [[ol, B('fest')], [Math.max(H - ol, 1800), feld]]); }
  return feld;
}

export const blaetter = (k: Feld): Blatt[] => (istBlatt(k) ? [k] : k.teile.flatMap((x) => blaetter(x.k)));
export function finde(k: Feld, id: string, eltern: Teilung | null = null): { k: Feld; eltern: Teilung | null } | null {
  if (k.id === id) return { k, eltern };
  if (istBlatt(k)) return null;
  for (const x of k.teile) { const r = finde(x.k, id, k); if (r) return r; }
  return null;
}
/** Ohne Kennungen – zwei Elemente mit gleichem Aufbau sind gleich (eine LV-Position). */
export const ohneIds = (k: Feld): unknown => (istBlatt(k) ? [k.art, k.fuell ?? '', k.sprossen ?? '', k.la ?? '', k.einwurf ? 1 : 0, k.bk ?? 0] : [k.t, !!k.stulp, k.teile.map((x) => [Math.round(x.g), ohneIds(x.k)])]);
export const aufbauSchluessel = (a: Aufbau) => JSON.stringify([a.typ, a.form, a.fm ?? 0, ohneIds(a.feld)]);

/** Kurz für die Liste: „K / (Stulp: D l | DK r)“, P = Paneel, # = Sprossen. */
export const teilungText = (k: Feld): string => (istBlatt(k) ? KURZ[k.art] + (k.fuell === 'paneel' ? ' P' : k.fuell === 'brief' ? ' BK' : k.sprossen ? ' #' : '')
  : (k.t === 'v' && k.stulp ? 'Stulp: ' : '') + k.teile.map((x) => (istBlatt(x.k) ? teilungText(x.k) : `(${teilungText(x.k)})`)).join(k.t === 'v' ? ' | ' : ' / '));
/** Für den LV-Text: Elementtyp, Form, je Feld die Öffnung. */
export function aufbauText(a: Aufbau): string {
  const z = [`${TYPEN[a.typ]}${a.form !== 'rechteck' ? `, Form ${FORMEN[a.form]}` : ''}`];
  const L = blaetter(a.feld);
  z.push(L.length === 1 ? `Öffnungsart: ${ARTEN[L[0]!.art]}${zusatz(L[0]!)}` : `${L.length}-teilig: ${L.map((x, i) => `Feld ${i + 1} ${ARTEN[x.art]}${zusatz(x)}`).join(', ')}`);
  if (!istBlatt(a.feld) && hatStulp(a.feld)) z.push('mit Stulp (ohne Mittelpfosten)');
  return z.join('\n');
}
export const LA_TITEL: Record<string, string> = { schmal: 'schmaler Lichtausschnitt, senkrecht', mitte: 'schmaler Lichtausschnitt, mittig', din: 'DIN-Lichtausschnitt', gross: 'großflächiger Lichtausschnitt', quer3: '3 Querfelder verglast', bullauge: 'Bullauge' };
const istTuerArt = (a: Art) => a === 'tuer_l' || a === 'tuer_r';
const zusatz = (x: Blatt) => {
  if (istTuerArt(x.art) && (x.fuell === 'glas' || x.la || x.einwurf)) return [x.fuell === 'glas' ? ' als Ganzglasflügel' : x.la ? `, Türblatt mit ${LA_TITEL[x.la] ?? x.la}` : '', x.einwurf ? ', Briefeinwurf im Türblatt (DIN EN 13724)' : ''].join('');
  if (x.fuell === 'brief') { const n = Math.max(1, x.bk ?? 1); return ` als Briefkastenanlage (Durchwurf, ${n} ${n === 1 ? 'Brieffach' : 'Brieffächer'}, DIN EN 13724)`; }
  return x.fuell === 'paneel' ? ' mit Paneel' : x.sprossen ? ' mit Wiener Sprosse' : '';
};
const nurFluegel = (k: Feld): boolean => (istBlatt(k) ? k.art !== 'fest' : k.teile.every((x) => nurFluegel(x.k)));
/** Breite des Pfostens/Riegels nach dem i-ten Teil: 0 beim Stulp, schmaler zwischen zwei Flügeln, sonst voll. Die eine Stelle dafür. */
export const stegNach = (k: Teilung, i: number): number => (k.stulp ? 0 : nurFluegel(k.teile[i]!.k) && nurFluegel(k.teile[i + 1]!.k) ? PFOSTEN_FLUEGEL : PFOSTEN);
const stege = (k: Teilung): number => k.teile.slice(1).reduce((s2, _t, i) => s2 + stegNach(k, i), 0);
const hatStulp = (k: Feld): boolean => !istBlatt(k) && (!!k.stulp || k.teile.some((x) => hatStulp(x.k)));

// ---------------------------------------------------------------- Zeichnen
/** Ein Maß der Maßkette, das sich ändern lässt: Breite/Höhe des Elements oder ein Teil der obersten Teilung (bis Mitte Pfosten; rand = Rahmen bzw. halber Pfosten, die zum Feld dazukommen). */
export type Massziel = { art: 'b' | 'h'; mm: number } | { art: 'teil'; mm: number; teilung: string; i: number; rand: number; laenge: number };
export interface Zeichnung {
  breite: number; hoehe: number;
  rahmen: { d: string; fill: string; sw: number }[];   // Blendrahmen (außen, innen)
  flaechen: { d: string; fill: string; sw: number }[];  // Flügel, Glas, Paneel, Pfosten, Sprossen
  symbole: { x1: number; y1: number; x2: number; y2: number; sw: number; farbe: string }[];
  linien: { x1: number; y1: number; x2: number; y2: number; sw: number }[];   // Gehrungen, Stulp, Maßketten
  texte: { x: number; y: number; t: string; size: number; drehen: string; gewicht: number; mass?: Massziel }[];
  felder: { id: string; nr: number; x: number; y: number; w: number; h: number }[];   // anklickbar
  pfosten: { teilung: string; i: number; richtung: 'v' | 'h'; x: number; y: number; w: number; h: number }[];   // ziehbar
  innen: string;   // Umriss innen (Beschnitt der Felder)
  laengen: Record<string, number>;   // je Teilung die verfügbare Länge in mm (für das Maß eines Felds)
  massstab: number;
}
const r1 = (x: number) => rundAuf(x, 1);
const zahl = (x: number) => zahlBis(x, 0);

// ---------------------------------------------------------------- Form: Umriss als Vieleck (mm), alles innen folgt ihm
// Rahmen, Felder, Flügel, Glas, Pfosten und Öffnungszeichen entstehen aus demselben Umriss: nach innen versetzt bzw. mit dem Rechteck
// des Feldes geschnitten. Alle Formen sind konvex – deshalb genügt Schneiden an Halbebenen.
type Pt = [number, number];
const bogen = (cx: number, cy: number, r: number, von: number, bis: number, n = 48): Pt[] =>
  Array.from({ length: n + 1 }, (_x, i) => { const w = von + (bis - von) * i / n; return [cx + r * Math.cos(w), cy - r * Math.sin(w)] as Pt; });
/** Umriss des Elements, Ursprung oben links, y nach unten. */
export function umrissVon(a: Aufbau, b: number, h: number): Pt[] {
  if (a.form === 'schraeg') { const hl = Math.min(a.fm || Math.round(h * 0.6), h); return [[0, h], [b, h], [b, 0], [0, h - hl]]; }
  if (a.form === 'rundbogen') { const r = Math.min(b / 2, h); return [[0, h], [b, h], ...bogen(b / 2, r, r, 0, Math.PI)]; }
  if (a.form === 'segment') { const st = Math.min(a.fm || Math.round(b / 6), b / 2, h), R = (b * b / 4 + st * st) / (2 * st), w = Math.asin(b / 2 / R); return [[0, h], [b, h], ...bogen(b / 2, R, R, Math.PI / 2 - w, Math.PI / 2 + w)]; }
  if (a.form === 'rund') { const r = Math.min(b, h) / 2; return bogen(b / 2, h / 2, r, 0, 2 * Math.PI, 96).slice(1); }
  if (a.form === 'dreieck') return [[0, h], [b, h], [b / 2, 0]];
  return [[0, 0], [b, 0], [b, h], [0, h]];
}
/** Das Vieleck an einer Halbebene schneiden: innen ist, wo f ≥ 0. */
function halb(v: Pt[], f: (p: Pt) => number): Pt[] {
  const aus: Pt[] = [];
  v.forEach((p, i) => {
    const q = v[(i + 1) % v.length]!, fp = f(p), fq = f(q);
    if (fp >= 0) aus.push(p);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); aus.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return aus;
}
const flaecheVon = (v: Pt[]) => v.reduce((s2, p, i) => { const q = v[(i + 1) % v.length]!; return s2 + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
/** Um d nach innen versetzt (konvex): jede Kante rückt um d nach innen. */
function nachInnen(v: Pt[], d: number): Pt[] {
  if (d <= 0 || v.length < 3) return v;
  const dreh = flaecheVon(v) >= 0 ? 1 : -1;
  let aus = v;
  v.forEach((p, i) => {
    const q = v[(i + 1) % v.length]!, lx = q[0] - p[0], ly = q[1] - p[1], l = Math.hypot(lx, ly); if (l < 1e-9 || aus.length < 3) return;
    const nx = -ly / l * dreh, ny = lx / l * dreh;
    aus = halb(aus, (t) => (t[0] - p[0]) * nx + (t[1] - p[1]) * ny - d);
  });
  return aus;
}
const imRechteck = (v: Pt[], x: number, y: number, w: number, hh: number): Pt[] =>
  halb(halb(halb(halb(v, (p) => p[0] - x), (p) => x + w - p[0]), (p) => p[1] - y), (p) => y + hh - p[1]);
/** Eine Strecke auf das (konvexe) Vieleck kürzen – null, wenn sie ganz außerhalb liegt. */
function streckeIn(v: Pt[], p: Pt, q: Pt): [Pt, Pt] | null {
  if (v.length < 3) return null;
  const dreh = flaecheVon(v) >= 0 ? 1 : -1; let t0 = 0, t1 = 1;
  for (let i = 0; i < v.length; i += 1) {
    const a = v[i]!, c = v[(i + 1) % v.length]!, nx = -(c[1] - a[1]) * dreh, ny = (c[0] - a[0]) * dreh;
    const fp = (p[0] - a[0]) * nx + (p[1] - a[1]) * ny, fq = (q[0] - a[0]) * nx + (q[1] - a[1]) * ny;
    if (fp < 0 && fq < 0) return null;
    if (fp < 0) t0 = Math.max(t0, fp / (fp - fq)); else if (fq < 0) t1 = Math.min(t1, fp / (fp - fq));
  }
  if (t0 >= t1) return null;
  const auf = (t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  return [auf(t0), auf(t1)];
}
const kasten = (v: Pt[]) => { const xs = v.map((p) => p[0]), ys = v.map((p) => p[1]); const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };

/** Die Ansicht von innen in einen Platz von platzB × platzH Bildpunkten; mitMass: Maßketten und Feldnummern. */
export function zeichne(a: Aufbau, bMm: number, hMm: number, platzB: number, platzH: number, mitMass = false): Zeichnung {
  const b = Math.max(bMm || 1000, 200), h = Math.max(hMm || 1200, 200);
  const rand = mitMass ? 80 : 2, x0 = 4;
  const s = Math.min((platzB - rand - 8) / b, (platzH - rand - 8) / h);
  const P = (mm: number) => r1(x0 + mm * s), L = (mm: number) => mm * s;
  const sw = mitMass ? 1 : 0.7;
  const z: Zeichnung = { breite: Math.ceil(L(b) + rand + 10), hoehe: Math.ceil(L(h) + rand + 10), rahmen: [], flaechen: [], symbole: [], linien: [], texte: [], felder: [], pfosten: [], innen: '', laengen: {}, massstab: s };
  const rect = (x: number, y: number, w: number, hh: number) => `M${r1(x)},${r1(y)} h${r1(w)} v${r1(hh)} h${r1(-w)} Z`;
  const aussen = umrissVon(a, b, h), innen = nachInnen(aussen, RAHMEN);
  const pfad = (v: Pt[]) => (v.length < 3 ? '' : `M${v.map((q) => `${P(q[0])},${P(q[1])}`).join(' L')} Z`);
  /** Fläche in mm, auf den Umriss v beschnitten – nichts, wenn sie ganz außerhalb liegt. */
  const flaeche = (v: Pt[], fill: string, breite: number) => { const d = pfad(v); if (d) z.flaechen.push({ d, fill, sw: breite }); };
  z.rahmen.push({ d: pfad(aussen), fill: '#ffffff', sw }, { d: pfad(innen), fill: '#ffffff', sw });
  z.innen = pfad(innen);
  if (a.form === 'rechteck') for (const [x, y, dx, dy] of [[0, 0, 1, 1], [b, 0, -1, 1], [0, h, 1, -1], [b, h, -1, -1]] as const) z.linien.push({ x1: P(x), y1: P(y), x2: P(x + dx * RAHMEN), y2: P(y + dy * RAHMEN), sw });
  const schwelle = a.typ === 'schwelle' || a.typ === 'hst' || a.typ === 'haustuer';
  if (schwelle) flaeche(imRechteck(innen, RAHMEN, h - RAHMEN - SCHWELLE, b - 2 * RAHMEN, SCHWELLE), '#c9c9c2', 0.5);
  let glasPx: Pt[] = [];   // Glas des Feldes, das gerade gezeichnet wird (Bildpunkte): Öffnungszeichen, Paneel-Linien und Griffe enden an ihm
  const strich = (x1: number, y1: number, x2: number, y2: number, farbe = '#3a8a3a', breite = mitMass ? 1.2 : 0.8) => {
    const t = streckeIn(glasPx, [x1, y1], [x2, y2]); if (t) z.symbole.push({ x1: r1(t[0][0]), y1: r1(t[0][1]), x2: r1(t[1][0]), y2: r1(t[1][1]), sw: breite, farbe });
  };
  const zeichen = (art: Art, gx: number, gy: number, gw: number, gh: number) => {
    const links = art === 'dk_l' || art === 'd_l' || art === 'tuer_l', rechts = art === 'dk_r' || art === 'd_r' || art === 'tuer_r';
    // Spitze zur Griffseite: Band links → Spitze rechts
    // wo das Glas auf halber Höhe bzw. in der Mitte wirklich endet (bei Schräge, Bogen, Dreieck nicht am Kasten): dort sitzen Spitze und Griff
    const quer = streckeIn(glasPx, [gx - 1, gy + gh / 2], [gx + gw + 1, gy + gh / 2]), hoch = streckeIn(glasPx, [gx + gw / 2, gy - 1], [gx + gw / 2, gy + gh + 1]);
    const xl = quer ? quer[0][0] : gx, xr = quer ? quer[1][0] : gx + gw, yo = hoch ? hoch[0][1] : gy, yu = hoch ? hoch[1][1] : gy + gh;
    if (links) { strich(gx, gy, xr, gy + gh / 2); strich(gx, gy + gh, xr, gy + gh / 2); }
    if (rechts) { strich(gx + gw, gy, xl, gy + gh / 2); strich(gx + gw, gy + gh, xl, gy + gh / 2); }
    if (art === 'dk_l' || art === 'dk_r' || art === 'k') { strich(gx, gy + gh, gx + gw / 2, yo); strich(gx + gw, gy + gh, gx + gw / 2, yo); }
    if (art === 'klapp') { strich(gx, gy, gx + gw / 2, yu); strich(gx + gw, gy, gx + gw / 2, yu); }
    if (art === 'fest') { const m = Math.min(gw, gh) * 0.09, cx = gx + gw / 2, cy = gy + gh / 2; strich(cx - m, cy, cx + m, cy, '#333'); strich(cx, cy - m, cx, cy + m, '#333'); }
    if (art.startsWith('s_') || art.startsWith('hs_')) {
      const nachRechts = art.endsWith('_r'), y = gy + gh * 0.55, a0 = gx + gw * 0.2, a1 = gx + gw * 0.8, sp = Math.min(gw, gh) * 0.07;
      const von = nachRechts ? a0 : a1, bis = nachRechts ? a1 : a0, d = nachRechts ? -1 : 1;
      strich(von, y, bis, y); strich(bis, y, bis + d * sp, y - sp); strich(bis, y, bis + d * sp, y + sp);
      if (art.startsWith('hs_')) strich(von, y, von, y - gh * 0.12);   // Hebe-Schiebe: erst anheben
    }
    if (mitMass && art !== 'fest') {   // Griff (kleiner Balken) auf der Griffseite
      const gr = (x: number, y: number, w: number, hh: number) => z.flaechen.push({ d: rect(x, y, w, hh), fill: '#555', sw: 0 });
      if (links) gr(xr - 5, gy + gh / 2 - 9, 3, 18);
      if (rechts) gr(xl + 2, gy + gh / 2 - 9, 3, 18);
      if (art === 'k') gr(gx + gw / 2 - 9, yo + 2, 18, 3);
      if (art === 'klapp') gr(gx + gw / 2 - 9, yu - 5, 18, 3);
    }
  };
  let nr = 0;
  const blatt = (k: Blatt, x: number, y: number, w: number, hh: number) => {
    nr += 1;
    // Haustür: der Türflügel ist ein Türblatt (deckend), außer „glas“; die Briefkastenanlage grau mit Fächern.
    // Wie das Türblatt in der Liste beschrieben ist (14.12.2026): nur „Alu-Rahmen mit Füllung“ zeigt den Flügelrahmen; überdeckende
    // Füllung, Holz massiv, Stahl und Ganzglas ESG ohne Rahmen – das Blatt füllt den ganzen Flügel
    const ba = a.typ === 'haustuer' && istTuerArt(k.art) ? (k.fuell === 'glas' || a.blatt === 'Ganzglas ESG' ? 'glas' : a.blatt ?? '') : null;
    const tuerblatt = ba !== null && ba !== 'glas', brief = k.fuell === 'brief', ohneRahmen = ba !== null && ba !== '' && ba !== 'Alu-Rahmen mit Füllung';
    const paneel = k.fuell === 'paneel' || tuerblatt, gi = k.art === 'fest' || ohneRahmen ? 0 : FLUEGEL;
    const fuell = brief ? '#c8ccd0' : ba === 'Holz massiv' ? '#e4d3ae' : ba === 'Stahl doppelwandig' ? '#dfe2e5' : tuerblatt ? '#ecebe6' : paneel ? '#e9e3d6' : '#dff1f8';
    const feld = imRechteck(innen, x, y, w, hh), glas = nachInnen(feld, gi);
    if (k.art === 'fest') flaeche(feld, fuell, sw); else { flaeche(feld, '#ffffff', sw); flaeche(glas, fuell, sw); }
    // Zeichen, Sprossen und Paneel-Linien im Kasten um das Glas – an der Form des Glases beschnitten
    const { x: gx, y: gy, w: gw, h: gh } = glas.length >= 3 ? kasten(glas) : { x: x + gi, y: y + gi, w: w - 2 * gi, h: hh - 2 * gi };
    glasPx = glas.map((q) => [P(q[0]), P(q[1])] as Pt);
    if (brief) { const n = Math.max(1, k.bk ?? 1), hoch = Math.min(gh * 0.8, n * 130), y0 = gy + (gh - hoch) / 2;
      for (let j = 0; j < n; j += 1) flaeche(imRechteck(glas, gx + gw * 0.15, y0 + hoch * j / n + hoch / n * 0.35, gw * 0.7, Math.min(34, hoch / n * 0.3)), '#555', 0.4);
      // Klingel (wie bisher im Türbauer, seit 09.12.2026 verloren): je Brieffach ein Taster über den Fächern, höchstens 6
      if (a.klingel) { const m = Math.min(n, 6), r = Math.min(26, gw * 0.06), ky = Math.max(gy + r + 20, y0 - 120);
        for (let j = 0; j < m; j += 1) { const cx = gx + gw * (0.2 + 0.6 * (m === 1 ? 0.5 : j / (m - 1)));
          flaeche(Array.from({ length: 20 }, (_x, i) => [cx + r * Math.cos(i * Math.PI / 10), ky + r * Math.sin(i * Math.PI / 10)] as Pt), '#ffffff', 0.6); } } }
    else if (tuerblatt) {
      const glasR = (x: number, y: number, w: number, hh: number) => flaeche(imRechteck(glas, x, y, w, hh), '#dff1f8', 0.6);
      const schloss = k.art === 'tuer_l' ? gx + gw * 0.68 : gx + gw * 0.14;
      if (k.la === 'schmal') glasR(schloss, gy + gh * 0.12, gw * 0.18, gh * 0.62);
      if (k.la === 'mitte') glasR(gx + gw * 0.41, gy + gh * 0.12, gw * 0.18, gh * 0.62);
      if (k.la === 'din') glasR(gx + gw * 0.2, gy + gh * 0.1, gw * 0.6, gh * 0.34);
      if (k.la === 'gross') glasR(gx + gw * 0.16, gy + gh * 0.08, gw * 0.68, gh * 0.78);
      if (k.la === 'quer3') for (let j = 0; j < 3; j += 1) glasR(gx + gw * 0.2, gy + gh * (0.12 + j * 0.2), gw * 0.6, gh * 0.14);
      if (k.la === 'bullauge') { const r = Math.min(gw * 0.24, 220), cx = gx + gw / 2, cy = gy + gh * 0.3;
        flaeche(Array.from({ length: 32 }, (_x, j) => [cx + r * Math.cos(j * Math.PI / 16), cy + r * Math.sin(j * Math.PI / 16)] as Pt), '#dff1f8', 0.6); }
      if (k.einwurf) flaeche(imRechteck(glas, gx + gw / 2 - 130, gy + gh - 1000, 260, 40), '#555', 0.4);
      // Klingel ohne Briefkastenanlage (Entscheidung 14.12.2026): ein Taster im Rahmen neben dem Türblatt, auf der Schlossseite
      if (a.klingel && !blaetter(a.feld).some((q) => q.fuell === 'brief')) { const r = RAHMEN * 0.3, cx = k.art === 'tuer_l' ? x + w + RAHMEN / 2 : x - RAHMEN / 2, cy = y + hh * 0.42;
        flaeche(Array.from({ length: 20 }, (_x, i) => [cx + r * Math.cos(i * Math.PI / 10), cy + r * Math.sin(i * Math.PI / 10)] as Pt), '#ffffff', 0.6); }
    }
    else if (paneel) for (let j = 1; j < 4; j += 1) strich(P(gx), P(gy) + L(gh) * j / 4, P(gx) + L(gw), P(gy) + L(gh) * j / 4, '#a89f8a', 0.5);
    else if (k.sprossen) {
      const [sx, sy] = k.sprossen.split('x').map(Number) as [number, number];
      for (let j = 1; j <= sx; j += 1) flaeche(imRechteck(glas, gx + gw * j / (sx + 1) - SPROSSE / 2, gy, SPROSSE, gh), '#ffffff', 0.6);
      for (let j = 1; j <= sy; j += 1) flaeche(imRechteck(glas, gx, gy + gh * j / (sy + 1) - SPROSSE / 2, gw, SPROSSE), '#ffffff', 0.6);
    }
    zeichen(k.art, P(gx), P(gy), L(gw), L(gh));
    if (mitMass) z.texte.push({ x: r1(P(gx + gw / 2)), y: r1(P(gy + gh / 2) + (k.art === 'fest' ? 18 : 5)), t: String(nr), size: 12, drehen: '', gewicht: 600 });
    z.felder.push({ id: k.id, nr, x: P(x), y: P(y), w: r1(L(w)), h: r1(L(hh)) });
  };
  const oben: number[] = [];
  const baum = (k: Feld, x: number, y: number, w: number, hh: number) => {
    if (istBlatt(k)) { blatt(k, x, y, w, hh); return; }
    const senk = k.t === 'v', n = k.teile.length;
    const gesamt = (senk ? w : hh) - stege(k), summe = k.teile.reduce((s2, t) => s2 + t.g, 0) || 1;
    z.laengen[k.id] = gesamt;
    let pos = senk ? x : y;
    k.teile.forEach((t, i) => {
      const m = gesamt * t.g / summe;
      if (k === a.feld) oben.push(m);
      if (senk) baum(t.k, pos, y, m, hh); else baum(t.k, x, pos, w, m);
      pos += m;
      if (i < n - 1) {
        const steg = stegNach(k, i);
        // Stulp und die ziehbare Fläche des Pfostens nur innerhalb des Umrisses (09.12.2026: bei Dreieck, Schräge und Rund liefen sie über die Spitze hinaus)
        const m = pos + steg / 2, achse = streckeIn(innen, senk ? [m, y] : [x, m], senk ? [m, y + hh] : [x + w, m]);
        if (k.stulp && achse) z.linien.push({ x1: P(achse[0][0]), y1: P(achse[0][1]), x2: P(achse[1][0]), y2: P(achse[1][1]), sw: mitMass ? 3 : 1.4 });
        else if (!k.stulp) flaeche(senk ? imRechteck(innen, pos, y, steg, hh) : imRechteck(innen, x, pos, w, steg), '#ffffff', sw);
        const g = Math.max(L(steg), 10), mitte = P(m);
        if (achse) z.pfosten.push(senk ? { teilung: k.id, i, richtung: 'v', x: r1(mitte - g / 2), y: P(achse[0][1]), w: r1(g), h: r1(L(achse[1][1] - achse[0][1])) }
          : { teilung: k.id, i, richtung: 'h', x: P(achse[0][0]), y: r1(mitte - g / 2), w: r1(L(achse[1][0] - achse[0][0])), h: r1(g) });
        pos += steg;
      }
    });
  };
  baum(a.feld, RAHMEN, RAHMEN, b - 2 * RAHMEN, h - 2 * RAHMEN - (schwelle ? SCHWELLE : 0));
  if (mitMass) {
    // Maßketten außen: zuerst die Teilung, dann das Gesamtmaß – die Zahl steht jeweils außen neben ihrer Linie, also nie über der Nachbarlinie (Wunsch 07.12.2026)
    const k = a.feld, teil = !istBlatt(k) && oben.length > 1, ABST = 16, SCHRITT = 26, tick = 5;
    const yT = P(h) + ABST, xT = P(b) + ABST;
    const yM = teil && k.t === 'v' ? yT + SCHRITT : yT, xM = teil && k.t === 'h' ? xT + SCHRITT : xT;
    const kette = (p1: number, p2: number, y: number, mm: number, ziel: Massziel) => {
      z.linien.push({ x1: r1(p1), y1: r1(y), x2: r1(p2), y2: r1(y), sw: 0.8 });
      for (const x of [p1, p2]) z.linien.push({ x1: r1(x - tick / 2), y1: r1(y + tick / 2), x2: r1(x + tick / 2), y2: r1(y - tick / 2), sw: 1 }, { x1: r1(x), y1: r1(y - 9), x2: r1(x), y2: r1(y + 4), sw: 0.5 });
      z.texte.push({ x: r1((p1 + p2) / 2), y: r1(y + 15), t: zahl(mm), size: 12, drehen: '', gewicht: 600, mass: ziel });
    };
    const ketteH = (p1: number, p2: number, x: number, mm: number, ziel: Massziel) => {
      z.linien.push({ x1: r1(x), y1: r1(p1), x2: r1(x), y2: r1(p2), sw: 0.8 });
      for (const y of [p1, p2]) z.linien.push({ x1: r1(x - tick / 2), y1: r1(y + tick / 2), x2: r1(x + tick / 2), y2: r1(y - tick / 2), sw: 1 }, { x1: r1(x - 4), y1: r1(y), x2: r1(x + 9), y2: r1(y), sw: 0.5 });
      const ty = (p1 + p2) / 2, tx = x + 15;   // gedreht: die Schrift liegt links ihrer Grundlinie – also rechts neben der Maßlinie
      z.texte.push({ x: r1(tx), y: r1(ty), t: zahl(mm), size: 12, drehen: `rotate(-90 ${r1(tx)} ${r1(ty)})`, gewicht: 600, mass: ziel });
    };
    kette(P(0), P(b), yM, b, { art: 'b', mm: b });
    ketteH(P(0), P(h), xM, h, { art: 'h', mm: h });
    z.texte.push({ x: r1(P(b / 2)), y: r1(yM + 32), t: 'Rohbaumaße', size: 11, drehen: '', gewicht: 400 });
    if (teil) {   // Teilungsmaße der obersten Teilung (bis Mitte Pfosten)
      let p = 0;
      oben.forEach((m, i) => {
        const rnd = (i === 0 ? RAHMEN : stegNach(k, i - 1) / 2) + (i === oben.length - 1 ? RAHMEN : stegNach(k, i) / 2), mm = m + rnd;
        const ziel: Massziel = { art: 'teil', mm, teilung: k.id, i, rand: rnd, laenge: z.laengen[k.id] ?? 0 };
        if (k.t === 'v') kette(P(p), P(p + mm), yT, mm, ziel); else ketteH(P(p), P(p + mm), xT, mm, ziel);
        p += mm;
      });
    }
  }
  return z;
}

/** Die Ansicht als eigenständiges SVG (LV-Position, Druck, Fensterliste mit Ansichten). */
export function alsSvg(a: Aufbau, bMm: number, hMm: number, platz: number, mitMass = false, kennung = 'a'): string {
  const z = zeichne(a, bMm, hMm, platz, platz, mitMass), clip = `fb${kennung.replace(/[^A-Za-z0-9_-]/g, '')}`;
  const p = (x: { d: string; fill: string; sw: number }) => `<path d="${x.d}" fill="${x.fill}" stroke="#333" stroke-width="${x.sw}"/>`;
  const l = (x: { x1: number; y1: number; x2: number; y2: number; sw: number }, farbe = '#333') => `<line x1="${x.x1}" y1="${x.y1}" x2="${x.x2}" y2="${x.y2}" stroke="${farbe}" stroke-width="${x.sw}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${z.breite} ${z.hoehe}" width="${z.breite}" height="${z.hoehe}" font-family="Arial, sans-serif">`
    + `<defs><clipPath id="${clip}"><path d="${z.innen}"/></clipPath></defs>${z.rahmen.map(p).join('')}<g clip-path="url(#${clip})">${z.flaechen.map(p).join('')}`
    + `${z.symbole.map((x) => l(x, x.farbe)).join('')}</g>${z.linien.map((x) => l(x)).join('')}`
    + `${z.texte.map((t) => `<text x="${t.x}" y="${t.y}" font-size="${t.size}" text-anchor="middle"${t.drehen ? ` transform="${t.drehen}"` : ''} font-weight="${t.gewicht}">${htmlText(t.t)}</text>`).join('')}</svg>`;
}

// ---------------------------------------------------------------- Ändern (gibt einen neuen Aufbau zurück)
const kopie = (a: Aufbau): Aufbau => JSON.parse(JSON.stringify(a)) as Aufbau;
function ersetzen(a: Aufbau, altId: string, neu: Feld): void {
  if (a.feld.id === altId) { a.feld = neu; return; }
  const r = finde(a.feld, altId); if (!r?.eltern) return;
  const i = r.eltern.teile.findIndex((x) => x.k.id === altId); r.eltern.teile[i]!.k = neu;
}
/** Ein Feld senkrecht oder waagerecht in zwei teilen (das neue Feld ist fest verglast). */
export function teilen(a: Aufbau, id: string, t: 'v' | 'h'): Aufbau {
  const n = kopie(a), r = finde(n.feld, id); if (!r || !istBlatt(r.k)) return a;
  ersetzen(n, id, { id: neueId(), t, teile: [{ g: 1, k: { ...r.k } }, { g: 1, k: B('fest') }] }); return n;
}
/** Die Teilung, in der das Feld steht, aufheben – es bleibt das erste Feld. */
export function aufheben(a: Aufbau, id: string): Aufbau {
  const n = kopie(a), r = finde(n.feld, id); if (!r?.eltern) return a;
  const erstes = blaetter(r.eltern)[0]!; ersetzen(n, r.eltern.id, { ...erstes }); return n;
}
export function blattAendern(a: Aufbau, id: string, werte: Partial<Blatt>): Aufbau {
  const n = kopie(a), r = finde(n.feld, id); if (!r || !istBlatt(r.k)) return a;
  Object.assign(r.k, werte); for (const k of Object.keys(werte) as (keyof Blatt)[]) if (werte[k] === undefined) delete r.k[k];
  return n;
}
export function stulpUm(a: Aufbau, id: string): Aufbau {
  const n = kopie(a), r = finde(n.feld, id); if (!r?.eltern) return a;
  r.eltern.stulp = !r.eltern.stulp; if (!r.eltern.stulp) delete r.eltern.stulp; return n;
}
/** Stulp geht bei zwei Flügeln nebeneinander (senkrecht geteilt, keiner fest). */
export const stulpMoeglich = (a: Aufbau, id: string) => { const r = finde(a.feld, id); return !!r?.eltern && r.eltern.t === 'v' && r.eltern.teile.length === 2 && r.eltern.teile.every((x) => istBlatt(x.k) && x.k.art !== 'fest'); };
/** Maß (mm) des Felds i in seiner Teilung setzen; der Nachbar gleicht aus, jedes Feld mindestens 200 mm. laenge: verfügbare Länge der Teilung. */
export function feldMass(a: Aufbau, teilung: string, i: number, mm: number, laenge: number): Aufbau {
  const n = kopie(a), r = finde(n.feld, teilung); if (!r || istBlatt(r.k)) return a;
  const t = r.k, s = t.teile.reduce((x, y) => x + y.g, 0) || 1, ist = t.teile.map((x) => laenge * x.g / s);
  const j = i < t.teile.length - 1 ? i + 1 : i - 1; if (j < 0) return a;
  const v = Math.max(200, Math.min(ist[i]! + ist[j]! - 200, mm));
  ist[j] = ist[j]! + ist[i]! - v; ist[i] = v; t.teile.forEach((x, k) => { x.g = Math.round(ist[k]!); });
  return n;
}
/** Elementtyp wechseln: Öffnungsarten, die der Typ nicht kennt, werden die Vorgabe des Typs. */
export function typSetzen(a: Aufbau, typ: Typ): Aufbau {
  const n = kopie(a), erlaubt = ARTEN_JE_TYP[typ];
  for (const x of blaetter(n.feld)) if (!erlaubt.includes(x.art)) x.art = erlaubt[1] ?? 'fest';
  n.typ = typ; return n;
}
