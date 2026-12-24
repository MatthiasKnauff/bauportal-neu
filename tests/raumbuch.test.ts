// Raumbuch (Boden, Wand, Decke je Raum → Bauteile) und Grundriss (Flächen ohne Raum, Punkt im Vieleck): die reinen Rechnungen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RAUMBUCH, raumart, raumbuchBauteile, raumFlaeche, vorschlag } from '../src/module/gebaeudemodell/raumbuch';
import { abgleich } from '../src/kern/abgleich';
import type { Werte } from '../src/kern/modell';
import { imVieleck, ohneRaumLesen, punktLesen } from '../src/module/gebaeudemodell/grundriss';

test('Raumart und Vorschlag aus dem Namen (wie bisher)', () => {
  assert.equal(raumart('Bad OG'), 'Bad/WC');
  assert.equal(raumart('Küche'), 'Küche');
  assert.equal(raumart('Abstellraum'), 'Keller/Technik');
  assert.equal(raumart('Raum'), 'Raum');
  assert.deepEqual(vorschlag('Bad'), { boden: '353.09', wand: '345.02', decke: '354.01', fliesen: 'raumhoch' });
  assert.equal(vorschlag('Gäste-WC').fliesen, '120');   // WC: Fliesen bis 1,20 m
});

test('Fläche je Teil: Wand = Umfang × Höhe, Fliesen anteilig', () => {
  const r = { flaeche: 12, umfang: 14, hoehe: 2.5 };
  assert.equal(raumFlaeche(r, 'boden'), 12);
  assert.equal(raumFlaeche(r, 'wand'), 35);
  assert.equal(raumFlaeche({ ...r, fliesen: '120' }, 'wand'), 14 * 1.2);
  assert.equal(raumFlaeche({ ...r, fliesen: 'spritz' }, 'wand'), 4);
  assert.equal(raumFlaeche({ flaeche: 12 }, 'wand'), null);   // ohne Umfang keine Wandfläche
});

test('Bauteile aus dem Raumbuch: je Teil und Aufbau eine Zeile, Abgleich nur mit dem Nötigen', () => {
  const raeume: { werte: Werte }[] = [{ werte: { nummer: 'EG.02', flaeche: 10, boden: 'a1', decke: 'd1' } }, { werte: { nummer: 'EG.01', flaeche: 5.5, boden: 'a1', wand: 'w1', hoehe: 2.5 } }];
  const soll = raumbuchBauteile(raeume, (id) => ({ a1: 'Parkett', d1: 'Putz', w1: 'Fliesen' })[id] ?? '');
  assert.deepEqual(soll.map((s) => [s.kennung, s.werte.name, s.werte.menge, s.werte.abmessung]), [
    ['raumbuch:boden:a1', 'Böden: Parkett', 15.5, 'EG.01, EG.02'],
    ['raumbuch:decke:d1', 'Decken: Putz', 10, 'EG.02'],
    ['raumbuch:wand:w1', 'Wände: Fliesen', 0, 'EG.01 (1 ohne Umfang)'],
  ]);
  const vorhanden = [{ id: 'x', werte: { kennung: 'raumbuch:boden:a1', ...soll[0]!.werte, menge: 9 } }, { id: 'y', werte: { kennung: 'raumbuch:boden:alt' } }, { id: 'z', werte: { kennung: 'ifc-wand' } }];
  // abgeglichen wird mit den Zeilen aus dem Raumbuch (so liest sie der Server) – was nicht von dort stammt, bleibt
  const d = abgleich(soll, vorhanden.filter((z) => z.werte.kennung.startsWith(RAUMBUCH)));
  assert.deepEqual(d.aendern, [{ id: 'x', werte: { menge: 15.5 } }]);
  assert.deepEqual(d.loeschen, ['y']);
  assert.equal(d.anlegen.length, 2);
});

test('Grundriss: Flächen ohne Raum, Punkt, Punkt im Vieleck', () => {
  assert.deepEqual(ohneRaumLesen('[{"k":"a","p":[1,2],"art":"schacht"},{"x":1}]'), [{ k: 'a', p: [1, 2], art: 'schacht' }]);
  assert.deepEqual(ohneRaumLesen('kaputt'), []);
  assert.deepEqual(punktLesen('1.5,2'), [1.5, 2]);
  assert.equal(punktLesen(''), null);
  const u = [[0, 0], [4, 0], [4, 3], [0, 3]];
  assert.ok(imVieleck([1, 1], u) && !imVieleck([5, 1], u));
});

