// Ähnliche Einträge beim Anlegen: Namen vergleichen, Tippfehler und Ziffern, die ähnlichsten zuerst.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aehnlicheEintraege, nameSchluessel } from '../src/kern/aehnlich';

const da = [{ id: 'a', name: 'Muster Rohbau GmbH', telefone: ['0201 000001'] }, { id: 'b', name: 'Dachdeckerei Beispiel', emails: ['info@dach.de'] },
  { id: 'c', name: 'Bauamt Musterstadt' }, { id: 'd', name: 'Müller' }];

test('Ähnliche beim Anlegen: gleicher Name ohne Rechtsform und Groß/klein, Tippfehler, Zusatz', () => {
  assert.equal(nameSchluessel('Muster-Rohbau GmbH & Co. KG'), 'musterrohbau');
  assert.deepEqual(aehnlicheEintraege({ name: 'muster rohbau' }, da), [{ id: 'a', grund: 'gleicher Name' }]);
  assert.deepEqual(aehnlicheEintraege({ name: 'Dachdekerei Beispiel' }, da), [{ id: 'b', grund: 'ähnlicher Name' }]);
  assert.deepEqual(aehnlicheEintraege({ name: 'Bauamt Musterstadt Süd' }, da), [{ id: 'c', grund: 'Name mit Zusatz' }]);
  assert.deepEqual(aehnlicheEintraege({ name: 'Mueller' }, da), [{ id: 'd', grund: 'gleicher Name' }]);
});

test('Ähnliche beim Anlegen: gleiche E-Mail oder Telefonnummer auch bei anderem Namen; kurze und fremde Namen nicht', () => {
  assert.deepEqual(aehnlicheEintraege({ name: 'Dach GmbH', emails: ['INFO@dach.de'] }, da), [{ id: 'b', grund: 'gleiche E-Mail' }]);
  assert.deepEqual(aehnlicheEintraege({ name: 'Irgendwer', telefone: ['+49 201 000001'] }, da), [{ id: 'a', grund: 'gleiche Telefonnummer' }]);
  assert.deepEqual(aehnlicheEintraege({ name: 'Ba' }, da), []);
  assert.deepEqual(aehnlicheEintraege({ name: 'Elektro Berg' }, da), []);
});
