// Gebäudemodell: derselbe Reiter „Planung“ wie im Bauzeitenplan (statt eigener Schritte an der Gebäudekarte) – ohne „Aus dem
// Gebäudemodell“, mit dem gültigen Bauzeitenplan auch Leistungen und Baubeginn; Eingaben gehen ans Gebäude dieser Version.
// Läuft nach f2.mjs und planung.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(1000);
// die Gebäudekarte hat keine eigenen Schritte mehr
await a.getByRole('row').filter({ hasText: 'Gebäude' }).last().click(); await a.waitForTimeout(500);
ok(!(await a.getByRole('button', { name: /Planungsassistent – Schritt für Schritt/ }).count()), 'Gebäudekarte ohne eigene Schritte');
await a.getByRole('tab', { name: 'Planung' }).click(); await a.waitForTimeout(600);
const pa = a.locator('.pa');
const titel = () => pa.locator('h3').first().textContent();
ok((await pa.locator('.pa-dots button').count()) === 7, 'sieben Schritte (ohne „Aus dem Gebäudemodell“, mit Leistungen und Baubeginn)');
ok(await titel() === 'Was wird gebaut?', 'beginnt bei „Was wird gebaut?“');
await pa.getByRole('button', { name: 'Weiter' }).click(); await a.waitForTimeout(300);
ok(await titel() === 'Größe des Gebäudes', 'Weiter: Größe');
const g = pa.getByLabel(/Geschosse|Vollgeschosse/).first();
await g.fill('3'); await g.blur(); await a.waitForTimeout(600);
const geb = (await S()).gebaeude.filter((x) => !x.geloescht);
ok(geb.length === 1 && Number(geb[0].werte.geschosszahl) === 3, 'Eingabe geht ans Gebäude dieser Version');
await pa.getByRole('radio', { name: 'Alles auf einer Seite' }).click(); await a.waitForTimeout(400);
ok(!(await pa.locator('[data-pa-sec="plaene"]').count()) && (await pa.locator('[data-pa-sec="lst"]').count()) === 1, 'alles auf einer Seite: mit Leistungen, ohne Pläne-Schritt');
ok((await pa.getByRole('button', { name: '↗ Bauzeitenplan' }).count()) === 1, 'zum Schluss: ↗ Bauzeitenplan');
await pa.getByRole('radio', { name: 'Schritt für Schritt' }).click();
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
