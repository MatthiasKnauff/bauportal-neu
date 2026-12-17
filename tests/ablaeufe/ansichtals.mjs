// Ansicht als … (Entscheidung 14.12.2026): Admin sieht das Bauportal als Rolle oder Person – nur ansehen, protokolliert. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const rolle = S.rolle.find((r) => !r.geloescht && /Mitarbeiter/.test(r.werte.titel));
const vorher = await (await a.request.get(B + '/api/zustand')).json();
// über das Benutzermenü: Rolle wählen, ansehen
await a.locator('.kopf-person').click(); await a.getByRole('menuitem', { name: 'Ansicht als …' }).click();
const d = a.getByRole('dialog', { name: 'Ansicht als …' }); await d.waitFor();
await d.getByRole('radio', { name: 'Rolle' }).click(); await d.locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: rolle.werte.titel }).first().click();
await d.getByRole('button', { name: 'Ansehen' }).click(); await a.waitForLoadState(); await a.locator('.ansicht-als').waitFor({ timeout: 10000 });
{ const t = (await a.locator('.ansicht-als').innerText()).replace(/\s+/g, ' '); ok(/Ansicht als Rolle .*nur ansehen/.test(t), 'roter Hinweis oben: Ansicht als Rolle, nur ansehen – ' + t); }
const z = await (await a.request.get(B + '/api/zustand')).json();
ok(z.benutzer.als?.titel.includes(rolle.werte.titel) && z.sichtKennung !== vorher.sichtKennung, 'der Server sieht die Sitzung als diese Rolle (andere Rechte)');
ok(vorher.rechte.zeit_person?.lesen === true && z.rechte.zeit_person?.lesen === false, 'Rechte der Rolle: Arbeitszeitmodelle nicht lesbar');
const w = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'anlegen', objektId: crypto.randomUUID(), werte: { name: 'Darf nicht', art: 'firma' } }] } });
ok(w.status() === 403, 'nur ansehen: Änderungen abgelehnt');
// Fehler 17.12.2026: in der Ansicht als … kam alle 5 s „Senden fehlgeschlagen – ich versuche es erneut“ – das Gerät sendet nichts und wiederholt nichts
await a.locator('.kachel').first().click().catch(() => {}); await a.waitForTimeout(6000);
ok(await a.getByText('Senden fehlgeschlagen').count() === 0, 'Ansicht als: keine Meldung „Senden fehlgeschlagen“');
await a.locator('.ansicht-als').getByRole('button', { name: 'Beenden' }).click(); await a.waitForTimeout(2500);
ok(await a.locator('.ansicht-als').count() === 0 && !(await (await a.request.get(B + '/api/zustand')).json()).benutzer.als, 'Beenden: wieder als ich selbst');
// als Person (über die Schnittstelle wie der Dialog): der Server sieht die Sitzung als diese Person
{ const id = crypto.randomUUID();
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'anlegen', objektId: id, werte: { name: 'Petra Probe', anmeldename: 'pprobe', rolle: rolle.id } }] } });
  ok((await a.request.post(B + '/api/ansicht-als', { data: { benutzer: id } })).ok(), 'Ansicht als Person gestartet');
  const zp = await (await a.request.get(B + '/api/zustand')).json();
  ok(zp.benutzer.id === id && zp.benutzer.als?.titel === 'Petra Probe', 'als Person: Sitzung gilt für Petra Probe');
  ok((await a.request.post(B + '/api/ansicht-als', { data: { rolle: rolle.id } })).status() === 403, 'aus einer Ansicht heraus keine weitere');
  await a.request.post(B + '/api/ansicht-als/ende', { data: {} }); }
const p = await (await a.request.get(B + '/api/ansicht-als/protokoll')).json();
ok(p.some((x) => x.als.includes(rolle.werte.titel) && x.bis) && p.some((x) => x.als === 'Petra Probe' && x.bis), 'protokolliert mit Beginn und Ende');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
