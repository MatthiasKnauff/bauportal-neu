// LV: Zeilen ziehen wie im Bauzeitenplan – ganze Zeile greifen, mehrere gewählte zusammen, Strg kopiert, zugeklappter Titel klappt nach kurzem Stillhalten auf
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const pr = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name)).werte.projekt;
const lv2 = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ objekt: 'lv', art: 'anlegen', objektId: lv2, werte: { projekt: pr, nummer: '091', name: 'Zieh-LV' } },
  ...[['01', 'titel', 'Erdarbeiten'], ['01.0010', 'normal', 'Aushub'], ['01.0020', 'normal', 'Verfüllen'], ['02', 'titel', 'Mauerwerk'], ['02.0010', 'normal', 'Wand 24']]
    .map(([oz, art, k]) => ({ objekt: 'lv_position', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr, lv: lv2, oz, art, kurztext: k, menge: art === 'titel' ? null : 1, einheit: art === 'titel' ? '' : 'm' } }))]
  .map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-lv', { hasText: 'Zieh-LV' }).first().click(); await a.waitForTimeout(600);
const zeile = (t) => a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: t }).first();
const ziehen = async (von, nach, unten = true, strg = false) => {
  const v = await zeile(von).locator('.lvt-text').boundingBox(), n = await zeile(nach).boundingBox();
  await a.mouse.move(v.x + 20, v.y + v.height / 2); await a.mouse.down();
  if (strg) await a.keyboard.down('Control');
  await a.mouse.move(v.x + 20, v.y + 20, { steps: 3 }); await a.mouse.move(n.x + 200, n.y + (unten ? n.height - 4 : 4), { steps: 6 });
  await a.mouse.up(); if (strg) await a.keyboard.up('Control'); await a.waitForTimeout(500);
};
const oz = async (k) => (await snap()).lv_position.filter((x) => x.werte.lv === lv2 && x.werte.kurztext === k && !x.geloescht).map((x) => x.werte.oz).sort();
await ziehen('Wand 24', 'Aushub');
ok((await oz('Wand 24'))[0] > '01.0010' && (await oz('Wand 24'))[0] < '01.0020', `Zeile am Text gegriffen: Wand 24 jetzt unter Aushub (${(await oz('Wand 24'))[0]})`);
// zwei wählen (Strg+Klick) und zusammen ziehen
await zeile('Aushub').click(); await zeile('Verfüllen').click({ modifiers: ['Control'] });
await ziehen('Verfüllen', 'Mauerwerk');
ok((await oz('Aushub'))[0]?.startsWith('02.') && (await oz('Verfüllen'))[0]?.startsWith('02.'), `zwei gewählte zusammen nach Mauerwerk: ${await oz('Aushub')} ${await oz('Verfüllen')}`);
// Strg: kopieren
await zeile('Wand 24').click();
await ziehen('Wand 24', 'Mauerwerk', true, true);
ok((await oz('Wand 24')).length === 2, 'mit Strg gezogen: Kopie – ' + (await oz('Wand 24')).join(', '));
// zugeklappten Titel: kurz stillhalten klappt auf
await zeile('Mauerwerk').locator('.klappe').click(); await a.waitForTimeout(200);
const v = await zeile('Erdarbeiten').locator('.lvt-text').boundingBox(), n = await zeile('Mauerwerk').boundingBox();
await a.mouse.move(v.x + 20, v.y + v.height / 2); await a.mouse.down(); await a.mouse.move(v.x + 20, v.y + 30, { steps: 3 }); await a.mouse.move(n.x + 200, n.y + n.height / 2, { steps: 4 });
await a.waitForTimeout(900);
ok(await zeile('Aushub').isVisible(), 'stillhalten über dem zugeklappten Titel klappt ihn auf');
await a.keyboard.press('Escape'); await a.mouse.move(n.x + 200, 5); await a.mouse.up();
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
