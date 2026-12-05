// Spaltenfilter mit Zahlenbereich (wie bisher „Preis von – bis“): „> 100“, „100 – 200“ – in der Liste und am Server gleich.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enthaeltDazu, erfuellt, LEER, zahlBereich } from '../src/kern/filterbedingung';
import { filterSql } from '../src/server/nachschlagfilter';

test('Zahlenbereich lesen', () => {
  assert.deepEqual(zahlBereich('> 100'), { von: 100, bis: null });
  assert.deepEqual(zahlBereich('<=1.250,50'), { von: null, bis: 1250.5 });
  assert.deepEqual(zahlBereich('200 - 100'), { von: 100, bis: 200 });
  assert.deepEqual(zahlBereich('10–20'), { von: 10, bis: 20 });
  assert.equal(zahlBereich('100'), null);       // eine Zahl allein bleibt Text
  assert.equal(zahlBereich('2026-11'), null);   // Preisstand, kein Bereich
  assert.equal(zahlBereich('> Putz'), null);
});

test('Liste: Bereich auf Zahlen, Text wie bisher', () => {
  const b = enthaeltDazu(LEER, 'f:ep', '10 – 20');
  assert.ok(erfuellt(b, () => ['15']));
  assert.ok(!erfuellt(b, () => ['25']));
  assert.ok(!erfuellt(b, () => ['']));
});

test('Server: Bereich als Zahl, nur Zahlen zählen', () => {
  const werte: unknown[] = [];
  const sql = filterSql(enthaeltDazu(LEER, 'f:ep_mittel', '> 100'), new Set(['ep_mittel']), werte);
  assert.match(sql, /::numeric end\) >= \$2/);
  assert.deepEqual(werte, ['ep_mittel', 100]);
});
