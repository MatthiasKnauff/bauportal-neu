// Umgebung im 3D-Modell (Entscheidung 04.12.2026: LoD2 als graue Nachbarn): die Gebäude von Geobasis NRW (3D-Gebäudemodell LoD2, CityJSON
// aus der OGC-API) rund um die Baustelle als Dreiecke in cm, bezogen auf den Punkt der Baustelle (x Ost, y Nord, z oben, 0 = Gelände an der
// Baustelle) – im selben Format wie das Netz eines Plans (ui/baukasten/ansicht3d). Das Gebäude, auf dessen Grundfläche der Punkt liegt, fehlt:
// das ist der Bestand bzw. der Platz des geplanten Hauses. Reine Rechnung – im Browser, auf dem Server und in den Tests gleich.
import { utm32 } from './kataster';

/** UTM 32 → Breite/Länge (WGS 84) – umgekehrt zu utm32, durch Nachrechnen bis auf Millimeter. */
export function geoAusUtm32(e: number, n: number): { lat: number; lon: number } {
  let lat = 51 + (n - 5650000) / 111320, lon = 9 + (e - 500000) / (111320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i < 6; i++) {
    const p = utm32(lat, lon);
    lat += (n - p.n) / 111320;
    lon += (e - p.e) / (111320 * Math.cos((lat * Math.PI) / 180));
  }
  return { lat, lon };
}

export interface UmgebungsTeil { k: string; t: 'u'; g: ''; v: number[]; i: number[] }
type Punkt3 = [number, number, number];

/** Ein ebenes Vieleck in Dreiecke zerlegen (Ohrenschneiden in der Ebene, in die es am wenigsten verkürzt) – Indizes in die Punktliste. */
export function dreiecke(p: Punkt3[]): number[] {
  if (p.length < 3) return [];
  // Normale nach Newell: welche Achse fällt weg
  let nx = 0, ny = 0, nz = 0;
  for (let a = 0; a < p.length; a++) { const q = p[a]!, r = p[(a + 1) % p.length]!; nx += (q[1] - r[1]) * (q[2] + r[2]); ny += (q[2] - r[2]) * (q[0] + r[0]); nz += (q[0] - r[0]) * (q[1] + r[1]); }
  const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
  const [u, w, s] = az >= ax && az >= ay ? [0, 1, Math.sign(nz)] : ax >= ay ? [1, 2, Math.sign(nx)] : [2, 0, Math.sign(ny)];
  const xy = p.map((q) => [q[u]!, q[w]!] as const);
  const flaeche = (a: number, b: number, c: number) => ((xy[b]![0] - xy[a]![0]) * (xy[c]![1] - xy[a]![1]) - (xy[b]![1] - xy[a]![1]) * (xy[c]![0] - xy[a]![0])) * (s || 1);
  const drin = (q: number, a: number, b: number, c: number) => flaeche(a, b, q) >= 0 && flaeche(b, c, q) >= 0 && flaeche(c, a, q) >= 0;
  const rest = p.map((_, i) => i), aus: number[] = [];
  let schutz = p.length * p.length;
  while (rest.length > 3 && schutz-- > 0) {
    let geschnitten = false;
    for (let j = 0; j < rest.length; j++) {
      const a = rest[(j + rest.length - 1) % rest.length]!, b = rest[j]!, c = rest[(j + 1) % rest.length]!;
      if (flaeche(a, b, c) <= 0) continue;   // nicht konvex
      if (rest.some((q) => q !== a && q !== b && q !== c && drin(q, a, b, c))) continue;
      aus.push(a, b, c); rest.splice(j, 1); geschnitten = true; break;
    }
    if (!geschnitten) break;   // entartet (doppelte Punkte, Kollinearität): den Rest als Fächer
  }
  for (let j = 1; j + 1 < rest.length; j++) aus.push(rest[0]!, rest[j]!, rest[j + 1]!);
  return aus;
}

const imVieleck = (x: number, y: number, ring: [number, number][]) => {
  let drin = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const [xa, ya] = ring[a]!, [xb, yb] = ring[b]!;
    if ((ya > y) !== (yb > y) && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) drin = !drin;
  }
  return drin;
};

interface CityJson {
  transform?: { scale: number[]; translate: number[] };
  vertices: number[][];
  CityObjects: Record<string, { type: string; parents?: string[]; geometry?: { type: string; boundaries: unknown; semantics?: { surfaces: { type: string }[]; values: unknown } }[] }>;
}

