// Die Maße eines Hauses aus dem 3D-Gebäudemodell des Landes (LoD2, CityJSON) – an erfundenen Häusern, deren Maße von Hand nachgerechnet sind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hausAusLandesmodell } from '../src/kern/landeshaus';
import { geoAusUtm32, type CityJson } from '../src/kern/umgebung';

const mitte = { e: 362000, n: 5702000 }, art = (t: string) => ({ GroundSurface: 0, RoofSurface: 1, WallSurface: 2 })[t]!;
/** Baut CityJSON aus Körpern mit Punkten in Metern um die Mitte. */
function modell() {
  const j: CityJson = { vertices: [], CityObjects: {} };
  const koerper = (id: string, punkte: [number, number, number][], flaechen: [string, number[]][], mehr = {}) => {
    const ab = j.vertices.length; for (const [x, y, z] of punkte) { const g = geoAusUtm32(mitte.e + x, mitte.n + y); j.vertices.push([g.lon, g.lat, z]); }
    j.CityObjects[id] = { type: 'Building', ...mehr, geometry: [{ type: 'Solid', boundaries: [flaechen.map(([, f]) => [f.map((i) => i + ab)])], semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'RoofSurface' }, { type: 'WallSurface' }], values: [flaechen.map(([t]) => art(t))] } }] };
  };
  // Satteldach: First in x-Richtung über der Mitte, Traufe 6 m, First 10 m über dem Gelände (50 m ü. NHN)
  const sattel = (id: string, x: number, y: number, l: number, b: number, mehr = {}) => koerper(id, [[x, y, 50], [x + l, y, 50], [x + l, y + b, 50], [x, y + b, 50], [x, y, 56], [x + l, y, 56], [x + l, y + b, 56], [x, y + b, 56], [x, y + b / 2, 60], [x + l, y + b / 2, 60]],
    [['GroundSurface', [0, 3, 2, 1]], ['WallSurface', [0, 1, 5, 4]], ['WallSurface', [1, 2, 6, 9, 5]], ['WallSurface', [2, 3, 7, 6]], ['WallSurface', [3, 0, 4, 8, 7]], ['RoofSurface', [4, 5, 9, 8]], ['RoofSurface', [6, 7, 8, 9]]], mehr);
  const kiste = (id: string, x: number, y: number, l: number, b: number, h: number, mehr = {}) => koerper(id, [[x, y, 50], [x + l, y, 50], [x + l, y + b, 50], [x, y + b, 50], [x, y, 50 + h], [x + l, y, 50 + h], [x + l, y + b, 50 + h], [x, y + b, 50 + h]],
    [['GroundSurface', [0, 3, 2, 1]], ['WallSurface', [0, 1, 5, 4]], ['WallSurface', [1, 2, 6, 5]], ['WallSurface', [2, 3, 7, 6]], ['WallSurface', [3, 0, 4, 7]], ['RoofSurface', [4, 5, 6, 7]]], mehr);
  return { j, sattel, kiste };
}

test('Haus mit Satteldach: Umriss, Fassade bis zur Traufe, Giebel, Dachfläche, Neigung und Dachform', () => {
  const m = modell(); m.sattel('h', -6, -4, 12, 8, { attributes: { creationDate: '2025-03-14' } }); m.kiste('weit', 30, 0, 10, 10, 9);
  const h = hausAusLandesmodell(m.j, mitte)!;
  assert.deepEqual([h.grundflaeche, h.umfang, h.amNachbarn, h.fassade, h.giebel, h.traufe, h.first], [96, 40, 0, 240, 32, 6, 10]);
  assert.deepEqual([h.dachflaeche, h.neigung, h.dachform, h.teile, h.stand], [135.8, 45, 'sattel', 1, '2025-03-14']);   // 2 × 12 m × 5,657 m
  assert.equal(h.umrisse[0]!.length, 4);
});
test('Haus in der Reihe: Wände am Nachbarn zählen nicht zur Fassade; steht der Nachbar niedriger, ist die Wand darüber frei', () => {
  const m = modell(); m.sattel('h', -6, -4, 12, 8); m.sattel('gleich', 6, -4, 12, 8); m.kiste('niedrig', -16, -4, 10, 8, 3);
  const h = hausAusLandesmodell(m.j, mitte)!;
  assert.deepEqual([h.grundflaeche, h.umfang, h.amNachbarn], [96, 24, 16]);
  // rechts ganz verdeckt (48 m² und der Giebel), links 3 m hoch (24 m² von 64 m², anteilig auf Wand und Giebel)
  assert.deepEqual([h.fassade, h.giebel], [174, 10]);
});
test('Zwei Gebäudeteile: der Umriss ist die Summe, die Wand zwischen ihnen zählt nicht; flaches und geneigtes Dach zusammen haben keine einheitliche Form', () => {
  const m = modell(); m.j.CityObjects.haus = { type: 'Building' };
  m.sattel('a', -6, -4, 12, 8, { parents: ['haus'] }); m.kiste('b', 6, -4, 6, 8, 6, { parents: ['haus'] });
  const h = hausAusLandesmodell(m.j, mitte)!;
  assert.deepEqual([h.teile, h.grundflaeche, h.umfang, h.amNachbarn, h.dachform], [2, 144, 52, 0, null]);
  assert.equal(h.traufe, 6);
});
test('Flachdach; ohne Haus an der Stelle wird nichts geraten', () => {
  const m = modell(); m.kiste('h', -5, -5, 10, 10, 9);
  const h = hausAusLandesmodell(m.j, mitte)!;
  assert.deepEqual([h.dachform, h.neigung, h.dachflaeche, h.fassade, h.giebel, h.traufe, h.first], ['flach', null, 100, 360, 0, 9, 9]);
  assert.equal(hausAusLandesmodell(m.j, { e: mitte.e + 8, n: mitte.n }), null);
});
