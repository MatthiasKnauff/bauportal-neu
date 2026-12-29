// Pläne & Dateien → Ansehen: durch PDFs blättern (Fehler 21.12.2026: schwarze Seite oder die vorige/nächste Datei statt der doppelt
// angeklickten – der Baustein PdfAnsicht zeigte beim Wechsel noch das alte Dokument und zeichnete die Seiten nicht neu).
// Läuft auf frischem Stand mit SMB-Testserver (wie alledateien.mjs)
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { aelter } from './_aelter.mjs';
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
const ordner = `pdf-${Date.now()}`;
await bef({ objekt: 'projekt', art: 'aendern', objektId: projekt, werte: { ordner } });
mkdirSync(`${SMB}/${ordner}/Pläne`, { recursive: true });
execFileSync('python3', ['-I', '-c', `
import sys
from reportlab.pdfgen import canvas
o = sys.argv[1]
for name, dunkel in (("A dunkel.pdf", True), ("B hell.pdf", False), ("C dunkel.pdf", True)):
    c = canvas.Canvas(o + "/Pläne/" + name, pagesize=(600, 400))
    if dunkel: c.setFillColorRGB(0, 0, 0); c.rect(0, 0, 600, 400, fill=1, stroke=0)
    c.setFillColorRGB(1, 0, 0); c.setFont("Helvetica", 24); c.drawString(50, 200, name); c.save()
`, `${SMB}/${ordner}`]);

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
await aelter(ctx);   // auch auf älteren iPhones und Rechnern (29.12.2026: dort blieb jede PDF leer)
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden|Gesehen/ }).first(); if (await x.count()) await x.click(); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Pläne und Dateien$/ }) }).first().click(); await a.waitForTimeout(800);
await a.locator('.platz-links .ansichten-nav').getByRole('tab', { name: /^Dateien/ }).click(); await a.waitForTimeout(1500);
await a.locator('.al-leiste').getByRole('radio', { name: '☰ Liste' }).click(); await a.waitForTimeout(300);
// Helligkeit der ersten Seite im Ansehen (0 = schwarz, 255 = weiß)
const hell = async () => a.evaluate(() => { const c = document.querySelector('.ansehen canvas.pdf-seite'); if (!c || !c.width) return -1;
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4 * 97) s += d[i]; return s / (d.length / (4 * 97)); });
const warten = async (soll) => { for (let i = 0; i < 40; i++) { const h = await hell(); if (soll === 'dunkel' ? h >= 0 && h < 60 : h > 200) return h; await a.waitForTimeout(250); } return await hell(); };
const dbl = (name) => a.locator('.platz-mitte tbody tr', { hasText: name }).first().dblclick();
await dbl('B hell.pdf'); await a.locator('.ansehen').waitFor();
let h = await warten('hell'); ok(h > 200, `Doppelklick „B hell“: helle Seite (${Math.round(h)})`);
ok(/B hell\.pdf/.test(await a.locator('.ansehen').getAttribute('aria-label')), 'Ansehen zeigt „B hell“');
await a.keyboard.press('ArrowRight'); h = await warten('dunkel'); ok(h >= 0 && h < 60, `→ „C dunkel“: dunkle Seite (${Math.round(h)})`);
await a.keyboard.press('ArrowLeft'); h = await warten('hell'); ok(h > 200, `← zurück „B hell“: helle Seite (${Math.round(h)})`);
await a.keyboard.press('ArrowLeft'); h = await warten('dunkel'); ok(h >= 0 && h < 60, `← „A dunkel“: dunkle Seite (${Math.round(h)})`);
// schnell hin und her: am Ende muss das zuletzt gewählte stehen, nicht ein Zwischenstand
await a.keyboard.press('ArrowRight'); await a.keyboard.press('ArrowRight'); await a.keyboard.press('ArrowLeft'); h = await warten('hell'); ok(h > 200, `schnell geblättert, Ende bei „B hell“ (${Math.round(h)})`);
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
await dbl('A dunkel.pdf'); await a.locator('.ansehen').waitFor(); h = await warten('dunkel'); ok(h >= 0 && h < 60 && /A dunkel/.test(await a.locator('.ansehen').getAttribute('aria-label')), `Doppelklick „A dunkel“ direkt (${Math.round(h)})`);
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
// Am Handy (Fehler 21.12.2026): beim Skizzieren im Ansehen tat „⋯“ nichts – das Menü ging hinter dem Ansehen auf
await dbl('B hell.pdf'); await a.locator('.ansehen').waitFor(); await warten('hell');
await a.setViewportSize({ width: 390, height: 800 }); await a.waitForTimeout(500);
await a.locator('.ansehen').getByRole('button', { name: /Skizzieren/ }).click(); await a.waitForTimeout(300);
await a.locator('.ansehen').getByRole('button', { name: 'Weitere Befehle' }).click(); await a.waitForTimeout(200);
const oben = await a.evaluate(() => { const m = document.querySelector('.kontextmenue button'); if (!m) return false; const r = m.getBoundingClientRect();
  return m.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
ok(oben, '⋯ beim Skizzieren am Handy: Menü liegt über dem Ansehen');
await a.keyboard.press('Escape'); await a.keyboard.press('Escape');
ok(!fehler.length, `keine Fehler in der Seite${fehler.length ? ': ' + fehler[0] : ''}`);
await br.close();
