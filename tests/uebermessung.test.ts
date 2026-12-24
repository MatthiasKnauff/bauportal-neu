// LV-Mengen aus dem Gebäudemodell nach VOB/C (Entscheidung 24.12.2026): kleine Öffnungen zählen mit, die Nettomenge steht im Rechenweg.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Werte } from '../src/kern/modell';
import { rechenweg } from '../src/kern/rechenweg';
import { abgleichen, standVon } from '../src/module/ava/lvplan';
import { MODELL, bauteileInsLv } from '../src/module/ava/modellplan';
import { aufmessen, oeffnungenVon, regelFuer } from '../src/module/ava/uebermessung';

const z = (id: string, werte: Werte) => ({ id, werte });
const fenster = (id: string, laenge: number, hoehe: number, mehr: Werte) => z(id, { art: 'fenster', laenge, hoehe, zustand: 'bestand', ...mehr });
const P = { putz: { kurz: 'Außenputz', bereich: '023 Putz- und Stuckarbeiten, Wärmedämmsysteme', einheit: 'm²', gruppe: 'Putz' }, fliese: { kurz: 'Wandfliesen', bereich: '024 Fliesen- und Plattenarbeiten', einheit: 'm²', gruppe: 'Wand' },
  riegel: { kurz: 'Brandriegel', bereich: '023 Putz- und Stuckarbeiten, Wärmedämmsysteme', einheit: 'm', gruppe: 'WDVS' }, element: { kurz: 'Element', bereich: '330 Außenwände', einheit: 'm²', gruppe: 'x' } } as Record<string, Werte>;
const A = (teile: [string, number][], name = 'Aufbau') => ({ a: z('a', { name, teile: JSON.stringify(teile) }) });
const wand = z('w', { art: 'aussenwand', aufbau: 'a', einheit: 'm2', menge: 40, zustand: '' });
const posten = (b: { id: string; werte: Werte }[], a: ReturnType<typeof A>, o: ReturnType<typeof oeffnungenVon>, g?: Parameters<typeof bauteileInsLv>[6]) => bauteileInsLv(b, a, [], {}, P, undefined, g, o).filter((x) => x.art === 'normal');

test('Übermessen: bis 2,5 m² bleibt eine Öffnung im Putz drin, darüber geht sie ab; bei Fliesen geht jede ab', () => {
  assert.equal(regelFuer('023 Putz- und Stuckarbeiten')!.bis, 2.5); assert.equal(regelFuer('024 Fliesen- und Plattenarbeiten')!.bis, 0.1); assert.equal(regelFuer('330 Außenwände'), undefined);
  // die Wand steht netto da: 1,8 und 2,5 m² zählen wieder mit, 3 m² nicht
  assert.deepEqual(aufmessen(40, { flaechen: [1.8, 2.5, 3], brutto: false }, regelFuer('023 Putz')!), { netto: 40, ueber: 4.3, anzahl: 2 });
  // die Raumwand steht brutto da: erst alle ab, dann die kleinen wieder dazu
  assert.deepEqual(aufmessen(40, { flaechen: [1.5, 3], brutto: true }, regelFuer('039 Trockenbau')!), { netto: 35.5, ueber: 1.5, anzahl: 1 });
});

test('Übermessen im LV: Menge und Rechenweg stimmen überein; Meter und Positionen ohne Gewerk bleiben bei der Menge des Modells', () => {
  const B = [wand, fenster('f1', 1.2, 1.5, { wand: 'w' }), fenster('f2', 2, 1.6, { wand: 'w' }), z('t', { art: 'tuer', laenge: 1, hoehe: 2.1, wand: 'w', zustand: '' }), fenster('alt', 1, 1, { wand: 'w', zustand: 'abbruch' })];
  const o = oeffnungenVon([wand], B, [], []); assert.deepEqual(o.get('w')!.flaechen.map((x) => Math.round(x * 100) / 100), [1.8, 3.2, 2.1], 'was abgebrochen wird, sitzt nach der Maßnahme nicht mehr in der Wand');
  const l = posten([wand], A([['putz', 1], ['riegel', 0.36], ['element', 1], ['fliese', 1]]), o), je = Object.fromEntries(l.map((x) => [x.kurztext, x]));
  assert.equal(je.Außenputz!.menge, 43.9); assert.equal(je.Außenputz!.rechenweg, 'netto: 40; übermessen (2 Öffnungen bis 2,5 m², ATV DIN 18345/18350): 3,9'); assert.equal(rechenweg(je.Außenputz!.rechenweg).summe, 43.9);
  assert.deepEqual([je.Brandriegel!.menge, je.Element!.menge, je.Wandfliesen!.menge], [14.4, 40, 40]); assert.ok(!je.Brandriegel!.rechenweg && !je.Element!.rechenweg && !je.Wandfliesen!.rechenweg);
  // zwei Lagen: beide übermessen
  assert.equal(posten([wand], A([['putz', 2]]), o)[0]!.menge, 87.8);
  // ohne einzelne Fenster (nur als Anteil geschätzt) bleibt es bei der Menge
  assert.equal(posten([wand], A([['putz', 1]]), oeffnungenVon([wand], [wand], [], []))[0]!.menge, 40);
});

