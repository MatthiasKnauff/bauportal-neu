// Partnerportal Stufe 2: Dateien aus dem Projektordner freigeben (Pläne & Dateien → Datei → „Freigeben …“, weitere dazunehmen) –
// ohne Anmeldung ansehen und herunterladen, nur die freigegebenen. Läuft auf frischem Stand (wie vorschau.mjs, SMB-Testserver)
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
const ordner = `partner-${Date.now()}`;
await bef({ objekt: 'projekt', art: 'aendern', objektId: projekt, werte: { ordner } });
mkdirSync(`${SMB}/${ordner}/Pläne`, { recursive: true });
execFileSync('python3', ['-I', '-c', `
import sys
from PIL import Image
import pypdfium2 as pdfium
o = sys.argv[1]
Image.new("RGB", (1200, 800), (30, 90, 200)).save(o + "/Pläne/Ansicht Nord.jpg", "JPEG")
d = pdfium.PdfDocument.new(); d.new_page(842, 595); d.save(o + "/Pläne/Grundriss EG.pdf")
open(o + "/Pläne/Geheim.txt", "w").write("nicht freigegeben")
`, `${SMB}/${ordner}`]);

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
await ctx.addInitScript(() => { try { localStorage.setItem('bp.dateien.form', 'liste'); } catch { /* Seiten ohne Speicher */ } });   // Dateien als Liste (ab Werk Kacheln M)
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Pläne und Dateien$/ }) }).first().click(); await a.waitForTimeout(1000);
await a.getByRole('treeitem', { name: /Pläne/ }).first().click().catch(async () => { await a.getByText('Pläne', { exact: true }).first().click(); }); await a.waitForTimeout(1000);
await a.getByRole('row').filter({ hasText: 'Grundriss EG.pdf' }).click(); await a.waitForTimeout(500);
await a.getByRole('button', { name: 'Freigeben …' }).click();
const d = a.getByRole('dialog', { name: 'Dokumente und Fotos freigeben' }); await d.waitFor();
ok(await d.locator('.mail-datei', { hasText: 'Grundriss EG.pdf' }).count() === 1, 'die gewählte Datei ist dabei');
await d.getByRole('button', { name: 'Weitere aus dem Projektordner …' }).click();
const of = a.getByRole('dialog', { name: 'Datei im Projektordner wählen' }); await of.waitFor();
await of.getByRole('button', { name: /Pläne/ }).click(); await a.waitForTimeout(800);
await of.getByRole('button', { name: /Ansicht Nord\.jpg/ }).click(); await a.waitForTimeout(300);
ok(await d.locator('.mail-datei').count() === 2, 'weitere Datei dazugenommen');
await d.getByLabel('oder Name').fill('Bauherrin Schulz');
await d.getByRole('button', { name: 'Link anlegen' }).click(); await a.waitForTimeout(800);
const f = (await ruf('/api/schnappschuss')).d.objekte.freigabe.find((x) => !x.geloescht && x.werte.name === 'Bauherrin Schulz');
ok(f && f.werte.inhalt === 'dokumente' && JSON.parse(f.werte.ziel).length === 2, 'Freigabe mit zwei Dateien');

