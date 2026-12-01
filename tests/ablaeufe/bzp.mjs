// Bauzeitenplan: Leistungen eintippen, Dauer/Vorgänger, Gruppe, Balken ziehen, verknüpfen, Strg+Z
import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message)); a.on('console', (m) => { if (m.type() === 'error') fehler.push('Konsole: ' + m.text()); });
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bauzeitenplan');
if (await a.getByText(/gibt es für .* noch nicht/).count()) {
  await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
  const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Startplan'); await d.getByRole('button', { name: 'Anlegen' }).click();
}
await a.locator('.bzp').waitFor();
// wie bisher: Projektinformationen und Arbeitszeit & Feiertage öffnen Fenster über dem Plan
await a.getByRole('tab', { name: 'Projektinformationen' }).click();
{ const d = a.getByRole('dialog', { name: 'Projektinformationen' }); await d.getByLabel('Projektanfang').fill('2026-11-16'); await d.getByLabel('Projektanfang').blur(); await d.getByRole('button', { name: 'OK' }).click(); }
await a.getByRole('tab', { name: 'Arbeitszeit & Feiertage' }).click();
{ const d = a.getByRole('dialog', { name: 'Arbeitszeit & Feiertage' }); await d.getByRole('radio', { name: 'Nordrhein-Westfalen', exact: true }).click(); await d.getByRole('button', { name: 'OK' }).click(); }
await a.locator('.bzp').waitFor();
const tippen = async (name) => { await a.locator('.bzp-neu').click(); await a.keyboard.type(name); await a.keyboard.press('Enter'); };
for (const n of ['Baustelle einrichten', 'Rohbau', 'Mauerwerk EG', 'Decke über EG', 'Dach', 'Fenster']) await tippen(n);
await a.keyboard.press('Escape');
const zeilen = a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)');
ok(await zeilen.count() === 6, 'sechs Leistungen eingetippt');
// Dauer in Spalte 3: Zeile anklicken, Spalte Dauer, tippen
const zelle = (z, s) => zeilen.nth(z).locator('.bzp-zelle').nth(s);
const setze = async (z, s, text) => { await zelle(z, s).click(); await a.keyboard.press('F2'); await a.keyboard.press('Control+A'); await a.keyboard.type(text); await a.keyboard.press('Enter'); };
await setze(0, 2, '3'); await setze(2, 2, '2w'); await setze(3, 2, '5'); await setze(4, 2, '8'); await setze(5, 2, '4');
// Rohbau-Teile einrücken: Mauerwerk EG und Decke über EG
await zelle(2, 1).click(); await a.keyboard.press('Alt+Shift+ArrowRight');
await zelle(3, 1).click(); await a.keyboard.press('Alt+Shift+ArrowRight');
ok(await zeilen.nth(1).evaluate((e) => e.classList.contains('gruppe')), 'Rohbau ist jetzt eine Gruppe');
// Fenster: zusätzlich nach Dach mit Anfang-Anfang +3
await setze(5, 5, '5;3AA+5t');
const text = async (z, s) => (await zelle(z, s).innerText()).trim();
console.log('     ' + (await Promise.all([0, 1, 2, 3, 4, 5].map(async (z) => [await text(z, 0), await text(z, 1), await text(z, 2), await text(z, 3), await text(z, 4), await text(z, 5)].join(' | ')))).join('\n     '));
ok(await text(2, 3) === '19.11.26', 'Mauerwerk beginnt nach dem Einrichten (3 Tage ab 16.11.)');
ok(await text(3, 3) === '03.12.26', 'Decke nach 2 Wochen Mauerwerk');
ok(await text(1, 2) === '15 T', 'Gruppe Rohbau: Dauer aus ihren Leistungen');
await a.screenshot({ path: '/tmp/pruef/bzp-1.png' });
// Balken ziehen: Dach um eine Woche später
const dach = a.locator('.bzp-vorgang').nth(4).locator('.bzp-balken-teil');
await dach.scrollIntoViewIfNeeded(); const bb = await dach.boundingBox();
const tagPx = 12; // Zoomstufe 2
await a.mouse.move(bb.x + 10, bb.y + 5); await a.mouse.down(); await a.mouse.move(bb.x + 10 + 7 * tagPx, bb.y + 5, { steps: 5 }); await a.mouse.up();
await a.waitForTimeout(200);
console.log('     Dach nach dem Ziehen: ' + await text(4, 3) + ' – ' + await text(4, 4));
ok((await zelle(4, 3).getAttribute('class')).includes('fest'), 'gezogener Balken hat einen festen Anfang');
await a.keyboard.press('Control+z'); await a.waitForTimeout(200);
console.log('     nach Strg+Z: ' + await text(4, 3));
// Einfügen über Fenster: Einfg – kommt in die Kette
await zelle(4, 1).click(); await a.keyboard.press('Insert'); await a.keyboard.type('Gerüst'); await a.keyboard.press('Enter');
ok(await zeilen.count() === 7 && (await text(5, 1)).includes('Gerüst'), 'Einfg fügt unter der Markierung ein');
console.log('     Vorgänger Gerüst: ' + await text(5, 5) + ' · Fenster: ' + await text(6, 5));
// Löschen überbrückt
await zelle(5, 1).click(); await a.keyboard.press('Delete');
// wie bisher: Rückfrage – Dauer auf eine Hauptleistung umlegen oder Gesamtzeit verkürzen
{ const d = a.getByRole('dialog', { name: 'Leistungen löschen' }); await d.waitFor({ timeout: 3000 }).catch(() => {});
  if (await d.count()) { ok(/Dauer umlegen auf/.test(await d.innerText()), 'Löschen fragt: Dauer umlegen oder Gesamtzeit verkürzen'); await d.getByRole('button', { name: 'Gesamtzeit verkürzen' }).click(); } }