/** CityJSON (Punkte in Länge/Breite/Höhe, CRS84h) → Teile der Umgebung um mitte (UTM 32), Höhen bezogen auf boden (m ü. NHN). */
export function umgebungAus(j: CityJson, mitte: { e: number; n: number }, boden: number): UmgebungsTeil[] {
  const t = j.transform ?? { scale: [1, 1, 1], translate: [0, 0, 0] };
  const pkt: Punkt3[] = j.vertices.map((v) => {
    const lon = v[0]! * t.scale[0]! + t.translate[0]!, lat = v[1]! * t.scale[1]! + t.translate[1]!, h = v[2]! * t.scale[2]! + t.translate[2]!;
    const u = utm32(lat, lon);
    return [Math.round((u.e - mitte.e) * 100), Math.round((u.n - mitte.n) * 100), Math.round((h - boden) * 100)];
  });
  // Flächen eines Körpers (Solid: Hülle → Flächen → Ringe; MultiSurface/CompositeSurface: Flächen → Ringe) – nur der äußere Ring
  const flaechenVon = (g: { type: string; boundaries: unknown }): number[][] => {
    const b = g.boundaries as unknown[];
    if (g.type === 'Solid') return (b as number[][][][]).flatMap((h) => h.map((f) => f[0]!));
    if (g.type === 'MultiSolid' || g.type === 'CompositeSolid') return (b as number[][][][][]).flatMap((s) => s.flatMap((h) => h.map((f) => f[0]!)));
    return (b as number[][][]).map((f) => f[0]!);
  };
  // Grundflächen: liegt der Punkt der Baustelle darin, fehlt das ganze Gebäude (samt seiner Teile)
  const objekte = Object.entries(j.CityObjects);
  const weg = new Set<string>();
  for (const [id, o] of objekte) for (const g of o.geometry ?? []) {
    const f = flaechenVon(g), werte = g.semantics?.values as unknown;
    const art = (i: number) => {
      const v = Array.isArray(werte) ? (Array.isArray(werte[0]) ? (werte[0] as (number | null)[])[i] : (werte as (number | null)[])[i]) : null;
      return v == null ? '' : g.semantics!.surfaces[v]?.type ?? '';
    };
    const boden2d = f.filter((_, i) => art(i) === 'GroundSurface');
    const ringe = boden2d.length ? boden2d : f;   // ohne Angabe: jede Fläche als Grundriss prüfen
    if (ringe.some((r) => imVieleck(0, 0, r.map((x) => [pkt[x]![0], pkt[x]![1]] as [number, number])))) { weg.add(id); for (const e of o.parents ?? []) weg.add(e); }
  }
  for (const [id, o] of objekte) if (o.parents?.some((e) => weg.has(e))) weg.add(id);
  const aus: UmgebungsTeil[] = [];
  for (const [id, o] of objekte) {
    if (weg.has(id) || !o.geometry?.length) continue;
    const v: number[] = [], i: number[] = [], neu = new Map<number, number>();
    const nr = (x: number) => { let k = neu.get(x); if (k === undefined) { k = v.length / 3; neu.set(x, k); v.push(...pkt[x]!); } return k; };
    for (const g of o.geometry) for (const ring of flaechenVon(g)) {
      const r = ring.length > 1 && ring[0] === ring[ring.length - 1] ? ring.slice(0, -1) : ring;
      const d = dreiecke(r.map((x) => pkt[x]!));
      for (const x of d) i.push(nr(r[x]!));
    }
    if (i.length) aus.push({ k: `lod2:${id}`, t: 'u', g: '', v, i });
  }
  return aus;
}

/** Wo das Modell steht – aus dem Netz des Plans (IFC-Dienst): Nordrichtung in Modellachsen und, wenn georeferenziert, die Kartenumrechnung
 *  (Ursprung in UTM 32, Richtung der Modell-x-Achse im Kartennetz a/b, Maßstab). */
export interface ModellLage { nord?: [number, number]; karte?: { e: number; n: number; h: number; a: number; b: number; s: number } }
/** Umriss des Modells in cm (Modellachsen, z oben): Mitte im Grundriss und Unterkante. */
export interface ModellUmriss { mx: number; my: number; z0: number }

