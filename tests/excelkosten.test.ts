// Kosten aus Excel (wie bisher): alte .xls lesen (Werte und Formeln), neue .xlsx mit geteilten Formeln, die Regeln der Liste
// (Einzelbeträge, Rechenfehler, doppelte Summen, 441 → 444, Lücken, DIN 276:2008 → 2018), Zeilen der Kostenermittlung, KG 700 als Baunebenkosten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MUSTERLISTE as LISTE, xlsBauen } from './xlsbau';
import { xlsZellen, istXls } from '../src/kern/xlsdatei';
import { excelZellen, tabelleLesen } from '../src/kern/tabellendatei';
import { zelleBei } from '../src/kern/officedatei';
import { zip } from '../src/kern/xlsx';
import { einzelbetraege, excelLesen, excelMeta, excelMetaLesen, excelZeilen, vorschlagNehmen } from '../src/module/baukosten/exceleinlesen';
import { einstellungen, kostenzeilen, rechnen } from '../src/module/baukosten/rechnen';


test('alte .xls (BIFF8): Texte, Zahlen, Formeln als Text wie in Excel, Bezug auf andere Datei', () => {
  const b = xlsBauen(LISTE), z = xlsZellen(b);
  assert.ok(istXls(b));
  assert.deepEqual(zelleBei(z, 5, 2), { wert: 'Tragende Außenwände', formel: null });
  assert.deepEqual(zelleBei(z, 5, 5), { wert: 15064.5, formel: '1296+12568.5+1200' });
  assert.equal(zelleBei(z, 8, 3)?.formel, 'E7*1.19');
  assert.equal(zelleBei(z, 4, 3)?.formel, 'SUM(C5:C9)');
  assert.equal(zelleBei(z, 13, 5)?.formel, "'[ext]'!F113");
  assert.equal(zelleBei(z, 6, 5)?.wert, 8000);
  assert.throws(() => xlsZellen(new Uint8Array(600)), /alten Format/);
});

test('.xls auch als Tabelle (Einlesen in allen Apps): Zeilen als Text', async () => {
  const t = await tabelleLesen('liste.xls', xlsBauen({ A1: 'Kurztext', B1: 'Menge', A2: 'Mauerwerk', B2: 12.5 }));
  assert.deepEqual(t, { kopf: ['Kurztext', 'Menge'], zeilen: [['Mauerwerk', '12.5']] });
});

test('.xlsx: Formeln mit, geteilte Formeln auf die Zelle verschoben', async () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  const blatt = `<worksheet><sheetData>
    <row r="2"><c r="A2"><v>331</v></c><c r="C2"><f t="shared" ref="C2:C3" si="0">E2*1.19</f><v>1</v></c><c r="E2"><f>100+200</f><v>300</v></c></row>
    <row r="3"><c r="A3"><v>332</v></c><c r="C3"><f t="shared" si="0"/><v>2</v></c><c r="E3"><v>50</v></c></row></sheetData></worksheet>`;
  const z = await excelZellen(zip([['xl/worksheets/sheet1.xml', enc(blatt)]]));
  assert.deepEqual(zelleBei(z, 2, 5), { wert: 300, formel: '100+200' });
  assert.equal(zelleBei(z, 3, 3)?.formel, 'E3*1.19');
});

test('beschädigte und geschützte Excel-Dateien: eine Meldung, die sagt, was zu tun ist (28.12.2026)', async () => {
  const enc = (t: string) => new TextEncoder().encode(t), mit = (zelle: string) => zip([['xl/worksheets/sheet1.xml', enc(`<worksheet><sheetData><row r="1">${zelle}</row></sheetData></worksheet>`)]]);
  const heil = mit('<c r="A1"><v>1</v></c>');
  assert.equal((await tabelleLesen('a.xlsx', heil)).kopf[0], '1');
  await assert.rejects(tabelleLesen('a.xlsx', mit('<c r="A1"><v>1</v>')), /beschädigt/);
  await assert.rejects(tabelleLesen('a.xlsx', mit('<c r="ZZZZZ1"><v>1</v></c>')), /beschädigt/, 'eine Spalte, die es in Excel nicht gibt, hielt den Browser an');
  await assert.rejects(tabelleLesen('a.xlsx', enc('Hallo')), /kein Office-Dokument/);
  // eine geschützte .xlsx liegt in derselben Hülle wie eine alte .xls, statt „Workbook“ steht darin „EncryptedPackage“
  const b = xlsBauen({ A1: 'x' }), utf16 = (t: string) => Buffer.from(t, 'utf16le'), wo = Buffer.from(b).indexOf(utf16('Workbook'));
  b.set(utf16('EncryptedPackage'), wo); b[wo + 0x40] = 34;
  await assert.rejects(tabelleLesen('a.xlsx', b), /Kennwort geschützt/);
});