console.log('     nach Löschen, Vorgänger Fenster: ' + await text(5, 5));
await a.locator('.bzp-zeile').nth(5).click();
await a.screenshot({ path: '/tmp/pruef/bzp-2.png' });
// Neue Leistung im Balkenplan aufziehen: auf freier Fläche unter den Zeilen ziehen
{ const vorher = await zeilen.count(); await a.locator('svg.bzp-balken').evaluate((e) => e.scrollIntoView({ inline: 'start', block: 'nearest' })); const fl = await a.locator('svg.bzp-balken').boundingBox();
  await a.mouse.move(fl.x + 40, fl.y + fl.height - 10); await a.mouse.down(); await a.mouse.move(fl.x + 40 + 10 * 12, fl.y + fl.height - 10, { steps: 6 }); await a.mouse.up();
  await a.keyboard.type('Aufgezogen'); await a.keyboard.press('Enter'); await a.waitForTimeout(300);
  ok(await zeilen.count() === vorher + 1 && (await text(vorher, 1)).includes('Aufgezogen'), 'Ziehen auf freier Fläche legt eine Leistung an (unten, Name gleich eintippen)');
  console.log('     aufgezogen, Dauer: ' + await text(vorher, 2) + ', Anfang ' + await text(vorher, 3));
  ok(await text(vorher, 5) === '', 'aufgezogen bleibt, wo gezogen wurde (keine automatische Verknüpfung)'); }
// Handy
const h = await br.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const m = await h.newPage();
await m.goto(B); await m.getByLabel('Anmeldename').fill('mk'); await m.getByLabel('Kennwort').fill('ein-langes-kennwort'); await m.getByRole('button', { name: 'Anmelden' }).click();
await m.locator('.st-raster').waitFor(); await m.locator('.projektwahl-knopf').click(); await m.getByRole('option', { name: /Musterprojekt/ }).click(); await zu(m, 'Bauzeitenplan'); await m.getByRole('button', { name: 'Desktop-Ansicht' }).click(); await m.locator('.bzp-zeile').first().waitFor();
await m.screenshot({ path: '/tmp/pruef/bzp-handy.png' });
console.log(fehler.length ? fehler.join('\n') : 'keine JavaScript-Fehler'); await br.close();
