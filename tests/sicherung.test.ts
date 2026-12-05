import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stand } from '../src/server/sicherung';

test('Datensicherung: nur fertige Sicherungen, neueste zuerst, wartende und fehlgeschlagene', async () => {
  const d = await mkdtemp(join(tmpdir(), 'sicherung-'));
  for (const n of ['bauportal-20261204-023001-auto.dump', 'bauportal-20261205-101500-manuell.dump', 'bauportal-20261205-023000-auto.dump.part', 'fremd.txt']) await writeFile(join(d, n), 'x'.repeat(10));
  let s = await stand(d);
  assert.deepEqual(s.liste.map((x) => [x.zeit, x.art, x.groesse]), [['2026-12-05T10:15:00', 'manuell', 10], ['2026-12-04T02:30:01', 'auto', 10]]);
  assert.equal(s.wartet, false); assert.equal(s.fehler, ''); assert.equal(s.ordner, true);
  await writeFile(join(d, '.jetzt'), 'Matthias'); await writeFile(join(d, '.fehler'), 'pg_dump: error: connection failed\n');
  s = await stand(d);
  assert.equal(s.wartet, true); assert.equal(s.fehler, 'pg_dump: error: connection failed');
  assert.equal((await stand(join(d, 'gibt-es-nicht'))).ordner, false);
});
