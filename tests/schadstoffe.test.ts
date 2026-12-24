// Schadstoff-Verdacht (Entscheidung 22.12.2026): aus der Bauzeit folgt nur der Verdacht – daneben Analyse und möglicher Mehrpreis, nie in der Mitte
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { VorlageDaten } from '../src/module/gebaeudemodell/baukasten';
import { bauzeit } from '../src/module/gebaeudewissen/haeufigkeiten';
import { verdachtAn, verdachtKosten, type Verdachtsregel } from '../src/module/gebaeudewissen/schadstoffe';
import type { Lage } from '../src/module/gebaeudewissen/vergleich';

const regeln: Verdachtsregel[] = [
  { schadstoff: 'hbcd', arten: ['wdvs_daemmung'], material: 'eps', wird: 'eps_hbcd', vor: 2018, regelVor: 2015, grund: 'Flammschutzmittel in Polystyrol', quelle: 'LfU' },
  { schadstoff: 'asbest', arten: ['innenputz', 'wandfliesen'], vor: 1994, grund: 'Baubeginn vor dem 31.10.1993', quelle: 'GefStoffV' }];
// in der Form des Baukastens (394.07, 394.10), erfundene Nummern
const fassade: VorlageDaten = { fest: [['CONT', 0.01]], schichten: [
  { name: 'Fassade', optionen: [{ k: 'a', t: 'WDVS EPS bis 20 cm', teile: [['AB20', 1]], std: true, deckt: ['wdvs_daemmung', 'wdvs_putz'], material: 'eps', bis: 20 }, { k: 'b', t: 'WDVS EPS bis 20 cm, HBCD-haltig', teile: [['ABH20', 1]], deckt: ['wdvs_daemmung', 'wdvs_putz'], material: 'eps_hbcd', bis: 20, schadstoff: 'hbcd' }] },
  { name: 'Entsorgung', optionen: [{ k: 'c', t: 'EPS', teile: [['ENT', 0.01]], std: true, material: 'eps' }, { k: 'd', t: 'HBCD-haltig', teile: [['ENTH', 0.01]], material: 'eps_hbcd', schadstoff: 'hbcd' }] },
  { name: 'Analytik', optionen: [{ k: '', t: 'ohne', teile: [], std: true }, { k: 'e', t: 'HBCD-Analyse, 1 je 100 m²', teile: [['PROBE', 0.01]], schadstoff: 'hbcd' }] }] };
const putz: VorlageDaten = { fest: [], schichten: [{ name: 'Putz', optionen: [{ k: 'p', t: 'Innenputz abschlagen', teile: [['PUTZ', 1]], std: true, deckt: ['innenputz'] }] },
  { name: 'Analytik', optionen: [{ k: '', t: 'ohne', teile: [], std: true }, { k: 'q', t: 'Asbest-Analyse, 1 je 50 m²', teile: [['PROBEA', 0.02]], schadstoff: 'asbest' }] }] };
const lage = (id: string, art: string, mehr: Partial<Lage & { d: number }> = {}): Lage & { d?: number } => ({ id, name: id, text: id, teile: [], art: art as never, ...mehr });
const PREIS: Record<string, number> = { CONT: 400, AB20: 20, ABH20: 32, ENT: 300, ENTH: 900, PROBE: 200, PUTZ: 12, PROBEA: 150 }, preis = (c: string) => (PREIS[c] ? { von: PREIS[c]! * 0.8, mittel: PREIS[c]!, bis: PREIS[c]! * 1.2 } : null);

test('Verdacht: nur in der Bauzeit der Regel, nur an Schichten, die gehen; eine nachträgliche Dämmung ist möglich, nicht die Regel', () => {
  const wdvs = lage('daemmung', 'wdvs_daemmung', { material: 'eps', d: 0.12 });
  assert.deepEqual(verdachtAn(regeln, [fassade, putz], [wdvs, lage('putz', 'innenputz'), lage('stein', 'mauerwerk')], bauzeit('1995–2001')!).map((x) => [x.schadstoff, x.lage, x.regel]), [['hbcd', 'daemmung', true]]);
  assert.deepEqual(verdachtAn(regeln, [fassade, putz], [wdvs, lage('putz', 'innenputz')], bauzeit('1958–1968')!, new Set(['daemmung'])).map((x) => [x.schadstoff, x.lage, x.regel]), [['hbcd', 'daemmung', false], ['asbest', 'putz', false]]);
  assert.deepEqual(verdachtAn(regeln, [fassade], [wdvs], { von: 2020, bis: 2020, jahr: 2020 }), []);
  assert.deepEqual(verdachtAn(regeln, [fassade], [{ ...wdvs, material: 'mineralwolle' }], bauzeit('1995–2001')!), []);
});
test('Verdacht kostet: die Analyse, und bei Befund der Rückbau mit der Variante für den Schadstoff statt der gewöhnlichen', () => {
  const [v] = verdachtAn(regeln, [fassade, putz], [lage('daemmung', 'wdvs_daemmung', { material: 'eps', d: 0.12 })], bauzeit('1995–2001')!);
  assert.deepEqual([v!.analyse, v!.ohne, v!.mit], [[['PROBE', 0.01]], [['CONT', 0.01], ['AB20', 1], ['ENT', 0.01]], [['CONT', 0.01], ['ABH20', 1], ['ENTH', 0.01]]]);
  const k = verdachtKosten(v!, preis); assert.equal(k.analyse, 2); assert.ok(Math.abs(k.mehr!.von - (0.8 * 45 - 27)) < 1e-9 && Math.abs(k.mehr!.bis - (1.2 * 45 - 27)) < 1e-9);
  // der Baukasten hat eine Analyse, aber keine Variante für den Rückbau mit Asbest: Der Mehrpreis bleibt offen, geraten wird nicht
  const [a] = verdachtAn(regeln, [putz], [lage('putz', 'innenputz')], bauzeit('1958–1968')!); assert.deepEqual([a!.mit, verdachtKosten(a!, preis)], [null, { analyse: 3, mehr: null }]);
});