/** Die Umgebung (cm um den Punkt der Baustelle, Höhe über boden) in die Achsen des Modells (cm, z oben): mit Kartenumrechnung genau, sonst
 *  steht die Mitte des Grundrisses auf dem Punkt, die Unterkante auf dem Gelände, gedreht nach der Nordrichtung (ohne Angabe: Norden = y). */
export function inModell(teile: UmgebungsTeil[], punkt: { e: number; n: number }, boden: number, lage: ModellLage, umriss: ModellUmriss): UmgebungsTeil[] {
  const k = lage.karte;
  const [nx, ny] = (() => { const [x, y] = lage.nord ?? [0, 1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; })();
  const um = (x: number, y: number, z: number): [number, number, number] => {
    if (k) {
      const dx = (punkt.e + x / 100 - k.e) / k.s, dy = (punkt.n + y / 100 - k.n) / k.s;
      return [Math.round((k.a * dx + k.b * dy) * 100), Math.round((-k.b * dx + k.a * dy) * 100), Math.round(((boden + z / 100 - k.h) / k.s) * 100)];
    }
    // Ost = Nord um 90° im Uhrzeigersinn: (ny, −nx)
    return [Math.round(umriss.mx + x * ny + y * nx), Math.round(umriss.my - x * nx + y * ny), Math.round(umriss.z0 + z)];
  };
  return teile.map((t) => {
    const v: number[] = [];
    for (let i = 0; i < t.v.length; i += 3) v.push(...um(t.v[i]!, t.v[i + 1]!, t.v[i + 2]!));
    return { ...t, v };
  });
}

/** Gebäudehöhen für die Karte (Wunsch 05.12.2026: die Nachbarn aus dem 3D-Gebäudemodell auch in der App „Karte“): je Gebäude bzw.
 *  Gebäudeteil die Grundfläche in UTM 32 (m) und die Höhe vom tiefsten Punkt der Grundfläche bis zum höchsten Punkt (First). */
export interface GebaeudeHoehe { k: string; ring: [number, number][]; hoehe: number }
export function hoehenAus(j: CityJson): GebaeudeHoehe[] {
  const t = j.transform ?? { scale: [1, 1, 1], translate: [0, 0, 0] };
  const pkt = j.vertices.map((v) => { const u = utm32(v[1]! * t.scale[1]! + t.translate[1]!, v[0]! * t.scale[0]! + t.translate[0]!);
    return [Math.round(u.e * 100) / 100, Math.round(u.n * 100) / 100, v[2]! * t.scale[2]! + t.translate[2]!] as Punkt3; });
  const aus: GebaeudeHoehe[] = [];
  for (const [id, o] of Object.entries(j.CityObjects)) for (const g of o.geometry ?? []) {
    const b = g.boundaries as unknown[];
    const f: number[][] = g.type === 'Solid' ? (b as number[][][][]).flatMap((h) => h.map((x) => x[0]!)) : g.type === 'MultiSolid' || g.type === 'CompositeSolid'
      ? (b as number[][][][][]).flatMap((s) => s.flatMap((h) => h.map((x) => x[0]!))) : (b as number[][][]).map((x) => x[0]!);
    const werte = g.semantics?.values as unknown;
    const art = (i: number) => { const v = Array.isArray(werte) ? (Array.isArray(werte[0]) ? (werte[0] as (number | null)[])[i] : (werte as (number | null)[])[i]) : null; return v == null ? '' : g.semantics!.surfaces[v]?.type ?? ''; };
    // Grundfläche: laut Angabe (GroundSurface), sonst die Flächen ganz unten
    const z0 = Math.min(...f.flat().map((x) => pkt[x]![2])), sem = f.filter((_, i) => art(i) === 'GroundSurface');
    const boden = sem.length ? sem : f.filter((r) => r.every((x) => pkt[x]![2] - z0 < 0.05));
    if (!boden.length) continue;
    const alle = f.flat(), oben = Math.max(...alle.map((x) => pkt[x]![2])), unten = Math.min(...boden.flat().map((x) => pkt[x]![2]));
    boden.forEach((r, n) => aus.push({ k: `${id}:${n}`, ring: r.map((x) => [pkt[x]![0], pkt[x]![1]] as [number, number]), hoehe: Math.round((oben - unten) * 10) / 10 }));
  }
  return aus;
}
