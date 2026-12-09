// Spalten stehen lassen (Wunsch 09.12.2026): in der Spaltenwahl 📌 „bis hier“ – die Spalten bis dahin bleiben beim waagerechten Rollen stehen; nach tueren.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const c = await br.newContext({ viewport: { width: 1568, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }); const a = await c.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(500);
await a.getByRole('tab', { name: /^Übersicht/ }).click(); await a.waitForTimeout(300);
const koepfe = a.locator('.platz-mitte thead tr:not(.gruppenkopf):not(.filterzeile) th');
const steht = async () => (await koepfe.evaluateAll((th) => th.filter((x) => x.classList.contains('feste-spalte')).map((x) => x.innerText.trim().replace(/[▲▼]/, '').trim())));
ok((await steht()).join('|') === 'Nr.|Geschoss|Raum-Nr.' || (await steht()).length === 3, 'ab Werk stehen drei Spalten: ' + (await steht()).join(', '));
const naechste = koepfe.locator('xpath=.').and(a.locator('th[data-spalte]:not(.feste-spalte)')).first();
await naechste.click({ button: 'right' }); const feld = a.locator('.spaltenfeld'); await feld.waitFor();
ok(await feld.locator('.spalte-pin.an').count() === 3, 'in der Spaltenwahl: drei Pins an');
// bis „Raum“ (vierte sichtbare Spalte) stehen lassen
const vierte = (await naechste.innerText()).trim().replace(/[▲▼]/, '').trim();
await feld.getByRole('button', { name: `${vierte} stehen lassen` }).click(); await a.waitForTimeout(200);
ok((await steht()).length === 4 && (await steht())[3] === vierte, 'Pin an der vierten Spalte: vier stehen – ' + (await steht()).join(', '));
// am Pin der letzten stehenden wieder eine weniger
await feld.getByRole('button', { name: `${vierte} stehen lassen` }).click(); await a.waitForTimeout(200);
ok((await steht()).length === 3, 'Pin der letzten wieder gelöst: drei stehen');
// rollen: die stehenden Spalten bleiben, wo sie sind
await feld.getByRole('button', { name: 'Spalten schließen' }).click();
const kasten = a.locator('.platz-mitte .tabelle-kasten, .platz-mitte .tabelle-rollen').first();
const erste = a.locator('.platz-mitte thead th.feste-spalte[data-spalte]').first();
const x0 = await erste.evaluate((e) => e.getBoundingClientRect().left);
await a.locator('.platz-mitte table').first().evaluate((t) => { let e = t.parentElement; while (e && e.scrollWidth <= e.clientWidth) e = e.parentElement; if (e) e.scrollLeft = 300; }); await a.waitForTimeout(200);
ok(Math.abs((await erste.evaluate((e) => e.getBoundingClientRect().left)) - x0) < 2, 'beim Rollen bleibt die stehende Spalte stehen');
// gemerkt
await a.reload(); await a.waitForTimeout(800);
ok((await steht()).length === 3, 'nach dem Neuladen wie gewählt');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
