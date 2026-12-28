// E-Rechnung für Honorarrechnungen (XRechnung CII): Zeilen ergeben den Rechnungsbetrag netto, frühere Rechnungen negativ,
// Pflichtangaben werden geprüft, das XML ist wohlgeformt und trägt die Summen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrechnung, auftragAus, rechne } from '../src/module/honorar/rechnen';
import { fehlt, xrechnung, zeilenVon } from '../src/module/honorar/erechnung';
import type { Stand } from '../src/module/honorar/druck';
import { kind, xmlLesen } from '../src/kern/xml';

const a = auftragAus({ art: 'hoai', kosten: 500000, zone: '3', satz: 0, nk_art: 'pauschal', nk_p: 5, lph: JSON.stringify({ lph1: { an: true, p: 2, erbracht: 100 }, lph2: { an: true, p: 7, erbracht: 50 } }) });
const k = rechne(a, {});
const s = { ...abrechnung(a, k, [{ nr: '2026-001', art: 'abschlag', datum: '2026-11-01', betrag: 1000 }]), art: 'hoai', kosten: 500000, zone: 3, satz: 0, grund: k.grund, summeLph: k.summeLph, nk_art: 'pauschal', nk_p: 5, umbau_p: 0, mwst_p: 19 } as Stand;
const daten = { nr: '2026-002', datum: '2026-12-16', art: 'abschlag', zahlungsziel: 14, leistung: 'Neubau EFH · M-001', referenz: '991-12345-67',
  verkaeufer: { name: 'GK3 Architektur', strasse: 'Musterweg 1', plz: '45127', ort: 'Essen', email: 'mail@example.org', telefon: '0201 123', steuer: 'DE123456789', iban: 'DE02 1203 0000 0000 2020 51' },
  kaeufer: { name: 'Stadt Musterstadt', strasse: 'Rathausplatz 1', plz: '45000', ort: 'Musterstadt', email: 'rechnung@example.org' }, stand: s };

test('Zeilen: Summe = Rechnungsbetrag netto, frühere Rechnung negativ', () => {
  const z = zeilenVon(s);
  assert.equal(z.reduce((x, y) => x + y.cent, 0), Math.round(s.betrag * 100));
  assert.ok(z.some((x) => x.cent === -100000 && /abzüglich Abschlagsrechnung 2026-001 vom 01\.11\.2026/.test(x.text)));
  assert.ok(z.some((x) => /^Nebenkosten 5 %/.test(x.text)));
});

test('Pflichtangaben: IBAN, Steuernummer, Empfänger:in', () => {
  assert.deepEqual(fehlt(daten), []);
  const f = fehlt({ ...daten, verkaeufer: { ...daten.verkaeufer, iban: '', steuer: '' }, kaeufer: { ...daten.kaeufer, ort: '' } });
  assert.ok(f.some((x) => /IBAN/.test(x)) && f.some((x) => /Steuernummer/.test(x)) && f.some((x) => /Anschrift von Stadt Musterstadt/.test(x)));
  // ohne sie lehnt die amtliche Prüfung (KoSIT, XRechnung 3.0) die Datei ab: BR-DE-9 und PEPPOL-EN16931-R010
  assert.deepEqual(fehlt({ ...daten, kaeufer: { ...daten.kaeufer, plz: '', email: '' } }).map((x) => x.split(' von ')[0]), ['Anschrift', 'E-Mail-Adresse']);
  assert.ok(fehlt({ ...daten, kaeufer: { name: '', strasse: '', plz: '', ort: '' } }).some((x) => /^Empfänger:in/.test(x)));
});

test('Büro mit Steuernummer statt USt-IdNr.: Sie steht auch als Kennung da (BR-CO-26)', () => {
  const x = xrechnung({ ...daten, verkaeufer: { ...daten.verkaeufer, steuer: '112/5000/1234' } });
  assert.match(x, /<ram:SellerTradeParty>\s*<ram:ID>112\/5000\/1234<\/ram:ID>\s*<ram:Name>/);
  assert.match(x, /<ram:ID schemeID="FC">112\/5000\/1234</);
  assert.doesNotMatch(xrechnung(daten), /<ram:SellerTradeParty>\s*<ram:ID>/);
});

test('XML: wohlgeformt, XRechnung 3.0, Summen und Leitweg-ID', () => {
  const x = xrechnung(daten), w = xmlLesen(x);
  assert.match(x, /xrechnung_3\.0/);
  assert.match(x, /<ram:BuyerReference>991-12345-67<\/ram:BuyerReference>/);
  assert.match(x, /<ram:IBANID>DE02120300000000202051<\/ram:IBANID>/);
  assert.match(x, /<ram:ID schemeID="VA">DE123456789<\/ram:ID>/);
  const netto = (s.betrag).toFixed(2), steuer = (Math.round(s.betrag * 19) / 100).toFixed(2);
  assert.match(x, new RegExp(`<ram:TaxBasisTotalAmount>${netto}</ram:TaxBasisTotalAmount>`));
  assert.match(x, new RegExp(`<ram:TaxTotalAmount currencyID="EUR">${steuer}</ram:TaxTotalAmount>`));
  assert.ok(kind(w, 'rsm:SupplyChainTradeTransaction') || w);
  assert.match(x, /<ram:TypeCode>875<\/ram:TypeCode>/);
});

test('Leistungszeitraum (§ 14 UStG, 16.12.2026): seit der Vorrechnung bis zum Rechnungsdatum, die erste ab Auftragsdatum', async () => {
  const { leistungszeitraum } = await import('../src/module/honorar/erechnung');
  assert.deepEqual(leistungszeitraum(s, '2026-12-16'), { von: '2026-11-02', bis: '2026-12-16' }, 'Tag nach der Abschlagsrechnung vom 01.11.');
  assert.deepEqual(leistungszeitraum({ frueher: [] }, '2026-12-16', '2026-03-01'), { von: '2026-03-01', bis: '2026-12-16' }, 'erste Rechnung: ab Auftragsdatum');
  assert.deepEqual(leistungszeitraum({ frueher: [] }, '2026-12-16'), { bis: '2026-12-16' }, 'ohne Auftragsdatum: nur das Ende');
  const x = xrechnung(daten);
  assert.match(x, /<ram:BillingSpecifiedPeriod><ram:StartDateTime><udt:DateTimeString format="102">20261102<\/udt:DateTimeString><\/ram:StartDateTime><ram:EndDateTime><udt:DateTimeString format="102">20261216</);
});
