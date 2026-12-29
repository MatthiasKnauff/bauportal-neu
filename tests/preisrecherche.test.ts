// Preisrecherche: was hinausgeht, wie streng die Antwort gelesen wird, und dass ein Preis aus dem Internet seine Spanne behält
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nettoSpanne, netzpreisLesen, preisFrage, preisHindernis, preisLesen, type Netzpreis } from '../src/kern/preisrecherche';
import { ansaetzeAus, genau, kostenzeilen, type Basiszeile } from '../src/module/baukosten/rechnen';
import { netzHerkunft, schaetzHerkunft, selbstGeschaetzt } from '../src/module/kataloge/schaetzpreis';

test('Hinaus gehen nur Leistung, Einheit, Menge und Bundesland', () => {
  assert.equal(preisFrage({ leistung: 'WDVS\n  16 cm ', einheit: 'm²', menge: 1250.5, land: 'Nordrhein-Westfalen' }), 'Leistung: WDVS 16 cm\nEinheit: m²\nMenge: 1.250,5 m²\nRegion: Nordrhein-Westfalen');
  assert.equal(preisFrage({ leistung: 'Tür', einheit: 'St', menge: null }), 'Leistung: Tür\nEinheit: St');
});

test('Die Antwort: Sätze und Zahlen getrennt, ohne brauchbare Zahlen kein Preis', () => {
  const a = preisLesen('Zwei Quellen nennen 120 bis 180 €.\n{"von": 180, "bis": 120, "einheit": "m²", "netto": null, "einbau": true, "jahr": 2026}');
  assert.deepEqual(a, { text: 'Zwei Quellen nennen 120 bis 180 €.', fund: { von: 120, bis: 180, einheit: 'm²', netto: null, einbau: true, jahr: 2026 } });
  assert.equal(preisLesen('Nichts gefunden.\n{"von": null, "bis": null, "einheit": "m²", "netto": null, "einbau": null, "jahr": null}').fund, null);
  assert.equal(preisLesen('Etwa 100 €.').fund, null, 'ohne die Zahlenzeile');
  assert.equal(preisLesen('x {"von": "120", "bis": 180, "einheit": "m²"}').fund, null, 'eine Zahl als Text ist keine Zahl');
});

test('Übernehmen geht nur mit Fundstelle, passender Einheit und Einbau', () => {
  const f = { von: 120, bis: 180, einheit: 'm2', netto: true, einbau: true, jahr: 2026 };
  assert.equal(preisHindernis(f, 'm²', 2), '');
  assert.match(preisHindernis(f, 'm²', 0), /keine Fundstelle/);
  assert.match(preisHindernis(f, 'St', 2), /je m2, gebraucht wird er je St/);
  assert.match(preisHindernis({ ...f, einbau: false }, 'm²', 2), /nur den Materialpreis/);
  assert.deepEqual(nettoSpanne({ ...f, von: 119, bis: 238 }, false, 0.19), { von: 100, bis: 200, mitte: 150 });
  assert.deepEqual(nettoSpanne(f, true, 0.19), { von: 120, bis: 180, mitte: 150 });
});

const preis: Netzpreis = { ep: 150, von: 60, bis: 240, am: '2026-12-29', text: '', jahr: 2026, quellen: [{ url: 'https://x.test', titel: 'X' }] };
test('Baukosten: eigene Spanne statt der des Katalogs, nie genauer als ein Preis ohne Spanne', () => {
  const basis: Basiszeile[] = [{ schluessel: 'a', art: 'wand', kg: '335', aufbau: '', element: '', name: 'WDVS', einheit: 'm²', menge: 100, ep: 140, epVon: 139, epBis: 141, quelle: 'ifc' }];
  const band = (von: number, bis: number, herkunft: Record<string, string> | undefined = { ep: 'ki' }, ep = 150) => {
    const z = kostenzeilen(basis, ansaetzeAus([{ werte: { schluessel: 'a', ep, quelle: JSON.stringify({ ...preis, von, bis }) }, herkunft }])); return { z: z[0]!, preise: genau(z, 'berechnung', 15000)!.teile.preise }; };
  const weit = band(60, 240), eng = band(149, 151);
  assert.deepEqual([weit.z.epVon, weit.z.epBis, weit.z.kiEp], [60, 240, true]);
  assert.ok(weit.preise > eng.preise); assert.equal(eng.preise, 24.7, '15 % je Zeile, 90-%-Band');
  assert.equal(band(60, 240, {}).preise, 8.2, 'selbst eingetragen: 5 %');
  assert.equal(band(60, 240, { ep: 'ki' }, 155).z.epVon, null, 'die Spanne gilt nur für den Preis, zu dem sie gehört');
});

test('LV: die Herkunft gilt, solange der EP derselbe ist, und das Gebäudemodell überschreibt den Preis nicht', () => {
  const t = JSON.stringify(preis);
  assert.equal(netzHerkunft({ ep: 150, ep_herkunft: t })?.am, '2026-12-29');
  assert.equal(netzHerkunft({ ep: 151, ep_herkunft: t }), null);
  assert.equal(schaetzHerkunft({ ep: 150, ep_herkunft: t }), null);
  assert.deepEqual([selbstGeschaetzt({ ep_herkunft: t }), selbstGeschaetzt({ ep_herkunft: '{"name":"x","ep":1}' }), selbstGeschaetzt({ ep_herkunft: null })], [false, true, false]);
  assert.equal(netzpreisLesen('{"quellen":1}'), null); assert.equal(netzpreisLesen('kaputt'), null);
});
