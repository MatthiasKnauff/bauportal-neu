import { test } from 'node:test';
import assert from 'node:assert/strict';
import { massenmodell } from '../src/kern/massenmodell';

test('Massenmodell aus dem Assistenten: Geschosse gestapelt, Keller darunter, Satteldach aus der Dachfläche', () => {
  const gs = [{ kennung: 'EG', name: 'EG', ebene: 0, hoehe: 3, flaeche: 150 }, { kennung: 'OG', name: 'OG', ebene: 1, hoehe: 3, flaeche: 150 }, { kennung: 'KG', name: 'KG', ebene: -1, hoehe: 2.5, flaeche: 150 }];
  const dachflaeche = (150 * 1.1) / Math.cos((35 * Math.PI) / 180);
  const n = massenmodell(gs, [{ kennung: 'w0', art: 'aussenwand', geschoss: 'EG', menge: 100 }, { kennung: 'd', art: 'dach', geschoss: null, menge: dachflaeche }, { kennung: 'b', art: 'bodenplatte', geschoss: 'KG', menge: 150 }])!;
  assert.deepEqual(n.geschosse.map((g) => g.k), ['KG', 'EG', 'OG']);
  const zs = (k: string) => { const e = n.elemente.find((x) => x.k === k)!; const z = e.v.filter((_, i) => i % 3 === 2); return [Math.min(...z), Math.max(...z)]; };
  assert.deepEqual(zs('w0').map(Math.round), [0, 300], 'EG von 0 bis 3 m');
  assert.equal(Math.round(zs('b')[0]!), -250, 'Bodenplatte unter dem Keller');
  const [dz0, dz1] = zs('d'); assert.equal(Math.round(dz0!), 600, 'Dach auf dem OG');
  const b = Math.sqrt(150 / 1.5) * 100; assert.ok(Math.abs(dz1! - dz0! - Math.tan((35 * Math.PI) / 180) * b / 2) < 1, 'First aus 35° Neigung');
  for (const e of n.elemente) assert.equal(e.i.length % 3, 0);
});

test('Massenmodell: ohne Geschoss mit Fläche nichts; flaches Dach', () => {
  assert.equal(massenmodell([{ kennung: 'EG', name: 'EG', ebene: 0, hoehe: 3, flaeche: 0 }], []), null);
  const n = massenmodell([{ kennung: 'EG', name: 'EG', ebene: 0, hoehe: 3, flaeche: 100 }], [{ kennung: 'd', art: 'dach', geschoss: null, menge: 105 }])!;
  const d = n.elemente.find((x) => x.k === 'd')!; assert.ok(d.v.filter((_, i) => i % 3 === 2).every((z) => Math.round(z) === 300));
});

test('Massenmodell mit Anbau (25.12.2026): Er steht mit einer Längsseite am Haus und hat dort keine Wand, seine Bauteile sind eigene Teile; ein zweiter kommt auf die andere Seite', () => {
  const gs = [{ kennung: 'EG', name: 'EG', ebene: 0, hoehe: 3, flaeche: 150 }, { kennung: 'KG', name: 'KG', ebene: -1, hoehe: 2.5, flaeche: 150 }, { kennung: 'OG', name: 'OG', ebene: 1, hoehe: 3, flaeche: 150 }];
  const anbau = (n: string, geschosse = ['EG']) => ({ grund: 24, bauteile: [...geschosse.map((g) => ({ kennung: `w${n}${g}`, art: 'aussenwand', geschoss: g, menge: 30 })), { kennung: `p${n}`, art: 'bodenplatte', geschoss: 'EG', menge: 24 }, { kennung: `d${n}`, art: 'dach', geschoss: 'EG', menge: 24, ohneUeberstand: true }] });
  const n = massenmodell(gs, [{ kennung: 'w0', art: 'aussenwand', geschoss: 'EG', menge: 100 }], [anbau('A'), anbau('B')])!, e = (k: string) => n.elemente.find((x) => x.k === k)!;
  const spanne = (k: string, a: number) => { const v = e(k).v.filter((_, i) => i % 3 === a); return [Math.round(Math.min(...v)) + 0, Math.round(Math.max(...v)) + 0]; };
  // das Haus ist 15 × 10 m, der Anbau 6 × 4 m: hinten von 5 bis 9 m, vorn von −9 bis −5 m; er steht auf dem Boden, nicht im Keller
  assert.deepEqual([spanne('w0', 1), spanne('wAEG', 0), spanne('wAEG', 1), spanne('wAEG', 2), spanne('dA', 1), spanne('dA', 2), spanne('wBEG', 1)], [[-500, 500], [-300, 300], [500, 900], [0, 300], [500, 900], [300, 300], [-900, -500]]);
  assert.deepEqual([e('w0').i.length / 6, e('wAEG').i.length / 6, e('wAEG').form.offen, e('wBEG').form.offen, e('wAEG').form.dy, e('pA').form.art], [4, 3, 'vorn', 'hinten', 7, 'platte']);
  // zwei Geschosse hoch; ohne Grundfläche oder ohne Wand im Erdgeschoss wird kein Körper geraten
  assert.deepEqual(['wAEG', 'wAOG'].map((k) => Math.round(Math.max(...massenmodell(gs, [], [anbau('A', ['EG', 'OG'])])!.elemente.find((x) => x.k === k)!.v.filter((_, i) => i % 3 === 2)))), [300, 600]);
  for (const a of [{ ...anbau('A'), grund: 0 }, anbau('A', ['OG'])]) assert.equal(massenmodell(gs, [], [a])!.elemente.length, massenmodell(gs, [])!.elemente.length);
});

