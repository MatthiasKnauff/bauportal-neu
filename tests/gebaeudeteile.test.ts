// Gebäude und Gebäudeteile: eine Reihenfolge, eine Farbe, ein Ort je Baustein – für Listen, 3D, Kosten und Terminplan dieselbe Rechnung (27.12.2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { einheitVon, einheiten, jeGebaeude, reiheFehlend } from '../src/module/gebaeudewissen/gebaeudeteile';
import { planAusModell, planquelleAus } from '../src/module/bauzeitenplan/ausmodell';

type Z = { id: string; werte: Record<string, string | number | null>; geloescht?: boolean };
const z = (id: string, werte: Z['werte'], geloescht = false): Z => ({ id, werte, ...(geloescht ? { geloescht } : {}) });
const TEIL = '00000000-0000-4000-8000-000000000001', WEG = '00000000-0000-4000-8000-000000000002';

test('Einheiten: erst die Gebäude, dann ihre Teile – die Farbe hängt an der Reihenfolge, nicht am Namen', () => {
  const G = [z('b', { name: 'Gebäude 2', reihe: 2 }), z('a', { name: 'Gebäude', reihe: 1 })], T = [z(TEIL, { name: 'Anbau', gebaeude: 'a', reihe: 1 })];
  const E = einheiten(G, T); assert.deepEqual(E.map((e) => [e.titel, e.farbe, e.teil]), [['Gebäude', 0, false], ['Gebäude 2', 1, false], ['Gebäude · Anbau', 2, true]]);
  assert.deepEqual(jeGebaeude(E).map((e) => e.id), ['a', TEIL, 'b'], 'in einer Liste steht jeder Teil bei seinem Gebäude');
  assert.deepEqual(einheiten([z('b', { name: 'Altbau', reihe: 2 }), G[1]!], T).map((e) => [e.id, e.farbe]), [['a', 0], ['b', 1], [TEIL, 2]], 'umbenennen ändert keine Farbe');
  assert.deepEqual(einheiten([z('a', { name: 'Gebäude' })], T).map((e) => e.titel), ['Haus', 'Anbau'], 'ein einziges Gebäude ohne eigenen Namen heißt Haus');
  assert.deepEqual(reiheFehlend([z('x', { name: 'Gebäude 10' }), z('y', { name: 'Gebäude 9' }), z('v', { name: 'Z', reihe: 3 })]), [{ id: 'x', reihe: 4 }, { id: 'y', reihe: 5 }], 'in der Folge, in der sie angelegt wurden');
});

test('Wozu etwas gehört: Kennung, eigene Angabe, Wand, Raum, Geschoss, Gebäude', () => {
  const alle: Record<string, Z[]> = { gebaeude: [z('a', {}), z('b', {})], gebaeudeteil: [z(TEIL, { gebaeude: 'a' }), z(WEG, { gebaeude: 'a' }, true)],
    geschoss: [z('eg', { gebaeude: 'a' }), z('neu', { gebaeude: 'a', gebaeudeteil: TEIL }), z('eg2', { gebaeude: 'b' })], raum: [z('r1', { geschoss: 'eg' }), z('r2', { geschoss: 'neu' }), z('r3', { geschoss: 'eg', gebaeudeteil: TEIL })], bauteil: [z('w', { geschoss: 'eg', gebaeudeteil: TEIL })] };
  const ort = (w: Z['werte']) => einheitVon(w, (o, id) => alle[o]?.find((x) => x.id === id));
  assert.equal(ort({ geschoss: 'eg' }), 'a'); assert.equal(ort({ geschoss: 'eg2' }), 'b'); assert.equal(ort({ geschoss: 'neu' }), TEIL);
  assert.equal(ort({ geschoss: 'eg', gebaeudeteil: TEIL }), TEIL, 'was am Baustein selbst steht, geht vor');
  assert.equal(ort({ geschoss: 'eg', kennung: `gw:neu.wand.0@${TEIL}:ziel` }), TEIL); assert.equal(ort({ geschoss: 'eg', kennung: `gw:neu.wand.0@${WEG}:ziel` }), 'a', 'ein gelöschter Teil zählt nicht');
  assert.equal(ort({ geschoss: 'eg', wand: 'w' }), TEIL, 'ein Fenster gehört dorthin, wo seine Wand steht'); assert.equal(ort({ geschoss: 'eg', raum: 'r3' }), TEIL);
  assert.equal(ort({ raeume: 'r2,r3', gebaeude: 'a' }), TEIL); assert.equal(ort({ raeume: 'r1,r3', gebaeude: 'a' }), null, 'über zwei Teile: keiner'); assert.equal(ort({}), null);
});

test('Terminplan: ein zweites Gebäude ist ein eigener Ort', () => {
  const b = (id: string, geschoss: string) => z(id, { name: id, art: 'aussenwand', geschoss, menge: 200, einheit: 'm2', aufbau: 'au' });
  const q = planquelleAus({ bauteile: [b('w1', 'g1'), b('w2', 'g2')], leistungen: [], geschosse: [z('g1', { gebaeude: 'a' }), z('g2', { gebaeude: TEIL })], raeume: [], aufbauten: [z('au', { vorlage: '335.01', teile: JSON.stringify([['P', 1]]) })], schichten: [],
    gebaeude: [z('a', { name: 'Vorderhaus', reihe: 1 }), z(TEIL, { name: 'Hinterhaus', reihe: 2 })], teile: [], kgs: [] }, { P: { stunden: 1, gruppe: '023.04' } }, []);
  assert.equal(q.haus, 'Vorderhaus'); assert.deepEqual(q.teile, { [TEIL]: 'Hinterhaus' }); assert.deepEqual(q.posten.map((p) => q.ortVon(p.werte)), ['', TEIL]);
  assert.ok(planAusModell(q, { an: [], aus: [] }).vorgaenge.length >= 1);
});
