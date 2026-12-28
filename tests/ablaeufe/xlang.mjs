// Angebot aus Excel/CSV im Preisspiegel: Bieter:in wählen, Datei, Vorschau, Übernehmen – Preise in der Spalte, ein Rückgängig
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('/tmp/xl', { recursive: true });
writeFileSync('/tmp/xl/angebot.csv', 'OZ;Kurztext;Menge;Einheit;EP\n01.0010;Wände streichen;200;m2;7,25\n01.0020;Decken streichen;80;m2;8,10\n09.0010;Sockelleisten;12;m;3,50\n');
const B = 'http://localhost:8000';
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage();
const ok = (b, t) => console.log(b ? 'ok   ' : 'FEHLT', t);
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.waitForTimeout(500);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
ok(/Maler aus GAEB/.test(await a.locator('.lvt-lv.offen').innerText()), 'LV Maler aus GAEB offen');
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
await leiste.getByRole('button', { name: 'Bieter:in' }).click();
const d0 = a.getByRole('dialog', { name: 'Bieter:in hinzufügen' }); await d0.locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: /^Maler Kunz/ }).click(); await d0.getByRole('button', { name: 'Hinzufügen' }).click(); await a.waitForTimeout(300);
await leiste.getByRole('button', { name: 'Import' }).click();
await a.getByRole('menuitem', { name: /Angebot aus PDF, Scan/ }).click();
const d = a.getByRole('dialog', { name: 'Angebot einlesen' }); await d.waitFor();
await d.locator('.kette-glied').nth(1).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: /Maler Kunz/ }).click();
const [fc] = await Promise.all([a.waitForEvent('filechooser'), d.getByRole('button', { name: 'Excel oder CSV …' }).click()]);
await fc.setFiles('/tmp/xl/angebot.csv'); await a.waitForTimeout(400);
const t = await d.innerText();
ok(/2 Positionen passen über die OZ/.test(t), 'Vorschau: 2 Preise passen');
ok(/Nicht im LV: 09\.0010/.test(t), 'fremde OZ genannt');
await d.getByRole('switch', { name: /Fehlende Positionen übernehmen/ }).click();   // nur die Preise, keine neue Position
await d.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(400);
ok(!(await a.locator('.lvt-zeile', { hasText: '09.0010' }).count()), 'ohne „fehlende Positionen“ keine neue Position');
const zellen = await a.locator('.lvt-zeile', { hasText: 'Wände streichen' }).first().innerText();
ok(/7,25/.test(zellen), 'Preis 7,25 im Preisspiegel – ' + zellen.replace(/\s+/g, ' ').slice(0, 120));
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
const z2 = await a.locator('.lvt-zeile', { hasText: 'Wände streichen' }).first().innerText();
ok(!/7,25/.test(z2), 'ein Rückgängig nimmt alle Preise zurück');
await br.close();
