// Neu: ähnliche vorhandene Einträge beim Tippen melden, „Öffnen“ und „Ergänzen“ statt eines doppelten Eintrags (Wunsch 04.12.2026).
// Am Beispiel Adressen (der Baustein NeuFenster gilt für alle Objekte). Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.waitForTimeout(800);
const kontakte = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.kontakt.filter((x) => !x.geloescht);
const vorher = (await kontakte()).length;
const neu = async () => { await a.locator('.menueleiste').getByRole('button', { name: /^Kontakt$/ }).click(); const d = a.getByRole('dialog', { name: /Kontakt anlegen/ }); await d.waitFor(); return d; };
let d = await neu();
ok(await d.locator('.neu-aehnlich').count() === 0, 'leer: kein Hinweis');
const t0 = Date.now(); await d.getByLabel('Firma / Name').fill('muster rohbau'); await d.locator('.neu-aehnlich').waitFor();
ok(/Muster Rohbau GmbH/.test(await d.locator('.neu-aehnlich').innerText()) && /gleicher Name/.test(await d.locator('.neu-aehnlich').innerText()), `Hinweis beim Tippen: „Muster Rohbau GmbH“, gleicher Name (${Date.now() - t0} ms)`);
await d.getByLabel('Mobil').first().fill('0171 2223334'); 
await d.locator('.neu-aehnlich li', { hasText: 'Muster Rohbau GmbH' }).getByRole('button', { name: 'Ergänzen' }).click(); await a.waitForTimeout(600);
let K = await kontakte();
ok(K.length === vorher && K.find((x) => x.werte.name === 'Muster Rohbau GmbH')?.werte.mobil === '0171 2223334', 'Ergänzen: Mobil beim vorhandenen, kein neuer Kontakt');
const pop = a.getByRole('dialog', { name: /Kontakt: Muster Rohbau GmbH/ });
ok(await a.getByRole('dialog', { name: /Kontakt anlegen/ }).count() === 0 && await pop.count() === 1 && /0171 2223334/.test(await pop.locator('input').evaluateAll((l) => l.map((i) => i.value).join(' '))), 'Ergänzen: Anlegen zu, der vorhandene im Popup');
await pop.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
d = await neu();
await d.getByLabel('Firma / Name').fill('Dachdekerei Beispiel'); await d.locator('.neu-aehnlich').waitFor();
ok(/ähnlicher Name/.test(await d.locator('.neu-aehnlich').innerText()), 'Tippfehler: ähnlicher Name');
await d.locator('.neu-aehnlich').getByRole('button', { name: 'Öffnen' }).first().click(); await a.waitForTimeout(500);
ok((await kontakte()).length === vorher && await a.getByRole('dialog', { name: /Kontakt anlegen/ }).count() === 0 && await a.getByRole('dialog', { name: /Kontakt: Dachdeckerei Beispiel/ }).count() === 1, 'Öffnen: kein neuer Kontakt, der vorhandene im Popup');
await a.getByRole('dialog', { name: /Kontakt: Dachdeckerei Beispiel/ }).getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
d = await neu();
// schon nach dem ersten Wort, als Blase direkt an der Eingabe (schiebt nichts)
const unter = async () => (await d.getByRole('button', { name: 'Anlegen' }).boundingBox()).y;
const y0 = await unter();
await d.getByLabel('Firma / Name').fill('Rohbau'); await d.locator('.neu-aehnlich').waitFor();
ok(/Muster Rohbau GmbH/.test(await d.locator('.neu-aehnlich').innerText()) && /gleiches Wort im Namen/.test(await d.locator('.neu-aehnlich').innerText()), 'erstes Wort: „Rohbau“ findet „Muster Rohbau GmbH“');
const anBlase = await d.locator('.feld', { has: a.getByLabel('Firma / Name') }).locator('.feld-blase .neu-aehnlich').count(), y1 = await unter();
ok(anBlase === 1 && y1 === y0, `als Blase an der Eingabe, nichts verschoben (Blase ${anBlase}, Knopf ${y0} → ${y1})`);
await d.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
if (await a.getByRole('alertdialog').count()) { await a.getByRole('alertdialog').getByRole('button', { name: 'Verwerfen' }).click(); await a.waitForTimeout(300); }
d = await neu();
await d.getByLabel('Firma / Name').fill('Elektro Neu GmbH'); await a.waitForTimeout(300);
ok(await d.locator('.neu-aehnlich').count() === 0, 'anderer Name: kein Hinweis');
await d.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(500);
ok((await kontakte()).length === vorher + 1, 'Anlegen geht wie immer');
// Abbrechen nach Eingabe fragt nach (der Neu-Dialog merkte Änderungen nicht – der Store schrieb in die Startwerte)
d = await neu(); await d.getByLabel('Firma / Name').fill('Wird verworfen'); await d.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
ok(await a.getByRole('alertdialog', { name: 'Änderungen verwerfen?' }).count() === 1, 'Abbrechen nach Eingabe: Rückfrage');
await a.getByRole('alertdialog').getByRole('button', { name: 'Verwerfen' }).click(); await a.waitForTimeout(300);
ok(await a.getByRole('dialog').count() === 0, 'Verwerfen schließt');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
