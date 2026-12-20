// Rechnung einlesen aus einem PDF der Firma (ohne E-Rechnung) als Kette: neues LV aus der Rechnung → Angebot → Auftrag → Rechnung.
// Nummer, Datum und Summen aus dem Text, Firma aus den Adressen erkannt, Mengen ins Aufmaß, Original bei der Rechnung, Stellen der
// Zahlen gemerkt (Prüfen im Dokument). Läuft nach ava.mjs.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
/** Ein kleines PDF mit Textzeilen (Helvetica, WinAnsi): [x, y (von oben, pt), Text] je Zeile. */
function pdf(zeilen) {
  const inhalt = zeilen.map(([x, y, t]) => `BT /F1 10 Tf ${x} ${842 - y} Td (${t.replace(/[()\\]/g, (c) => '\\' + c)}) Tj ET`).join('\n');
  const obj = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', `<< /Length ${Buffer.byteLength(inhalt, 'latin1')} >>\nstream\n${inhalt}\nendstream`];
  let s = '%PDF-1.4\n'; const off = [];
  obj.forEach((o, i) => { off.push(Buffer.byteLength(s, 'latin1')); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = Buffer.byteLength(s, 'latin1');
  s += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${off.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(s, 'latin1');
}
writeFileSync('/tmp/pruef/rechnung-pinsel.pdf', pdf([[60, 60, 'Malerbetrieb Pinsel GmbH'], [60, 74, 'Farbweg 3, 45127 Essen'], [60, 120, 'Rechnung Nr. R-2026-77'], [360, 120, 'Rechnungsdatum: 01.12.2026'],
  [60, 170, 'Pos.'], [110, 170, 'Bezeichnung'], [330, 170, 'Menge'], [380, 170, 'Einheit'], [430, 170, 'EP'], [500, 170, 'GP'],
  [60, 190, '01'], [110, 190, 'Fassade'],
  [60, 205, '01.0010'], [110, 205, 'Fassade streichen'], [330, 205, '120,00'], [380, 205, 'm2'], [430, 205, '12,50'], [500, 205, '1.500,00'],
  [60, 220, '01.0020'], [110, 220, 'Geruest stellen'], [330, 220, '1,00'], [380, 220, 'psch'], [430, 220, '800,00'], [500, 220, '800,00'],
  [330, 260, 'Summe netto'], [500, 260, '2.300,00'], [330, 275, 'Umsatzsteuer 19 %'], [500, 275, '437,00'], [330, 290, 'Endsumme'], [500, 290, '2.737,00']]));

const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
// Regel 10.12.2026: vor dem Speichern im Projektordner zeigt das Bauportal den Ordner – im Fenster „Ablegen“ bestätigen
const ablegenBestaetigen = async () => { const f = a.getByRole('dialog', { name: /^Ablegen – / }); await f.waitFor({ timeout: 30000 }); ok(/Ordner im Projektordner/.test(await f.innerText()), 'Ordner wird vor dem Speichern gezeigt'); await f.getByRole('button', { name: 'Ablegen', exact: true }).click(); await a.waitForTimeout(1500); };
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const projekt = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const firma = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'anlegen', objektId: firma, werte: { name: 'Malerbetrieb Pinsel', art: 'firma' } }] } });
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Rechnungen', exact: true }).click(); await a.waitForTimeout(400);
await a.locator('.lv-liste-lv', { hasText: 'Maler aus GAEB' }).click(); await a.waitForTimeout(300);   // das aus GAEB eingelesene LV (ohne Nr. eingelesen – hat jetzt die nächste freie)
await a.getByRole('button', { name: 'Rechnung einlesen …' }).click();
const d = a.locator('.fenster').filter({ hasText: 'Rechnung einlesen' }); await d.waitFor();
const [fc] = await Promise.all([a.waitForEvent('filechooser'), d.getByRole('button', { name: /E-Rechnung, PDF/ }).click()]); await fc.setFiles('/tmp/pruef/rechnung-pinsel.pdf');
await d.getByText(/rechnung-pinsel.pdf · 2 Positionen/).waitFor({ timeout: 30000 });
ok(await d.getByLabel('Rechnungsnummer').inputValue() === 'R-2026-77', 'Nummer aus dem Text: ' + await d.getByLabel('Rechnungsnummer').inputValue());
ok(/2\.300,00 €/.test(await d.innerText()) && /437,00 €/.test(await d.innerText()), 'Summe netto und Umsatzsteuer aus dem Text');
ok(/Malerbetrieb Pinsel/.test(await d.innerText()), 'Firma aus den Adressen erkannt');
// das gewählte LV hat schon einen Auftrag (anderer Firma) – für diese Rechnung ein neues LV aus der Rechnung
await d.getByRole('button', { name: /^Auftrag \(LV\)/ }).click(); await a.getByRole('option', { name: 'Neues LV aus der Rechnung' }).click();
ok(/Preise der Rechnung als Angebot/.test(await d.innerText()) && /beauftragt/.test(await d.innerText()), 'Kette: Angebot und Auftrag mit Schiebern');
await a.screenshot({ path: '/tmp/pruef/rechnungpdf.png' });
await d.getByRole('button', { name: 'Einlesen' }).click(); await a.waitForTimeout(1500); await ablegenBestaetigen(); await a.waitForTimeout(2000);
const o = await S(), r = o.rechnung.find((x) => !x.geloescht && x.werte.nummer === 'R-2026-77');
const lv = r && o.lv.find((x) => x.id === r.werte.lv), pos = lv ? o.lv_position.filter((x) => !x.geloescht && x.werte.lv === lv.id) : [];
const ang = lv && o.angebot.find((x) => !x.geloescht && x.werte.lv === lv.id);
ok(r && r.werte.datum === '2026-12-01' && r.werte.betrag === 2300 && r.werte.firma === firma, 'Rechnung: Datum, netto, Firma');
ok(lv && lv.werte.status === 'vergeben' && pos.length === 3, `neues LV aus der Rechnung, vergeben, Titel und 2 Positionen (${pos.length})`);
ok(ang && ang.werte.beauftragt === true && ang.werte.bieter === firma && o.angebot_preis.filter((x) => x.werte.angebot === ang.id).length === 2, 'Auftrag mit den Preisen der Rechnung');
ok(o.rechnungsmenge.filter((x) => !x.geloescht && x.werte.rechnung === r?.id).map((x) => x.werte.menge).sort((x, y) => x - y).join() === '1,120', 'Mengen laut Firma ins Aufmaß');
const au = r?.werte.auslese ? JSON.parse(r.werte.auslese) : null;
ok(au && au.stellen['01.0010']?.gp && au.stellen['01.0010']?.menge && au.summen.netto?.wert === 2300, 'Stellen der Zahlen im Dokument gemerkt');
ok(o.dokument.some((x) => !x.geloescht && x.werte.bezug === r?.id && x.werte.bezug_objekt === 'rechnung'), 'Original liegt bei der Rechnung');
// Prüfen im Dokument: 110 statt 120 m² geprüft → Menge und GP rot über den Zahlen der Firma, Netto und Zahlbetrag lt. Prüfung
const zeile = (oz, rechenweg) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'aufmass', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt, lv: lv.id, position: pos.find((x) => x.werte.oz === oz).id, rechenweg, basis: 0, datum: '2026-12-02' } });
await a.request.post(B + '/api/befehle', { data: { befehle: [zeile('01.0010', '110'), zeile('01.0020', '1')] } });
await a.waitForTimeout(800);
await a.locator('.lv-liste-lv', { hasText: 'rechnung-pinsel' }).click(); await a.waitForTimeout(800);
const dok = a.locator('details.re-dok'); await dok.waitFor({ timeout: 15000 }); await dok.locator('canvas').first().waitFor({ timeout: 20000 }); await a.waitForTimeout(1500);
const werte = await dok.locator('.re-dok-wert').allInnerTexts();
ok(werte.includes('110,00') && werte.includes('1.375,00') && werte.includes('2.175,00') && werte.some((w) => /^Zahlbetrag lt\. Prüfung: [\d.]+,\d\d €$/.test(w)), 'im Dokument: geprüfte Menge, GP, Netto und Zahlbetrag rot: ' + werte.join(' | '));
// Umsatzsteuer und Endsumme der Firma (437,00 / 2.737,00) passen weder zur Leistung noch zur Rechenleiter – korrigiert auf die Werte der Rechenleiter (nach 5 % Einbehalt, wie bisher)
ok(await dok.locator('.re-dok-strich').count() === 5 && /5 Korrekturen/.test(await dok.locator('summary').innerText()) && werte.includes('392,59') && werte.includes('2.458,84'), 'Menge, GP, Netto, Umsatzsteuer und Endsumme der Firma durchgestrichen');
ok((await dok.locator('.re-dok-zeichen').allInnerTexts()).sort().join('') === '✔✘', 'Prüfzeichen: ✘ an der korrigierten, ✔ an der stimmenden Zeile');
// Summen-Karte (wie bisher): Netto der Firma gegen die Prüfung, Klick zeigt die Zahl im Dokument
{ const t = dok.locator('table.re-summen'); const netto = t.locator('tr', { hasText: /^Netto/ }).first();
  ok(/2\.300,00/.test(await netto.innerText()) && /2\.175,00/.test(await netto.innerText()) && /✘/.test(await netto.innerText()), 'Summen-Karte: Netto lt. Firma 2.300,00 gegen geprüft 2.175,00 ✘ – ' + (await netto.innerText()).replace(/\s+/g, ' '));
  ok(/Zahlbetrag netto lt\. Prüfung/.test(await t.innerText()), 'Summen-Karte: Zahlbetrag netto lt. Prüfung');
  await netto.click(); await a.waitForTimeout(400); ok(await dok.locator('.re-dok-zeigen').count() === 1, 'Klick auf die Summe: die Zahl im Dokument markiert'); }
