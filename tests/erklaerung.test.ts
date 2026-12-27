// Das Ergebnis des Assistenten in Worten: was die KI zu lesen bekommt, und dass sie keine eigene Zahl dazutut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erklaerText, fremdeZahlen } from '../src/module/gebaeudewissen/erklaerung';

const lage = { haus: ['bestehendes Gebäude', 'Baujahr 1969–1978'], zwecke: ['Kosten'], geplant: ['Außenwand'], werte: [['Kosten netto', '27.400 € bis 41.000 €, mittel 33.500 €'], ['U-Wert Außenwand heute', '0,90 bis 1,40 W/(m²K)']] as [string, string][],
  spanne: [['was am Bestand noch offen ist', '31.200 € bis 35.800 €']] as [string, string][], entscheidungen: false, offen: [{ name: 'Außenwand schon gedämmt', klaert: '62 % der Unsicherheit bei den Kosten', antworten: ['ja: rund 38.100 €', 'nein: rund 31.900 €'] }], hinweise: [] };

test('Erklärung: Die KI bekommt das Ergebnis in Abschnitten, die wichtigste offene Frage mit ihren Folgen', () => {
  const t = erklaerText(lage);
  assert.match(t, /Kosten netto: 27\.400 € bis 41\.000 €, mittel 33\.500 €/); assert.match(t, /Noch offene Fragen zum Haus, die wichtigste zuerst:\n- Außenwand schon gedämmt – klärt 62 % der Unsicherheit bei den Kosten; ja: rund 38\.100 €, nein: rund 31\.900 €/);
  assert.doesNotMatch(t, /Zu beachten/); assert.match(erklaerText({ ...lage, geplant: [], offen: [], entscheidungen: true }), /Geplant ist:\n- noch nichts[\s\S]*Noch nicht entschieden, das Wichtigste zuerst:\n- nichts, was/);
});

test('Erklärung: Eine Zahl, die nicht im Ergebnis steht, fällt auf – gleich in welcher Schreibweise', () => {
  const t = erklaerText(lage);
  assert.deepEqual(fremdeZahlen('Die Sanierung kostet 27400 € bis 41.000 €. Der U-Wert liegt bei 0,9 bis 1,4. Baujahr 1969–1978, 62 % hängen an der Dämmung.', t), []);
  assert.deepEqual(fremdeZahlen('Das sind rund 13.600 € Unterschied, im Mittel 33.500 €, also 40 %. Noch einmal 13.600 €.', t), ['13600', '40']);
});
