import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1400, height: 880 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
const Z = 'tbody tr:not([aria-hidden])';
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Adressen$/ }) }).click();
await a.getByText(/50\d\d Kontakte/).waitFor();
const gesamt = Number((await a.locator('.zaehler').innerText()).split(' ')[0]);
// Links wie im bisherigen Bauportal: Kontakte nach Art, Gewerke mit Suche, Ämter – mit Anzahl
const links = a.locator('.platz-links');
const oeffne = async (L, t) => { const k = L.locator('.abschnitt-kopf', { hasText: t }); if (await k.count() && await k.first().getAttribute('aria-expanded') === 'false') await k.first().click(); };
await oeffne(links, 'Art');
await links.getByRole('button', { name: /^Behörden/ }).click();
await a.getByText(`1 von ${gesamt}`).waitFor();
ok(true, 'links: Klick auf „Behörden“ filtert die Tabelle');
await links.getByRole('button', { name: /^Alle/ }).first().click();   // Art wieder alle – sonst Behörde UND Dachdecker
await links.getByLabel('Filter hinzufügen').fill('dachd'); await links.getByRole('listbox', { name: 'Vorschläge' }).waitFor();   // „Filter hinzufügen“
await links.getByLabel('Filter hinzufügen').press('ArrowDown'); await links.getByLabel('Filter hinzufügen').press('Enter');
ok(/^50\d von/.test(await a.locator('.zaehler').innerText()), 'links: Gewerk gesucht und gewählt – ' + await a.locator('.zaehler').innerText());
await a.screenshot({ path: '/tmp/pruef/r-1.png' });
await a.locator('.filterkasten').getByRole('button', { name: /entfernen/ }).first().click();
ok(await a.locator('.zaehler').innerText() === `${gesamt} Kontakte`, 'links: ✕ am Filterkasten hebt den Filter auf');
// unvollständig getippt + Enter: wird als „enthält …“ übernommen (27.11.2026)
await links.getByLabel('Filter hinzufügen').click(); await a.keyboard.type('dachd'); await a.waitForTimeout(300);
console.log('     Vorschläge offen: ' + await links.getByRole('listbox', { name: 'Vorschläge' }).count());
await links.getByLabel('Filter hinzufügen').press('Enter'); await a.waitForTimeout(300);
ok(/^\d+ von/.test(await a.locator('.zaehler').innerText()) && await a.locator('.filterkasten').count() > 0, 'Enter ohne Vorschlag: „dachd“ als enthält-Filter – ' + await a.locator('.zaehler').innerText());
await a.locator('.filterkasten').getByRole('button', { name: /entfernen/ }).first().click();
// Plätze ausblenden
const mitte = async () => (await a.locator('.platz-mitte').boundingBox()).width;
const b0 = await mitte();
await a.locator('.platz-links').getByRole('button', { name: 'Lösen – blendet sich aus' }).click(); await a.waitForTimeout(300);
const b1 = await mitte();
ok(b1 > b0 + 150, `Baum ausgeblendet: Mitte wird breiter (${b0} -> ${b1})`);
await a.locator(Z).nth(3).click();
const b2 = await mitte();
await a.locator('.platz-rechts .karte input').first().waitFor();
ok(Math.abs(b2 - b1) < 5 && await a.locator('.platz-rechts .karte input').count() > 0, 'Details erscheinen rechts – der Platz rechts war schon da (Hinweis), nichts springt');
await a.locator('.platz-rechts').getByRole('button', { name: 'Lösen – blendet sich aus' }).click();
ok(await mitte() > b2 + 300, 'Details zugeklappt: Mitte bekommt den Platz');
await a.reload(); await a.getByText(/50\d\d Kontakte/).waitFor();
ok(await a.locator('.platz-links').count() === 0 && await a.locator('.schiene.links').count() === 1, 'Zugeklappter Baum bleibt nach Neuladen zugeklappt – links die Leiste mit den Symbolen');
await a.mouse.move(700, 500); await a.locator('.platz-links.schwebend').waitFor({ state: 'detached' }).catch(() => {}); { const r = await a.locator('.schiene.links .schiene-knopf, .schiene.links .schiene-senk').last().boundingBox(); await a.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 3 }); }
await a.locator('.platz-links.schwebend').waitFor(); ok(true, 'Heftzwecke gelöst: Maus auf die Leiste links blendet den Bereich ein');
await a.locator('.platz-links.schwebend').getByRole('button', { name: 'Anheften' }).click();
await a.mouse.move(700, 500); ok(await a.locator('.platz-links:not(.schwebend)').count() === 1, 'Anheften: links bleibt stehen');
await a.locator(Z).nth(3).click();
ok(await a.locator('.karte:not(.karte-hinweis)').count() === 0 && await a.locator('.schiene.rechts .schiene-senk').count() === 1, 'zugeklappte Details bleiben beim Zeilenwechsel …');
await a.locator(Z).nth(4).click(); await a.keyboard.press('Enter');
await a.locator('.karte:not(.karte-hinweis)').waitFor();
ok(true, '… und Enter öffnet sie');
// Details als bewegliches Fenster lösen und wieder andocken (wie bisher abdocken)
await a.locator('.platz-rechts').getByRole('button', { name: 'Als bewegliches Fenster lösen' }).first().click(); await a.waitForTimeout(300);
ok(await a.locator('.schwebefenster .karte').count() === 1 && await a.locator('.platz-rechts:not(.schwebend)').count() === 0, 'Details als bewegliches Fenster: rechts frei, Karte schwebt');
{ const k = await a.evaluate(() => Object.keys(localStorage).filter((x) => /rechts_frei/.test(x)));
  ok(k.length === 1 && /^bp_rahmen_[a-z0-9]+_rechts_frei$/.test(k[0]), `gelöst wird je App gemerkt, nicht für alle (${k.join(', ')})`); }
