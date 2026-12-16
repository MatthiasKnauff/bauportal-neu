// Ausschreibungsdaten (Wunsch 15.12.2026): ein Fenster mit zwei Registern „Fürs gesamte Projekt“ / „LV …“, offen das passende; dieselben Abschnitte;
// Textvorlagen zweispaltig mit vollem Text, die Wahl ist sofort markiert, „Eigener Text“ unten rechts – läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click(); await a.waitForTimeout(500);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(1200);
await a.getByRole('button', { name: /Ausschreibungsdaten/ }).first().click(); await a.waitForTimeout(1000);
const d = a.getByRole('dialog').last();
const reiter = await d.getByRole('tab').allInnerTexts();
ok(reiter.length === 2 && reiter[0] === 'Fürs gesamte Projekt' && /^LV /.test(reiter[1]), `zwei Register: ${reiter.join(' | ')}`);
ok(/^LV /.test(await d.getByRole('tab', { selected: true }).innerText()), 'aus dem LV heraus: das Register des LV offen');
ok(await d.getByText('Nur dieses LV').count() >= 1, 'LV: oben „Nur dieses LV“');
await d.getByText('Vertragsbedingungen', { exact: true }).first().click(); await a.waitForTimeout(400);
const k = d.getByRole('radio', { name: /14 Tage nach Zugang/ }).first();
await k.click(); await a.waitForTimeout(500);
ok(await k.getAttribute('aria-checked') === 'true', 'Textvorlage gewählt: sofort markiert');
const karten = d.locator('.textkarten').first();
{ const g = await karten.boundingBox(), f = await karten.locator('xpath=..').boundingBox(); ok(!!g && !!f && g.width > f.width - 10, `Textvorlagen über die ganze Breite (${Math.round(g?.width ?? 0)} von ${Math.round(f?.width ?? 0)} px)`); }
{ const e = await karten.locator('.textkarte.eigen').boundingBox(), r = await karten.boundingBox(); ok(!!e && !!r && e.x > r.x + r.width / 3, '„Eigener Text“ rechts'); }
{ const t = karten.locator('.textkarte').first(); ok(await t.evaluate((el) => el.scrollHeight <= el.clientHeight + 1), 'Text nicht abgeschnitten'); }
{ const f = d.locator('.feld:has(> .feld-erbe)').first(); const l = await f.locator('> label').boundingBox(), e = await f.locator('> .feld-erbe').boundingBox(), w = await f.locator('> :not(label, .feld-erbe)').first().boundingBox();
  ok(!!l && !!e && !!w && Math.abs((e.y + e.height) - (l.y + l.height)) < 8 && e.y + e.height <= w.y + 2 && e.x > l.x, '„↑ fürs Projekt“ in der Zeile der Beschriftung, nicht über dem Feld'); }
// Register bleiben beim Rollen oben stehen (16.12.2026)
{ const inhalt = d.locator('.fenster-inhalt'); const vor = await d.locator('.fenster-register').boundingBox();
  await inhalt.evaluate((el) => { el.scrollTop = el.scrollHeight; }); await a.waitForTimeout(200);
  const nach = await d.locator('.fenster-register').boundingBox(), gerollt = await inhalt.evaluate((el) => el.scrollTop);
  ok(gerollt > 50 && !!vor && !!nach && Math.abs(nach.y - vor.y) < 3, `Register stehen beim Rollen (gerollt ${gerollt}px, ${Math.round(vor?.y ?? 0)} → ${Math.round(nach?.y ?? 0)})`);
  await inhalt.evaluate((el) => { el.scrollTop = 0; }); }
await d.getByRole('tab', { name: 'Fürs gesamte Projekt' }).click(); await a.waitForTimeout(800);
const d2 = a.getByRole('dialog').last();
ok(await d2.getByRole('tab', { selected: true }).innerText() === 'Fürs gesamte Projekt', 'Register gewechselt');
ok(await d2.getByText('Nur dieses LV').count() === 0, 'Projekt: kein „Nur dieses LV“');
for (const t of ['Ausschreibung', 'Angebotsaufforderung', 'Vertragsbedingungen']) ok(await d2.getByText(t, { exact: true }).count() >= 1, `Projekt: Abschnitt „${t}“ wie am LV`);
ok(await d2.getByText('Uhrzeit', { exact: true }).count() === 0, 'Projekt: keine Termine');
await d2.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(400);
ok(!fehler.length, 'keine JavaScript-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
