// Leere Listen: „Noch keine …“ muss ein richtiger Satz sein, auch mit einem Eigenschaftswort in der Mehrzahl
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from '../src/module/index';
import { keineVon } from '../src/kern/modell';

test('Leere Listen: das Eigenschaftswort der Mehrzahl wird mitgebeugt', () => {
  assert.equal(keineVon({ titelMehrzahl: 'Freie Tage' }), 'keine freien Tage');
  assert.equal(keineVon({ titelMehrzahl: 'Eigene Positionen' }), 'keine eigenen Positionen');
  assert.equal(keineVon({ titelMehrzahl: 'Gebäude' }), 'keine Gebäude');
  // „Eigene Regeln“ aus einem neuen Objekt fällt hier auf: ein großes Wort auf -e, dem noch ein großes folgt
  const krumm = register.alleModelle.map(keineVon).filter((t) => /^keine [A-ZÄÖÜ][a-zäöüß]+e [A-ZÄÖÜ]/.test(t));
  assert.deepEqual(krumm, []);
});
