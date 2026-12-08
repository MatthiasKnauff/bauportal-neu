// Verrechnungslöhne des Büros (Entscheidung 05.12.2026): Lohnanteil mit dem Büro-Lohn, Stoff und Gerät über Index und Regionalfaktor
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { katalogLohn, loehneLesen, preisMitLohn } from '../src/module/kataloge/umrechnung';

test('Katalogpreis mit dem Verrechnungslohn des Büros', () => {
  // wie bisher: EP = 0,5 h × 60 €/h + (10 + 2) × 1,12 = 43,44
  const w = { gewerk: 'rohbau', stunden: 0.5, stoff: 10, geraet: 2, ep_von: 34.75, ep_mittel: 43.44, ep_bis: 56.47 };
  const u = { faktor: 1.1, text: '' };
  assert.equal(katalogLohn(w), 60);
  assert.equal(preisMitLohn(w, 'ep_mittel', u, {}), 47.78, 'ohne eigenen Lohn: der ganze Preis über Index und Region');
  assert.equal(preisMitLohn(w, 'ep_mittel', u, { rohbau: 70 }), 49.78, '0,5 × 70 + 13,44 × 1,1');
  assert.equal(preisMitLohn(w, 'ep_bis', u, { rohbau: 70 }), 64.72, 'bis im selben Verhältnis');
  assert.equal(preisMitLohn({ ...w, gewerk: 'ausbau' }, 'ep_mittel', u, { rohbau: 70 }), 47.78, 'anderes Gewerk: Katalog');
  assert.deepEqual(loehneLesen('{"rohbau":"70","x":-1,"y":"a"}'), { rohbau: 70 });
  assert.deepEqual(loehneLesen('kaputt'), {});
});

test('Preiswahl beim Übernehmen aus den Katalogen: tief · mittel · hoch · eigene – fehlt der gewählte, gilt der mittlere', async () => {
  const { preisNachWahl } = await import('../src/module/kataloge/erfahrung');
  const k = { von: 80, mittel: 100, bis: 130 }, e = (ep: number, datum: string, art: 'auftrag' | 'median' | 'hand' = 'auftrag') => ({ ep, datum, art, projekt: null, firma: null, menge: null, notiz: '' });
  const eigene = [e(95, '2026-11-01'), e(70, '2026-06-01', 'median'), e(105, '2026-01-01', 'hand'), e(90, '2025-08-01')];
  assert.equal(preisNachWahl('aus', k, eigene), null);
  assert.deepEqual([preisNachWahl('von', k, []), preisNachWahl('mittel', k, []), preisNachWahl('bis', k, [])], [80, 100, 130]);
  assert.equal(preisNachWahl('von', { von: null, mittel: 100, bis: null }, []), 100, 'ohne Spanne: der mittlere');
  assert.equal(preisNachWahl('eigen_neu', k, eigene), 95, 'der neueste eigene');
  assert.equal(preisNachWahl('eigen_median', k, eigene), 95, 'Median aus Aufträgen und notierten (95, 105, 90), ohne den Median der Angebote');
  assert.equal(preisNachWahl('eigen_median', k, []), 100, 'keine eigenen: der mittlere');
});
