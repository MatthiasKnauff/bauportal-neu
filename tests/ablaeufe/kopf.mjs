// Kopfleiste (nach bzp.mjs – neu geschrieben 27.11., die alte Datei war versehentlich überschrieben):
// Suche über alles (Strg+K), Treffer anklicken springt in die App mit der Karte; am Handy ohne Querrollen
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.keyboard.press('Control+k');
const d = a.getByRole('dialog', { name: 'Suche über alles' }); await d.waitFor();
await d.getByLabel('Suchen in allen Apps').fill('decke über'); await a.waitForTimeout(600);
const t = await d.innerText();
ok(/Decke über EG/.test(t) && /Leistung · Musterprojekt Wohnhaus/.test(t), 'Suche über alles: Leistung mit Projekt – ' + t.replace(/\s+/g, ' ').slice(0, 120));
await a.screenshot({ path: '/tmp/pruef/kopf-1.png' });
await d.getByRole('option', { name: /Decke über EG/ }).first().click(); await a.waitForTimeout(900);
ok(/Bauzeitenplan/.test(await a.locator('.kopf').innerText()) && /Musterprojekt/.test(await a.locator('.kopf').innerText()), 'Sprung: Bauzeitenplan des Projekts');
ok(await a.locator('.platz-rechts').evaluate((e) => [...e.querySelectorAll('input, button')].some((x) => /Decke über EG/.test(x.value || x.textContent))), 'Sprung: Karte der Leistung rechts');   // der Name steht im Feld (Wert, nicht Text)
await a.screenshot({ path: '/tmp/pruef/kopf-sprung.png' });
const h = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage(); h.on('pageerror', (e) => fehler.push(e.message));
await h.goto(B); await h.getByLabel('Anmeldename').fill('mk'); await h.getByLabel('Kennwort').fill('ein-langes-kennwort'); await h.getByRole('button', { name: 'Anmelden' }).click();
await h.locator('.st-raster').waitFor(); await h.waitForTimeout(400);
const w = await h.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth, document.querySelector('.kopf')?.scrollWidth ?? 0]);
ok(w[0] <= w[1] && w[2] <= w[1], 'Handy: Kopfleiste ohne Querrollen ' + w.join('/'));
await h.screenshot({ path: '/tmp/pruef/kopf-handy.png' });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
