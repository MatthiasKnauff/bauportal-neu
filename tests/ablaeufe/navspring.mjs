// Verwaltung: links scrollen, unten einen Bereich anklicken – die Liste links bleibt, wo sie ist (springt nicht nach oben)
import { chromium } from 'playwright';
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: Number(process.argv[2]) ? { width: Number(process.argv[2]), height: 900 } : { width: 1400, height: 700 } })).newPage();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.goto('http://localhost:8000/?app=verwaltung&ansicht=rechte'); await a.waitForTimeout(1500);
const roll = async () => a.evaluate(() => { const l = [...document.querySelectorAll('.platz-links *')].find((e) => e.scrollHeight > e.clientHeight + 5 && getComputedStyle(e).overflowY !== 'visible'); return l ? { top: l.scrollTop, cls: l.className } : null; });
await a.evaluate(() => { const l = [...document.querySelectorAll('.platz-links *')].find((e) => e.scrollHeight > e.clientHeight + 5 && getComputedStyle(e).overflowY !== 'visible'); if (l) l.scrollTop = 300; });
await a.waitForTimeout(200);
for (const n of ['Bauantrag', 'Prüf-KI', 'Neuigkeiten-Mail', 'Ablage & Server']) {
  const el = a.locator('.platz-links').getByText(n, { exact: true }).first(); const y0 = (await el.boundingBox())?.y;
  await el.click(); await a.waitForTimeout(700);
  const y1 = (await a.locator('.platz-links').getByText(n, { exact: true }).first().boundingBox())?.y;
  ok(Math.abs((y1 ?? 0) - (y0 ?? 0)) < 2, `${n}: bleibt an der Stelle (${Math.round(y0)} → ${Math.round(y1)}) ${JSON.stringify(await roll())}`);
}
await br.close();
