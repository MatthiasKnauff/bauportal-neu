import { chromium, devices } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch();
const ein = await (await br.newContext()).request.post(B + '/api/einrichtung', { data: { name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3 Gesellschaft für Architektur und Sachverständigung mbH', musterprojekt: true } });
const c = await br.newContext({ ...devices['iPhone 14'] }); const a = await c.newPage();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.getByRole('dialog', { name: 'Was ist neu' }).getByRole('button', { name: 'Gesehen' }).click();   // frisches Konto: „Was ist neu“ klappt auf (wie in f2.mjs)
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).waitFor();
{ const pw = a.locator('.schwebefenster, [role="dialog"]').filter({ has: a.getByRole('listbox', { name: 'Projekte' }) });
  ok(await pw.getByRole('button', { name: /Neues Projekt/ }).count() === 0 && await pw.getByRole('button', { name: 'Bearbeiten' }).count() === 0 && !/F2 bearbeiten/.test(await pw.innerText()), 'Handy: Projekte nur wählen – kein Anlegen, kein Bearbeiten'); }
await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
console.log('vor dem Fenster', await a.evaluate(() => ({ innen: innerWidth, hoehe: innerHeight, seite: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, breit: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 2).slice(0, 6).map((e) => e.className + ':' + Math.round(e.getBoundingClientRect().right)) })));
await a.getByRole('button', { name: /Tagesbericht/ }).first().click({ timeout: 4000 });
console.log('im Fenster', await a.evaluate(() => { const f = document.querySelector('.fenster').getBoundingClientRect(), h = document.querySelector('.fenster-hinter').getBoundingClientRect(); return { innen: innerWidth, hoehe: innerHeight, fenster: [f.left, f.top, f.width, f.height].map(Math.round), hinter: [h.width, h.height].map(Math.round), vv: [visualViewport.width, visualViewport.height, visualViewport.scale].map((x) => Math.round(x * 100) / 100) }; }));
await a.screenshot({ path: '/tmp/pruef/handy-0.png' }); await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click({ timeout: 5000 });
await a.getByRole('button', { name: 'PDF', exact: true }).click();
await a.getByRole('dialog').locator('.druck-blatt .formtitel').waitFor();
await a.waitForTimeout(500);
await a.screenshot({ path: '/tmp/pruef/handy-1.png' });
const blatt = await a.getByRole('dialog').locator('.druck-blatt').boundingBox();
console.log('Blatt', Math.round(blatt.width), '×', Math.round(blatt.height), '| Platzhalter mit kennung:', (await a.getByRole('dialog').innerText()).includes('{kennung}'), '| Fehler:', fehler.length);
await br.close();
