// Online-Angebot im gemeinsamen Versand (Entscheidung 14.12.2026): eine Firma in zwei LVs bekommt einen Link für alle LVs (Freigabe „angebote“),
// ein Passwort, dann die Übersicht; jedes LV wird auf seiner Seite einzeln abgegeben, ohne zweite Anmeldung. Bieteransicht fürs Büro: dieselbe
// Übersicht. Läuft nach f2.mjs
import { chromium } from 'playwright';
import { deckblattFuellen } from './deckblatt.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const firma = crypto.randomUUID(), lvs = [['091', 'Sammel Rohbau'], ['092', 'Sammel Putz']].map(([nummer, name]) => ({ id: crypto.randomUUID(), nummer, name }));
await bef('kontakt', 'anlegen', firma, { art: 'firma', name: 'Sammel Bau GmbH', email: 'sammel@example.org' });
for (const l of lvs) {
  await bef('lv', 'anlegen', l.id, { projekt: p.id, nummer: l.nummer, name: l.name, online_angebot: true, vergabeart: 'Preisanfrage (privat)', abgabe: '2099-01-29' });
  await bef('lv_position', 'anlegen', crypto.randomUUID(), { projekt: p.id, lv: l.id, reihe: 1, oz: '01.0010', art: 'normal', kurztext: `${l.name} Position`, menge: 10, einheit: 'm2' });
  await bef('angebot', 'anlegen', crypto.randomUUID(), { projekt: p.id, lv: l.id, bieter: firma });
}
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
// erst das erste LV öffnen (nach ava.mjs steht sonst „Malerarbeiten“ offen und ginge mit), dann das zweite mitverschicken
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: new RegExp(lvs[0].name) }).first().click(); await a.waitForTimeout(300);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click();
await a.getByRole('checkbox', { name: new RegExp(`${lvs[1].name}.*mitverschicken`) }).check();
await a.keyboard.press('Escape'); await a.waitForTimeout(400);
// Bieteransicht fürs Büro: die Übersicht mit beiden LVs
{ const [v] = await Promise.all([a.context().waitForEvent('page'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Bieteransicht' }).click()]);
  await v.waitForLoadState(); const t = await v.locator('main').innerText();
  ok(lvs.every((l) => t.includes(l.name)) && /einzeln ab/.test(t), 'Bieteransicht: Übersicht mit beiden LVs');
  await v.getByRole('link', { name: new RegExp(lvs[0].name) }).click(); await v.waitForLoadState();
  ok(/alle Leistungsverzeichnisse/.test(await v.locator('main').innerText()), 'Bieteransicht: LV-Seite mit dem Weg zurück'); await v.close(); }
await deckblattFuellen(a, B, lvs.map((l) => l.id)); await a.waitForTimeout(600);   // fürs Deckblatt alles da – sonst fragt erst der Assistent (15.12.2026)
await a.locator('.vm').getByRole('button', { name: /senden \(2 LVs\)/ }).click();
const d = a.getByRole('dialog').filter({ hasText: '2 LVs' }).last(); await d.waitFor();
await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(1200);
const X = await S(), angebote = X.angebot.filter((x) => !x.geloescht && x.werte.bieter === firma);
const je = X.freigabe.filter((f) => !f.geloescht && f.werte.inhalt === 'angebot' && angebote.some((g) => g.id === f.werte.ziel));
const sammel = X.freigabe.find((f) => !f.geloescht && f.werte.inhalt === 'angebote' && f.werte.kontakt === firma);
ok(je.length === 2 && !!sammel && sammel.werte.ziel.split(',').sort().join() === je.map((f) => f.id).sort().join(), 'je LV ein Link, dazu ein Link für beide');
const mail = X.nachricht.find((n) => !n.geloescht && n.werte.an === 'sammel@example.org');
ok(!!mail && mail.werte.text.includes(`/partner/${sammel.werte.schluessel}`) && !je.some((f) => mail.werte.text.includes(f.werte.schluessel)), 'in der Mail steht der Link für alle LVs');
// die Firma: Passwort am Sammel-Link, Übersicht, LV-Seite ohne zweite Anmeldung
const g = await (await br.newContext()).newPage(); g.on('pageerror', (e) => fehler.push(e.message));
await g.goto(`${B}/partner/${sammel.werte.schluessel}`);
ok(/Passwort festlegen/.test(await g.locator('main').innerText()), 'Sammel-Link: erst das Passwort');
await g.getByLabel(/^Passwort/).fill('sammel-passwort'); await g.getByLabel('Noch einmal').fill('sammel-passwort'); await g.getByRole('button', { name: 'Festlegen' }).click(); await g.waitForLoadState();
{ const t = await g.locator('main').innerText(); ok(lvs.every((l) => t.includes(l.name)) && await g.locator('.sammel-lvs li').count() === 2, 'Übersicht: beide LVs'); }
await g.getByRole('link', { name: new RegExp(lvs[1].name) }).click(); await g.waitForLoadState();
ok(await g.getByLabel('Einheitspreis 01.0010').count() === 1 && /alle Leistungsverzeichnisse/.test(await g.locator('main').innerText()), 'LV-Seite ohne zweite Anmeldung, mit dem Weg zurück');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
