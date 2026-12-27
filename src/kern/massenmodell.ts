// 3D ohne Plan (Wunsch 05.12.2026): ein Gebäudemodell aus dem Assistenten oder dem Baukasten hat keine Geometrie – nur Geschosse
// (Ebene, Höhe, Brutto-Grundfläche) und Bauteile mit Mengen. Daraus entsteht ein Massenmodell wie beim Schätzen angenommen:
// je Geschoss ein Rechteck im Seitenverhältnis 1,5 : 1 (module/gebaeudemodell/schaetzung.ts), übereinander gestapelt, mit Decken,
// Bodenplatte und Dach – geneigt, wenn die Dachfläche größer ist als die Grundfläche (Neigung aus dem Verhältnis), sonst flach. Ein ausgebautes
// Dachgeschoss steckt im geneigten Dach (25.12.2026): so breit wie das Geschoss darunter, mit Giebeln und dem Drempel, der von seiner Wandfläche bleibt.
// Ein Anbau steht mit einer Längsseite am Haus (25.12.2026): der erste hinter ihm, der zweite davor – wo er wirklich steht, sagt erst ein Plan.
// Mehrere Gebäude stehen nebeneinander, jedes für sich gestapelt (27.12.2026) – wie sie zueinander liegen, ist angenommen.
// Jedes Teil trägt die Kennung seines Bauteils, so lässt es sich anklicken. Reine Rechnung; Maße in cm, z nach oben (wie das Netz aus dem IFC).

export interface MassenGeschoss { kennung: string; name: string; ebene: number; hoehe: number; flaeche: number; /** zu welchem Gebäude es gehört – ohne Angabe: alle zum selben */ haus?: string }
export interface MassenBauteil { kennung: string; art: string; geschoss: string | null /* Kennung des Geschosses */; menge: number; /** Dach: Ist der Überstand in der Menge enthalten? Ohne Angabe ja (10 %), wie im Plan */ ohneUeberstand?: boolean; /** sein Gebäude, wo kein Geschoss es sagt */ haus?: string }
/** Der Körper zum Teil, in Metern: Wände als Ring (außen x × y, Höhe h ab z), Platten (Oberkante z), Decke (Oberkante z), Dach mit First über der
 *  Länge (first = 0: flach; am Ring: so hoch gehen seine Giebel über h hinaus). Die Dicke d setzt, wer sie kennt (IFC-Ausgabe) – das Bild in 3D braucht sie nicht. */
export interface Koerperform { art: 'ring' | 'platte' | 'decke' | 'dach'; x: number; y: number; z: number; h: number; d?: number; first?: number; /** Mitte des Körpers, wo er nicht im Nullpunkt steht (Anbau) */ dx?: number; dy?: number; /** Ring ohne Wand an dieser Längsseite – dort steht das Haus */ offen?: 'vorn' | 'hinten' }
export interface MassenNetz {
  elemente: { k: string; t: string; g: string; v: number[]; i: number[]; form: Koerperform }[];
  geschosse: { k: string; name: string; ebene: number }[];
}

export const SEITEN = 1.5;   // Länge : Breite des angenommenen Grundrisses (wie in der Schätzung)

/** Ein Viereck (4 Punkte, gegen den Uhrzeigersinn von außen gesehen) als zwei Dreiecke an die Liste hängen. */
function viereck(v: number[], i: number[], p: [number, number, number][]): void {
  const n = v.length / 3; for (const q of p) v.push(...q); i.push(n, n + 1, n + 2, n, n + 2, n + 3);
}
function dreieck(v: number[], i: number[], p: [number, number, number][]): void {
  const n = v.length / 3; for (const q of p) v.push(...q); i.push(n, n + 1, n + 2);
}

/** Ein Anbau: seine Grundfläche und seine Bauteile, in den Geschossen des Hauses. */
export interface MassenAnbau { grund: number; bauteile: MassenBauteil[] }
/** Wo ein Körper steht (Mitte, in cm), wie groß er je Geschoss ist und an welcher Längsseite er keine Wand hat. */
interface Stand { dx: number; dy: number; offen?: 'vorn' | 'hinten'; mass: (g: MassenGeschoss) => { l: number; b: number }; /** Unterkante des untersten Geschosses */ unten: number }

