// Zahlen als Text (28.12.2026): Was dasteht, ist die Zahl, mit der gerechnet wird – gleich gerundet, und ein Rechenrest unter null wird nicht zu „-0,00“
import test from 'node:test';
import assert from 'node:assert/strict';
import { euro, euro0, geld, mengeText, prozentText, rund2, zahlBis, zahlFest } from '../src/kern/werttext';
import { zahlLesen } from '../src/kern/modell';

test('Rechenreste unter null stehen als 0 da', () => {
  const rest = 0.3 - 0.1 - 0.2;   // -2,8e-17
  assert.equal(geld(rest), '0,00'); assert.equal(geld(-0.001), '0,00'); assert.equal(euro(rest), '0,00 €'); assert.equal(euro0(-0.4), '0 €');
  assert.equal(mengeText(rest), '0'); assert.equal(prozentText(-0.01), '0 %'); assert.equal(zahlFest(-0.04, 1), '0,0'); assert.equal(zahlBis(-0.04, 1), '0');
  assert.equal(geld(-0.005), '-0,01'); assert.equal(geld(-1234.5), '-1.234,50');
});

test('Der Text eines Betrags ist der gerundete Betrag', () => {
  for (const x of [1.005, 2.675, 1.115, -1.005, 0.045, 1234567.895, 0.35 * 0.5]) assert.equal(zahlLesen(geld(x)), rund2(x), String(x));
});