test('Raumbuch je Zustand (Entscheidung 23.12.2026): was bleibt, ist Bestand; geplant anders als im Bestand ist neu, der bisherige Aufbau Abbruch', () => {
  const raum = (nummer: string, flaeche: number, teile?: Record<string, { bestand: string | null; ziel: string | null }>, feld: Record<string, string> = {}) => ({ werte: { nummer, flaeche, hoehe: 2.5, umfang: 10, ...feld }, ...(teile ? { teile } : {}) });
  const soll = raumbuchBauteile([
    raum('1.01', 4.8, { boden: { bestand: 'alt', ziel: 'neu' }, decke: { bestand: 'putz', ziel: 'putz' } }, { zustand: 'bestand' }),   // Bad (gibt es im Bestand): neuer Boden, Decke bleibt
    raum('1.02', 3.9, { boden: { bestand: null, ziel: 'neu' }, decke: { bestand: null, ziel: 'putz' } }),      // Bad 2: nur geplant
    raum('1.03', 12, undefined, { boden: 'neu' }),                                                              // von früher: nur das Feld – zählt als neu
    // der Zustand des Raums selbst (aus „gibt es“, 23.12.2026): Ein Raum, den es geplant nicht mehr gibt, verliert seinen Bestand;
    // ein Raum, zu dem „gibt es“ nicht gesagt ist, zählt als neu – dort entfällt nichts
    raum('1.04', 5, { boden: { bestand: 'alt', ziel: 'alt' }, decke: { bestand: 'putz', ziel: 'putz' } }, { zustand: 'abbruch' }),
    raum('1.05', 2, { boden: { bestand: 'alt', ziel: 'neu' } }),
  ], (id) => ({ alt: 'Fliese im Mörtelbett', neu: 'Fliese auf Abdichtung', putz: 'Putz, Anstrich' })[id] ?? '');
  assert.deepEqual(soll.map((z) => [z.kennung, z.werte.zustand, z.werte.menge, z.werte.abmessung]), [
    [`${RAUMBUCH}boden:alt:abbruch`, 'abbruch', 9.8, '1.01, 1.04'],
    [`${RAUMBUCH}boden:neu`, '', 22.7, '1.01, 1.02, 1.03, 1.05'],
    [`${RAUMBUCH}decke:putz`, '', 3.9, '1.02'],
    [`${RAUMBUCH}decke:putz:abbruch`, 'abbruch', 5, '1.04'],
    [`${RAUMBUCH}decke:putz:bestand`, 'bestand', 4.8, '1.01'],
  ]);
});

test('Wand gefliest und übrige Wand sind zwei Flächen (Entscheidung 23.12.2026): Fliesen bis 1,20 m – der Rest hat seinen eigenen Aufbau', () => {
  const bad = { nummer: '1.01', flaeche: 4.8, hoehe: 2.5, umfang: 10, fliesen: '120' };
  assert.deepEqual([raumFlaeche(bad, 'wand'), raumFlaeche(bad, 'wand_rest'), raumFlaeche({ ...bad, fliesen: '' }, 'wand_rest'), raumFlaeche({ ...bad, fliesen: 'spritz' }, 'wand_rest'), raumFlaeche({ ...bad, umfang: null }, 'wand_rest')], [12, 13, 0, 21, null]);
  const soll = raumbuchBauteile([{ werte: { ...bad, zustand: 'bestand' }, teile: { wand: { bestand: null, ziel: 'fliese' }, wand_rest: { bestand: 'putz', ziel: 'putz' } } },
    { werte: { ...bad, nummer: '1.02', fliesen: '' }, teile: { wand: { bestand: null, ziel: 'fliese' }, wand_rest: { bestand: null, ziel: 'putz' } } }], (id) => id);
  assert.deepEqual(soll.map((z) => [z.kennung, z.werte.name, z.werte.zustand, z.werte.menge, z.werte.abmessung]), [
    [`${RAUMBUCH}wand_rest:putz:bestand`, 'Wände, übrige: putz', 'bestand', 13, '1.01'],   // im ganz gefliesten Raum 1.02 gibt es keine übrige Wand
    [`${RAUMBUCH}wand:fliese`, 'Wände: fliese', '', 37, '1.01, 1.02'],
  ]);
});

test('Raumbuch: je Sammelzeile die Belege ihrer Eingänge – daraus der schwächste an Menge und Aufbau (Entscheidung 23.12.2026)', () => {
  const soll = raumbuchBauteile([
    { werte: { nummer: '1', flaeche: 10, hoehe: 2.5, umfang: 12, zustand: 'bestand', fliesen: '120' }, beleg: { flaeche: 'aufmass', hoehe: 'plan', umfang: 'aufmass', fliesen: 'foto' },
      teile: { boden: { bestand: 'alt', ziel: 'neu', belege: { bestand: 'aufmass', ziel: 'entwurf' } }, wand: { bestand: 'putz', ziel: 'putz', belege: { bestand: 'foto', ziel: 'foto' } } } },
    { werte: { nummer: '2', flaeche: 5, zustand: '' }, beleg: { flaeche: 'plan' }, teile: { boden: { bestand: null, ziel: 'neu', belege: { bestand: null, ziel: 'entwurf' } } } },
    { werte: { nummer: '3', flaeche: 7, boden: 'frueher' } },                                                       // Werte von früher: ohne Beleg
    { werte: { nummer: '4', zustand: '' }, teile: { decke: { bestand: null, ziel: 'neu', belege: { bestand: null, ziel: 'entwurf' } } } },   // keine Fläche: die Menge ist unvollständig
  ], (id) => id);
  assert.deepEqual(Object.fromEntries(soll.map((z) => [z.kennung.replace(RAUMBUCH, ''), [z.eingaenge.menge, z.eingaenge.aufbau]])), {
    'boden:alt:abbruch': [['aufmass'], ['aufmass']], 'boden:neu': [['aufmass', 'plan'], ['entwurf', 'entwurf']], 'boden:frueher': [[null], [null]],
    'wand:putz:bestand': [['aufmass', 'plan', 'foto'], ['foto']], 'decke:neu': [[null], ['entwurf']] });
});
