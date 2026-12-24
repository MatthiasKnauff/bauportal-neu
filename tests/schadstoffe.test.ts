// Schadstoff-Verdacht (Entscheidung 22.12.2026): aus der Bauzeit folgt nur der Verdacht – daneben Analyse und möglicher Mehrpreis, nie in der Mitte
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { VorlageDaten } from '../src/module/gebaeudemodell/baukasten';
import { bauzeit } from '../src/module/gebaeudewissen/haeufigkeiten';
import { befundAmAufbau, befundAn, befundeAus, befundeJeTraeger, schadstoffregelnAus, verdachtAmHaus, verdachtAn, verdachtAnFlaechen, verdachtKosten, type Verdachtsregel } from '../src/module/gebaeudewissen/schadstoffe';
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
test('Verdacht am Haus: nur, wo etwas zurückgebaut wird, je Bauteil und Schadstoff einmal, auf die ganze Fläche; der Befund steht dabei', () => {
  const daemmung = lage('daemmung', 'wdvs_daemmung', { material: 'eps', d: 0.12 }), stein = lage('trag', 'mauerwerk'), zeit = bauzeit('1995–2001')!;
  const wand = (flaeche: number, rueckbau: { lage: string }[]) => ({ art: 'aussenwand', flaeche, bestand: [daemmung, stein], ziel: [lage('daemmung', 'wdvs_daemmung', { material: 'eps', d: 0.2, text: 'neu' }), stein], rueckbau });
  const haus = (bilder: ReturnType<typeof wand>[], befunde = {}) => verdachtAmHaus(regeln, { wand: fassade, dach: undefined, unten: undefined }, bilder, zeit, befunde, preis);
  assert.deepEqual(haus([wand(100, [])]), []);
  const [v, ...rest] = haus([wand(100, [{ lage: 'daemmung' }]), wand(50, [{ lage: 'daemmung' }])]);
  assert.deepEqual([rest.length, v!.teil, v!.schadstoff, v!.flaeche, v!.analyse, v!.regel, v!.befund, Math.round(v!.mehr!.von), Math.round(v!.mehr!.bis)], [0, 'wand', 'hbcd', 150, 300, false, null, Math.round(150 * (0.8 * 45 - 27)), Math.round(150 * (1.2 * 45 - 27))]);
  assert.equal(haus([wand(100, [{ lage: 'daemmung' }])], { wand: { hbcd: true } })[0]!.befund, true);
  // woraus die Dämmung ist, weiß niemand: möglich, falls sie aus diesem Material ist – nie „die Regel“
  assert.deepEqual(verdachtAn(regeln, [fassade], [lage('x', 'wdvs_daemmung', { d: 0.12 })], zeit).map((x) => [x.regel, x.falls]), [[false, 'eps']]);
});
test('Regeln kommen aus dem Katalog, Befunde aus den Aussagen am Gebäude – nur ein bestätigter ändert den Rückbau', () => {
  const eintrag = { bauteil: 'Schadstoff', aufbau: JSON.stringify({ regeln: [regeln[0], { ...regeln[0], schadstoff: 'gibt_es_nicht' }] }) };
  assert.deepEqual(schadstoffregelnAus([eintrag, { bauteil: 'Außenwand', aufbau: '{}' }, { bauteil: 'Schadstoff', aufbau: 'kaputt' }]), [regeln[0]]);
  const b = befundeAus([{ werte: { eigenschaft: 'schadstoff_wand_hbcd', wort: 'ja', zustand: 'bestand' } }, { werte: { eigenschaft: 'schadstoff_dach_kmf', wort: 'nein', zustand: 'bestand' } }, { werte: { eigenschaft: 'baujahr', wort: '1970', zustand: 'bestand' } }]);
  assert.deepEqual(b, { wand: { hbcd: true }, dach: { kmf: false } });
  const l = lage('daemmung', 'wdvs_daemmung', { material: 'eps' });
  assert.deepEqual([befundAn(regeln, b.wand)(l), befundAn(regeln, b.dach)(l), befundAn(regeln, undefined)(l), befundAn(regeln, b.wand)(lage('p', 'innenputz'))], [{ material: 'eps_hbcd', verdacht: ['hbcd'] }, { verdacht: [] }, { verdacht: [] }, { verdacht: [] }]);
});
test('Verdacht an Raumflächen: je heutigem Aufbau und Schadstoff einmal, auf seine ganze Menge; ein Befund wählt im Rückbau die Variante dafür', async () => {
  const { raumlagen, raumleistungen } = await import('../src/module/gebaeudewissen/raumvergleich'), { abbruchVon } = await import('../src/module/gebaeudewissen/abbruch');
  const s = (...l: [string, string][]) => l.map(([id, material], i) => ({ id, werte: { material, reihe: i + 1 } })), wolle: Verdachtsregel = { schadstoff: 'kmf', arten: ['daemmung'], material: 'mineralwolle', wird: 'kmf_alt', vor: 2001, regelVor: 1996, grund: 'Mineralwolle vor Juni 2000', quelle: 'TRGS 521' };
  const o = (t: string, code: string, mehr: object) => ({ k: t, t, teile: [[code, 1] as [string, number]], ...mehr });
  const ab: VorlageDaten & { code: string } = { code: '394.16', fest: [], schichten: [{ name: 'Dämmung', optionen: [o('Mineralwolle', 'MW', { deckt: ['daemmung'], material: 'mineralwolle', std: true }), o('alte Mineralwolle', 'KMF', { deckt: ['daemmung'], material: 'kmf_alt', schadstoff: 'kmf' })] }] };
  const alt = { name: 'Holzboden auf Wolle', fest: [], schichten: s(['1', 'Mineralwolle 60 mm']) }, neu = { name: 'Holzfaser', fest: [], schichten: s(['2', 'Holzfaserplatte 60 mm']) }, preise: Record<string, number> = { MW: 5, KMF: 20 }, p = (c: string) => ({ von: preise[c]!, mittel: preise[c]!, bis: preise[c]! * 2 });
  const zeit = bauzeit('1969–1978')!, lagen = raumlagen('boden', alt), flaeche = (menge: number) => ({ traeger: 'a1', art: 'aufbau' as const, titel: alt.name, menge, einheit: 'm2', lagen, zeit });
  // zwei Räume, ein Aufbau: eine Zeile mit der Summe – möglich, nicht die Regel (die Dämmung kann später dazugekommen sein)
  const [v, ...rest] = verdachtAnFlaechen([wolle], [ab], [flaeche(10), flaeche(4)], new Map(), p); assert.deepEqual([rest.length, v!.menge, v!.regel, v!.befund, v!.mehr], [0, 14, false, null, { von: 210, bis: 490 }]);
  assert.deepEqual(verdachtAnFlaechen([wolle], [ab], [{ ...flaeche(10), zeit: { von: 2005, bis: 2005, jahr: 2005 } }], new Map(), p), []);
  // der Befund hängt am Aufbau; die stärkere Aussage steht vorn
  const befunde = befundeJeTraeger([{ werte: { traeger: 'a1', eigenschaft: befundAmAufbau('kmf'), wort: 'ja', zustand: 'bestand' } }, { werte: { traeger: 'a1', eigenschaft: befundAmAufbau('kmf'), wort: 'nein', zustand: 'bestand' } }, { werte: { traeger: 'a1', eigenschaft: 'schadstoff_wand_kmf', wort: 'ja', zustand: 'bestand' } }]);
  assert.deepEqual([...befunde], [['a1', { kmf: true }]]); assert.equal(verdachtAnFlaechen([wolle], [ab], [flaeche(10)], befunde, p)[0]!.befund, true);
  const raum = { id: 'r1', werte: { name: 'Flur', flaeche: 10, zustand: 'bestand' }, teile: { boden: { bestand: 'a1', ziel: 'a2' } } as never }, rueckbau = (befund?: Parameters<typeof raumleistungen>[4]) => raumleistungen([raum], (id) => ({ a1: alt, a2: neu })[id], [ab], [], befund).find((x) => x.art === 'rueckbau')!.schichten.flatMap((x) => x.teile.map(([c]) => c));
  assert.deepEqual([rueckbau(), rueckbau((id) => befundAn([wolle], befunde.get(id)))], [['MW'], ['KMF']]);
  // … auch am Bauteil, das abgebrochen wird
  const decke = { art: 'decke', name: 'Decke', einheit: 'm2' }; assert.deepEqual([abbruchVon(decke, alt.schichten, [ab]), abbruchVon(decke, alt.schichten, [ab], befundAn([wolle], { kmf: true }))].map((x) => x.flatMap((y) => y.teile.map(([c]) => c))), [['MW'], ['KMF']]);
});
