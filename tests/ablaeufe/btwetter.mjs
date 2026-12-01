// Bautagebuch: Bericht ohne Wetter bekommt es automatisch (Projektadresse, Datum), Datum geändert → nachgezogen, von Hand Eingetragenes bleibt
// – Wetterdienst als Attrappe auf 8096 (frisch.sh setzt WETTER_URL/WETTER_GEO_URL); läuft nach bautagebuch.mjs
import { chromium } from 'playwright';
import http from 'node:http';
const anfragen = [];
const srv = http.createServer((q, r) => { anfragen.push(q.url); r.setHeader('content-type', 'application/json');
  if (q.url.startsWith('/search')) return r.end(JSON.stringify([{ lat: '51.45', lon: '7.01', address: { 'ISO3166-2-lvl4': 'DE-NW' } }]));
  const tag = /start_date=(\d{4}-\d{2}-\d{2})/.exec(q.url)[1], t = Number(tag.slice(8)) ;
  r.end(JSON.stringify({ hourly: { time: [], temperature_2m: Array(24).fill(t), relative_humidity_2m: Array(24).fill(70), precipitation: Array(24).fill(0), weather_code: Array(24).fill(3), wind_speed_10m: Array(24).fill(12) } })); }).listen(8096);
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
let S = await snap();
const p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
ok(!!(p.werte.ort || p.werte.plz), 'Projekt hat eine Anschrift');
const ohne = crypto.randomUUID(), hand = crypto.randomUUID();
await bef([{ objekt: 'tagesbericht', art: 'anlegen', objektId: ohne, werte: { projekt: p.id, nummer: 91, datum: '2026-11-05' } },
  { objekt: 'tagesbericht', art: 'anlegen', objektId: hand, werte: { projekt: p.id, nummer: 92, datum: '2026-11-06', wetter: 'regen', temperatur: 3 } }]);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('radio', { name: 'Liste' }).click();
await a.locator('.bt-berichte button', { hasText: 'Nr. 91' }).click(); await a.waitForTimeout(1500);
S = await snap(); let r = S.tagesbericht.find((x) => x.id === ohne);
ok(r.werte.temperatur === 5 && r.werte.wetter === 'bewoelkt', 'ohne Wetter: automatisch eingetragen ' + JSON.stringify([r.werte.wetter, r.werte.temperatur]));
ok(/automatisch eingetragen/.test(await a.locator('body').innerText()), 'Hinweis mit Rückgängig');
// Datum geändert → Wetter vom Wetterdienst wird nachgezogen
await bef([{ objekt: 'tagesbericht', art: 'aendern', objektId: ohne, werte: { datum: '2026-11-08' } }]); await a.waitForTimeout(2500);
S = await snap(); r = S.tagesbericht.find((x) => x.id === ohne);
ok(r.werte.temperatur === 8, 'Datum geändert: Wetter nachgezogen ' + r.werte.temperatur);
// von Hand eingetragenes Wetter bleibt, auch beim neuen Datum
await a.locator('.bt-berichte button', { hasText: 'Nr. 92' }).click(); await a.waitForTimeout(1200);
await bef([{ objekt: 'tagesbericht', art: 'aendern', objektId: hand, werte: { datum: '2026-11-07' } }]); await a.waitForTimeout(2000);
S = await snap(); r = S.tagesbericht.find((x) => x.id === hand);
ok(r.werte.temperatur === 3 && r.werte.wetter === 'regen', 'von Hand eingetragen: bleibt');
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close(); srv.close();
