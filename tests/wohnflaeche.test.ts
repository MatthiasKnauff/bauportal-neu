// Räume aus einer Wohnflächenberechnung lesen (erfundene Daten in beiden üblichen Schreibweisen) und Geschossnamen zuordnen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ebeneVon, wohnflaechenLesen } from '../src/module/gebaeudemodell/wohnflaeche';

test('Wohnflächenberechnung: Raum mit Teilflächen und Summe, Zubehör, Ende bei der Gesamtsumme', () => {
  const z = [['Wohn- und Zubehörflächen'], ['Projekt:', 'Musterhaus'], ['Bezeichnung', '', 'Funktion', 'Nr', 'Abmessungen', 'Fläche nach WoFlV [m²]'],
    ['Kellergeschoss'], ['Zubehörfläche'], ['Keller'], ['', '', '', '1', '2*2', '4'], ['Lager KG'], ['', '', '', '1', '0.5*(2*3)', '3'], ['', '', '', '2', '0.5*(1*2)', '1'], ['', '', '', '', 'Summe', '4'], ['Summe Zubehörfläche Kellergeschoss', '', '', '', '', '4'],
    ['Erdgeschoss'], ['Wohnfläche'], ['Wohnen EG'], ['', '', '', '1', '4*5', '20'], ['', '', '', '', 'Summe', '20'], ['Bad EG'], ['', '', '', '1', '2*3', '6.25'],
    ['Summe Erdgeschoss', '', '', '', '', '26.25'], ['Gesamtsumme', '', '', '', '', '30.25'], ['Erdgeschoss', '', '99']];
  assert.deepEqual(wohnflaechenLesen(z), [
    { geschoss: 'Kellergeschoss', name: 'Keller', flaeche: 4, art: 'zubehoer' },   // ein Raum „Keller“ ist kein Geschoss
    { geschoss: 'Kellergeschoss', name: 'Lager KG', flaeche: 4, art: 'zubehoer' },
    { geschoss: 'Erdgeschoss', name: 'Wohnen EG', flaeche: 20, art: 'wohn' },
    { geschoss: 'Erdgeschoss', name: 'Bad EG', flaeche: 6.25, art: 'wohn' }]);
});

test('Wohnflächenberechnung: ein Raum je Zeile, Fläche hinten, gleiche Namen zusammengezählt', () => {
  const z = [['Bezeichnung', '', 'Funktion', 'Grundfläche [m²]', 'Fläche nach WoFlV [m²]'], ['1. Obergeschoss'], ['Wohnfläche'],
    ['FLUR', '', 'FLUR', '4.5', '4.5'], ['FLUR', '', 'FLUR', '1,5', '1,5'], ['KIND', '', 'KIND', '12', '11.98'], ['Summe Wohnfläche', '', '', '18', '17.98'], ['Total', '', '18']];
  assert.deepEqual(wohnflaechenLesen(z).map((r) => [r.geschoss, r.name, r.flaeche]), [['1. Obergeschoss', 'FLUR', 6], ['1. Obergeschoss', 'KIND', 11.98]]);
});

test('Geschossnamen → Ebene', () => {
  assert.deepEqual(['Kellergeschoss', 'EG', 'Erdgeschoss', '1. Obergeschoss', '2. OG', 'OG', 'Dachgeschoss', 'Spitzboden', 'Galerie'].map((n) => ebeneVon(n, 2)), [-1, 0, 0, 1, 2, 1, 2, 3, null]);
});
