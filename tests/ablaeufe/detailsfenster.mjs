// Rechte Seite im eigenen Browserfenster (Wunsch 04.12.2026): zeigt den Reiter, aus dem es geöffnet wurde, auch wenn es schmal ist
// (kein Handy), folgt der Wahl im Bauportal und ersetzt dort die rechte Seite, bis es geschlossen wird. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const c = await br.newContext({ viewport: { width: 1500, height: 900 } }); const a = await c.newPage(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
c.on('page', (pg) => pg.on('pageerror', (e) => fehler.push(e.message)));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.goto(B + '/?app=bauzeitenplan'); await a.waitForTimeout(1500);
if (!(await a.locator('.bzp-flaeche').count())) { await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
  const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Startplan'); await d.getByRole('button', { name: 'Anlegen' }).click(); }
await a.locator('.bzp-flaeche').waitFor(); await a.waitForTimeout(600);
await a.locator('.platz-rechts').getByRole('tab', { name: 'Planung' }).click(); await a.waitForTimeout(400);
const [pop] = await Promise.all([c.waitForEvent('page'), a.locator('.platz-rechts').getByRole('button', { name: 'In eigenem Fenster öffnen' }).first().click()]);
await pop.waitForLoadState(); await pop.waitForTimeout(2500);
ok(/Gebäude[\s\S]*Ablauf/.test(await pop.locator('body').innerText()), 'eigenes Fenster (schmal) zeigt den Reiter „Planung“ mit Inhalt (eine Seite seit 05.12.)');
ok(await pop.evaluate(() => document.documentElement.classList.contains('eigenes-fenster')) && await pop.locator('.handyleiste').count() === 0, 'kein Handy: keine Leiste unten');
ok(await a.locator('.platz-rechts').count() === 0, 'im Bauportal ist die rechte Seite durch das Fenster ersetzt');
// Wahl im Bauportal → im Fenster die Karte der Leistung
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /^Leistung$/ }).first().click(); await a.waitForTimeout(1200);
ok(await pop.locator('.karte input').count() > 0 && /Neue Leistung|Leistung/.test(await pop.locator('body').innerText()), 'neue Leistung gewählt: das Fenster zeigt ihre Karte');
await pop.close(); await a.waitForTimeout(800);
ok(await a.locator('.platz-rechts').count() === 1, 'Fenster zu: die rechte Seite ist wieder da');
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
