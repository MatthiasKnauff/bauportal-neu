// Wärmeschutz, Reiter „3D“ rechts (wie bisher ws-modell3d, nachgebaut 19.12.2026): das Gebäude aus dem gültigen Gebäudemodell,
// gefärbt nach U-Wert (Ampel) oder Bauteilart; Bauteile ohne Nachweis blass. Läuft nach f2.mjs und sammel.mjs (Modell aus haus.ifc).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.goto(`${B}/?app=waermeschutz&ansicht=bauteile`); await a.waitForTimeout(1500);
if (await a.getByRole('button', { name: /Wärmeschutznachweis anlegen/ }).count()) {   // noch kein Nachweis: einen anlegen
  await a.getByRole('button', { name: /Wärmeschutznachweis anlegen/ }).click();
  await a.getByRole('dialog').getByLabel('Name der Version').fill('Nachweis 3D'); await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(1200); }
const reiter = a.locator('.platz-rechts').getByRole('tab', { name: '3D', exact: true });
ok(await reiter.count() === 1, 'Bauteile: rechts der Reiter „3D“');
await reiter.click();
await a.locator('.ws-3d canvas').waitFor({ timeout: 15000 });
ok(await a.locator('.ws-3d canvas').count() === 1, '3D: das Gebäude aus dem Gebäudemodell');
const legende = await a.locator('.ws-3d .ansicht3d-legende').innerText();
ok(/hält den Höchstwert ein/.test(legende) && /bis 10 % darüber/.test(legende) && /nicht im Nachweis/.test(legende), 'Färbung nach U-Wert mit Ampel und „nicht im Nachweis“');
await a.locator('.ws-3d').getByRole('radio', { name: 'Bauteilart' }).click(); await a.waitForTimeout(300);
ok(/nicht im Nachweis/.test(await a.locator('.ws-3d .ansicht3d-legende').innerText()), 'umschaltbar auf Bauteilart');
await a.screenshot({ path: '/tmp/pruef/ws3d.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