test('Massenmodell: Ein ausgebautes Dachgeschoss steckt im Dach – so breit wie das Geschoss darunter, mit Giebeln und Drempel; ein Staffelgeschoss unter flachem Dach bleibt ein Kasten', () => {
  const gs = [{ kennung: 'EG', name: 'EG', ebene: 0, hoehe: 3, flaeche: 150 }, { kennung: 'DG', name: 'Dachgeschoss', ebene: 1, hoehe: 2.6, flaeche: 112 }], b = 1000, l = 1500, first = Math.tan(Math.PI / 4) * b / 2;
  const mit = (dach: number, wand: number) => massenmodell(gs, [{ kennung: 'e', art: 'aussenwand', geschoss: 'EG', menge: 120 }, { kennung: 'g', art: 'aussenwand', geschoss: 'DG', menge: wand }, { kennung: 'd', art: 'dach', geschoss: 'DG', menge: dach, ohneUeberstand: true }])!;
  const spanne = (n: ReturnType<typeof mit>, k: string, a: number) => { const v = n.elemente.find((x) => x.k === k)!.v.filter((_, i) => i % 3 === a); return [Math.round(Math.min(...v)) + 0, Math.round(Math.max(...v)) + 0]; };
  // 45°, 1 m Drempel: Giebel 5 × 10 m (beide zusammen) und 50 m Umfang × 1 m
  const n = mit(150 * Math.SQRT2, (first * b) / 10000 + 2 * (l + b) / 100), g = n.elemente.find((x) => x.k === 'g')!;
  assert.deepEqual([spanne(n, 'g', 0), spanne(n, 'g', 1), spanne(n, 'g', 2), spanne(n, 'd', 2), spanne(n, 'd', 1)], [[-750, 750], [-500, 500], [300, 900], [400, 900], [-500, 500]]);
  assert.deepEqual([Math.round(g.form.h * 100), Math.round(g.form.first! * 100), n.elemente.find((x) => x.k === 'd')!.i.length / 3], [100, 500, 4], 'die Giebel gehören zur Wand, das Dach sind nur seine zwei Flächen');
  // die Wand reicht nur für die Giebel: kein Drempel; flaches Dach: Staffelgeschoss
  assert.deepEqual([spanne(mit(150 * Math.SQRT2, 30), 'd', 2), spanne(mit(112, 90), 'g', 2), spanne(mit(112, 90), 'g', 1)], [[300, 800], [300, 560], [-432, 432]]);
});

test('Mehrere Gebäude stehen nebeneinander, jedes auf seinem Erdgeschoss', () => {
  const g = (kennung: string, ebene: number, haus: string) => ({ kennung, name: kennung, ebene, hoehe: 3, flaeche: 150, haus }), w = (geschoss: string) => ({ kennung: `w${geschoss}`, art: 'aussenwand', geschoss, menge: 100 });
  const n = massenmodell([g('a0', 0, 'A'), g('b0', 0, 'B'), g('a1', 1, 'A')], [w('a0'), w('b0'), w('a1'), { kennung: 'dB', art: 'dach', geschoss: null, menge: 150, haus: 'B' }])!;
  const mass = (k: string, achse: number) => { const v = n.elemente.find((x) => x.k === k)!.v.filter((_, i) => i % 3 === achse); return [Math.round(Math.min(...v)) + 0, Math.round(Math.max(...v)) + 0]; };
  assert.deepEqual([mass('wa0', 2), mass('wb0', 2), mass('wa1', 2)], [[0, 300], [0, 300], [300, 600]], 'vorher stand das zweite Haus auf dem ersten'); assert.equal(mass('wb0', 0)[0]! - mass('wa0', 0)[1]!, 600);
  assert.deepEqual(mass('dB', 0), mass('wb0', 0), 'das Dach liegt auf seinem Haus'); assert.ok(n.elemente.find((x) => x.k === 'wb0')!.form.dx! > 0);
});
