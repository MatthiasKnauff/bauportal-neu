// Bautagebuch auf dem Stand des bisherigen (02.12.2026): Suche über alle Projekte, Kontakte als eigene Ansicht (die des Projekts zuerst –
// Beteiligte und wer in den Berichten vorkommt – mit Filter, Excel und Drucken), Frist mit Uhrzeit. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, art: 'anlegen', objektId: crypto.randomUUID(), ...x })) } });
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const pr = S.projekt.find((p) => /Musterprojekt/.test(p.werte.name)), p2 = crypto.randomUUID();
const b1 = crypto.randomUUID(), b2 = crypto.randomUUID(), fa = crypto.randomUUID(), e1 = crypto.randomUUID();
await bef([{ objekt: 'projekt', objektId: p2, werte: { name: 'Halle Steele', nummer: 'A777' } }]);
await bef([{ objekt: 'kontakt', objektId: fa, werte: { name: 'Fliesen Häser GmbH', art: 'firma', gewerk: 'Fliesen' } },
  { objekt: 'tagesbericht', objektId: b1, werte: { projekt: pr.id, nummer: 41, datum: '2026-11-20' } },
  { objekt: 'tagesbericht', objektId: b2, werte: { projekt: p2, nummer: 2, datum: '2026-11-25' } }]);
await bef([{ objekt: 'bericht_eintrag', objektId: e1, werte: { projekt: pr.id, bericht: b1, art: 'mangel', text: 'Fugenriss im Bad OG', firma: fa } },
  { objekt: 'bericht_eintrag', werte: { projekt: p2, bericht: b2, art: 'weisung', text: 'Fugenriss im Lager verpressen' } },
  { objekt: 'bericht_eintrag', werte: { projekt: pr.id, bericht: b1, art: 'anwesend', firma: fa, personen: 2 } }]);
// Suche über alle Projekte
await a.goto(B + '/?app=bautagebuch&ansicht=suche'); await a.waitForTimeout(1200);
await a.getByLabel('Bautagebuch durchsuchen').fill('fugenriss'); await a.waitForTimeout(400);
const funde = async () => (await a.locator('.bt-fund').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
let F = await funde();
ok(F.length === 2 && F.some((t) => /Halle Steele/.test(t)) && F.some((t) => /Musterprojekt/.test(t)), `über alle Projekte: Mangel und Weisung (${F.length})`);
ok(await a.locator('.bt-fund mark').first().innerText() === 'Fugenriss', 'Fundstelle markiert');
await a.getByLabel('Bautagebuch durchsuchen').fill('haeser'); await a.waitForTimeout(300);
F = await funde();
ok(F.some((t) => /^Kontakt/.test(t)) && F.some((t) => /^Mangel/.test(t)), 'Umlaut locker: „haeser“ findet Firma im Mangel und den Kontakt');
// nur ein Projekt
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Halle Steele/ }).click(); await a.waitForTimeout(400);
await a.getByRole('radio', { name: /^Nur / }).click(); await a.getByLabel('Bautagebuch durchsuchen').fill('fugenriss'); await a.waitForTimeout(300);
F = await funde();
ok(F.length === 1 && /Halle Steele/.test(F[0]), 'Nur dieses Projekt: ein Fund');
await a.getByRole('radio', { name: 'Alle Projekte' }).click(); await a.waitForTimeout(300);
// Klick öffnet den Bericht im richtigen Projekt
await a.locator('.bt-fund', { hasText: 'Bad OG' }).click(); await a.waitForTimeout(1500);
ok(/Musterprojekt/.test(await a.locator('.projektwahl-knopf').innerText()) && /41/.test(await a.locator('.platz-mitte').innerText()), 'Klick: Bericht Nr. 41 im Musterprojekt geöffnet');
// Kontakte: eigene Ansicht im Bautagebuch (wie bisher), zuerst die des Projekts
await a.goto(B + '/?app=bautagebuch&ansicht=kontakte'); await a.waitForTimeout(1500);
const links = a.locator('.platz-links');
ok(await a.getByRole('tab', { name: 'Kontakte', exact: true }).getAttribute('aria-selected') === 'true' && /Kontakte .*Musterprojekt/.test(await links.innerText()), 'Kontakte im Bautagebuch – Abschnitt „Kontakte <Projekt>“ links');
const zeilen = await a.locator('.platz-mitte tbody tr:not([aria-hidden])').allInnerTexts();
ok(zeilen.some((t) => /Fliesen Häser/.test(t)), 'Firma aus den Anwesenden zählt zum Projekt (wie bisher), ohne Beteiligte zu sein');
const menue = a.getByRole('toolbar', { name: 'Menüleiste' });
ok(await menue.getByRole('button', { name: 'Excel' }).count() + await menue.getByRole('button', { name: /Excel|Export/ }).count() > 0 && await menue.getByRole('button', { name: 'Drucken' }).count() === 1, 'Excel und Drucken in der Menüleiste');
// Frist mit Uhrzeit: Feld am Mangel, Erinnerung trägt sie
const ich = (await snap()).benutzer.find((b) => b.werte.anmeldename === 'mk');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'aendern', objektId: ich.id, werte: { email: 'mk@buero.example' } }] } });
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'bericht_eintrag', art: 'aendern', objektId: e1, werte: { frist: '2026-12-20', frist_uhrzeit: '10:30' } }] } });
await a.waitForTimeout(500);
S = await snap();
const n = S.nachricht.find((x) => !x.geloescht && x.werte.quelle === `bericht_eintrag|${e1}`);
ok(n && n.werte.uhrzeit === '10:30' && /um 10:30 Uhr/.test(n.werte.text), 'Erinnerung zur Frist mit Uhrzeit: geht um 10:30 Uhr');
await a.goto(B + '/?app=bautagebuch&ansicht=maengel'); await a.waitForTimeout(1200);
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(600);
await a.locator('.platz-mitte tbody tr', { hasText: 'Nr. 41' }).click({ timeout: 5000 }).catch(async () => { await a.screenshot({ path: '/tmp/pruef/btsuche-m.png' }); console.log((await a.locator('.platz-mitte').innerText()).slice(0, 300)); }); await a.waitForTimeout(500);
ok(/um \(Uhrzeit\)/.test(await a.locator('.platz-rechts').innerText()), 'Karte des Mangels: Frist mit Uhrzeit');
await a.screenshot({ path: '/tmp/pruef/btsuche.png' });
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
