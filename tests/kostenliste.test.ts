// Kostenliste des Büros (Excel, Summen je Firma/Gewerk brutto) → Vergleichsprojekt (20.12.2026) – erfundene Zeilen in der Form der Liste
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firmenName, kostenlisteLesen, zelleZahl } from '../src/module/kataloge/kostenliste';
import { ausKostenliste } from '../src/module/baukosten/kennwerte';

test('Kostenliste: Kopf erkennen, Summen je Gewerk, Nebenkosten getrennt, Summenformel der Liste nur ein Hinweis', () => {
  const z = [['', 'KOSTENLISTE', '', 'PROJEKT:', '', 'A999  Musterweg 1, Essen', '', '', '', '', '', '', '', 'GK3'], ['', 'alle Beträge brutto'],
    ['', 'FIRMA', 'GEWERK', 'AK-RG', 'RG', 'RG.DATUM', 'PRÜFDATUM', 'ROHBAU', 'AUSBAU', 'INSTALLATION', 'GERÄT', 'AUSSENANL.', 'NEBENKOSTEN', 'G E S A M T'],
    ['1', 'Bau Muster 1. Abschlagszahlung', 'Rohbau', 'x', '', '43635', '', '10000', '', '', '', '', '', '10000'],
    ['2', 'Bau Muster 2. Abschlagszahlung', 'Rohbau', 'x', '', '43673', '43679', '5000.5', '', '', '', '', '', '15000.5'],
    ['3', 'Fliesen Beispiel Schlussrechnung', '', 'x', '', '43700', '', '', '2.000,00', '', '', '', '', '17000.5'],
    ['4', 'Vermesser Test', '', '', 'x', '43710', '', '', '', '', '', '', '300', '17300.5'],
    ['', 'ZWISCHENSUMME', '', '', '', '', '', '10000', '2000', '0', '0', '0', '300', '12300'], ['', 'ÜBERTRAG', '', '', '', '', '', '10000'], ['', 'Summe:', '', '', '', '', '', '10000']];
  const k = kostenlisteLesen(z);
  assert.equal(k.nummer, 'A999'); assert.equal(k.projekt, 'Musterweg 1, Essen');
  assert.equal(k.zeilen, 4); assert.equal(k.brutto, 17000.5); assert.equal(k.nebenkosten, 300);
  assert.deepEqual(k.gewerke, [{ gewerk: 'Rohbau', brutto: 15000.5 }, { gewerk: 'Fliesen Beispiel', brutto: 2000 }]);
  assert.deepEqual(k.spalten, { Rohbau: 15000.5, Ausbau: 2000, Nebenkosten: 300 });
  assert.equal(k.hinweise.length, 1, 'die Summenformel der Liste (12.300) umfasst nicht alle Zeilen – Hinweis, übernommen wird die Zeilensumme');
  assert.throws(() => kostenlisteLesen([['Irgendwas', '1']]), /keine Kostenliste/);
});
test('Firmenname ohne Rechnungsnummern; Zahlen aus Excel (Punkt) und von Hand (Komma)', () => {
  for (const [a, b] of [['Dunker 1. Abschlagszahlung', 'Dunker'], ['Wigger Schlussrechnung', 'Wigger'], ['Schrinner 24-00634 RE', 'Schrinner'], ['Reiswich 2.Teilrechnung', 'Reiswich'], ['Lauterbach  (Schlusssrechnung)', 'Lauterbach'], ['Müller (Schlussrechnung)', 'Müller']])
    assert.equal(firmenName(a!), b);
  assert.equal(zelleZahl('14812.74'), 14812.74); assert.equal(zelleZahl('14.812,74'), 14812.74); assert.equal(zelleZahl('x'), null); assert.equal(zelleZahl(''), null);
});
test('Vergleichsprojekt aus der Kostenliste: netto ohne Nebenkosten, indexiert', () => {
  const v = ausKostenliste({ id: 'v', name: 'A999', art: 'efh', bgf: 200, brutto: 238000, nebenkosten: 0, ust: 19, jahr: 2020 }, 1.25)!;
  assert.equal(v.bauwerk, 250000, '238.000 brutto → 200.000 netto × 1,25');
  assert.equal(v.stufe, 'Kostenliste 2020 · Index ×1,25');
  assert.equal(ausKostenliste({ id: 'v', name: 'x', art: '', bgf: 0, brutto: 1, nebenkosten: 0, ust: 19, jahr: null }, 1), null, 'ohne BGF kein Kennwert');
});
