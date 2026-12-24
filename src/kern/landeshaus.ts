// Die Maße eines Hauses aus dem 3D-Gebäudemodell des Landes (LoD2, Geobasis NRW): Umriss, Außenwände, Dach. Ein Eingang ins Gebäudemodell
// (Plan-Dokument: „Adresse und Geodaten – Umriss, Höhe und Dachform des Hauses, B“). Der Umriss ist der des Liegenschaftskatasters, die Höhen
// sind laut Produktstandard der AdV auf etwa 1 m genau, die Dächer standardisierte Formen. Wände, die an ein Nachbarhaus grenzen, zählen nicht zur
// Fassade. Die Dachform folgt hier aus den Dachflächen selbst (Neigung und Richtung). Reine Rechnung.
import { flaechenVon, imVieleck, punkteVon, type CityJson } from './umgebung';

export interface LandesHaus {
  /** Umriss auf dem Gelände in m² und die Länge der Außenwände, die frei stehen, dazu die, die an Nachbarn grenzen (m) */ grundflaeche: number; umfang: number; amNachbarn: number;
  /** freie Außenwand bis zur Traufe und darüber (Giebel), mit Öffnungen, in m² */ fassade: number; giebel: number;
  /** ohne Überstand über den Umriss, in der Neigung gemessen */ dachflaeche: number;
  /** Höhe über dem tiefsten Punkt des Geländes am Haus (m) */ traufe: number; first: number;
  neigung: number | null; dachform: 'flach' | 'pult' | 'sattel' | 'walm' | null;
  teile: number; stand: string; /** Umrisse in UTM 32 */ umrisse: [number, number][][];
}
type P = [number, number, number];
const NAHE = 0.25, SCHRITT = 0.25;   // m: so nah liegen gemeinsame Wände zweier Häuser beieinander; Schrittweite entlang einer Wand

/** Fläche und Normale eines ebenen Vielecks (Newell). */
function flaeche(r: P[]): { m2: number; n: P } {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < r.length; i++) { const p = r[i]!, q = r[(i + 1) % r.length]!; x += (p[1] - q[1]) * (p[2] + q[2]); y += (p[2] - q[2]) * (p[0] + q[0]); z += (p[0] - q[0]) * (p[1] + q[1]); }
  const l = Math.hypot(x, y, z) || 1;
  return { m2: l / 2, n: [x / l, y / l, z / l] };
}
interface Wand { a: [number, number]; b: [number, number]; laenge: number; m2: number; oben: number[]; unten: number; hoehe: number }
/** Eine senkrechte Fläche als Strecke im Grundriss mit ihrer mittleren Höhe. */
function wandAus(r: P[], m2: number): Wand | null {
  let a = r[0]!, b = r[0]!, l = 0;
  for (const p of r) for (const q of r) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > l) { l = d; a = p; b = q; } }
  if (l < 0.05) return null;
  const unten = Math.min(...r.map((p) => p[2]));
  return { a: [a[0], a[1]], b: [b[0], b[1]], laenge: l, m2, unten, oben: r.map((p) => p[2]).filter((z) => z > unten + 0.5), hoehe: m2 / l };
}
/** Abstand eines Punkts von einer Wand – nur neben ihr, nicht über ihr Ende hinaus (die Wand des Nachbarn in derselben Flucht verdeckt nichts). */
function abstand(x: number, y: number, w: Wand): number {
  const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], t = ((x - w.a[0]) * dx + (y - w.a[1]) * dy) / (w.laenge * w.laenge);
  return t < 0 || t > 1 ? Infinity : Math.hypot(x - w.a[0] - t * dx, y - w.a[1] - t * dy);
}
/** Wie viel einer Wand an fremden Wänden liegt: Fläche und Länge – steht der Nachbar niedriger, ist sie darüber frei. */
function verdeckt(w: Wand, fremde: Wand[]): { m2: number; laenge: number } {
  const rx = (w.b[0] - w.a[0]) / w.laenge, ry = (w.b[1] - w.a[1]) / w.laenge;
  const nahe = fremde.filter((f) => Math.abs(rx * (f.b[1] - f.a[1]) - ry * (f.b[0] - f.a[0])) / f.laenge < 0.1);   // gleiche Richtung (bis etwa 6°)
  if (!nahe.length) return { m2: 0, laenge: 0 };
  const n = Math.max(1, Math.round(w.laenge / SCHRITT)), ds = w.laenge / n; let m2 = 0, laenge = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * ds, h = Math.max(0, ...nahe.filter((f) => abstand(w.a[0] + rx * s, w.a[1] + ry * s, f) < NAHE).map((f) => Math.min(w.hoehe, f.unten + f.hoehe - w.unten)));
    if (h > 0) { m2 += h * ds; laenge += ds; }
  }
  return { m2: Math.min(m2, w.m2), laenge };
}

