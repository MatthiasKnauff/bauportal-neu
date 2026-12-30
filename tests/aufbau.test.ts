// Werkzeug für den Aufbau (tools/aufbau.mjs): welche Einbindungen es im Quelltext erkennt. Was es bei uns findet, prüft kern.test.ts („Aufbau“).
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error – Werkzeug in reinem JavaScript
import { einbindungen } from '../tools/aufbau.mjs';

test('Aufbau: Einbindungen mit Namen, ohne Namen, nur Typen und bei Bedarf werden erkannt', () => {
  const text = ["import { a,\n  b } from './eins';", "import './zwei';", "import type { T } from './drei';", "import { type T, type U } from './vier';",
    "import x, { type T } from './fuenf';", "export * from './sechs';", "const s = () => import('./sieben');", "import fremd from 'fremd';"].join('\n');
  assert.deepEqual(einbindungen(text), [{ von: './eins', art: 'fest' }, { von: './zwei', art: 'fest' }, { von: './drei', art: 'typ' }, { von: './vier', art: 'typ' },
    { von: './fuenf', art: 'fest' }, { von: './sechs', art: 'fest' }, { von: './sieben', art: 'spaeter' }]);
});
