// Fensterbau (Entscheidung 06.12.2026, wie Schüco Polyplan): ein Element aus Elementtyp, Form und Teilung. Die Teilung ist ein Baum:
// ein Feld ist entweder ein Blatt (Öffnungsart, Füllung Glas oder Paneel, Sprossen) oder senkrecht/waagerecht in Teile geteilt
// (mit Pfosten bzw. Kämpfer, oder als Stulp ohne Pfosten). Daraus entstehen die Ansicht von innen (Öffnungszeichen mit der Spitze zur
// Griffseite, „+“ = Festverglasung), die Kurzbeschreibung für die Liste und der Text der LV-Position.
// Reine Rechnung: im Browser, auf dem Server und in den Tests gleich.
import { htmlText } from '../../kern/xml';

export type Art = 'fest' | 'dk_l' | 'dk_r' | 'd_l' | 'd_r' | 'k' | 'klapp' | 's_l' | 's_r' | 'hs_l' | 'hs_r' | 'tuer_l' | 'tuer_r';
export type Typ = 'fenster' | 'schwelle' | 'tuer' | 'hst' | 'schiebe';
export type Form = 'rechteck' | 'schraeg' | 'rundbogen' | 'segment' | 'rund' | 'dreieck';
export interface Blatt { id: string; art: Art; fuell?: 'paneel'; sprossen?: string /* „senkrecht x waagerecht“, z. B. 1x1 */ }
export interface Teilung { id: string; t: 'v' | 'h'; stulp?: boolean; teile: { g: number; k: Feld }[] }
export type Feld = Blatt | Teilung;
export interface Aufbau { typ: Typ; form: Form; fm?: number /* Höhe links (schräg) bzw. Stichhöhe (Segmentbogen) in mm */; feld: Feld }

export const ARTEN: Record<Art, string> = { fest: 'Festverglasung', dk_l: 'Dreh-Kipp, Band links', dk_r: 'Dreh-Kipp, Band rechts', d_l: 'Dreh, Band links', d_r: 'Dreh, Band rechts',
  k: 'Kipp', klapp: 'Klapp', s_l: 'Schiebe nach links', s_r: 'Schiebe nach rechts', hs_l: 'Hebe-Schiebe nach links', hs_r: 'Hebe-Schiebe nach rechts', tuer_l: 'Tür, Band links', tuer_r: 'Tür, Band rechts' };
const KURZ: Record<Art, string> = { fest: 'F', dk_l: 'DK l', dk_r: 'DK r', d_l: 'D l', d_r: 'D r', k: 'K', klapp: 'Kl', s_l: 'S ←', s_r: 'S →', hs_l: 'HS ←', hs_r: 'HS →', tuer_l: 'Tür l', tuer_r: 'Tür r' };
export const TYPEN: Record<Typ, string> = { fenster: 'Fenster / Fenstertür', schwelle: 'Fenstertür mit Schwelle', tuer: 'Tür', hst: 'Hebeschiebetür', schiebe: 'Schiebefenster' };
export const FORMEN: Record<Form, string> = { rechteck: 'Rechteckig', schraeg: 'Schräg', rundbogen: 'Rundbogen', segment: 'Segmentbogen', rund: 'Rund', dreieck: 'Dreieck' };
/** Welche Öffnungsarten ein Elementtyp kennt (die erste nach „fest“ ist die Vorgabe). */
export const ARTEN_JE_TYP: Record<Typ, Art[]> = { fenster: ['fest', 'dk_l', 'dk_r', 'd_l', 'd_r', 'k', 'klapp'], schwelle: ['fest', 'dk_l', 'dk_r', 'd_l', 'd_r', 'k'],
  tuer: ['fest', 'tuer_l', 'tuer_r', 'k'], hst: ['fest', 'hs_l', 'hs_r'], schiebe: ['fest', 's_l', 's_r'] };
export const SPROSSEN: [string, string][] = [['', 'keine'], ['0x1', '1 waagerecht'], ['1x0', '1 senkrecht'], ['1x1', 'Kreuz'], ['1x2', '2 × 3 Felder'], ['2x2', '3 × 3 Felder']];
/** Profilmaße (mm) für die Ansicht – keine Statik, nur das Bild. */
export const RAHMEN = 70, PFOSTEN = 80, FLUEGEL = 60, SPROSSE = 26, SCHWELLE = 25;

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

