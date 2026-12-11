// Testprojekt A777 (Wunsch 11.12.2026): Knopf auf der Startseite des Testservers legt es an; der Preisspiegel Fenster zeigt 16 Bieter:innen.
// Läuft nach f2.mjs mit APP_ENV=test (der Knopf steht nur auf dem Testserver).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1700, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.getByRole('button', { name: 'Testprojekt A777 anlegen' }).click();
await a.getByText(/Testprojekt A777 angelegt/).waitFor({ timeout: 60000 });
ok(await a.getByRole('button', { name: 'Testprojekt A777 anlegen' }).count() === 0, 'angelegt – der Knopf ist weg');
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /A777/ }).click(); await a.waitForTimeout(500);
await a.goto(B + '/?app=ava'); await a.waitForTimeout(1500);
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(600);
ok(await a.locator('.lvt-lv').count() >= 6, 'sechs LVs: ' + await a.locator('.lvt-lv').count());
await a.locator('.lvt-lv', { hasText: 'Fenster und Außentüren' }).first().click(); await a.waitForTimeout(800);
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.locator('.lvt-tabelle').waitFor(); await a.waitForTimeout(800);
ok(await a.locator('.lvt-kopf .ps-kopf-bieter').count() === 16, 'Preisspiegel Fenster: 16 Bieter:innen nebeneinander (' + await a.locator('.lvt-kopf .ps-kopf-bieter').count() + ')');
await a.screenshot({ path: '/tmp/a777.png' });
ok(!fehler.length, 'keine JavaScript-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
