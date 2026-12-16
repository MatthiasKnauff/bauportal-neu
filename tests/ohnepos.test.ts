// Rechnung der Firma: Zeilen ohne Ordnungszahl (wie bisher „In der PDF ohne LV-Position“) lesen und übernehmen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ohneOzAus, ohneOzBefehle, type Auslese, type LeseZeile } from '../src/module/ava/rechnungimport';

const z = (text: string, zahlen: number[] = []): LeseZeile => ({ seite: 0, x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.22, text, zahlen: zahlen.map((w, i) => [0.5 + i * 0.1, 0.2, 0.55 + i * 0.1, 0.22, w] as [number, number, number, number, number]) });

test('Rechnung: Zeilen ohne OZ – nur Leistungen mit Menge × EP = Betrag, keine Summen', () => {
  const zeilen = [
    z('01.0010 Mauerwerk 10,000 m2 50,00 500,00', [10, 50, 500]),
    z('Facharbeiter Std. 8,000 h 52,50 420,00', [8, 52.5, 420]),
    z('Kleinmaterial 1 psch 35,00 35,00', [1, 35, 35]),
    z('Zwischensumme netto 955,00', [955]),
    z('Musterstraße 12 45127 Essen', [12, 45127]),
    z('Rabatt 3 2 5', [3, 2, 5]),   // 3 × 2 ≠ 5
  ];
  const aus = ohneOzAus(zeilen, [{ art: 'normal', oz: '01.0010', kurztext: 'Mauerwerk', langtext: '', menge: 10, einheit: 'm2', ep: 50, gp: 500, zeilen: [0] }]);
  assert.deepEqual(aus.map((x) => [x.text, x.menge, x.einheit, x.ep, x.gp]), [['Facharbeiter Std.', 8, 'h', 52.5, 420], ['Kleinmaterial', 1, 'psch', 35, 35]]);
  assert.equal(aus[0]!.seite, 1);
});

test('Rechnung: Zeilen ohne OZ übernehmen – vier Wege', () => {
  const auslese: Auslese = { stellen: {}, summen: {}, zeilen: [{ text: 'Facharbeiter', menge: 8, einheit: 'h', ep: 52.5, gp: 420, seite: 1, zeile: [0, 0, 1, 1] }, { text: 'Material', menge: 1, einheit: 'psch', ep: 35, gp: 35, seite: 1, zeile: [0, 0, 1, 1] }] };
  const r = { id: 're', werte: { projekt: 'p', lv: 'l', nummer: '17' } };
  let n = 0; const id = () => `k${++n}`;
  const pos: { id: string; werte: Record<string, string> }[] = [{ id: 'a', werte: { oz: '01.0010', art: 'normal' } }, { id: 'b', werte: { oz: '01.0020', art: 'normal' } }, { id: 'c', werte: { oz: 'N1.0010', art: 'normal', nachtrag: 'n1' } }];
  const frei = ohneOzBefehle('frei', r, auslese, { positionen: pos, auftrag: null }, id);
  assert.deepEqual(frei.length, 1); assert.equal(frei[0]!.werte!.geprueft, 455); assert.equal(frei[0]!.werte!.pruefweg, 'ohne');
  assert.equal(JSON.parse(String(frei[0]!.werte!.auslese)).uebernommen, 'frei');
  const sl = ohneOzBefehle('stundenlohn', r, auslese, { positionen: pos, auftrag: null }, id);
  assert.equal(sl[0]!.werte!.art, 'stundenlohn'); assert.equal(sl.filter((b) => b.objekt === 'rechnungszeile').length, 2);
  const lv = ohneOzBefehle('positionen', r, auslese, { positionen: pos, auftrag: 'ang' }, id);
  assert.deepEqual(lv.filter((b) => b.objekt === 'lv_position').map((b) => b.werte!.oz), ['01.0030', '01.0040'], 'hinter der letzten Position, nicht hinter dem Nachtrag');
  assert.equal(lv.filter((b) => b.objekt === 'angebot_preis').length, 2);
  assert.deepEqual(lv.filter((b) => b.objekt === 'rechnungsmenge').map((b) => b.werte!.menge), [8, 1]);
  const nt = ohneOzBefehle('nachtrag', r, auslese, { positionen: pos, auftrag: null, nachtrag: { id: 'n2', nr: 'N2' } }, id);
  assert.deepEqual(nt.filter((b) => b.objekt === 'lv_position').map((b) => [b.werte!.oz, b.werte!.art, b.werte!.nachtrag]), [['N2', 'titel', 'n2'], ['N2.0010', 'normal', 'n2'], ['N2.0020', 'normal', 'n2']]);
  assert.equal(nt.filter((b) => b.objekt === 'angebot_preis').length, 0, 'ohne Auftrag kein Preis');
});