await a.locator('.schwebefenster').getByRole('button', { name: 'Wieder rechts andocken' }).first().click(); await a.waitForTimeout(300);
ok(await a.locator('.schwebefenster').count() === 0, 'wieder rechts angedockt');
await a.screenshot({ path: '/tmp/pruef/r-2.png' });
// Menüleiste mit Reitern
await (async () => { await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); })();
await a.getByRole('tab', { name: 'Rollen & Rechte' }).click();
await a.locator('table.rechte').waitFor();
await a.getByRole('tab', { name: 'Benutzer' }).click();
ok(await a.locator(Z).count() >= 1, 'Verwaltung: Benutzer über die Gliederung links (Abschnitte statt Baum nach Rolle)');
await (async () => { await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.getByRole('tab', { name: 'Projekte', exact: true }).click(); })();
await a.waitForTimeout(1500); await a.screenshot({ path: '/tmp/pruef/r-3.png' }); await a.locator('.platz-mitte ' + Z).first().waitFor();
await a.screenshot({ path: '/tmp/pruef/r-3.png' });
// Handy
const h = await (await br.newContext({ viewport: { width: 390, height: 800 }, storageState: await c.storageState() })).newPage();
h.on('pageerror', (e) => fehler.push('JS(Handy): ' + e.message));
await h.goto(B); await h.locator('.kachel', { has: h.locator('strong', { hasText: /^Adressen$/ }) }).click();
await h.locator('.kachelliste-eintrag').first().waitFor(); ok(true, 'Handy: Adressen zuerst als Kacheln');
ok(await h.getByRole('button', { name: 'Tabelle', exact: true }).count() === 0, 'Handy: nur Karten, keine Tabelle');
ok(!(await h.locator('.platz-links').isVisible()), 'Handy: Baum zunächst nicht im Weg');
await h.getByRole('button', { name: 'Weitere Befehle' }).click(); await h.getByRole('menuitem', { name: 'Gliederung' }).click();   // am Handy in „⋯“
await oeffne(h.locator('.platz-links'), 'Art'); await h.locator('.platz-links').getByRole('button', { name: /^Behörden/ }).click();
await h.getByText(/^1 von/).waitFor({ state: 'attached' });
ok(await h.locator('.kachelliste-eintrag').count() === 1, 'Handy: Baum als eigener Schritt, danach die gefilterte Liste');
await h.locator('.kachelliste-eintrag').first().click();
await h.locator('.karte').getByLabel('Telefon').waitFor();
await h.screenshot({ path: '/tmp/pruef/r-4.png' });
console.log(fehler.length ? 'Fehler:\n' + fehler.join('\n') : 'keine JavaScript-Fehler');
if (fehler.length) process.exitCode = 1;
await br.close();
