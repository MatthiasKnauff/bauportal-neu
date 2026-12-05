// LV bearbeiten (wie bisher): Zeilen auf ein anderes LV im Baum ziehen – ans Ende verschoben, mit Strg kopiert; ein Rückgängig. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const S = async () => (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
const projekt = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const la = id(), lb = id();
const bef = [an('lv', { projekt, nummer: '091', name: 'Ziehen A', status: 'bearbeitung' }, la), an('lv', { projekt, nummer: '092', name: 'Ziehen B', status: 'bearbeitung' }, lb),
  an('lv_position', { projekt, lv: la, oz: '01', art: 'titel', kurztext: 'Titel A' }),
  an('lv_position', { projekt, lv: la, oz: '01.0010', art: 'normal', kurztext: 'Schieben Eins', menge: 1, einheit: 'St' }),
  an('lv_position', { projekt, lv: la, oz: '01.0020', art: 'normal', kurztext: 'Kopieren Zwei', menge: 2, einheit: 'St' }),
  an('lv_position', { projekt, lv: lb, oz: '01', art: 'titel', kurztext: 'Titel B' }),
  an('lv_position', { projekt, lv: lb, oz: '01.0010', art: 'normal', kurztext: 'Schon da', menge: 1, einheit: 'St' })];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
await a.locator('.lvt-lv').first().waitFor(); { const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Ziehen A' }); if (await r.count()) await r.first().click(); } await a.waitForTimeout(400);
const ziehen = async (text, strg) => {
  const q = await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: text }).first().boundingBox(), z = await a.locator('.lvt-lv', { hasText: 'Ziehen B' }).first().boundingBox();
  await a.mouse.move(q.x + 40, q.y + q.height / 2); await a.mouse.down(); await a.mouse.move(q.x + 40, q.y + q.height / 2 + 10, { steps: 3 });
  if (strg) await a.keyboard.down('Control');
  await a.mouse.move(z.x + 60, z.y + z.height / 2, { steps: 10 });
  ok(await a.locator('.lvt-lv.ziel', { hasText: 'Ziehen B' }).count() === 1, `${text}: das LV unter der Maus ist hervorgehoben`);
  await a.mouse.up(); if (strg) await a.keyboard.up('Control'); await a.waitForTimeout(600);
};
const inLv = async (l) => ((await S()).lv_position ?? []).filter((x) => !x.geloescht && x.werte.lv === l).map((x) => x.werte.kurztext);
await ziehen('Schieben Eins', false);
ok((await inLv(lb)).includes('Schieben Eins') && !(await inLv(la)).includes('Schieben Eins'), 'Ziehen auf ein anderes LV: verschoben (dort ans Ende, hier weg)');
await ziehen('Kopieren Zwei', true);
ok((await inLv(lb)).includes('Kopieren Zwei') && (await inLv(la)).includes('Kopieren Zwei'), 'mit Strg: kopiert (bleibt auch hier)');
await a.keyboard.press('Control+z'); await a.waitForTimeout(600);
ok(!(await inLv(lb)).includes('Kopieren Zwei'), 'ein Rückgängig nimmt die Kopie zurück');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
