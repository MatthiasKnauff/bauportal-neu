import { chromium, devices } from 'playwright';
const br = await chromium.launch(); const c = await br.newContext({ ...devices['iPhone 14'] }); const a = await c.newPage();
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.waitForTimeout(2500); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(800);
for (const app of process.argv.slice(2)) { await a.goto(`http://localhost:8000/?app=${app}`); await a.waitForTimeout(2500); await a.screenshot({ path: `/tmp/pruef/neu-handy-${app}.png` }); }
await br.close();
