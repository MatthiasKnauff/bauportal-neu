import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kontaktTeile } from '../src/kern/kontaktlesen';
import { ergaenzung } from '../src/kern/kontaktergaenzen';

const SIGNATUR = `Mit freundlichen Grüßen
Thomas Beispiel
Bauleitung
Musterbau GmbH
Industriestraße 12
45127 Essen
Tel. 0201 123456 · Mobil 0171 2345678
t.beispiel@musterbau.example
www.musterbau.example
Geschäftsführer: Anna Beispiel · HRB 9999`;

test('Kontakt ergänzen: Leeres füllen, Anschrift ersetzen, weitere E-Mail dazu, Unbekanntes bleibt übrig', () => {
  const { v, rest } = kontaktTeile(SIGNATUR);
  const e = ergaenzung({ name: 'Musterbau GmbH', strasse: 'Alte Gasse 3', plz: '45127', ort: 'Essen', email: 'info@musterbau.example' }, v, rest);
  assert.deepEqual(e.neu, { ansprechpartner: 'Thomas Beispiel', funktion: 'Bauleitung', strasse: 'Industriestraße 12', web: 'www.musterbau.example', telefon: '0201 123456', mobil: '0171 2345678' });
  assert.deepEqual(e.dazu, [{ feld: 'email', wert: 't.beispiel@musterbau.example' }]);
  assert.equal(e.person, null);
  assert.ok(e.rest.some((x) => /HRB 9999/.test(x)) && !e.rest.some((x) => /Grüßen/.test(x)), 'HRB bleibt übrig, die Grußformel nicht');
});

test('Kontakt ergänzen: steht schon eine andere Person, wird die aus der Signatur eine weitere Person mit ihren Nummern', () => {
  const { v, rest } = kontaktTeile(SIGNATUR);
  const e = ergaenzung({ name: 'Musterbau GmbH', ansprechpartner: 'Erika Muster', strasse: 'Industriestraße 12', plz: '45127', ort: 'Essen', telefon: '0201 999' }, v, rest);
  assert.deepEqual(e.person, { name: 'Thomas Beispiel', anrede: '', funktion: 'Bauleitung', telefon: '0201 123456', mobil: '0171 2345678', email: 't.beispiel@musterbau.example' });
  assert.deepEqual(e.dazu, []);
  assert.equal(e.neu.strasse, undefined, 'gleiche Anschrift: nichts');
});
