// Bauzeitenplan: Spalten der Tabelle – läuft nach bzp.mjs
import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bauzeitenplan'); await a.locator('.bzp-zeile').first().waitFor();
const kopf = async () => (await a.locator('.bzp-kopfzellen .bzp-zelle').allInnerTexts()).map((t) => t.split('\n')[0]);   // ohne die Ebenen 1·2·3·Alle in der ersten Spalte
ok((await kopf()).includes('Gewerk'), 'Balkenplan: Spalte Gewerk da');
await a.locator('.bzp-kopfzellen').click({ button: 'right' });
const sf = a.getByRole('dialog', { name: 'Spalten' });
ok(await sf.getByRole('checkbox', { name: 'Leistung', exact: true }).isDisabled(), 'Leistung lässt sich nicht ausblenden');
await sf.getByRole('checkbox', { name: 'Gewerk', exact: true }).click();
await sf.getByRole('checkbox', { name: '%', exact: true }).press('Alt+ArrowUp');
await a.screenshot({ path: '/tmp/pruef/bzp-spalten.png' });
await sf.getByRole('button', { name: 'Spalten schließen' }).click();
ok(!(await kopf()).includes('Gewerk'), 'Gewerk ausgeblendet: ' + (await kopf()).join(' | '));
await a.reload(); await a.locator('.bzp-zeile').first().waitFor();
ok(!(await kopf()).includes('Gewerk'), 'bleibt nach dem Neuladen');
await a.locator('.bzp-kopfzellen').click({ button: 'right' });
await a.getByRole('dialog', { name: 'Spalten' }).getByRole('button', { name: 'Standard' }).click();
await a.keyboard.press('Escape');
ok((await kopf()).includes('Gewerk'), '„Standard“ holt alle Spalten zurück');
// direkt am Kopf: Breite an der Kante ziehen (auch die erste Spalte), Spalte mit der Maus verschieben
const zelle = (t) => a.locator('.bzp-kopfzellen .bzp-zelle', { hasText: new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-zÄÖÜäöüß])') });
const nr = (await kopf())[0]; const b0 = (await zelle(nr).boundingBox()).width;
const g = await zelle(nr).locator('.griff').boundingBox();
await a.mouse.move(g.x + 4, g.y + 10); await a.mouse.down(); await a.mouse.move(g.x + 44, g.y + 10, { steps: 5 }); await a.mouse.up();
const b1 = (await zelle(nr).boundingBox()).width;
ok(Math.abs(b1 - b0 - 40) < 4, `erste Spalte „${nr}“ breiter gezogen: ${b0} → ${b1}`);
const vor = await kopf();
{ const v = await zelle('Dauer').boundingBox(), n = await zelle(vor[1]).boundingBox();   // wie in Excel: Kopf greifen, ziehen, loslassen
  await a.mouse.move(v.x + 15, v.y + v.height / 2); await a.mouse.down(); await a.mouse.move(v.x - 10, v.y + v.height / 2, { steps: 3 });
  await a.mouse.move(n.x + 6, n.y + n.height / 2, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(300); }
const nach = await kopf();
ok(nach.indexOf('Dauer') === 1, 'Dauer am Kopf nach vorn gezogen: ' + nach.join(' | '));
await a.reload(); await a.locator('.bzp-zeile').first().waitFor();
ok((await kopf()).join('|') === nach.join('|') && Math.abs((await zelle(nr).boundingBox()).width - b1) < 2, 'Reihenfolge und Breite bleiben nach dem Neuladen');
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