const gast = await (await br.newContext()).newPage();
const s = f.werte.schluessel;
await gast.goto(`${B}/partner/${s}`);
const text = await gast.locator('body').innerText();
ok(/Grundriss EG\.pdf/.test(text) && /Ansicht Nord\.jpg/.test(text) && !/Geheim/.test(text), 'Seite zeigt genau die freigegebenen Dateien');
const p0 = await gast.request.get(`${B}/partner/${s}/datei/0`), p1 = await gast.request.get(`${B}/partner/${s}/datei/1?laden=1`);
ok(p0.ok() && p0.headers()['content-type'] === 'application/pdf' && /inline/.test(p0.headers()['content-disposition']), 'PDF ansehen');
ok(p1.ok() && /attachment/.test(p1.headers()['content-disposition']), 'Foto herunterladen');
ok((await gast.request.get(`${B}/partner/${s}/vorschau/1`)).ok(), 'Vorschaubild');
ok((await gast.request.get(`${B}/partner/${s}/datei/2`)).status() === 404, 'nichts darüber hinaus');
// Stufe 3: Pläne zum Einzeichnen – Freigabe mit Schalter, Seite mit PDF und Zeichenebene, Striche mit der Freigabe als Absender
await d.getByLabel('oder Name').fill('Statiker Berg');
await d.getByRole('switch', { name: /Pläne zum Einzeichnen/ }).click();
await d.getByRole('button', { name: 'Link anlegen' }).click(); await a.waitForTimeout(800);
const fp = (await ruf('/api/schnappschuss')).d.objekte.freigabe.find((x) => !x.geloescht && x.werte.name === 'Statiker Berg');
ok(fp?.werte.inhalt === 'plaene', 'Freigabe „Pläne zum Einzeichnen“');
const sp = fp.werte.schluessel;
await gast.goto(`${B}/partner/${sp}`);
ok(await gast.getByRole('link', { name: /einzeichnen/ }).count() === 1, 'PDF mit „Ansehen & einzeichnen“, Foto ohne');
// ein Strich des Büros auf demselben Plan
const pfad = JSON.parse(fp.werte.ziel).find((x) => /\.pdf$/.test(x.name)).pfad;
await bef({ objekt: 'skizzenstrich', art: 'anlegen', objektId: randomUUID(), werte: { projekt, ziel: `datei:${pfad}`, anker: 'ziel:seite:1', form: 'kreis', farbe: '#1d6fd6', punkte: '[[100,100],[200,160]]', zeit: new Date().toISOString() } });
const nr = JSON.parse(fp.werte.ziel).findIndex((x) => /\.pdf$/.test(x.name));
gast.on('pageerror', (e) => fehler.push(e.message));
await gast.goto(`${B}/partner/${sp}/skizze/${nr}`); await gast.locator('.pdf-blatt').first().waitFor({ timeout: 30000 }); await gast.waitForTimeout(1500);
ok(/Sie zeichnen als Statiker Berg/.test(await gast.locator('.partner-kopf').innerText()), 'Seite mit Plan, Name der Partner:in');
ok(/<ellipse/.test(await gast.locator('.skizzenebene').innerHTML()), 'der Strich des Büros ist zu sehen');
const r = await gast.locator('.pdf-blatt').first().boundingBox();
await gast.mouse.move(r.x + 120, r.y + 120); await gast.mouse.down();
for (let k = 1; k <= 8; k++) await gast.mouse.move(r.x + 120 + k * 15, r.y + 120 + (k % 2) * 12);
await gast.mouse.up(); await gast.waitForTimeout(1200);
const st = (await ruf('/api/schnappschuss')).d.objekte.skizzenstrich.filter((x) => !x.geloescht && x.werte.ziel === `datei:${pfad}`);
const meiner = st.find((x) => x.werte.partner === fp.id), buero = st.find((x) => !x.werte.partner);
ok(meiner && meiner.werte.form === 'stift' && !meiner.werte.von, 'Strich der Partner:in mit der Freigabe als Absender – im Büro sofort da');
ok((await gast.request.delete(`${B}/partner/${sp}/striche/${nr}/${buero.id}`)).status() === 403, 'Striche des Büros lassen sich nicht löschen');
await gast.getByRole('button', { name: 'Meinen letzten Strich löschen' }).click(); await gast.waitForTimeout(1200);
ok(!(await ruf('/api/schnappschuss')).d.objekte.skizzenstrich.find((x) => x.id === meiner.id && !x.geloescht), 'eigenen Strich wieder gelöscht');
ok((await gast.request.post(`${B}/partner/${s}/striche/0`, { data: { anker: 'ziel:seite:1', form: 'stift', punkte: [[1, 1], [2, 2]] } })).status() === 404, 'ohne „Einzeichnen“ keine Striche');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
