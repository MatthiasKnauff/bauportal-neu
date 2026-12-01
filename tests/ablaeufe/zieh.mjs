// Bauzeitenplan: Drucken (Vorschau, PDF), Export (CSV, MS Project, Sicherung), Plan aus Datei einlesen – nach bzp.mjs
import { chromium } from 'playwright';
import { writeFileSync, readFileSync, statSync } from 'node:fs';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const waehle = async (wo, titel, option) => { await wo.getByRole('button', { name: new RegExp('^' + titel + ':') }).click(); await wo.page().getByRole('option', { name: option, exact: true }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bauzeitenplan'); await a.locator('.bzp-zeile').first().waitFor();
const zeilen = a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)');
const text = async (z, s) => (await zeilen.nth(z).locator('.bzp-zelle').nth(s).innerText()).trim();
const balken = a.locator('.bzp-vorgang').nth(5).locator('.bzp-balken-teil').first();
await balken.evaluate((e) => e.scrollIntoView({ inline: 'center', block: 'nearest' }));
const fl = await a.locator('.bzp-flaeche').boundingBox();
const bb = await balken.boundingBox(); console.log('vorher', await text(5, 3), JSON.stringify(bb));
await a.mouse.move(bb.x + bb.width / 2, bb.y + 5); await a.mouse.down();   // Mitte: an den Rändern sitzen die Griffe für Anfang/Ende
await a.mouse.move(fl.x + fl.width - 10, bb.y + 5, { steps: 10 }); await a.waitForTimeout(1500);
await a.screenshot({ path: '/tmp/pruef/zieh.png' });
await a.mouse.up(); await a.waitForTimeout(300);
const n = await text(5, 3); console.log('     ' + n);
ok(n.endsWith('.27'), 'Balken am Rand gehalten: Fläche rollt mit, der Balken wandert weit');
console.log(fehler.length ? fehler.join('\n') : 'keine JavaScript-Fehler');
await br.close();
