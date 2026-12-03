// Honorar (wie bisher): je Projekt die Aufträge; neu: Stufe Anfrage, nach HOAI, Zone III, alle Leistungsphasen; anrechenbare Kosten →
// Grundhonorar aus der Honorartafel, Phasen abwählen, erbracht eintragen, Nebenkosten, Hinweis beim Aufwand; Stufen mit „Weiter ›“.
// Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Honorar$/ }) }).count() === 1, 'Kachel „Honorar“');
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Honorar$/ }) }).click(); await a.waitForTimeout(800);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Auftrag/ }).first().click(); await a.waitForTimeout(500);
const neu = a.getByRole('dialog', { name: 'Auftrag anlegen' }); await neu.waitFor();
ok(await neu.getByLabel('Anfrage von').count() === 1 && await neu.getByLabel('Bindefrist').count() === 0 && await neu.getByLabel('Vertrag vom').count() === 0, 'Anlegen: Grundlagen und Anfrage – die späteren Stufen erst danach');
await neu.getByRole('textbox', { name: /^Auftrag/ }).first().fill('Neubau EFH LPh 1–9'); await neu.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(600);
const karte = a.locator('.platz-rechts .karte').first();
let au = (await S()).honorar_auftrag?.find((x) => x.werte.name === 'Neubau EFH LPh 1–9');
ok(au && au.werte.status === 'anfrage' && au.werte.art === 'hoai' && au.werte.zone === '3' && au.werte.nk_p === 5, 'neu: Anfrage, nach HOAI, Zone III, Nebenkosten 5 %');
const kosten = karte.getByLabel('Anrechenbare Kosten (€ netto)'); await kosten.fill('500000'); await kosten.press('Tab'); await a.waitForTimeout(500);

const r = karte.locator('.ho-rechnung');
ok(/Grundhonorar 62\.900,00 €/.test(await r.innerText()), 'Grundhonorar aus der Honorartafel (500.000 €, Zone III, Basis): 62.900 €');
ok(/Leistungsphasen \(100 %\)\s*62\.900,00 €/.test(await r.innerText()), 'alle Phasen: 100 %');
await r.getByRole('checkbox', { name: /LPh 9/ }).uncheck(); await a.waitForTimeout(400);
ok(/Leistungsphasen \(98 %\)\s*61\.642,00 €/.test(await r.innerText()), 'ohne LPh 9: 98 % = 61.642 €');
ok(/Nebenkosten 5 %\s*3\.082,10 €/.test(await r.innerText()) && /Honorar netto\s*64\.724,10 €/.test(await r.innerText()), 'Nebenkosten 5 % und netto');
const e1 = r.getByLabel('erbracht Grundlagenermittlung'); await e1.fill('100'); await e1.press('Tab'); await a.waitForTimeout(400);
ok(/erbracht \(für Abschläge\)\s*1\.258,00 €/.test(await r.innerText()), 'LPh 1 erbracht 100 % → 1.258 €');
// Stufen: Weiter › setzt die nächste und das Datum
await karte.getByRole('button', { name: 'Angebot erstellen ›' }).click(); await a.waitForTimeout(400);
await karte.getByRole('button', { name: 'Auftrag erhalten ›' }).click(); await a.waitForTimeout(400);
au = (await S()).honorar_auftrag.find((x) => x.werte.name === 'Neubau EFH LPh 1–9');
ok(au.werte.status === 'beauftragt' && /^\d{4}-\d{2}-\d{2}$/.test(String(au.werte.auftrag_datum)), 'Weiter ›: beauftragt, mit Datum');
// Rückgängig
await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(400);
ok((await S()).honorar_auftrag.find((x) => x.werte.name === 'Neubau EFH LPh 1–9').werte.status === 'angebot', 'Rückgängig: wieder Angebot');
await karte.locator('.ho-rechnung').scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/honorar.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
