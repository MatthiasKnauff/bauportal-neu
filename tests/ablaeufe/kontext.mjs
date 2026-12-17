// Kontextmenü überall (wie bisher): wo eine App kein eigenes hat – im Eingabefeld die Grundpunkte, an einer Zeile oder Karte ihre Knöpfe
// (Löschen zuletzt) und „Text kopieren“; Umschalt + rechte Maustaste lässt das Menü des Browsers. Läuft nach f2.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const menue = a.locator('.kontextmenue');
const punkte = async () => (await menue.getByRole('menuitem').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
// Eingabefeld
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByText('Büro & Standort', { exact: true }).first().click(); await a.waitForTimeout(800);
const feld = a.getByLabel('Name des Büros', { exact: true });
await feld.click({ button: 'right' }); await a.waitForTimeout(200);
let p = await punkte();
ok(p.some((x) => x.startsWith('Rückgängig')) && p.some((x) => x.startsWith('Einfügen')) && p.some((x) => x.startsWith('Alles markieren')), 'Eingabefeld: ' + p.join(' · '));
await a.getByRole('menuitem', { name: /Alles markieren/ }).click();
ok(await feld.evaluate((f) => f.selectionStart === 0 && f.selectionEnd === f.value.length && f.value.length > 0), '„Alles markieren“ markiert den Inhalt');
// Karte mit Knöpfen (Bürodateien): ihre Knöpfe
await a.locator('.buero-logo').click({ button: 'right', position: { x: 10, y: 10 } }); await a.waitForTimeout(200);
p = await punkte();
ok(p.some((x) => /Logo hochladen/.test(x)) && p.includes('Text kopieren'), 'Karte: ihre Knöpfe und „Text kopieren“ – ' + p.join(' · '));
await a.keyboard.press('Escape'); await a.waitForTimeout(100);
ok(await menue.count() === 0, 'Esc schließt');
// ohne eigene Knöpfe (leere Detailkarte): die Knöpfe der Menüleiste dieser Ansicht und „Text kopieren“ (17.12.2026: rechte Maustaste konsequent überall)
await a.goto('http://localhost:8000/?app=adressen'); await a.waitForTimeout(1500);
{ const leiste = (await a.getByRole('toolbar', { name: 'Menüleiste' }).locator('button.band-knopf:not([disabled])').evaluateAll((bs) => bs.filter((b) => b.offsetWidth).map((b) => (b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim())));
  await a.locator('.karte-hinweis').first().click({ button: 'right', position: { x: 30, y: 60 } }); await a.waitForTimeout(200);
  p = await punkte();
  ok(p.includes('Text kopieren') && leiste.length > 0 && leiste.slice(0, 3).every((k) => p.some((x) => x.startsWith(k))), 'leere Karte: Menüleiste ' + leiste.slice(0, 3).join(' · ') + ' – Menü ' + p.join(' · '));
  await a.keyboard.press('Escape'); await a.waitForTimeout(100); }
// Umschalt: das Menü des Browsers
await a.goto('http://localhost:8000/?app=verwaltung'); await a.waitForTimeout(800); await a.getByText('Büro & Standort', { exact: true }).first().click(); await a.waitForTimeout(800);
await feld.click({ button: 'right', modifiers: ['Shift'] }); await a.waitForTimeout(200);
ok(await menue.count() === 0, 'Umschalt + rechte Maustaste: kein eigenes Menü');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
