// Löschassistent (17.12.2026): die Kette aus den Verweisen mit „eltern“, Gruppen, Auswahl
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ketteVon, umschalten } from '../src/kern/loeschkette';
import type { ObjektModell } from '../src/kern/modell';
import * as gebaeudemodell from '../src/module/gebaeudemodell/beipackzettel';
import * as wissenmodell from '../src/module/gebaeudemodell/wissenmodell';

const m = (name: string, eltern: [string, string][], titelMehrzahl = `${name}s`): ObjektModell => ({ name, titel: name, titelMehrzahl, anzeigeFeld: 'name', rechte: { lesen: [], schreiben: [], loeschen: [] },
  felder: [{ name: 'name', titel: 'Name', art: 'text' }, ...eltern.map(([f, z]) => ({ name: f, titel: f, art: 'verweis' as const, ziel: z, eltern: true }))] });
const M = [m('lv', []), m('pos', [['lv', 'lv']]), m('angebot', [['lv', 'lv']]), m('preis', [['angebot', 'angebot'], ['position', 'pos']]), m('rechnung', [['lv', 'lv']])];
const Z: Record<string, { id: string; werte: Record<string, string> }[]> = {
  lv: [{ id: 'L', werte: { name: '01' } }],
  pos: Array.from({ length: 5 }, (_, i) => ({ id: `P${i}`, werte: { name: `P${i}`, lv: 'L' } })),
  angebot: [{ id: 'A1', werte: { name: 'Müller', lv: 'L' } }, { id: 'A2', werte: { name: 'Weber', lv: 'L' } }],
  preis: [{ id: 'X1', werte: { angebot: 'A1', position: 'P0' } }],
  rechnung: [{ id: 'R1', werte: { name: 'R1', lv: 'L' } }, { id: 'R2', werte: { name: 'R2', lv: 'L' } }],
};
const q = { modelle: M, zeilen: (o: string) => Z[o] ?? [], name: (_o: string, z: { werte: Record<string, unknown> }) => String(z.werte.name ?? ''),
  extraKinder: (o: string, z: { id: string }) => (o === 'angebot' && z.id === 'A1' ? [{ objekt: 'rechnung', id: 'R1' }] : o === 'rechnung' && z.id === 'R1' ? [{ objekt: 'rechnung', id: 'R2' }] : []) };

test('Kette: Anfang oben, Rechnungen unter dem Auftrag, viele Positionen als ein Knoten', () => {
  const k = ketteVon(q, { objekt: 'rechnung', id: 'R1' });
  assert.equal(k.knoten[0]!.ids[0], 'L', 'Anfang: das LV');
  const pos = k.knoten.find((x) => x.objekt === 'pos')!;
  assert.deepEqual([pos.ids.length, pos.titel], [5, '5 poss']);
  const r1 = k.knoten.find((x) => x.ids[0] === 'R1')!, a1 = k.knoten.find((x) => x.ids[0] === 'A1')!;
  assert.equal(r1.oben, a1.key, 'Rechnung 1 unter dem beauftragten Angebot');
  assert.equal(k.knoten.find((x) => x.ids[0] === 'R2')!.oben, r1.key, 'die spätere Rechnung baut auf der früheren auf');
  assert.equal(k.startKey, r1.key);
  assert.deepEqual([...k.unter(['R1'])].sort(), ['R1', 'R2'], 'mit allem, was daran hängt');
  assert.deepEqual([...k.unter(['A1'])].sort(), ['A1', 'R1', 'R2', 'X1']);
  const o = k.ordnen(k.unter(['L']));
  for (const [kind, eltern] of <[string, string][]>[['R2', 'R1'], ['R1', 'A1'], ['X1', 'A1'], ['X1', 'P0'], ['A1', 'L'], ['P0', 'L']]) assert.ok(o.indexOf(kind) < o.indexOf(eltern), `${kind} vor ${eltern}`);
});

test('Auswahl: an nimmt alles darunter mit, aus nimmt auch alles darüber heraus', () => {
  const k = ketteVon(q, { objekt: 'rechnung', id: 'R1' });
  let w = k.unter(['L']);
  assert.ok(w.has('X1') && w.has('R2'));
  w = umschalten(k, w, k.knoten.find((x) => x.ids[0] === 'R2')!.key);
  assert.ok(!w.has('R2') && !w.has('R1') && !w.has('A1') && !w.has('L') && w.has('P0'), 'R2 bleibt: R1, A1 und LV gehen nicht ohne ihre Kinder');
  w = umschalten(k, new Set(), k.knoten.find((x) => x.ids[0] === 'A1')!.key);
  assert.deepEqual([...w].sort(), ['A1', 'R1', 'R2', 'X1']);
});

test('Gebäudemodell: jede Pflicht-Verbindung steht in der Löschkette – sonst bliebe ein Geschoss ohne sein Gebäude stehen (27.12.2026)', () => {
  const modelle = [...Object.values(gebaeudemodell), ...Object.values(wissenmodell)].filter((x): x is ObjektModell => !!x && typeof x === 'object' && 'felder' in x && 'anzeigeFeld' in x);
  const pflicht = modelle.flatMap((x) => x.felder.filter((f) => f.pflicht && f.art === 'verweis' && f.errechnet).map((f) => [`${x.name}.${f.name}`, f.eltern] as const));
  assert.ok(pflicht.length >= 6);
  assert.deepEqual(pflicht.filter(([, eltern]) => !eltern).map(([name]) => name), []);
});
