// App Baukosten (wie bisher „Kosten aus Bauteilen“): Kostenermittlung anlegen, Übersicht mit Zuschlägen und Genauigkeit, Bauteile mit
// Preis von Hand, DIN 276, Mittelabfluss. Läuft nach f2.mjs und baukasten.mjs (Gebäudemodell mit Aufbau aus dem Baukasten).
import { chromium } from 'playwright';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Baukosten$/ }) }).click();
const M = a.locator('.platz-mitte');
await M.getByRole('button', { name: 'Kostenermittlung anlegen …' }).click();
const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Startversion'); await d.getByRole('button', { name: 'Anlegen' }).click();
await M.locator('.kos-summen').first().waitFor();
const summe = async (t) => (await M.locator('.kos-summen tr', { hasText: t }).first().locator('td.z').innerText());
const zahl = (t) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'));
ok(zahl(await summe('Summe netto')) > 0, 'Übersicht: Summe netto ' + await summe('Summe netto'));
ok(await M.getByRole('radio', { name: 'Kostenberechnung' }).getAttribute('aria-checked') === 'true', 'Stufe: Kostenberechnung vorgewählt');
ok(/Ziel ±20–25 %/.test(await M.locator('.kos-karte', { hasText: 'Genauigkeit' }).innerText()), 'Genauigkeit mit Ziel der Kostenberechnung');
await M.getByRole('radio', { name: 'Kostenschätzung' }).click(); await a.waitForTimeout(300);
ok(/Ziel ±30–40 %/.test(await M.locator('.kos-karte', { hasText: 'Genauigkeit' }).innerText()), 'Stufe Kostenschätzung: Ziel ±30–40 %');
const vor = zahl(await summe('Unvorhergesehenes'));
const risiko = M.locator('.kos-summen tr', { hasText: 'Unvorhergesehenes' }).locator('input');
await risiko.fill('20'); await risiko.press('Tab'); await a.waitForTimeout(300);
ok(Math.abs(zahl(await summe('Unvorhergesehenes')) - 2 * vor) <= 1, `Unvorhergesehenes 20 %: ${vor} → ${await summe('Unvorhergesehenes')}`);
await a.getByRole('button', { name: /^Zurück/ }).first().click(); await a.waitForTimeout(300);
ok(Math.abs(zahl(await summe('Unvorhergesehenes')) - vor) <= 1, 'Rückgängig: wieder 10 %');
// Bauteile: Preis von Hand
await a.locator('.platz-links').getByText('Bauteile', { exact: true }).click();
const zeile = M.locator('.kos-zeilen tbody tr[data-schluessel]').first(); await zeile.waitFor();
const n = await M.locator('.kos-zeilen tbody tr[data-schluessel]').count();
ok(n > 0 && /eigener Aufbau|kein Aufbau|\d{3}\.\d{2}/.test(await M.locator('.kos-zeilen').innerText()), `Bauteile: ${n} Kostenzeilen (je Bauteil, mit Element), gruppiert nach Kostengruppe (${await M.locator('.kos-gruppe').count()} Gruppe(n))`);
const offen = M.locator('.kos-zeilen tbody tr.offen').first();
if (await offen.count()) {
  const sch = await offen.getAttribute('data-schluessel'), r = M.locator(`.kos-zeilen tbody tr[data-schluessel="${sch}"]`);
  const ep = r.locator('td').nth(5).locator('input'); await ep.fill('12,5'); await ep.press('Tab'); await a.waitForTimeout(300);
  ok(!(await r.evaluate((e) => e.classList.contains('offen'))), 'offene Zeile bekommt einen Preis von Hand: ' + (await r.locator('td').last().innerText()));
}
const betrag = await zeile.locator('td').last().innerText(), mg = zeile.locator('td').nth(3).locator('input');
await mg.fill('100'); await mg.press('Tab'); await a.waitForTimeout(300);
ok((await zeile.locator('td').last().innerText()) !== betrag, `Menge von Hand: Betrag ${betrag} → ${await zeile.locator('td').last().innerText()}`);
await mg.fill(''); await mg.press('Tab'); await a.waitForTimeout(300);
ok((await zeile.locator('td').last().innerText()) === betrag, 'Menge geleert: wieder aus dem Gebäudemodell');
// DIN 276 und Mittelabfluss
await a.locator('.platz-links').getByText('DIN 276', { exact: true }).click();
ok(/Summe netto/.test(await M.locator('.kos-din').innerText()) && /700/.test(await M.locator('.kos-din').innerText()), 'DIN 276: Kostengruppen bis KG 700 und Summe');
await a.locator('.platz-links').getByText('Mittelabfluss', { exact: true }).click(); await a.waitForTimeout(300);
ok(/Bauzeitenplan/.test(await M.innerText()), 'Mittelabfluss: ' + (await M.innerText()).split('\n')[0].slice(0, 120));
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await a.screenshot({ path: '/tmp/pruef/kosten.png' });
await br.close();