// Zahl aus dem Dokument in den Rechenweg (wie bisher, 18.12.2026): Cursor im Aufmaß, Klick auf die Zahl der Firma hängt sie an
{ ok(await dok.locator('.re-dok-zahl').count() === 0, 'ohne Cursor im Rechenweg: keine Zahlen zum Übernehmen (Klick hakt ab)');
  // ein Rechenweg-Feld (wie die Zelle „Stand“ im Aufmaß beim Bearbeiten: data-rechenweg)
  await a.evaluate(() => { const i = document.createElement('input'); i.id = 'rw-probe'; i.setAttribute('data-rechenweg', ''); i.style.cssText = 'position:fixed;top:0;left:0;z-index:9999'; document.body.append(i); });
  const ein = a.locator('#rw-probe'); await ein.fill('2'); await ein.focus(); const z = dok.locator('.re-dok-zahl[title^="120 "]').first(); await z.waitFor({ timeout: 3000 });
  await z.click(); await a.waitForTimeout(200);
  ok(await ein.inputValue() === '2 + 120' && await ein.evaluate((e) => e === document.activeElement), `Zahl angetippt: im Rechenweg „${await ein.inputValue()}“, das Feld behält den Cursor`);
  await a.evaluate(() => document.getElementById('rw-probe')?.remove()); await a.waitForTimeout(200);
  ok(await dok.locator('.re-dok-zahl').count() === 0, 'Cursor weg: wieder abhaken statt übernehmen'); }
