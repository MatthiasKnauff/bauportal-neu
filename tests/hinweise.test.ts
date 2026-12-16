// Hinweistexte ohne Nummer (16.12.2026): überzählt, an der Zeile davor mit Buchstaben, wandern mit, auch auf der obersten Ebene
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { einfuegeStelle, hinweisEinordnen, hinweiseUmstellen, lvZeilen, nummerieren, positionEinfuegen, verschieben } from '../src/module/ava/lvbaum';

const E = (id: string, oz: string, art = 'normal') => ({ id, werte: { oz, art } });
const anwenden = (z: ReturnType<typeof lvZeilen>, m: Map<string, string>) => lvZeilen(z.map((x) => ({ id: x.id, werte: { oz: m.get(x.id) ?? x.oz, art: x.titel ? 'titel' : x.text ? 'hinweis' : 'normal' } })));
const folge = (z: ReturnType<typeof lvZeilen>) => z.map((x) => `${x.id}:${x.oz}`).join(' ');

test('Hinweise: nummerieren zählt sie nicht mit', () => {
  // wie aus ORCA: der Hinweis hat eine eigene Nummer
  const z = lvZeilen([E('t1', '0001', 'titel'), E('h1', '0001.0001', 'hinweis'), E('p1', '0001.0002'), E('p2', '0001.0003'), E('h2', '0001.0004', 'hinweis'), E('p3', '0001.0005')]);
  const n = anwenden(z, nummerieren(z));
  assert.equal(folge(n), 't1:01 h1:01.0a p1:01.0010 p2:01.0020 h2:01.0020a p3:01.0030');
  assert.equal(n.find((x) => x.id === 'h2')!.eltern, 't1');
});
test('Hinweise: neue Position hinter einem Hinweis, aufrücken nimmt Hinweise mit', () => {
  const z = lvZeilen([E('t1', '01', 'titel'), E('h0', '01.0a', 'hinweis'), E('p1', '01.0010'), E('h1', '01.0010a', 'hinweis'), E('p2', '01.0011')]);
  // neue Position hinter dem Hinweis h0 (vorn im Titel) → vor p1, ohne Platz rücken p1/p2 auf – h1 wandert mit p1
  const m = positionEinfuegen(z, { nach: 'h0' }, undefined, 'neu');
  const nach = lvZeilen([...z.map((x) => ({ id: x.id, werte: { oz: m.get(x.id) ?? x.oz, art: x.titel ? 'titel' : x.text ? 'hinweis' : 'normal' } })), { id: 'neu', werte: { oz: m.get('neu')!, art: 'normal' } }]);
  assert.deepEqual(nach.map((x) => x.id), ['t1', 'h0', 'neu', 'p1', 'h1', 'p2']);
  const p1 = nach.find((x) => x.id === 'p1')!.oz, h1 = nach.find((x) => x.id === 'h1')!.oz;
  assert.equal(h1, `${p1}a`);
});
test('Hinweise: einordnen hinter Position, als ersten im Titel, auf oberster Ebene, hinter anderen Hinweis', () => {
  const z = lvZeilen([E('t1', '01', 'titel'), E('p1', '01.0010'), E('h1', '01.0010a', 'hinweis'), E('p2', '01.0020'), E('t2', '02', 'titel'), E('p3', '02.0010'), E('hx', '02.0010a', 'hinweis')]);
  assert.equal(hinweisEinordnen(z, 'hx', 'p2').get('hx'), '01.0020a');
  assert.equal(hinweisEinordnen(z, 'hx', 't2').get('hx'), '02.0a');
  assert.equal(hinweisEinordnen(z, 'hx', null).get('hx'), '0a');
  const m = hinweisEinordnen(z, 'hx', 'h1');   // hinter h1 – gleicher Anker, Buchstabe b
  assert.equal(m.get('hx'), '01.0010b');
  // oberste Ebene: vor allen Titeln, Eltern keine
  const oben = anwenden(z, hinweisEinordnen(z, 'hx', null));
  assert.equal(oben[0]!.id, 'hx'); assert.equal(oben[0]!.eltern, null);
});
test('Hinweise: verschieben eines Hinweises in einen anderen Titel', () => {
  const z = lvZeilen([E('t1', '01', 'titel'), E('h1', '01.0a', 'hinweis'), E('p1', '01.0010'), E('t2', '02', 'titel'), E('p3', '02.0010')]);
  const n = anwenden(z, verschieben(z, ['h1'], 'p3'));
  assert.equal(folge(n), 't1:01 p1:01.0010 t2:02 p3:02.0010 h1:02.0010a');
  // ein neuer Titel hinter einem Hinweis gehört hinter den Titel des Hinweises
  const m = einfuegeStelle(z, 'h1', true, undefined, 'neu');
  assert.equal(m.get('neu'), '02');
});
test('Hinweise: einmalige Umstellung lässt Positionen, schlüsselt Hinweise', () => {
  const z = lvZeilen([E('t1', '01', 'titel'), E('h1', '01.0001', 'hinweis'), E('p1', '01.0002'), E('h2', '01.0003', 'hinweis'), E('h3', '01.0004', 'hinweis'), E('t2', '01.01', 'titel'), E('p2', '01.01.0010'), E('h4', '01.05', 'hinweis')]);
  const m = hinweiseUmstellen(z);
  assert.deepEqual(Object.fromEntries(m), { h1: '01.0a', h2: '01.0002a', h3: '01.0002b', h4: '01.01a' });
  const n = anwenden(z, m);
  assert.deepEqual(n.map((x) => x.id), ['t1', 'h1', 'p1', 'h2', 'h3', 't2', 'p2', 'h4']);
  assert.equal(hinweiseUmstellen(n).size, 0, 'zweimal: nichts mehr zu tun');
});
