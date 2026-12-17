// LV archivieren und zurückholen (wie bisher): Knopf im LV, „Archiv n“ unten im Baum mit „Zurückholen“ – läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
let S = await snap();
// „Im Archiv“ steht nicht mehr in der Karte des LV (Wunsch 17.12.2026) – archiviert wird über „Mehrere LVs“ bzw. hier über den Befehl
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Archivieren' }).count() === 0, 'Menüleiste wie bisher: kein Archivieren');
ok(await a.locator('.platz-rechts .feld', { has: a.locator('label', { hasText: /Im Archiv/ }) }).count() === 0, 'Karte des LV: kein „Im Archiv“');
{ const l = S.lv.find((x) => !x.geloescht && /Maler/.test(String(x.werte.name)));
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'aendern', objektId: l.id, werte: { archiviert: true } }] } }); await a.waitForTimeout(600); }
S = await snap(); const arch = S.lv.filter((x) => !x.geloescht && x.werte.archiviert);
ok(arch.length === 1, 'Archivieren setzt „Im Archiv“');

await a.getByRole('tab', { name: 'Rechnungen', exact: true }).click(); await a.waitForTimeout(500);   // der LV-Baum mit „Archiv n“ steht in Rechnungen (Versand wählt das LV oben)
ok(await a.locator('.lv-liste-lv', { hasText: arch[0].werte.name }).count() === 0, 'archiviertes LV nicht mehr in der Liste');
const kopf = a.locator('.lv-archiv-kopf'); ok(/Archiv\s*1/.test(await kopf.innerText()), '„Archiv 1“ unten im Baum');
await kopf.click(); await a.waitForTimeout(200);
await a.locator('.lv-archiv-lv').getByRole('button', { name: 'Zurückholen' }).click(); await a.waitForTimeout(400);
S = await snap(); ok(!S.lv.find((x) => x.id === arch[0].id).werte.archiviert, 'Zurückholen aus dem Archiv');
ok(await a.locator('.lv-archiv').count() === 0 && await a.locator('.lv-liste-lv', { hasText: arch[0].werte.name }).count() === 1, 'wieder in der Liste, Archiv leer');
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
S = await snap(); ok(S.lv.find((x) => x.id === arch[0].id).werte.archiviert === true, 'Strg+Z: wieder im Archiv');
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
