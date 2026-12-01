// Bautagebuch → Fotos als Vorschaubilder, rechts groß; links passt alles (Berichte mit Kalender) – nach bautagebuch.mjs-artigem Aufbau
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 800 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.getByRole('button', { name: 'Tagesbericht', exact: true }).click(); await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click(); await a.locator('.bt-kopf').waitFor();
const l = a.locator('.platz-links .platz-rollen');
const r = await l.evaluate((x) => ({ h: x.clientHeight, s: x.scrollHeight, o: getComputedStyle(x).overflowY }));
ok(r.o === 'auto', `links rollt als Ganzes (${r.s} px Inhalt auf ${r.h} px)`);
await l.evaluate((x) => { x.scrollTop = x.scrollHeight; });
ok(await a.locator('.platz-links .ansichten-nav').last().isVisible(), 'Abschnitte des Berichts unten erreichbar');
await a.screenshot({ path: '/tmp/pruef/links-bt.png' });
await a.getByRole('tab', { name: 'Fotos', exact: true }).click();
await a.waitForTimeout(500);
ok(await a.getByRole('button', { name: 'Karten', exact: true }).getAttribute('aria-pressed') === 'true', 'Fotos zuerst als Vorschaubilder');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