test('Einzelbeträge aus Formeln nur aus Zahlen', () => {
  assert.deepEqual(einzelbetraege('1296+12568,5-200'), [1296, 12568.5, -200]);
  assert.deepEqual(einzelbetraege('1500'), [1500]);
  assert.equal(einzelbetraege('E5*1.19'), null);
  assert.equal(einzelbetraege(null), null);
});

test('Liste lesen wie bisher: Beträge je KG (2018), Einzelbeträge, Befunde', () => {
  const s = excelLesen('Musterhaus.xls', xlsZellen(xlsBauen(LISTE)));
  assert.equal(s.summe, 59064.5);
  assert.deepEqual(s.zeilen.filter((z) => z.kgAlt === '331').map((z) => [z.name, z.betrag]), [['Betrag 1', 1296], ['Betrag 2', 12568.5], ['Betrag 3', 1200]]);
  const z324 = s.zeilen.find((z) => z.kgAlt === '324')!;
  assert.deepEqual([z324.kg, z324.betrag], ['322', 8000]);
  assert.ok(s.zeilen.find((z) => z.kg === '351')!.extern);
  const art = (a: string) => s.befunde.filter((b) => b.art === a).map((b) => b.kg).sort();
  assert.deepEqual(art('rechenfehler'), ['334', '335', '351']);
  assert.match(s.befunde.find((b) => b.kg === '334')!.text, /Zeile 7 statt 8/);
  assert.deepEqual(art('gefahr'), ['330']);
  assert.deepEqual(art('pruefen'), ['429', '441']);
  assert.equal(s.befunde.find((b) => b.kg === '441')!.nach, '444');
  assert.deepEqual(art('luecke'), ['391', '743', '744', '745']);
  assert.deepEqual(art('umgesetzt'), ['322']);
  assert.deepEqual(art('ohne_aufteilung'), ['351']);
  assert.equal(s.namenAlt['324'], 'Unterböden und Bodenplatten');
});

test('Vorschlag 441 → 444, Zeilen der Kostenermittlung, KG 700 als Baunebenkosten (nicht doppelt)', () => {
  const s0 = excelLesen('Musterhaus.xls', xlsZellen(xlsBauen(LISTE)));
  const s = vorschlagNehmen(s0, s0.befunde.find((b) => b.nach)!);
  assert.equal(s.zeilen.find((z) => z.kgAlt === '441')!.kg, '444');
  assert.ok(!s.befunde.some((b) => b.nach));
  const m = excelMetaLesen(excelMeta(s))!;
  assert.equal(m.war[s.zeilen.find((z) => z.kgAlt === '441')!.id], '441');
  const zeilen = excelZeilen(s);
  assert.deepEqual([zeilen[0]!.einheit, zeilen[0]!.menge, zeilen[0]!.ep, zeilen[0]!.art, zeilen[0]!.name], ['psch', 1, 1296, 'excel', 'Tragende Außenwände – Betrag 1']);
  const c = rechnen(kostenzeilen(zeilen, {}), einstellungen({ risiko: 0, mwst: 19 }));
  assert.equal(c.kg300, 15064.5 + 8000 + 5000 + 7000);
  assert.equal(c.kg400, 12000);
  assert.equal(c.nk, 12000);   // die Zeile der KG 700, keine Prozent dazu
  assert.equal(c.extra, 0);
  assert.equal(c.total, 59064.5);
});
