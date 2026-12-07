// Apps-Menü wie bisher (03.12.2026): Reihenfolge des alten Portals, die offene App hervorgehoben, an jeder App das Eck „In neuem Tab öffnen“,
// „LV-Nachverfolgung“ als eigener Eintrag; die Symbole bleiben die neuen. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Zeiten$/ }) }).click(); await a.waitForTimeout(800);
await a.locator('.kopf').getByRole('button', { name: 'Apps' }).click();
const namen = (await a.locator('.apps-eintrag').allInnerTexts()).map((t) => t.trim());
ok(namen.slice(0, 4).join('|') === 'Start|Tagebuch|Bauzeiten|Adressen', 'Reihenfolge wie bisher, kurze Namen: ' + namen.slice(0, 8).join(', '));
ok(namen.at(-1) === 'LV-Stand' && await a.locator('.apps-eintrag').last().getAttribute('title') === 'LV-Nachverfolgung', 'LV-Nachverfolgung als eigener Eintrag, voller Name im Tooltip');
// kompakt (Entscheidung 07.12.2026, Variante A): 5 Spalten, Symbol 30 px, höchstens ~340 px breit, runde Ecken
{ const l = await a.locator('.apps-liste').boundingBox(), s0 = await a.locator('.apps-eintrag .app-symbol').first().boundingBox();
  const x0 = (await a.locator('.apps-eintrag').nth(0).boundingBox()).x, x5 = (await a.locator('.apps-eintrag').nth(5).boundingBox()).x;
  ok(l.width <= 350 && Math.round(s0.width) === 30 && Math.abs(x0 - x5) < 2, `kompakt: ${Math.round(l.width)} px breit, Symbol ${Math.round(s0.width)} px, 5 Spalten`);
  ok(parseFloat(await a.locator('.apps-liste').evaluate((e) => getComputedStyle(e).borderTopLeftRadius)) >= 12, 'abgerundete Ecken'); }
ok(await a.locator('.apps-eintrag.an').innerText() === 'Zeiten', 'die offene App ist hervorgehoben');
ok(/\?app=zeiten$/.test(await a.locator('.apps-zelle').filter({ has: a.locator('.apps-eintrag', { hasText: /^Zeiten$/ }) }).locator('.apps-tab').getAttribute('href')) && await a.locator('.apps-tab').count() === namen.length, 'an jeder App „In neuem Tab öffnen“');
await a.screenshot({ path: '/tmp/pruef/appsmenue.png' });
await a.locator('.apps-eintrag', { hasText: 'LV-Stand' }).click(); await a.waitForTimeout(900);
ok(/Nachverfolgen/.test(await a.locator('.platz-links [aria-selected=true], .platz-links .aktiv').first().innerText().catch(() => '')), 'LV-Nachverfolgung öffnet Ausschreibung → Nachverfolgen');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
