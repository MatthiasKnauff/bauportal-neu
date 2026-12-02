// Gemeinsam skizzieren – einladen (wie bisher „Gemeinsam markieren“): beim Skizzieren „👥 Einladen …“, Kolleg:innen antippen → der
// eine Mail-Dialog mit ihren Adressen und dem Link; Link kopieren, WhatsApp; der Link öffnet genau diese Druckvorschau beim Skizzieren.
// Läuft nach bautagebuch.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const c = await br.newContext({ viewport: { width: 1500, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }); const a = await c.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// eine Kollegin mit E-Mail
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'anlegen', objektId: crypto.randomUUID(), werte: { name: 'Petra Prüf', anmeldename: 'petra', rolle: '00000000-0000-4000-8000-0000000a0003', email: 'petra@buero.de' } }] } });
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click(); await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
await d.getByRole('radio', { name: 'Skizzieren' }).click(); await a.waitForTimeout(400);
await d.getByRole('button', { name: '👥 Einladen …' }).click();
const e = a.getByRole('dialog', { name: 'Gemeinsam skizzieren' }); await e.waitFor();
ok(await e.getByRole('link', { name: 'Per WhatsApp' }).count() === 1 && /wa\.me\/\?text=.*skizze%3Ddruck/.test(await e.getByRole('link', { name: 'Per WhatsApp' }).getAttribute('href')), 'WhatsApp mit dem Link');
await e.getByRole('button', { name: 'Link kopieren' }).click(); await a.waitForTimeout(300);
const link = await a.evaluate(() => navigator.clipboard.readText());
ok(/\?skizze=druck%3A/.test(link), 'Link kopiert: ' + link.slice(0, 80));
const petra = e.getByRole('button', { name: 'Petra Prüf' });
ok(await petra.count() === 1, 'Kolleg:innen mit E-Mail zur Wahl');
await petra.click(); await e.getByRole('button', { name: 'Per Mail einladen …' }).click();
const m = a.getByRole('dialog', { name: 'Zum gemeinsamen Skizzieren einladen' }); await m.waitFor();
ok(/petra@buero\.de/.test(await m.innerText()) && /skizze=druck/.test(await m.getByLabel('Text').inputValue()), 'Mail-Dialog: Adresse der Kollegin, Text mit Link');
await m.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
{ const v = a.getByRole('dialog').filter({ hasText: 'verwerfen' }); if (await v.count()) await v.getByRole('button', { name: /Verwerfen/ }).click(); }
// der Link: öffnet die Druckvorschau beim Skizzieren
const b = await c.newPage(); b.on('pageerror', (er) => fehler.push(er.message));
await b.goto(link); const d2 = b.getByRole('dialog', { name: /Druckvorschau/ }); await d2.waitFor({ timeout: 20000 });
ok((await d2.getByRole('radio', { name: 'Skizzieren' }).getAttribute('aria-checked')) === 'true', 'Link öffnet die Druckvorschau beim Skizzieren');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
