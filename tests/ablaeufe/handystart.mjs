// Handy plakativer (Entscheidung 15.12.2026, Variante A): oben vier Handgriffe, Apps als Symbole; „Bautagebuch heute“ öffnet den Bericht von heute
import { chromium, devices } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const c = await br.newContext({ ...devices['iPhone 13'] }); const a = await c.newPage();
const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.waitForTimeout(2500); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click(); await a.waitForTimeout(1200);
console.log((await a.locator('.hg-kachel').count() === 4 && await a.locator('.st-symbol').count() > 4 ? 'ok   ' : 'FEHLT ') + 'Handy: vier Handgriffe oben, Apps als Symbole');
await a.locator('.hg-kachel', { has: a.locator('b', { hasText: /^Bautagebuch$/ }) }).click(); await a.waitForTimeout(1500);
console.log((a.url().includes('bautagebuch') ? 'ok   ' : 'FEHLT ') + 'Bautagebuch öffnet das Bautagebuch ' + a.url());

console.log((fehler.length ? 'FEHLT ' : 'ok   ') + 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
