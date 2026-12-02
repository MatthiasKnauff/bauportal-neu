// Bauzeitenplan: Drucken (Vorschau, PDF), Export (CSV, MS Project, Sicherung), Plan aus Datei einlesen – nach bzp.mjs
import { chromium } from 'playwright';
import { writeFileSync, readFileSync, statSync } from 'node:fs';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const waehle = async (wo, titel, option) => { await wo.getByRole('button', { name: new RegExp('^' + titel + ':') }).click(); await wo.page().getByRole('option', { name: option, exact: true }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bauzeitenplan'); await a.locator('.bzp-zeile').first().waitFor();
// Drucken
await a.getByRole('button', { name: 'Drucken', exact: true }).click();
const d = a.getByRole('dialog');
await d.locator('iframe').waitFor();
console.log('     ' + await d.locator('.plandruck-vorschau .still-text').innerText());
await a.waitForTimeout(500);
await a.screenshot({ path: '/tmp/pruef/bzp-druck.png' });
await waehle(d, 'Format', /^A4/); await waehle(d, 'Pfeile', 'alle');
console.log('     A4: ' + await d.locator('.plandruck-vorschau .still-text').innerText());
{ const zeilen = async () => (await d.locator('iframe').contentFrame().locator('text').allTextContents()).filter((t) => /\S/.test(t)).length;
  const fein = await zeilen(); await d.getByRole('radio', { name: 'Grob' }).check(); await a.waitForTimeout(400); const grob = await zeilen();
  ok(grob < fein, `Detail Grob druckt nur die obersten Gruppen (${grob} statt ${fein} Texte)`); await d.getByRole('radio', { name: 'Fein' }).check(); await a.waitForTimeout(300); }
const [pdf] = await Promise.all([a.waitForEvent('download', { timeout: 90000 }), d.getByRole('button', { name: 'PDF herunterladen' }).click()]);
await pdf.saveAs('/tmp/pruef/plan.pdf');
const kopf = readFileSync('/tmp/pruef/plan.pdf').subarray(0, 5).toString();
ok(kopf === '%PDF-' && statSync('/tmp/pruef/plan.pdf').size > 5000, `PDF vom Server (${pdf.suggestedFilename()}, ${statSync('/tmp/pruef/plan.pdf').size} Bytes)`);
await d.getByRole('button', { name: 'Schließen' }).click();
// Export
const lade = async (titel) => { await a.getByRole('button', { name: 'Export', exact: true }).click(); const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('menuitem', { name: titel }).click()]); const p = `/tmp/pruef/${dl.suggestedFilename()}`; await dl.saveAs(p); return readFileSync(p, 'utf8'); };
const csv = await lade('Excel / CSV'); ok(csv.includes('Nr.;Gliederung;Leistung') && csv.includes('Mauerwerk EG'), 'CSV mit Leistungen');
const xml = await lade('MS Project (XML)'); ok((xml.match(/<Task>/g) ?? []).length >= 6, 'MS-Project-XML');
const sich = await lade('Sicherung (.gantt)'); const plan = JSON.parse(sich); ok(plan.tasks.length >= 6, 'Sicherung im Format der Gantt-App');
// Einlesen: die Sicherung mit einer Leistung mehr
plan.tasks.push({ uid: 99, name: 'Außenanlagen', lvl: 0, dur: 6, preds: [{ uid: plan.tasks.length, type: 'FS', lag: 0 }] });
writeFileSync('/tmp/pruef/plan-mehr.gantt', JSON.stringify(plan));
const [wahl] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: 'Einlesen', exact: true }).click()]);
await wahl.setFiles('/tmp/pruef/plan-mehr.gantt');
await d.getByText(/Das würde sich ändern/).waitFor();
console.log('     ' + (await d.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\t/g, ' ')).join(' · '));
await d.getByRole('button', { name: 'Übernehmen' }).click();
await a.locator('.bzp-zeile', { hasText: 'Außenanlagen' }).waitFor();
ok(true, 'Plan aus Datei eingelesen: Außenanlagen ist da');
await a.screenshot({ path: '/tmp/pruef/bzp-3.png' });
console.log(fehler.length ? fehler.join('\n') : 'keine JavaScript-Fehler'); await br.close();