test('Übermessen: Die gedämmte Wand steht neben der heutigen – die Fenster sitzen in der heutigen; der Rückbau zählt die Öffnungen von heute', () => {
  const heute = z('h', { art: 'aussenwand', menge: 40, einheit: 'm2', zustand: 'bestand' }), ziel = z('n', { ...wand.werte, kennung: 'gw:wand:ziel:x' }), rueck = z('r', { art: 'sonstiges', bauteil: 'h', aufbau: 'a', einheit: 'm2', menge: 40, zustand: 'abbruch' });
  const B = [heute, ziel, fenster('alt', 1, 1, { wand: 'h', zustand: 'abbruch' }), fenster('neu', 1, 2, { wand: 'h', zustand: '' })], o = oeffnungenVon([ziel, rueck], B, [z('e', { von: 'h', nach: 'n', art: 'ersetzt' })], []);
  assert.deepEqual([o.get('n')!.flaechen, o.get('r')!.flaechen], [[2], [1]]);
});

test('Übermessen: Wände eines Raums (Umfang × Höhe) verlieren nur, was über der Grenze liegt; gleiche Leistung aus zwei Aufbauten wird eine Position', () => {
  const raum = z('r1', { umfang: 16, hoehe: 2.5, wand: 'a', zustand: '' }), zeile = z('b', { kennung: 'raumbuch:wand:a', art: 'sonstiges', aufbau: 'a', einheit: 'm2', menge: 40, zustand: '' });
  const F = [fenster('f1', 1, 1.5, { raum: 'r1' }), fenster('f2', 2, 1.5, { raum: 'r1' })], o = oeffnungenVon([zeile], F, [], [raum]);
  const l = posten([zeile], A([['putz', 1], ['fliese', 1]]), o); assert.deepEqual(l.map((x) => x.menge), [37, 35.5]); assert.match(l[0]!.rechenweg!, /^netto: 35,5; übermessen \(1 Öffnung bis/);
  assert.equal(oeffnungenVon([zeile], F, [], [z('r1', { ...raum.werte, fliesen: '120' })]).size, 0, 'nur zum Teil gefliest: nichts geraten');
  const zwei = { ...A([['putz', 1]]), c: z('c', { name: 'Zweiter', teile: JSON.stringify([['putz', 1]]) }) }, w2 = z('w2', { ...wand.werte, aufbau: 'c', menge: 10 }), o2 = oeffnungenVon([wand, w2], [fenster('f', 1, 1, { wand: 'w' })], [], []);
  const eine = posten([wand, w2], zwei as never, o2, { bloecke: 'leistung', ebenen: 'gliederung', titel: 'lb' }); assert.equal(eine.length, 1); assert.equal(eine[0]!.menge, 51); assert.match(eine[0]!.rechenweg!, /^netto: 50; .*: 1$/);
});

test('Übermessen: Der Rechenweg kommt mit der Menge ins LV – eine im LV gesetzte Menge behält ihren', () => {
  const plan = [{ schluessel: `${MODELL}|330|a|fest|putz|m2`, art: 'normal' as const, kurztext: 'Putz', langtext: '', menge: 43.9, einheit: 'm²', herkunft: [], rechenweg: 'netto: 40; übermessen: 3,9' }];
  const im = (w: Werte) => [z('p', { quelle: plan[0]!.schluessel, art: 'normal', kurztext: 'Putz', langtext: '', ...w })];
  assert.deepEqual(abgleichen(plan, im({ menge: 40, quelle_stand: standVon({ ...plan[0]!, menge: 40 }) }), MODELL).aendern[0]!.werte, { menge: 43.9, mengen_rechenweg: plan[0]!.rechenweg, quelle_stand: standVon(plan[0]!) });
  assert.equal(abgleichen(plan, im({ menge: 43.9, mengen_rechenweg: plan[0]!.rechenweg, quelle_stand: standVon(plan[0]!) }), MODELL).gleich, 1);
  assert.equal(abgleichen(plan, im({ menge: 50, mengen_rechenweg: '5 × 10', quelle_stand: standVon(plan[0]!) }), MODELL).gleich, 1, 'von Hand geändert: bleibt');
});