const rechteck = (flaeche: number) => { const b = Math.sqrt(flaeche / SEITEN) * 100; return { l: b * SEITEN, b }; };
function stapel(gs: MassenGeschoss[], bauteile: MassenBauteil[], o: Stand): MassenNetz['elemente'] {
  const teil = (art: string, g: string | null) => bauteile.find((b) => b.art === art && b.geschoss === g)?.kennung ?? '', elemente: MassenNetz['elemente'] = [], ort = { ...(o.dx ? { dx: o.dx / 100 } : {}), ...(o.dy ? { dy: o.dy / 100 } : {}) };
  const dach = bauteile.find((x) => x.art === 'dach'), oben = gs[gs.length - 1]!, unter = gs[gs.length - 2], neigung = (grund: number) => { const v = dach ? dach.menge / (grund * (dach.ohneUeberstand ? 1 : 1.1)) : 0; return v > 1.02 ? Math.acos(1 / v) : 0; };
  // das Dachgeschoss im Dach: kleiner als das Geschoss darunter, und das Dach darüber ist geneigt
  const im = unter && unter.ebene >= 0 && oben.flaeche < unter.flaeche * 0.95 ? (() => { const { l, b } = o.mass(unter), w = neigung((l * b) / 10000); if (!w) return null;
    const first = Math.tan(w) * (b / 2), wand = (bauteile.find((x) => x.art === 'aussenwand' && x.geschoss === oben.kennung)?.menge ?? 0) * 10000;
    return { l, b, first, drempel: Math.max(0, Math.min(oben.hoehe * 100, (wand - first * b) / (2 * (l + b)))) }; })() : null;
  let z = o.unten;
  for (const g of im ? gs.slice(0, -1) : gs) {
    const { l, b } = o.mass(g), x0 = o.dx - l / 2, x1 = o.dx + l / 2, y0 = o.dy - b / 2, y1 = o.dy + b / 2, z0 = z, z1 = z + g.hoehe * 100;
    const v: number[] = [], i: number[] = [];
    if (o.offen !== 'vorn') viereck(v, i, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
    viereck(v, i, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
    if (o.offen !== 'hinten') viereck(v, i, [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]]);
    viereck(v, i, [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]]);
    const form = (art: Koerperform['art'], oben: number, hoch = 0): Koerperform => ({ art, x: l / 100, y: b / 100, z: oben / 100, h: hoch / 100, ...ort });
    elemente.push({ k: teil('aussenwand', g.kennung), t: 'w', g: g.kennung, v, i, form: { ...form('ring', z0, z1 - z0), ...(o.offen ? { offen: o.offen } : {}) } });
    if (g === gs[0]) {   // unten: die Bodenplatte
      const bv: number[] = [], bi: number[] = [];
      viereck(bv, bi, [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]]);
      elemente.push({ k: teil('bodenplatte', g.kennung) || teil('bodenplatte', null), t: 's', g: g.kennung, v: bv, i: bi, form: form('platte', z0) });
    }
    const decke = teil('decke', g.kennung);
    if (decke) { const dv: number[] = [], di: number[] = []; viereck(dv, di, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]); elemente.push({ k: decke, t: 's', g: g.kennung, v: dv, i: di, form: form('decke', z1) }); }
    z = z1;
  }
  // Dach über dem obersten Geschoss: Satteldach mit dem First über der Länge, die Neigung aus Dachfläche ÷ Grundfläche (enthaltener Überstand 10 %)
  const { l, b } = im ?? o.mass(oben), x0 = o.dx - l / 2, x1 = o.dx + l / 2, y0 = o.dy - b / 2, y1 = o.dy + b / 2, m = o.dy;
  if (im) {   // Drempel ringsum, an den Schmalseiten die Giebel
    const v: number[] = [], i: number[] = [], h = im.drempel, zd = z + h;
    if (h > 0) { viereck(v, i, [[x0, y0, z], [x1, y0, z], [x1, y0, zd], [x0, y0, zd]]); viereck(v, i, [[x1, y0, z], [x1, y1, z], [x1, y1, zd], [x1, y0, zd]]); viereck(v, i, [[x1, y1, z], [x0, y1, z], [x0, y1, zd], [x1, y1, zd]]); viereck(v, i, [[x0, y1, z], [x0, y0, z], [x0, y0, zd], [x0, y1, zd]]); }
    dreieck(v, i, [[x1, y0, zd], [x1, y1, zd], [x1, m, zd + im.first]]); dreieck(v, i, [[x0, y1, zd], [x0, y0, zd], [x0, m, zd + im.first]]);
    elemente.push({ k: teil('aussenwand', oben.kennung), t: 'w', g: oben.kennung, v, i, form: { art: 'ring', x: l / 100, y: b / 100, z: z / 100, h: h / 100, first: im.first / 100, ...ort } });
    z = zd;
  }
  if (dach) {
    const v: number[] = [], i: number[] = [], first = im?.first ?? Math.tan(neigung((l * b) / 10000)) * (b / 2);
    if (!first) viereck(v, i, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]);
    else {
      viereck(v, i, [[x0, y0, z], [x1, y0, z], [x1, m, z + first], [x0, m, z + first]]);
      viereck(v, i, [[x1, y1, z], [x0, y1, z], [x0, m, z + first], [x1, m, z + first]]);
      if (!im) { dreieck(v, i, [[x1, y0, z], [x1, y1, z], [x1, m, z + first]]); dreieck(v, i, [[x0, y1, z], [x0, y0, z], [x0, m, z + first]]); }
    }
    elemente.push({ k: dach.kennung, t: 'r', g: oben.kennung, v, i, form: { art: 'dach', x: l / 100, y: b / 100, z: z / 100, h: 0, first: first / 100, ...ort } });
  }
  return elemente;
}

