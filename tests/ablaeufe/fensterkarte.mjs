// Fenster „Eigenschaften“ einer Position: keine innere Box – auch nicht in den Darstellungen (Rahmen glas, mac, verlauf, strich, kantig). Wunsch 07.12.2026. Läuft nach ava.mjs
import { chromium } from 'playwright';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-zeilen .lvt-zeile[data-id]').nth(1).dblclick(); await a.waitForTimeout(600);
for (const r of ['', 'glas','mac','verlauf','strich','kantig']) { await a.evaluate((r) => document.documentElement.setAttribute('data-rahmen', r), r); const k = await a.evaluate(() => { const c = getComputedStyle(document.querySelector('.schwebe-karte .karte')); return [c.backgroundColor, c.boxShadow, c.borderTopWidth]; });
  ok(k[0] === 'rgba(0, 0, 0, 0)' && k[1] === 'none' && k[2] === '0px', `Rahmen „${r || 'ab Werk'}“: Karte im Fenster ohne eigene Box (${k.join(' | ')})`); }
await br.close();
