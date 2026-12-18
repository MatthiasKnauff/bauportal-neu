// Menüband wie im bisherigen Bauportal: Balkenplan Kopieren/Einfügen/Duplizieren/Verknüpfen/Lösen, Tabellen als Excel – nach bzp.mjs
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bauzeitenplan'); await a.locator('.bzp-zeile').first().waitFor();
const n0 = await a.locator('.bzp-zeile').count();
await a.locator('.bzp-zeilen .bzp-zeile:not(.gruppe):not(.bzp-neu)').nth(1).click();   // eine Leistung ohne Untergeordnete: Kopieren nimmt sonst alles darunter mit
const knopf = (t) => a.getByRole('button', { name: t, exact: true });
await knopf('Duplizieren …').click(); await a.getByRole('dialog').getByRole('button', { name: 'Duplizieren', exact: true }).click(); await a.waitForTimeout(400);
ok(await a.locator('.bzp-zeile').count() === n0 + 1, 'Duplizieren: eine Leistung mehr');
await knopf('Lösen').click().catch(() => {}); await a.waitForTimeout(300);
ok(await knopf('Lösen').isDisabled(), 'Lösen: keine Verknüpfung mehr an der Kopie');
await knopf('Verknüpfen').click(); await a.waitForTimeout(300);
ok(!(await knopf('Lösen').isDisabled()), 'Verknüpfen: Kopie folgt der Leistung darüber');
// Kopieren, Ausschneiden, Einfügen stehen im Kontextmenü (Menüleiste wie in der Ausschreibung, 27.11.2026) –
// seit 10.12.2026 im Untermenü „Bearbeiten ▸“ (höchstens 9 Punkte je Menü)
const kontext = async (t) => { await a.locator('.bzp-zeile.gewaehlt').first().click({ button: 'right' }); await a.locator('.kontextmenue').getByRole('menuitem', { name: /^Bearbeiten/ }).click(); await a.locator('.kontextmenue').getByRole('menuitem', { name: t, exact: true }).click(); };
await kontext('Kopieren'); await kontext('Einfügen darunter'); await a.waitForTimeout(400);
ok(await a.locator('.bzp-zeile').count() === n0 + 2, 'Kopieren und Einfügen');
await kontext('Ausschneiden'); await a.waitForTimeout(400);
{ const d = a.getByRole('dialog', { name: 'Leistungen löschen' }); if (await d.count()) await d.getByRole('button', { name: 'Gesamtzeit verkürzen' }).click(); await a.waitForTimeout(300); }   // wie bisher: Ausschneiden fragt wie Löschen
ok(await a.locator('.bzp-zeile').count() === n0 + 1, 'Ausschneiden entfernt die Leistung');
await a.locator('.bzp-zeile').first().click(); await kontext('Einfügen darunter'); await a.waitForTimeout(400);
ok(await a.locator('.bzp-zeile').count() === n0 + 2, 'Ausgeschnittenes wieder eingefügt');
await a.screenshot({ path: '/tmp/pruef/band-bzp.png' });
// Adressen: Excel
await zu(a, 'Adressen'); await a.locator('tbody tr:not([aria-hidden])').first().waitFor();
const [dl] = await Promise.all([a.waitForEvent('download'), knopf('Excel').click()]);
await dl.saveAs('/tmp/pruef/kontakte.xlsx');
const { execFileSync } = await import('node:child_process');
const t = execFileSync('python3', ['-I', '-c', 'import openpyxl,sys;s=openpyxl.load_workbook(sys.argv[1]).active;print(s.max_row);print(s["A1"].value);print(s.freeze_panes)', '/tmp/pruef/kontakte.xlsx'], { encoding: 'utf8' }).split('\n');
ok(/\.xlsx$/.test(dl.suggestedFilename()) && Number(t[0]) > 2 && t[1] && t[2] === 'A2', `Excel: ${dl.suggestedFilename()} – echte .xlsx, ${t[0]} Zeilen, Kopf „${t[1]}“ fixiert`);
// Bautagebuch: Mangel im Band
await zu(a, 'Bautagebuch'); await knopf('Tagesbericht').click(); await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click(); await a.locator('.bt-kopf').waitFor();
await knopf('Mangel').click(); await a.waitForTimeout(600);
ok(await a.evaluate(() => !!document.activeElement?.closest('.bt-mangel')), 'Bautagebuch: „Mangel“ springt in den Abschnitt Mängel');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
