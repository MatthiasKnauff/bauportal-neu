import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const s = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
const ang = s.angebot.find((x) => !x.geloescht && x.werte.beauftragt === true && /Maler/.test(s.lv.find((l) => l.id === x.werte.lv)?.werte.name ?? '')); const lv = s.lv.find((x) => x.id === ang.werte.lv);
const firma = s.kontakt.find((k) => k.id === ang.werte.bieter).werte.name;
const li = (n, m, gp) => `<ram:IncludedSupplyChainTradeLineItem><ram:SpecifiedTradeProduct><ram:Name>${n}</ram:Name></ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="MTK">${m}</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery><ram:SpecifiedLineTradeSettlement><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>${gp}</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>`;
const xml = `<?xml version="1.0"?><rsm:CrossIndustryInvoice xmlns:rsm="r" xmlns:ram="a"><rsm:ExchangedDocument><ram:ID>AR-9</ram:ID><ram:IssueDateTime><udt:DateTimeString>20261120</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument><rsm:SupplyChainTradeTransaction>${li('01.0010 Wände streichen', 230, '1725.00')}${li('01.0020 Decken', 90, '810.00')}${li('Abschlag 1', 0, '-1000')}<ram:ApplicableHeaderTradeAgreement><ram:SellerTradeParty><ram:Name>${firma} GmbH</ram:Name></ram:SellerTradeParty></ram:ApplicableHeaderTradeAgreement><ram:ApplicableHeaderTradeSettlement><ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:TaxTotalAmount>291.65</ram:TaxTotalAmount><ram:GrandTotalAmount>1826.65</ram:GrandTotalAmount><ram:DuePayableAmount>1826.65</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation></ram:ApplicableHeaderTradeSettlement></rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>`;
const st = deflateSync(Buffer.from(xml));
writeFileSync('/tmp/pruef/zugferd.pdf', Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n5 0 obj\n<< /Type /EmbeddedFile /Subtype /text#2Fxml /Filter /FlateDecode /Length ${st.length} >>\nstream\n`), st, Buffer.from('\nendstream\nendobj\n%%EOF')]));
await zu(a, 'Ausschreibung & Abrechnung'); await a.getByRole('tab', { name: 'Rechnungen', exact: true }).click(); await a.locator('.lv-liste-lv', { hasText: 'Malerarbeiten' }).click();
const vorher = await a.locator('.lv-liste-unter').count();
const d = a.locator('.fenster').filter({ hasText: 'Rechnung einlesen' });
const waehle = async (datei) => { await a.getByRole('button', { name: 'Rechnung einlesen …' }).click(); await d.waitFor();
  const [fc] = await Promise.all([a.waitForEvent('filechooser'), d.getByRole('button', { name: /E-Rechnung, PDF/ }).click()]); await fc.setFiles(datei); await a.waitForTimeout(1200); };
await waehle('/tmp/pruef/zugferd.pdf');
const t = await d.innerText();
ok(await d.getByLabel('Rechnungsnummer').inputValue() === 'AR-9' && /E-Rechnung/.test(t), 'Nummer aus der E-Rechnung');
ok(new RegExp(firma).test(await d.getByRole('button', { name: /^Firma/ }).innerText().catch(() => '')) || t.includes(firma), 'Firma aus den Adressen erkannt (trotz „GmbH“)');
ok(/Malerarbeiten/.test(t), 'Auftrag (LV) nach der Firma vorgeschlagen');
ok(/2\.535,00 €/.test(t) && /Abschlag 1/.test(t), 'Leistungsstand netto und Abzug');
ok(/230/.test(t) && /90/.test(t), 'Mengen je OZ in der Vorschau');
await a.screenshot({ path: '/tmp/pruef/rein-1.png' });
// das Original legt das Bauportal seit 10.12.2026 mit Rückfrage ab (Ordner zeigen) – die Probe-PDF lässt sich nicht lesen, sie bleibt hier weg
await d.getByLabel('Original zur Rechnung legen (Projektordner)').click();
await d.getByRole('button', { name: 'Einlesen' }).click(); await a.waitForTimeout(500);
await a.locator('.lv-liste-lv', { hasText: 'Malerarbeiten' }).click(); await a.waitForTimeout(300);   // die Liste zeigt die Rechnungen des LV oben
ok(await a.locator('.lv-liste-unter', { hasText: 'AR-9' }).count() === 1, 'Rechnung im Baum unter dem LV');
const s2 = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
const r = s2.rechnung.find((x) => x.werte.nummer === 'AR-9');
ok(r && r.werte.betrag === 2535 && r.werte.lv === lv.id && r.werte.firma === ang.werte.bieter, 'Rechnung: Betrag, LV, Firma gespeichert');
const p1 = s2.lv_position.find((x) => x.werte.lv === lv.id && x.werte.oz === '01.0010');
ok(s2.rechnungsmenge.find((x) => !x.geloescht && x.werte.position === p1.id && x.werte.rechnung === r.id)?.werte.menge === 230, 'Menge lt. Firma zur Rechnung');
// noch einmal: doppelt
await waehle('/tmp/pruef/zugferd.pdf');
ok(/schon eingelesen/.test(await d.innerText()) && await d.getByRole('button', { name: 'Einlesen' }).isDisabled(), 'doppelt: gesperrt');
await d.getByRole('button', { name: 'Abbrechen' }).click();
// GAEB X89 (10.12.2026): Positionen mit Menge und EP der Firma, Firma aus der Datei
writeFileSync('/tmp/pruef/rechnung.x89', `<?xml version="1.0" encoding="UTF-8"?><GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA89/3.2"><Award><DP>89</DP><CTR><Address><Name1>${firma}</Name1></Address></CTR><BoQ><BoQBody>`
  + '<BoQCtgy RNoPart="01"><LblTx><p>Innenwände</p></LblTx><BoQBody><Itemlist><Item RNoPart="0010"><Qty>77</Qty><QU>m2</QU><UP>9.00</UP><Description><CompleteText><OutlineText><OutlTxt><TextOutlTxt><p>Wände</p></TextOutlTxt></OutlTxt></OutlineText></CompleteText></Description></Item></Itemlist></BoQBody></BoQCtgy></BoQBody></BoQ></Award></GAEB>');
await waehle('/tmp/pruef/rechnung.x89');
{ const t9 = await d.innerText(); ok(/rechnung\.x89 · 1 Positionen/.test(t9) && /77/.test(t9) && /Malerarbeiten/.test(t9), 'GAEB X89: Positionen, Menge 77, Auftrag nach der Firma'); }
await d.getByRole('button', { name: 'Abbrechen' }).click();
{ const v = a.getByRole('button', { name: /Verwerfen/ }); if (await v.count()) await v.first().click(); }
writeFileSync('/tmp/pruef/leer.pdf', '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');
await waehle('/tmp/pruef/leer.pdf');
ok(/lässt sich nicht als Rechnung lesen/.test(await a.locator('body').innerText()), 'kaputtes PDF: Hinweis');
await d.getByRole('button', { name: 'Abbrechen' }).click();
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
