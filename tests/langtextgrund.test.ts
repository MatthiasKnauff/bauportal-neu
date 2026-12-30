// Grundlage für den Langtext aus dem Gebäudemodell (module/ava/langtextgrund.ts)
import test from 'node:test';
import assert from 'node:assert/strict';
import { schichtenGrundlage } from '../src/module/ava/langtextgrund';

const A = { a1: { id: 'a1', werte: { name: 'WDVS auf Bestand' } }, a2: { id: 'a2', werte: { name: 'Bodenaufbau Bad' } }, a3: { id: 'a3', werte: { name: 'ohne Schichten' } } };
const S: { id: string; werte: Record<string, string | number> }[] = [{ id: 's3', werte: { aufbau: 'a1', material: 'Mauerwerk', dicke: 24, reihe: 3 } }, { id: 's1', werte: { aufbau: 'a1', material: 'Oberputz', dicke: 0.3, reihe: 1, teile: '[["OP",1]]' } }, { id: 's2', werte: { aufbau: 'a1', material: 'EPS-Dämmung', dicke: 16, lambda: 0.032, reihe: 2, teile: '[["D16",1]]' } },
  { id: 's4', werte: { aufbau: 'a2', material: 'Fliesen', dicke: 1, reihe: 1 } }, { id: 's5', werte: { aufbau: 'a2', material: 'Zementestrich', dicke: 6, reihe: 2 } }];
const teil = (id: string, aufbau: string, dazu: Record<string, unknown> = {}) => ({ id, werte: { name: 'Wand bei Familie Beispiel', art: 'aussenwand', aufbau, ...dazu } });

test('die Schichten stehen in ihrer Reihenfolge, die eigene ist gezeigt, was da ist, bleibt', () => {
  const t = schichtenGrundlage([teil('b1', 'a1', { nur_positionen: true }), teil('b2', 'a1', { nur_positionen: true })], A, S, { katalog: 'D16', kurztext: 'WDVS EPS 032, 16 cm' });
  const z = t.split('\n'); assert.match(z[0]!, /^Aus dem Gebäudemodell \(.*an Fußböden meist von unten nach oben\):$/); assert.match(z[1]!, /^Aufbau „WDVS auf Bestand“/);
  assert.deepEqual(z.slice(2), ['1. Oberputz, d = 0,3 cm', '2. EPS-Dämmung, d = 16 cm, λ 0,032 W/(m·K) ← gehört zu dieser Position', '3. Mauerwerk, d = 24 cm (vorhanden, bleibt)']);
  assert.ok(!/Beispiel/.test(t), 'Namen von Bauteilen gehen nicht mit');
});
test('ohne Nummer der Datenbank zeigt der Text der Schicht die eigene; mehrere Aufbauten stehen untereinander', () => {
  const t = schichtenGrundlage([teil('b3', 'a2'), teil('b1', 'a1')], A, S, { katalog: '', kurztext: 'Zementestrich, d = 6 cm' });
  assert.match(t, /2\. Zementestrich, d = 6 cm ← gehört/); assert.match(t, /Aufbau „WDVS auf Bestand“/); assert.ok(!/vorhanden/.test(t), 'neu gebaut ist nichts vorhanden');
});
test('kennt das Modell keine Schichten, gibt es nichts dazu', () => {
  assert.equal(schichtenGrundlage([teil('b', 'a3'), teil('c', 'gibtesnicht')], A, S, { katalog: 'D16', kurztext: '' }), '');
  assert.equal(schichtenGrundlage([], A, S, { katalog: '', kurztext: '' }), '');
});
