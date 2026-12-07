// Gebäudemodell ohne Gebäude (07.12.2026): „Von Hand anlegen“ fragt nur Bezeichnung und Gebäudeart – Größe und Bauweise fragt der
// Assistent („Mit dem Assistenten …“); vorher sahen beide Fenster gleich aus. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const pid = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { nummer: 'H-1', name: 'Handprojekt' } }] } });
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Handprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(1200);
if (await a.getByRole('button', { name: /anlegen …$/ }).count() && !(await a.getByRole('button', { name: 'Von Hand anlegen' }).count())) {   // erst die Version
  await a.getByRole('button', { name: /anlegen …$/ }).first().click(); const dv = a.getByRole('dialog'); await dv.getByLabel('Name der Version').fill('Start'); await dv.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(1000); }
await a.getByRole('button', { name: 'Von Hand anlegen' }).click();
const d = a.getByRole('dialog').last(); await d.waitFor();
const hand = await d.locator('.feld > label').allInnerTexts();
ok(hand.length === 2 && /Bezeichnung/.test(hand[0]) && /Gebäudeart/.test(hand[1]), 'Von Hand: nur Bezeichnung und Gebäudeart – ' + hand.join(' · '));
await d.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
await a.getByRole('button', { name: 'Mit dem Assistenten …' }).click();
const as = a.getByRole('dialog', { name: /Assistent/ }); await as.waitFor();
ok(await as.locator('.feld > label').count() > 4 && /Vorschau/.test(await as.innerText()), 'Assistent: die Fragen zur Schätzung, mit Vorschau');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
