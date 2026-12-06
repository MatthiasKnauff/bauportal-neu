// Datensicherung auf OneDrive (server/onedrive.ts): Verschlüsseln im Format von OpenSSL, Größe vorab, Hochladen in Stücken mit Content-Range.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { entschluesseln, sitzungFuellen, verschluesseln, verschluesseltGroesse } from '../src/server/onedrive';

async function* aus(...teile: Buffer[]) { for (const t of teile) yield t; }
const sammeln = async (q: AsyncIterable<Buffer>) => { const l: Buffer[] = []; for await (const x of q) l.push(x); return Buffer.concat(l); };

test('OneDrive: verschlüsselt wie OpenSSL, Größe vorab bekannt, entschlüsselbar', async () => {
  for (const n of [0, 1, 15, 16, 17, 100000]) {
    const roh = Buffer.alloc(n, 7), v = await sammeln(verschluesseln(aus(roh.subarray(0, n >> 1), roh.subarray(n >> 1)), 'ein-langes-kennwort'));
    assert.equal(v.length, verschluesseltGroesse(n));
    assert.deepEqual(entschluesseln(v, 'ein-langes-kennwort'), roh);
  }
  assert.throws(() => entschluesseln(Buffer.from('kein pg_dump'), 'x'));
  // im Ernstfall ohne Bauportal: openssl enc -d (wie im LIESMICH)
  const d = mkdtempSync(join(tmpdir(), 'od-')), roh = Buffer.from('PGDMP Inhalt der Sicherung '.repeat(1000));
  writeFileSync(join(d, 'a.enc'), await sammeln(verschluesseln(aus(roh), 'geheim-geheim-1')));
  execFileSync('openssl', ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '600000', '-md', 'sha256', '-in', join(d, 'a.enc'), '-out', join(d, 'a.dump'), '-pass', 'pass:geheim-geheim-1']);
  assert.deepEqual(readFileSync(join(d, 'a.dump')), roh);
});

test('OneDrive: Hochladen in Stücken mit Content-Range', async () => {
  const roh = Buffer.alloc(1000, 3), gesamt = verschluesseltGroesse(roh.length), bekommen: { range: string; laenge: number; daten: Buffer }[] = [];
  const holen = (async (_url: string, o: RequestInit) => { const h = o.headers as Record<string, string>; bekommen.push({ range: h['content-range']!, laenge: Number(h['content-length']), daten: Buffer.from(o.body as Uint8Array) }); return new Response(null, { status: 202 }); }) as typeof fetch;
  await sitzungFuellen('https://upload', verschluesseln(aus(roh), 'kennwort-kennwort'), gesamt, holen, 320);
  assert.deepEqual(bekommen.map((x) => x.range), ['bytes 0-319/1024', 'bytes 320-639/1024', 'bytes 640-959/1024', 'bytes 960-1023/1024']);
  assert.deepEqual(entschluesseln(Buffer.concat(bekommen.map((x) => x.daten)), 'kennwort-kennwort'), roh);
  await assert.rejects(sitzungFuellen('https://upload', aus(Buffer.alloc(10)), 10, (async () => new Response(null, { status: 500 })) as typeof fetch), /bricht das Hochladen ab/);
});

test('OneDrive: entschlüsseln im Strom (Zurückholen), falsches Kennwort meldet sich', async () => {
  const { entschluesselnStrom } = await import('../src/server/onedrive');
  const roh = Buffer.from('PGDMP '.repeat(5000)), v = await sammeln(verschluesseln(aus(roh), 'richtiges-kennwort'));
  const teile = function* () { for (let i = 0; i < v.length; i += 7) yield v.subarray(i, i + 7); };
  assert.deepEqual(await sammeln(entschluesselnStrom((async function* () { yield* teile(); })(), 'richtiges-kennwort')), roh);
  await assert.rejects(sammeln(entschluesselnStrom(aus(v), 'falsches-kennwort')), /Kennwort passt nicht/);
});
