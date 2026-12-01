import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGruppen, seitenText } from '../src/kern/papierformat';

const A4: [number, number] = [595, 842], A4Q: [number, number] = [842, 595], A3Q: [number, number] = [1191, 842], A1: [number, number] = [1684, 2384];

test('Drucken nach Format: ein Format = eine Gruppe', () => {
  assert.equal(formatGruppen([A4, A4, A4Q]).length, 1);
  assert.equal(formatGruppen([A4, A4Q])[0]!.lage, 'hoch und quer');
});

test('Drucken nach Format: A4 und A3 getrennt, Seiten in Reihenfolge', () => {
  const g = formatGruppen([A4, A4, A3Q, A4, A3Q]);
  assert.deepEqual(g.map((x) => x.name), ['A4', 'A3']);
  assert.deepEqual(g[0]!.seiten, [0, 1, 3]);
  assert.deepEqual(g[1]!.seiten, [2, 4]);
  assert.equal(g[1]!.lage, 'quer');
  assert.equal(g[1]!.gross, false);
  assert.equal(seitenText(g[0]!.seiten), '1–2, 4');
});

test('Drucken nach Format: größer als A3 = Plotdienst, freies Format in mm', () => {
  const g = formatGruppen([A4, A1, [1700, 4252]]);
  assert.equal(g[1]!.name, 'A1'); assert.equal(g[1]!.gross, true);
  assert.equal(g[2]!.name, '600 × 1500 mm');
});
