// Vorschläge der Suche oben in der Menüleiste (Adressen): klappen unter dem Feld auf und liegen über der Tabelle – nicht
// abgeschnitten (Fehler 01.12.2026: „rutscht dahinter“). Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.waitForTimeout(800);
const feld = a.locator('.menueleiste .filtersuche input').first();
await feld.click(); await feld.pressSequentially('mu', { delay: 40 }); await a.waitForTimeout(500);
const liste = a.locator('.menueleiste .filtersuche-liste').first();
await liste.waitFor();
const b = await liste.boundingBox(), mb = await a.locator('.menueleiste').first().boundingBox();
ok(b.height > 40 && b.y + b.height > mb.y + mb.height + 20, `Vorschläge reichen unter die Menüleiste (${Math.round(b.height)} px hoch)`);
const mitte = { x: b.x + b.width / 2, y: Math.min(b.y + b.height - 8, mb.y + mb.height + 20) };
ok(await a.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.filtersuche-liste'), mitte), 'unter der Menüleiste liegt die Liste obenauf, nicht die Tabelle');
await a.screenshot({ path: '/tmp/pruef/vorschlaege.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