/** Das Haus, auf dessen Umriss der Punkt liegt (UTM 32) – null, wenn dort keines steht. Geraten wird nicht: ein Haus daneben zählt nicht. */
export function hausAusLandesmodell(j: CityJson, punkt: { e: number; n: number }): LandesHaus | null {
  const pkt = punkteVon(j).map(([e, n, h]): P => [e - punkt.e, n - punkt.n, h]);
  // je Körper (Gebäude oder Gebäudeteil) Boden, Wände und Dach; Abschlussflächen zwischen Teilen zählen nicht
  const koerper = Object.entries(j.CityObjects).filter(([, o]) => o.geometry?.length).map(([id, o]) => {
    const boden: P[][] = [], waende: Wand[] = [], dach: { m2: number; n: P }[] = [];
    const f = o.geometry!.flatMap(flaechenVon).map(({ ring, art }) => ({ art, r: (ring.length > 1 && ring[0] === ring.at(-1) ? ring.slice(0, -1) : ring).map((x) => pkt[x]!) })).filter((x) => x.r.length > 2 && x.art !== 'ClosureSurface');
    const tief = Math.min(...f.flatMap((x) => x.r.map((p) => p[2])));
    for (const x of f) { const e = flaeche(x.r), steil = Math.abs(e.n[2]);
      if (x.art === 'GroundSurface' || (!x.art && steil > 0.99 && x.r.every((p) => p[2] - tief < 0.05))) boden.push(x.r);
      else if (steil < 0.1) { const w = wandAus(x.r, e.m2); if (w) waende.push(w); }
      else dach.push({ m2: e.m2, n: e.n[2] < 0 ? [-e.n[0], -e.n[1], -e.n[2]] : e.n }); }
    return { id, haus: o.parents?.[0] ?? id, boden, waende, dach, attribute: o.attributes ?? {} };
  });
  const trifft = koerper.filter((k) => k.boden.some((r) => imVieleck(0, 0, r.map((p) => [p[0], p[1]]))));
  if (!trifft.length) return null;
  const m2 = (r: P[]) => flaeche(r.map((p): P => [p[0], p[1], 0])).m2, haus = trifft[0]!.haus, teile = koerper.filter((k) => k.haus === haus);
  const grundflaeche = teile.reduce((s, k) => s + k.boden.reduce((x, r) => x + m2(r), 0), 0);
  const gelaende = Math.min(...teile.flatMap((k) => k.boden.flatMap((r) => r.map((p) => p[2])))), first = Math.max(...teile.flatMap((k) => k.waende.flatMap((w) => w.oben)), gelaende) - gelaende;
  let umfang = 0, amNachbarn = 0, fassade = 0, giebel = 0, traufe = 0, groesster = 0;
  for (const k of teile) {
    const oben = k.waende.flatMap((w) => w.oben); if (!oben.length) continue;
    const t = Math.min(...oben) - gelaende, fremde = koerper.filter((x) => x !== k).flatMap((x) => x.waende), eigene = new Set(teile.filter((x) => x !== k).flatMap((x) => x.waende));
    const gr = k.boden.reduce((x, r) => x + m2(r), 0); if (gr > groesster) { groesster = gr; traufe = t; }
    for (const w of k.waende) {
      const zu = verdeckt(w, fremde), frei = 1 - zu.m2 / w.m2, unterTraufe = Math.min(w.m2, w.laenge * Math.max(0, t + gelaende - w.unten));
      umfang += w.laenge - zu.laenge; amNachbarn += verdeckt(w, fremde.filter((x) => !eigene.has(x))).laenge;
      fassade += unterTraufe * frei; giebel += (w.m2 - unterTraufe) * frei;
    }
  }
  const dach = teile.flatMap((k) => k.dach), schraeg = dach.reduce((s, d) => s + d.m2, 0), projektion = dach.reduce((s, d) => s + d.m2 * d.n[2], 0);
  const steil = dach.filter((d) => d.n[2] < Math.cos((5 * Math.PI) / 180)), steilM2 = steil.reduce((s, d) => s + d.m2, 0), anteil = schraeg ? steilM2 / schraeg : 0;
  // Richtungen, in die das Dach fällt (gleiche Himmelsrichtung bis 20°) – mit mindestens 8 % der geneigten Fläche
  const richtungen: { w: number; m2: number }[] = [];
  for (const d of steil) { const w = (Math.atan2(d.n[0], d.n[1]) * 180) / Math.PI, da = richtungen.find((r) => Math.abs(((w - r.w + 540) % 360) - 180) < 20); if (da) da.m2 += d.m2; else richtungen.push({ w, m2: d.m2 }); }
  const haupt = richtungen.filter((r) => r.m2 >= 0.08 * steilM2), gegen = haupt.length === 2 && Math.abs(Math.abs(((haupt[0]!.w - haupt[1]!.w + 540) % 360) - 180) - 180) < 20;
  const dachform = !dach.length || (anteil > 0.1 && anteil < 0.9) ? null : anteil <= 0.1 ? 'flach' as const : haupt.length === 1 ? 'pult' as const : gegen ? 'sattel' as const : haupt.length === 4 ? 'walm' as const : null;
  const rund = (x: number, s = 1) => Math.round(x * 10 ** s) / 10 ** s;
  return { grundflaeche: rund(grundflaeche), umfang: rund(umfang), amNachbarn: rund(amNachbarn), fassade: rund(fassade), giebel: rund(giebel), dachflaeche: rund(schraeg * (projektion > grundflaeche ? grundflaeche / projektion : 1)),
    traufe: rund(traufe, 2), first: rund(Math.max(first, traufe), 2), neigung: anteil > 0.1 ? Math.round(steil.reduce((s, d) => s + (Math.acos(d.n[2]) * 180) / Math.PI * d.m2, 0) / steilM2) : null, dachform,
    teile: teile.length, stand: String(teile.map((k) => k.attribute.creationDate ?? '').find(Boolean) ?? '').slice(0, 10), umrisse: teile.flatMap((k) => k.boden.map((r) => r.map((p): [number, number] => [rund(p[0] + punkt.e, 2), rund(p[1] + punkt.n, 2)]))) };
}
