// Zuschlagsposition (Art Z, läuft nach ava.mjs): neue Position → Art Zuschlag → in der Karte Positionen ankreuzen, Satz in % →
// GP = Satz × Summe ihrer GP; im Druck „auf n Pos.“
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(300);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
ok(/Maler aus GAEB/.test(await a.locator('.lvt-lv.offen').innerText()), 'LV Maler aus GAEB offen');
const zeilen = a.locator('.lvt-zeilen .lvt-zeile[data-id]');
const gpVon = async (text) => { const t = await a.locator('.lvt-zeile', { hasText: text }).first().locator('[data-spalte="gp"]').innerText(); return Number(t.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '')) || 0; };
// Schätzpreise für die beiden Positionen (die X83 brachte keine)
{ const snap = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const lv = snap.lv.find((l) => l.werte.name === 'Maler aus GAEB'), P = snap.lv_position.filter((q) => !q.geloescht && q.werte.lv === lv.id);
  const befehle = [['Wände streichen', 8], ['Decken streichen', 9.5]].map(([n, ep]) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv_position', art: 'aendern', objektId: P.find((q) => q.werte.kurztext === n).id, werte: { ep } }));
  const r = await a.request.post('http://localhost:8000/api/befehle', { data: { befehle } }); ok(r.ok(), 'Schätzpreise gesetzt'); await a.waitForTimeout(800); }
const g1 = await gpVon('Wände streichen'), g2 = await gpVon('Decken streichen');
await zeilen.last().click(); await a.keyboard.press('Insert'); await a.waitForTimeout(400);
await a.keyboard.press('Control+a'); await a.keyboard.type('Zuschlag Baustelleneinrichtung'); await a.keyboard.press('Enter'); await a.waitForTimeout(300);
await a.locator('.lvt-zeile', { hasText: 'Zuschlag Baustelleneinrichtung' }).first().click();
await a.locator('.lvt-zeile', { hasText: 'Zuschlag Baustelleneinrichtung' }).first().click({ button: 'right' }); await a.getByRole('menuitem', { name: 'Art ▸' }).click(); await a.waitForTimeout(150);
await a.getByRole('menuitem', { name: /^Zuschlag/ }).click(); await a.waitForTimeout(300);
await a.locator('.lvt-zeile', { hasText: 'Zuschlag Baustelleneinrichtung' }).first().click(); await a.waitForTimeout(300);
const k = a.locator('.platz-rechts .karte');
await k.locator('.zuschlag-auf').waitFor();
await k.locator('.zuschlag-auf label', { hasText: 'Wände streichen' }).locator('input').check();
await k.locator('.zuschlag-auf label', { hasText: 'Decken streichen' }).locator('input').check(); await a.waitForTimeout(200);
await k.getByLabel(/Zuschlag: Satz in %/).fill('10'); await k.getByLabel(/Zuschlag: Satz in %/).press('Tab'); await a.waitForTimeout(400);
const gz = await gpVon('Zuschlag Baustelleneinrichtung');
ok(Math.abs(gz - Math.round((g1 + g2) * 10) / 100) < 0.011 && gz > 0, `GP des Zuschlags: ${gz} = 10 % von ${g1} + ${g2}`);
ok(/2 von \d+ Positionen/.test(await k.locator('.zuschlag-auf').innerText()), 'Karte: Zuschlag auf 2 Positionen');
ok(/%/.test(await a.locator('.lvt-zeile', { hasText: 'Zuschlag Baustelleneinrichtung' }).first().innerText()), 'Zeile zeigt %');
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await a.locator('.kontextmenue button', { hasText: 'LV drucken' }).click();
{ const d = a.getByRole('dialog', { name: /Leistungsverzeichnis/ }); await d.waitFor(); await a.waitForTimeout(500);
  const t = await d.locator('.bogen').innerText().catch(() => '');
  ok(/Zuschlag Baustelleneinrichtung/.test(t) && /auf 2 Pos\./.test(t), 'Druck: Zuschlag „auf 2 Pos.“');
  await d.getByRole('button', { name: 'Schließen' }).click(); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
