import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fehlendeAngaben, fehlendeText } from '../src/module/ava/bieterangaben';
import { bieterFeld } from '../src/kern/textergaenzung';

test('Fehlende Angaben der Bieter:in: nur Fragen ohne Vorschlag, nur bepreiste Positionen, eine Angabe genügt', () => {
  const pos = [
    { id: 'a', oz: '01.0010', langtext: `Fenster liefern. ${bieterFeld('Fabrikat')} ${bieterFeld('Typ')}` },
    { id: 'b', oz: '01.0020', langtext: `Tür. ${bieterFeld('Hersteller', 'Hörmann')}` },
    { id: 'c', oz: '01.0030', langtext: `Griff. ${bieterFeld('Fabrikat')}` },
    { id: 'd', oz: '01.0040', langtext: `Zarge. ${bieterFeld('Fabrikat')}` },
  ];
  const l = fehlendeAngaben(pos, (id) => (id === 'c' ? 'FSB 1070' : undefined), (id) => id !== 'd');
  assert.deepEqual(l, [{ id: 'a', oz: '01.0010', fragen: ['Fabrikat', 'Typ'] }]);
  assert.equal(fehlendeText(l), '01.0010 Fabrikat, Typ');
});
