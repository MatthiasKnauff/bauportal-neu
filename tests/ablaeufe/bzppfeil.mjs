// Bauzeitenplan: Leistungen eintippen, Dauer/Vorgänger, Gruppe, Balken ziehen, verknüpfen, Strg+Z – läuft nach bzp.mjs
import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 } }); const a = await c.newPage();
a.on('response', (r) => { if (r.status() === 409) console.log('     409:', r.url(), r.request().postData()?.slice(0, 300)); });
a.on('pageerror', (e) => fehler.push('JS: ' + e.message)); a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bauzeitenplan');
await a.locator('.bzp-zeile').first().waitFor(); await a.waitForTimeout(500);
// Pfeile kräftiger (markierte Leistung: ihre Pfeile werden gezeigt)
await a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').nth(2).locator('.bzp-zelle').nth(1).click(); await a.waitForTimeout(400);
const sw = await a.locator('.bzp-pfeil path').first().evaluate((e) => parseFloat(getComputedStyle(e).strokeWidth)).catch(() => 0);
ok(sw >= 1.7, `Verknüpfungen kräftiger (Strichbreite ${sw})`);
// beim Ziehen einer neuen Verknüpfung bleibt das Linienende an der Maus – gemessen, wo es auf dem Bildschirm steht; auch bei
// Schriftgröße 90 % (CSS-zoom: vorher blieb die Linie dort um ein Zehntel des Wegs zurück)
for (const zoom of ['', '0.9']) {
  if (zoom) {   // Schriftgröße 90 % wie eingestellt (Verwaltung → Darstellung), dann zurück in den Plan
    await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Darstellung' }).click().catch(() => a.getByText('Darstellung', { exact: true }).first().click());
    await a.getByLabel('Schriftgröße in Prozent').fill('90'); await a.waitForTimeout(500);
    ok(await a.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--px').trim() === '0.9px' && !document.documentElement.style.zoom), 'Schriftgröße 90 %: Maßstab --px, kein zoom');
    await zu(a, 'Bauzeitenplan'); await a.locator('.bzp-zeile').first().waitFor(); await a.waitForTimeout(500);
    const hoehe = await a.locator('.bzp-zeilen .bzp-zeile').first().evaluate((e) => e.getBoundingClientRect().height);
    const streifen = await a.locator('.bzp-streifen').first().evaluate((e) => e.getBoundingClientRect().height);
    ok(Math.abs(hoehe - 27) < 0.6 && Math.abs(streifen - hoehe) < 0.6, `Zeilen und Balkenfläche gleich hoch (${hoehe.toFixed(1)} / ${streifen.toFixed(1)} px)`);
  }
  const punkt = a.locator('.bzp-vorgang').nth(1).locator('.bzp-punkt').first();
  await punkt.scrollIntoViewIfNeeded(); const p = await punkt.boundingBox();
  await a.mouse.move(p.x + p.width / 2, p.y + p.height / 2); await a.mouse.down();
  const zx = p.x + 260, zy = p.y + 120;
  await a.mouse.move(zx, zy, { steps: 6 }); await a.waitForTimeout(100);
  const ende = await a.locator('line.bzp-zieh').evaluate((l) => { const m = l.getScreenCTM(); return { x: m.a * l.x2.baseVal.value + m.e, y: m.d * l.y2.baseVal.value + m.f }; }).catch(() => null);
  ok(!!ende && Math.abs(ende.x - zx) < 2 && Math.abs(ende.y - zy) < 2, `Linienende am Mauszeiger${zoom ? ' bei 90 %' : ''} (${ende ? `${Math.round(ende.x - zx)}/${Math.round(ende.y - zy)} px daneben` : 'keine Linie'})`);
  ok(/bzp-zieh-spitze/.test(await a.locator('line.bzp-zieh').getAttribute('marker-end') ?? '') && await a.locator('#bzp-zieh-spitze path').count() === 1, 'gezogene Linie mit Spitze');
  if (!zoom) await a.screenshot({ path: '/tmp/pruef/pfeil-zieh.png', clip: { x: p.x - 20, y: p.y - 40, width: 320, height: 200 } });
  await a.keyboard.press('Escape'); await a.mouse.move(p.x + p.width / 2, p.y + p.height / 2); await a.mouse.up(); await a.waitForTimeout(300);
}
// zurück auf 100 %
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Darstellung' }).click().catch(() => a.getByText('Darstellung', { exact: true }).first().click());
await a.getByLabel('Schriftgröße in Prozent').fill('100'); await a.waitForTimeout(300);
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
