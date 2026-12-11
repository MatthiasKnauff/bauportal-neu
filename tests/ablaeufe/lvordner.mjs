// LV bearbeiten (Wunsch 11.12.2026): eine Position auf einen Gliederungspunkt gezogen landet an dessen Anfang – der Gliederungspunkt ist
// das Ziel (Rahmen), egal ob obere oder untere Hälfte der Zeile. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const S = async () => (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
const projekt = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const la = id(), pa = id(), pb = id(), pc = id();
const bef = [an('lv', { projekt, nummer: '093', name: 'Ordnerziel', status: 'bearbeitung' }, la),
  an('lv_position', { projekt, lv: la, oz: '01', art: 'titel', kurztext: 'Erster Titel' }),
  an('lv_position', { projekt, lv: la, oz: '01.0010', art: 'normal', kurztext: 'Alpha', menge: 1, einheit: 'St' }, pa),
  an('lv_position', { projekt, lv: la, oz: '01.0020', art: 'normal', kurztext: 'Beta', menge: 1, einheit: 'St' }, pb),
  an('lv_position', { projekt, lv: la, oz: '02', art: 'titel', kurztext: 'Zweiter Titel' }),
  an('lv_position', { projekt, lv: la, oz: '02.0010', art: 'normal', kurztext: 'Gamma', menge: 1, einheit: 'St' }, pc)];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
await a.locator('.lvt-lv').first().waitFor(); { const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Ordnerziel' }); if (await r.count()) await r.first().click(); } await a.waitForTimeout(400);
const zeile = (t) => a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: t }).first();
const oz = async () => Object.fromEntries((await S()).lv_position.filter((x) => x.werte.lv === la && !x.geloescht && x.werte.art === 'normal').map((x) => [x.werte.kurztext, x.werte.oz]));
// Gamma (in 02) auf die obere Hälfte von „Erster Titel“ – vorher wäre das „vor den Titel“ gewesen
{ const q = await zeile('Gamma').boundingBox(), z = await zeile('Erster Titel').boundingBox();
  await a.mouse.move(q.x + 40, q.y + q.height / 2); await a.mouse.down(); await a.mouse.move(q.x + 40, q.y + q.height / 2 - 10, { steps: 3 });
  await a.mouse.move(z.x + 60, z.y + z.height * 0.25, { steps: 10 }); await a.waitForTimeout(200);
  ok(await a.locator('.lvt-ziel.ordner').count() === 1, 'über dem Gliederungspunkt: Rahmen um die Zeile statt Linie');
  await a.mouse.up(); await a.waitForTimeout(600); }
const o = await oz();
ok(String(o.Gamma).startsWith('01.') && o.Gamma < o.Alpha && o.Alpha < o.Beta, 'Gamma steht am Anfang von 01: ' + JSON.stringify(o));
await a.keyboard.press('Control+z'); await a.waitForTimeout(600);
ok((await oz()).Gamma === '02.0010', 'ein Rückgängig stellt es zurück');
// Reiter „Nachrichten“ rechts (11.12.2026): ohne Eingang der Hinweis, was hier stehen wird – nicht rot
{ const tab = a.getByRole('tab', { name: 'Nachrichten' }); await tab.click(); await a.locator('.lvn').waitFor(); await a.waitForTimeout(400);
  ok(/online noch nichts eingegangen/.test(await a.locator('.lvn').innerText()) && !/rot/.test(await tab.getAttribute('class') ?? ''), 'Reiter „Nachrichten“: leer mit Hinweis, ohne rote Marke');
}
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
