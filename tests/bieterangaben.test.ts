import { test } from 'node:test';
import assert from 'node:assert/strict';
import { antwortenAus, fehlendeAngaben, fehlendeText } from '../src/module/ava/bieterangaben';
import { gaebText } from '../src/kern/textergaenzung';
import { bieterFeld } from '../src/kern/textergaenzung';

test('Fehlende Angaben der Bieter:in: nur Fragen ohne Vorschlag, nur bepreiste Positionen, eine Angabe genügt', () => {
  const pos = [
    { id: 'a', oz: '01.0010', langtext: `Fenster liefern. ${bieterFeld('Fabrikat')} ${bieterFeld('Typ')}` },
    { id: 'b', oz: '01.0020', langtext: `Tür. ${bieterFeld('Hersteller', 'Hörmann')}` },
    { id: 'c', oz: '01.0030', langtext: `Griff. ${bieterFeld('Fabrikat')}` },
    { id: 'd', oz: '01.0040', langtext: `Zarge. ${bieterFeld('Fabrikat')}` },
    { id: 'e', oz: '01.0050', langtext: `Drücker. ${bieterFeld('Farbton', '', false)}` },   // freiwillig (08.12.2026): fehlt nie
  ];
  const l = fehlendeAngaben(pos, (id) => (id === 'c' ? 'FSB 1070' : undefined), (id) => id !== 'd');
  assert.deepEqual(l, [{ id: 'a', oz: '01.0010', fragen: ['Fabrikat', 'Typ'] }]);
  assert.equal(fehlendeText(l), '01.0010 Fabrikat, Typ');
});

test('Angaben der beauftragten Firma in den Auftrag (X86): je Ergänzung die Antwort', () => {
  const lang = `Fenster. ${bieterFeld('Fabrikat')} ${bieterFeld('Typ', 'Schüco AWS 75')}`;
  assert.deepEqual(antwortenAus(lang, 'Fabrikat: Schüco; Typ: AWS 90'), ['Schüco', 'AWS 90']);
  assert.deepEqual(antwortenAus(lang, undefined), ['', '']);
  const x = gaebText(lang, antwortenAus(lang, 'Fabrikat: Schüco; Typ: AWS 90'));
  assert.ok(x.includes('Schüco</span></ComplBody>') && x.includes('AWS 90</span></ComplBody>'), x);
});
