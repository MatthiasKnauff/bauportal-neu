// Zahlen, wie man sie hier schreibt (16.12.2026): Komma als Dezimalzeichen, Punkte als Tausender.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pruefeFeld, type Feld } from '../src/kern/modell';
import { positiveZahl, zahlLesen } from '../src/kern/zahl';
import { zahl } from '../src/module/ava/rechnung';
import { zahl as honorarZahl } from '../src/module/honorar/rechnen';
import { zahlAus as angebotZahl } from '../src/server/partnerangebot';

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

test('alle Eingaben lesen eine Zahl gleich: „52.50“ ist nicht 5.250', () => {
  const faelle: [string, number][] = [['3.5', 3.5], ['52.50', 52.5], ['3,5', 3.5], ['1.250', 1250], ['1.250,5', 1250.5], ['1.234.567', 1234567], ['0.125', 0.125], ['-0.125', -0.125], ['1 250,50', 1250.5]];
  for (const [t, n] of faelle) assert.deepEqual([zahlLesen(t), zahl(t), honorarZahl(t)], [n, n, n], t);
  for (const [t, n] of faelle) if (Math.round(n * 100) === n * 100) assert.equal(angebotZahl(t), n, t);
  assert.deepEqual([zahlLesen(''), zahlLesen(' '), zahlLesen(null), zahlLesen(7.25)], [null, null, null, 7.25]);
  assert.ok(Number.isNaN(zahlLesen('abc')) && Number.isNaN(zahlLesen('1.2.3')));
  assert.deepEqual([zahl('abc'), zahl(''), positiveZahl('abc'), positiveZahl('0'), positiveZahl('-3'), positiveZahl('85.5')], [0, 0, null, null, null, 85.5]);
});
