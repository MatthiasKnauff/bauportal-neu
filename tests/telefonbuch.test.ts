// Telefonbuch für die Telefonanlage: Name zur Nummer (FreePBX) und Verzeichnis für die Yealink-Telefone (18.12.2026)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ziffern } from '../src/kern/aehnlich';
import { nameZurNummer, rufnummer, telefonbuch, vorwahlAus, yealinkVerzeichnis } from '../src/kern/telefonbuch';

test('Rufnummern werden gleich geschrieben – +49, +49 (0), 0049 und Ausland', () => {
  assert.equal(ziffern('0201 / 77 78-61'), '0201777861');
  assert.equal(ziffern('+49 201 777861'), '0201777861');
  assert.equal(ziffern('+49 (0)201 777861'), '0201777861');
  assert.equal(ziffern('0049 201 777861'), '0201777861');
  assert.equal(ziffern('+43 1 234567'), '00431234567');
  assert.equal(ziffern('12345'), '');
});

const buch = telefonbuch([
  { id: 'a', name: 'Muster Bau GmbH', ansprechpartner: 'Erika Muster', telefon: '0201 12345-0', mobil: '0151 1112223' },
  { id: 'b', name: 'Familie Telgenbrock', ansprechpartner: '', telefon: '+49 (0)2361 98765', mobil: '0170 5556667' },
  { id: 'c', name: 'Leer GmbH' },
], [
  { kontakt: 'a', art: 'telefon', wert: '0201 12345-99', bezeichnung: 'Lager' },
  { kontakt: 'a', art: 'person', wert: 'Max Polier', telefon: '0201 12345-27', mobil: '0160 9998887' },
  { kontakt: 'a', art: 'email', wert: 'info@muster.de' },
]);

test('Telefonbuch: Firma mit Zentrale und weiteren Nummern, Ansprechpersonen mit Firma, ohne Nummer kein Eintrag', () => {
  assert.deepEqual(buch.map((e) => e.name), ['Erika Muster (Muster Bau GmbH)', 'Familie Telgenbrock', 'Max Polier (Muster Bau GmbH)', 'Muster Bau GmbH']);
  assert.deepEqual(buch.find((e) => e.name === 'Muster Bau GmbH')!.nummern.map((n) => [n.art, n.ziffern]), [['Telefon', '0201123450'], ['Lager', '02011234599']]);
  assert.deepEqual(buch.find((e) => e.name === 'Familie Telgenbrock')!.nummern.map((n) => n.art), ['Telefon', 'Mobil']);   // ohne Ansprechperson gehört das Mobil dem Kontakt
});

test('Name zur Nummer: genau gleich (Person vor Firma), sonst Durchwahl unter dem Stamm der Firma', () => {
  assert.equal(nameZurNummer(buch, '+491511112223'), 'Erika Muster (Muster Bau GmbH)');
  assert.equal(nameZurNummer(buch, '020112345 27'), 'Max Polier (Muster Bau GmbH)');
  assert.equal(nameZurNummer(buch, '0201 12345 41'), 'Muster Bau GmbH');   // Durchwahl ohne eigenen Eintrag: die Firma, nicht die Person
  assert.equal(nameZurNummer(buch, '02361 98765'), 'Familie Telgenbrock');
  assert.equal(nameZurNummer(buch, '0201 777861'), '');
  assert.equal(nameZurNummer(buch, 'anonymous'), '');
});

test('Yealink-Verzeichnis: alle bzw. gesucht, Zeichen maskiert', () => {
  const alle = yealinkVerzeichnis(buch);
  assert.match(alle, /^<\?xml[^>]+>\n<YealinkIPPhoneDirectory>/);
  assert.equal((alle.match(/<DirectoryEntry>/g) ?? []).length, 4);
  assert.match(alle, /<Name>Max Polier \(Muster Bau GmbH\)<\/Name><Telephone label="Telefon">02011234527<\/Telephone><Telephone label="Mobil">01609998887<\/Telephone>/);
  const gesucht = yealinkVerzeichnis(buch, 'telgen');
  assert.equal((gesucht.match(/<DirectoryEntry>/g) ?? []).length, 1);
  assert.equal((yealinkVerzeichnis(buch, '12345').match(/<DirectoryEntry>/g) ?? []).length, 2);   // auch nach Ziffern
  assert.match(yealinkVerzeichnis(telefonbuch([{ id: 'x', name: 'A & B <GmbH>', telefon: '0201 123456' }], [])), /<Name>A &amp; B &lt;GmbH&gt;<\/Name>/);
});

test('Ähnliche Nummern: Stamm nur bei Bindestrich, Ortsvorwahl ergänzt, keine falschen Treffer', () => {
  assert.equal(vorwahlAus('0201 777861'), '0201');
  assert.equal(vorwahlAus('+49 (0)201/777861'), '0201');
  assert.equal(vorwahlAus('0201777861'), '');
  assert.equal(rufnummer('77 78 61', '0201'), '0201777861');
  assert.equal(rufnummer('0170 1234567', '0201'), '01701234567');
  const b = telefonbuch([
    { id: 'a', name: 'Nachbar', telefon: '0201 777860' },                               // endet auf 0, aber ohne Bindestrich: kein Stamm
    { id: 'b', name: 'Schreinerei Holz', ansprechpartner: 'Paul Holz', telefon: '02361 4040-12' },   // Durchwahl als Stamm
    { id: 'c', name: 'Bäcker um die Ecke', telefon: '55 66 77' },                      // Ortsnummer ohne Vorwahl
  ], [], '0201');
  assert.equal(nameZurNummer(b, '0201 777861', '0201'), '', 'nur ähnlich – kein Name');
  assert.equal(nameZurNummer(b, '02361 4040 33', '0201'), 'Schreinerei Holz', 'andere Durchwahl derselben Firma');
  assert.equal(nameZurNummer(b, '02361 40401', '0201'), 'Schreinerei Holz', 'Zentrale unter dem Stamm');
  assert.equal(nameZurNummer(b, '0201 556677', '0201'), 'Bäcker um die Ecke', 'gespeichert ohne Vorwahl');
  assert.equal(nameZurNummer(b, '556677', '0201'), 'Bäcker um die Ecke', 'Anruf ohne Vorwahl');
  assert.equal(nameZurNummer(b, '0201 556678', '0201'), '', 'eine Ziffer anders – kein Name');
});
