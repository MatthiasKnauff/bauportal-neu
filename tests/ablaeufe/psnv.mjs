// Preisspiegel: „Nicht vergeben“ mit Grund, Kopf zeigt ihn, noch einmal: zurücknehmen; Steckbrief im Kopf (Abgabe, Bindefrist); Angebot „gebunden bis“ erbt – läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv0 = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name)), pr = lv0.werte.projekt;
const k = S.kontakt.find((x) => !x.geloescht && x.werte.art === 'firma');
const lv2 = crypto.randomUUID(), an = crypto.randomUUID();
const B1 = [{ objekt: 'lv', art: 'anlegen', objektId: lv2, werte: { projekt: pr, nummer: '093', name: 'Prüf-LV Vergabe', abgabe: '2026-12-10', abgabe_zeit: '10:00', bindefrist: '2027-01-15' } },
  { objekt: 'lv_position', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr, lv: lv2, oz: '01', art: 'normal', kurztext: 'Wand', menge: 1, einheit: 'm2' } },
  { objekt: 'angebot', art: 'anlegen', objektId: an, werte: { projekt: pr, lv: lv2, bieter: k.id } }];
await a.request.post(B + '/api/befehle', { data: { befehle: B1.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-lv', { hasText: 'Prüf-LV Vergabe' }).first().click(); await a.waitForTimeout(600);
const kopf = await a.locator('.ansicht-kopf').innerText();
ok(/Abgabe\s*10\.12\.2026 10:00/.test(kopf) && /Bindefrist\s*15\.01\.2027/.test(kopf), 'Kopf: Abgabe mit Uhrzeit, Bindefrist');
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.locator('.lvt-tabelle').waitFor(); await a.waitForTimeout(400);
await a.locator('.band-knopf[aria-label="Nicht vergeben"]').click(); await a.waitForTimeout(150);
await a.locator('.kontextmenue').getByRole('menuitem', { name: 'zurückgestellt' }).click(); await a.waitForTimeout(400);
S = await snap(); let l = S.lv.find((x) => x.id === lv2);
ok(l.werte.status === 'aufgehoben' && l.werte.nicht_vergeben_grund === 'zurueckgestellt' && l.werte.nicht_vergeben_am, 'Nicht vergeben: Grund und Tag');
ok(/nicht vergeben · zurückgestellt · am/.test(await a.locator('.ansicht-kopf').innerText()), 'Kopf zeigt Grund');
await a.locator('.band-knopf[aria-label="Nicht vergeben"]').click(); await a.waitForTimeout(400);
S = await snap(); l = S.lv.find((x) => x.id === lv2);
ok(l.werte.status === 'angebote' && !l.werte.nicht_vergeben_grund, `zurückgenommen (${l.werte.status})`);
// Angaben zum Angebot: gebunden bis erbt die Bindefrist
await a.locator('.ps-kopf-bieter').first().click(); await a.waitForTimeout(400);
const karte = a.locator('.karte').first();
ok(/15\.01\.2027/.test(await karte.locator('.feld', { hasText: 'gebunden bis' }).first().locator('input').inputValue()), 'Angebot: gebunden bis = Bindefrist des LV (geerbt)');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
