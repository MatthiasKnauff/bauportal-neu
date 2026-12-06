import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formteile, grenzeAus } from '../src/kern/mehrteilig';

test('Formular mit Datei: Felder und Dateien je Teil', () => {
  const g = '----WebKitFormBoundaryX1';
  assert.equal(grenzeAus(`multipart/form-data; boundary=${g}`), g);
  assert.equal(grenzeAus('multipart/form-data; boundary="a b"'), 'a b');
  assert.equal(grenzeAus('application/json'), null);
  const bin = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x0d, 0x0a, 0x00, 0xff, 0x2d, 0x2d]);   // %PDF, CRLF und „--“ im Inhalt
  const body = Buffer.concat([
    Buffer.from(`--${g}\r\nContent-Disposition: form-data; name="text"\r\n\r\nGrüße aus dem Bad\r\n`),
    Buffer.from(`--${g}\r\nContent-Disposition: form-data; name="datei"; filename="C:\\fakepath\\Fenster.pdf"\r\nContent-Type: application/pdf\r\n\r\n`), bin, Buffer.from('\r\n'),
    Buffer.from(`--${g}--\r\n`)]);
  const t = formteile(body, g);
  assert.equal(t.length, 2);
  assert.deepEqual({ feld: t[0]!.feld, text: t[0]!.daten.toString('utf8'), name: t[0]!.name }, { feld: 'text', text: 'Grüße aus dem Bad', name: undefined });
  assert.equal(t[1]!.name, 'Fenster.pdf', 'nur der Dateiname, ohne Pfad');
  assert.equal(t[1]!.typ, 'application/pdf');
  assert.ok(t[1]!.daten.equals(bin), 'Inhalt unverändert (auch mit Zeilenumbruch und Strichen)');
  assert.deepEqual(formteile(Buffer.from('kaputt'), g), []);
  assert.deepEqual(formteile(Buffer.from(`--${g}\r\nohne Kopf`), g), [], 'ohne Ende: nichts');
});
