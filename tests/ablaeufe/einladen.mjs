// Gemeinsam skizzieren – einladen (wie bisher „Gemeinsam markieren“): beim Skizzieren „👥 Einladen …“, Kolleg:innen antippen → bei ihnen
// erscheint in jeder App „Mitmachen · Später“, auf Wunsch dazu der eine Mail-Dialog mit ihren Adressen und dem Link; Link kopieren, WhatsApp;
// der Link öffnet genau diese Druckvorschau beim Skizzieren; wer mitmacht, steht als „Gerade dabei“ in der Leiste. Läuft nach bautagebuch.mjs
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
const petra = e.getByRole('button', { name: 'Petra Prüf', exact: true });
ok(await petra.count() === 1, 'Kolleg:innen zur Wahl');
ok(!(await e.getByRole('checkbox', { name: /zusätzlich per E-Mail/ }).isChecked()), 'zusätzlich per E-Mail: ab Werk aus (18.12.2026)');
await e.getByRole('checkbox', { name: /zusätzlich per E-Mail/ }).check(); await petra.click(); await e.getByRole('button', { name: 'Einladen', exact: true }).click();
const m = a.getByRole('dialog', { name: 'Zum gemeinsamen Skizzieren einladen' }); await m.waitFor();
ok(/petra@buero\.de/.test(await m.innerText()) && /skizze=druck/.test(await m.getByLabel('Text', { exact: true }).inputValue()), 'Mail-Dialog: Adresse der Kollegin, Text mit Link');
await m.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
{ const v = a.getByRole('dialog').filter({ hasText: 'verwerfen' }); if (await v.count()) await v.getByRole('button', { name: /Verwerfen/ }).click(); }
// der Link: öffnet die Druckvorschau beim Skizzieren
const b = await c.newPage(); b.on('pageerror', (er) => fehler.push(er.message));
await b.goto(link); const d2 = b.getByRole('dialog', { name: /Druckvorschau/ }); await d2.waitFor({ timeout: 20000 });
ok((await d2.getByRole('radio', { name: 'Skizzieren' }).getAttribute('aria-checked')) === 'true', 'Link öffnet die Druckvorschau beim Skizzieren');
// im Bauportal einladen (ohne Mail): Anna sieht den Hinweis, „Mitmachen“ öffnet das Blatt; bei mir steht sie als „Gerade dabei“
const ein = async (x) => { const p = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); p.on('pageerror', (er) => fehler.push(x + ': ' + er.message));
  await p.goto(B); await p.getByLabel('Anmeldename').fill(x); await p.getByLabel('Kennwort').fill('anna-kennwort-1'); await p.getByRole('button', { name: 'Anmelden' }).click(); await p.locator('.st-raster').waitFor(); await p.waitForTimeout(800);
  const wn = p.getByRole('dialog', { name: 'Was ist neu' }); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click(); return p; };
const an = await ein('anna');
await d.getByRole('button', { name: '👥 Einladen …' }).click(); await e.waitFor();
await a.waitForTimeout(600);
ok(/\bda\b/.test(await e.getByRole('button', { name: 'Anna', exact: true }).getAttribute('class')) && !/\bda\b/.test(await e.getByRole('button', { name: 'Petra Prüf', exact: true }).getAttribute('class')), 'Anna ist als „gerade angemeldet“ markiert, Petra nicht');
await e.getByRole('button', { name: 'Anna', exact: true }).click(); await e.getByRole('checkbox', { name: /zusätzlich per E-Mail/ }).uncheck();
await e.getByRole('button', { name: 'Einladen', exact: true }).click(); await e.waitFor({ state: 'detached' });
ok(await a.getByRole('dialog', { name: 'Zum gemeinsamen Skizzieren einladen' }).count() === 0, 'ohne Mail: kein Mail-Dialog');
const h = an.locator('.einladung-hinweis'); await h.waitFor({ timeout: 8000 });
ok(/Matthias.*möchte mit dir „.+“ gemeinsam ansehen und skizzieren/.test(await h.innerText()), 'Anna: Hinweis „… möchte mit dir … skizzieren“');
await h.getByRole('button', { name: 'Mitmachen' }).click();
const da = an.getByRole('dialog', { name: /Druckvorschau/ }); await da.waitFor({ timeout: 20000 });
ok((await da.getByRole('radio', { name: 'Skizzieren' }).getAttribute('aria-checked')) === 'true' && await an.locator('.einladung-hinweis').count() === 0, 'Mitmachen: Druckvorschau beim Skizzieren, Hinweis weg');
await a.waitForTimeout(2500);
{ const t = await d.locator('.skizze-dabei').innerText().catch(() => ''); ok(/Gerade dabei:[\s\S]*Anna/.test(t), 'bei mir: „Gerade dabei: Anna“ ' + t); if (!t) { console.log((await d.locator('.skizze-werkzeug').innerText().catch(() => 'kein werkzeug')).slice(0, 400)); console.log(await an.locator('.skizze-werkzeug').innerText().catch(() => 'anna kein werkzeug')); } }
// zurückziehen (18.12.2026): Petra eingeladen (ohne Mail), im Fenster „Eingeladen, noch nicht dabei: Petra Prüf ✕“ – ✕ nimmt die Einladung zurück
await d.getByRole('button', { name: '👥 Einladen …' }).click(); await e.waitFor();
await e.getByRole('button', { name: 'Petra Prüf', exact: true }).click(); await e.getByRole('checkbox', { name: /zusätzlich per E-Mail/ }).uncheck();
await e.getByRole('button', { name: 'Einladen', exact: true }).click(); await e.waitFor({ state: 'detached' });
await d.getByRole('button', { name: '👥 Einladen …' }).click(); await e.waitFor(); await a.waitForTimeout(800);
ok(/Eingeladen, noch nicht dabei:[\s\S]*Petra Prüf/.test(await e.innerText()), 'offene Einladung steht im Fenster');
await e.getByRole('button', { name: 'Einladung an Petra Prüf zurückziehen' }).click(); await a.waitForTimeout(800);
ok(!/Eingeladen, noch nicht dabei/.test(await e.innerText()), '✕: Einladung zurückgezogen');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
