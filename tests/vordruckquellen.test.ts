// Vordrucke aus dem Netz je Bundesland: NRW ab Werk die Architektenkammer (oder die frühere Einstellung), andere Länder nur mit Adresse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUELLE_NRW, vordruckQuellen } from '../src/module/bauantrag/formular';

test('Seiten je Bundesland', () => {
  assert.deepEqual([...vordruckQuellen('')], [['Nordrhein-Westfalen', QUELLE_NRW]]);
  assert.equal(vordruckQuellen('', 'https://alt.example/nrw').get('Nordrhein-Westfalen'), 'https://alt.example/nrw');
  const m = vordruckQuellen(JSON.stringify({ Bayern: 'https://by.example/vordrucke', Hessen: 'kein Link', 'Nordrhein-Westfalen': 'https://nrw.example' }));
  assert.equal(m.get('Bayern'), 'https://by.example/vordrucke');
  assert.equal(m.has('Hessen'), false);
  assert.equal(m.get('Nordrhein-Westfalen'), 'https://nrw.example');
  assert.equal(vordruckQuellen('{kaputt').size, 1);
});
