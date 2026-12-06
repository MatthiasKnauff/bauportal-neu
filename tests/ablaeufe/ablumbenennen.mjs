// Ablage je Dokumentart umbenannt (Entscheidung 06.12.2026: jedes Mal fragen): heißt „{projekt} 5. Protokolle“ jetzt
// „{projekt} 5. Besprechungen“, fragt die Verwaltung, ob der vorhandene Ordner in den Projekten mit umbenannt wird; die Dokumente
// folgen ihren Dateien. Gegen den SMB-Testserver, läuft auf frischem Stand (wie aufraeumensmb.mjs).
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
const p = (await ruf('/api/schnappschuss')).d.objekte.projekt[0], nr = p.werte.nummer;
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
const ordner = `A9${String(Date.now()).slice(-3)} Umbenennen`;
await bef({ objekt: 'projekt', art: 'aendern', objektId: p.id, werte: { ordner } });
const dok = randomUUID();
const r = await ruf('/api/dokument/ablegen', { id: dok, projekt: p.id, art: 'Protokoll', name: 'Protokoll 1.txt', unterordner: `${nr} 5. Protokolle`, inhalt: Buffer.from('Baubesprechung ' + Date.now()).toString('base64'), vorschau: '' });
ok(r.status === 200 && existsSync(`${SMB}/${ordner}/${nr} 5. Protokolle/Protokoll 1.txt`), 'Protokoll im Ordner „' + nr + ' 5. Protokolle“: ' + JSON.stringify(r.d).slice(0, 120));

const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
{ const wn = a.getByRole('dialog', { name: 'Was ist neu' }); await a.waitForTimeout(800); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click(); }
await a.locator('.kachel strong', { hasText: /^Verwaltung$/ }).click(); await a.getByRole('tab', { name: 'Ablage & Server' }).click(); await a.waitForTimeout(500);
await a.getByLabel('Ordner für Protokolle').fill('{projekt} 5. Besprechungen'); await a.getByLabel('Ordner für Protokolle').press('Tab');
const d = a.getByRole('dialog', { name: 'Ordner auch in den Projekten umbenennen?' }); await d.waitFor({ timeout: 8000 });
ok(new RegExp(`${nr} 5\\. Protokolle → ${nr} 5\\. Besprechungen`).test(await d.innerText()), 'Frage nennt das Projekt und den Ordner');
await d.getByRole('button', { name: 'In 1 Projekt umbenennen' }).click(); await a.waitForTimeout(2500);
ok(existsSync(`${SMB}/${ordner}/${nr} 5. Besprechungen/Protokoll 1.txt`) && !existsSync(`${SMB}/${ordner}/${nr} 5. Protokolle`), 'auf dem Dateiserver umbenannt');
const dd = (await ruf('/api/schnappschuss')).d.objekte.dokument.find((x) => x.id === dok);
ok(dd?.werte.pfad === `${nr} 5. Besprechungen/Protokoll 1.txt`, 'das Dokument folgt seiner Datei: ' + dd?.werte.pfad);
const regel = (await ruf('/api/schnappschuss')).d.objekte.ablageregel.find((x) => x.werte.rolle === 'protokolle');
ok(regel?.werte.ordner === '{projekt} 5. Besprechungen', 'Vorgabe gespeichert');
// zurück, aber diesmal „nur für neue Ablagen“
await a.getByLabel('Ordner für Protokolle').fill(''); await a.getByLabel('Ordner für Protokolle').press('Tab');
await d.waitFor({ timeout: 8000 }); await d.getByRole('button', { name: 'Nein, nur für neue Ablagen' }).click(); await a.waitForTimeout(600);
ok(existsSync(`${SMB}/${ordner}/${nr} 5. Besprechungen`), '„Nein“: der Ordner bleibt, wie er ist');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
