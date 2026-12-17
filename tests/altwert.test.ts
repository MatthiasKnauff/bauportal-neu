// Alte Werte für Felder des neuen Modells (Übernahme aus dem alten Bauportal): ein Weg für alle Bereiche (17.12.2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { altWert } from '../src/server/altdb';

const F = (art: string, x: object = {}) => ({ name: 'x', titel: 'x', art, ...x }) as never;

test('altWert: Zahlen, Datum, Ja/Nein, Wahl, Text', () => {
  assert.equal(altWert(F('zahl'), '12.5'), 12.5);            // vorher im Bauantrag 125
  assert.equal(altWert(F('zahl'), '1.234,5'), 1234.5);
  assert.equal(altWert(F('zahl'), 1.234), 1.234);             // echte Zahl bleibt, wie sie ist
  assert.equal(altWert(F('zahl'), 'abc'), undefined);
  assert.equal(altWert(F('datum'), '2026-03-01 10:00:00'), '2026-03-01');
  assert.equal(altWert(F('ja_nein'), 1), true);
  assert.equal(altWert(F('ja_nein'), 'nein'), false);
  assert.equal(altWert(F('auswahl', { optionen: [{ wert: 'a', titel: 'A' }] }), 'a'), 'a');
  assert.equal(altWert(F('auswahl', { optionen: [{ wert: 'a', titel: 'A' }] }), 'b'), undefined);
  assert.equal(altWert(F('text'), { a: 1 }), '{"a":1}');
  assert.equal(altWert(F('verweis'), 'x'), undefined);
  assert.equal(altWert(F('text'), ''), undefined);
});
