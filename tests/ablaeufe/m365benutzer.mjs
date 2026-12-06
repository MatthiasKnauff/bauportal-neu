// Verwaltung → Benutzer: „Aus Microsoft 365 …“ (wie bisher) – ohne eingerichtete App eine klare Auskunft im Fenster. Läuft nach f2.mjs
// (das Lesen und Übernehmen der Konten prüft der Server-Test mit nachgestelltem Microsoft)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel strong', { hasText: /^Verwaltung$/ }).click(); await a.getByRole('tab', { name: 'Benutzer', exact: true }).click(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Aus Microsoft 365/ }).click();
const d = a.getByRole('dialog', { name: 'Benutzer aus Microsoft 365' }); await d.waitFor();
await d.locator('.feld-fehler').waitFor({ timeout: 8000 });
ok(/noch nicht eingerichtet/.test(await d.locator('.feld-fehler').innerText()), 'ohne App: ' + await d.locator('.feld-fehler').innerText());
await d.getByRole('button', { name: 'Abbrechen' }).click();
ok(await a.getByRole('dialog').count() === 0, 'Abbrechen schließt');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
