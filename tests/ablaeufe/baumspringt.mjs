// Baum-Baustein: Auf- und Zuklappen baut die Zeilen nicht neu – der Baum bleibt stehen, wo er ist (08.12.2026: „hier springt wieder der Baum beim Öffnen“,
// Kataloge). Geprüft am Ordnerbaum von „Alle Dateien“ (Test-Dateiserver) – derselbe Baustein.
// Zeit gruppiert (Diese Woche · Älter), Details mit den Angaben aus der Datei (Fotodaten, Ort, PDF-Format) und „Pfad kopieren“, „Stand“.
// Läuft auf frischem Stand mit SMB-Testserver (wie partnerdateien.mjs)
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
const ordner = `alle-${Date.now()}`;
await bef({ objekt: 'projekt', art: 'aendern', objektId: projekt, werte: { ordner } });
for (let i = 10; i < 50; i++) mkdirSync(`${SMB}/${ordner}/Ordner ${i}/Unter/Tiefer`, { recursive: true });
const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 600 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden|Gesehen/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Pläne und Dateien$/ }) }).first().click(); await a.waitForTimeout(800);
await a.locator('.platz-links .ansichten-nav').getByRole('tab', { name: /^Dateien/ }).click(); await a.waitForTimeout(1500);
const baum = a.locator('.alle-baum [role=tree]').first(); await baum.waitFor();
const zu = baum.locator('[role=treeitem][aria-expanded=false]');
ok(await zu.count() > 20, 'Äste zum Aufklappen da: ' + await zu.count());
const ast = baum.locator('[role=treeitem]', { hasText: 'Ordner 45' }).first(); await ast.scrollIntoViewIfNeeded();
const vorher = await baum.evaluate((b) => { const r = (function f(x) { return !x || x.scrollHeight > x.clientHeight + 4 ? x : f(x.parentElement); })(b); b.querySelectorAll('[role=treeitem]').forEach((z) => { z.dataset.alt = '1'; }); window.__r = r; return { top: r?.scrollTop ?? 0, n: b.querySelectorAll('[role=treeitem]').length }; });
await ast.locator('button').first().click(); await a.waitForTimeout(400);
const nachher = await baum.evaluate((b) => ({ top: window.__r?.scrollTop ?? 0, n: b.querySelectorAll('[role=treeitem]').length, alt: b.querySelectorAll('[role=treeitem][data-alt]').length }));
ok(nachher.n > vorher.n, `aufgeklappt: ${vorher.n} → ${nachher.n} Zeilen`);
ok(nachher.alt === vorher.n, `die vorhandenen Zeilen sind dieselben geblieben (${nachher.alt} von ${vorher.n})`);
ok(nachher.top === vorher.top && vorher.top > 0, `der Baum steht noch an derselben Stelle (${vorher.top} → ${nachher.top})`);
ok(!fehler.length, 'keine Fehler: ' + fehler.join(' | '));
await br.close();
