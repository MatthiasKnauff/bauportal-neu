// Projektpaket (Entscheidung 07.12.2026): ein Projekt sichern, endgültig löschen, wieder einspielen – nur Admin. Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const pr = S.projekt.find((x) => !x.geloescht && /Musterprojekt/.test(x.werte.name)), lvVorher = S.lv.filter((x) => x.werte.projekt === pr.id).length, posVorher = S.lv_position.filter((x) => x.werte.projekt === pr.id).length;
ok(lvVorher > 0 && posVorher > 0, `vorher: ${lvVorher} LVs, ${posVorher} Positionen`);
// ohne Paket: Löschen gesperrt
ok((await a.request.post(`${B}/api/projektpaket/${pr.id}/loeschen`, { data: {} })).status() >= 400, 'ohne Paket kein endgültiges Löschen');
const r = await a.request.get(`${B}/api/projektpaket/${pr.id}`), paket = await r.body();
ok(r.status() === 200 && /\.bauportal/.test(r.headers()['content-disposition'] ?? '') && paket.length > 200, `Paket heruntergeladen (${paket.length} Bytes)`);
ok((await (await a.request.get(`${B}/api/projektpaket/${pr.id}/stand`)).json()).aktuell === true, 'Paket aktuell');
// danach geändert → erst neu herunterladen
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt', art: 'aendern', objektId: pr.id, werte: { ort: 'Essen' } }] } });
ok((await (await a.request.get(`${B}/api/projektpaket/${pr.id}/stand`)).json()).aktuell === false, 'nach einer Änderung: Paket nicht mehr aktuell');
const paket2 = await (await a.request.get(`${B}/api/projektpaket/${pr.id}`)).body();
const l = await a.request.post(`${B}/api/projektpaket/${pr.id}/loeschen`, { data: {} });
ok(l.status() === 200 && (await l.json()).eintraege > posVorher, 'endgültig gelöscht');
S = await snap();
ok(!S.projekt.some((x) => x.id === pr.id) && !S.lv_position.some((x) => x.werte.projekt === pr.id), 'Projekt und Positionen sind aus der Datenbank');
const e = await a.request.post(`${B}/api/projektpaket/einspielen`, { headers: { 'content-type': 'application/gzip' }, data: paket2 });
ok(e.status() === 200, 'Paket eingespielt: ' + JSON.stringify(await e.json()));
S = await snap();
ok(S.projekt.some((x) => x.id === pr.id && x.werte.ort === 'Essen') && S.lv.filter((x) => x.werte.projekt === pr.id).length === lvVorher && S.lv_position.filter((x) => x.werte.projekt === pr.id).length === posVorher, 'wieder da – mit denselben Kennungen');
ok((await a.request.post(`${B}/api/projektpaket/einspielen`, { headers: { 'content-type': 'application/gzip' }, data: paket2 })).status() >= 400, 'zweimal einspielen: abgelehnt (schon da)');
// Oberfläche: Verwaltung → Datensicherung, Karte „Einzelnes Projekt“
await a.goto(B + '/?app=verwaltung&ansicht=sicherung'); await a.waitForTimeout(1500);
ok(await a.getByText('Einzelnes Projekt', { exact: true }).count() >= 1 && await a.getByRole('button', { name: 'Paket einspielen …' }).count() === 1, 'Verwaltung → Datensicherung: „Einzelnes Projekt“');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
