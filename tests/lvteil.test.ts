// Teil-LV im Druck (Entscheidung 14.12.2026): das im LV Markierte drucken, je Gliederungspunkt korrigierbar
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lvTeil, lvTeilWahl } from '../src/kern/druck';

const z = (id: string, oz: string, art = 'normal') => ({ id, werte: { oz, art } });
const lv = [z('t1', '01', 'titel'), z('p1', '01.0010'), z('t11', '01.01', 'titel'), z('p11', '01.01.0010'), z('t2', '02', 'titel'), z('p2', '02.0010'), z('p3', '02.0020'), z('t3', '03', 'titel'), z('p4', '03.0010')];
const druck = (ohne: string[]) => lvTeil('lv_position', lv, (k) => ohne.includes(k)).map((x) => x.id);

test('Teil-LV: ein weggelassener Gliederungspunkt nimmt alles darunter mit', () => {
  assert.deepEqual(druck(['lv_position:t1']), ['t2', 'p2', 'p3', 't3', 'p4']);
  assert.deepEqual(druck(['lv_position:p2']), ['t1', 'p1', 't11', 'p11', 't2', 'p3', 't3', 'p4']);
});

test('Teil-LV: markierter Gliederungspunkt mit Inhalt, markierte Position mit den Punkten darüber, sonst nichts', () => {
  assert.deepEqual(druck(lvTeilWahl('lv_position', lv, ['t2'])), ['t2', 'p2', 'p3']);
  assert.deepEqual(druck(lvTeilWahl('lv_position', lv, ['p11', 'p4'])), ['t1', 't11', 'p11', 't3', 'p4']);
  // weggelassene Gliederungspunkte stehen allein in der Auswahl (ihr Inhalt geht mit)
  assert.deepEqual(lvTeilWahl('lv_position', lv, ['t2']), ['lv_position:t1', 'lv_position:t3']);
  assert.deepEqual(lvTeilWahl('lv_position', lv, []), ['lv_position:t1', 'lv_position:t2', 'lv_position:t3']);
});
