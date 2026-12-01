// Druckvorschau in einem eigenen Browserfenster (z. B. auf dem zweiten Bildschirm): „⧉ In neuem Fenster“ öffnet dieselbe Vorschau
// in derselben Art (hier Layout) bildschirmfüllend, hier schließt sie sich; „Schließen“ schließt das Fenster. Läuft nach btdruck.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const ctx = await br.newContext({ viewport: { width: 1500, height: 900 } }); const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
await d.getByRole('radio', { name: 'Layout', exact: true }).click(); await a.waitForTimeout(300);
const [neu] = await Promise.all([ctx.waitForEvent('page'), d.getByRole('button', { name: /In neuem Fenster/ }).click()]);
neu.on('pageerror', (e) => fehler.push('neues Fenster: ' + e.message));
await neu.waitForLoadState(); const dn = neu.getByRole('dialog', { name: /Druckvorschau/ }); await dn.waitFor({ timeout: 15000 });
await neu.waitForTimeout(800);
ok(await d.count() === 0, 'hier schließt sich die Vorschau');
ok(await dn.getByRole('radio', { name: 'Layout', exact: true, checked: true }).count() === 1 && await dn.getByRole('button', { name: 'Fertig' }).count() === 1, 'im neuen Fenster: dieselbe Vorschau, in der Art „Layout“');
const blattText = await neu.evaluate(() => document.querySelector('.druck-blatt-wurzel')?.shadowRoot?.textContent ?? '');
ok(blattText.length > 200 && /Musterprojekt/.test(blattText), 'mit dem Blatt: ' + blattText.replace(/\s+/g, ' ').slice(0, 60));
const gr = await neu.evaluate(() => { const r = document.querySelector('.fenster.vollbild').getBoundingClientRect(); return r.width >= innerWidth - 2 && r.height >= innerHeight - 2; });
ok(gr, 'füllt das Fenster');
ok(await dn.getByRole('button', { name: /In neuem Fenster/ }).count() === 0, 'kein „In neuem Fenster“ im neuen Fenster');
await dn.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(500);
ok(neu.isClosed(), '„Schließen“ schließt das Fenster');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
