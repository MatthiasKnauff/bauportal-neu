// Neues LV als Kopie (Wunsch 15.12.2026): hat das kopierte LV Nachträge, wird gefragt, ob sie mitkommen – dann als Ergänzung. Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
let s = await S();
const pr = s.projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const lv = crypto.randomUUID(), nt = crypto.randomUUID();
await bef([{ objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: pr, nummer: '090', name: 'Quelle mit Nachtrag', status: 'bearbeitung' } },
  { objekt: 'lv_position', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr, lv, oz: '01.0010', art: 'normal', kurztext: 'Grundposition', einheit: 'm2', menge: 10 } },
  { objekt: 'nachtrag', art: 'anlegen', objektId: nt, werte: { projekt: pr, lv, nummer: 1, name: 'NT 1' } },
  { objekt: 'lv_position', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr, lv, oz: '01.0020', art: 'normal', kurztext: 'Nachtragsposition', einheit: 'St', menge: 2, nachtrag: nt } }]);
await a.goto(B + '/?app=ava&ansicht=lv'); await a.waitForTimeout(1500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click();
const nd = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await nd.getByRole('radio', { name: /Kopie eines LV/ }).check();
await nd.getByRole('button', { name: /^LV/ }).last().click(); await a.getByRole('option', { name: /Quelle mit Nachtrag/ }).click();
const frage = nd.getByText(/Nachträge mitnehmen \(1 Zeile, als Ergänzung\)/);
ok(await frage.count() === 1, 'Frage: Nachträge mitnehmen (1 Zeile)');
await nd.getByLabel(/Nachträge mitnehmen/).check();
await nd.locator('input').first().fill('Kopie mit Nachtrag'); await nd.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(800);
s = await S();
const neu = s.lv.find((x) => x.werte.name === 'Kopie mit Nachtrag');
const pos = s.lv_position.filter((x) => !x.geloescht && x.werte.lv === neu?.id);
ok(pos.length === 2 && pos.some((x) => x.werte.kurztext === 'Nachtragsposition' && x.werte.ergaenzung === true && !x.werte.nachtrag), 'Nachtragsposition als Ergänzung kopiert, ohne Nachtrag');
ok(pos.some((x) => x.werte.kurztext === 'Grundposition' && !x.werte.ergaenzung), 'Grundposition normal');
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
