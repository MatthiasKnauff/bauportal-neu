// Abbrechen verwirft mit Rückfrage – in jedem Fenster mit einem Knopf „Abbrechen“, auch wenn es selbst nichts dazu sagt (29.12.2026): Eine geschriebene
// Mail war mit einem Esc weg. Nach ava.mjs. Ohne Änderung schließt es sofort; „Weiter bearbeiten“ lässt alles stehen; wer den Text zurückstellt, wird nicht gefragt.
import { chromium } from 'playwright';
const B = 'http://localhost:8000', br = await chromium.launch(), fehler = [], ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
const d = a.locator('.fenster[role=dialog]'), frage = a.getByRole('alertdialog', { name: 'Änderungen verwerfen?' });
const auf = async () => { await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click(); await d.waitFor(); };
await auf(); const feld = d.locator('input[type=text]:not([readonly])').first();
await d.getByRole('button', { name: 'Abbrechen' }).click(); ok(await d.count() === 0, 'ohne Änderung schließt „Abbrechen“ sofort');
await auf(); const alt = await feld.inputValue(); await feld.fill('Zimmererarbeiten'); await a.keyboard.press('Escape');
ok(await frage.isVisible(), 'Esc nach einer Eingabe fragt „Änderungen verwerfen?“');
await frage.getByRole('button', { name: 'Weiter bearbeiten' }).click(); ok(await feld.inputValue() === 'Zimmererarbeiten', '„Weiter bearbeiten“: der Text steht noch da');
await d.getByRole('button', { name: 'Abbrechen' }).click(); ok(await frage.isVisible(), 'der Knopf „Abbrechen“ fragt genauso');
await frage.getByRole('button', { name: 'Weiter bearbeiten' }).click(); await feld.fill(alt); await d.getByRole('button', { name: 'Abbrechen' }).click();
ok(await d.count() === 0, 'steht der Text wieder wie am Anfang, wird nicht gefragt');
await auf(); await feld.fill('Zimmererarbeiten'); await d.getByRole('button', { name: 'Abbrechen' }).click(); await frage.getByRole('button', { name: 'Verwerfen' }).click();
ok(await d.count() === 0, '„Verwerfen“ schließt das Fenster');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
