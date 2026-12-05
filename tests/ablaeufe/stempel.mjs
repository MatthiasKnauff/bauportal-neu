// Stempel (wie bisher): Verwaltung → Büro & Standort → Stempel hochladen und benennen; in der Druckvorschau unter „Skizzieren“
// „Stempel …“ wählen und auf die Stelle tippen – liegt als eigene Ebene (Skizzenstrich „bild“) nach dem Seitenverhältnis des Stempels.
// Läuft nach btdruck.mjs (Bautagebuch im Musterprojekt)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
// ein Stempel-Bild: 300 × 150 Punkte
const png = await a.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 300, height: 150 } });

await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByText('Büro & Standort', { exact: true }).first().click(); await a.waitForTimeout(800);
const fc = a.waitForEvent('filechooser'); await a.getByRole('button', { name: 'Stempel hochladen …' }).click();
await (await fc).setFiles({ name: 'Prüfstempel.png', mimeType: 'image/png', buffer: png }); await a.waitForTimeout(1500);
let st = ((await S()).stempel ?? []).filter((x) => !x.geloescht);
ok(st.length === 1 && st[0].werte.name === 'Prüfstempel' && Math.abs(st[0].werte.verhaeltnis - 2) < 0.05, `Stempel angelegt (Name aus der Datei, Verhältnis ${st[0]?.werte.verhaeltnis})`);
const name = a.getByLabel('Name des Stempels').first(); await name.fill('Sachlich richtig'); await name.blur(); await a.waitForTimeout(600);
st = ((await S()).stempel ?? []).filter((x) => !x.geloescht);
ok(st[0]?.werte.name === 'Sachlich richtig', 'umbenannt');

await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.waitForTimeout(800);
// das Musterprojekt bringt keinen Tagesbericht mit – dann einen anlegen
if (await a.getByText(/Noch kein Tagesbericht/).count()) { await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Tagesbericht/ }).first().click(); await a.getByRole('dialog', { name: 'Tagesbericht anlegen' }).getByRole('button', { name: 'Anlegen' }).click(); }
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
await d.getByRole('radio', { name: 'Skizzieren' }).click();
await d.getByRole('button', { name: 'Stempel …' }).click();
const w = a.getByRole('dialog', { name: 'Stempel' }); await w.waitFor();
await w.getByRole('button', { name: /Sachlich richtig/ }).click(); await w.waitFor({ state: 'detached' });
ok(await d.getByText('an die der Stempel kommt').count() === 1, 'danach die Stelle antippen');
const r = await a.locator('.druck-blatt').boundingBox();
await a.mouse.click(r.x + r.width / 2, r.y + 200); await a.waitForTimeout(800);
const s = ((await S()).skizzenstrich ?? []).filter((x) => !x.geloescht && x.werte.form === 'bild').at(-1);
const p = JSON.parse(s?.werte.punkte ?? '[]'), bw = Math.abs(p[1]?.[0] - p[0]?.[0]), bh = Math.abs(p[1]?.[1] - p[0]?.[1]);
ok(s && s.werte.bild === st[0].werte.bild && !s.werte.text, 'Stempel als eigene Ebene gesetzt');
ok(Math.abs(bw / bh - 2) < 0.1, `Kasten nach dem Seitenverhältnis des Stempels (${bw.toFixed(1)} × ${bh.toFixed(1)} mm)`);
ok(/<image/.test(await a.evaluate(() => document.querySelector('.druck-blatt-kasten .skizzenebene')?.innerHTML ?? '')), 'in der Vorschau zu sehen');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
