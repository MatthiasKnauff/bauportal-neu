// Vergabe aufgehoben, Nachträge oder Rechnungen sind geblieben (wie im bisherigen Bauportal, 11.12.2026): der Auftrag ruht – seine
// Rechnungen und Nachträge zählen nicht (Kostenkontrolle, Prognose).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kostenZeile, lvZahlenAus } from '../src/module/ava/zahlen';

const z = (id: string, werte: Record<string, unknown>) => ({ id, werte }) as never;
test('Ruhender Auftrag: Rechnungen und Nachträge zählen nicht, mit „Wieder beauftragen“ wieder', () => {
  const daten = (lvWerte: Record<string, unknown>, beauftragt: boolean) => ({
    lv: z('l', { nummer: '01', ...lvWerte }),
    positionen: [z('p1', { lv: 'l', oz: '01.0010', art: 'normal', menge: 10, einheit: 'm²', ep: 8 }), z('n1t', { lv: 'l', oz: 'N1', art: 'titel', nachtrag: 'n1' }), z('n1p', { lv: 'l', oz: 'N1.0010', art: 'normal', menge: 2, einheit: 'St', ep: 50, nachtrag: 'n1' })],
    angebote: [z('a', { lv: 'l', bieter: 'k', beauftragt })], preise: [z('x', { angebot: 'a', position: 'p1', ep: 7 })],
    nachtraege: [z('n1', { lv: 'l', nummer: 'N1', stand: 'beauftragt' })],
    rechnungen: [z('r', { lv: 'l', art: 'abschlag', datum: '2026-05-01', geprueft: 50, status: 'geprueft', pruefweg: 'ohne' })], aufmass: [] });
  const an = lvZahlenAus(daten({}, true)), ruht = lvZahlenAus(daten({ auftrag_ruht: 'a' }, false));
  assert.equal(an.rechnungen, 1); assert.ok(an.abgerechnet > 0, 'beauftragt: die Rechnung zählt'); assert.equal(an.stand.beauftragt, 100, 'beauftragt: der Nachtrag zählt');
  assert.deepEqual([ruht.auftrag, ruht.rechnungen, ruht.abgerechnet, ruht.stand.beauftragt], [undefined, 0, 0, 0], 'ruht: kein Auftrag, keine Rechnung, kein Nachtrag in den Zahlen');
  const k = kostenZeile(ruht);
  assert.deepEqual([k.auftrag, k.nachtraege, k.abgerechnet, k.offen], [null, null, null, null], 'Kostenkontrolle: die Zeile steht wie nicht vergeben');
});
