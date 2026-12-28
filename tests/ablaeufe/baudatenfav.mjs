// Kataloge wie bisher: ★ Favoriten (des Büros, zuerst in der Liste, links „★ Favoriten“), Neubau/Altbau aus den Stichworten und
// Sortieren am Spaltenkopf – am Server, weil die Liste seitenweise kommt (02.12.2026). Läuft nach positionen.mjs
import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await zu(a, 'Kataloge'); await a.getByRole('tab', { name: 'Positionen', exact: true }).click();
const zahl = async () => Number((await a.locator('.zaehler').innerText()).split(' ')[0].replace(/\./g, ''));
await a.waitForFunction(() => /^\d/.test(document.querySelector('.zaehler')?.textContent ?? ''), null, { timeout: 30000 });
const alle = await zahl();
const Z = 'tbody tr:not([aria-hidden])';
// ★ an der dritten Zeile: danach steht sie oben
const dritte = (await a.locator(Z).nth(2).innerText()).split('\t').filter(Boolean).slice(0, 3).join(' ');
let t0 = Date.now();
await a.locator(Z).nth(2).locator('.fav-stern').click();
await a.waitForFunction(() => document.querySelector('tbody tr:not([aria-hidden]) .fav-stern.an') !== null && document.querySelectorAll('tbody tr:not([aria-hidden])')[0].querySelector('.fav-stern.an') !== null, null, { timeout: 15000 });
console.log(`     Favorit gesetzt und neu sortiert in ${Date.now() - t0} ms`);
ok((await a.locator(Z).first().innerText()).includes(dritte.split(' ').pop()), `★ gesetzt: steht jetzt oben (${dritte})`);
// links kein Kasten „★ Favoriten“ mehr (08.12.2026) – der Stern an der Position bleibt, Favoriten stehen zuerst
ok(await a.getByText('★ Favoriten').count() === 0, 'kein Kasten „★ Favoriten“ links');
ok(await zahl() === alle, 'noch einmal: wieder alle');
// Neubau/Altbau
t0 = Date.now();
await a.getByRole('button', { name: /^Altbau \/ Denkmal/ }).click(); await a.waitForFunction((n) => !document.querySelector('.zaehler')?.textContent?.startsWith(n), alle.toLocaleString('de-DE'), { timeout: 15000 });
const alt = await zahl(); console.log(`     Altbau: ${alt} in ${Date.now() - t0} ms`);
ok(alt > 0 && alt < alle, `Altbau / Denkmal: ${alt} von ${alle}`);
await a.getByRole('button', { name: /^Altbau \/ Denkmal/ }).click(); await a.waitForTimeout(1200);
// Sortieren am Spaltenkopf (Mittel, der mittlere Preis): aufsteigend, dann absteigend – über alle, nicht nur die geladene Seite
const kopf = a.locator('thead th').filter({ hasText: /^Mittel/ }).first();
const titel = (await kopf.innerText()).trim();
const spalte = await kopf.evaluate((th) => [...th.parentElement.children].indexOf(th));
const preise = async () => (await a.locator(Z).evaluateAll((l, i) => l.slice(0, 6).map((tr) => tr.children[i]?.textContent?.trim() ?? ''), spalte)).map((t) => (t && t !== '–' ? Number(t.replace(/[.\s€]/g, '').replace(',', '.')) : NaN));
await kopf.click(); await a.waitForTimeout(1500);
let p = await preise(); ok(p.every((x, i) => i === 0 || Number.isNaN(x) || Number.isNaN(p[i - 1]) || x >= p[i - 1]) && p.some((x) => !Number.isNaN(x)), `Sortiert nach „${titel}“ aufsteigend: ${p.join(' ')}`);
ok(await kopf.getAttribute('aria-sort') === 'ascending', 'Pfeil am Spaltenkopf: aufsteigend');
await kopf.click(); await a.waitForTimeout(1500);
p = await preise(); ok(p.every((x, i) => i === 0 || Number.isNaN(x) || Number.isNaN(p[i - 1]) || x <= p[i - 1]) && p[0] > 1000, `absteigend: ${p.join(' ')}`);
ok(await kopf.getAttribute('aria-sort') === 'descending', 'Pfeil am Spaltenkopf: absteigend');
await a.screenshot({ path: '/tmp/pruef/baudatenfav.png' });
// Spaltenfilter mit Zahlenbereich (wie bisher „Preis von – bis“): „100 – 200“ in der Filterzeile unter EP
// (die Haken-Spalte vorn reicht über beide Kopfzeilen – in der Filterzeile eine Zelle weniger)
{ const f = a.locator('thead .filterzeile th').nth(spalte - 1).locator('input'); await f.fill('100 – 200'); await a.waitForTimeout(1500);
  const q = await preise(); ok(q.length && q.every((x) => x >= 100 && x <= 200), `Filter EP „100 – 200“: ${q.join(' ')}`); await f.fill(''); await a.waitForTimeout(800); }
// rechts wie überall: Heftzwecke statt × (Wunsch 03.12.2026)
await a.locator('.platz-mitte ' + Z).nth(2).click(); await a.waitForTimeout(500);
{ const k = a.locator('.platz-rechts .karte').first();
  ok(await k.getByRole('button', { name: 'Karte schließen' }).count() === 0 && await k.locator('.heftzwecke').count() >= 1, 'Karte rechts: Heftzwecke, kein ×'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