await dok.scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/rechnung-dokument.png' });
// Notizen wie bisher: Rahmen ziehen, Text dazu – „nur intern“ bleibt aus der Prüf-PDF
const notiz = async (y, text, intern) => {
  const b = await dok.locator('.pdf-blatt').first().boundingBox();
  await a.mouse.move(b.x + b.width * 0.1, b.y + b.height * y); await a.mouse.down(); await a.mouse.move(b.x + b.width * 0.45, b.y + b.height * (y + 0.03), { steps: 6 }); await a.mouse.up();
  const nd = a.getByRole('dialog', { name: 'Notiz zum Rahmen' }); await nd.waitFor();
  await nd.getByLabel('Notiz').fill(text); if (intern) await nd.getByRole('checkbox').check();
  await nd.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(500);
};
await dok.locator('.pdf-blatt').first().scrollIntoViewIfNeeded();
await notiz(0.06, 'Anschrift der Firma prüfen', false); await notiz(0.4, 'Rückfrage Bauleitung intern', true);
{ const N = (await S()).rechnung_notiz.filter((x) => !x.geloescht && x.werte.rechnung === r.id);
  ok(N.length === 2 && N.some((x) => x.werte.intern === true) && N.every((x) => x.werte.seite === 1 && /^[\d.]+ [\d.]+ [\d.]+ [\d.]+$/.test(x.werte.rahmen)), 'zwei Notizen mit Rahmen (eine nur intern)');
  ok(await dok.locator('.re-dok-notiz').count() === 2 && await dok.locator('.re-dok-nrahmen').count() === 2, 'Notizen im Dokument mit Rahmen'); }
