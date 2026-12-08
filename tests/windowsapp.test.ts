import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { neuesterInstaller, windowsAppRouten } from '../src/server/windowsapp';

const freigabe = (tag: string, namen: string[], extra: object = {}) => ({ tag_name: tag, published_at: '2026-12-08T20:00:00Z', assets: namen.map((n) => ({ name: n, browser_download_url: `https://x/${tag}/${n}` })), ...extra });

test('Windows-App: neuester Installer ohne Entwürfe und Vorabversionen', () => {
  assert.equal(neuesterInstaller([]), null);
  assert.equal(neuesterInstaller([freigabe('v0.1.0', ['latest.json'])]), null, 'ohne Installer keine App');
  const a = neuesterInstaller([freigabe('v0.2.0', ['Bauportal_0.2.0_x64-setup.exe'], { draft: true }), freigabe('v0.1.1', ['Bauportal_0.1.1_x64-setup.exe'], { prerelease: true }),
    freigabe('v0.1.0', ['Bauportal_0.1.0_x64-setup.exe.sig', 'Bauportal_0.1.0_x64-setup.exe'])]);
  assert.deepEqual(a, { version: '0.1.0', url: 'https://x/v0.1.0/Bauportal_0.1.0_x64-setup.exe', datum: '2026-12-08T20:00:00Z' });
});

test('Windows-App: Route fragt GitHub höchstens alle 10 Minuten, nur angemeldet', async () => {
  const alt = globalThis.fetch;
  let anfragen = 0;
  globalThis.fetch = (async () => { anfragen++; return new Response(JSON.stringify([freigabe('v0.1.0', ['Bauportal_0.1.0_x64-setup.exe'])])); }) as typeof fetch;
  try {
    const app = Fastify();
    windowsAppRouten(app, { nurAngemeldet: async (req, reply) => (req.headers['x-ok'] ? undefined : reply.code(401).send({ fehler: 'Bitte anmelden' })) });
    assert.equal((await app.inject({ url: '/api/windows-app' })).statusCode, 401);
    const r = await app.inject({ url: '/api/windows-app', headers: { 'x-ok': '1' } });
    assert.equal(r.json().app.version, '0.1.0');
    await app.inject({ url: '/api/windows-app', headers: { 'x-ok': '1' } });
    assert.equal(anfragen, 1, 'gemerkt');
  } finally { globalThis.fetch = alt; }
});
