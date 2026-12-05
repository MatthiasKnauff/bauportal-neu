// Symbole: jeder Name, der irgendwo als zeichen: '…' steht, gibt es im Baustein Zeichen – sonst stünde der Name als Text im Knopf
// (so geschehen mit „plus“ in Post & Vorgänge, 05.12.2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const dateien = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? dateien(p) : /\.(ts|tsx)$/.test(n) ? [p] : []; });

test('jedes verwendete Symbol gibt es', () => {
  const z = readFileSync('src/ui/baukasten/zeichen.tsx', 'utf8');
  const bekannt = new Set([...z.slice(z.indexOf('const ZEICHEN'), z.indexOf('};', z.indexOf('const ZEICHEN'))).matchAll(/(\w+):\s*[A-Z]\w*/g)].map((m) => m[1]!));
  assert.ok(bekannt.size > 50);
  const fehlt = dateien('src').flatMap((p) => [...readFileSync(p, 'utf8').matchAll(/zeichen: '([a-z_]+)'/g)].map((m) => m[1]!).filter((n) => !bekannt.has(n)).map((n) => `${p}: ${n}`));
  assert.deepEqual(fehlt, []);
});