// Rechnungsfreigabe: hinten die Rechnung der Firma mit den Korrekturen (Prüf-PDF wie bisher)
{ const x = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.freigabe', objekt: r.id } });
  writeFileSync('/tmp/pruef/freigabe.pdf', await x.body());
  const { execFileSync } = await import('node:child_process');
  const text = execFileSync('pdftotext', ['-layout', '/tmp/pruef/freigabe.pdf', '-']).toString(), seiten = Number(/Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', ['/tmp/pruef/freigabe.pdf']).toString())?.[1]);
  ok(x.ok() && seiten >= 2 && /Rechnungsfreigabe/.test(text) && /Rechnung Nr\. R-2026-77/.test(text) && /Zahlbetrag lt\. Prüfung: [\d.]+,\d\d €/.test(text) && /1\.375,00/.test(text) && /Anschrift der Firma/.test(text) && !/Bauleitung intern/.test(text), `Prüf-PDF: Freigabe und die Rechnung der Firma mit Korrekturen und Notiz (ohne die interne) (${seiten} Seiten)`); }
// Sperre wie bisher: ist die Freigabe verschickt, bleiben die Notizen – bis eine Korrekturversion beginnt (dann „GEPRÜFT NEU“)
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'nachricht', art: 'anlegen', objektId: crypto.randomUUID(), werte: { an: 'bauherr@beispiel.de', betreff: 'Rechnungsfreigabe', text: '-', stand: 'verschickt', verschickt_am: '2026-12-03 10:00', anhaenge: `druck|ava.freigabe|${r.id}` } }] } });
await a.waitForTimeout(800);
ok(await dok.locator('.re-dok-sperre').count() === 1 && await dok.locator('.re-dok-notiz').first().isDisabled(), 'verschickt: Hinweis, Notizen gesperrt');
await dok.getByRole('button', { name: 'Korrekturversion beginnen …' }).click();
await a.getByRole('dialog', { name: 'Korrekturversion beginnen' }).getByRole('button', { name: 'Korrekturversion beginnen' }).click(); await a.waitForTimeout(600);
ok(await dok.locator('.re-dok-sperre').count() === 0 && await dok.locator('.re-dok-notiz').first().isEnabled(), 'Korrekturversion: Notizen wieder änderbar');
{ const x = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.freigabe', objekt: r.id } });
  ok(/GEPR%C3%9CFT%20NEU\.pdf/.test(x.headers()['content-disposition'] ?? ''), 'Dateiname der Korrektur: „… GEPRÜFT NEU.pdf“ – ' + decodeURIComponent((x.headers()['content-disposition'] ?? '').split("''")[1] ?? '')); }
// zu einer schon angelegten Rechnung die Rechnung der Firma dazulegen (wie bisher Schritt 1 „PDF lesen“)
const r2 = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'rechnung', art: 'anlegen', objektId: r2, werte: { projekt, lv: lv.id, firma, art: 'abschlag', datum: '2026-12-02', eingang: '2026-12-03', status: 'offen' } }] } });
await a.waitForTimeout(800);
await a.locator('.lv-liste-unter').last().click(); await a.waitForTimeout(600);
const [fc2] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: 'Rechnung der Firma dazulegen …' }).click()]);
await fc2.setFiles('/tmp/pruef/rechnung-pinsel.pdf'); await a.waitForTimeout(3000); await ablegenBestaetigen(); await a.waitForTimeout(2000);
{ const o2 = await S(), x = o2.rechnung.find((y) => y.id === r2);
  ok(x.werte.nummer === 'R-2026-77' && x.werte.betrag === 2300 && x.werte.datum === '2026-12-02' && !!x.werte.auslese, 'dazugelegt: leere Angaben aus der Datei, Datum bleibt, Stellen gemerkt');
  ok(o2.rechnungsmenge.filter((y) => !y.geloescht && y.werte.rechnung === r2).length === 2 && o2.dokument.some((y) => !y.geloescht && y.werte.bezug === r2), 'Mengen laut Firma und Original bei der Rechnung'); }
ok(await a.locator('details.re-dok').count() === 1 && await a.getByRole('button', { name: 'Rechnung der Firma dazulegen …' }).count() === 0, 'Dokument in der Karte, Knopf weg');
// im Fenster „Rechnung prüfen“, Schritt 3: rechts das Dokument zum Abhaken (16.12.2026: fehlte dort)
{ const L = a.getByRole('toolbar', { name: 'Menüleiste' }); await L.getByRole('button', { name: 'Schritt für Schritt' }).click();
  const f = a.getByRole('dialog', { name: /Rechnung prüfen/ }); await f.waitFor(); await f.getByRole('tab', { name: /Leistung/ }).or(f.getByRole('button', { name: /3 Leistung/ })).first().click(); await a.waitForTimeout(800);
  ok(await f.locator('details.re-dok').count() === 1, 'Fenster Schritt 3: Rechnung der Firma im Dokument');
  await f.getByRole('button', { name: 'Unterbrechen' }).click(); await a.waitForTimeout(300); }
// Rechnungsfreigabe: die Rechnung der Firma hängt hinten am PDF (mehr Seiten als die Freigabe allein)
{ const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.freigabe', objekt: r2 } }), b = await r.body();
  const seiten = (b.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  ok(r.status() === 200 && seiten >= 2, `Rechnungsfreigabe mit der Rechnung der Firma als Anlage (${seiten} Seiten)`); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
