// Bieter:in, die noch nicht in den Adressen steht: im Fenster „Bieter:in hinzufügen“ den Namen tippen und gleich als Firma anlegen (02.12.2026). Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage();
const ok = (b, t) => { console.log(b ? 'ok   ' : 'FEHLT', t); if (!b) process.exitCode = 1; }; const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.waitForTimeout(500);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Bieter:in' }).click();
const d = a.getByRole('dialog', { name: 'Bieter:in hinzufügen' }); await d.locator('.auswahlliste-knopf').click();
await a.keyboard.type('Neubieter Prüfbau GmbH'); await a.waitForTimeout(200);
await a.locator('.auswahlliste-neu').click(); await a.waitForTimeout(300);
{ const n = a.getByRole('dialog', { name: /anlegen$/ }); await n.waitFor(); await n.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(400); }   // 07.12.2026: erst das Fenster zum Anlegen
await d.getByRole('button', { name: 'Hinzufügen' }).click(); await a.waitForTimeout(500);
ok(await a.locator('.lvt-kopf .ps-kopf-bieter', { hasText: 'Neubieter Prüfbau' }).count() === 1, 'neue Firma angelegt und als Bieter:in im Preisspiegel');
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(S.kontakt.some((k) => !k.geloescht && k.werte.name === 'Neubieter Prüfbau GmbH' && k.werte.art === 'firma'), 'in den Adressen als Firma');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
