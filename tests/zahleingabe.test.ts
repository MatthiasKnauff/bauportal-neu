// Zahlen, wie man sie hier schreibt (16.12.2026): Komma als Dezimalzeichen, Punkte als Tausender.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pruefeFeld, type Feld } from '../src/kern/modell';

const f: Feld = { name: 'kosten', titel: 'Kosten', art: 'zahl' };
test('Komma, Tausenderpunkte, einzelner Punkt', () => {
  assert.equal(pruefeFeld(f, '850.000,00'), 850000);
  assert.equal(pruefeFeld(f, '850.000'), 850000);
  assert.equal(pruefeFeld(f, '1.234.567,5'), 1234567.5);
  assert.equal(pruefeFeld(f, '3,5'), 3.5);
  assert.equal(pruefeFeld(f, '3.5'), 3.5);
  assert.equal(pruefeFeld(f, '-1.250'), -1250);
  assert.equal(pruefeFeld(f, ' 12 '), 12);
  assert.equal(pruefeFeld(f, 42), 42);
  assert.equal(pruefeFeld(f, ''), null);
  assert.throws(() => pruefeFeld(f, 'abc'));
});
