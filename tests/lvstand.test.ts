import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lvStand, lvStandAus } from '../src/module/ava/lvstand';

const leer = { aufgehoben: false, angeschrieben: 0, eingegangen: 0, vergeben: false, abgerechnet: false };
test('der Stand des LV folgt aus dem, was passiert ist', () => {
  assert.equal(lvStand(leer), 'bearbeitung');
  assert.equal(lvStand({ ...leer, angeschrieben: 3 }), 'versendet');
  assert.equal(lvStand({ ...leer, angeschrieben: 3, eingegangen: 1 }), 'angebote');
  assert.equal(lvStand({ ...leer, angeschrieben: 3, eingegangen: 2, vergeben: true }), 'vergeben');
  assert.equal(lvStand({ ...leer, vergeben: true, abgerechnet: true }), 'abgerechnet');
});
test('„nicht vergeben“ gilt nur, solange nichts beauftragt ist', () => {
  assert.equal(lvStand({ ...leer, eingegangen: 2, aufgehoben: true }), 'aufgehoben');
  assert.equal(lvStand({ ...leer, aufgehoben: true, vergeben: true }), 'vergeben');
});

test('Stand aus den Zeilen des LV: Kostenkontrolle sagt „versendet“, auch wenn das Feld noch „in Bearbeitung“ trägt', () => {
  const lv = { werte: { status: 'bearbeitung' } }, a = (id: string, w: Record<string, unknown>) => ({ id, werte: w as never });
  assert.equal(lvStandAus(lv, [], () => false, false), 'bearbeitung');
  assert.equal(lvStandAus(lv, [a('1', { angeschrieben: '2026-12-01' })], () => false, false), 'versendet');
  assert.equal(lvStandAus(lv, [a('1', { angeschrieben: '2026-12-01' })], (x) => x === '1', false), 'angebote');
  assert.equal(lvStandAus({ werte: { auftrag_ruht: true } }, [a('1', { beauftragt: true })], () => true, true), 'vergeben');
});
