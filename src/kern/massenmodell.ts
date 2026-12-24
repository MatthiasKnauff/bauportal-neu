// 3D ohne Plan (Wunsch 05.12.2026): ein Gebäudemodell aus dem Assistenten oder dem Baukasten hat keine Geometrie – nur Geschosse
// (Ebene, Höhe, Brutto-Grundfläche) und Bauteile mit Mengen. Daraus entsteht ein Massenmodell wie beim Schätzen angenommen:
// je Geschoss ein Rechteck im Seitenverhältnis 1,5 : 1 (module/gebaeudemodell/schaetzung.ts), übereinander gestapelt, mit Decken,
// Bodenplatte und Dach – geneigt, wenn die Dachfläche größer ist als die Grundfläche (Neigung aus dem Verhältnis), sonst flach.
// Jedes Teil trägt die Kennung seines Bauteils, so lässt es sich anklicken. Reine Rechnung; Maße in cm, z nach oben (wie das Netz aus dem IFC).

export interface MassenGeschoss { kennung: string; name: string; ebene: number; hoehe: number; flaeche: number }
export interface MassenBauteil { kennung: string; art: string; geschoss: string | null /* Kennung des Geschosses */; menge: number; /** Dach: Ist der Überstand in der Menge enthalten? Ohne Angabe ja (10 %), wie im Plan */ ohneUeberstand?: boolean }
export interface MassenNetz {
  elemente: { k: string; t: string; g: string; v: number[]; i: number[] }[];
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

export function massenmodell(geschosse: MassenGeschoss[], bauteile: MassenBauteil[]): MassenNetz | null {
  const gs = geschosse.filter((g) => g.flaeche > 0 && g.hoehe > 0).sort((a, b) => a.ebene - b.ebene);
  if (!gs.length) return null;
  const teil = (art: string, g: string | null) => bauteile.find((b) => b.art === art && b.geschoss === g)?.kennung ?? '';
  const elemente: MassenNetz['elemente'] = [];
  // Unterkante: das Erdgeschoss steht auf 0, Kellergeschosse darunter
  let z = -gs.filter((g) => g.ebene < 0).reduce((s, g) => s + g.hoehe, 0) * 100;
  const mass = (g: MassenGeschoss) => { const b = Math.sqrt(g.flaeche / SEITEN) * 100; return { l: b * SEITEN, b }; };
  for (const g of gs) {
    const { l, b } = mass(g), x0 = -l / 2, x1 = l / 2, y0 = -b / 2, y1 = b / 2, z0 = z, z1 = z + g.hoehe * 100;
    const v: number[] = [], i: number[] = [];
    viereck(v, i, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
    viereck(v, i, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
    viereck(v, i, [[x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1]]);
    viereck(v, i, [[x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1]]);
    elemente.push({ k: teil('aussenwand', g.kennung), t: 'w', g: g.kennung, v, i });
    if (g === gs[0]) {   // unten: die Bodenplatte
      const bv: number[] = [], bi: number[] = [];
      viereck(bv, bi, [[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]]);
      elemente.push({ k: teil('bodenplatte', g.kennung) || teil('bodenplatte', null), t: 's', g: g.kennung, v: bv, i: bi });
    }
    const decke = teil('decke', g.kennung);
    if (decke) { const dv: number[] = [], di: number[] = []; viereck(dv, di, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]); elemente.push({ k: decke, t: 's', g: g.kennung, v: dv, i: di }); }
    z = z1;
  }
  // Dach über dem obersten Geschoss: Satteldach mit dem First über der Länge, die Neigung aus Dachfläche ÷ Grundfläche (enthaltener Überstand 10 %)
  const oben = gs[gs.length - 1]!, dach = bauteile.find((x) => x.art === 'dach'), { l, b } = mass(oben);
  if (dach) {
    const v: number[] = [], i: number[] = [], x0 = -l / 2, x1 = l / 2, y0 = -b / 2, y1 = b / 2;
    const verhaeltnis = dach.menge / (oben.flaeche * (dach.ohneUeberstand ? 1 : 1.1)), winkel = verhaeltnis > 1.02 ? Math.acos(Math.min(1, 1 / verhaeltnis)) : 0;
    const first = winkel ? Math.tan(winkel) * (b / 2) : 0;
    if (!first) viereck(v, i, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]);
    else {
      viereck(v, i, [[x0, y0, z], [x1, y0, z], [x1, 0, z + first], [x0, 0, z + first]]);
      viereck(v, i, [[x1, y1, z], [x0, y1, z], [x0, 0, z + first], [x1, 0, z + first]]);
      dreieck(v, i, [[x1, y0, z], [x1, y1, z], [x1, 0, z + first]]);
      dreieck(v, i, [[x0, y1, z], [x0, y0, z], [x0, 0, z + first]]);
    }
    elemente.push({ k: dach.kennung, t: 'r', g: oben.kennung, v, i });
  }
  return { elemente, geschosse: gs.map((g) => ({ k: g.kennung, name: g.name, ebene: g.ebene })) };
}
