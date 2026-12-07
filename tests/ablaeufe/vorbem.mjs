// LV: „Vorbemerkung aus den Katalogen“ (wie bisher) – Katalog „Vorbemerkungen (Muster)“ über den Kanal einspielen, im LV unter
// Vorbemerkungen einfügen (Auswahl und Kontextmenü), ein Rückgängig – läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Updates', exact: true }).click();
const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: 'Vorbemerkungen (Muster)', exact: true }) });
ok(await kasten.waitFor({ timeout: 15000 }).then(() => true, () => false), 'Katalog „Vorbemerkungen (Muster)“ im Kanal');
await kasten.getByRole('button', { name: 'Einspielen' }).click();
const d = a.getByRole('dialog'); await d.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 60000 });
await d.getByRole('button', { name: 'Übernehmen' }).click(); await d.waitFor({ state: 'detached', timeout: 60000 });
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok((await S()).vorbemerkung?.filter((x) => !x.geloescht).length === 70, '70 Vorbemerkungen eingespielt');
// im LV
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Ausschreibung & Abrechnung'); await a.waitForTimeout(800);
// das LV in Bearbeitung (das erste ist nach ava.mjs vergeben und gesperrt)
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Vorbemerkungen' }).click();
const vb = a.locator('.lvt-vorbem'); await vb.waitFor();
const vorher = await vb.locator('textarea').inputValue();
await vb.locator('.lvt-vbwahl button').click();
await a.getByRole('listbox', { name: 'Vorbemerkung aus den Katalogen' }).getByRole('option', { name: /^AVB Allgemeine Vorbemerkungen/ }).click();
await a.waitForTimeout(500);
const nach = await vb.locator('textarea').inputValue();
ok(nach.startsWith(vorher.trim()) && nach.includes('Allgemeine Vorbemerkungen') && nach.length > vorher.length + 200, 'AVB angehängt');
ok(/eckigen Klammern/.test(await a.locator('body').innerText()), 'Hinweis: ans Projekt anpassen');
// Kontextmenü im Feld
await vb.locator('textarea').click({ button: 'right' });
await a.getByRole('menuitem', { name: 'Vorbemerkung aus den Katalogen …' }).click();
await a.getByRole('listbox', { name: 'Vorbemerkung aus den Katalogen' }).getByRole('option', { name: /^000 / }).click(); await a.waitForTimeout(500);
ok((await vb.locator('textarea').inputValue()).includes('Baustelleneinrichtung'), 'Kontextmenü: 000 Baustelleneinrichtung angehängt');
await a.keyboard.press('Control+z'); await a.waitForTimeout(300); await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok((await vb.locator('textarea').inputValue()) === vorher, 'Rückgängig: wie vorher');
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
