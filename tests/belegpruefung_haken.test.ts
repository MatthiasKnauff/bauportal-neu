// Abhaken im Dokument (wie bisher): ✔ → ✘ → weg, auf errechneten Zeichen ✔ → ✘ → leer → ✔; Scan ohne errechnete Zeichen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hakenSchluessel, hakenWeiter, zeichenMitHaken, type Zeichen } from '../src/module/ava/belegpruefung';

test('Haken von Hand: ✔ → ✘ → weg', () => {
  const k = hakenSchluessel(1, 0.5, 0.3);
  let h = hakenWeiter([], k, []); assert.deepEqual(h, [k]);
  h = hakenWeiter(h, hakenSchluessel(1, 0.502, 0.31), []); assert.deepEqual(h, [`${k}|k`], 'knapp daneben: dasselbe Zeichen');
  h = hakenWeiter(h, k, []); assert.deepEqual(h, []);
  assert.deepEqual(zeichenMitHaken([], [k, `${hakenSchluessel(2, 0.1, 0.1)}|k`], false).map((z) => [z.seite, z.ok, z.hand]), [[1, true, true], [2, false, true]]);
});

test('Errechnete Zeichen: ✔ → ✘ → leer → ✔, ○ → ✔; gelöscht oder Scan: nur die von Hand', () => {
  const auto: Zeichen[] = [{ seite: 1, x: 0.9, y: 0.4, ok: true }, { seite: 1, x: 0.9, y: 0.6, ok: null }];
  const k = hakenSchluessel(1, 0.4, 0.9);
  let h = hakenWeiter([], k, auto); assert.deepEqual(h, [`${k}|k`], 'auf ✔ getippt: ✘');
  assert.deepEqual(zeichenMitHaken(auto, h, false).map((z) => [z.y, z.ok, !!z.hand]), [[0.6, null, false], [0.4, false, true]]);
  h = hakenWeiter(h, k, auto); assert.deepEqual(h, [`${k}|w`], '✘ → leer');
  assert.deepEqual(zeichenMitHaken(auto, h, false).map((z) => z.y), [0.6], 'leer: das errechnete ✔ ist weg');
  h = hakenWeiter(h, k, auto); assert.deepEqual(h, [k], 'leer → ✔ von Hand');
  assert.deepEqual(hakenWeiter([], hakenSchluessel(1, 0.6, 0.9), auto), [hakenSchluessel(1, 0.6, 0.9)], '○ → ✔');
  assert.deepEqual(zeichenMitHaken(auto, [], true), [], 'aus: keine errechneten');
});

import { unterNull, zeileAus } from '../src/module/ava/aufmass';
test('Stand unter 0 geht nicht (− 15 bei bisher 1)', () => {
  assert.match(unterNull(zeileAus('− 15', 1)!, 1)!, /Der Stand wäre -14/);
  assert.equal(unterNull(zeileAus('− 1', 1)!, 1), null, 'auf 0 geht');
  assert.equal(unterNull(zeileAus('0,5', 1)!, 1), null, 'kleiner als bisher, aber nicht unter 0');
});

import { pruefMarken, summenKarte } from '../src/module/ava/belegpruefung';
// Summen der Firma (wie bisher): Umsatzsteuer und Endsumme dürfen nach der Rechenleiter gerechnet sein – Abschlag mit 5 % Einbehalt
test('Summen-Karte: Endsumme nach Einbehalt gilt als richtig, falsche Summen werden korrigiert', () => {
  const lv = { id: 'lv', werte: { ma_prozent: 5 } }, q = { id: 'q', werte: { lv: 'lv', oz: '01.0010', art: 'normal', menge: 200 } };
  const ag = { id: 'ag', werte: { lv: 'lv', beauftragt: true } }, pr = { id: 'pr', werte: { angebot: 'ag', position: 'q', ep: 100 } };
  const st = (wert: number, y: number) => ({ seite: 1, rahmen: [0.8, y, 0.9, y + 0.01] as [number, number, number, number], wert });
  const re = (summen: Record<string, ReturnType<typeof st>>) => ({ id: 'r', werte: { lv: 'lv', art: 'abschlag', lfd: 1, status: 'offen', pruefweg: 'aufmass', auslese: JSON.stringify({ stellen: {}, summen }) } });
  const auf = { id: 'a', werte: { lv: 'lv', position: 'q', rechenweg: '100', basis: 0 } };
  const d = (r: ReturnType<typeof re>) => ({ lv, rechnungen: [r], positionen: [q], angebote: [ag], preise: [pr], aufmass: [auf], zeilen: [] });
  // Leistung 10.000 netto; die Firma zieht 5 % ab: 9.500 + 19 % = 1.805 → 11.305
  const richtig = re({ netto: st(10000, 0.5), ust: st(1805, 0.52), brutto: st(11305, 0.54) });
  const k = summenKarte(d(richtig), richtig);
  assert.deepEqual(k.zeilen.map((z) => [z.art, z.firma, z.geprueft, z.ok]), [['netto', 10000, 10000, true], ['ust', 1805, 1805, true], ['brutto', 11305, 11305, true]]);
  assert.equal(pruefMarken(d(richtig), richtig).korrekturen.filter((x) => !x.ohneStrich).length, 0, 'nichts durchgestrichen');
  // ohne Einbehalt auf der Rechnung (Firma rechnet brutto auf die ganze Leistung) gilt auch
  const ganz = re({ netto: st(10000, 0.5), ust: st(1900, 0.52), brutto: st(11900, 0.54) });
  assert.ok(summenKarte(d(ganz), ganz).zeilen.every((z) => z.ok), 'Umsatzsteuer und Endsumme auf die ganze Leistung');
  // falsch gerechnete Endsumme: durchgestrichen, darüber der Wert der Rechenleiter
  const falsch = re({ netto: st(10000, 0.5), brutto: st(12500, 0.54) });
  assert.deepEqual(pruefMarken(d(falsch), falsch).korrekturen.map((x) => x.text), ['11.305,00', 'Zahlbetrag lt. Prüfung: 11.305,00 €']);
});
test('Summen: vor dem ersten Aufmaß bleiben die Zahlen der Firma stehen (kein „0,00“)', () => {
  const lv = { id: 'lv', werte: {} }, q = { id: 'q', werte: { lv: 'lv', oz: '01.0010', art: 'normal', menge: 200 } };
  const r = { id: 'r', werte: { lv: 'lv', art: 'abschlag', lfd: 1, status: 'offen', pruefweg: 'aufmass', auslese: JSON.stringify({ stellen: {}, summen: { netto: { seite: 1, rahmen: [0.8, 0.5, 0.9, 0.51], wert: 10000 } } }) } };
  const d = { lv, rechnungen: [r], positionen: [q], angebote: [], preise: [], aufmass: [], zeilen: [] };
  const k = summenKarte(d, r);
  assert.deepEqual([k.begonnen, k.zeilen[0]!.geprueft, k.zeilen[0]!.ok, k.zahlbetragNetto], [false, null, null, null]);
  assert.equal(pruefMarken(d, r).korrekturen.length, 0, 'nichts durchgestrichen, kein Zahlbetrag');
});
