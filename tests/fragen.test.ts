// Assistent des Gebäudemodells: welche Rückfrage als Nächste kommt und wann Schluss ist (module/gebaeudewissen/fragen.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRENZE, massVon, rangliste, uebergangen, zuFragen } from '../src/module/gebaeudewissen/fragen';
import type { Durchstich, Zweck } from '../src/module/gebaeudewissen/wand';

const frage = (name: string, anteil: number) => ({ name, anteil, quelle: 'Quelle', moeglich: [{ wert: 'ja', gewicht: 0.5 }, { wert: 'nein', gewicht: 0.5 }], folgen: [{ wert: 'ja', gewicht: 0.5, mittel: 1 }, { wert: 'nein', gewicht: 0.5, mittel: 2 }] }) as unknown as Durchstich['rueckfragen'][number];
const haus = (je: Partial<Record<Zweck, Record<string, number>>>, nach: Record<string, string[]> = {}) => ({
  fragen: (z: Zweck = 'kosten') => Object.entries(je[z] ?? {}).map(([n, a]) => frage(n, a)),
  offen: Object.keys(Object.assign({}, ...Object.values(je)) as object).map((name) => ({ name, moeglich: [], ...(nach[name] ? { nach: { von: nach[name], moeglich: () => [] } } : {}) })) }) as unknown as Pick<Durchstich, 'fragen' | 'offen'>;
const namen = (l: { name: string }[]) => l.map((f) => f.name);

test('Rückfragen: das Maß folgt aus dem Zweck – Ausschreibung zählt wie Kosten, ohne Zweck gelten die Kosten', () => {
  assert.deepEqual(massVon(['ausschreibung', 'kosten']), ['kosten']); assert.deepEqual(massVon(['termine', 'waermeschutz']), ['waerme', 'tage']); assert.deepEqual(massVon([]), ['kosten']);
});
test('Rückfragen: bei mehreren Zwecken steht vorn, was bei irgendeinem davon am meisten klärt', () => {
  const d = haus({ kosten: { 'h.stein': 0, 'h.gedaemmt': 0.4 }, waerme: { 'h.stein': 0.7, 'h.gedaemmt': 0.2 } });
  assert.deepEqual(namen(rangliste(d, ['kosten'])), ['h.gedaemmt', 'h.stein']);
  const r = rangliste(d, ['kosten', 'waerme']); assert.deepEqual(namen(r), ['h.stein', 'h.gedaemmt']);
  assert.equal(r[0]!.anteil, 0.7); assert.deepEqual(r[0]!.je.map((x) => [x.mass, x.anteil]), [['kosten', 0], ['waerme', 0.7]]);
});
test('Rückfragen: was es am Haus gibt (Dachgeschoss, Keller), kommt vor dem, was daran hängt – sonst zählt nur die Wirkung', () => {
  const d = haus({ kosten: { 'h.gedaemmt': 0.5, 'h.dach.dach_gedaemmt': 0.3, 'h.dach_oben': 0.02, 'h.unter_eg': 0.01 } }), r = rangliste(d, ['kosten']);
  assert.deepEqual(namen(r), ['h.gedaemmt', 'h.dach_oben', 'h.dach.dach_gedaemmt', 'h.unter_eg']);
  assert.deepEqual(namen(zuFragen(r, d.offen, new Set())), ['h.gedaemmt', 'h.dach_oben', 'h.dach.dach_gedaemmt'], 'nach dem Dachgeschoss wird gefragt, weil die Dämmung daran hängt');
  // wer das Dachgeschoss nicht weiß, kann die Dämmung trotzdem kennen
  assert.deepEqual(namen(zuFragen(r, d.offen, new Set(['h.dach_oben']))), ['h.gedaemmt', 'h.dach.dach_gedaemmt']);
});
test('Rückfragen: erst „schon gedämmt?“, dann die Dicke – auch wenn die Dicke mehr klärt', () => {
  const d = haus({ kosten: { 'h.gedaemmt': 0.02, 'h.daemmung_cm': 0.6, 'h.rahmen': 0.3 } }, { 'h.daemmung_cm': ['h.gedaemmt'] }), r = rangliste(d, ['kosten']);
  assert.deepEqual(namen(r), ['h.gedaemmt', 'h.daemmung_cm', 'h.rahmen']);
  assert.deepEqual(namen(zuFragen(r, d.offen, new Set())), ['h.gedaemmt', 'h.daemmung_cm', 'h.rahmen'], 'die kleine Frage bleibt dabei, weil die große an ihr hängt');
  // „weiß ich nicht“ bei der ersten: nach der Dicke wird dann auch nicht gefragt
  assert.deepEqual([...uebergangen(d.offen, new Set(['h.gedaemmt']))].sort(), ['h.daemmung_cm', 'h.gedaemmt']);
  assert.deepEqual(namen(zuFragen(r, d.offen, new Set(['h.gedaemmt']))), ['h.rahmen']);
});
test('Rückfragen: klärt keine mehr als 5 % der Unsicherheit, ist Schluss', () => {
  const d = haus({ kosten: { 'h.a': GRENZE, 'h.b': GRENZE - 0.001, 'h.c': 0 } }), r = rangliste(d, ['kosten']);
  assert.deepEqual(namen(zuFragen(r, d.offen, new Set())), ['h.a']); assert.deepEqual(zuFragen(r, d.offen, new Set(['h.a'])), []);
});
