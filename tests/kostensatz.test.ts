// Kostensatz aus dem Gehalt (module/personal/kostensatz.ts): die Rechnung wie im bisherigen Bauportal, Werte ab Werk und leere Einstellungen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kostensatz, personalwerte, PERSONAL_AB_WERK } from '../src/module/personal/kostensatz';

test('Kostensatz aus dem Gehalt wie bisher: Brutto × 12 × (1 + AG-Anteil) ÷ Stunden ohne Urlaub, Feiertage und Ausfall', () => {
  // 40 h an 5 Tagen, 30 Tage Urlaub, 10 Feiertage: 2080 − 320 = 1760 h, davon 95 % = 1672 h; 3800 × 12 × 1,21 = 55 176 € → 33,00 €/h
  assert.equal(kostensatz(3800, { soll: 40, tage: 5, urlaub: 30 }), 33);
  assert.equal(kostensatz(3800, { soll: 40, tage: 0, urlaub: 30 }), 33);   // ohne Arbeitstage: 5
  assert.equal(kostensatz(0, { soll: 40, tage: 5, urlaub: 30 }), null);   // ohne Gehalt bleibt der Satz von Hand
  assert.equal(kostensatz(3800, { soll: 0, tage: 5, urlaub: 30 }), null);
  assert.equal(kostensatz(3800, { soll: 40, tage: 5, urlaub: 30 }, { ag: 0, ausfall: 0, feiertage: 0 }), Math.round((45600 / 1840) * 100) / 100);
  assert.deepEqual(personalwerte({ ag_pct: '', ausfall_pct: null, feiertage: 12 }), { ...PERSONAL_AB_WERK, feiertage: 12 });
});
