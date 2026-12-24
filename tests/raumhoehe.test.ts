// § 46 BauO NRW: wie viel des Dachraums hoch genug ist – von Hand nachgerechnet
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anteilHoch } from '../src/module/gebaeudewissen/raumhoehe';

test('Lichte Höhe im Dach: der Anteil mit 2,20 m an dem, was über 1,50 m hoch ist', () => {
  const r = (x: number | null) => (x == null ? null : Math.round(x * 1000) / 1000);
  // 45°, kein Drempel, 8 m breit: über 1,50 m sind 8 − 3 = 5 m, 2,20 m hoch sind 8 − 4,4 = 3,6 m
  assert.equal(r(anteilHoch('sattel', 8, 45, 0)), 0.72);
  // flacher und schmaler: 30°, 7 m – 1,50 m ab 2,598 m von jeder Seite (1,804 m bleiben), 2,20 m erst ab 3,811 m: nirgends
  assert.equal(r(anteilHoch('sattel', 7, 30, 0)), 0);
  // ein Drempel von 1 m hilft: 7 − 2·0,866 = 5,268 und 7 − 2·2,078 = 2,843
  assert.equal(r(anteilHoch('sattel', 7, 30, 1)), 0.54);
  assert.equal(r(anteilHoch('pult', 8, 45, 0)), r(5.8 / 6.5)); assert.equal(anteilHoch('sattel', 8, 45, 2.5), 1);
  assert.deepEqual([anteilHoch('walm', 8, 45, 0), anteilHoch('sattel', 0, 45, 0), anteilHoch('sattel', 8, 0, 0)], [null, null, null]);
});
