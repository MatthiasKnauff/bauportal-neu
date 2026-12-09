// In der Druckvorschau bearbeiten wie bisher (ava-werkzeuge.js, PV-A1 B1): ein Wert aus den Daten öffnet nur dieses Feld – gespeichert,
// wo er herkommt (LV, Projekt); eine Position öffnet ihre Eigenschaften; „✎ Bearbeitbares zeigen“ (gemerkt); Esc schließt nur das oberste Fenster.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = S.projekt.find((x) => !x.geloescht), lv = crypto.randomUUID(), pos = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: pr.id, nummer: '08', name: 'Druckprobe' } },
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv_position', art: 'anlegen', objektId: pos, werte: { projekt: pr.id, lv, oz: '01.0010', art: 'normal', kurztext: 'Probeposition', menge: 2, einheit: 'Stk' } }] } });
await a.evaluate((lv) => localStorage.setItem('druckfenster:probe', JSON.stringify({ ausdruck: 'ava.lv', objekt: lv })), lv);
await a.goto(B + '/?druck=probe');
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor({ timeout: 15000 }); await a.waitForTimeout(800);
ok(await d.getByRole('radio', { name: 'Ansehen' }).count() === 1 && await d.getByRole('radio', { name: 'Skizzieren' }).count() === 0, 'LV: kein Skizzieren in der Druckvorschau (entsteht aus den Daten, 09.12.2026)');
const wert = (k) => d.locator(`[data-wert="${k}"]`).first();
ok(await wert('name').count() === 1 && await wert('projekt.name').count() === 1, 'Werte aus LV und Projekt sind anklickbar');
// LV-Wert: nur dieses Feld, im LV gespeichert
await wert('name').click();
let f = a.getByRole('dialog').filter({ hasNot: a.locator('.druck') }).last(); await f.waitFor();
ok(await f.locator('input, textarea, select').count() <= 2, 'nur dieses Feld im Fenster');
await f.locator('input').first().fill('Druckprobe neu'); await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(600);
ok(/Druckprobe neu/.test(await wert('name').innerText()), 'geändert – die Vorschau zeigt den neuen Wert');
// leerer Wert (wie bisher anklickbar): Abgabe bis
await d.locator('[data-wert="abgabe"]').first().click();
f = a.getByRole('dialog').filter({ hasNot: a.locator('.druck') }).last(); await f.waitFor();
ok(/abgabe/i.test(await f.innerText()), 'leerer Wert anklickbar – sein Feld öffnet sich');
await f.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
// Projekt-Wert: im Projekt
await wert('projekt.name').click();
f = a.getByRole('dialog').filter({ hasNot: a.locator('.druck') }).last(); await f.waitFor();
ok(/Projekt|Bezeichnung|Name/.test(await f.innerText()), 'Projektwert öffnet das Feld des Projekts');
// Esc: nur das oberste Fenster
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
ok(await a.getByRole('dialog').count() === 1 && await d.isVisible(), 'Esc schließt nur das oberste Fenster');
// Position: ihre Eigenschaften
await d.locator(`[data-ziel="lv_position:${pos}"]`).first().click();
f = a.getByRole('dialog', { name: /Eigenschaften/ }); await f.waitFor();
ok(await f.isVisible() && await f.locator('.blaetter-pfeil').count() === 2, 'Position öffnet dasselbe Fenster wie aus der Tabelle (schwebend, mit ↑ ↓)');
ok(await f.evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + 20)?.closest('.schwebefenster') === el; }), '… und liegt über der Druckvorschau');
await f.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
// Bearbeitbares zeigen – gemerkt
await d.getByText('✎ Bearbeitbares zeigen').click(); await a.waitForTimeout(300);
ok(await a.evaluate(() => localStorage.getItem('bp.druck.bearbeitbar')) === '1', '„Bearbeitbares zeigen“ gemerkt');
ok(await wert('name').evaluate((el) => getComputedStyle(el).outlineStyle) === 'dashed', 'mit Rahmen');
// PDF ohne Kennzeichen
const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: lv } });
ok(r.ok(), 'PDF wie gewohnt');
{ const { writeFileSync } = await import('node:fs'); const { execFileSync } = await import('node:child_process');
  writeFileSync('/tmp/pruef/lv-kopf.pdf', await r.body());
  const seiten = execFileSync('pdftotext', ['-layout', '/tmp/pruef/lv-kopf.pdf', '-']).toString().split('\f');
  const oben = (t) => t.split('\n').find((z) => z.trim()) ?? '';
  ok(/LV 08 Druckprobe neu/.test(oben(seiten[1])) && new RegExp(pr.werte.name).test(oben(seiten[1])), 'Kopfzeile ab Seite 2: links das LV, rechts das Projekt');
  ok(!/LV 08 Druckprobe neu\s+\S/.test(oben(seiten[0])) || !new RegExp(pr.werte.name).test(oben(seiten[0])), 'erste Seite ohne Kopfzeile');
  ok(!/\u0001|\u0002/.test(seiten.join('')), 'im PDF keine Kennzeichen'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
