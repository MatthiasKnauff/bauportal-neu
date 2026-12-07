// E-Mail-Signatur (kern/signatur.ts, 07.12.2026): Text mit Platzhaltern, HTML aus Outlook/Word bereinigt, HTML-Fassung der Mail
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { htmlBereinigen, mailHtml, signaturText } from '../src/kern/signatur';

const buero = { name: 'GK3', strasse: 'Musterweg 1', plz: '45127', ort: 'Essen', telefon: '0201 1', email: 'mail@gk3.de', web: 'gk3.de' };

test('ab Werk: Name, Funktion, Büro – leere Zeilen fallen weg', () => {
  assert.equal(signaturText({ name: 'Matthias Knauff', email: 'mk@gk3.de' }, buero), 'Matthias Knauff\nGK3\nMusterweg 1, 45127 Essen\nTel. 0201 1 · mk@gk3.de\ngk3.de');
  assert.equal(signaturText({ name: 'M K', funktion: 'Bauleitung', telefon: '0171' }, buero).split('\n')[1], 'Bauleitung');
});
test('eigene Signatur mit Platzhaltern', () => {
  assert.equal(signaturText({ name: 'Matthias Knauff', mailsignatur: 'Viele Grüße\n{vorname}\n{buero}' }, buero), 'Viele Grüße\nMatthias\nGK3');
});
test('HTML bereinigt: kein Skript, keine Ereignisse, nur sichere Adressen', () => {
  const h = htmlBereinigen('<p onclick="x()" style="color: red; background: url(x)">Hallo<script>alert(1)</script></p><a href="javascript:alert(1)">a</a><img src="https://x/l.png"><o:p></o:p>');
  assert.equal(h, '<p style="color: red">Hallo</p><a>a</a><img src="https://x/l.png">');
});
test('Mail als HTML: an der Stelle der Text-Signatur die HTML-Signatur', () => {
  const b = { name: 'Matthias Knauff', mailsignatur: '{name}', mailsignatur_html: '<b>{name}</b>' };
  assert.equal(mailHtml('Hallo\n\nMatthias Knauff', b, buero), '<div style="font-family: Arial, sans-serif; font-size: 14px">Hallo<br><br><b>Matthias Knauff</b></div>');
  assert.equal(mailHtml('Hallo', { name: 'X' }, buero), null);
});

import { istPlotdienst } from '../src/module/adressen/plotdienst';
test('Plotdienst wie bisher: Art „Plot…“ oder Gewerk „Plotdienst“', () => {
  assert.ok(istPlotdienst({ art: 'plotdienst' })); assert.ok(istPlotdienst({ art: 'Plotservice' }));
  assert.ok(istPlotdienst({ art: 'firma', gewerk: 'Druck, Plotdienst' })); assert.ok(!istPlotdienst({ art: 'firma', gewerk: 'Maler' }));
});
