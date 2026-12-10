// Preisspiegel und Angebots-LV drucken (Wunsch 07.12.2026): vorher die Bieter:innen wählen; Preisspiegel quer mit EP und GP je Bieter:in. Läuft nach ava.mjs
import { chromium } from 'playwright'; import crypto from 'node:crypto';
const br = await chromium.launch();
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
const pruef = (ok, t) => console.log(ok ? 'ok  ' : 'FEHLT', t);
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// langes LV (Fehler 10.12.2026): die Vorschau muss wie das PDF umbrechen – auch bei Tabellen mit Spaltenbreiten (colgroup)
{ const o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte, lv = o.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name));
  const ang = o.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id), neu = () => crypto.randomUUID(), bef = [];
  bef.push({ id: neu(), gesehen: 0, objekt: 'lv_position', art: 'anlegen', objektId: neu(), werte: { projekt: lv.werte.projekt, lv: lv.id, oz: '02', art: 'titel', kurztext: 'Weitere Arbeiten' } });
  for (let i = 1; i <= 30; i++) { const id = neu(); bef.push({ id: neu(), gesehen: 0, objekt: 'lv_position', art: 'anlegen', objektId: id, werte: { projekt: lv.werte.projekt, lv: lv.id, oz: `02.${String(i * 10).padStart(4, '0')}`, art: 'normal', kurztext: `Position ${i}`, menge: i, einheit: 'Stk', ep: 10 + i } });
    for (const g of ang) bef.push({ id: neu(), gesehen: 0, objekt: 'angebot_preis', art: 'anlegen', objektId: neu(), werte: { projekt: lv.werte.projekt, angebot: g.id, position: id, ep: 5 + i } }); }
  await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: bef } }); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
const zeilen = a.locator('.lvt-zeilen .lvt-zeile'); await zeilen.first().waitFor(); await a.waitForTimeout(600);
const rechts = () => a.locator('.platz-rechts').innerText();
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
await zeilen.filter({ hasText: 'Malerarbeiten' }).first().locator('.lvt-zelle').first().click(); await a.waitForTimeout(500);
await a.getByRole('tab', { name: /^Angebote & Preisspiegel/ }).click(); await a.waitForTimeout(800);
const menue = a.getByRole('toolbar', { name: 'Menüleiste' });
await menue.getByRole('button', { name: 'Drucken' }).click(); await a.locator('.kontextmenue').getByText('Preisspiegel …').click();
const d = a.getByRole('dialog', { name: 'Preisspiegel drucken' }); await d.waitFor();
const firmen = (await d.locator('label.haken-zeile').allInnerTexts()).map((t) => t.trim()).filter((t) => t !== 'alle');
pruef(firmen.length >= 2, 'Auswahl der Bieter:innen: ' + firmen.join(', '));
await d.locator('label.haken-zeile', { hasText: firmen[0] }).locator('input').uncheck();
await d.getByRole('button', { name: 'Weiter zur Vorschau' }).click();
const v = a.getByRole('dialog', { name: /Preisspiegel/ }); await v.locator('.bogen').waitFor(); await a.waitForTimeout(800);
const t = await v.locator('.bogen').innerText();
pruef(!t.includes(firmen[0].replace(/\s*\(ausgeschlossen\)/, '')) && t.includes(firmen[1].replace(/\s*\(ausgeschlossen\)/, '')), 'Vorschau ohne die abgewählte Bieter:in');
pruef(/\bEP\b/.test(t) && /\bGP\b/.test(t), 'je Bieter:in EP und GP');
pruef(await v.locator('.bogen .seitenwechsel').count() >= 1, 'langes LV: die Vorschau bricht wie das PDF auf die nächste Seite um');
pruef(await v.locator('.bogen').evaluate((b) => { const h = parseFloat(b.style.minHeight); return h > 0 && Math.abs(h / 210 - Math.round(h / 210)) < 0.01; }), 'quer (Seitenhöhe 210 mm)');   // die Seite ist ab hier mehrere Blätter hoch
await v.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
await menue.getByRole('button', { name: 'Drucken' }).click(); await a.locator('.kontextmenue').getByText('Angebots-LV …').click();
const d2 = a.getByRole('dialog', { name: 'Angebots-LV drucken' }); await d2.waitFor();
await d2.getByRole('button', { name: 'Weiter zur Vorschau' }).click();
const v2 = a.getByRole('dialog', { name: /Angebots-LV/ }); await v2.locator('.bogen').waitFor(); await a.waitForTimeout(800);
pruef(/Angebots-LV/.test(await v2.locator('.bogen').innerText()), 'Angebots-LV in der Vorschau');
await v2.getByRole('button', { name: 'Schließen' }).click();
pruef(!fehler.length, `keine JS-Fehler ${fehler.join(' | ')}`);
await br.close();
