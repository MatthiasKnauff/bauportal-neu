// LV oder Angebot aus einer Datei lesen – Verfahren wie im bisherigen Bauportal (Code neu): aus den Wörtern mit ihrer Stelle
// (Dateidienst „/woerter“: PDF-Textebene, Texterkennung, Word) werden Zeilen, aus den Zeilen Positionsblöcke.
// - Spaltenköpfe (Pos/OZ · Bezeichnung · Menge · Einheit · EP · GP) geben die Spalten vor, wo es sie gibt,
// - ein Block beginnt mit einer Ordnungszahl in der OZ-Spalte und reicht bis zur nächsten,
// - Menge, Einheit, EP und GP werden im ganzen Block gesucht (AVA-Programme: letzte Zeile des Langtexts, Firmenangebote: erste,
//   ausgefüllte Formulare: darüber) und über Menge × EP = GP geprüft,
// - Kopf- und Fußzeilen, „Übertrag“, Summen, Mehrwertsteuer und wiederholte Seitenköpfe zählen nicht; die Summenzeile eines Titels
//   (gleiche OZ noch einmal) fällt weg.
// Reine Rechnung (Browser und Server), nichts wird gespeichert; was übernommen wird, entscheidet der Mensch.
import { ART, EXCEL_KOPF } from './lvexcel';
import { mengeText, rundAuf, rund2 } from '../../kern/werttext';

export type Wort = [number, number, number, number, string];   // x0, y0, x1, y1 als Anteil der Seite (oben links), Text
export interface Seite { bild: string | null; woerter: Wort[] }
export interface Zeile { seite: number; x0: number; y0: number; x1: number; y1: number; text: string; woerter: Wort[] }
export interface Vorschlag {
  art: 'titel' | 'normal' | 'alternativ' | 'bedarf' | 'hinweis'; oz: string; kurztext: string; langtext: string; menge: number | null; einheit: string; ep: number | null; gp: number | null;
  zeilen: number[];   // Nummern der Zeilen, aus denen er stammt (zum Zeigen im Dokument)
}

// Maße in Punkten wie auf einer A4-Seite (die Grenzwerte unten sind darin gedacht)
const BREITE = 595, HOEHE = 842;
const EINHEITEN = 'm2|m²|qm|m3|m³|cbm|m|lfm|lfdm|lm|st|stk|stck|stück|psch|pausch|pschl|pauschal|pau|h|std|stunde|stunden|kg|t|to|wo|woche|'
  + 'mt|mon|monat|tag|tage|l|ltr|liter|satz|sa|stg|paar|pa|ve|pkt|stunde\\(n\\)|m²wo|m2wo|mwo|stwo|stkwo';   // „Stunde(n)“, Gerüst „m²Wo“ (17.12.2026)
export const RX_EH = new RegExp(`^(?:${EINHEITEN})\\.?$`, 'i');
const RX_ZAHL = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;
const RX_OZ = /^(?:pos\.?)?(\d{1,4}(?:\.{1,2}\d{1,5}){0,5})\.?$/i;   // auch „01..1“ (leere Stufe, s. ozTeile)
const RX_DATUM = /^\d{1,2}\.\d{1,2}\.\d{2,4}$/;
const RX_KLEB = new RegExp(`^(-?\\d[\\d.,]*?)(${EINHEITEN}|€)(\\.?)$`, 'i');   // „9m²“, „15Std.“, „4,80€“
const SKIP = /^(übertrag|uebertrag|seite\b|fortsetzung|alle einzelbeträge|a l l e)/i;   // Zeile überspringen, Block geht weiter
const STOP = /^(summe|zwischensumme|gesamtsumme|nettosumme|zusammenstellung|mehrwertsteuer|umsatzsteuer|mwst|netto|brutto|gesamtbetrag|angebotssumme|endbetrag|rechnungsbetrag|gesamtpreis\s+[\d.,]+$|gesamt\b|\d{1,2}(,\d+)?\s*%\s*(mwst|ust|mehrwert|umsatz))/i;   // Block zu Ende
const PLATZ = /^[._…\-–]{3,}$|^(ep|gp)[._…]{2,}.*$/i;   // „..........“, „EP.......“
const RAND = new Set(['€', 'EUR', '/', 'pro', 'je', 'EP', 'GP', 'N.E.P.', 'E.P.', 'x', '×']);   // „E.P.“ statt GP: nur Einheitspreis (Dunker)
const NAMEN: Record<string, string> = { m2: 'm²', qm: 'm²', 'm²': 'm²', m3: 'm³', 'm³': 'm³', cbm: 'm³', st: 'St', stk: 'St', stck: 'St', 'stück': 'St',
  psch: 'psch', pausch: 'psch', pschl: 'psch', pauschal: 'psch', pau: 'psch', std: 'h', stunde: 'h', stunden: 'h', 'stunde(n)': 'h', h: 'h', 'm²wo': 'm²Wo', m2wo: 'm²Wo', mwo: 'mWo', stwo: 'StWo', stkwo: 'StWo', lfm: 'm', lfdm: 'm', lm: 'm', m: 'm',
  sa: 'Satz', satz: 'Satz', wo: 'Wo', woche: 'Wo', tag: 'Tag', tage: 'Tag', mt: 'Mon', mon: 'Mon', monat: 'Mon', ltr: 'l', liter: 'l' };
