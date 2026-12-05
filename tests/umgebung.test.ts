// 3D-Umgebung: UTM-Umrechnung, Dreiecke der Nachbarhäuser aus LoD2 (CityJSON) und ihre Lage im Modell.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dreiecke, geoAusUtm32, umgebungAus } from '../src/kern/umgebung';
import { utm32 } from '../src/kern/kataster';

test('UTM 32 → Breite/Länge: zurück auf den Zentimeter', () => {
  const g = geoAusUtm32(362000, 5702000), u = utm32(g.lat, g.lon);
  assert.ok(Math.abs(u.e - 362000) < 0.01 && Math.abs(u.n - 5702000) < 0.01);
});

test('Dreiecke: Rechteck 2, L-Form (nicht konvex) 4, Fläche bleibt erhalten', () => {
  assert.equal(dreiecke([[0, 0, 0], [4, 0, 0], [4, 2, 0], [0, 2, 0]]).length / 3, 2);
  const l: [number, number, number][] = [[0, 0, 0], [4, 0, 0], [4, 1, 0], [1, 1, 0], [1, 3, 0], [0, 3, 0]];
  const d = dreiecke(l), fl = (a: number[], b: number[], c: number[]) => Math.abs((b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!)) / 2;
  let s = 0; for (let i = 0; i < d.length; i += 3) s += fl(l[d[i]!]!, l[d[i + 1]!]!, l[d[i + 2]!]!);
  assert.equal(d.length / 3, 4); assert.equal(s, 6);
});

test('Umgebung aus CityJSON: Nachbar als Dreiecke in cm um die Baustelle, das Haus auf dem Punkt fehlt samt Teilen', () => {
  const mitte = { e: 362000, n: 5702000 };
  // Würfel (10 m, 8 m hoch) mit Grundfläche um (dx, dy) in Metern von der Baustelle
  const verts: number[][] = [], kiste = (dx: number, dy: number) => {
    const o = verts.length;
    for (const z of [50, 58]) for (const [x, y] of [[0, 0], [10, 0], [10, 10], [0, 10]] as [number, number][]) { const g = geoAusUtm32(mitte.e + dx + x, mitte.n + dy + y); verts.push([g.lon, g.lat, z]); }
    const f = (...k: number[]) => [k.map((x) => x + o)];
    return { type: 'Solid', boundaries: [[f(0, 3, 2, 1), f(4, 5, 6, 7), f(0, 1, 5, 4), f(1, 2, 6, 5), f(2, 3, 7, 6), f(3, 0, 4, 7)]],
      semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }, { type: 'WallSurface' }], values: [[0, 1, 2, 2, 2, 2]] } };
  };
  const j = { vertices: [] as number[][], CityObjects: {
    nachbar: { type: 'Building', geometry: [kiste(20, 0)] },
    haus: { type: 'Building', children: ['teil'] }, teil: { type: 'BuildingPart', parents: ['haus'], geometry: [kiste(-5, -5)] } } };
  j.vertices = verts;
  const u = umgebungAus(j as never, mitte, 50);
  assert.deepEqual(u.map((x) => x.k), ['lod2:nachbar'], 'nur der Nachbar – das Haus auf dem Punkt fehlt');
  assert.equal(u[0]!.i.length / 3, 12, '6 Flächen à 2 Dreiecke');
  const xs = u[0]!.v.filter((_, i) => i % 3 === 0), zs = u[0]!.v.filter((_, i) => i % 3 === 2);
  assert.ok(Math.abs(Math.min(...xs) - 2000) < 2 && Math.abs(Math.max(...xs) - 3000) < 2, 'x in cm ab der Baustelle');
  assert.deepEqual([Math.min(...zs), Math.max(...zs)], [0, 800], 'Höhe über dem Gelände an der Baustelle');
});

test('Umgebung in Modellachsen: ohne Angaben Mitte auf dem Punkt, mit Nordrichtung gedreht, mit Kartenumrechnung genau', async () => {
  const { inModell } = await import('../src/kern/umgebung');
  const t = [{ k: 'x', t: 'u' as const, g: '' as const, v: [1000, 0, 300], i: [] }];   // 10 m östlich, 3 m hoch
  const umriss = { mx: 500, my: 400, z0: -20 };
  assert.deepEqual(inModell(t, { e: 362000, n: 5702000 }, 80, {}, umriss)[0]!.v, [1500, 400, 280], 'Norden = y: Osten = x');
  assert.deepEqual(inModell(t, { e: 362000, n: 5702000 }, 80, { nord: [1, 0] }, umriss)[0]!.v, [500, -600, 280], 'Norden = x: Osten = −y');
  const karte = { e: 361990, n: 5702000, h: 79, a: 0, b: 1, s: 1 };   // Ursprung 10 m westlich, Modell-x zeigt nach Norden, 1 m tiefer
  assert.deepEqual(inModell(t, { e: 362000, n: 5702000 }, 80, { karte }, umriss)[0]!.v, [0, -2000, 400], 'Karte: 20 m östlich des Ursprungs = −y');
});

test('Gebäudehöhen für die Karte: Grundfläche in UTM, Höhe vom Boden bis First – auch ohne Angabe der Flächenart', async () => {
  const { hoehenAus } = await import('../src/kern/umgebung');
  const v: number[][] = []; for (const z of [80, 88]) for (const [x, y] of [[0, 0], [1.4e-4, 0], [1.4e-4, 9e-5], [0, 9e-5]] as const) v.push([7.0116 + x, 51.4556 + y, z]);
  const f = (...k: number[]) => [k];
  const h = hoehenAus({ vertices: v, CityObjects: { n: { type: 'Building', geometry: [{ type: 'Solid', boundaries: [[f(0, 3, 2, 1), f(4, 5, 6, 7), f(0, 1, 5, 4), f(1, 2, 6, 5), f(2, 3, 7, 6), f(3, 0, 4, 7)]] }] } } });
  assert.equal(h.length, 1);
  assert.equal(h[0]!.hoehe, 8);
  assert.equal(h[0]!.ring.length, 4);
  assert.ok(h[0]!.ring.every(([e, n]) => e > 350000 && e < 370000 && n > 5690000 && n < 5710000), 'UTM 32');
});