/** Abstand zwischen zwei Gebäuden im Bild, in cm – angenommen. */
const ABSTAND = 600;
export function massenmodell(geschosse: MassenGeschoss[], bauteile: MassenBauteil[], anbauten: MassenAnbau[] = []): MassenNetz | null {
  const haeuser = [...new Set(geschosse.map((g) => g.haus ?? ''))]; if (haeuser.length < 2) return einHaus(geschosse, bauteile, anbauten);
  const von = new Map(geschosse.map((g) => [g.kennung, g.haus ?? ''])), wo = (b: MassenBauteil) => von.get(b.geschoss ?? '') ?? (b.haus !== undefined && haeuser.includes(b.haus) ? b.haus : haeuser[0]);
  const aus: MassenNetz = { elemente: [], geschosse: [] }; let rechts: number | null = null;
  for (const h of haeuser) {
    const n = einHaus(geschosse.filter((g) => (g.haus ?? '') === h), bauteile.filter((b) => wo(b) === h), anbauten.filter((a) => a.bauteile.some((b) => wo(b) === h))); if (!n) continue;
    const xs = n.elemente.flatMap((e) => e.v.filter((_, i) => i % 3 === 0)), links = xs.reduce((m, x) => Math.min(m, x), Infinity), dx: number = rechts === null ? 0 : rechts + ABSTAND - links; rechts = xs.reduce((m, x) => Math.max(m, x), -Infinity) + dx;
    aus.elemente.push(...(dx ? n.elemente.map((e) => ({ ...e, v: e.v.map((x, i) => (i % 3 ? x : x + dx)), form: { ...e.form, dx: (e.form.dx ?? 0) + dx / 100 } })) : n.elemente)); aus.geschosse.push(...n.geschosse);
  }
  return aus.elemente.length ? aus : null;
}
function einHaus(geschosse: MassenGeschoss[], bauteile: MassenBauteil[], anbauten: MassenAnbau[]): MassenNetz | null {
  const gs = geschosse.filter((g) => g.flaeche > 0 && g.hoehe > 0).sort((a, b) => a.ebene - b.ebene);
  if (!gs.length) return null;
  // das Erdgeschoss steht auf 0, Kellergeschosse darunter
  const elemente = stapel(gs, bauteile, { dx: 0, dy: 0, mass: (g) => rechteck(g.flaeche), unten: -gs.filter((g) => g.ebene < 0).reduce((s, g) => s + g.hoehe, 0) * 100 });
  const eg = gs.find((g) => g.ebene >= 0);
  if (eg) for (const [n, a] of anbauten.entries()) {
    const seine = gs.filter((g) => g.ebene >= 0 && a.bauteile.some((b) => b.art === 'aussenwand' && b.geschoss === g.kennung)), m = rechteck(a.grund), haus = rechteck(eg.flaeche), hinten = n % 2 === 0;
    if (!seine.length || seine[0] !== eg || !(a.grund > 0)) continue;   // er beginnt im Erdgeschoss
    // stehen auf einer Seite mehrere, reihen sie sich nebeneinander
    const dx = anbauten.slice(0, n).filter((_, i) => i % 2 === n % 2).reduce((s, x) => s + rechteck(x.grund).l + 100, 0);
    elemente.push(...stapel(seine, a.bauteile, { dx, dy: ((haus.b + m.b) / 2) * (hinten ? 1 : -1), offen: hinten ? 'vorn' : 'hinten', mass: () => m, unten: 0 }));
  }
  return { elemente, geschosse: gs.map((g) => ({ k: g.kennung, name: g.name, ebene: g.ebene })) };
}
