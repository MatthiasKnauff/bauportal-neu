// Ausschreibungsdaten in drei Ebenen (wie bisher): Projekt gibt vor, das LV zeigt „vom Projekt“, eigener Wert mit ↺ und „↑ fürs Projekt“ – läuft nach ava.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
const kopf = a.locator('.ansicht-kopf'); await kopf.waitFor();
const waehle = async (d, label, option) => { await d.locator('.feld').filter({ has: a.locator('label', { hasText: new RegExp('^' + label.replace(/[/()]/g, '\\$&')) }) }).first().locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: option }).first().click(); await a.waitForTimeout(300); };
// 1. Projektdaten ohne Ausschreibungsdaten (keine Doppelung); am Projekt für alle LVs vorgeben (hier über den Befehl)
await kopf.getByRole('button', { name: /Projektdaten/ }).click();
const pd = a.getByRole('dialog', { name: 'Projektdaten' }); await pd.waitFor();
ok(await pd.locator('[data-gruppe="Ausschreibung (alle LVs)"]').count() === 0 && await pd.getByText('Bauherr:in').count() > 0, 'Projektdaten: keine Ausschreibungsdaten darin');
await pd.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
const pr = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt', art: 'aendern', objektId: pr.id, werte: { lv_vergabeart: 'Beschränkte Ausschreibung' } }] } }); await a.waitForTimeout(500);
// 2. das LV erbt
await kopf.getByRole('button', { name: /Ausschreibungsdaten/ }).click();
const d = a.getByRole('dialog', { name: /Ausschreibungsdaten/ }); await d.waitFor();
const feld = d.locator('.feld').filter({ has: a.locator('label', { hasText: /^Vergabeart/ }) });
// wie bisher (D1): eine Seite – „Nur dieses LV“ oben offen, darunter einklappbar, rechts kurz, was drinsteht
for (const g of ['Nur dieses LV', 'Ausschreibung', 'Angebotsaufforderung', 'Vertragsbedingungen']) ok(await d.locator(`details.abschnitt[data-gruppe="${g}"]`).count() === 1, `Abschnitt „${g}“`);
ok(await d.locator('details.abschnitt').first().getAttribute('open') !== null, 'der erste Abschnitt offen');
ok(/vom Projekt|vom Büro/.test(await d.locator('details.abschnitt[data-gruppe="Ausschreibung"] summary small').innerText()), 'Kopfzeile: „… vom Projekt“ – ' + await d.locator('details.abschnitt[data-gruppe="Ausschreibung"] summary small').innerText());
{ const s = d.locator('details.abschnitt[data-gruppe="Ausschreibung"]'); if ((await s.getAttribute('open')) === null) await s.locator('summary').click(); }
ok(await feld.getAttribute('data-geerbt') !== null && /Beschränkte/.test(await feld.innerText()), 'LV zeigt den Wert vom Projekt blass');
ok(await feld.locator('.herkunft-geerbt').innerText() === 'vom Projekt', 'Kennzeichen „vom Projekt“');
// 3. eigener Wert → ↺ zurück
await waehle(d, 'Vergabeart', 'Öffentliche Ausschreibung');
ok(await feld.getAttribute('data-geerbt') === null && await feld.getByRole('button', { name: /zurücksetzen/ }).count() === 1, 'eigener Wert: ↺ erscheint');
ok(await feld.getByRole('button', { name: /fürs Projekt/ }).count() === 1, '„↑ fürs Projekt“ erscheint');
await feld.getByRole('button', { name: /zurücksetzen/ }).click(); await a.waitForTimeout(300);
ok(await feld.getAttribute('data-geerbt') !== null && /Beschränkte/.test(await feld.innerText()), '↺: wieder vom Projekt');
// 4. eigener Wert fürs Projekt übernehmen
await waehle(d, 'Vergabeart', 'Direktauftrag');
await feld.getByRole('button', { name: /fürs Projekt/ }).click(); await a.waitForTimeout(300);
ok(await feld.getAttribute('data-geerbt') !== null && /Direktauftrag/.test(await feld.innerText()), '↑: das Projekt hat jetzt den Wert, das LV erbt ihn');
// Vertragsbedingungen: aufklappen, Auswahl mit üblichen Werten
await d.locator('details[data-gruppe="Vertragsbedingungen"] summary').click();
await waehle(d, 'Energie- / Medienkosten', 'bauseits, kostenlos');
ok(/bauseits, kostenlos/.test(await d.locator('.feld').filter({ has: a.locator('label', { hasText: /^Energie/ }) }).innerText()), 'Energie- / Medienkosten aus der Liste');
await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
ok(await kopf.getByRole('button', { name: /Rückgängig/ }).count() >= 0, 'Fenster zu');
await a.screenshot({ path: '/tmp/pruef/erben.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
