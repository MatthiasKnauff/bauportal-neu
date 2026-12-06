import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aeltererStandFreigegeben } from '../src/module/projekte/freigabe';

test('Neuer Plan-Index: Links mit dem älteren Stand finden, Liste mit dem neuesten', () => {
  const staende = [{ index: 'B', pfad: 'Pläne/A100_B.pdf' }, { index: 'A', pfad: 'Pläne/A100_A.pdf' }];
  const f = (id: string, w: Record<string, unknown>) => ({ id, werte: { inhalt: 'plaene', name: `Link ${id}`, ...w } });
  const L = aeltererStandFreigegeben([
    f('1', { ziel: JSON.stringify([{ pfad: 'Pläne/A100_A.pdf', name: 'A100_A.pdf' }, { pfad: 'Pläne/A200.pdf', name: 'A200.pdf' }]) }),
    f('2', { ziel: JSON.stringify([{ pfad: 'Pläne/A100_B.pdf', name: 'A100_B.pdf' }, { pfad: 'Pläne/A100_A.pdf', name: 'A100_A.pdf' }]) }),
    f('3', { ziel: JSON.stringify([{ pfad: 'Pläne/A100_A.pdf', name: 'x' }]), zurueckgezogen: true }),
    f('4', { ziel: JSON.stringify([{ pfad: 'Pläne/A100_A.pdf', name: 'x' }]), gueltig_bis: '2026-01-01' }),
  ], staende, '2026-12-06');
  assert.deepEqual(L.map((x) => [x.id, x.index]), [['1', 'A']]);
  assert.deepEqual(JSON.parse(L[0]!.ziel), [{ pfad: 'Pläne/A100_B.pdf', name: 'A100_B.pdf' }, { pfad: 'Pläne/A200.pdf', name: 'A200.pdf' }]);
});
