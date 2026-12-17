// Bemerkungen im Preisspiegel (17.12.2026): Nummern fortlaufend nach OZ und Bieter:in, Fußnoten im Ausdruck
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bemerkungen, fussnote, hoch } from '../src/module/ava/bemerkung';
import { preisspiegelTabelle } from '../src/module/ava/lvdruck';

const pos = (id: string, oz: string) => ({ id, werte: { oz, kurztext: `Pos ${oz}`, art: 'normal', menge: 10, einheit: 'm²' } });
const P = [pos('q2', '01.0020'), pos('q1', '01.0010')];
const A = [{ id: 'a1', werte: { bieter: 'k1' } }, { id: 'a2', werte: { bieter: 'k2' } }];
const pr = (a: string, q: string, w: Record<string, unknown>) => ({ id: `${a}${q}`, werte: { angebot: a, position: q, ep: 5, ...w } });
const preise = [pr('a1', 'q1', {}), pr('a2', 'q2', { bemerkung: 'Klasse 3 statt 1', unbrauchbar: true }), pr('a1', 'q2', { kritisch: true }), pr('a2', 'q1', { bemerkung: ' ' })];

test('Bemerkungen: fortlaufend nach OZ, je Position in der Reihenfolge der Bieter:innen', () => {
  const B = bemerkungen(P, A, preise as never);
  assert.deepEqual(B.map((b) => [b.nr, b.angebot, b.oz, b.kritisch, b.unbrauchbar]), [[1, 'a1', '01.0020', true, false], [2, 'a2', '01.0020', false, true]]);
  assert.equal(hoch(12), '¹²');
  assert.equal(fussnote(B[1]!, 'Weber'), '² Weber, Pos. 01.0020: Klasse 3 statt 1 – macht das Angebot unbrauchbar');
});

test('Preisspiegel-Ausdruck: Nummer am EP, Fußnoten darunter – abwählbar', () => {
  const firma = (k: string) => (k === 'k1' ? 'Müller' : 'Weber');
  const T = preisspiegelTabelle(P, A, preise as never, firma, { bemerkungen: true });
  assert.equal(T.length, 2);
  assert.ok(T[0]!.zeilen.some((z) => z.zellen.some((c) => c.endsWith(' ²'))), 'Nummer am EP');
  assert.deepEqual(T[1]!.zeilen.map((z) => z.zellen[0]), ['¹ Müller, Pos. 01.0020: kritisch', '² Weber, Pos. 01.0020: Klasse 3 statt 1 – macht das Angebot unbrauchbar']);
  assert.equal(preisspiegelTabelle(P, A, preise as never, firma, {}).length, 1, 'ohne: keine Fußnoten');
});
