// Gebäudemodell ohne Gebäude (20.12.2026): nur zwei Wege – Plan einlesen oder Assistent; „Von Hand anlegen“ und „Neu“ gibt es nicht mehr.
// Ohne Größe legt der Assistent nur das Gebäude an (statt abzubrechen) – so lässt sich weiter alles selbst eintragen. Läuft nach f2.mjs.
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
ok(!(await a.getByRole('button', { name: 'Von Hand anlegen' }).count()), 'kein „Von Hand anlegen“ mehr');
ok(!(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neu', exact: true }).count()), 'kein „Neu“ in der Menüleiste');
await a.getByRole('button', { name: 'Mit dem Assistenten …' }).click();
const as = a.getByRole('dialog', { name: /Assistent/ }); await as.waitFor();
ok(await as.locator('.feld > label').count() > 4 && /Vorschau/.test(await as.innerText()), 'Assistent: die Fragen zur Schätzung, mit Vorschau');
await as.getByLabel('Bezeichnung').fill('Haus selbst');
await as.getByRole('button', { name: 'Vorschau' }).click();
const vs = a.getByRole('dialog', { name: /Vorschau/ }); await vs.getByText(/nur das Gebäude/).waitFor({ timeout: 8000 });
ok(true, 'ohne Größe: Hinweis „nur das Gebäude“');
await vs.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1500);
ok(await a.getByText('Haus selbst').count() > 0, 'Gebäude ohne Schätzung angelegt');
// Maßnahme Anbau: der Assistent legt den Gebäudeteil gleich mit an (statt der früheren Frage „Erweiterung“)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Assistent' }).click();
const as2 = a.getByRole('dialog', { name: /Assistent/ }); await as2.waitFor();
ok(!(await as2.getByText('Erweiterung', { exact: true }).count()) && !(await as2.getByText('Neuer Keller am Anbau').count()), 'keine Fragen „Erweiterung“ und „Neuer Keller am Anbau“ mehr');
await as2.getByText('Anbau', { exact: true }).first().click();
await as2.getByLabel(/Wohn-\/Nutzfläche/).fill('120');
await as2.getByRole('button', { name: 'Vorschau' }).click();
const vs2 = a.getByRole('dialog', { name: /Vorschau/ });
ok(await vs2.getByText(/Gebäudeteil angelegt/).waitFor({ timeout: 8000 }).then(() => true, () => false), 'Anbau: Gebäudeteil wird angelegt');
await vs2.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1500);
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