/** Maß in m oder mm → mm (wie in der Türliste: bis 20 sind es Meter). */
export const inMm = (v: unknown): number => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? (n > 20 ? n : n * 1000) : 0; };

/** Welche Bauarten zur Art der Liste passen (Wunsch 07.12.2026: nur Passendes zur Wahl) – ohne Art alle. */
export function typenZurArt(art: unknown): Typ[] {
  const a = String(art ?? '').toLowerCase();
  if (!a) return Object.keys(TYPEN) as Typ[];
  if (a.includes('fenstertür')) return ['fenster', 'schwelle', 'hst'];
  if (a.includes('fenster')) return ['fenster', 'schiebe'];
  return ['tuer'];
}
/** Elementtyp aus der Art der Türliste (Vorgabe, solange nichts gebaut ist). */
export function typAusArt(art: unknown): Typ {
  const a = String(art ?? '').toLowerCase();
  if (a.includes('hebeschiebe')) return 'hst';
  if (a.includes('schiebefenster')) return 'schiebe';
  if (a.includes('fenstertür')) return 'fenster';
  if (a.includes('fenster')) return 'fenster';
  return 'tuer';
}
/** Öffnungsart aus den Angaben der Liste (Anschlag DIN L/R) – für die Vorgabe eines neuen Aufbaus. */
function artAus(w: Record<string, unknown>, typ: Typ): Art {
  const din = String(w.din ?? ''), r = din === 'DIN R';
  if (typ === 'tuer') return r ? 'tuer_r' : 'tuer_l';
  if (typ === 'hst') return 'hs_r';
  if (typ === 'schiebe') return 's_r';
  return r ? 'dk_r' : 'dk_l';
}

/** Der Aufbau einer Zeile der Fenster- & Türliste: gespeichert (Feld „aufbau“) oder aus Art, Flügel und Anschlag vorgeschlagen. */
export function aufbauVon(w: Record<string, unknown>): Aufbau {
  try { const a = JSON.parse(String(w.aufbau ?? '')) as Aufbau; if (a && a.feld && a.typ && a.form) return a; } catch { /* noch keiner gebaut */ }
  const typ = typAusArt(w.art), art = artAus(w, typ), flg = String(w.flg ?? '');
  const zwei = flg.startsWith('2-flg');
  const feld = zwei ? (typ === 'tuer' ? T('v', [[1, B('tuer_l')], [1, B('tuer_r')]], true) : T('v', [[1, B('d_l')], [1, B('dk_r')]], true)) : B(art);
  return { typ, form: 'rechteck', feld };
}

export const blaetter = (k: Feld): Blatt[] => (istBlatt(k) ? [k] : k.teile.flatMap((x) => blaetter(x.k)));
export function finde(k: Feld, id: string, eltern: Teilung | null = null): { k: Feld; eltern: Teilung | null } | null {
  if (k.id === id) return { k, eltern };
  if (istBlatt(k)) return null;
  for (const x of k.teile) { const r = finde(x.k, id, k); if (r) return r; }
  return null;
}
/** Ohne Kennungen – zwei Elemente mit gleichem Aufbau sind gleich (eine LV-Position). */
export const ohneIds = (k: Feld): unknown => (istBlatt(k) ? [k.art, k.fuell ?? '', k.sprossen ?? ''] : [k.t, !!k.stulp, k.teile.map((x) => [Math.round(x.g), ohneIds(x.k)])]);
export const aufbauSchluessel = (a: Aufbau) => JSON.stringify([a.typ, a.form, a.fm ?? 0, ohneIds(a.feld)]);

/** Kurz für die Liste: „K / (Stulp: D l | DK r)“, P = Paneel, # = Sprossen. */
export const teilungText = (k: Feld): string => (istBlatt(k) ? KURZ[k.art] + (k.fuell === 'paneel' ? ' P' : k.sprossen ? ' #' : '')
  : (k.t === 'v' && k.stulp ? 'Stulp: ' : '') + k.teile.map((x) => (istBlatt(x.k) ? teilungText(x.k) : `(${teilungText(x.k)})`)).join(k.t === 'v' ? ' | ' : ' / '));
