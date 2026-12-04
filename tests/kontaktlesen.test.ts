// Kontakt aus dem Text eines Bildschirmausschnitts (Adressen → „Vom Bildschirm …“)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kontaktAusText } from '../src/kern/kontaktlesen';

test('Impressum einer Firma: Firma, Ansprechpartner:in, Anschrift, Telefon, Mobil, E-Mail, Internet', () => {
  const v = kontaktAusText(`Impressum
Malerbetrieb Kunz GmbH
Herr Peter Kunz
Geschäftsführer
Hauptstraße 12a
45127 Essen
Tel.: 0201 123456-0
Fax: 0201 123456-9
Mobil: 0171 2345678
E-Mail: info@maler-kunz.de
www.maler-kunz.de
Amtsgericht Essen HRB 12345`);
  assert.deepEqual({ name: v.name, art: v.art, anrede: v.anrede, ap: v.ansprechpartner, funktion: v.funktion, strasse: v.strasse, plz: v.plz, ort: v.ort, tel: v.telefon, mobil: v.mobil, email: v.email, web: v.web },
    { name: 'Malerbetrieb Kunz GmbH', art: 'firma', anrede: 'Herr', ap: 'Peter Kunz', funktion: 'Geschäftsführer', strasse: 'Hauptstraße 12a', plz: '45127', ort: 'Essen',
      tel: '0201 123456-0', mobil: '0171 2345678', email: 'info@maler-kunz.de', web: 'www.maler-kunz.de' });
});

test('Mail-Signatur einer Privatperson in einer Zeile: Bauherr:in mit Anschrift', () => {
  const v = kontaktAusText('Viele Grüße\nAnna Beispiel\nRosenweg 3, 45133 Essen | 0201 987654 | anna@beispiel.de');
  assert.equal(v.art, 'bauherr'); assert.equal(v.name, 'Anna Beispiel');
  assert.equal(v.strasse, 'Rosenweg 3'); assert.equal(v.plz, '45133'); assert.equal(v.ort, 'Essen'); assert.equal(v.email, 'anna@beispiel.de');
});
