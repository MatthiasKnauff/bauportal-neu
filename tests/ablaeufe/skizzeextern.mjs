// Gemeinsam skizzieren – Externe ohne Anmeldung im selben Fenster (wie bisher): beim Skizzieren einer Datei „👥 Einladen …“ → E-Mail oder
// Name, Gültigkeit 1/7/30 Tage, „Nur Link erzeugen“ bzw. „Per E-Mail einladen“, gültige Links mit Zurückziehen; Kolleg:innen, die gerade
// angemeldet sind, sind markiert. Läuft auf frischem Stand mit SMB-Testserver (wie partnerdateien.mjs)
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
const projekt = (await ruf('/api/schnappschuss')).d.objekte.projekt[0].id;
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
const ordner = `extern-${Date.now()}`;
await bef({ objekt: 'projekt', art: 'aendern', objektId: projekt, werte: { ordner } });
mkdirSync(`${SMB}/${ordner}/Pläne`, { recursive: true });
execFileSync('python3', ['-I', '-c', `
import sys
import pypdfium2 as pdfium
d = pdfium.PdfDocument.new(); d.new_page(842, 595); d.save(sys.argv[1] + "/Pläne/Grundriss EG.pdf")
`, `${SMB}/${ordner}`]);

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 950 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
await ctx.addInitScript(() => { try { localStorage.setItem('bp.dateien.form', 'liste'); } catch { /* Seiten ohne Speicher */ } });   // Dateien als Liste (ab Werk Kacheln M)
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden|Gesehen/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Pläne und Dateien$/ }) }).first().click(); await a.waitForTimeout(1000);
await a.getByRole('treeitem', { name: /Pläne/ }).first().click().catch(async () => { await a.getByText('Pläne', { exact: true }).first().click(); }); await a.waitForTimeout(1000);
await a.getByRole('row').filter({ hasText: 'Grundriss EG.pdf' }).dblclick(); await a.waitForTimeout(1500);
const v = a.getByRole('dialog', { name: /Ansehen: Grundriss EG\.pdf/ }); await v.waitFor({ timeout: 15000 });
await v.getByRole('button', { name: /Skizzieren/ }).click(); await a.waitForTimeout(800);
await v.getByRole('button', { name: '👥 Einladen …' }).click();
const e = a.getByRole('dialog', { name: 'Gemeinsam skizzieren' }); await e.waitFor();
ok(await e.locator('.einladen-extern').count() === 1 && await e.getByRole('button', { name: 'Für Externe freigeben …' }).count() === 0, 'Externe ohne Anmeldung im selben Fenster');
await e.getByLabel('oder E-Mail / Name').fill('planer@extern.de');
await e.getByRole('button', { name: '1 Tag gültig' }).click();
await e.getByRole('button', { name: '🔗 Nur Link erzeugen' }).click(); await a.waitForTimeout(600);
const url = await e.getByLabel('Link für Externe').inputValue();
const f = (await ruf('/api/schnappschuss')).d.objekte.freigabe.find((x) => !x.geloescht && x.werte.name === 'planer@extern.de');
const morgen = new Date(Date.now() + 864e5).toLocaleDateString('sv');
ok(f && f.werte.inhalt === 'plaene' && String(f.werte.gueltig_bis).slice(0, 10) === morgen && url.endsWith(f.werte.schluessel), 'Link zum Einzeichnen, 1 Tag gültig – ' + (f ? f.werte.gueltig_bis : 'keiner'));
const gast = await (await br.newContext()).newPage();
await gast.goto(url); ok(/Grundriss EG\.pdf/.test(await gast.locator('body').innerText()), 'Externe sehen die Datei ohne Anmeldung');
ok(await e.locator('.einladen-links .chip', { hasText: 'planer@extern.de' }).count() === 1, 'gültige Links: der neue steht da');
await e.locator('.einladen-links .chip', { hasText: 'planer@extern.de' }).getByRole('button').click(); await a.waitForTimeout(500);
const f2 = (await ruf('/api/schnappschuss')).d.objekte.freigabe.find((x) => x.id === f.id);
ok(f2.werte.zurueckgezogen === true && await e.locator('.einladen-links').count() === 0, 'zurückgezogen');
ok((await gast.request.get(url)).status() >= 400 || !/Grundriss EG\.pdf/.test(await (await gast.request.get(url)).text()), 'zurückgezogener Link zeigt nichts mehr');
// per E-Mail: der eine Mail-Dialog mit der Adresse und dem Link
await e.getByLabel('oder E-Mail / Name').fill('bauherrin@extern.de');
await e.getByRole('button', { name: '✉ Per E-Mail einladen' }).click();
const m = a.getByRole('dialog', { name: /senden/ }); await m.waitFor();
ok(/bauherrin@extern\.de/.test(await m.innerText()) && /\/partner\//.test(await m.getByLabel('Text', { exact: true }).inputValue()), 'Mail-Dialog: Adresse und Link');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