/** Für den LV-Text: Elementtyp, Form, je Feld die Öffnung. */
export function aufbauText(a: Aufbau): string {
  const z = [`${TYPEN[a.typ]}${a.form !== 'rechteck' ? `, Form ${FORMEN[a.form]}` : ''}`];
  const L = blaetter(a.feld);
  z.push(L.length === 1 ? `Öffnungsart: ${ARTEN[L[0]!.art]}${zusatz(L[0]!)}` : `${L.length}-teilig: ${L.map((x, i) => `Feld ${i + 1} ${ARTEN[x.art]}${zusatz(x)}`).join(', ')}`);
  if (!istBlatt(a.feld) && hatStulp(a.feld)) z.push('mit Stulp (ohne Mittelpfosten)');
  return z.join('\n');
}
const zusatz = (x: Blatt) => (x.fuell === 'paneel' ? ' mit Paneel' : x.sprossen ? ' mit Wiener Sprosse' : '');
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
const r1 = (x: number) => Math.round(x * 10) / 10;
const zahl = (x: number) => Math.round(x).toLocaleString('de-DE');

/** Die Ansicht von innen in einen Platz von platzB × platzH Bildpunkten; mitMass: Maßketten und Feldnummern. */
export function zeichne(a: Aufbau, bMm: number, hMm: number, platzB: number, platzH: number, mitMass = false): Zeichnung {
  const b = Math.max(bMm || 1000, 200), h = Math.max(hMm || 1200, 200);
  const rand = mitMass ? 80 : 2, x0 = 4;
  const s = Math.min((platzB - rand - 8) / b, (platzH - rand - 8) / h);
  const P = (mm: number) => r1(x0 + mm * s), L = (mm: number) => mm * s;
  const sw = mitMass ? 1 : 0.7;
  const z: Zeichnung = { breite: Math.ceil(L(b) + rand + 10), hoehe: Math.ceil(L(h) + rand + 10), rahmen: [], flaechen: [], symbole: [], linien: [], texte: [], felder: [], pfosten: [], innen: '', laengen: {}, massstab: s };
  const rect = (x: number, y: number, w: number, hh: number) => `M${r1(x)},${r1(y)} h${r1(w)} v${r1(hh)} h${r1(-w)} Z`;
  const umriss = (i: number) => {
    if (a.form === 'schraeg') { const hl = a.fm || Math.round(h * 0.6); return `M${P(i)},${P(h - i)} L${P(b - i)},${P(h - i)} L${P(b - i)},${P(i)} L${P(i)},${P(h - hl + i)} Z`; }
    if (a.form === 'rundbogen') { const r = b / 2; return `M${P(i)},${P(h - i)} L${P(b - i)},${P(h - i)} L${P(b - i)},${P(r)} A${r1(L(r - i))},${r1(L(r - i))} 0 0 0 ${P(i)},${P(r)} Z`; }
    if (a.form === 'segment') { const st = a.fm || Math.round(b / 6), R = (b * b / 4 + st * st) / (2 * st); return `M${P(i)},${P(h - i)} L${P(b - i)},${P(h - i)} L${P(b - i)},${P(st)} A${r1(L(R - i))},${r1(L(R - i))} 0 0 0 ${P(i)},${P(st)} Z`; }
    if (a.form === 'rund') { const r = Math.min(b, h) / 2 - i, cx = b / 2, cy = h / 2; return `M${P(cx - r)},${P(cy)} A${r1(L(r))},${r1(L(r))} 0 1 0 ${P(cx + r)},${P(cy)} A${r1(L(r))},${r1(L(r))} 0 1 0 ${P(cx - r)},${P(cy)} Z`; }
    if (a.form === 'dreieck') return `M${P(i * 1.7)},${P(h - i)} L${P(b - i * 1.7)},${P(h - i)} L${P(b / 2)},${P(i * 2.2)} Z`;
    return rect(P(i), P(i), L(b - 2 * i), L(h - 2 * i));
  };
  z.rahmen.push({ d: umriss(0), fill: '#ffffff', sw }, { d: umriss(RAHMEN), fill: '#ffffff', sw });
  z.innen = umriss(RAHMEN);
  if (a.form === 'rechteck') for (const [x, y, dx, dy] of [[0, 0, 1, 1], [b, 0, -1, 1], [0, h, 1, -1], [b, h, -1, -1]] as const) z.linien.push({ x1: P(x), y1: P(y), x2: P(x + dx * RAHMEN), y2: P(y + dy * RAHMEN), sw });
  const schwelle = a.typ === 'schwelle' || a.typ === 'hst';
  if (schwelle) z.flaechen.push({ d: rect(P(RAHMEN), P(h - RAHMEN) - L(SCHWELLE), L(b - 2 * RAHMEN), L(SCHWELLE)), fill: '#c9c9c2', sw: 0.5 });
  const strich = (x1: number, y1: number, x2: number, y2: number, farbe = '#3a8a3a') => z.symbole.push({ x1: r1(x1), y1: r1(y1), x2: r1(x2), y2: r1(y2), sw: mitMass ? 1.2 : 0.8, farbe });
  const zeichen = (art: Art, gx: number, gy: number, gw: number, gh: number) => {
    const links = art === 'dk_l' || art === 'd_l' || art === 'tuer_l', rechts = art === 'dk_r' || art === 'd_r' || art === 'tuer_r';
    // Spitze zur Griffseite: Band links → Spitze rechts
    if (links) { strich(gx, gy, gx + gw, gy + gh / 2); strich(gx, gy + gh, gx + gw, gy + gh / 2); }
    if (rechts) { strich(gx + gw, gy, gx, gy + gh / 2); strich(gx + gw, gy + gh, gx, gy + gh / 2); }
    if (art === 'dk_l' || art === 'dk_r' || art === 'k') { strich(gx, gy + gh, gx + gw / 2, gy); strich(gx + gw, gy + gh, gx + gw / 2, gy); }
    if (art === 'klapp') { strich(gx, gy, gx + gw / 2, gy + gh); strich(gx + gw, gy, gx + gw / 2, gy + gh); }
    if (art === 'fest') { const m = Math.min(gw, gh) * 0.09, cx = gx + gw / 2, cy = gy + gh / 2; strich(cx - m, cy, cx + m, cy, '#333'); strich(cx, cy - m, cx, cy + m, '#333'); }
    if (art.startsWith('s_') || art.startsWith('hs_')) {
      const nachRechts = art.endsWith('_r'), y = gy + gh * 0.55, a0 = gx + gw * 0.2, a1 = gx + gw * 0.8, sp = Math.min(gw, gh) * 0.07;
      const von = nachRechts ? a0 : a1, bis = nachRechts ? a1 : a0, d = nachRechts ? -1 : 1;
      strich(von, y, bis, y); strich(bis, y, bis + d * sp, y - sp); strich(bis, y, bis + d * sp, y + sp);
      if (art.startsWith('hs_')) strich(von, y, von, y - gh * 0.12);   // Hebe-Schiebe: erst anheben
    }
    if (mitMass && art !== 'fest') {   // Griff (kleiner Balken) auf der Griffseite
      const gr = (x: number, y: number, w: number, hh: number) => z.flaechen.push({ d: rect(x, y, w, hh), fill: '#555', sw: 0 });
      if (links) gr(gx + gw - 5, gy + gh / 2 - 9, 3, 18);
      if (rechts) gr(gx + 2, gy + gh / 2 - 9, 3, 18);
      if (art === 'k') gr(gx + gw / 2 - 9, gy + 2, 18, 3);
      if (art === 'klapp') gr(gx + gw / 2 - 9, gy + gh - 5, 18, 3);
    }
  };
  let nr = 0;
  const blatt = (k: Blatt, x: number, y: number, w: number, hh: number) => {
    nr += 1;
    const paneel = k.fuell === 'paneel', fuell = paneel ? '#e9e3d6' : '#dff1f8', gi = k.art === 'fest' ? 0 : FLUEGEL;
    if (k.art === 'fest') z.flaechen.push({ d: rect(P(x), P(y), L(w), L(hh)), fill: fuell, sw });
    else z.flaechen.push({ d: rect(P(x), P(y), L(w), L(hh)), fill: '#ffffff', sw }, { d: rect(P(x + FLUEGEL), P(y + FLUEGEL), L(w - 2 * FLUEGEL), L(hh - 2 * FLUEGEL)), fill: fuell, sw });
    const gx = x + gi, gy = y + gi, gw = w - 2 * gi, gh = hh - 2 * gi;
    if (paneel) for (let j = 1; j < 4; j += 1) z.symbole.push({ x1: P(gx), y1: r1(P(gy) + L(gh) * j / 4), x2: r1(P(gx) + L(gw)), y2: r1(P(gy) + L(gh) * j / 4), sw: 0.5, farbe: '#a89f8a' });
    else if (k.sprossen) {
      const [sx, sy] = k.sprossen.split('x').map(Number) as [number, number];
      for (let j = 1; j <= sx; j += 1) z.flaechen.push({ d: rect(P(gx + gw * j / (sx + 1) - SPROSSE / 2), P(gy), L(SPROSSE), L(gh)), fill: '#ffffff', sw: 0.6 });
      for (let j = 1; j <= sy; j += 1) z.flaechen.push({ d: rect(P(gx), P(gy + gh * j / (sy + 1) - SPROSSE / 2), L(gw), L(SPROSSE)), fill: '#ffffff', sw: 0.6 });
    }
    zeichen(k.art, P(gx), P(gy), L(gw), L(gh));
    if (mitMass) z.texte.push({ x: r1(P(x + w / 2)), y: r1(P(y + hh / 2) + (k.art === 'fest' ? 18 : 5)), t: String(nr), size: 12, drehen: '', gewicht: 600 });
    z.felder.push({ id: k.id, nr, x: P(x), y: P(y), w: r1(L(w)), h: r1(L(hh)) });
  };
  const oben: number[] = [];
  const baum = (k: Feld, x: number, y: number, w: number, hh: number) => {
    if (istBlatt(k)) { blatt(k, x, y, w, hh); return; }
    const senk = k.t === 'v', n = k.teile.length, steg = k.stulp ? 0 : PFOSTEN;
    const gesamt = (senk ? w : hh) - (n - 1) * steg, summe = k.teile.reduce((s2, t) => s2 + t.g, 0) || 1;
    z.laengen[k.id] = gesamt;
    let pos = senk ? x : y;
    k.teile.forEach((t, i) => {
      const m = gesamt * t.g / summe;
      if (k === a.feld) oben.push(m);
      if (senk) baum(t.k, pos, y, m, hh); else baum(t.k, x, pos, w, m);
      pos += m;
      if (i < n - 1) {
        if (k.stulp) z.linien.push(senk ? { x1: P(pos), y1: P(y), x2: P(pos), y2: P(y + hh), sw: mitMass ? 3 : 1.4 } : { x1: P(x), y1: P(pos), x2: P(x + w), y2: P(pos), sw: mitMass ? 3 : 1.4 });
        else z.flaechen.push({ d: senk ? rect(P(pos), P(y), L(steg), L(hh)) : rect(P(x), P(pos), L(w), L(steg)), fill: '#ffffff', sw });
        const g = Math.max(L(steg), 10), mitte = P(pos + steg / 2);
        z.pfosten.push(senk ? { teilung: k.id, i, richtung: 'v', x: r1(mitte - g / 2), y: P(y), w: r1(g), h: r1(L(hh)) } : { teilung: k.id, i, richtung: 'h', x: P(x), y: r1(mitte - g / 2), w: r1(L(w)), h: r1(g) });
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
      const steg = k.stulp ? 0 : PFOSTEN; let p = 0;
      oben.forEach((m, i) => {
        const rnd = (i === 0 ? RAHMEN : steg / 2) + (i === oben.length - 1 ? RAHMEN : steg / 2), mm = m + rnd;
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
