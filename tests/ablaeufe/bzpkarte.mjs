// Bauzeitenplan (nach bzp.mjs): Karte mit Termin und Vorgängern wie in der Tabelle, Nachfolger
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click(); await a.waitForTimeout(800);
await a.locator('.bzp-zeilen .bzp-zeile', { hasText: 'Fenster' }).first().click(); await a.waitForTimeout(400);
const k = a.locator('.bzp-abhaengig');
const v = await k.getByLabel(/Vorgänger/).inputValue();
ok(v.length > 0 && /Zeile 6/.test(await k.innerText()), 'Karte: Zeile 6, Vorgänger „' + v + '“ – ' + (await k.innerText()).replace(/\s+/g, ' ').slice(0, 120));
await k.getByLabel(/Vorgänger/).fill('5'); await k.getByLabel(/Vorgänger/).press('Enter'); await a.waitForTimeout(400);
{ const w = await k.getByLabel(/Vorgänger/).inputValue(); ok(w === '5', 'Vorgänger in der Karte geändert: ' + w + ' ' + (await k.innerText()).replace(/\s+/g, ' ')); }
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
ok(await k.getByLabel(/Vorgänger/).inputValue() === v, 'Rückgängig: wieder „' + v + '“');
await a.locator('.bzp-zeilen .bzp-zeile', { hasText: 'Dach' }).first().click(); await a.waitForTimeout(300);
ok(/Nachfolger: 6 Fenster/.test(await a.locator('.bzp-abhaengig').innerText()), 'Nachfolger mit Zeile');
// Firma der Leistung: die Firmen des Gewerks stehen oben
{ const kk = a.locator('.platz-rechts .karte'); const g = kk.getByLabel('Gewerk', { exact: true });
  await g.fill('Rohbau'); await g.press('Tab'); await a.waitForTimeout(300);
  await kk.locator('.feld', { hasText: /^Firma/ }).locator('.auswahlliste-knopf').click(); await a.waitForTimeout(200);
  const o = await a.getByRole('option').allInnerTexts();
  ok(/Rohbau/.test(o.find((x) => !/^– .* –$/.test(x.trim())) ?? ''), 'Firma: Firmen des Gewerks oben – ' + o.slice(0, 4).join(' | '));
  await a.keyboard.press('Escape'); await a.keyboard.press('Control+z'); await a.waitForTimeout(300); }
await a.screenshot({ path: '/tmp/pruef/bzpkarte.png' });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
