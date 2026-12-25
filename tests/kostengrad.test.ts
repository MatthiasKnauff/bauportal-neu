// Fertigstellungsgrad der Kosten (24.12.2026): Was das Modell an Mengen hergibt, und ob es für die Stufe reicht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradVon, istBelegt, stufeImSatz, urteilVon, stufeNachGrad } from '../src/module/baukosten/grad';
import { DRUCKQUELLEN } from '../src/module/baukosten/druck';
import { modellZeilen, standGeaendert, type Kostenzeile } from '../src/module/baukosten/rechnen';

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
  assert.deepEqual(gradVon('berechnung', leer, [{ ...z(20), quelle: 'wissen' }], nein), { grad: 200, braucht: 300, reicht: false, fehlt: ['1 Menge nur aus Flächen geschätzt, nicht aus einem Plan'] }); assert.equal(gradVon('berechnung', leer, [{ ...z(20), quelle: 'wissen' }], ja).grad, 400);
  assert.deepEqual(gradVon('anschlag', leer, [z(20)], ja), { grad: 400, braucht: 400, reicht: true, fehlt: [] });
  assert.deepEqual(gradVon('feststellung', leer, [z(20)], ja), { grad: 400, braucht: null, reicht: true, fehlt: [] });
});

test('Das Band der Genauigkeit: „im Ziel“ steht nur da, wenn die Mengen für die Stufe reichen (25.12.2026)', () => {
  const geschaetzt = { ...z(20), quelle: 'wissen' as const, stufe: 'C' }, ausPlan = { ...geschaetzt, stufe: 'B' }, grad = (stufe: string, x: Kostenzeile) => gradVon(stufe, { nutzflaeche: 0, bgf: 0 }, [x], (y) => istBelegt(y.stufe));
  assert.deepEqual(urteilVon('gruen', 'berechnung', grad('berechnung', geschaetzt)), { text: 'mit den Mengen, die dastehen – für die Kostenberechnung reichen sie noch nicht', kurz: 'Mengen reichen noch nicht', klasse: 'warn' });
  assert.equal(urteilVon('rot', 'berechnung', grad('berechnung', geschaetzt)).klasse, 'gefahr');
  assert.deepEqual(urteilVon('gruen', 'schaetzung', grad('schaetzung', geschaetzt)), { text: 'im Ziel der Kostenschätzung', kurz: 'im Ziel', klasse: 'gut' });
  assert.equal(urteilVon('gruen', 'berechnung', grad('berechnung', ausPlan)).text, 'im Ziel der Kostenberechnung'); assert.equal(urteilVon('gelb', 'rahmen', null).text, 'am Rand des Ziels des Kostenrahmens');
  assert.equal(stufeImSatz('anschlag').fuer, 'den Kostenanschlag'); assert.equal(stufeImSatz('feststellung').ziel, 'der Kostenfeststellung');
});
test('Kostenstand: Die Belegstufe der Menge steht mit im Stand; ändert nur sie sich, gilt das Modell nicht als geändert – und der Ausdruck sagt, wofür die Mengen reichen', () => {
  const wand = { id: 'w', werte: { name: 'Außenwand', menge: 100, einheit: 'm2', aufbau: 'a', kennung: 'gw:wand:ziel' } }, zeilen = (stufe: string | null) => modellZeilen([wand], { a: { id: 'a', werte: { name: 'WDVS', teile: JSON.stringify([['P', 1]]) } } }, [], {}, { P: { ep_von: 90, ep_mittel: 100, ep_bis: 110 } }, () => 1, () => stufe);
  assert.equal(zeilen('C')[0]!.stufe, 'C'); assert.ok(!('stufe' in zeilen(null)[0]!)); assert.equal(standGeaendert(zeilen('C'), zeilen('B')), false); assert.equal(standGeaendert(zeilen(null), zeilen('C')), false, 'ein Stand von früher kennt sie nicht');
  const druck = (stufe: string | null) => DRUCKQUELLEN['baukosten.genauigkeit']!.tabellen!(() => [], { id: 'k', werte: { version: 'v', stufe: 'berechnung', stand: JSON.stringify(zeilen(stufe)) } } as never)[0]!.zeilen.map((x) => x.zellen.join(' ')).join('\n');
  assert.match(druck('C'), /FGK 200 – Baukörper[^\n]*\nFür die Kostenberechnung reichen die Mengen noch nicht: 1 Menge nur aus Flächen geschätzt, nicht aus einem Plan/); assert.match(druck('B'), /FGK 400/); assert.doesNotMatch(druck('B'), /reichen/); assert.doesNotMatch(druck(null), /FGK/);
});

test('Fertigstellungsgrad: eine Anlage zählt nach Stück – ihre Menge ist nie „nur aus Flächen geschätzt“ (25.12.2026)', () => {
  const nein = () => false, leer = { nutzflaeche: 0, bgf: 0 };
  const zeile = (einheit: string): Kostenzeile => ({ ...z(1), einheit, quelle: 'wissen' });
  assert.equal(gradVon('berechnung', leer, [z(20), zeile('St')], nein).grad, 300); assert.equal(gradVon('berechnung', leer, [z(20), zeile('m²')], nein).grad, 200);
});

test('Kostenstufe nach dem Grad der Mengen vorschlagen (Entscheidung 25.12.2026): die höchste, für die es reicht – Anschlag und Feststellung nie', () => {
  const g = (grad: number) => ({ grad, braucht: null, reicht: true, fehlt: [] });
  assert.equal(stufeNachGrad('berechnung', g(200)), 'schaetzung');   // die Mengen reichen nicht: zurück
  assert.equal(stufeNachGrad('rahmen', g(300)), 'berechnung');       // die Mengen reichen weiter: vor
  assert.equal(stufeNachGrad('schaetzung', g(200)), null);           // passt schon
  assert.equal(stufeNachGrad('rahmen', g(0)), null);                 // ohne Mengen kein Vorschlag
  assert.equal(stufeNachGrad('anschlag', g(200)), null);
  assert.equal(stufeNachGrad('feststellung', g(400)), null);
  assert.equal(stufeNachGrad('berechnung', g(400)), 'voranschlag');
});
