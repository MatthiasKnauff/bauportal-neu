// Bauzeitenplan auf dem Handy wie im bisherigen Bauportal: Version oben, Jetzt / Ablauf / Gewerke, unten „Desktop-Ansicht“ – nach bzp.mjs
import { chromium } from 'playwright';
// Handyleiste: Start, Bautagebuch, Adressen, Suche – alles andere über Start
const zu = async (s, n) => { const k = s.locator('.handyleiste button', { hasText: n }); if (await k.count()) { await k.click(); return; } await s.locator('.handyleiste button', { hasText: 'Start' }).click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const h = await br.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const m = await h.newPage();
m.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await m.goto('http://localhost:8000'); await m.getByLabel('Anmeldename').fill('mk'); await m.getByLabel('Kennwort').fill('ein-langes-kennwort'); await m.getByRole('button', { name: 'Anmelden' }).click();
await m.locator('.handyleiste').waitFor();
await m.locator('.projektwahl-knopf').click(); await m.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(m, 'Bauzeitenplan');
await m.locator('.ph').waitFor();
console.log('     ' + (await m.locator('.ph h3').allInnerTexts()).join(' | '));
ok(await m.locator('.menueleiste').count() === 0, 'keine Menüleiste – eigene Handyseite wie bisher');
ok(await m.getByRole('button', { name: /^Version:/ }).count() === 1, 'oben die Version zum Wählen');
ok(/\d\d\.\d\d\.\d\d – \d\d\.\d\d\.\d\d[\s\S]*(noch \d+ Tage|Beginn in \d+ Tagen|abgeschlossen)[\s\S]*% erledigt/.test(await m.locator('.ph-kopf').innerText()), 'Zeitraum, wie lange noch, erledigt');
ok((await m.locator('.ph-umschalter [role=tab]').allInnerTexts()).join('|') === 'Jetzt|Ablauf|Gewerke', 'Jetzt · Ablauf · Gewerke');

await m.screenshot({ path: '/tmp/pruef/ph-jetzt.png' });
await m.getByRole('tab', { name: 'Ablauf' }).click(); await m.screenshot({ path: '/tmp/pruef/ph-ablauf.png' });
await m.getByRole('tab', { name: 'Gewerke', exact: true }).click(); if (await m.locator('.ph-gewerk-kopf').count()) await m.locator('.ph-gewerk-kopf').first().click(); else ok(/keine Gewerke/.test(await m.locator('.ph').innerText()), 'ohne Gewerke im Plan: Hinweis wie bisher'); await m.screenshot({ path: '/tmp/pruef/ph-gewerke.png' });
await m.getByRole('tab', { name: 'Jetzt', exact: true }).click(); await m.locator('.ph-karte').first().click(); await m.waitForTimeout(600);
ok(await m.locator('.karte').count() > 0, 'Karte antippen öffnet die Leistung');
await m.screenshot({ path: '/tmp/pruef/ph-karte.png' });
await m.keyboard.press('Escape'); await m.waitForTimeout(300);
const schliessen = m.getByRole('button', { name: /Schließen|Abbrechen/ }); if (await schliessen.count()) await schliessen.first().click();
await m.getByRole('button', { name: 'Desktop-Ansicht' }).click(); await m.locator('.bzp-flaeche').waitFor();
ok(await m.locator('.bzp-flaeche').count() === 1, 'Desktop-Ansicht: der Balkenplan');
await m.getByRole('button', { name: /Handy-Ansicht/ }).click(); await m.locator('.ph').waitFor();
ok(await m.locator('.ph').count() === 1, 'zurück zur Handy-Ansicht');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
console.log(fehler.length ? fehler.join('\n') : 'keine JavaScript-Fehler'); await br.close();
