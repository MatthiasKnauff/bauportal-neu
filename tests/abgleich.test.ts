// Geführte Zeilen nachführen (kern/abgleich.ts): der Baustein, mit dem der Server Bauteile aus dem Raumbuch und Bauteile, Aufbauten und
// Schichten aus dem Gebäudewissen nachführt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abgleich, entstanden } from '../src/kern/abgleich';

test('Abgleich geführter Zeilen: angelegt wird, was fehlt; geändert nur, was noch so dasteht, wie es geschrieben wurde – von Hand Geändertes bleibt', () => {
  const soll = [{ kennung: 'gw:w0:bestand', werte: { name: 'Außenwand EG', menge: 23, zustand: 'bestand' } }, { kennung: 'gw:w0:ziel', werte: { name: 'Außenwand EG: Dämmung', menge: 23, zustand: '' } }];
  const zeile = (id: string, kennung: string, werte: Record<string, unknown>, hand: string[] = []) => ({ id, werte: { kennung, ...werte }, gefuehrt: (feld: string) => !hand.includes(feld) });
  const erst = abgleich(soll, []);
  assert.deepEqual([erst.anlegen.length, erst.aendern, erst.loeschen], [2, [], []]);
  // die Fläche hat sich geändert, den Namen der zweiten Zeile hat jemand von Hand gesetzt, eine dritte Zeile soll es nicht mehr geben
  const r = abgleich(soll, [zeile('1', 'gw:w0:bestand', { name: 'Außenwand EG', menge: 20, zustand: 'bestand' }), zeile('2', 'gw:w0:ziel', { name: 'Fassade Straße', menge: 20, zustand: null }, ['name']), zeile('3', 'gw:w0:rueckbau', { name: 'x' })]);
  assert.deepEqual(r.anlegen, []); assert.deepEqual(r.aendern, [{ id: '1', werte: { menge: 23 } }, { id: '2', werte: { menge: 23 } }]); assert.deepEqual(r.loeschen, ['3']);
  assert.deepEqual([...r.ids], [['gw:w0:bestand', '1'], ['gw:w0:ziel', '2']]);
});

test('Abgleich geführter Zeilen: ohne Angabe wird jedes Feld geführt (Raumbuch); Zahlen aus der Datenbank zählen als gleich', () => {
  const r = abgleich([{ kennung: 'a', werte: { name: 'Böden', menge: 12.5, notiz: null } }], [{ id: '1', werte: { kennung: 'a', name: 'Boden', menge: '12.5', notiz: '' } }]);
  assert.deepEqual(r.aendern, [{ id: '1', werte: { name: 'Böden' } }]);
});

test('Abgleich geführter Zeilen: jede Kennung einmal – steht sie zweimal da (gelöscht, neu angelegt, zurückgeholt), bleibt die ältere', () => {
  const r = abgleich([{ kennung: 'a', werte: { menge: 2 } }], [{ id: 'neu', werte: { kennung: 'a', menge: 2 }, seit: 90 }, { id: 'alt', werte: { kennung: 'a', menge: 1 }, seit: entstanden({ menge: { seq: 40 }, name: { seq: 12 } }) }]);
  assert.deepEqual([r.anlegen, r.aendern, r.loeschen, [...r.ids]], [[], [{ id: 'alt', werte: { menge: 2 } }], ['neu'], [['a', 'alt']]]);
});
