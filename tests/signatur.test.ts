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

import { vergabeTabelle } from '../src/module/ava/lvdruck';
import { vorab, fragenText, laufText, offeneAntworten } from '../src/module/ava/bieterversand';
import { sicherheitsErinnerung } from '../src/module/ava/rechnung';
test('Vergabevorschlag: Angebote nach Rang, ◆ am beauftragten bzw. am günstigsten', () => {
  const P = [{ id: 'p1', werte: { art: 'normal', menge: 10, oz: '01' } }];
  const A: { id: string; werte: Record<string, string | number | boolean | null> }[] = [{ id: 'a', werte: { bieter: 'k1', eingang: '2026-12-01' } }, { id: 'b', werte: { bieter: 'k2', eingang: '2026-12-01', nachlass: 10 } }];
  const E = [{ id: '1', werte: { angebot: 'a', position: 'p1', ep: 100 } }, { id: '2', werte: { angebot: 'b', position: 'p1', ep: 105 } }];
  const t = vergabeTabelle(P, A, E, (k) => k)[0]!.zeilen.map((z) => z.zellen);
  assert.deepEqual(t.map((z) => [z[0], z[1], z[2]]), [['◆', '1', 'k2'], ['', '2', 'k1']]);
  const t2 = vergabeTabelle(P, [{ ...A[0]!, werte: { ...A[0]!.werte, beauftragt: true } }, A[1]!], E, (k) => k)[0]!.zeilen.map((z) => z.zellen);
  assert.equal(t2.find((z) => z[2] === 'k1')![0], '◆');
});
test('Absage: nur wer ein Angebot abgegeben hat, nicht beauftragt ist und noch keine Absage hat', () => {
  const A: { id: string; werte: Record<string, string | number | boolean | null> }[] = [{ id: '1', werte: { eingang: '2026-12-01', beauftragt: true } }, { id: '2', werte: { eingang: '2026-12-01' } }, { id: '3', werte: {} }, { id: '4', werte: { eingang: '2026-12-01', abgesagt: '2026-12-05' } }];
  assert.deepEqual(vorab('absage', A).map((a) => a.id), ['2']);
});
test('Bieterfragen: nur beantwortete, noch nicht verschickte – im Text ohne die Firma, an alle Angeschriebenen', () => {
  const F: { id: string; werte: Record<string, string | number | boolean | null> }[] = [{ id: 'a', werte: { frage: 'Welche Estrichgüte?', antwort: 'CT-C25-F4', eingang: '2026-12-03', angebot: 'x' } }, { id: 'b', werte: { frage: 'Gerüst bauseits?', antwort: ' ', eingang: '2026-12-01' } },
    { id: 'c', werte: { frage: 'Baustrom?', antwort: 'bauseits', eingang: '2026-12-02', verschickt_am: '2026-12-02' } }, { id: 'd', werte: { frage: 'Zufahrt?', antwort: 'über den Hof', eingang: '2026-12-02' } }];
  assert.deepEqual(offeneAntworten(F).map((f) => f.id), ['d', 'a']);
  assert.equal(fragenText(offeneAntworten(F)), 'Frage 1: Zufahrt?\nAntwort: über den Hof\n\nFrage 2: Welche Estrichgüte?\nAntwort: CT-C25-F4');
  const t = laufText('antworten', { nummer: '07', name: 'Estrich', abgabe: '2026-12-20' }, { name: 'Haus' }, undefined, false, { fragen: fragenText(offeneAntworten(F)) });
  assert.match(t.text, /Frage 1: Zufahrt\?/); assert.match(t.betreff, /^Antworten auf Bieterfragen: LV 07 Estrich/);
  const A: typeof F = [{ id: '1', werte: { angeschrieben: '2026-12-01' } }, { id: '2', werte: {} }, { id: '3', werte: { angeschrieben: '2026-12-01', rueckmeldung: 'gibt_nicht_ab' } }];
  assert.deepEqual(vorab('antworten', A).map((a) => a.id), ['1']);
});
test('Sicherheiten: Begehung drei Monate vor Ende der Verjährung, Bürgschaften zurückgeben', () => {
  const lv = { nummer: '07', name: 'Estrich', abnahme: '2026-06-15', gewaehrleistung_jahre: 5, ma_form: 'buergschaft', ma_eingang: '2026-07-01', ve_form: 'buergschaft', ve_eingang: '2026-01-10' };
  assert.equal(sicherheitsErinnerung('begehung', lv, 'P1 Haus')!.faellig, '2031-03-15');
  assert.match(sicherheitsErinnerung('begehung', lv, 'P1 Haus')!.betreff, /Gewährleistung endet am 15\.06\.2031: LV 07 Estrich/);
  assert.equal(sicherheitsErinnerung('ma', lv, '')!.faellig, '2031-06-15');
  assert.equal(sicherheitsErinnerung('ve', lv, '')!.faellig, '2026-06-15');
  assert.equal(sicherheitsErinnerung('ma', { ...lv, ma_rueckgabe: '2031-06-20' }, ''), null);
  assert.equal(sicherheitsErinnerung('ve', { ...lv, ve_form: 'einbehalt' }, ''), null);
  assert.equal(sicherheitsErinnerung('begehung', { ...lv, abnahme: '' }, ''), null);
  assert.equal(sicherheitsErinnerung('begehung', { nummer: '1', abnahme: '2026-06-15' }, '')!.faellig, '2030-03-15');   // ohne Angabe 4 Jahre
});

test('Bieterfrage: Antwort an alle oder einzelne (16.12.2026)', async () => {
  const { antwortAn } = await import('../src/module/ava/bieterversand');
  assert.equal(antwortAn({ id: 'f', werte: {} }, 'a1'), true, 'leer: an alle');
  assert.equal(antwortAn({ id: 'f', werte: { antwort_an: 'a1' } }, 'a1'), true);
  assert.equal(antwortAn({ id: 'f', werte: { antwort_an: 'a1' } }, 'a2'), false, 'nur die Fragende');
  assert.equal(antwortAn({ id: 'f', werte: { antwort_an: 'a1,a3' } }, 'a3'), true);
});
