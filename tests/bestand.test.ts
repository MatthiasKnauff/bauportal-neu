// Bestand am Gebäude und am Bauteil: Welche Angaben zusammenpassen, und dass Vorhandenes weder Kosten noch LV-Positionen auslöst.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gilt } from '../src/kern/modell';
import { gebaeude } from '../src/module/gebaeudemodell/beipackzettel';
import { modellZeilen } from '../src/module/baukosten/rechnen';
import { bauteileInsLv } from '../src/module/ava/modellplan';

// Kellerfrage (Wunsch 21.12.2026): nur wenn der Keller erneuert wird; ohne „Keller“ zählt eine frühere Antwort nicht
test('Bestand: Kellerfrage nur mit „Keller“ unter „Was wird erneuert?“', () => {
  const f = gebaeude.felder.find((x) => x.name === 'bestandskeller')!;
  assert.equal(gilt(f, { massnahme: 'kernsanierung', bereiche: 'baeder,elektro' }, gebaeude), false);
  assert.equal(gilt(f, { massnahme: 'kernsanierung', bereiche: 'baeder,keller' }, gebaeude), true);
});

// Hierarchie der Angaben (20.12.2026): was andere Angaben ausschließen, erscheint nicht – Stellschraube „wenn“ an Feld und Option
test('Angaben zum Gebäude: Felder und Antworten fallen weg, wenn andere Angaben sie ausschließen', () => {
  const f = (n: string) => gebaeude.felder.find((x) => x.name === n)!;
  const optionen = (n: string, werte: Record<string, unknown>) => f(n).optionen!.filter((o) => !o.wenn || gilt({ ...f(n), wenn: o.wenn }, werte as never, gebaeude)).map((o) => o.wert).filter(Boolean);
  assert.deepEqual(optionen('dachform', { dach_oben: 'nichts' }), ['flach'], 'nichts über dem obersten Geschoss: nur Flachdach');
  assert.deepEqual(optionen('dachform', { dach_oben: 'ausgebaut' }), ['sattel', 'walm', 'pult'], 'ausgebautes Dach: kein Flachdach');
  assert.deepEqual(optionen('dachdeckung', { dachform: 'flach' }), ['bitumen', 'kunststoff', 'gruen'], 'Flachdach: keine Ziegel');
  assert.deepEqual(optionen('dachdeckung', { dachform: 'sattel' }), ['ziegel', 'schiefer', 'metall'], 'Satteldach: keine Bahnen');
  assert.ok(!optionen('fassade', { tragwerk: 'holzrahmen' }).includes('putz') && optionen('fassade', { tragwerk: 'massiv' }).includes('putz'), 'Putz direkt nur auf Massivbau');
  assert.ok(!optionen('heizung', { massnahme: 'neubau' }).includes('bleibt') && optionen('heizung', { massnahme: 'anbau,umbau' }).includes('bleibt'), '„unverändert“ nur im Bestand (auch bei mehreren Maßnahmen)');
  assert.ok(!gilt(f('grundwasser'), { keller: 'ohne' }, gebaeude) && gilt(f('grundwasser'), { keller: 'wu' }, gebaeude), 'Grundwasser nur mit Keller');
  assert.ok(!gilt(f('kellernutzung'), { keller: 'ohne' }, gebaeude) && gilt(f('kellernutzung'), { keller: 'gemauert' }, gebaeude), 'Kellernutzung nur mit Keller');
  assert.ok(!gilt(f('dachfenster'), { dach_oben: 'kalt' }, gebaeude) && gilt(f('dachfenster'), { dach_oben: 'ausgebaut' }, gebaeude), 'Dachflächenfenster nur im ausgebauten Dach');
  assert.ok(!gilt(f('kamin'), { heizung: 'gas' }, gebaeude) && gilt(f('kamin'), { heizung: 'wp_luft' }, gebaeude), 'Kaminofen nicht, wenn Gas schon einen Schornstein hat');
  assert.ok(!gilt(f('waermeverteilung'), { heizung: 'bleibt' }, gebaeude), 'Wärmeerzeuger unverändert: keine Frage nach der Verteilung');
  assert.ok(!gilt(f('garage'), { massnahme: 'umbau' }, gebaeude) && gilt(f('garage'), { massnahme: 'neubau' }, gebaeude), 'Garage nur bei Neubau/Anbau');
});

// Zustand am Bauteil (21.12.2026): Bestand steht im Modell, kostet aber nichts und kommt nicht ins LV (vorher nur „(Bestand)“ im Namen –
// die Kostenberechnung zählte die Wand als Bauteil ohne Preis und schlug „Preis eintragen“ vor)
test('Bauteil im Bestand: keine Kostenzeile, keine LV-Position', () => {
  const B = [{ id: 'b1', werte: { name: 'Außenwand', art: 'aussenwand', menge: 50, einheit: 'm2', aufbau: 'a1', zustand: 'bestand' } },
    { id: 'b2', werte: { name: 'Innenwand neu', art: 'innenwand', menge: 20, einheit: 'm2', aufbau: 'a1' } }];
  const A = { a1: { id: 'a1', werte: { name: 'Mauerwerk' } } };
  assert.deepEqual(modellZeilen(B as never, A as never, [], {}, {}, () => 1).map((z) => z.schluessel), ['b2']);
  assert.ok(!bauteileInsLv(B as never, A as never, [], {}).some((z) => z.herkunft.includes('b1')), 'Bestand nicht im LV');
});
