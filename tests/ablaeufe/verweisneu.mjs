// Hinzufügen beim Wählen (Wunsch 15.12.2026): jedes Feld, das einen Kontakt wählt (Firma, Bauherr:in …), bietet „＋ … als Kontakt anlegen …“
// mit Prüfung auf Vorhandenes – hier „Firma hinzufügen“ im Bautagebuch am Handy; ein Feld „Firma“ legt als Firma an. Läuft nach bautagebuch.mjs
import { chromium, devices } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const c = await br.newContext({ ...devices['iPhone 13'] }); const a = await c.newPage();
const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.waitForTimeout(2500); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click(); await a.waitForTimeout(1200);
await a.locator('.hg-kachel', { has: a.locator('b', { hasText: /^Bautagebuch$/ }) }).click(); await a.waitForTimeout(2000);
await a.locator('.bt-kachel', { hasText: 'Anwesende' }).first().click(); await a.waitForTimeout(1000);
await a.getByText('Firma hinzufügen').first().click(); await a.waitForTimeout(500);
await a.locator('.auswahlliste-fenster input').last().fill('Muster Rohbau'); await a.waitForTimeout(300);
ok(/als Kontakt anlegen/.test(await a.locator('.auswahlliste-neu').innerText().catch(() => '')), 'Firma hinzufügen: „＋ … als Kontakt anlegen …“');
await a.locator('.auswahlliste-neu').click();
const n = a.getByRole('dialog', { name: 'Kontakt anlegen' }); await n.waitFor();
ok(/Schon vorhanden/.test(await n.innerText()) && await n.getByRole('button', { name: 'Nehmen' }).count() >= 1, 'Prüfung auf Vorhandenes: „Muster Rohbau GmbH“ schon vorhanden – „Nehmen“');
ok(/Firma/.test(await n.locator('.feld', { has: a.locator('label', { hasText: /^Art$/ }) }).innerText()), 'Feld „Firma“ legt als Firma an');
await n.getByRole('button', { name: 'Nehmen' }).first().click(); await a.waitForTimeout(500);
ok(/Muster Rohbau/.test(await a.locator('.bt-anwesend, .anwesend, .bt-karte').first().innerText()), 'die vorhandene Firma ist dabei, kein neuer Kontakt');
ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nichts ragt seitlich heraus');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
