import { test } from 'node:test';
import assert from 'node:assert/strict';
import { einheitGleich } from '../src/kern/einheiten';
import { pruefeFeld } from '../src/kern/modell';
import { ava } from '../src/module/ava/beipackzettel';

test('Einheiten gleichsetzen: übliche Schreibweisen werden eine, Unbekanntes bleibt', () => {
  for (const [ein, aus] of [['Stk', 'St'], ['Stck.', 'St'], ['Stück', 'St'], ['qm', 'm²'], ['m2', 'm²'], ['cbm', 'm³'], ['lfm', 'm'], ['lfdm', 'm'],
    ['Std', 'h'], ['Stunden', 'h'], ['Pausch', 'psch'], ['pauschal', 'psch'], ['Tage', 'Tag'], [' kg ', 'kg'], ['Satz', 'Satz'], ['Wo', 'Wo'], ['', '']]) {
    assert.equal(einheitGleich(ein!), aus, ein);
  }
});

test('Das Einheitenfeld der LV-Position setzt beim Speichern gleich (gilt auch für jeden Import, der über das Protokoll anlegt)', () => {
  const f = ava.objekte.flatMap((m) => m.felder).find((x) => x.name === 'einheit' && x.gleichsetzen)!;
  assert.ok(f);
  assert.equal(pruefeFeld(f, 'Stck'), 'St');
  assert.equal(pruefeFeld(f, 'Satz'), 'Satz');
});
