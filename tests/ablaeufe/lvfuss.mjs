// LV: die Summen stehen fest unter der Liste, ganz sichtbar, ohne eigenes Scrollen und ohne Trenner (Entscheidung 11.12.2026 – vorher
// Trenner zum Kleinerziehen, 07.12.2026). Läuft nach ava.mjs
import { chromium } from 'playwright';
const br = await chromium.launch();
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
const pruef = (ok, t) => console.log(ok ? 'ok  ' : 'FEHLT', t);
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
const zeilen = a.locator('.lvt-zeilen .lvt-zeile'); await zeilen.first().waitFor(); await a.waitForTimeout(600);
const rechts = () => a.locator('.platz-rechts').innerText();
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
pruef(await a.locator('.lvt-fuss .griff-trenner').count() === 0, 'kein Trenner über den Summen');
const f = await a.locator('.lvt-fuss-zeilen').evaluate((e) => ({ passt: e.scrollHeight <= e.clientHeight + 1, rollt: getComputedStyle(e).overflowY }));
pruef(f.passt && f.rollt === 'visible', `die Summen stehen ganz da und scrollen nicht in sich (${JSON.stringify(f)})`);
pruef(!fehler.length, `keine JS-Fehler ${fehler.join(' | ')}`);
await br.close();
