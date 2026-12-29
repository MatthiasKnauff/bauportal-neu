// Mails als HTML lesen (11.12.2026): entschärft für den abgeschotteten Rahmen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cidEinsetzen, mailAlsText, mailHatFremdeBilder, mailHtmlKoerper, mailHtmlSicher } from '../src/kern/mailhtml';
import { pakete } from '../src/module/verwaltung/versand';

test('Mail-HTML: aktive Inhalte heraus, nichts von außen ohne Wunsch, Formatierung bleibt', () => {
  const roh = '<html><head><style>p.x{color:red} @import url(http://boese/x.css);</style><script>alert(1)</script></head><body onload="x()"><p class="x" onclick="y()">Guten <b>Tag</b></p>'
    + '<a href="javascript:alert(2)">klick</a><a href="https://gk3.de">Seite</a><img src="https://zaehler.example/p.gif"><iframe src="https://x"></iframe><form action="https://x"><input name="a"></form><table><tr><td>1</td></tr></table></body></html>';
  const s = mailHtmlSicher(roh);
  assert.ok(!/<script|alert\(1\)|onload|onclick|javascript:|<iframe|<form|<input|@import/i.test(s), 'Skripte, Ereignisse, Rahmen, Formulare und @import sind weg');
  assert.ok(/<p class="x">Guten <b>Tag<\/b><\/p>/.test(s) && /p\.x\{color:red\}/.test(s) && /<table>/.test(s) && /href="https:\/\/gk3\.de"/.test(s), 'Text, Stil, Tabelle und Link bleiben');
  assert.ok(/img-src data:;/.test(s) && /default-src 'none'/.test(s) && /<base target="_blank">/.test(s), 'ohne Wunsch lädt nichts von außen; Links öffnen in neuem Tab');
  assert.ok(/img-src data: https: http:;/.test(mailHtmlSicher(roh, true)), 'mit „Bilder laden“ dürfen Bilder von außen');
  assert.equal(mailHatFremdeBilder(roh), true); assert.equal(mailHatFremdeBilder('<p>nur Text <img src="data:image/png;base64,AA"></p>'), false);
});

test('Formatiert geschriebene Mail (11.12.2026): Inhalt entschärft, HTML geht im Paket mit', () => {
  assert.equal(mailHtmlKoerper('<b>Danke</b><script>x()</script><img src="x" onerror="y()"><a href="javascript:z()">a</a>'), '<b>Danke</b><img src="x"><a>a</a>');
  const n = { id: 'n', werte: { an: 'a@b.de', betreff: 'AW', text: 'Danke', html: '<b>Danke</b>', art: 'mitteilung', stand: 'wartet' } };
  const p = pakete([n as never], new Date('2026-12-11T10:00:00Z'), { buendeln: '', uhrzeit: '', letzter: '' }).pakete;
  assert.equal(p[0]?.html, '<b>Danke</b>'); assert.equal(p[0]?.text, 'Danke');
});

test('Bilder in der Mail selbst (cid:) werden zu data:-Adressen, andere bleiben', () => {
  const h = cidEinsetzen('<img src="cid:Logo@01"><img src="cid:fehlt"><img src="cid:pdf1">', [{ cid: '<logo@01>', typ: 'image/png', daten: 'QUJD' }, { cid: 'pdf1', typ: 'application/pdf', daten: 'eA==' }]);
  assert.equal(h, '<img src="data:image/png;base64,QUJD"><img src="cid:fehlt"><img src="cid:pdf1">');
  assert.ok(/img-src data:;/.test(mailHtmlSicher(h)) && /data:image\/png/.test(mailHtmlSicher(h)), 'im Rahmen erlaubt: data:');
});

test('Mail als HTML: verbaute Mails halten den Server nicht an, halbe Marken gehen nicht in der Seite auf', () => {
  for (const t of ['<svg>', '<style>', '<!--', '<body>', '<img ', '<style>@import']) {
    const roh = t.repeat(1_000_000 / t.length), ab = performance.now();
    mailHtmlSicher(roh); mailHatFremdeBilder(roh);
    assert.ok(performance.now() - ab < 3000, `${t}: ${Math.round(performance.now() - ab)} ms`);   // vorher Minuten
  }
  assert.equal(mailHtmlKoerper('<img/onerror=y() src=x><img src="x"onerror="y()">'), '<img src=x><img src="x">', 'auch ohne Leerzeichen vor dem Ereignis');
  assert.equal(mailHtmlKoerper('<p>Hallo</p><script src="x"'), '<p>Hallo</p>');
  assert.equal(mailHtmlKoerper('a <!-- <b>x</b> --> b <SVG><p>weg</p></SVG> c <input value=">"> d <button>e</button>'), 'a  b  c "> d e');
  assert.equal(mailHtmlKoerper('Preis < 5 € und <!-- ohne Ende <b>fett</b>'), 'Preis < 5 € und <!-- ohne Ende <b>fett</b>');
  assert.ok(mailHatFremdeBilder('<p>x</p><img width="1" src="https://z.de/p.gif">') && !mailHatFremdeBilder('<img src="cid:a"> https://z.de'));
});

test('Mail nur als HTML: Text für Vorschau und Zuordnung – Umlaute, Absätze, ohne Stile', () => {
  const h = '<html><head><title>x</title><style>p{color:red}</style></head><body><p>Sch&ouml;ne Gr&uuml;&szlig;e,</p>\r\n<p>12&nbsp;m&sup2; &#8211; &amp;uuml; &unbekannt; &#99999999;</p><!-- weg --><div>Ende<br>da</div></body></html>';
  assert.equal(mailAlsText(h), 'Schöne Grüße,\n\n12 m² – &uuml; &unbekannt; &#99999999;\nEnde\nda');
  const lang = '<style'.repeat(100_000), ab = performance.now(); mailAlsText(lang); assert.ok(performance.now() - ab < 2000);
});
