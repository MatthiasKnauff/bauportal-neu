// Türliste wie in Excel: markieren, Strg+D, Kopieren/Einfügen (auch neue Zeilen), Ausfüllkästchen mit Reihe, Kontextmenü, Entf – nach tueren.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const c = await br.newContext({ viewport: { width: 1568, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }); const a = await c.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(500);
await a.getByRole('tab', { name: /^Übersicht/ }).click(); await a.waitForTimeout(300);
const zeilen = a.locator('.platz-mitte tbody tr:not([aria-hidden])');
const spalte = async (titel) => (await a.locator('.platz-mitte thead tr:not(.gruppenkopf):not(.filterzeile) th').allInnerTexts()).findIndex((t) => t.trim().replace(/[▲▼]/, '').trim() === titel);
const zelle = async (r, titel) => zeilen.nth(r).locator('td').nth(await spalte(titel));
const text = async (r, titel) => (await (await zelle(r, titel)).innerText()).trim();
ok(await a.locator('.gruppenkopf th', { hasText: 'Lage' }).count() === 1 && await a.locator('.nummer-zelle').first().count() === 1, 'Gruppen über den Spalten, Zeilennummern');
// Raum in Zeile 1 eintippen, dann Strg+D über drei Zeilen
const raum = async (r) => zelle(r, 'Raum');
await (await raum(0)).click(); await a.keyboard.type('Flur'); await a.keyboard.press('Enter'); await a.waitForTimeout(200);
ok(await text(0, 'Raum') === 'Flur', 'getippt: Raum Flur');
await (await raum(0)).click(); await (await raum(2)).click({ modifiers: ['Shift'] }); await a.keyboard.press('Control+d'); await a.waitForTimeout(300);
ok(await text(1, 'Raum') === 'Flur' && await text(2, 'Raum') === 'Flur', 'Strg+D füllt nach unten');
await a.keyboard.press('Control+z'); await a.waitForTimeout(300);
ok(await text(1, 'Raum') === '' && await text(0, 'Raum') === 'Flur', 'ein Rückgängig nimmt das Ausfüllen ganz zurück');
// Einfügen aus Excel: zwei Zeilen × zwei Spalten (Raum, Art) ab Zeile 2
await (await raum(1)).click();
await a.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'Bad\tHaustür\nKüche\tInnentür'); document.querySelector('.tabelle-rollen').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); }); await a.waitForTimeout(300);
ok(await text(1, 'Raum') === 'Bad' && await text(1, 'Art') === 'Haustür' && await text(2, 'Raum') === 'Küche', 'aus Excel eingefügt (2 × 2)');
const vorher = await zeilen.count();
await (await raum(vorher - 1)).click();
await a.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', 'WC\nAbstell'); document.querySelector('.tabelle-rollen').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true })); }); await a.waitForTimeout(400);
ok(await zeilen.count() === vorher + 1, 'Einfügen über das Ende hinaus legt eine Zeile an');
// Ausfüllkästchen: Nr. von Zeile 1 über zwei Zeilen ziehen → zählt hoch
const nr0 = await zelle(1, 'Nr.'); await nr0.click(); const griff = a.locator('.fuellgriff'); const g = await griff.boundingBox(); const ziel = await (await zelle(3, 'Nr.')).boundingBox();
await a.mouse.move(g.x + 3, g.y + 3); await a.mouse.down(); await a.mouse.move(ziel.x + 10, ziel.y + ziel.height / 2, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(300);
const n0 = await text(1, 'Nr.'), n2 = await text(3, 'Nr.');
ok(/\d$/.test(n0) && n2 === n0.replace(/(\d+)$/, (x) => String(Number(x) + 2).padStart(x.length, '0')), `Ausfüllkästchen zählt hoch: ${n0} → ${n2}`);
// Kontextmenü
await (await raum(0)).click(); await (await raum(0)).click({ button: 'right' }); await a.waitForTimeout(200);
const punkte = await a.locator('.kontextmenue [role="menuitem"]').allInnerTexts();
ok(punkte.length <= 9 && ['Ausschneiden', 'Kopieren', 'Einfügen', 'Nach unten ausfüllen', 'Inhalte löschen', 'Zeile einfügen', 'Zeile duplizieren', 'Zeile löschen'].every((t) => punkte.some((x) => x.startsWith(t))), 'Kontextmenü wie in Excel: ' + punkte.join(' | '));
await a.locator('.kontextmenue').getByRole('menuitem', { name: /^Inhalte löschen/ }).click(); await a.waitForTimeout(300);
ok(await text(0, 'Raum') === '', 'Inhalte löschen');
// Import (Excel/CSV) mit Spaltenzuordnung
const z0 = await zeilen.count();
const [fc] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Import' }).click()]);
await fc.setFiles('/tmp/pruef/tueren-import.csv');
const id = a.getByRole('dialog', { name: /einlesen/ }); await id.waitFor();
ok(/T30/.test(await id.innerText()) && /Lager/.test(await id.innerText()), 'Import: Spalten erkannt, Vorschau zeigt die Werte');
await id.getByRole('button', { name: /^Einlesen \(2\)/ }).click(); await a.waitForTimeout(400);
ok(await zeilen.count() === z0 + 2, 'Import: zwei Zeilen angelegt');
// Export („Excel“) und leere Vorlage (Wunsch 09.12.2026): „Import“ ordnet die Spalten beider Dateien von selbst zu
// (Dateinamen prüft der Ablauf nicht: der Testbrowser speichert Namen mit Umlaut als „download“)
{ const ml = a.getByRole('toolbar', { name: 'Menüleiste' });
  const zuordnung = async (pfad) => { const [f2] = await Promise.all([a.waitForEvent('filechooser'), ml.getByRole('button', { name: 'Import' }).click()]); await f2.setFiles(pfad);
    const d2 = a.getByRole('dialog', { name: /einlesen/ }); await d2.waitFor(); const zu = await d2.locator('.auswahlliste-knopf').allInnerTexts();
    await d2.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(200); const fr = a.getByRole('dialog').last(); if (await fr.getByRole('button', { name: /Verwerfen|^Ja/ }).count()) await fr.getByRole('button', { name: /Verwerfen|^Ja/ }).first().click(); await a.waitForTimeout(300);
    return { n: zu.length, leer: zu.filter((t) => /nicht einlesen/.test(t)).length }; };
  const [dl] = await Promise.all([a.waitForEvent('download'), ml.getByRole('button', { name: 'Excel', exact: true }).click()]);
  const pfad = '/tmp/pruef/tuerliste-export.xlsx'; await dl.saveAs(pfad);
  ok(readFileSync(pfad).subarray(0, 2).toString() === 'PK', 'Excel: die Liste als .xlsx');
  const [dv] = await Promise.all([a.waitForEvent('download'), ml.getByRole('button', { name: 'Leere Vorlage' }).click()]);
  const pv = '/tmp/pruef/tuerliste-vorlage.xlsx'; await dv.saveAs(pv);
  ok(readFileSync(pv).subarray(0, 2).toString() === 'PK' && readFileSync(pv).length < readFileSync(pfad).length, 'leere Vorlage: .xlsx ohne Zeilen');
  const e = await zuordnung(pfad); ok(e.n > 3 && !e.leer, `exportierte Liste: ${e.n} Spalten von selbst zugeordnet` + (e.leer ? ` – ${e.leer} nicht` : ''));
  const v = await zuordnung(pv); ok(v.n > 10 && !v.leer, `leere Vorlage: alle ${v.n} Spalten von selbst zugeordnet` + (v.leer ? ` – ${v.leer} nicht` : '')); }
// Prüfen: Knopf zählt die Warnungen, das Fenster nennt sie je Zeile
const pk = a.getByRole('button', { name: /Prüfen|prüfen$/ }); await pk.click(); const pd = a.getByRole('dialog', { name: /Plausibilität/ }); await pd.waitFor();
ok(/Breite oder Höhe fehlt/.test(await pd.innerText()), 'Prüfen: fehlende Maße als Warnung');
await pd.getByRole('button', { name: 'Schließen' }).last().click();
await a.screenshot({ path: '/tmp/pruef/tuerexcel.png' });
console.log(fehler.length ? fehler.join('\n') : 'keine Skriptfehler'); if (fehler.length) process.exitCode = 1;
await br.close();
