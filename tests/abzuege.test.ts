// Abzüge als Rechenleiter (Wunsch 09.12.2026, wie im bisherigen Bauportal): Sollwerte wie in dessen Test (plattform_abzuege.py), von Hand gerechnet
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bedingungenAus, leiter } from '../src/module/ava/rechnung';

const umlage = JSON.stringify({ eigen: [{ id: 'ab12', name: 'Umlage Bauwasser', seite: 'netto', typ: 'pct', wert: 0.5, an: true }], aus: [] });
const b = (extra: Record<string, unknown> = {}) => bedingungenAus({ ve_prozent: 5, bauabzug: true, abzuege: umlage, ...extra }, { nachlass: 2 });
const re = (werte: Record<string, unknown>) => [{ id: 'r1', geloescht: false, werte: { art: 'schluss', betrag: 10000, strafe: 100, datum: '2026-10-10', ...werte } }];
const wert = (L: { titel: string; betrag: number }[], t: RegExp) => L.find((z) => t.test(z.titel))?.betrag;

test('Leiter: Nachlass, Umlage netto, Einbehalt, Umsatzsteuer, Vertragsstrafe, Bauabzugsteuer', () => {
  const L = leiter(re({}), 'r1', b());
  // 10.000 − 2 % = 9.800; Umlage 0,5 % = 49 → 9.751; Einbehalt 5 % = 487,55 → 9.263,45 netto
  assert.equal(wert(L, /Umlage Bauwasser/), -49);
  assert.equal(wert(L, /^Zahlbetrag netto$/), 9263.45);
  assert.equal(wert(L, /^Zahlbetrag$/), 11023.51);
  // Vertragsstrafe 100 € ohne Umsatzsteuer → 10.923,51; Bauabzugsteuer 15 % = 1.638,53 → 9.284,98
  assert.equal(wert(L, /Bauabzugsteuer/), -1638.53);
  assert.equal(wert(L, /^Auszahlung an die Firma$/), 9284.98);
});

test('je Rechnung abschalten: die Zeile steht da, zieht nichts ab und ist als abweichend markiert', () => {
  const L = leiter(re({ abzug: JSON.stringify({ an: { 'e:ab12': false, bauabzug: false } }) }), 'r1', b());
  const u = L.find((z) => /Umlage/.test(z.titel))!;
  assert.equal(u.betrag, 0); assert.equal(u.aus, true); assert.equal(u.abweichend, true);
  // ohne Umlage: 9.800 − 5 % = 9.310 netto
  assert.equal(wert(L, /^Zahlbetrag netto$/), 9310);
  assert.equal(L.find((z) => /Bauabzugsteuer/.test(z.titel))?.aus, true);
});

test('Abzug nur bei dieser Rechnung und Abzug brutto des Auftrags', () => {
  const abz = JSON.stringify({ eigen: [{ id: 'g1', name: 'Gegenforderung', seite: 'brutto', typ: 'eur', wert: 250, an: true }], aus: [] });
  const L = leiter(re({ strafe: null, abzug: JSON.stringify({ eigen: [{ id: 'x', text: 'Schadensersatz', typ: 'eur', wert: 100 }] }) }), 'r1', b({ abzuege: abz, bauabzug: false }));
  // 9.800 − 100 = 9.700; Einbehalt 5 % = 485 → 9.215 netto, brutto 10.965,85; Gegenforderung 250 € (Schlussrechnung) → 10.715,85
  assert.equal(wert(L, /Schadensersatz/), -100);
  assert.equal(wert(L, /^Zahlbetrag netto$/), 9215);
  assert.equal(wert(L, /Gegenforderung/), -250);
  assert.equal(wert(L, /^Auszahlung an die Firma$/), 10715.85);
  // in einer Abschlagsrechnung gilt der €-Abzug brutto nicht
  const A = leiter(re({ art: 'abschlag', strafe: null }), 'r1', b({ abzuege: abz, bauabzug: false }));
  assert.equal(A.some((z) => /Gegenforderung/.test(z.titel)), false);
});

test('Reihenfolge der Rechnungen: die laufende Nummer, nicht das Datum (Fehler 09.12.2026)', async () => {
  const { rechnungTitel } = await import('../src/module/ava/aufmass');
  const r = (id: string, lfd: string, datum: string, status: string) => ({ id, geloescht: false, werte: { art: 'abschlag', lfd, datum, status } });
  // zwei geprüfte ohne Datum, eine neue mit Datum: sie bleibt die dritte, die geprüften behalten ihre Nummern
  const R = [r('a', '1', '', 'geprueft'), r('b', '2', '', 'geprueft'), r('c', '3', '2026-12-15', 'offen')];
  assert.deepEqual(R.map((x) => rechnungTitel(x, R)), ['1. Abschlagsrechnung', '2. Abschlagsrechnung', '3. Abschlagsrechnung']);
});

test('§ 13b UStG je Rechnung: keine Umsatzsteuer, Zahlbetrag = netto, Hinweis in der Leiter (18.12.2026)', () => {
  const L = leiter(re({ ust_13b: true }), 'r1', b());
  assert.equal(wert(L, /^Zahlbetrag netto$/), 9263.45);
  assert.equal(wert(L, /^Zahlbetrag$/), 9263.45);
  assert.ok(L.some((z) => /§ 13b UStG/.test(z.titel) && z.hinweis && z.betrag === 0));
  assert.ok(!L.some((z) => /\+ Umsatzsteuer/.test(z.titel)));
  // Vertragsstrafe 100 → 9.163,45; Bauabzugsteuer 15 % = 1.374,52 → 7.788,93
  assert.equal(wert(L, /^Auszahlung an die Firma$/), 7788.93);
});
