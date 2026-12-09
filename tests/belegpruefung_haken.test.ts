// Abhaken im Dokument (wie bisher): ✔ → ✘ → weg, auf errechneten Zeichen ✔ → ✘ → leer → ✔; Scan ohne errechnete Zeichen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hakenSchluessel, hakenWeiter, zeichenMitHaken, type Zeichen } from '../src/module/ava/belegpruefung';

test('Haken von Hand: ✔ → ✘ → weg', () => {
  const k = hakenSchluessel(1, 0.5, 0.3);
  let h = hakenWeiter([], k, []); assert.deepEqual(h, [k]);
  h = hakenWeiter(h, hakenSchluessel(1, 0.502, 0.31), []); assert.deepEqual(h, [`${k}|k`], 'knapp daneben: dasselbe Zeichen');
  h = hakenWeiter(h, k, []); assert.deepEqual(h, []);
  assert.deepEqual(zeichenMitHaken([], [k, `${hakenSchluessel(2, 0.1, 0.1)}|k`], false).map((z) => [z.seite, z.ok, z.hand]), [[1, true, true], [2, false, true]]);
});

test('Errechnete Zeichen: ✔ → ✘ → leer → ✔, ○ → ✔; gelöscht oder Scan: nur die von Hand', () => {
  const auto: Zeichen[] = [{ seite: 1, x: 0.9, y: 0.4, ok: true }, { seite: 1, x: 0.9, y: 0.6, ok: null }];
  const k = hakenSchluessel(1, 0.4, 0.9);
  let h = hakenWeiter([], k, auto); assert.deepEqual(h, [`${k}|k`], 'auf ✔ getippt: ✘');
  assert.deepEqual(zeichenMitHaken(auto, h, false).map((z) => [z.y, z.ok, !!z.hand]), [[0.6, null, false], [0.4, false, true]]);
  h = hakenWeiter(h, k, auto); assert.deepEqual(h, [`${k}|w`], '✘ → leer');
  assert.deepEqual(zeichenMitHaken(auto, h, false).map((z) => z.y), [0.6], 'leer: das errechnete ✔ ist weg');
  h = hakenWeiter(h, k, auto); assert.deepEqual(h, [k], 'leer → ✔ von Hand');
  assert.deepEqual(hakenWeiter([], hakenSchluessel(1, 0.6, 0.9), auto), [hakenSchluessel(1, 0.6, 0.9)], '○ → ✔');
  assert.deepEqual(zeichenMitHaken(auto, [], true), [], 'aus: keine errechneten');
});

import { unterNull, zeileAus } from '../src/module/ava/aufmass';
test('Stand unter 0 geht nicht (− 15 bei bisher 1)', () => {
  assert.match(unterNull(zeileAus('− 15', 1)!, 1)!, /Der Stand wäre -14/);
  assert.equal(unterNull(zeileAus('− 1', 1)!, 1), null, 'auf 0 geht');
  assert.equal(unterNull(zeileAus('0,5', 1)!, 1), null, 'kleiner als bisher, aber nicht unter 0');
});
