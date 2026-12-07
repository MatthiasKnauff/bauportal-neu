// Fenster- & Türliste aus dem Gebäudemodell – läuft nach ifc.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Fensterliste', exact: true }).click(); await a.waitForTimeout(300);
await a.getByRole('button', { name: 'Aus dem Gebäudemodell' }).first().click(); await a.waitForTimeout(800);
const n = await a.locator('.platz-mitte tbody tr').count();
const t = await a.locator('.platz-mitte tbody').innerText();
ok(n > 0 && /F01/.test(t) && /Fenster/.test(t) && !/Innentür|Außentür/.test(t), `Fensterliste aus dem Modell: ${n} Zeilen, nur Fenster – ` + t.replace(/\s+/g, ' ').slice(0, 200));
await a.getByRole('button', { name: 'Aus dem Gebäudemodell' }).first().click(); await a.waitForTimeout(500);
ok(await a.locator('.platz-mitte tbody tr').count() === n, 'zweimal: nichts doppelt');
await a.screenshot({ path: '/tmp/pruef/tueren2.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
