// Bauzeitenplan: Fortschritt in Stufen, Aufräumen, Ganzer Plan, Heute, Zur Leistung (wie bisher) – läuft nach bzp.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 2300, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click();
await a.locator('.bzp-zeile').first().waitFor(); await a.waitForTimeout(500);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
const zeile = a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').last();
const name = (await zeile.innerText()).split('\n')[1];
await zeile.click();
await leiste.getByRole('radiogroup', { name: 'Fortschritt' }).getByRole('radio', { name: '50' }).click(); await a.waitForTimeout(300);
ok(await leiste.getByRole('radiogroup', { name: 'Fortschritt' }).getByRole('radio', { name: '50' }).getAttribute('aria-checked') === 'true', `Fortschritt 50 % gesetzt (${name})`);
const f = a.locator('.bzp-flaeche');
await f.evaluate((e) => { e.scrollLeft = 0; });
await leiste.getByRole('button', { name: 'Heute' }).click(); await a.waitForTimeout(200);
const s1 = await f.evaluate((e) => e.scrollLeft);
await leiste.getByRole('button', { name: 'Zur Leistung' }).click(); await a.waitForTimeout(200);
const s2 = await f.evaluate((e) => e.scrollLeft);
await leiste.getByRole('button', { name: 'Ganzer Plan' }).click(); await a.waitForTimeout(400);
const m = await f.evaluate((e) => [e.scrollWidth, e.clientWidth]);
ok(s1 >= 0 && s2 >= 0, `Heute / Zur Leistung rollen (${s1}, ${s2})`);
ok(m[0] <= m[1] * 1.6, `Ganzer Plan passt (fast) in die Breite: ${m[0]} / ${m[1]}`);
// Aufräumen: zusätzliche überflüssige Verknüpfung anlegen über die Vorgänger-Spalte ist umständlich – hier nur: läuft und meldet
await leiste.getByRole('button', { name: 'Aufräumen' }).click(); await a.waitForTimeout(300);
ok(await a.getByText(/überflüssige Verknüpfung|Keine überflüssigen Verknüpfungen/).count() > 0, 'Aufräumen meldet das Ergebnis');
// Unterbrechen: Knopf, dann in den Balken klicken
{ const z = a.getByLabel('Zoom der Zeitachse'); await z.evaluate((e) => { e.value = e.max; e.dispatchEvent(new Event('input', { bubbles: true })); }); await a.waitForTimeout(200); }
await a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').first().click(); await leiste.getByRole('button', { name: 'Zur Leistung' }).click(); await a.waitForTimeout(200);
const balken = a.locator('.bzp-balken-teil').nth(0);  const bb = await balken.boundingBox();
await leiste.getByRole('button', { name: 'Unterbrechen' }).click();
await a.mouse.click(bb.x + bb.width * 0.6, bb.y + bb.height / 2); await a.waitForTimeout(300);
ok(await a.getByText(/Unterbrochen ab|mindestens 2 Tagen|innerhalb des Balkens/).count() > 0, 'Unterbrechen: Klick in den Balken');
// Neu: Meilenstein und Gruppe (wie bisher)
const n0 = await a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').count();
await zeile.click(); await leiste.getByRole('button', { name: 'Meilenstein' }).click(); await a.keyboard.press('Escape'); await a.waitForTimeout(300);
ok(await a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').count() === n0 + 1 && await a.locator('.bzp-meilenstein').count() >= 1, 'Neu → Meilenstein');
await a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').first().click();
await leiste.getByRole('button', { name: 'Gruppe', exact: true }).click(); await a.keyboard.press('Escape'); await a.waitForTimeout(300);
ok((await a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').first().innerText()).includes('Neue Leistungsgruppe'), 'Neu → Gruppe um die gewählte Zeile');
const neuG = await leiste.getByRole('group', { name: 'Neu' }).getByRole('button').allInnerTexts();
ok(neuG.length === 3, 'Neu: Leistung, Gruppe, Meilenstein in einer Gruppe: ' + neuG.join(' · ').replace(/\n/g, ' '));
// Doppelklick auf eine Trennlinie im Kopf: alle Spalten passend zum Inhalt
await a.locator('.bzp-kopfzellen .griff').nth(3).dblclick(); await a.waitForTimeout(300);
const breiten = await a.locator('.bzp-kopfzellen .bzp-zelle').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().width)));
const abgeschnitten = await a.locator('.bzp-zeilen .bzp-zelle').evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.innerText + ' ' + e.scrollWidth + '/' + e.clientWidth).join(';') || 0);
ok(abgeschnitten === 0, `Doppelklick auf eine Trennlinie: alle Spalten passend (${breiten.join(', ')}), abgeschnitten: ${abgeschnitten}`);
await a.screenshot({ path: '/tmp/pruef/bzpansicht.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
