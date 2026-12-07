// Verwaltung → Apps (07.12.2026, wie bisher): Bautagebuch – Schritte des Bericht-Assistenten je Benutzer:in; Bauzeitenplan – beim Löschen
// fragen und automatisch verknüpfen je Gerät; ⚙ in der App führt hierher. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.goto(B + '/?app=verwaltung&ansicht=app_bautagebuch'); await a.waitForTimeout(1200);
const k = a.getByRole('complementary', { name: 'Bautagebuch' });
ok(await k.getByRole('checkbox').count() >= 5 && await k.getByLabel('Wetter').isChecked(), 'Bautagebuch: Schritte des Bericht-Assistenten, alle an');
await k.getByLabel('Wetter').uncheck(); await a.waitForTimeout(700);
const ich = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.benutzer.find((x) => x.werte.anmeldename === 'mk');
ok(ich.werte.schritte_aus === 'Wetter', 'Schritt „Wetter“ ausgelassen – am Konto gemerkt: ' + ich.werte.schritte_aus);
await k.getByLabel('Wetter').check(); await a.waitForTimeout(500);
await a.goto(B + '/?app=verwaltung&ansicht=app_bauzeitenplan'); await a.waitForTimeout(1200);
const z = a.getByRole('complementary', { name: 'Bauzeitenplan' });
ok(await z.getByLabel('Beim Löschen von Leistungen fragen').isChecked() && await z.getByLabel(/automatisch mit der vorherigen verknüpfen/).isChecked(), 'Bauzeitenplan: beide Schalter, ab Werk an');
await z.getByLabel(/automatisch mit der vorherigen verknüpfen/).uncheck(); await a.reload(); await a.waitForTimeout(1200);
ok(!(await a.getByRole('complementary', { name: 'Bauzeitenplan' }).getByLabel(/automatisch mit der vorherigen verknüpfen/).isChecked()), 'auf diesem Gerät gemerkt');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
