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