const einheitName = (t: string) => { const k = t.replace(/\.$/, ''); return NAMEN[k.toLowerCase()] ?? k; };

/** Zahl wie im Dokument geschrieben (1.234,56 · 12,5 · 120 · 4,80 €) – sonst null. */
export function zahlAus(t: string): number | null {
  let s = t.trim().replace(/^["'‚‘’`„“]+|["'‚‘’`„“]+$/g, '').replace(/€$/, '').replace(/%$/, '').trim().replace('−', '-');
  if (/^[­‐‑–]/.test(s)) s = '-' + s.slice(1);   // Minus als weiches Trennzeichen oder Strich
  if (s.length > 2 && /[.,]$/.test(s) && /\d/.test(s[s.length - 2]!)) s = s.slice(0, -1);   // „85,000.“
  // dieselbe Zahl doppelt hintereinander („208,00208,00“: fett gedruckt als zwei Lagen, Auftragsbestätigung BuW 17.12.2026)
  const doppelt = /^(\d[\d.]*,\d{2})\1$/.exec(s); if (doppelt) s = doppelt[1]!;
  if (!s || !RX_ZAHL.test(s)) return null;
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
/** „(500,00)“ → „500,00“ – nur bei Zahlen; „(F17)“ bleibt Text */
const ohneKlammer = (t: string) => /^\(\d[\d.]*,\d{2}\)$/.test(t) ? t.slice(1, -1) : t;
/** Ordnungszahl zum Vergleichen: Teile ohne führende Nullen („01.0010“ = „1.10“). */
// Buchstabe am Ende bleibt (Hinweis hinter einer Position: „01a“ ist nicht „01“)
const ozn = (t: string) => t.split(/\D+/).filter(Boolean).map((p) => String(Number(p))).join('.') + (/[a-z]$/i.exec(t)?.[0].toLowerCase() ?? '');

// ---------------------------------------------------------------- Wörter und Zeilen
interface W { x0: number; x1: number; top: number; bottom: number; text: string; wort: Wort }
/** Zusammengeklebte Wörter trennen: „9m²“ → „9“ „m²“, „4,80€“ → „4,80“ „€“. */
function teilen(ws: Wort[]): Wort[] {
  return ws.flatMap((w): Wort[] => {
    const m = RX_KLEB.exec(w[4]);
    if (!m || zahlAus(m[1]!) === null) return [w];
    const k = w[0] + (w[2] - w[0]) * m[1]!.length / Math.max(1, w[4].length);
    return [[w[0], w[1], k, w[3], m[1]!], [k, w[1], w[2], w[3], m[2]! + m[3]!]];
  });
}

/** Wörter einer Seite zu Zeilen: was auf einer Höhe steht (Mitte höchstens 2,5 pt bzw. 40 % der Schrifthöhe auseinander), links nach rechts. */
export function zeilenAus(seiten: Seite[]): Zeile[] {
  const aus: Zeile[] = [];
  seiten.forEach((s, seite) => {
    const w = teilen(s.woerter).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const gruppen: { m: number; w: Wort[] }[] = [];
    for (const x of w) {
      const m = (x[1] + x[3]) / 2 * HOEHE, h = (x[3] - x[1]) * HOEHE, letzte = gruppen[gruppen.length - 1];
      if (letzte && Math.abs(m - letzte.m) <= Math.max(2.5, h * 0.4)) letzte.w.push(x);
      else gruppen.push({ m, w: [x] });
    }
    for (const g of gruppen) {
      g.w.sort((a, b) => a[0] - b[0]);
      aus.push({ seite, x0: Math.min(...g.w.map((x) => x[0])), y0: Math.min(...g.w.map((x) => x[1])), x1: Math.max(...g.w.map((x) => x[2])), y1: Math.max(...g.w.map((x) => x[3])),
        text: g.w.map((x) => x[4]).join(' '), woerter: g.w });
    }
  });
  return aus;
}
const pt = (w: Wort): W => ({ x0: w[0] * BREITE, x1: w[2] * BREITE, top: w[1] * HOEHE, bottom: w[3] * HOEHE, text: w[4], wort: w });

// ---------------------------------------------------------------- Spaltenköpfe
type Spalten = Record<string, [number, number]>;
const KOPF: [string, RegExp][] = [
  ['oz', /^(oz|pos\.?|pos\.?-?nr\.?|position|nr\.?|ordnungszahl|lfd\.?)$/],   // „Pos-Nr.“ (Angebot Dunker, 17.12.2026)
  ['text', /^(leistungsbeschreibung|beschreibung|bezeichnung|text|kurztext|leistung|leistungstext|artikel)$/],
  ['menge', /^(menge|menge\/|anzahl|mengen?|massen?)$/],   // „Massen“ (Angebot Gertz, 17.12.2026)
  ['eh', /^(einh\.?|einheit|me|eh|mengeneinheit)$/],
  ['ep', /^(ep|e-preis|einzelpreis|einheitspreis|preis|\(ep\)|ep\/€|ep\s?€)$/],
  ['gp', /^(gp|g-preis|gesamtpreis|gesamt|betrag|gesamtbetrag|\(gp\)|gp\/€|summe)$/],
];
const NEUER_KOPF = /^(menge|massen?|ep|gp|e-preis|g-preis|einh|einheit|me|eh|betrag|einzelpreis|einheitspreis|gesamtpreis|preis|pos|oz|nr|text|kurztext|leistung)/;

/** Zeile mit Spaltenköpfen → Spalten (x von–bis in pt); null, wenn die Zeile keine ist. */
function kopfIn(ws: W[]): Spalten | null {
  const P: { t: string; x0: number; x1: number }[] = [];
  let akt: { t: string; x0: number; x1: number } | null = null;
  for (const w of ws) {   // Wörter zu Phrasen (Abstand < 6 pt): „Menge bisher“, „Preis (EP)“
    if (akt && w.x0 - akt.x1 < 6 && !NEUER_KOPF.test(w.text.toLowerCase())) { akt.t += ` ${w.text}`; akt.x1 = w.x1; }
    else { akt = { t: w.text, x0: w.x0, x1: w.x1 }; P.push(akt); }
  }
  const S: Spalten = {};
  for (const p of P) {
    const tl = p.t.toLowerCase().replace(/^[:,.;]+|[:,.;-]+$/g, '')   /* „Gesamt-“ (umbrochen, Wigger) */, teile = tl.replace(/\//g, ' / ').split(/\s+/);
    let name: string | null = null;
    if (tl.includes('menge') && /bisher|vorher|vorige/.test(tl)) name = 'menge_bis';
    else if (tl.includes('menge') && /aktuell|diese|neu\b|lfd/.test(tl)) name = 'menge_akt';
    else if (tl.includes('menge') && /gesamt|kumul|bis heute/.test(tl)) name = 'menge_ges';
    else if (/(betrag|gp|gesamt|summe).*(gesamt|kumul)|gesamtbetrag/.test(tl) && Object.keys(S).length >= 2) name = 'gp';
    else for (const [nm, rx] of KOPF) {
      if (teile.some((t) => rx.test(t)) || rx.test(tl)) { name = nm; if (nm === 'menge' && /einh|me\b/.test(tl)) S.eh ??= [p.x0, p.x1]; break; }
    }
    if (name === 'gp' && S.gp && !/gp|preis/.test(tl)) continue;
    if (name && !S[name]) S[name] = [p.x0, p.x1];
  }
  const zahlSpalten = Object.keys(S).filter((k) => k.startsWith('menge') || k === 'ep' || k === 'gp').length;
  return zahlSpalten >= 2 && (S.text || S.oz) ? S : null;
}

/** Spalte eines Zahlworts: rechtsbündig unter dem rechten Rand des Kopfs, sonst der nächste Kopf; null im Text. */
function spalteVon(w: W, S: Spalten | null): string | null {
  if (!S) return null;
  const c = (w.x0 + w.x1) / 2;
  // erste Zahlenspalte rechts vom Text (bei „Pos · Menge · Bezeichnung“ steht die Menge links davon)
  const zx = Math.min(...Object.entries(S).filter(([k, v]) => k !== 'text' && k !== 'oz' && (!S.text || v[0] > S.text[0])).map(([, v]) => v[0]));
  if (S.menge && S.text && S.menge[1] < S.text[0] && w.x0 >= S.text[0] - 3 && w.x1 < zx - 12) return null;
  if (S.text && S.text[0] < zx && w.x0 >= S.text[0] - 3 && w.x1 < zx - 12) return null;   // steht im Text
  let best: string | null = null, bd = 1e9;
  for (const [k, [a, b]] of Object.entries(S)) {
    if (k === 'text' || k === 'oz') continue;
    const d = Math.min(Math.abs(w.x1 - b), Math.abs(c - (a + b) / 2), Math.abs(w.x0 - a));
    if (a - 40 <= c && c <= b + 40 && d < bd) { best = k; bd = d; }
  }
  return bd < 70 ? best : null;
}

// ---------------------------------------------------------------- Positionsblöcke
const wiederholSchluessel = (z: Zeile) => `${z.text.trim().toLowerCase().replace(/(seite|blatt|s\.)\s*:?\s*\d+(\s*(von|\/)\s*\d+)?/g, 'seite #').replace(/übertrag\b.*/, 'übertrag')}|${Math.round(z.y0 * HOEHE / 12)}`;
/** Zeilen, die auf mehreren Seiten an derselben Stelle oben oder unten stehen (Seitenkopf/-fuß). */
function wiederholte(zeilen: Zeile[], seiten: number): Set<string> {
  const n = new Map<string, Set<number>>();
  for (const z of zeilen) if (z.y0 < 0.16 || z.y1 > 0.9) { const k = wiederholSchluessel(z); n.set(k, (n.get(k) ?? new Set()).add(z.seite)); }
  return new Set([...n].filter(([, s]) => seiten >= 2 && s.size >= Math.max(2, seiten * 0.5)).map(([k]) => k));
}

/** Ordnungszahl in Teilen („01.“ „.1“ – Titel, leere Stufe, Position wie im GAEB „01  0001“) zu einem Wort. */
function ozTeile(ws: W[]): W[] {
  if (ws.length < 2 || !/^\d{1,4}\.?$|^\d{1,4}(\.\d{1,5})*\.$/.test(ws[0]!.text)) return ws;
  let w = ws[0]!, i = 1;
  while (i < ws.length && /^\.+\d{1,5}\.?$|^\.$/.test(ws[i]!.text) && ws[i]!.x0 - w.x1 < 15) { w = { ...w, x1: ws[i]!.x1, text: w.text + ws[i]!.text }; i++; }
  return i > 1 ? [w, ...ws.slice(i)] : ws;
}

interface Zahl { v: number; w: W; sp: string | null; z: number; i: number; menge?: boolean }
interface Block { oz: string; zeilen: { i: number; ws: W[]; text: string }[]; ende?: boolean; hinweis?: boolean }
/** „alternativ“ / „optional“ statt eines Preises (Angebote Gertz, Exner, 17.12.2026): Wahl- bzw. Bedarfsposition */
const MARKE = /^(alternativ|alternativposition|wahlposition|wahl|optional|eventualposition|eventual|bedarfsposition|bedarf)$/i;

/** Menge, Einheit, Preise und Texte eines Blocks. */
function auswerten(b: Block, S: Spalten | null, textX: number | null): Vorschlag {
  if (b.hinweis) { const t = b.zeilen.map((z) => z.text.trim()); return { art: 'hinweis', oz: b.oz, kurztext: t[0]!.replace(/:$/, '').slice(0, 250), langtext: t.slice(1).join('\n'), menge: null, einheit: '', ep: null, gp: null, zeilen: b.zeilen.map((z) => z.i) }; }
  const nums: Zahl[] = [], ehs: { t: string; w: W; z: number; i: number; sp: string | null }[] = [], texte: string[] = [];
  let marke: 'alternativ' | 'bedarf' | null = null;
  b.zeilen.forEach((zl, k) => {
    const ws = k === 0 ? zl.ws.slice(1) : zl.ws;   // die OZ selbst nicht
    let ende = ws.length;   // Zahlenteil am Zeilenende (Menge, Einheit, Preise, €, Platzhalter) gehört nicht zum Text
    while (ende > 0 && (zahlAus(ohneKlammer(ws[ende - 1]!.text)) !== null || RX_EH.test(ws[ende - 1]!.text) || PLATZ.test(ws[ende - 1]!.text) || RAND.has(ws[ende - 1]!.text))) ende--;
    const zeile: W[] = [];
    ws.forEach((w, i) => {
      const v = zahlAus(ohneKlammer(w.text)), sp = spalteVon(w, S), hinten = i >= ende;
      // Gesamtpreis in Klammern („(500,00)“, Wigger 17.12.2026): Alternativposition, zählt nicht zur Summe
      if (v !== null && w.text.startsWith('(') && (sp === 'gp' || i === ws.length - 1)) marke = 'alternativ';
      if (MARKE.test(w.text) && (sp !== null || i === ws.length - 1 || (i === 0 && /position$/i.test(w.text)))) { marke = /^(alternativ|wahl)/i.test(w.text) ? 'alternativ' : 'bedarf'; return; }
      // ohne Textspalte im Kopf (Dunker: „Pos-Nr. Menge ME EP GP“) zählt eine Zahl in einer Spalte nur am Zeilenende – „Ca. 2,00 m hoch“ bleibt Text
      if (v !== null && ((sp !== null && (!S || S.text || hinten)) || (!S && hinten) || (!S && i + 1 < ws.length && RX_EH.test(ws[i + 1]!.text) && i + 1 >= ende))) { nums.push({ v, w, sp, z: k, i }); return; }
      if (RX_EH.test(w.text) && (S ? sp !== null && (S.text || hinten) : hinten)) { ehs.push({ t: w.text, w, z: k, i, sp }); return; }
      if (PLATZ.test(w.text) || (hinten && RAND.has(w.text)) || w.text === '€') return;
      zeile.push(w);
    });
    if (zeile[0]?.text === '%') zeile.shift();
    const t = zeile.filter((w) => !(textX !== null && w.x0 < textX - 30 && k > 0)).map((w) => w.text).join(' ').trim();
    if (t) texte.push(t);
  });
  // Menge + Einheit: Zahl direkt vor einer Einheit – am liebsten in der Mengenspalte, in einer Zeile nur aus Zahlen oder in der ersten Zeile
  let menge: number | null = null, eh = '';
  const kand: { sc: number; z: number; x: Zahl; e: string }[] = [];
  for (const e of ehs) for (const x of nums) {
    const luecke = e.w.x0 - x.w.x1;   // Zahl direkt vor der Einheit: bis 25 pt, als nächstes Wort bis 60 pt
    if (x.z !== e.z || luecke < 0 || luecke >= (x.i + 1 === e.i ? 60 : 25)) continue;
    let sc = 0;
    if (x.sp === 'menge' || x.sp === 'menge_ges') sc += 4;
    if (x.sp === 'menge_bis' || x.sp === 'menge_akt') sc += 1;
    if (x.z === 0) sc += 2;
    const zl = b.zeilen[x.z]!;
    if (zl.ws.filter((w) => zahlAus(w.text) === null && !RX_EH.test(w.text) && !PLATZ.test(w.text) && !RAND.has(w.text)).length <= 1) sc += 3;
    if (textX !== null && x.w.x0 < textX + 200 && x.sp === null && zl.text.length > 40) sc -= 3;   // mitten im Langtext („Wandhöhe 2,47 m“)
    kand.push({ sc, z: x.z, x, e: e.t });
  }
  if (kand.length) {
    kand.sort((a, c) => c.sc - a.sc || c.z - a.z);
    const k = kand[0]!;
    if (k.sc >= 1 || kand.length === 1) { menge = k.x.v; eh = k.e; k.x.menge = true; }
  }
  if (menge === null && S) {   // Zahl in der Mengenspalte ohne Einheit dahinter
    const mm = nums.filter((x) => x.sp === 'menge' || x.sp === 'menge_ges');
    if (mm.length && (nums.some((x) => x.sp === 'ep' || x.sp === 'gp') || ehs.some((e) => e.sp === 'eh'))) {
      // die Zahl in der Zeile mit den Preisen (sonst greift eine Zahl aus dem Langtext, Wigger „Panzer 2,5“), sonst die letzte
      const zp = nums.find((x) => x.sp === 'ep' || x.sp === 'gp')?.z, gl = mm.filter((x) => x.z === zp), mw = gl.length ? gl[gl.length - 1]! : mm[mm.length - 1]!;
      menge = mw.v; mw.menge = true;
      const e2 = ehs.filter((e) => e.sp === 'eh'); eh = e2.length ? e2[e2.length - 1]!.t : '';
    }
  }
  const mengen: Record<string, number> = {};
  for (const k of ['menge_bis', 'menge_akt', 'menge_ges']) { const v = nums.filter((x) => x.sp === k); if (v.length) mengen[k.slice(6)] = v[v.length - 1]!.v; }
  if (mengen.ges !== undefined) menge = mengen.ges;
  else if (mengen.bis !== undefined && mengen.akt !== undefined) menge = rundAuf(mengen.bis + mengen.akt, 3);
  // Preise: aus den Spalten, sonst die zwei Zahlen, für die Menge × EP = GP aufgeht
  const passt = (m: number, e: number, g: number) => Math.abs(m * e - g) <= Math.max(0.05, Math.abs(g) * 0.002);
  let ep: number | null = null, gp: number | null = null;
  if (S) {
    // Preise in der Zeile der Menge zuerst (sonst greift eine Zahl am Ende einer Langtextzeile, Dunker 01.01.6), dann die letzten
    const mz0 = nums.find((x) => x.menge)?.z, inZeile = (l: Zahl[]) => (mz0 !== undefined && l.some((x) => x.z === mz0) ? l.filter((x) => x.z === mz0) : l);
    const e = inZeile(nums.filter((x) => x.sp === 'ep' && !x.menge)), g = inZeile(nums.filter((x) => x.sp === 'gp' && !x.menge));
    ep = e.length ? e[e.length - 1]!.v : null; gp = g.length ? g[g.length - 1]!.v : null;
  }
  const rest = () => nums.filter((x) => !x.menge).map((x) => x.v);
  if (menge !== null && (ep === null || gp === null || !passt(menge, ep, gp))) {
    const r = rest();
    suche: for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i] && passt(menge, r[i]!, r[j]!)) { ep = r[i]!; gp = r[j]!; break suche; }
  }
  if (menge === null && nums.length >= 3) {   // ohne Einheit: Dreiergruppe a × b = c
    const V = nums.map((x) => x.v);
    suche: for (let c = V.length - 1; c > 1; c--) for (let bb = c - 1; bb > 0; bb--) for (let a = bb - 1; a >= 0; a--) if (V[c] && V[a] && V[bb] && passt(V[a]!, V[bb]!, V[c]!)) { menge = V[a]!; ep = V[bb]!; gp = V[c]!; break suche; }
  }
  // „100,00 % Pauschale … 361,30“: Prozent einer Pauschale – als 1 psch zum genannten Betrag
  const mz = nums.find((x) => x.menge);
  if (mz && !eh && b.zeilen[mz.z]!.ws.some((w) => w.text === '%' && w.x0 >= mz.w.x1 && w.x0 - mz.w.x1 < 25)) { const g = gp ?? ep; menge = 1; eh = 'psch'; ep = gp = g; }
  // drei Stellen, wenn der Betrag mit zwei nicht wieder herauskommt (1.000 kg zu 125,00 € sind 0,125 € je kg, nicht 0,13)
  if (ep === null && gp !== null && menge) { const e = gp / menge; ep = rund2(rund2(e) * menge) === rund2(gp) ? rund2(e) : rundAuf(e, 3); }
  if (menge === null && ep === null && gp === null) {   // nur ein Betrag ohne Menge (z. B. „100,00 % Pauschale … 361,30“): Pauschale
    const r = rest(); if (r.length === 1 && b.zeilen[0]!.ws.some((w) => w.text === '%' || /pauschal/i.test(w.text))) { menge = 1; eh = 'psch'; ep = gp = r[0]!; }
  }
  // nur ein Gesamtbetrag in seiner Spalte, ohne Menge und EP (Baustelleneinrichtung 495,00 €): eine Pauschale
  if (!marke && menge === null && ep === null && gp !== null && S) { menge = 1; eh = 'psch'; ep = gp; }
  // Firmen-Langtexte „… verlegen als: / NYM-J 3x 2,5 mm²“: der Kurztext ist, was nach „als:“ steht – das unterscheidet die Positionen
  const als = texte.findIndex((t, k) => k > 0 && k < texte.length - 1 && /\bals:$/i.test(t));
  const spez = als >= 0 && texte[texte.length - 1]!.length <= 90 ? texte[texte.length - 1]! : null;
  const kurz = spez ?? texte[0] ?? '';
  const titel = !marke && menge === null && ep === null && gp === null && texte.length <= 3 && !!kurz;
  return { art: titel ? 'titel' : marke ?? 'normal', oz: b.oz, kurztext: kurz.slice(0, 250), langtext: titel ? '' : (spez ? texte : texte.slice(1)).join('\n').slice(0, 8000),
    menge, einheit: menge === null ? '' : einheitName(eh), ep, gp, zeilen: b.zeilen.map((z) => z.i) };
}

/** Der Vorschlag: Titel und Positionen in der Reihenfolge des Dokuments. */
export function lvAusZeilen(alle: Zeile[], seiten: number): Vorschlag[] {
  const rep = wiederholte(alle, seiten);
  const jeSeite = new Map<number, { i: number; z: Zeile; ws: W[] }[]>();
  alle.forEach((z, i) => { const l = jeSeite.get(z.seite) ?? []; l.push({ i, z, ws: z.woerter.map(pt) }); jeSeite.set(z.seite, l); });
  let S: Spalten | null = null;
  for (const l of jeSeite.values()) { for (const x of l) { S = kopfIn(x.ws); if (S) break; } if (S) break; }
  let ozMax: number | null = null, textX: number | null = null;
  if (S) {
    if (S.text) { textX = S.text[0]; ozMax = S.text[0] - 3; } else if (S.oz) ozMax = S.oz[1] + 40;
    if (S.menge && S.menge[0] < (S.text ? S.text[0] : 1e9)) ozMax = S.menge[0] - 2;   // „Pos Menge Bezeichnung“: Menge vor dem Text
  }
  const B: Block[] = [];
  let akt: Block | null = null, kopfGesehen = false;
  for (const [, l0] of [...jeSeite].sort((a, c) => a[0] - c[0])) {
    const k0 = S ? l0.findIndex((x) => kopfIn(x.ws)) : -1;
    if (S && k0 < 0 && !kopfGesehen) continue;   // Seiten vor dem ersten Tabellenkopf (Anschreiben, Briefkopf – Wigger: Telefonnummern als „Position 0“)
    if (k0 >= 0) kopfGesehen = true;
    const l = k0 >= 0 ? l0.slice(k0 + 1) : l0;
    const om = ozMax ?? BREITE * 0.2;
    // beginnt die nächste Zeile eine Position? (eine Zwischenüberschrift steht direkt davor – „Bedienung:“ mitten im Text nicht)
    const ozDanach = (n: number) => { const x = l[n + 1]; if (!x) return true; const w = ozTeile(x.ws)[0]; return !!w && w.x0 <= om && RX_OZ.test(w.text); };
    for (let n = 0; n < l.length; n++) {
      let { i, z, ws } = l[n]!;
      const t = z.text.trim();
      if (!t || rep.has(wiederholSchluessel(z)) || (S && kopfIn(ws))) continue;
      if (S?.oz && ws.length > 1 && ws[0]!.x1 < S.oz[0] - 5) ws = ws.filter((w) => w.x1 >= S!.oz![0] - 5);   // Randzeichen links
      if (!ws.length) continue;   // nur Randtext links der OZ-Spalte (z. B. gedrehte Kommissionsnummer, Fehler 09.12.2026) – keine Zeile der Tabelle
      if (ws.length >= 2 && /^pos\.?$/i.test(ws[0]!.text) && /^\d{1,4}(\.\d{1,4})*$/.test(ws[1]!.text)) ws = [{ ...ws[1]!, x0: ws[0]!.x0 }, ...ws.slice(2)];   // „Pos. 3 …“
      ws = ozTeile(ws);
      const w0 = ws[0]!, ozR = S?.oz ? S.oz[1] + 30 : om;
      const m = w0.x0 <= Math.min(om, ozR) ? RX_OZ.exec(w0.text) : null;
      // „02.01.10“ sieht aus wie ein Datum – ist aber eine OZ, wenn sie zur Gliederung der laufenden passt (Dunker, 17.12.2026)
      const wieDatum = RX_DATUM.test(w0.text) && !(akt && akt.oz.includes('.') && w0.text.startsWith(akt.oz.slice(0, akt.oz.lastIndexOf('.') + 1)));
      let start = !!m && !wieDatum;
      if (start && m) {
        // einzelne Zahl ohne Punkt nur, wenn sie wie eine OZ aussieht und Text folgt
        if (!w0.text.includes('.') && (ws.length < 2 || (zahlAus(ws[1]!.text) !== null && ws.length < 3 && !RX_EH.test(ws[ws.length - 1]!.text)))) start = m[1]!.length >= 3 && ws.length >= 2;
        if (w0.x0 > BREITE * 0.35) start = false;
      }
      if (start) { akt = { oz: m![1]!.replace(/\.{2,}/g, '.'), zeilen: [] }; B.push(akt); }
      if (!akt) continue;
      const tt = t.replace(/^[-–•+ ]+/, '');   // „+ Mehrwertsteuer“
      // Zwischenüberschrift ohne OZ („Arbeiten im Bad:“, abgesetzt, mit Doppelpunkt – Angebot Gertz, 17.12.2026): ein Hinweis hinter der Position
      // davor (OZ mit Buchstaben wie beim Nummerieren), nicht der Langtext der Position davor. „… verlegen als:“ steht ohne Abstand.
      const vor = alle[i - 1], abstand = vor && vor.seite === z.seite ? (z.y0 - vor.y1) / Math.max(1e-6, z.y1 - z.y0) : 0;
      if (!start && !akt.hinweis && akt.zeilen.length && /:$/.test(tt) && tt.length <= 70 && !/\d{2,}/.test(tt) && abstand > 0.8 && !STOP.test(tt) && ozDanach(n)) {
        akt = { oz: `${akt.oz}a`, zeilen: [], hinweis: true }; B.push(akt);
      }
      if (SKIP.test(tt)) continue;
      if (STOP.test(tt)) { if (akt.zeilen.length) akt.ende = true; continue; }
      if (akt.ende) continue;
      akt.zeilen.push({ i, ws, text: t });
    }
  }
  let v = B.filter((b) => b.zeilen.length).map((b) => auswerten(b, S, textX));
  const mitMenge = v.filter((x) => x.menge !== null).map((x) => x.oz.length).sort((a, c) => a - c);
  if (mitMenge.length) {   // „00 LV Trockenbau“ vor „0001“: kürzer als die OZ der Positionen, ohne Zahlen → Titel
    const mitte = mitMenge[Math.floor(mitMenge.length / 2)]!;
    for (const x of v) if (x.menge === null && x.ep === null && x.gp === null && x.oz.length < mitte && !x.oz.includes('.')) { x.art = 'titel'; x.langtext = ''; }
  }
  const alleOz = v.map((x) => ozn(x.oz));
  for (const x of v) {   // Titel: OZ ist der Anfang anderer OZ (01 → 01.0010) und keine Menge
    const T = ozn(x.oz);
    if (x.menge === null && x.ep === null && alleOz.some((a) => a.startsWith(`${T}.`))) { x.art = 'titel'; x.langtext = ''; }
  }
  const punkt = v.filter((x) => x.oz.includes('.')).length;   // OZ mit Punkten üblich: lose Zahlen ohne Punkt und ohne Menge sind Text
  if (punkt >= 3 && punkt >= v.length * 0.6) v = v.filter((x) => x.art === 'titel' || x.menge !== null || x.oz.includes('.') || x.oz.length <= 2);
  // Abzüge der Firma (Einbehalt, Abschläge, Skonto) sind keine Positionen
  v = v.filter((x) => !(x.art !== 'titel' && (x.gp ?? 0) < 0 && /einbehalt|abschlag|abzug|abzüg|skonto|gezahlt|vorauszahl/i.test(x.kurztext)));
  // gleiche OZ mehrfach (Summenzeile eines Titels, Seitenkopf, Zusammenstellung): die erste gilt, außer sie ist leer
  const aus: Vorschlag[] = [], gesehen = new Map<string, Vorschlag>();
  for (const x of v) {
    const k = ozn(x.oz), a = gesehen.get(k);
    if (a) { if (a.art !== 'titel' && a.menge === null && x.menge !== null) { aus[aus.indexOf(a)] = x; gesehen.set(k, x); } continue; }
    gesehen.set(k, x); aus.push(x);
  }
  return aus.filter((x) => x.kurztext);
}

/** Ebene eines Vorschlags aus der Ordnungszahl (1 = oberste); Positionen hängen am letzten Titel davor. */
export function gliederung(v: Vorschlag[]): { eltern: number | null; ebene: number }[] {
  const stapel: { i: number; teile: number }[] = [];
  return v.map((x, i) => {
    const teile = x.oz ? x.oz.split('.').length : 1;
    if (x.art === 'titel') {
      while (stapel.length && stapel[stapel.length - 1]!.teile >= teile) stapel.pop();
      const eltern = stapel[stapel.length - 1]?.i ?? null;
      stapel.push({ i, teile });
      return { eltern, ebene: stapel.length - 1 };
    }
    // eine Position gehört zum letzten Titel, dessen OZ der Anfang ihrer ist (sonst zum letzten Titel überhaupt)
    const passt = [...stapel].reverse().find((t) => x.oz.startsWith(`${v[t.i]!.oz}.`)) ?? stapel[stapel.length - 1];
    return { eltern: passt?.i ?? null, ebene: passt ? stapel.indexOf(passt) + 1 : 0 };
  });
}

/** Der Vorschlag als Tabelle wie beim Excel-Einlesen (module/ava/lvexcel.ts) – danach derselbe Weg: Vorschau, doppelte OZ, Übernehmen.
 *  mengen/preise: Menge bzw. EP (im LV als Schätzpreis, im Angebot als Preis der Bieter:in) mitnehmen. */
export function alsTabelle(v: Vorschlag[], o: { mengen: boolean; preise: boolean }): string[][] {
  return [EXCEL_KOPF.slice(0, 7), ...v.map((x) => x.art === 'titel' || x.art === 'hinweis' ? [x.oz, ART[x.art]!, x.kurztext, x.langtext, '', '', '']
    : [x.oz, ART[x.art] ?? 'Normal', x.kurztext, x.langtext, o.mengen ? mengeText(x.menge) : '', x.einheit, o.preise ? mengeText(x.ep) : ''])];
}
