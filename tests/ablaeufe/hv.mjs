import { chromium, devices } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ ...devices['iPhone 14'] })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(500);
for (const [app, an] of [['wiki', ''], ['dateien', ''], ['post', 'offen'], ['adressen', ''], ['bauzeitenplan', '']]) {
  await a.goto(`${B}/?app=${app}${an ? `&ansicht=${an}` : ''}`); await a.waitForTimeout(2200); await a.screenshot({ path: `/tmp/pruef/hv-${app}.png` }); }
console.log(fehler); await br.close();
