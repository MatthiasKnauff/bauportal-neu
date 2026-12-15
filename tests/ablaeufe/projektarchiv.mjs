// Projekt archivieren (Wunsch 14.12.2026): der Status „Archiviert“ verschiebt auch den Projektordner ins Archiv der Ablage, zurück an die alte
// Stelle beim Zurückholen; Rückgängig macht beides rückgängig. Test-Dateiserver (smbimmer). Läuft nach f2.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (befehle) => a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } });
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } }]);
await a.request.post(B + '/api/ablage/kennwort', { data: { kennwort: 'geheim-geheim' } });
const pr = (await snap()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), ordner = `Prüf-Archiv-${Date.now()}`;
fs.mkdirSync(`${SMB}/${ordner}/2. Ausschreibung`, { recursive: true }); fs.writeFileSync(`${SMB}/${ordner}/2. Ausschreibung/LV.txt`, 'x');
await bef([{ objekt: 'projekt', art: 'aendern', objektId: pr.id, werte: { ordner, status: 'aktiv' } }]); await a.waitForTimeout(500);
// in der Karte des Projekts den Status auf „Archiviert“
await a.goto(`${B}/?app=verwaltung&ansicht=projekte`); await a.waitForTimeout(1500);
await a.locator('.platz-mitte tbody tr', { hasText: 'Musterprojekt' }).first().click(); await a.waitForTimeout(600);
const karte = a.locator('.platz-rechts');
{ const r = karte.getByRole('radio', { name: 'Archiviert' });
  if (await r.count()) await r.first().click(); else { await karte.getByLabel('Status').first().click(); await a.getByRole('option', { name: 'Archiviert' }).click(); }
  await a.waitForTimeout(400);
  // erst die Rückfrage – vorher ändert sich nichts
  const d = a.getByRole('dialog', { name: 'Projekt archivieren' });
  ok(await d.count() === 1 && (await snap()).projekt.find((x) => x.id === pr.id).werte.status === 'aktiv', 'Rückfrage vor dem Archivieren, Stand noch „aktiv“');
  await d.getByRole('button', { name: 'Archivieren' }).click(); await a.waitForTimeout(1500); }
let p = (await snap()).projekt.find((x) => x.id === pr.id);
ok(p.werte.status === 'archiviert' && p.werte.ordner === `Archiv/${ordner}` && fs.existsSync(`${SMB}/Archiv/${ordner}/2. Ausschreibung/LV.txt`) && !fs.existsSync(`${SMB}/${ordner}`),
  `Status „Archiviert“: Ordner nach „Archiv/${ordner}“ verschoben (${p.werte.ordner})`);
// Rückgängig: Status und Ordner wieder wie vorher
await a.keyboard.press('Escape'); await a.locator('body').click({ position: { x: 5, y: 5 } }); await a.keyboard.press('Control+z'); await a.waitForTimeout(1500);
p = (await snap()).projekt.find((x) => x.id === pr.id);
ok(p.werte.status === 'aktiv' && p.werte.ordner === ordner && fs.existsSync(`${SMB}/${ordner}/2. Ausschreibung/LV.txt`) && !fs.existsSync(`${SMB}/Archiv/${ordner}`), `Rückgängig: wieder aktiv, Ordner zurück (${p.werte.ordner}, ${p.werte.status})`);
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
