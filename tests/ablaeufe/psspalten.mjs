// Spalten ziehen wie in Excel – auch die Spalten je Bieter:in im Preisspiegel (bleiben hinter den LV-Spalten, untereinander
// frei verschiebbar, je LV gemerkt). Läuft nach ava.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 2400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const lv = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name)), firmen = S.kontakt.filter((x) => !x.geloescht && x.werte.art === 'firma').slice(0, 3);
const schon = new Set(S.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id).map((x) => x.werte.bieter));
await a.request.post(B + '/api/befehle', { data: { befehle: firmen.filter((k) => !schon.has(k.id)).map((k) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: lv.werte.projekt, lv: lv.id, bieter: k.id, eingang: '2026-12-01' } })) } });
const oeffnen = async () => {
  if (await a.locator('.st-raster').count()) { await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600); }
  await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.waitForTimeout(500);
  const r = a.locator('.lvt-lv:not(.offen)', { hasText: lv.werte.name }); if (await r.count()) await r.first().click(); await a.waitForTimeout(500);
};
await oeffnen();
const bieter = async () => (await a.locator('[role=columnheader][data-spalte^="a:"]').allInnerTexts()).map((t) => t.trim());
const ziehen = async (von, nach, rechts) => {
  const b1 = await von.boundingBox(), b2 = await nach.boundingBox();
  await a.mouse.move(b1.x + b1.width / 2, b1.y + b1.height / 2); await a.mouse.down();
  const zx = rechts ? b2.x + b2.width * 0.8 : b2.x + b2.width * 0.2;
  for (let i = 1; i <= 10; i++) await a.mouse.move(b1.x + b1.width / 2 + (zx - b1.x - b1.width / 2) * i / 10, b1.y + b1.height / 2);
  await a.mouse.up(); await a.waitForTimeout(400);
};
const b0 = await bieter();
ok(b0.length >= 3, `drei Bieter:innen als Spalten: ${b0.join(' · ')}`);
const kopf = (i) => a.locator('[role=columnheader][data-spalte^="a:"]').nth(i);
await ziehen(kopf(b0.length - 1), kopf(0), false);
const b1 = await bieter();
ok(b1[0] === b0[b0.length - 1] && b1.length === b0.length, `letzte Bieter:in nach vorn gezogen: ${b1.join(' · ')}`);
const vorher = (await a.locator('[role=columnheader][data-spalte]').allInnerTexts()).map((t) => t.trim().split('\n')[0]);
ok(vorher.indexOf(b1[0]) > vorher.indexOf('Bezeichnung'), 'bleibt hinter den LV-Spalten');
await a.reload(); await a.waitForTimeout(1500); await oeffnen(); await a.locator('[role=columnheader][data-spalte^="a:"]').first().waitFor();
ok(JSON.stringify(await bieter()) === JSON.stringify(b1), 'nach dem Neuladen gemerkt');
// eine LV-Spalte geht weiter wie bisher
const lvKopf = a.locator('[role=columnheader][data-spalte]:not([data-spalte^="a:"]):not([data-spalte="kurztext"]):not([data-spalte="mittel"])');
const k0 = (await lvKopf.allInnerTexts()).map((t) => t.trim().split('\n')[0]);
await ziehen(lvKopf.nth(0), lvKopf.nth(k0.length - 1), true);
const k1 = (await lvKopf.allInnerTexts()).map((t) => t.trim().split('\n')[0]);
ok(k1[k1.length - 1] === k0[0], `LV-Spalte ans Ende gezogen: ${k1.join(' · ')}`);
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
