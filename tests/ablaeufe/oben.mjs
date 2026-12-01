// Kopf und Menüband ausblenden (Heftzwecke oben rechts), an der Oberkante wieder zeigen
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.locator('.menueleiste').waitFor();
const sichtbar = (s) => a.locator(s).first().isVisible();
await a.getByRole('button', { name: /^Kopf ausblenden/ }).click();
ok(!(await sichtbar('.kopf')) && await sichtbar('.menueleiste'), 'Stufe 1: Kopf weg, Menüband da');
await a.getByRole('button', { name: /^Auch das Menüband ausblenden/ }).click();
ok(!(await sichtbar('.kopf')) && !(await sichtbar('.menueleiste')), 'Stufe 2: Kopf und Menüband weg');
const vorher = (await a.locator('.platz-mitte').boundingBox()).y;
await a.mouse.move(700, 300); await a.mouse.move(700, 2); await a.waitForTimeout(200);
ok(await sichtbar('.kopf') && await sichtbar('.menueleiste'), 'Maus an der Oberkante: beide erscheinen');
ok((await a.locator('.platz-mitte').boundingBox()).y === vorher, 'dabei verschiebt sich nichts');
await a.screenshot({ path: '/tmp/pruef/oben-zeigen.png' });
await a.mouse.move(700, 600); await a.waitForTimeout(600);
ok(!(await sichtbar('.kopf')), 'Maus weg: wieder ausgeblendet');
await a.reload(); await a.locator('.platz-mitte').waitFor(); await a.waitForTimeout(500);
ok(!(await sichtbar('.menueleiste')), 'nach dem Neuladen gemerkt');
await a.mouse.move(700, 300); await a.mouse.move(700, 2); await a.waitForTimeout(200);   // die Heftzwecke steht in der Leiste – erst an die Oberkante
await a.getByRole('button', { name: /^Kopf und Menüband wieder anheften/ }).click();
ok(await sichtbar('.kopf') && await sichtbar('.menueleiste'), 'wieder angeheftet');
await a.locator('.kopf .marke').click(); await a.locator('.st-raster').waitFor();
ok(await sichtbar('.kopf'), 'Startseite: Kopf immer da');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
