import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const anmelden = async (a) => { await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor(); };
// Büro
const c = await br.newContext({ viewport: { width: 1400, height: 900 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await anmelden(a); await zu(a, 'Adressen');
ok(await a.locator('.platz-mitte table').count() > 0, 'Büro: zuerst Tabelle');
for (const [n, t] of [['Dachbau Krause GmbH', '0201 55555'], ['dachbau krause', '']]) {
  await a.getByRole('button', { name: 'Kontakt', exact: true }).click();
  const d = a.getByRole('dialog'); await d.getByLabel('Firma / Name *').fill(n); if (t) await d.getByLabel('Telefon').fill(t);
  await d.getByRole('button', { name: 'Anlegen' }).click(); await d.waitFor({ state: 'detached' });
}
await a.getByRole('button', { name: 'Karten' }).click();
await a.locator('.kachelliste-eintrag').first().waitFor();
ok(await a.locator('.kachelliste-eintrag').count() === 6, 'Kacheln: alle Kontakte (mit der Bauherr:in des Musterprojekts)');
await a.locator('.kachelliste-eintrag', { hasText: 'Dachbau Krause GmbH' }).click();
ok(await a.locator('.karte h2').innerText() === 'Dachbau Krause GmbH', 'Kachel öffnet die Karte');
ok(await a.locator('.kachelliste-eintrag', { hasText: 'Dachbau Krause GmbH' }).locator('a[href^="tel:"]').count() === 1, 'Telefon zum Antippen');
await a.screenshot({ path: '/tmp/pruef/adressen-kacheln.png' });
await a.getByRole('button', { name: 'Aufräumen' }).click();
let d = a.getByRole('dialog', { name: 'Adressen aufräumen' });
await d.locator('.doppelt-gruppe').first().waitFor();
ok(await d.locator('.doppelt-gruppe').count() === 1, 'eine Gruppe Doppelter');
await a.screenshot({ path: '/tmp/pruef/adressen-aufraeumen.png' });
await d.getByRole('button', { name: 'Zusammenführen …' }).click();
d = a.getByRole('dialog', { name: 'Adressen zusammenführen' });
await d.getByRole('button', { name: 'Übernehmen' }).click(); await d.waitFor({ state: 'detached' });
await a.waitForTimeout(500);
ok(await a.locator('.kachelliste-eintrag').count() === 5, 'nach dem Zusammenführen ein Kontakt weniger');
await a.reload(); await a.locator('.kachelliste-eintrag').first().waitFor();
ok(true, 'Kacheln bleiben nach dem Neuladen');
// Handy
const h = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
h.on('pageerror', (e) => fehler.push('JS Handy: ' + e.message));
await anmelden(h); await zu(h, 'Adressen');
await h.locator('.kachelliste-eintrag').first().waitFor();
ok(true, 'Handy: zuerst Kacheln');
await h.screenshot({ path: '/tmp/pruef/adressen-handy.png' });
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
