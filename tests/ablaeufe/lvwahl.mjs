// LV-Tabelle (16.12.2026, Prüfprotokoll): mehrere Zeilen mit Strg/Umschalt markieren, zusammen löschen (ein Rückgängig);
// mit gehaltener Strg-Taste ziehen kopiert statt verschiebt. Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(400);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(600); }
const zeilen = a.locator('.lvt-zeilen .lvt-zeile[data-id]');
const oz = async () => (await a.locator('.lvt-zeilen .lvt-zeile[data-id] .lvt-oz').allInnerTexts()).map((x) => x.trim());
const vorher = await oz(); console.log('     Zeilen:', vorher.join(' '));
const pos = (i) => zeilen.nth(i).locator('.lvt-zelle').nth(2);
// Strg+Klick: zwei markiert
await pos(1).click(); await pos(2).click({ modifiers: ['Control'] }); await a.waitForTimeout(200);
ok(await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').count() === 2, `Strg+Klick: zwei markiert (${await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').count()})`);
// Umschalt+Klick: von … bis
await pos(1).click(); await pos(3).click({ modifiers: ['Shift'] }); await a.waitForTimeout(200);
ok(await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').count() === 3, `Umschalt+Klick: drei markiert (${await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').count()})`);
// Strg + Ziehen: Zeile 1 unter die letzte kopieren
await pos(1).click(); await a.waitForTimeout(100);
const q = await pos(1).boundingBox(), z = await pos(vorher.length - 1).boundingBox();
await a.mouse.move(q.x + 20, q.y + q.height / 2); await a.mouse.down(); await a.keyboard.down('Control');
await a.mouse.move(q.x + 20, q.y + q.height / 2 + 20, { steps: 4 }); await a.mouse.move(z.x + 20, z.y + z.height * 0.8, { steps: 10 }); await a.waitForTimeout(200);
await a.mouse.up(); await a.keyboard.up('Control'); await a.waitForTimeout(600);
const nachher = await oz(); console.log('     nach Strg+Ziehen:', nachher.join(' '));
ok(nachher.length === vorher.length + 1, `Strg+Ziehen kopiert (${vorher.length} → ${nachher.length} Zeilen)`);
await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok((await oz()).length === vorher.length, 'Rückgängig nimmt die Kopie zurück');
// Strg schon vor dem Anfassen gedrückt (übliche Bedienung)
{ await pos(1).click(); await a.waitForTimeout(100);
  const q2 = await pos(1).boundingBox(), z2 = await pos(vorher.length - 1).boundingBox();
  await a.keyboard.down('Control'); await a.mouse.move(q2.x + 20, q2.y + q2.height / 2); await a.mouse.down();
  await a.mouse.move(q2.x + 20, q2.y + q2.height / 2 + 20, { steps: 4 }); await a.mouse.move(z2.x + 20, z2.y + z2.height * 0.8, { steps: 10 }); await a.waitForTimeout(200);
  ok(await a.locator('.lvt-ziel.kopie').count() === 1, 'beim Ziehen mit Strg zeigt die Ziellinie „+ Kopie“');
  await a.mouse.up(); await a.keyboard.up('Control'); await a.waitForTimeout(600);
  ok((await oz()).length === vorher.length + 1, `Strg vorher gedrückt: kopiert (${(await oz()).length} Zeilen)`);
  await a.keyboard.press('Control+z'); await a.waitForTimeout(400); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
