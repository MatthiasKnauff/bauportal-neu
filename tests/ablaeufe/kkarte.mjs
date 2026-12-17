// Kontaktkarte: Schnellknöpfe oben, weitere Nummer / E-Mail / Anschrift / Ansprechpartner:in als Blöcke, Ins Handy (vCard)
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 950 }, acceptDownloads: true })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Adressen$/ }) }).click();
await a.getByRole('button', { name: 'Tabelle', exact: true }).click().catch(() => {});
await a.locator('tbody tr:not([aria-hidden])').first().locator('td').nth(1).click();   // auf den Namen – die Mitte der Zeile ist der Telefonlink
const k = a.locator('.karte'); await k.waitFor();
ok(await k.getByRole('link', { name: 'Ins Handy' }).isVisible(), 'oben: Ins Handy');
// jeder Knopf „＋ weitere …“ steht direkt unter dem ersten Eintrag seiner Art
const oben = async (re) => (await k.getByRole('button', { name: re }).boundingBox()).y;
const feldY = async (l) => (await k.getByLabel(l, { exact: true }).first().boundingBox()).y;
ok(await oben(/weitere Nummer/) > await feldY('Mobil') && await oben(/weitere Nummer/) < await feldY('E-Mail'), '„weitere Nummer“ unter Telefon/Mobil, vor E-Mail');
ok(await oben(/weitere E-Mail/) > await feldY('E-Mail') && await oben(/weitere E-Mail/) < await feldY('Straße, Nr.'), '„weitere E-Mail“ unter E-Mail, vor der Anschrift');
ok(await oben(/weitere Anschrift/) > await feldY('Ort'), '„weitere Anschrift“ unter der Anschrift');
ok(await oben(/Ansprechpartner:in$/) < await feldY('Telefon') || await k.getByLabel('Vorname Name').count() === 0, '„Ansprechpartner:in“ unter der ersten Ansprechpartner:in');
const wege = (re) => k.locator('.kontaktwege', { has: a.getByRole('button', { name: re }) });
await k.getByRole('button', { name: /weitere Nummer/ }).click();
const block = wege(/weitere Nummer/).locator('.kw-block').last(); await block.waitFor();
await block.getByLabel(/^Bezeichnung/).fill('Zentrale'); await block.getByLabel(/^Bezeichnung/).press('Tab');
await block.getByLabel('Nummer', { exact: true }).fill('0201 777'); await block.getByLabel('Nummer', { exact: true }).press('Tab');
await a.waitForTimeout(300);
ok(await k.getByRole('button', { name: /Anrufen ▾/ }).isVisible(), 'weitere Nummer: „Anrufen“ klappt die Nummern auf');
await k.getByRole('button', { name: /Ansprechpartner:in$/ }).click();
const p = wege(/Ansprechpartner:in$/).locator('.kw-block').last();
ok(await p.getByLabel('Vorname Name').isVisible() && await p.getByLabel('Amt / Abteilung').isVisible() && await p.getByLabel(/^E-Mail \(leer/).isVisible(), 'Ansprechpartner:in mit eigenen Feldern');
await p.getByLabel('Vorname Name').fill('Max Muster'); await p.getByLabel('Vorname Name').press('Tab');
ok(await p.getByLabel('Mobil').isVisible() && await p.getByLabel('Telefon').isVisible(), 'Ansprechpartner:in mit Telefon und Mobil (17.12.2026)');
// Suche nach einer weiteren Ansprechperson findet die Firma (17.12.2026)
{ const firma = (await a.locator('tbody tr:not([aria-hidden])').first().locator('td').nth(1).innerText()).trim(); await a.waitForTimeout(400);
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByLabel('Suchen und filtern').fill('Max Muster'); await a.waitForTimeout(500);
  const zeilen = await a.locator('.platz-mitte tbody tr:not([aria-hidden])').allInnerTexts();
  ok(zeilen.length >= 1 && zeilen.some((t) => t.includes(firma.slice(0, 12))), `Suche „Max Muster“ findet die Firma ${firma}: ${zeilen.length} Zeile(n)`);
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByLabel('Suchen und filtern').fill(''); await a.waitForTimeout(300); }
await k.getByRole('button', { name: /weitere Anschrift/ }).click();
ok(await wege(/weitere Anschrift/).locator('.kw-block').last().getByLabel('PLZ').isVisible(), 'Anschrift mit Straße, PLZ, Ort');
await a.screenshot({ path: '/tmp/pruef/kkarte.png' });
const [dl] = await Promise.all([a.waitForEvent('download'), k.getByRole('link', { name: 'Ins Handy' }).click()]);
await dl.saveAs('/tmp/pruef/k.vcf'); const v = readFileSync('/tmp/pruef/k.vcf', 'utf8');
ok(v.startsWith('BEGIN:VCARD') && v.includes('0201 777'), `Ins Handy: ${dl.suggestedFilename()} mit der weiteren Nummer`);
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
