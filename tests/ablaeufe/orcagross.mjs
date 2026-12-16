// Viele ORCA-LVs auf einmal (16.12.2026: 18 LVs aus einer 300-MB-Datei – „Diese Seite antwortet nicht“, minutenlang): 18 LVs mit je 300 Positionen
// anlegen – die Seite bleibt bedienbar, der Schritt ist schnell im Gerät, der Server hat danach alle. Antwort des Servers erfunden (nach f2).
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const lang = 'Ausführung nach DIN 18300, einschließlich aller Nebenleistungen, Vorhaltung, Entsorgung und Dokumentation. '.repeat(3);
const gewerke = Array.from({ length: 18 }, (_, g) => ({ id: `g${g}`, oz: String(10 + g), name: `Gewerk ${g + 1}`, bieter: [{ nr: 1, name: 'Firma A', datum: '', summe: 1, guenstig: true }],
  zeilen: Array.from({ length: 300 }, (_, i) => ({ id: `z${g}-${i}`, oz: i % 30 === 0 ? `${String(i / 30 + 1).padStart(2, '0')}` : `${String(Math.floor(i / 30) + 1).padStart(2, '0')}.${String((i % 30) * 10).padStart(4, '0')}`, ozOrca: '',
    art: i % 30 === 0 ? 'titel' : 'normal', kurztext: `Leistung ${i}`, langtext: i % 30 === 0 ? '' : lang, menge: i % 30 === 0 ? null : 10 + i, einheit: 'm2', preise: { 1: 12.5 } })) }));
await a.route('**/api/ava/orca', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ name: 'Gross', gewerke }) }));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
{ const g = a.getByRole('dialog', { name: 'Was ist neu' }).getByRole('button', { name: 'Gesehen' }); if (await g.count()) await g.click(); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.goto('http://localhost:8000/?app=ava&ansicht=lv'); await a.waitForTimeout(1500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click();
const d = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await d.waitFor();
await d.getByText('Aus einer Datei', { exact: true }).click();
const wahl = a.waitForEvent('filechooser'); await d.getByRole('button', { name: 'Datei wählen …' }).click();
await (await wahl).setFiles({ name: 'Gross.ava', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
const o = a.getByRole('dialog', { name: /ORCA einlesen/ }); await o.waitFor();
await o.locator('.orca-wahl-kopf').getByRole('checkbox').check(); await o.getByRole('button', { name: '18 LVs anlegen' }).waitFor();
// wie lange der Browser beim Anlegen blockiert: ein Zeitgeber alle 50 ms misst die längste Lücke
await a.evaluate(() => { const w = window; w.__luecke = 0; let t = performance.now(); w.__uhr = setInterval(() => { const n = performance.now(); w.__luecke = Math.max(w.__luecke, n - t); t = n; }, 50); });
const t0 = Date.now();
await o.getByRole('button', { name: '18 LVs anlegen' }).click(); await o.waitFor({ state: 'detached', timeout: 120000 });
const imGeraet = Date.now() - t0;
const luecke = await a.evaluate(() => window.__luecke);
let n = 0, t1 = Date.now();
for (; Date.now() - t1 < 180000;) { const s = await (await a.request.get('http://localhost:8000/api/schnappschuss')).json(); n = s.objekte.lv_position.filter((x) => !x.geloescht && String(x.werte.herkunft ?? '').includes('Gross.ava')).length; if (n >= 18 * 290) break; await a.waitForTimeout(1000); }
const gesamt = Date.now() - t0, luecke2 = await a.evaluate(() => window.__luecke);
console.log(`     im Gerät ${imGeraet} ms, längste Blockade ${Math.round(luecke)} ms, beim Server ${gesamt} ms (${n} Positionen), längste Blockade insgesamt ${Math.round(luecke2)} ms`);
ok(n === 18 * 290, `alle ${18 * 290} Positionen beim Server (${n})`);
ok(imGeraet < 8000, `18 LVs mit 5400 Zeilen im Gerät angelegt in ${imGeraet} ms`);
ok(gesamt < 90000, `beim Server nach ${Math.round(gesamt / 1000)} s`);
ok(!fehler.length, fehler.length ? `JavaScript-Fehler: ${fehler.join(' | ')}` : 'keine JavaScript-Fehler');
await br.close();
