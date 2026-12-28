// Tastatur in Fenstern (28.12.2026): Tab läuft im Fenster im Kreis und nie in die verdeckte Seite dahinter; nach dem Schließen ist der
// Fokus wieder dort, wo man war. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const ok = (w, t) => console.log(w ? 'ok  ' : 'FEHLT', t);
const br = await chromium.launch(), a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(), fehler = [];
a.on('pageerror', (e) => fehler.push(String(e)));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.keyboard.press('Enter');
await a.locator('.st-raster').waitFor({ timeout: 60000 });
await a.goto(`${B}/?app=post&ansicht=offen`); await a.waitForTimeout(1200);
const knopf = a.getByRole('button', { name: /To-do/ }).first();
await knopf.focus(); await a.keyboard.press('Enter');
const d = a.locator('.fenster[role=dialog]').last(); await d.waitFor({ timeout: 5000 });
const drin = () => a.evaluate(() => [...document.querySelectorAll('.fenster')].pop()?.contains(document.activeElement) ?? false);
ok(await drin(), 'Beim Öffnen ist der Fokus im Fenster');
let raus = 0; const orte = [];
for (let i = 0; i < 60; i++) { await a.keyboard.press('Tab'); if (!await drin()) raus++; orte.push(await a.evaluate(() => { const l = [...document.querySelectorAll('.fenster *')]; return l.indexOf(document.activeElement); })); }
ok(raus === 0, `60-mal Tab: nie außerhalb (${raus})`);
ok(new Set(orte).size > 2 && orte.indexOf(orte[0], 1) > 0, `im Kreis über ${new Set(orte).size} Stellen`);
raus = 0; for (let i = 0; i < 40; i++) { await a.keyboard.press('Shift+Tab'); if (!await drin()) raus++; }
ok(raus === 0, `40-mal Umschalt+Tab: nie außerhalb (${raus})`);
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
if (await d.count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
ok(await a.locator('.fenster[role=dialog]').count() === 0, 'Esc schließt das Fenster');
ok(await knopf.evaluate((k) => k === document.activeElement), 'danach ist der Fokus wieder auf dem Knopf, der es geöffnet hat');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
