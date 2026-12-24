// Fertigstellungsgrad der Kosten (24.12.2026): Was das Modell an Mengen hergibt, und ob es für die Stufe reicht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradVon } from '../src/module/baukosten/grad';
import type { Kostenzeile } from '../src/module/baukosten/rechnen';

const z = (menge: number, epModell: number | null = 100): Kostenzeile => ({ schluessel: String(menge), art: 'aussenwand', kg: '331', aufbau: '', element: '', name: '', einheit: 'm²', menge, ep: epModell, epVon: null, epBis: null, quelle: 'ifc', epModell, handEp: false, betrag: 0 });
test('Fertigstellungsgrad: Flächen, Baukörper, Bauteile, belegte Bauteile mit Positionen – und was bis zur gewählten Stufe fehlt', () => {
  const ja = () => true, nein = () => false, leer = { nutzflaeche: 0, bgf: 0 };
  assert.deepEqual(gradVon('rahmen', leer, [], ja), { grad: 0, braucht: 100, reicht: false, fehlt: ['Wohn- oder Nutzfläche'] });
  assert.deepEqual(gradVon('schaetzung', { nutzflaeche: 120, bgf: 0 }, [], ja), { grad: 100, braucht: 200, reicht: false, fehlt: ['Brutto-Grundfläche'] });
  assert.deepEqual(gradVon('schaetzung', { nutzflaeche: 0, bgf: 200 }, [], ja), { grad: 200, braucht: 200, reicht: true, fehlt: [] });
  assert.deepEqual(gradVon('berechnung', { nutzflaeche: 0, bgf: 200 }, [z(20), z(0)], ja), { grad: 200, braucht: 300, reicht: false, fehlt: ['1 Bauteil ohne Menge'] });
  // geschätzte Mengen genügen für die Berechnung („voraussichtliche Geometrie“), nicht für den Anschlag
  assert.deepEqual(gradVon('berechnung', leer, [z(20), z(30, null)], nein), { grad: 300, braucht: 300, reicht: true, fehlt: [] });
  assert.deepEqual(gradVon('anschlag', leer, [z(20), z(30, null)], nein), { grad: 300, braucht: 400, reicht: false, fehlt: ['1 Bauteil ohne Aufbau mit Positionen', '2 Mengen nur geschätzt (Belegstufe C, D oder ohne Beleg)'] });
  // der Assistent schätzt aus der Wohnfläche – das ist noch keine Geometrie
  assert.deepEqual(gradVon('berechnung', leer, [{ ...z(20), quelle: 'wissen' }], nein), { grad: 200, braucht: 300, reicht: false, fehlt: ['1 Menge nur aus Flächen geschätzt – ein Plan fehlt'] }); assert.equal(gradVon('berechnung', leer, [{ ...z(20), quelle: 'wissen' }], ja).grad, 400);
  assert.deepEqual(gradVon('anschlag', leer, [z(20)], ja), { grad: 400, braucht: 400, reicht: true, fehlt: [] });
  assert.deepEqual(gradVon('feststellung', leer, [z(20)], ja), { grad: 400, braucht: null, reicht: true, fehlt: [] });
});
