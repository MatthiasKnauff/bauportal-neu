// ORCA-Dateien mit Langtexten über 16 MB (Fehler 09.12.2026, „Unknown OLE type 2“): Länge und Art eines langen Werts teilen sich 4 Bytes –
// die oberen 2 Bits sind die Art. Hält den Patch von mdb-reader (patches/) fest: fällt er bei einem Update weg, wird dieser Test rot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error – innere Datei der Bibliothek ohne Typen
import { readOLE } from '../node_modules/mdb-reader/lib/node/data/ole.js';

test('langer Wert über 16 MB auf mehreren Seiten wird gelesen', () => {
  const laenge = 0x02000010;   // 32 MB und 16 Bytes: das vierte Byte (0x02) gehört zur Länge, die Art ist 0x00 (mehrere Seiten)
  const kopf = Buffer.alloc(12); kopf.writeUInt32LE(laenge, 0); kopf.writeUInt32LE(7, 4);
  const seite = Buffer.alloc(4 + laenge); seite.writeUInt32LE(0, 0); seite.write('Langtext', 4);   // nächste Seite 0: Ende
  const wert = readOLE(kopf, {}, { findPageRow: (n: number) => { assert.equal(n, 7); return seite; } }) as Buffer;
  assert.equal(wert.length, laenge);
  assert.equal(wert.subarray(0, 8).toString(), 'Langtext');
});

test('kurzer Wert in der Zeile bleibt wie bisher', () => {
  const kopf = Buffer.alloc(12 + 3); kopf.writeUInt32LE(0x80000003, 0); kopf.write('abc', 12);
  assert.equal((readOLE(kopf, {}, {}) as Buffer).toString(), 'abc');
});
