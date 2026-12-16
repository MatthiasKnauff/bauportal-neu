// Rechnungen in einem ganz neuen Projekt ohne LV (16.12.2026): die leere Seite wie in den anderen Ansichten, nicht der Projektordner allein
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(500);
await a.goto(B + '/?app=ava&ansicht=rechnungen'); await a.waitForTimeout(2000);
ok(/Rechnungen gibt es für .* noch nicht/.test(await a.locator('.platz-mitte').innerText()) && await a.locator('.lv-liste-projekt').count() === 0, 'Rechnungen ohne LV: leere Seite statt Projektordner');
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Frei vergeben …' }).count() === 1, '„Frei vergeben …“ bleibt in der Menüleiste');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
