// Teil-LV (Entscheidung 14.12.2026): „LV drucken …“ druckt das im LV Markierte – in der Vorschau je Gliederungspunkt korrigierbar
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = S.projekt.find((x) => !x.geloescht && /Musterprojekt/.test(x.werte.name)) ?? S.projekt.find((x) => !x.geloescht), lv = crypto.randomUUID();
const zeilen = [['01', 'titel', 'Teil Erdbau'], ['01.0010', 'normal', 'Grube ausheben'], ['02', 'titel', 'Teil Rohbau'], ['02.0010', 'normal', 'Wand mauern']];
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: pr.id, nummer: '091', name: 'Teildruck' } },
  ...zeilen.map(([oz, art, k]) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv_position', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr.id, lv, oz, art, kurztext: k, ...(art === 'normal' ? { menge: 1, einheit: 'Stk' } : {}) } }))] } });
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: pr.werte.name }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-lv', { hasText: 'Teildruck' }).first().click(); await a.waitForTimeout(600);
await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: 'Teil Rohbau' }).first().click(); await a.waitForTimeout(300);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await a.locator('.kontextmenue button', { hasText: 'LV drucken' }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor({ timeout: 15000 }); await a.waitForTimeout(1200);
const blatt = async () => d.locator('.lv').first().innerText().catch(() => '');
let t = await blatt();
ok(/Wand mauern/.test(t) && !/Grube ausheben/.test(t), 'markierter Gliederungspunkt: nur er mit seinem Inhalt im Ausdruck');
const knopf = d.locator('.feld', { hasText: 'Gliederungspunkte' }).locator('.auswahlliste-knopf');
ok(/1 von 2/.test(await knopf.innerText()), 'Vorschau: 1 von 2 Gliederungspunkten');
await knopf.click(); await a.getByRole('checkbox', { name: /mitdrucken.*Teil Erdbau|Teil Erdbau/ }).first().check(); await a.waitForTimeout(1200);
t = await blatt();
ok(/Wand mauern/.test(t) && /Grube ausheben/.test(t), 'per Häkchen korrigiert: Teil Erdbau wieder im Ausdruck');
await a.keyboard.press('Escape'); await a.waitForTimeout(200);
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
