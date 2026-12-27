import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Bestandsbibliothek } from '../src/module/gebaeudewissen/bestand';
import { gesuchteAngaben, inTeilen, unterlageFrage, unterlagePruefen } from '../src/module/gebaeudewissen/unterlagen';

const o = (w: string, d = 0) => ({ w, d, ueblich: true });
const bestand = { wand: { einschalig: [{ name: 'Mauerwerk', eig: 'wandbaustoff', eigDicke: 'dicke_cm', optionen: [o('Hochlochziegel', 30), o('Kalksandstein', 24)] }], zweischalig: [] }, fenster: { einscheiben: [{ name: 'Fenster', eig: 'rahmen', optionen: [o('Holz')] }] } } as unknown as Bestandsbibliothek;
const gesucht = gesuchteAngaben(bestand, 2026);
const TEXT = 'Baubeschreibung\nAußenwände aus Hochlochziegel, 36,5 cm dick, beid-\nseitig verputzt.\nDach: Mineralwolle, 8 cm zwischen den Sparren.\nHeizung: Ölkessel im Keller, Baujahr des Hauses 1962.';
const pruefen = (...angaben: unknown[]) => unterlagePruefen({ angaben }, gesucht, TEXT);

test('Unterlage: gefragt wird nach dem, was der Katalog kennt', () => {
  assert.deepEqual(gesucht.find((g) => g.eigenschaft === 'wandbaustoff')?.werte, ['Hochlochziegel', 'Kalksandstein']);
  assert.equal(gesucht.some((g) => g.eigenschaft === 'kellerdecke'), false, 'ohne Werte im Katalog keine Frage');
  const f = unterlageFrage(gesucht, TEXT);
  assert.match(f, /^heizung: Heizung = .*oelkessel \(Ölkessel \(Zentralheizung\)\)/m); assert.match(f, /^dicke_cm: Dicke des Mauerwerks = Zahl in cm$/m); assert.ok(f.endsWith(TEXT));
  assert.ok(unterlageFrage(gesuchteAngaben(bestand, 2026), 'x'.repeat(14000)).length < 20000, 'mit einem Teil der Unterlage unter der Grenze des KI-Ausgangs');
});

test('Unterlage: Es zählt nur, was als Wert möglich ist und so in der Unterlage steht', () => {
  const r = pruefen({ kennung: 'heizung', wert: 'oelkessel', stelle: 'Heizung: Ölkessel im Keller' }, { kennung: 'dicke_cm', wert: '36,5', stelle: 'Hochlochziegel, 36,5 cm dick, beidseitig verputzt' }, { kennung: 'baujahr', wert: 1962, stelle: 'Baujahr des Hauses 1962' },
    { kennung: 'gedaemmt', wert: 'nein', stelle: 'Die Außenwand ist nicht gedämmt' }, { kennung: 'heizung', wert: 'kernfusion', stelle: 'Heizung: Ölkessel' }, { kennung: 'dicke_cm', wert: 365, stelle: '36,5 cm dick' }, { kennung: 'farbe', wert: 'rot', stelle: 'verputzt' }, { kennung: 'rahmen', wert: 'Holz', stelle: '' }, null);
  assert.deepEqual(r.gefunden.map((x) => [x.eigenschaft, x.wert]), [['baujahr', 1962], ['dicke_cm', 36.5], ['heizung', 'oelkessel']], 'in der Reihenfolge der Fragen, die Silbentrennung stört nicht'); assert.equal(r.verworfen, 6);
  assert.deepEqual([unterlagePruefen(null, gesucht, TEXT), unterlagePruefen({ angaben: 'nichts' }, gesucht, TEXT)], [{ gefunden: [], verworfen: 0 }, { gefunden: [], verworfen: 0 }]);
});

test('Unterlage: Eine Dämmstärke sagt auch, dass gedämmt ist; zwei Werte stehen beide da', () => {
  const s = 'Mineralwolle, 8 cm zwischen den Sparren';
  assert.deepEqual(pruefen({ kennung: 'dach_daemmung_cm', wert: 8, stelle: s }).gefunden, [{ eigenschaft: 'dach_gedaemmt', wert: 'ja', stelle: s }, { eigenschaft: 'dach_daemmung_cm', wert: 8, stelle: s }]);
  assert.deepEqual(pruefen({ kennung: 'dicke_cm', wert: 36.5, stelle: '36,5 cm' }, { kennung: 'dicke_cm', wert: 8, stelle: 'Mineralwolle, 8 cm' }, { kennung: 'dicke_cm', wert: 8, stelle: 'Mineralwolle, 8 cm' }).gefunden.map((x) => x.wert), [36.5, 8]);
});

test('Unterlage: lange Texte in Teilen, getrennt zwischen Zeilen, nichts geht verloren', () => {
  assert.deepEqual(inTeilen(['aaaa', 'bbbb', 'cc'], 9), ['aaaa\nbbbb', 'cc']); assert.deepEqual(inTeilen([], 9), []); assert.deepEqual(inTeilen(['', ' '], 9), []);
  assert.equal(inTeilen(['x'.repeat(25)], 10).join(''), 'x'.repeat(25)); assert.ok(inTeilen(['x'.repeat(25), 'y'], 10).every((t) => t.length <= 10));
});
