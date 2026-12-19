// Handy-Karten in den Adressen rollen bis ganz unten. Läuft nach rollen.mjs (60 Testfirmen)
import { chromium } from 'playwright';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const h = await br.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const m = await h.newPage();
m.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await m.goto('http://localhost:8000'); await m.getByLabel('Anmeldename').fill('mk'); await m.getByLabel('Kennwort').fill('ein-langes-kennwort'); await m.getByRole('button', { name: 'Anmelden' }).click();
await m.locator('.handyleiste').waitFor();
await m.locator('.handyleiste button', { hasText: 'Adressen' }).click(); await m.waitForTimeout(800);
await m.evaluate(() => scrollTo(0, 3000)); await m.waitForTimeout(300);
const kopf = await m.locator('.kopf').boundingBox(), leiste = await m.locator('.handyleiste').boundingBox();
ok(kopf.y === 0 && Math.round(leiste.y + leiste.height) === 760, `Kopf oben und Leiste unten bleiben stehen (Kopf ${kopf.y}, Leiste bis ${leiste.y + leiste.height})`);
await m.screenshot({ path: '/tmp/pruef/rollen-adressen-mitte.png' });
// am Handy gibt es keine Tabelle (29.11.2026) – die Karten reichen bis ganz unten
ok(await m.getByRole('button', { name: /Tabelle/ }).count() === 0, 'am Handy kein Umschalter zur Tabelle');
await m.evaluate(() => scrollTo(0, document.scrollingElement.scrollHeight)); await m.waitForTimeout(400);
ok(await m.locator('.kachelliste-eintrag', { hasText: 'Testfirma 59' }).isVisible(), 'Karten am Handy: ganz unten steht der letzte Eintrag');
ok(await m.evaluate(() => document.scrollingElement.scrollHeight > innerHeight + 100), 'die Seite rollt');
await m.screenshot({ path: '/tmp/pruef/rollen-tabelle.png' });
ok(await m.evaluate(() => innerWidth) === 390, 'Seite nicht herausgezoomt (so breit wie das Handy)');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
