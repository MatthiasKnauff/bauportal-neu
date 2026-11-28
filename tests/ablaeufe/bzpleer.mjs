// Leerer Bauzeitenplan: die Zeitachse füllt die ganze Fläche (keine leere Fläche rechts)
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 2000, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kacheln').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click();
await a.waitForTimeout(800);
if (!(await a.locator('.bzp-flaeche').count())) { await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
  const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Startplan'); await d.getByRole('button', { name: 'Anlegen' }).click(); }
const f = a.locator('.bzp-flaeche'); await f.waitFor(); await a.waitForTimeout(600);
const m = await f.evaluate((e) => [e.clientWidth, e.scrollWidth]);
ok(m[1] >= m[0], `Zeitachse füllt die Fläche: ${m[1]} ≥ ${m[0]}`);
await a.screenshot({ path: '/tmp/pruef/bzpleer.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
