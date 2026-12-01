// Wiki (wie bisher): „?“ → „Erkenntnis fürs Wiki“ aus jeder App – Eintrag mit Titel aus dem Text, Projekt und Herkunft; in der App
// Wiki nach Kapiteln, „zu prüfen“ bis zur fachlichen Prüfung; ändert sich der Text, ist er wieder zu prüfen. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click(); await a.waitForTimeout(500);
// 1. aus dem Bautagebuch festhalten
await a.getByRole('button', { name: 'Hilfe und Änderungen' }).click();
await a.getByRole('menuitem', { name: /Erkenntnis fürs Wiki/ }).click();
const d = a.getByRole('dialog', { name: 'Erkenntnis fürs Wiki' }); await d.waitFor();
await d.getByLabel('Was haben wir gelernt?').fill('Bodentiefe Fenster brauchen eine Abdichtung bis 15 cm über Gelände. Sonst läuft bei Starkregen Wasser in den Estrich.');
await d.getByRole('button', { name: 'OK' }).click(); await d.waitFor({ state: 'detached' }); await a.waitForTimeout(600);
const e = ((await S()).wiki_eintrag ?? []).filter((x) => !x.geloescht);
const pr = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
ok(e.length === 1 && e[0].werte.titel === 'Bodentiefe Fenster brauchen eine Abdichtung bis 15 cm über Gelände.' && e[0].werte.quelle === 'Bautagebuch' && e[0].werte.projekte === pr.id && e[0].werte.von,
  'Erkenntnis festgehalten: Titel aus dem ersten Satz, Herkunft Bautagebuch, Projekt, von mir');
// 2. in der App Wiki: „zu prüfen“
await a.getByTitle('Zur Startseite').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Wiki$/ }) }).click(); await a.waitForTimeout(800);
const zeile = a.locator('tr', { hasText: 'Bodentiefe Fenster' }).first();
ok(/zu prüfen/.test(await zeile.innerText()), 'in der Liste: „zu prüfen“ vor dem Titel');
await zeile.click(); await a.waitForTimeout(400);
const k = a.locator('.platz-rechts');
ok(/Zu prüfen/.test(await k.innerText()), 'in der Karte: zu prüfen');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'wiki_eintrag', art: 'aendern', objektId: e[0].id, werte: { kapitel: 'Abdichtung' } }] } }); await a.waitForTimeout(500);
await k.getByRole('button', { name: 'Fachlich geprüft – ins Wiki' }).click(); await a.waitForTimeout(600);
ok(((await S()).wiki_pruefung ?? []).filter((x) => !x.geloescht && x.werte.eintrag === e[0].id).length === 1 && /Geprüft von/.test(await k.innerText()) && !/zu prüfen/.test(await zeile.innerText()), 'geprüft: Prüfung angelegt, Marke weg');
ok(await a.locator('.platz-links').getByText('Abdichtung').count() > 0, 'links nach Kapiteln');
// 3. Text ändern → wieder zu prüfen; Kapitel ändern ändert nichts
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'wiki_eintrag', art: 'aendern', objektId: e[0].id, werte: { kapitel: 'Fenster & Türen' } }] } }); await a.waitForTimeout(500);
ok(/Geprüft von/.test(await k.innerText()), 'Kapitel geändert: bleibt geprüft');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'wiki_eintrag', art: 'aendern', objektId: e[0].id, werte: { text: 'Bodentiefe Fenster: Abdichtung 15 cm über Gelände, sonst Wasser im Estrich.' } }] } }); await a.waitForTimeout(500);
ok(/Wieder zu prüfen/.test(await k.innerText()), 'Text geändert: wieder zu prüfen');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
