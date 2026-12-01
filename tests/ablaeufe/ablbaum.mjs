// Ablegen: „Ordner im Projektordner“ zeigt immer den Baum des Projektordners (Baum-Baustein), der Vorschlag ist gewählt und aufgeklappt (Test-Dateiserver)
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } },
  { objekt: 'projekt', art: 'aendern', objektId: p, werte: { ordner: '2026-01 Musterprojekt' } }]);
await a.request.post(B + '/api/ablage/kennwort', { data: { kennwort: 'geheim-geheim' } });
for (const d of ['Rechnungen/Alt', 'Pläne', 'Schriftverkehr']) fs.mkdirSync(`${SMB}/2026-01 Musterprojekt/${d}`, { recursive: true });
await a.waitForTimeout(600);
const pdf = fs.readFileSync('/tmp/pruef/bsp.pdf').toString('base64');
await a.evaluate(async (b64) => {
  const f = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'Rechnung 17.pdf', { type: 'application/pdf' });
  const dt = new DataTransfer(); dt.items.add(f);
  for (const t of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
}, pdf);
const d = a.getByRole('dialog').filter({ hasText: 'Ablegen' }).last(); await d.waitFor();
const baum = d.getByRole('tree', { name: 'Ordnerbaum des Projektordners' }); await baum.waitFor({ timeout: 30000 }); await a.waitForTimeout(1500);
const eingabe = d.getByLabel('Ordner im Projektordner');
const vorschlag = await eingabe.inputValue();
const sel = baum.locator('[role=treeitem][aria-selected=true]');
ok(await sel.count() === 1 && (await sel.innerText()).includes(vorschlag.split('/').pop()), `Vorschlag „${vorschlag}“ im Baum gewählt: ${await sel.innerText().catch(() => '')}`);
ok(/Rechnungen/.test(await baum.innerText()) && /Schriftverkehr/.test(await baum.innerText()), 'Baum zeigt die Ordner des Projektordners');
await d.screenshot({ path: '/tmp/pruef/ablbaum.png' }); await baum.getByRole('treeitem', { name: /Schriftverkehr/ }).click();
ok(await eingabe.inputValue() === 'Schriftverkehr', 'Klick im Baum wählt den Ordner');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
