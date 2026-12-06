import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anmeldenameAus, konten } from '../src/server/m365benutzer';

test('Benutzer aus Microsoft 365: ohne Gäste, Anmeldename aus dem Konto, schon vorhandene erkannt', () => {
  assert.equal(anmeldenameAus('Max.Muster@gk3-architektur.de'), 'max.muster');
  const k = konten([
    { id: '1', displayName: 'Max Muster', mail: 'Max.Muster@gk3-architektur.de', userPrincipalName: 'max.muster@gk3-architektur.de', jobTitle: 'Bauleitung', accountEnabled: true, userType: 'Member' },
    { id: '2', displayName: 'Anna Alt', mail: null, userPrincipalName: 'anna@gk3-architektur.de', accountEnabled: false, userType: 'Member' },
    { id: '3', displayName: 'Gast', mail: 'gast@x.de', userPrincipalName: 'gast_x.de#EXT#@gk3.onmicrosoft.com', userType: 'Guest' },
  ], [{ id: 'b1', email: 'max.muster@gk3-architektur.de', anmeldename: 'mk' }, { id: 'b2', email: '', anmeldename: 'anna' }]);
  assert.deepEqual(k.map((x) => [x.name, x.anmeldename, x.email, x.aktiv, x.da]), [['Anna Alt', 'anna', 'anna@gk3-architektur.de', false, 'b2'], ['Max Muster', 'max.muster', 'max.muster@gk3-architektur.de', true, 'b1']]);
});
