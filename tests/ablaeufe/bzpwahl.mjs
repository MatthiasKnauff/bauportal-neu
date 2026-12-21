// Bauzeitenplan: Leistungen eintippen, Dauer/Vorgänger, Gruppe, Balken ziehen, verknüpfen, Strg+Z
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
await a.locator('.bzp-zeile').first().waitFor();
const zeilen = a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)');
const namen = async () => (await zeilen.evaluateAll((l) => l.map((z) => z.querySelectorAll('.bzp-zelle')[1].textContent.trim())));
const vorher = await namen();
console.log('     Plan:', vorher.slice(0, 8).join(' | '));
// Strg+Klick und Umschalt+Klick wählen mehrere
await zeilen.nth(3).locator('.bzp-zelle').nth(1).click();
await zeilen.nth(5).locator('.bzp-zelle').nth(1).click({ modifiers: ['Shift'] });
ok(await a.locator('.bzp-zeilen .bzp-zeile[aria-selected=true]').count() === 3, 'Umschalt+Klick: Zeilen 4–6 gewählt');
await zeilen.nth(6).locator('.bzp-zelle').nth(1).click({ modifiers: ['Control'] });
ok(await a.locator('.bzp-zeilen .bzp-zeile[aria-selected=true]').count() === 4, 'Strg+Klick: eine dazu');
await zeilen.nth(6).locator('.bzp-zelle').nth(1).click({ modifiers: ['Control'] });
ok(await a.locator('.bzp-zeilen .bzp-zeile[aria-selected=true]').count() === 3, 'Strg+Klick: wieder ab');
// Strg+C, ans Ende, Strg+V
await a.keyboard.press('Control+c');
const n0 = await zeilen.count();
await zeilen.nth(n0 - 1).locator('.bzp-zelle').nth(1).click();
await a.keyboard.press('Control+v'); await a.waitForTimeout(400);
ok(await zeilen.count() === n0 + 3, `Strg+V: drei eingefügt (${n0} → ${await zeilen.count()})`);
ok((await namen()).slice(-3).join('|') === vorher.slice(3, 6).join('|'), 'eingefügt am Ende, in derselben Reihenfolge');
ok(await a.locator('.bzp-zeilen .bzp-zeile[aria-selected=true]').count() === 3, 'die eingefügten sind gewählt');
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
ok(await zeilen.count() === n0, 'Strg+Z: ein Schritt für alle drei');
// Strg+Y nach Strg+Z: die angelegten Zeilen kommen wieder – der Server nimmt es an, nach dem Neuladen sind sie da (Fehler 21.12.2026:
// Wiederholen schickte „anlegen“ noch einmal, abgelehnt mit „… gibt es schon“; nach dem Neuladen war alles weg)
await a.keyboard.press('Control+y'); await a.waitForTimeout(400);
ok(await zeilen.count() === n0 + 3, 'Strg+Y: die drei sind wieder da');
await a.waitForTimeout(1200); await a.reload(); await a.locator('.bzp-zeilen .bzp-zeile').first().waitFor();
ok(await zeilen.count() === n0 + 3, `Strg+Y: nach dem Neuladen noch da (${await zeilen.count()})`);
await zeilen.nth(n0).locator('.bzp-zelle').nth(1).click();
await zeilen.nth(n0 + 2).locator('.bzp-zelle').nth(1).click({ modifiers: ['Shift'] });
await a.keyboard.press('Delete'); await a.waitForTimeout(400);
ok(await zeilen.count() === n0, 'die drei wieder entfernt');
// Ziehen: Zeilen 4–6 vor Zeile 2
await zeilen.nth(3).locator('.bzp-zelle').nth(1).click();
await zeilen.nth(5).locator('.bzp-zelle').nth(1).click({ modifiers: ['Shift'] });
const q = await zeilen.nth(4).locator('.bzp-zelle').nth(1).boundingBox(), zz = await zeilen.nth(1).boundingBox();
await a.mouse.move(q.x + 20, q.y + q.height / 2); await a.mouse.down();
await a.mouse.move(q.x + 20, zz.y + 2, { steps: 8 });
ok(/3 Leistungen hierher/.test(await a.locator('.bzp-zug-linie').innerText()), 'Linie zeigt, wohin – mit Anzahl');
await a.mouse.up(); await a.waitForTimeout(400);
const nachher = await namen();
ok(nachher.slice(1, 4).join('|') === vorher.slice(3, 6).join('|'), 'drei Zeilen gezogen: ' + nachher.slice(0, 7).join(' | '));
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
ok((await namen()).join('|') === vorher.join('|'), 'Strg+Z: Reihenfolge wie vorher');
// Ziehen mit Strg = Kopie
await zeilen.nth(3).locator('.bzp-zelle').nth(1).click();
const q2 = await zeilen.nth(3).locator('.bzp-zelle').nth(1).boundingBox(), z2 = await zeilen.nth(0).boundingBox();
await a.mouse.move(q2.x + 20, q2.y + q2.height / 2); await a.mouse.down();
await a.keyboard.down('Control'); await a.mouse.move(q2.x + 20, z2.y + 2, { steps: 8 });
ok(/kopieren/.test(await a.locator('.bzp-zug-linie').innerText()), 'mit Strg: „kopieren“');
await a.mouse.up(); await a.keyboard.up('Control'); await a.waitForTimeout(400);
ok(await zeilen.count() === n0 + 1 && (await namen())[0] === vorher[3], 'Kopie oben eingefügt');
await a.keyboard.press('Control+z'); await a.waitForTimeout(300);
// Strg+A, Esc
await zeilen.nth(2).locator('.bzp-zelle').nth(1).click();
await a.keyboard.press('Control+a');
ok(await a.locator('.bzp-zeilen .bzp-zeile[aria-selected=true]').count() === n0, 'Strg+A: alle');
await a.keyboard.press('Escape');
ok(await a.locator('.bzp-zeilen .bzp-zeile[aria-selected=true]').count() === 1, 'Esc: nur die markierte');
// Kontextmenü auf der Auswahl, Duplizieren (Strg+D)
await zeilen.nth(3).locator('.bzp-zelle').nth(1).click();
await zeilen.nth(4).locator('.bzp-zelle').nth(1).click({ modifiers: ['Shift'] });
await zeilen.nth(4).locator('.bzp-zelle').nth(1).click({ button: 'right' });
ok(await a.getByRole('menuitem', { name: '2 Leistungen duplizieren' }).count() === 1, 'Kontextmenü gilt für die Auswahl');
await a.keyboard.press('Escape');
await a.locator('.bzp-flaeche').focus(); await a.keyboard.press('Control+d');
const dlg = a.getByRole('dialog');
ok(/2 Gruppen duplizieren/.test(await dlg.innerText()), 'Strg+D: Fenster „Duplizieren“');
await dlg.getByRole('button', { name: 'Duplizieren', exact: true }).click(); await a.waitForTimeout(400);
ok((await namen()).slice(5, 7).join('|') === `${vorher[3]} (2)|${vorher[4]} (2)`, 'Kopien direkt dahinter, Name hochgezählt: ' + (await namen()).slice(5, 7).join(' | '));
await a.keyboard.press('Control+z'); await a.waitForTimeout(300);
ok((await namen()).join('|') === vorher.join('|'), 'Plan wieder wie vorher');
// Wiederholende Blöcke: Rohbau 2× im Takt, mit Vorschau; Änderung am Master auf Nachfrage in die Kopien
await zeilen.nth(1).locator('.bzp-zelle').nth(1).click();
await a.locator('.bzp-flaeche').focus(); await a.keyboard.press('Control+d');
await dlg.getByLabel('Anzahl Kopien').fill('2');
ok(/Rohbau \(2\), Rohbau \(3\)/.test(await dlg.innerText()), 'Namen der Kopien in der Vorschau');
await dlg.getByRole('radio', { name: /Im Takt/ }).click();
ok(await dlg.locator('.dup-vorschau .dup-balken.kopie').count() > 0, 'Vorschau: Balken der Kopie');
await dlg.getByRole('radio', { name: /Eigene Verknüpfung/ }).click();
ok(await dlg.locator('.dup-paar').count() === 1 && await dlg.locator('.dup-pfeil').count() === 1, 'Eigene Verknüpfung: ein Paar, Pfeil in der Vorschau');
await dlg.getByRole('radio', { name: /Im Takt/ }).click();
await a.screenshot({ path: '/tmp/pruef/bzpdup.png' });
await dlg.getByRole('button', { name: 'Duplizieren', exact: true }).click(); await a.waitForTimeout(500);
const nd = await namen();
ok(nd.filter((x) => /Rohbau \([23]\)/.test(x)).length === 2, 'zwei Kopien: ' + nd.join(' | '));
// Master ändern: Dauer von Mauerwerk EG
const mw = nd.findIndex((x) => x === 'Mauerwerk EG');
await zeilen.nth(mw).locator('.bzp-zelle').nth(2).dblclick(); await a.keyboard.press('Control+a'); await a.keyboard.type('7'); await a.keyboard.press('Enter');
await a.getByRole('button', { name: 'In alle 2 Kopien übernehmen' }).click(); await a.waitForTimeout(500);
const dauern = await zeilen.evaluateAll((l) => l.filter((z) => z.querySelectorAll('.bzp-zelle')[1].textContent.trim() === 'Mauerwerk EG').map((z) => z.querySelectorAll('.bzp-zelle')[2].textContent.trim()));
ok(dauern.length === 3 && dauern.every((d) => d === '7 T'), 'Dauer im Master → in beide Kopien: ' + dauern.join(', '));
// neue Zeile im Master (unter Mauerwerk EG) → in beide Kopien; dann gelöscht → auch dort weg
const mw2 = (await namen()).findIndex((x) => x === 'Mauerwerk EG');
await zeilen.nth(mw2).click(); await a.keyboard.press('Insert'); await a.keyboard.type('Ringanker'); await a.keyboard.press('Enter'); await a.waitForTimeout(300);
await a.getByRole('button', { name: 'In alle 2 Kopien übernehmen' }).click(); await a.waitForTimeout(500);
ok((await namen()).filter((x) => x === 'Ringanker').length === 3, 'neue Zeile im Master → in beide Kopien: ' + (await namen()).join(' | '));
const ra = (await namen()).findIndex((x) => x === 'Ringanker');
await zeilen.nth(ra).click(); await a.keyboard.press('Delete'); await a.waitForTimeout(300);
{ const d = a.getByRole('dialog', { name: 'Leistungen löschen' }); if (await d.count()) await d.getByRole('button', { name: 'Gesamtzeit verkürzen' }).click(); }
await a.getByRole('button', { name: 'In alle 2 Kopien übernehmen' }).click(); await a.waitForTimeout(500);
ok((await namen()).filter((x) => x === 'Ringanker').length === 0, 'im Master gelöscht → auch in den Kopien');
// in der letzten Kopie geändert (16.12.2026): „Überall übernehmen“ – in den Master und die andere Kopie
{ const alle = (await namen()).map((x, i) => [x, i]).filter(([x]) => x === 'Mauerwerk EG'), letzte = alle[alle.length - 1][1];
  await zeilen.nth(letzte).locator('.bzp-zelle').nth(2).dblclick(); await a.keyboard.press('Control+a'); await a.keyboard.type('9'); await a.keyboard.press('Enter');
  await a.getByRole('button', { name: 'Überall übernehmen (2)' }).click(); await a.waitForTimeout(500);
  const d = await zeilen.evaluateAll((l) => l.filter((z) => z.querySelectorAll('.bzp-zelle')[1].textContent.trim() === 'Mauerwerk EG').map((z) => z.querySelectorAll('.bzp-zelle')[2].textContent.trim()));
  ok(d.length === 3 && d.every((x) => x === '9 T'), 'Dauer in einer Kopie → überall: ' + d.join(', ')); }
await a.screenshot({ path: '/tmp/pruef/bzpwahl.png' });
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
