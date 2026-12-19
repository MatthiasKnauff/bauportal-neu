// Plan zum Einzeichnen für Externe (18.12.2026, wieder – über das Partnerportal, hier im Bauportal mitlaufend): beim Skizzieren einer Datei
// „👥 Einladen …“ → E-Mail oder Name, „gültig bis“ mit 7/14/30 Tagen oder Datum, „Nur Link erzeugen“ bzw. „Per E-Mail einladen“; die externe
// Person trägt beim Öffnen ihren Namen ein, zeichnet, sieht ihren Strich, löscht ihn; das Büro bekommt ein To-do; zurückgezogen gilt nichts mehr.
// Läuft auf frischem Stand mit SMB-Testserver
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
{ const z = a.getByRole('row').filter({ hasText: 'Grundriss EG.pdf' }), b0 = await z.boundingBox(); await z.locator('td').nth(1).click(); await a.waitForTimeout(500); const b1 = await z.boundingBox();
  ok(b0.width === b1.width && Math.abs(b0.y - b1.y) < 1, `ein Klick lässt die Liste stehen – rechts ist schon Platz (19.12.2026; ${b0.width}→${b1.width})`); }
await a.getByRole('row').filter({ hasText: 'Grundriss EG.pdf' }).dblclick(); await a.waitForTimeout(1500);
const v = a.getByRole('dialog', { name: /Ansehen: Grundriss EG\.pdf/ }); await v.waitFor({ timeout: 15000 });
await v.getByRole('button', { name: /Skizzieren/ }).click(); await a.waitForTimeout(800);
await v.getByRole('button', { name: '👥 Einladen …' }).click();
const e = a.getByRole('dialog', { name: 'Gemeinsam skizzieren' }); await e.waitFor();
ok(await e.locator('.einladen-extern').count() === 1 && await e.getByRole('button', { name: 'Für Externe freigeben …' }).count() === 0, 'Externe ohne Anmeldung im selben Fenster');
await e.getByLabel('oder E-Mail / Name').fill('planer@extern.de');
ok(await e.getByRole('button', { name: '14 Tage' }).getAttribute('aria-pressed') === 'true', 'ab Werk 14 Tage gültig');
await e.getByRole('button', { name: '7 Tage' }).click();
await e.getByRole('button', { name: '🔗 Nur Link erzeugen' }).click(); await a.waitForTimeout(600);
const url = await e.getByLabel('Link für Externe').inputValue();
const f = (await ruf('/api/schnappschuss')).d.objekte.freigabe.find((x) => !x.geloescht && x.werte.name === 'planer@extern.de');
const in7 = new Date(Date.now() + 7 * 864e5).toLocaleDateString('sv');
ok(f && f.werte.inhalt === 'skizze' && JSON.parse(f.werte.ziel).pfad.endsWith('Grundriss EG.pdf') && String(f.werte.gueltig_bis).slice(0, 10) === in7 && url.endsWith(f.werte.schluessel), 'Link zum Einzeichnen, 7 Tage gültig – ' + (f ? f.werte.gueltig_bis : 'keiner'));
ok(await e.locator('.einladen-links .chip', { hasText: 'planer@extern.de' }).count() === 1, 'gültige Links: der neue steht da');
// die externe Person: ohne Anmeldung, Name beim Öffnen, einzeichnen
const gast = await (await br.newContext({ viewport: { width: 1300, height: 900 } })).newPage(); gast.on('pageerror', (x) => fehler.push('Gast: ' + x.message));
await gast.goto(url); await gast.waitForTimeout(1500);
ok(/Grundriss EG\.pdf/.test(await gast.locator('.partner-kopf').innerText()) && await gast.getByLabel('Ihr Name').count() === 1, 'Externe sehen den Plan ohne Anmeldung, werden nach dem Namen gefragt');
await gast.getByLabel('Ihr Name').fill('Herr Planer'); await gast.getByRole('button', { name: 'Weiter' }).click(); await gast.waitForTimeout(400);
ok(/Sie zeichnen als Herr Planer/.test(await gast.locator('.partner-kopf').innerText()), 'Name steht oben');
const seite = gast.locator('.partner-pdf canvas, .partner-pdf .pdf-seite').first(); await seite.waitFor({ timeout: 15000 });
const bb = await seite.boundingBox();
await gast.mouse.move(bb.x + 100, bb.y + 100); await gast.mouse.down(); await gast.mouse.move(bb.x + 180, bb.y + 140, { steps: 8 }); await gast.mouse.move(bb.x + 240, bb.y + 120, { steps: 8 }); await gast.mouse.up();
await gast.waitForTimeout(1500);
const st = (await ruf('/api/schnappschuss')).d.objekte.skizzenstrich.filter((x) => !x.geloescht && x.werte.partner === f.id);
ok(st.length === 1 && st[0].werte.partner_name === 'Herr Planer' && st[0].werte.ziel.endsWith('Grundriss EG.pdf'), 'Strich der externen Person im Bauportal, mit Namen');
const todo = (await ruf('/api/schnappschuss')).d.objekte.aufgabe.filter((x) => !x.geloescht && x.werte.partner === f.id);
ok(todo.length === 1 && /Neue Striche von Herr Planer/.test(todo[0].werte.titel), 'To-do für das Büro: ' + (todo[0]?.werte.titel ?? 'keins'));
const g = await (await gast.request.get(url + '/striche')).json();
ok(g.striche.length === 1 && g.striche[0].eigen === true && g.striche[0].von === 'Herr Planer', 'Partnerseite zeigt den eigenen Strich mit Namen');
// ein zweiter Strich: kein zweites To-do, solange das erste offen ist
await gast.mouse.move(bb.x + 300, bb.y + 300); await gast.mouse.down(); await gast.mouse.move(bb.x + 360, bb.y + 340, { steps: 8 }); await gast.mouse.up(); await gast.waitForTimeout(1500);
ok((await ruf('/api/schnappschuss')).d.objekte.aufgabe.filter((x) => !x.geloescht && x.werte.partner === f.id).length === 1, 'gebündelt: ein offenes To-do je Link');
await gast.getByRole('button', { name: 'Alle meine Striche löschen' }).click(); await gast.waitForTimeout(1500);
ok((await ruf('/api/schnappschuss')).d.objekte.skizzenstrich.filter((x) => !x.geloescht && x.werte.partner === f.id).length === 0, 'eigene Striche gelöscht');
const dl = await gast.request.get(url + '/datei?laden=1');
ok(dl.status() === 200 && /attachment/.test(dl.headers()['content-disposition'] ?? '') && (await dl.body()).subarray(0, 5).toString() === '%PDF-', 'Plan herunterladen');
await e.locator('.einladen-links .chip', { hasText: 'planer@extern.de' }).getByRole('button').click(); await a.waitForTimeout(500);
const f2 = (await ruf('/api/schnappschuss')).d.objekte.freigabe.find((x) => x.id === f.id);
ok(f2.werte.zurueckgezogen === true && await e.locator('.einladen-links').count() === 0, 'zurückgezogen');
ok((await gast.request.get(url + '/striche')).status() === 404 && (await gast.request.get(url + '/datei')).status() === 404, 'zurückgezogener Link zeigt nichts mehr');
// per E-Mail: der eine Mail-Dialog mit der Adresse und dem Link
await e.getByLabel('oder E-Mail / Name').fill('bauherrin@extern.de');
await e.getByRole('button', { name: '✉ Per E-Mail einladen …' }).click();
const m = a.getByRole('dialog', { name: /senden/ }); await m.waitFor();
ok(/bauherrin@extern\.de/.test(await m.innerText()) && /\/partner\//.test(await m.getByLabel('Text', { exact: true }).inputValue()), 'Mail-Dialog: Adresse und Link');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