test('Rechnung: Zeilen ohne OZ per KI zuordnen – Frage, Antwort lesen, Menge zur Menge laut Firma', async () => {
  const { zuordnenFrage, zuordnenLesen, zuordnenBefehle, offeneZeilen, ohneOzBefehle } = await import('../src/module/ava/rechnungimport');
  const a: Auslese = { stellen: {}, summen: {}, zeilen: [{ text: 'Wände nachstreichen', menge: 12, einheit: 'm²', ep: 8, gp: 96, seite: 1, zeile: [0, 0, 1, 1] }, { text: 'Kleinmaterial', menge: 1, einheit: 'psch', ep: 35, gp: 35, seite: 1, zeile: [0, 0, 1, 1] }] };
  const pos: { id: string; werte: Record<string, string> }[] = [{ id: 't', werte: { oz: '01', art: 'titel', kurztext: 'Innen' } }, { id: 'p1', werte: { oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', einheit: 'm²' } }];
  const f = zuordnenFrage(a, pos);
  assert.match(f, /1: Wände nachstreichen \| 12 m²/); assert.match(f, /01\.0010: Wände streichen \(m²\)/); assert.doesNotMatch(f, /01: Innen/);
  const v = zuordnenLesen('```json\n{"zuordnung":[{"zeile":1,"oz":"01.0010","p":0.92,"grund":"gleiche Leistung"},{"zeile":2,"oz":"","p":0},{"zeile":2,"oz":"99.9"}]}\n```', pos);
  assert.deepEqual([...v.entries()], [[0, { position: 'p1', p: 0.92, grund: 'gleiche Leistung' }]]);
  const r = { id: 're', werte: { projekt: 'p', lv: 'l' } };
  const b = zuordnenBefehle(r, a, 0, 'p1', { id: 'm', werte: { menge: 200 } }, () => 'x');
  assert.equal(b[1]!.werte!.menge, 212, 'zur vorhandenen Menge laut Firma dazu');
  const neu = JSON.parse(String(b[0]!.werte!.auslese)) as Auslese;
  assert.equal(neu.zeilen![0]!.pos, 'p1'); assert.equal(offeneZeilen(neu).length, 1);
  assert.equal(ohneOzBefehle('frei', r, neu, { positionen: pos, auftrag: null }, () => 'y')[0]!.werte!.geprueft, 35, 'die zugeordnete Zeile zählt nicht mehr');
});

test('Rechnung ohne Auftrag mit Positionen → eigenes LV, vergeben, Rechnung als Schlussrechnung dorthin (16.12.2026)', async () => {
  const { lvAusRechnung } = await import('../src/module/ava/rechnungimport');
  const auslese: Auslese = { stellen: {}, summen: {}, zeilen: [{ text: 'Estrich CT-C25', menge: 80, einheit: 'm2', ep: 24, gp: 1920, seite: 1, zeile: [0, 0, 1, 1] }, { text: 'Randdämmstreifen', menge: 60, einheit: 'm', ep: 1.5, gp: 90, seite: 1, zeile: [0, 0, 1, 1] }] };
  const r = { id: 're', werte: { projekt: 'p', lv: 'sam', nummer: '4711', datum: '2026-12-10' } };
  let n = 0; const id = () => `k${++n}`;
  const b = lvAusRechnung(r, auslese, { firma: 'f', firmaName: 'Estrich Kalt', kostengruppe: '352', sammel: { lv: 'sam', auftrag: 'samA' } }, id);
  const lv = b.find((x) => x.objekt === 'lv' && x.art === 'anlegen')!, auftrag = b.find((x) => x.objekt === 'angebot' && x.art === 'anlegen')!;
  assert.deepEqual([lv.werte!.name, lv.werte!.status, lv.werte!.kostengruppe, lv.werte!.ohne_lv], ['Estrich Kalt – Rechnung 4711', 'vergeben', '352', undefined]);
  assert.deepEqual([auftrag.werte!.lv, auftrag.werte!.bieter, auftrag.werte!.beauftragt], [lv.objektId, 'f', true]);
  const pos = b.filter((x) => x.objekt === 'lv_position');
  assert.deepEqual(pos.map((x) => [x.werte!.oz, x.werte!.kurztext, x.werte!.menge, x.werte!.einheit]), [['01.0010', 'Estrich CT-C25', 80, 'm2'], ['01.0020', 'Randdämmstreifen', 60, 'm']]);
  assert.deepEqual(b.filter((x) => x.objekt === 'angebot_preis').map((x) => x.werte!.ep), [24, 1.5]);
  assert.deepEqual(b.filter((x) => x.objekt === 'rechnungsmenge').map((x) => x.werte!.menge), [80, 60]);
  const re = b.find((x) => x.objekt === 'rechnung')!;
  assert.deepEqual([re.werte!.lv, re.werte!.art, re.werte!.pruefweg, JSON.parse(String(re.werte!.auslese)).uebernommen], [lv.objektId, 'schluss', 'aufmass', 'lv']);
  assert.deepEqual(b.filter((x) => x.art === 'loeschen').map((x) => x.objektId), ['samA', 'sam']);   // das leere Sammel-LV geht mit
  assert.equal(lvAusRechnung(r, auslese, { firma: 'f', firmaName: 'X', kostengruppe: null }, id).some((x) => x.art === 'loeschen'), false);   // weitere Rechnungen: bleibt
});
