import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pauschalZahlungText, preisText, verguetungHinweise, verguetungText, zahlungsplanLesen, zahlungsplanPruefen, ZAHLUNGSPLAN_VORGABE } from '../src/module/ava/verguetung';
import { vertragAusDaten } from '../src/module/ava/vertrag';

test('Zahlungsplan: lesen und prüfen', () => {
  assert.deepEqual(zahlungsplanLesen('30 % nach Baubeginn\nohne Anteil\n12,5% nach Abnahme').map((r) => [r.anteil, r.nachAbnahme]), [[30, false], [12.5, true]]);
  assert.deepEqual(zahlungsplanPruefen(ZAHLUNGSPLAN_VORGABE, true), []);
  assert.match(zahlungsplanPruefen('50 % Beginn\n40 % Ende', false)[0]!, /90 % statt 100 %/);
  assert.match(zahlungsplanPruefen('50 % Beginn\n45 % Ende\n5 % nach Abnahme', true).join(), /650m/);
  assert.deepEqual(zahlungsplanPruefen('50 % Beginn\n45 % Ende\n5 % nach Abnahme', false), []);
});
test('Vergütungstexte: Einheitspreis bleibt, Pauschal mit Rechtsgrundlagen', () => {
  assert.match(verguetungText({ form: 'ep', pauschalsumme: null, summe: 1000, nachlass: 0, lvName: 'Rohbau', bgb: false }), /^Einheitspreisvertrag/);
  const d = verguetungText({ form: 'detailpauschal', pauschalsumme: 95000, summe: 100000, nachlass: 0, lvName: 'Rohbau', bgb: false });
  assert.match(d, /Detail-Pauschale\)\. Pauschalpreis: 95\.000,00 €/); assert.match(d, /§ 2 Abs\. 7 Nr\. 1 VOB\/B/); assert.match(d, /§ 2 Abs\. 4, 5 und 6/);
  const g = verguetungText({ form: 'globalpauschal', pauschalsumme: null, summe: 100000, nachlass: 0, lvName: 'Rohbau', bgb: true });
  assert.match(g, /Global-Pauschale/); assert.match(g, /650b, 650c BGB/); assert.match(g, /im Einzelnen ausgehandelt/); assert.doesNotMatch(g, /VOB\/B/);
  assert.equal(pauschalZahlungText('ep', 'zahlungsplan', '', false, false), null);
  assert.match(pauschalZahlungText('detailpauschal', 'zahlungsplan', '30 % nach Baubeginn', false, false)!, /– 30 % nach Baubeginn/);
  assert.match(pauschalZahlungText('detailpauschal', 'leistungsstand', '', true, true)!, /90 %.*650m/s);
  assert.match(preisText('globalpauschal', 1234.5), /Global-Pauschalpreis € 1\.234,50/);
  assert.equal(verguetungHinweise('detailpauschal', 'unternehmen').length, 0);
  assert.equal(verguetungHinweise('globalpauschal', 'oeffentlich').length, 2);
});
test('Bauvertrag nimmt die Vergütung aus dem Protokoll vor dem LV', () => {
  const v = vertragAusDaten({ agArt: 'unternehmen', lv: { name: 'Dach', verguetung: 'ep' }, summe: 5000, protokoll: { verguetung: 'detailpauschal', pauschalsumme: 4800, abrechnung: 'zahlungsplan', zahlungsplan: '100 % nach Abnahme' } });
  assert.match(String(v.verguetung), /Detail-Pauschale\)\. Pauschalpreis: 4\.800,00/);
  assert.match(String(v.zahlung), /Zahlungsplan.*100 % nach Abnahme/s);
  assert.match(String(vertragAusDaten({ agArt: 'unternehmen', lv: { name: 'Dach' }, summe: 5000 }).verguetung), /^Einheitspreisvertrag/);
});
