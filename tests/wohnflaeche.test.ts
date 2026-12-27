// Räume aus einer Wohnflächenberechnung lesen (erfundene Daten in beiden üblichen Schreibweisen) und Geschossnamen zuordnen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ebeneVon, raeumePruefen, wohnflaechenLesen, wohnflaechenPlan } from '../src/module/gebaeudemodell/wohnflaeche';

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
  // hat die Datei eine Spalte „Grundfläche“, ist sie die Fläche des Raums – unter Schrägen ist sie größer als die nach WoFlV
  assert.deepEqual(wohnflaechenLesen(z).map((r) => r.grund), [6, 12]);
});

test('Geschossnamen → Ebene', () => {
  assert.deepEqual(['Kellergeschoss', 'EG', 'Erdgeschoss', '1. Obergeschoss', '2. OG', 'OG', 'Dachgeschoss', 'Spitzboden', 'Galerie'].map((n) => ebeneVon(n, 2)), [-1, 0, 0, 1, 2, 1, 2, 3, null]);
});

test('Wohnflächenberechnung neben dem Gebäudemodell: Geschoss über Namen oder Ebene, Raum über seinen Namen – neu, andere Fläche oder schon so da', () => {
  const r = (geschoss: string, name: string, flaeche: number, grund?: number) => ({ geschoss, name, flaeche, ...(grund ? { grund } : {}), art: 'wohn' as const });
  const plan = wohnflaechenPlan([r('Erdgeschoss', 'Küche', 12), r('Erdgeschoss', 'BAD', 6.5), r('1. OG', 'Kind', 9, 12), r('Dachgeschoss', 'Studio', 20), r('Erdgeschoss', 'Diele', 5)],
    [{ id: 'g0', name: 'EG', ebene: 0 }, { id: 'g1', name: '1. OG', ebene: null }], [{ id: 'a', name: 'Küche', geschoss: 'g0', flaeche: 12, da: true }, { id: 'b', name: 'Bad', geschoss: 'g0', flaeche: 6, da: true }, { id: 'c', name: 'Kind', geschoss: 'g1', flaeche: null, da: true }, { id: 'd', name: 'Diele', geschoss: 'g0', flaeche: 5, da: false }]);
  assert.deepEqual(plan.map((p) => [p.tun, p.geschoss, p.raum, p.bisher]), [['gleich', 'g0', 'a', 12], ['aendern', 'g0', 'b', 6], ['aendern', 'g1', 'c', null], ['neu', null, null, null], ['dazu', 'g0', 'd', 5]], 'eine Diele, die es nur geplant gibt, kommt im Bestand dazu');
});

test('Räume aus einem Grundriss (KI): es zählt nur, was mit Namen und Fläche so in der Datei steht', () => {
  const datei = 'Grundriss Erdgeschoss M 1:100\nWohnen Bad\n24,50 m² 6,2 m²\nZimmer 12 m²\nZimmer 14,75 m²\nBrüstung 0,90';
  const r = raeumePruefen([{ raeume: [{ geschoss: 'Erdgeschoss', name: 'Wohnen', flaeche: 24.5 }, { geschoss: 'EG', name: 'Bad', flaeche: '6,20', grundflaeche: 7 }, { geschoss: 'Erdgeschoss', name: 'Zimmer', flaeche: 12 }] },
    { raeume: [{ geschoss: 'Erdgeschoss', name: 'Zimmer', flaeche: 14.75 }, { geschoss: 'Erdgeschoss', name: 'Küche', flaeche: 12 }, { geschoss: 'Erdgeschoss', name: 'Wohnen', flaeche: 25 }, { name: '', flaeche: 12 }] }, { raeume: 'keine' }, null], datei);
  assert.deepEqual(r.raeume, [
    { geschoss: 'Erdgeschoss', name: 'Wohnen', flaeche: 24.5, art: 'wohn' },
    { geschoss: '', name: 'Bad', flaeche: 6.2, art: 'wohn' },                    // „EG“ steht nicht in der Datei, die Grundfläche 7 auch nicht
    { geschoss: 'Erdgeschoss', name: 'Zimmer', flaeche: 12, art: 'wohn' },
    { geschoss: 'Erdgeschoss', name: 'Zimmer 2', flaeche: 14.75, art: 'wohn' }]);
  assert.equal(r.verworfen, 3, 'Küche steht nicht da, 25 m² auch nicht, und ohne Namen ist es kein Raum');
});
