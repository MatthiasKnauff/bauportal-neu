// Pläne und Dateien am Handy (Entscheidung 18.12.2026): Zeilen mit Vorschaubild, lange tippen wählt, unten die Leiste mit Löschen
// (wie am PC in den Papierkorb des Projektordners). Test-Dateiserver wie planversand.mjs. Läuft nach f2.mjs
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ ...devices['Pixel 7'] })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.waitForTimeout(2000);
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = S.projekt.find((p) => /Musterprojekt/.test(p.werte.name));
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } }]);
await a.request.post(B + '/api/ablage/kennwort', { data: { kennwort: 'geheim-geheim' } });
const ordner = `Handy-${Date.now()}`, w = `${SMB}/${ordner}`; fs.mkdirSync(`${w}/9. Pläne`, { recursive: true }); fs.mkdirSync(`${w}/4. Schriftverkehr`, { recursive: true });
const pdf = fs.readFileSync(new URL('../daten/anlage_i_2.pdf', import.meta.url));
for (const n of ['A526 5.1.1.2 INDEX B Grundriss EG.pdf', 'A526 ELT 5.1.1.3 Elektro OG.pdf', 'A526 5.1.3.1 Schnitt A-A.pdf', 'Baustelleneinrichtung.pdf']) fs.writeFileSync(`${w}/9. Pläne/${n}`, pdf);
fs.writeFileSync(`${w}/4. Schriftverkehr/Protokoll Baubesprechung 3.pdf`, pdf);
await bef([{ objekt: 'projekt', art: 'aendern', objektId: pr.id, werte: { ordner } }]);
await a.goto(B + `/?app=dateien&ansicht=plaene`); await a.waitForTimeout(1500); await a.getByRole('button', { name: /Projekt wählen/ }).first().click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(4000);
const zeilen = a.locator('.kachelliste-eintrag');
ok(await zeilen.count() === 4 && await a.locator('.datei-kachel.zeile').count() === 4, 'Pläne am Handy: vier Zeilen mit Bild');
ok(/5\.1\.1\.2 · Ausführungsplan/.test(await zeilen.filter({ hasText: 'Grundriss EG' }).innerText()), 'Zeile: Nummer · Phase · Datum');
// lange tippen wählt, die Leiste unten bietet Versenden und Löschen
const lang = async (el) => { await el.evaluate(async (n) => { const r = n.getBoundingClientRect(), o = { pointerType: 'touch', isPrimary: true, bubbles: true, clientX: r.left + 40, clientY: r.top + 20 }; n.dispatchEvent(new PointerEvent('pointerdown', o)); await new Promise((f) => setTimeout(f, 700)); n.dispatchEvent(new PointerEvent('pointerup', o)); }); await a.waitForTimeout(300); };
await lang(zeilen.filter({ hasText: 'Schnitt A-A' }));
const leiste = a.getByRole('toolbar', { name: 'Auswahl' });
ok(await leiste.count() === 1 && /1 von 4 gewählt/.test(await leiste.innerText()) && await leiste.getByRole('button', { name: 'Löschen' }).count() === 1, 'lange tippen: gewählt, Leiste mit Löschen');
await leiste.getByRole('button', { name: 'Löschen' }).click(); await a.waitForTimeout(2500);
ok(!fs.existsSync(`${w}/9. Pläne/A526 5.1.3.1 Schnitt A-A.pdf`), 'gelöscht: der Plan ist nicht mehr im Ordner (Papierkorb)');
await a.screenshot({ path: '/tmp/pruef/handy-plaene.png' });
await a.goto(B + `/?app=dateien&ansicht=alle`); await a.waitForTimeout(4000);
await a.screenshot({ path: '/tmp/pruef/handy-dateien.png' });
fs.rmSync(w, { recursive: true, force: true });
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
