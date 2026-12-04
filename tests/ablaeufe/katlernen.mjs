import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const p1 = id(), p2 = id(), v1 = id(), v2 = id();
const bef = [an('projekt', { nummer: 'L-1', name: 'Lernen 1' }, p1), an('projekt', { nummer: 'L-2', name: 'Lernen 2' }, p2),
  an('version', { projekt: p1, bereich: 'bauzeitenplan', name: 'Plan', gueltig: true }, v1), an('version', { projekt: p2, bereich: 'bauzeitenplan', name: 'Plan', gueltig: true }, v2),
  an('vorgang', { projekt: p1, version: v1, name: 'Estrich verlegen', kennung: 'assistent:test_estrich@-1', vorschlag: 10, dauer: 12, reihe: 1, ebene: 0 }),
  an('vorgang', { projekt: p2, version: v2, name: 'Estrich verlegen', kennung: 'assistent:test_estrich@-1', vorschlag: 10, dauer: 14, reihe: 1, ebene: 0 }),
  an('leistungsvorlage', { name: 'Estrich verlegen (Test)', abschnitt: 'Ausbau', gewerk: 'Estrich', dauer: 10, kennung: 'test_estrich' })];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click(); await a.waitForTimeout(1500); await a.getByText('Leistungskatalog', { exact: true }).first().click(); await a.waitForTimeout(1500); const such = a.getByPlaceholder(/[Ss]uch/).first(); if (await such.count()) { await such.fill('Estrich verlegen (Test)'); await a.waitForTimeout(800); }
await a.screenshot({ path: '/tmp/pruef/katlernen0.png' }); await a.locator('td', { hasText: 'Estrich verlegen (Test)' }).first().click({ timeout: 5000 }); await a.waitForTimeout(800);
await a.screenshot({ path: '/tmp/pruef/katlernen1.png' }); const t = await a.locator('body').innerText();
ok(/Aus den Plänen gelernt: in 2 Plänen im Mittel 30 % länger/.test(t) && /10 → 13 AT/.test(t), 'Karte: gelernt aus zwei Plänen, 10 → 13 AT');
await a.getByRole('button', { name: 'Übernehmen' }).first().click(); await a.waitForTimeout(800);
const vl = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.leistungsvorlage.find((x) => x.werte.kennung === 'test_estrich');
ok(Number(vl.werte.dauer) === 13, 'Übernehmen setzt die Richtdauer: ' + vl.werte.dauer);
await a.screenshot({ path: '/tmp/pruef/katlernen.png' });
ok(fehler.length === 0, 'keine Fehler: ' + fehler.join(' | '));
await br.close();
