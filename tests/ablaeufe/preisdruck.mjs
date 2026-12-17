// Preisspiegel und Angebots-LV drucken (Wunsch 07.12.2026): vorher die Bieter:innen wählen; Preisspiegel quer mit EP und GP je Bieter:in. Läuft nach ava.mjs
import { chromium } from 'playwright'; import crypto from 'node:crypto';
const br = await chromium.launch();
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
const pruef = (ok, t) => console.log(ok ? 'ok  ' : 'FEHLT', t);
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// langes LV (Fehler 10.12.2026): die Vorschau muss wie das PDF umbrechen – auch bei Tabellen mit Spaltenbreiten (colgroup)
{ const o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte, lv = o.lv.find((x) => !x.geloescht && x.werte.name === 'Malerarbeiten');   // genau dieses (ava.mjs legt auch „Maler aus GAEB“ an)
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
// Wunsch 10.12.2026: kein Fenster vorher – die Bieter:innen wählt die Vorschau (Auswahlliste mit Häkchen), Schätzpreis und Mittelwert oben
const v = a.getByRole('dialog', { name: /Preisspiegel/ }); await v.locator('.bogen').waitFor(); await a.waitForTimeout(800);
await v.getByRole('button', { name: /Bieter:innen|von \d+ im Ausdruck/ }).first().click();
const optionen = a.locator('.auswahlliste-fenster [role=option]'); await optionen.first().waitFor();
const firmen = (await optionen.allInnerTexts()).map((t) => t.trim());
pruef(firmen.length >= 2, 'Auswahl der Bieter:innen in der Vorschau: ' + firmen.join(', '));
await optionen.first().locator('input[type=checkbox]').uncheck(); await a.keyboard.press('Escape'); await a.waitForTimeout(800);
const t = await v.locator('.bogen').innerText();
pruef(!t.includes(firmen[0].replace(/\s*\(ausgeschlossen\)/, '')) && t.includes(firmen[1].replace(/\s*\(ausgeschlossen\)/, '')), 'Vorschau ohne die abgewählte Bieter:in');
pruef(/\bEP\b/.test(t) && /\bGP\b/.test(t), 'je Bieter:in EP und GP');
for (const n of ['Schätzpreis', 'Mittelwert', 'Abweichung als Balken']) await v.locator('.feld', { hasText: n }).first().locator('input, button[role=switch], .schalter').first().click();
await a.waitForTimeout(800);
const t2 = await v.locator('.bogen').innerText();
pruef(/Schätzung/.test(t2) && /Mittelwert/.test(t2) && await v.locator('.bogen .abweichung').count() > 0 && /Summe Innenwände/.test(t2), 'Schätzung, Mittelwert, Titelsumme und Abweichungsbalken im Ausdruck');
await v.screenshot({ path: '/tmp/pruef/psbalken.png' });
// Wunsch 10.12.2026: EP und GP einer Bieter:in eng beieinander, zwischen den Bieter:innen mehr Abstand, der Name mittig darüber
{ const m = await v.locator('.bogen table').first().evaluate((tb) => { const k = [...tb.querySelectorAll('thead tr:last-child th')], r = (i) => k[i].getBoundingClientRect();
    const a = k.findIndex((x) => x.classList.contains('gruppe-anfang')); if (a < 0) return null;
    const ep = r(a), gp = r(a + 1), naechste = k.findIndex((x, i) => i > a && x.classList.contains('gruppe-anfang'));
    const g = [...tb.querySelectorAll('thead tr.gruppen th')].find((x) => x.classList.contains('gruppe-anfang')).getBoundingClientRect();
    return { innen: gp.left - ep.right, zwischen: naechste > 0 ? r(naechste).left - gp.right : 99, mitte: Math.abs((g.left + g.right) / 2 - (ep.left + gp.right) / 2) }; });
  pruef(m && m.innen < 2 && m.mitte < 30, `EP und GP eng beieinander, Name mittig darüber (${JSON.stringify(m)})`); }
pruef(await v.locator('.bogen .seitenwechsel').count() >= 1, 'langes LV: die Vorschau bricht wie das PDF auf die nächste Seite um');
pruef(await v.locator('.bogen').evaluate((b) => { const h = parseFloat(b.style.minHeight); return h > 0 && Math.abs(h / 210 - Math.round(h / 210)) < 0.01; }), 'quer (Seitenhöhe 210 mm)');   // die Seite ist ab hier mehrere Blätter hoch
await v.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
// am Bildschirm: Abweichung je Preis, Titelsumme und Summe (Menüleiste „Abweichung“)
await menue.getByRole('button', { name: 'Abweichung' }).click(); await a.locator('.kontextmenue').getByText('vom Mittelwert').click(); await a.waitForTimeout(600);
pruef(await a.locator('.lvt-zeilen .abweichung').count() > 0, 'Preisspiegel am Bildschirm: Abweichungsbalken je Preis');
await a.screenshot({ path: '/tmp/pruef/psbalken-schirm.png' });
await menue.getByRole('button', { name: 'Abweichung' }).click(); await a.locator('.kontextmenue').getByText('aus').click(); await a.waitForTimeout(300);
await menue.getByRole('button', { name: 'Drucken' }).click(); await a.locator('.kontextmenue').getByText('Angebots-LV …').click();
const d2 = a.getByRole('dialog', { name: 'Angebots-LV drucken' }); await d2.waitFor();
await d2.getByRole('button', { name: 'Weiter zur Vorschau' }).click();
const v2 = a.getByRole('dialog', { name: /Angebots-LV/ }); await v2.locator('.bogen').waitFor(); await a.waitForTimeout(800);
pruef(/Angebots-LV/.test(await v2.locator('.bogen').innerText()), 'Angebots-LV in der Vorschau');
await v2.getByRole('button', { name: 'Schließen' }).click();
pruef(!fehler.length, `keine JS-Fehler ${fehler.join(' | ')}`);
await br.close();
