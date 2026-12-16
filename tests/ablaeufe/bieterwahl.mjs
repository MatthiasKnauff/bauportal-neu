// Versand: „Bieter:in“ zeigt unter den Bieter:innen die Adressen mit ihren Filtern – anhaken, übernehmen, wieder weg – läuft nach ava.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Maler aus GAEB/ }).first().click(); await a.waitForTimeout(300);
const zahl = async () => Number((/von (\d+)/.exec(await a.locator('.vr-zahlen').innerText()) ?? [])[1] ?? 0);
const vorher = await zahl();
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Bieter:in' }).click();
const w = a.locator('.wahltabelle'); await w.waitFor();
ok(await a.getByRole('dialog').count() === 0, 'kein Fenster: die Adressen stehen unter den Bieter:innen');
ok(/KONTAKTE|Kontakte/.test(await w.locator('.wt-links').innerText()) && /Firmen/.test(await w.locator('.wt-links').innerText()), 'links die bekannten Filter (Kontakte nach Art …)');
ok(/von/.test(await w.locator('.zaehler').innerText()) && /Firm/.test(await w.locator('.filterkaesten').innerText()), 'beginnt mit Art = Firmen (nicht mit den Beteiligten): ' + await w.locator('.zaehler').innerText());
const hw = await w.locator('.wt-fuss').innerText();
console.log('     Hinweis unten: ' + hw.split('\n')[0]);   // das Test-LV hat kein Gewerk – der Gewerk-Filter steht in den Kern-Tests (gewerkPasst)
if (/Gefiltert/.test(hw)) ok(/Gewerk/.test(await w.locator('.filterkaesten').innerText()), 'Filter Gewerk zu Beginn gesetzt');
await w.locator('tbody tr[data-id], tbody tr:not([aria-hidden])').nth(0).click(); await w.locator('tbody tr[data-id], tbody tr:not([aria-hidden])').nth(1).click(); await a.waitForTimeout(200);
ok(/2 Bieter:innen übernehmen/.test(await w.locator('.wt-fuss .knopf.haupt').innerText()), 'zwei angehakt');
await w.locator('.wt-fuss .knopf.haupt').click(); await a.waitForTimeout(500);
ok(await a.locator('.wahltabelle').count() === 0, 'nach dem Übernehmen wieder ausgeblendet');
ok(await zahl() === vorher + 2, `Bieter:innen: ${vorher} → ${await zahl()}`);
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
ok(await zahl() === vorher, 'ein Rückgängig nimmt beide zurück');
// wie bisher: eine neue Firma direkt hier anlegen – sie ist gleich angehakt
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Bieter:in' }).click(); await w.waitFor();
await w.locator('.wt-kopf input').first().fill('Malerbetrieb Zuckerhut'); await a.waitForTimeout(300);
{ const k = w.locator('.wt-kopf').getByRole('button', { name: /„Malerbetrieb Zuckerhut“ als neue Firma anlegen/ });
  ok(await k.count() === 1 && await k.isVisible(), 'Knopf neben dem Suchfeld sichtbar (16.12.2026: stand unten im Fuß)'); }
await w.getByRole('button', { name: /„Malerbetrieb Zuckerhut“ als neue Firma anlegen/ }).click(); await a.waitForTimeout(300);
ok(/1 Bieter:in übernehmen/.test(await w.locator('.wt-fuss .knopf.haupt').innerText()), 'neue Firma angelegt und angehakt');
await w.locator('.wt-fuss .knopf.haupt').click(); await a.waitForTimeout(500);
{ const o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  ok(o.kontakt.some((k) => k.werte.name === 'Malerbetrieb Zuckerhut' && k.werte.art === 'firma') && await zahl() === vorher + 1, 'als Bieter:in übernommen, steht in den Adressen'); }
await a.screenshot({ path: '/tmp/pruef/bieterwahl.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
