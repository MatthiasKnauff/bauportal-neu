// Bewegliches Fenster und eigenes Browserfenster (02.12.2026): die Karte füllt das bewegliche Fenster; das eigene Fenster
// öffnet in der Nähe der Karte (nicht oben links in der Bildschirmecke). Läuft nach f2.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.evaluate(() => localStorage.setItem('bp.schwebefenster.details', JSON.stringify({ x: 460, y: 240, b: 870, h: 600 })));
await a.goto('http://localhost:8000/?app=adressen'); await a.waitForTimeout(1500);
await a.locator('.tabelle tbody tr:visible').nth(1).click(); await a.waitForTimeout(500);
// eigenes Fenster: wo es aufgeht (window.open abgefangen)
await a.evaluate(() => { window.__auf = []; window.open = (...x) => { window.__auf.push(x); return null; }; });
const karte = await a.locator('.platz-rechts .karte').first().boundingBox();
await a.locator('.platz-rechts').getByRole('button', { name: 'In eigenem Fenster öffnen' }).first().click();
const auf = await a.evaluate(() => window.__auf[0]?.[2] ?? '');
const links = Number(/left=(-?\d+)/.exec(auf)?.[1]), oben = Number(/top=(-?\d+)/.exec(auf)?.[1]);
ok(Number.isFinite(links) && links > 600 && Math.abs(links - karte.x) < 120, `eigenes Fenster bei der Karte (${auf}, Karte bei x ${Math.round(karte.x)})`);
// bewegliches Fenster: die Karte füllt es
await a.getByRole('button', { name: 'Als bewegliches Fenster lösen' }).first().click(); await a.waitForTimeout(600);
const b = await a.evaluate(() => ({ f: document.querySelector('.schwebefenster').getBoundingClientRect().width, k: document.querySelector('.details-frei > .karte').getBoundingClientRect().width }));
ok(Math.abs(b.f - b.k) < 4, `Karte füllt das bewegliche Fenster (${Math.round(b.k)} von ${Math.round(b.f)})`);
await a.getByRole('button', { name: 'Wieder rechts andocken' }).first().click();
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
