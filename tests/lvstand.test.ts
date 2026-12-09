import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lvStand } from '../src/module/ava/lvstand';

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
