// Spalten sortieren nach dem Wert, nicht nach dem Text, der dasteht (28.12.2026): Als Text stünde der 28.12.2026 hinter dem 01.01.2027 und 1.200 vor 99.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feldtext, nachSortierwert, sortierwert } from '../src/kern/druck';
import { minuteBerlin, minuteText } from '../src/kern/datum';
import type { Feld, Wert } from '../src/kern/modell';

const reihe = (f: Feld, werte: Wert[]) => [...werte].sort((a, b) => nachSortierwert(sortierwert(f, a, () => ''), sortierwert(f, b, () => '')));

test('Daten der Reihe nach, über den Jahreswechsel; Leeres vorn', () => {
  assert.deepEqual(reihe({ name: 'd', titel: 'D', art: 'datum' }, ['2026-12-28', '2027-01-01', '', '2026-02-03']), ['', '2026-02-03', '2026-12-28', '2027-01-01']);
});
test('Zahlen nach ihrer Größe, auch mit Tausenderpunkt, Komma und Minus; Leeres vorn', () => {
  assert.deepEqual(reihe({ name: 'z', titel: 'Z', art: 'zahl' }, [1200, 99, -5, null, 0.5, 1000000]), [null, -5, 0.5, 99, 1200, 1000000]);
});
test('Texte und Auswahl wie angezeigt, mit natürlichen Zahlen', () => {
  assert.deepEqual(reihe({ name: 't', titel: 'T', art: 'text' }, ['Haus 10', 'haus 2', 'Anbau']), ['Anbau', 'haus 2', 'Haus 10']);
  assert.deepEqual(reihe({ name: 'a', titel: 'A', art: 'auswahl', optionen: [{ wert: 'x', titel: 'Abbruch' }, { wert: 'a', titel: 'Zaun' }] }, ['a', 'x']), ['x', 'a']);
});
test('Eine Minute steht in Ortszeit da, im Sommer wie im Winter', () => {
  assert.equal(minuteBerlin(new Date('2026-12-28T23:30:00Z')), '2026-12-29 00:30');
  assert.equal(minuteBerlin(new Date('2026-07-01T22:15:00Z')), '2026-07-02 00:15');
  assert.equal(minuteText('2026-12-29 00:30'), '29.12.2026 · 00:30');
  assert.equal(feldtext({ name: 'm', titel: 'M', art: 'text', minute: true }, '2026-12-29 00:30', () => ''), '29.12.2026 · 00:30');
});
