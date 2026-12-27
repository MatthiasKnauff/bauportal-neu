// Bautagebuch am Handy: ＋ unten – Foto aus der Mediathek, danach zuordnen (an einen Mangel); „Neuer Bericht“ – läuft nach bautagebuch.mjs
import { datei } from './_datei.mjs';
import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const heute = new Date().toLocaleDateString('sv');
await zu(a, 'Bautagebuch'); await a.locator('.bt-kacheln').first().waitFor(); await a.waitForTimeout(500);
// ein Mangel im Bericht von heute, an den das Foto soll
await a.locator('.handyleiste-plus').click();
await a.getByRole('dialog', { name: 'Hinzufügen' }).getByRole('button', { name: 'Mängel' }).click(); await a.waitForTimeout(600);
await a.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).fill('Fuge offen'); await a.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).press('Control+Enter'); await a.waitForTimeout(800);
// wie bisher am Handy: nach dem Hinzufügen schließt das Feld, darunter nur „＋ Mängel hinzufügen“ – Tippen öffnet es wieder
ok(await a.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).count() === 0 && await a.getByRole('button', { name: 'Mängel hinzufügen' }).count() === 1, 'Feld zu, „＋ Mängel hinzufügen“');
await a.getByRole('button', { name: 'Mängel hinzufügen' }).click(); await a.waitForTimeout(200);
ok(await a.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).evaluate((e) => e === document.activeElement), 'Tippen öffnet das Feld zum Schreiben');
await a.getByRole('button', { name: 'Bericht', exact: true }).click();
await a.locator('.handyleiste-plus').click();
const d = a.getByRole('dialog', { name: 'Hinzufügen' });
ok(await d.getByText('Foto aufnehmen').count() === 1 && await d.getByText('Neuer Bericht').count() === 1, '＋: Foto aufnehmen, Mediathek, Abschnitte, Neuer Bericht, Diktieren');
await datei(a, d.getByRole('button', { name: 'Foto aus Mediathek' }), '/tmp/pruef/skizze.png');
const z = a.getByRole('dialog', { name: 'Foto zuordnen' }); await z.waitFor();
await z.getByRole('button', { name: /Fuge offen/ }).click(); await a.waitForTimeout(2500);
let S = await snap(); const m = S.bericht_eintrag.find((x) => !x.geloescht && x.werte.text === 'Fuge offen');
ok(m && S.tagesbericht.find((x) => x.id === m.werte.bericht).werte.datum === heute, 'Mangel im Bericht von heute');
ok(m && S.foto.some((f) => !f.geloescht && f.werte.eintrag === m.id), 'Foto dem Mangel zugeordnet');
const n = S.tagesbericht.filter((x) => !x.geloescht).length;
await a.locator('.handyleiste-plus').click(); await a.getByRole('dialog', { name: 'Hinzufügen' }).getByRole('button', { name: 'Neuer Bericht' }).click(); await a.waitForTimeout(800);
S = await snap(); ok(S.tagesbericht.filter((x) => !x.geloescht).length === n + 1, 'Neuer Bericht angelegt');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
