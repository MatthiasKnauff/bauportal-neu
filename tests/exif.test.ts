import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { exifLesen, zeitWeicht } from '../src/kern/exif';

test('Fotos: Aufnahmezeit und Ort aus dem EXIF (Bautagebuch-Rückfrage, 10.12.2026)', () => {
  const f = exifLesen(readFileSync(new URL('./daten/foto_exif.jpg', import.meta.url)));
  assert.equal(f.zeit, '2026-12-10T09:40');                       // DateTimeOriginal vor DateTime
  assert.ok(Math.abs(f.lat! - 51.46) < 0.001 && Math.abs(f.lon! - 7.01) < 0.001, `GPS ${f.lat} ${f.lon}`);
  assert.deepEqual(exifLesen(readFileSync(new URL('./daten/foto_ohne_exif.jpg', import.meta.url))), {});
  assert.deepEqual(exifLesen(new Uint8Array([1, 2, 3])), {});    // kein JPEG
  assert.deepEqual(zeitWeicht('2026-12-10T09:40', '2026-12-09', '07:30'), { datum: true, uhrzeit: false });
  assert.deepEqual(zeitWeicht('2026-12-10T09:40', '2026-12-10', '07:30'), { datum: false, uhrzeit: true });
  assert.deepEqual(zeitWeicht('2026-12-10T08:10', '2026-12-10', '07:30'), { datum: false, uhrzeit: false });
});
