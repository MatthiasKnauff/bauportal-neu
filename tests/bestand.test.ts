// Bestand am Gebäude und am Bauteil: Welche Angaben zusammenpassen, und dass Vorhandenes weder Kosten noch LV-Positionen auslöst.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gilt } from '../src/kern/modell';
import { gebaeude } from '../src/module/gebaeudemodell/beipackzettel';
import { modellZeilen } from '../src/module/baukosten/rechnen';
import { bauteileInsLv } from '../src/module/ava/modellplan';

// Hierarchie der Angaben (20.12.2026): was andere Angaben ausschließen, erscheint nicht – Stellschraube „wenn“ an Feld und Option
test('Angaben zum Gebäude: Felder und Antworten fallen weg, wenn andere Angaben sie ausschließen', () => {
  const f = (n: string) => gebaeude.felder.find((x) => x.name === n)!;
  const optionen = (n: string, werte: Record<string, unknown>) => f(n).optionen!.filter((o) => !o.wenn || gilt({ ...f(n), wenn: o.wenn }, werte as never, gebaeude)).map((o) => o.wert).filter(Boolean);
  assert.deepEqual(optionen('dachform', { dach_oben: 'nichts' }), ['flach'], 'nichts über dem obersten Geschoss: nur Flachdach');
  assert.deepEqual(optionen('dachform', { dach_oben: 'ausgebaut' }), ['sattel', 'walm', 'pult'], 'ausgebautes Dach: kein Flachdach');
  assert.ok(!gilt(f('kellernutzung'), { keller: 'ohne' }, gebaeude) && gilt(f('kellernutzung'), { keller: 'gemauert' }, gebaeude), 'Kellernutzung nur mit Keller');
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
