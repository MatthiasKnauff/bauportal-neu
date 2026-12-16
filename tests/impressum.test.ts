import { test } from 'node:test';
import assert from 'node:assert/strict';
import { impressumVerweis, kontaktAusText, privateAdresse } from '../src/server/impressum';

test('Impressum: E-Mail und Telefon, auch verschleiert', () => {
  assert.deepEqual(kontaktAusText('<p>Telefon: 0201 / 12 34 56<br>E-Mail: info [at] dach-mueller [dot] de</p>'), { email: 'info@dach-mueller.de', telefon: '0201 / 12 34 56' });
  assert.equal(kontaktAusText('<a href="mailto:buero@x.de?subject=Hallo">schreiben</a> Fon +49 201 99887').email, 'buero@x.de');
  assert.equal(kontaktAusText('<img src="logo@2x.png">').email, '');
});
test('Impressum: Verweis finden', () => {
  assert.equal(impressumVerweis('<a href="/kontakt">K</a><a href="/seite/impressum.html">Impressum</a>', 'https://x.de/'), 'https://x.de/seite/impressum.html');
  assert.equal(impressumVerweis('<a href="/rechtliches"><span>Impressum</span></a>', 'https://x.de/a/'), 'https://x.de/rechtliches');
  assert.equal(impressumVerweis('<a href="/x">X</a>', 'https://x.de'), null);
});
test('keine Abrufe ins eigene Netz', () => {
  for (const ip of ['10.0.0.1', '127.0.0.1', '192.168.131.13', '172.20.1.1', '169.254.1.1', '::1', 'fd00::1', '::ffff:10.1.1.1', '100.64.0.1']) assert.equal(privateAdresse(ip), true, ip);
  for (const ip of ['85.13.1.2', '2a01:4f8::1', '172.32.0.1']) assert.equal(privateAdresse(ip), false, ip);
});
