// Gebäudemodell: derselbe Reiter „Planung“ wie im Bauzeitenplan (statt eigener Schritte an der Gebäudekarte) – eine Seite, mit dem
// gültigen Bauzeitenplan auch Ablauf und Leistungen; Eingaben gehen ans Gebäude dieser Version.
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
await a.getByRole('tab', { name: 'Gebäude', exact: true }).click(); await a.waitForTimeout(400);   // vorn steht der Assistent (24.12.2026)
// die Gebäudekarte hat keine eigenen Schritte mehr
await a.getByRole('row').filter({ hasText: 'Gebäude' }).last().click(); await a.waitForTimeout(500);
ok(!(await a.getByRole('button', { name: /Planungsassistent – Schritt für Schritt/ }).count()), 'Gebäudekarte ohne eigene Schritte');
await a.getByRole('tab', { name: 'Planung' }).click(); await a.waitForTimeout(600);
const pa = a.locator('.pa');
ok(await pa.locator('[data-pa-sec="gebaeude"]').count() === 1 && !(await pa.locator('.pa-dots').count()), 'eine Seite, beginnt beim Gebäude');
const g = pa.getByLabel(/Geschosse|Vollgeschosse/).first();
await g.fill('3'); await g.blur(); await a.waitForTimeout(600);
const geb = (await S()).gebaeude.filter((x) => !x.geloescht);
ok(geb.length === 1 && Number(geb[0].werte.geschosszahl) === 3, 'Eingabe geht ans Gebäude dieser Version');
ok((await pa.locator('[data-pa-sec="lst"]').count()) === 1 && (await pa.getByRole('button', { name: '↗ Bauzeitenplan' }).count()) === 1, 'mit Leistungen und ↗ Bauzeitenplan');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
