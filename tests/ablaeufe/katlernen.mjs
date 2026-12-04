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
  an('leistungsvorlage', { name: 'Estrich verlegen (Test)', abschnitt: 'Ausbau', gewerk: 'Estrich', dauer: 10, kennung: 'test_estrich' }),
  an('leistungsvorlage', { name: 'Heizestrich prüfen (Test)', abschnitt: 'Ausbau', gewerk: 'Heizung', dauer: 1, kennung: 'test_pruef' })];
// von Hand dazugehängt: „Estrich verlegen“ nach „Heizestrich prüfen“ – in beiden Plänen
for (const [p, v] of [[p1, v1], [p2, v2]]) { const a1 = id(), b1 = id();
  bef.push(an('vorgang', { projekt: p, version: v, name: 'Heizestrich prüfen', kennung: 'assistent:test_pruef@-1', vorschlag: 1, dauer: 1, reihe: 0, ebene: 0 }, a1));
  bef.push(an('verknuepfung', { projekt: p, version: v, von: a1, nach: b1, art: 'ea', abstand: 0, kennung: '' }));
  bef.push(an('vorgang', { projekt: p, version: v, name: 'Gerüst umbauen (Test)', gewerk: 'Gerüst', dauer: 2, reihe: 3, ebene: 0 }));
  bef.push(an('vorgang', { projekt: p, version: v, name: 'Estrich legen (2)', kennung: 'assistent:test_estrich@-2', vorschlag: 10, dauer: 10, reihe: 2, ebene: 0 }, b1)); }
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click(); await a.waitForTimeout(1500); await a.getByText('Leistungskatalog', { exact: true }).first().click(); await a.waitForTimeout(1500); const such = a.getByPlaceholder(/[Ss]uch/).first(); if (await such.count()) { await such.fill('Estrich verlegen (Test)'); await a.waitForTimeout(800); }
await a.screenshot({ path: '/tmp/pruef/katlernen0.png' }); await a.locator('td', { hasText: 'Estrich verlegen (Test)' }).first().click({ timeout: 5000 }); await a.waitForTimeout(800);
await a.screenshot({ path: '/tmp/pruef/katlernen1.png' }); const t = await a.locator('body').innerText();
ok(/Aus den Plänen gelernt: in 2 Plänen im Mittel 30 % länger/.test(t) && /10 → 13 AT/.test(t), 'Karte: gelernt aus zwei Plänen, 10 → 13 AT');
await a.getByRole('button', { name: 'Übernehmen', exact: true }).first().click(); await a.waitForTimeout(800);
const vl = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.leistungsvorlage.find((x) => x.werte.kennung === 'test_estrich');
ok(Number(vl.werte.dauer) === 13, 'Übernehmen setzt die Richtdauer: ' + vl.werte.dauer);
ok(!/Richtdauer 13 →/.test(await a.locator('body').innerText()), 'danach kein neuer Vorschlag aus denselben Plänen');
await a.screenshot({ path: '/tmp/pruef/katlernen.png' });
ok(/von Hand dazugehängt/.test(t) && /nach „Heizestrich prüfen \(Test\)“ – in 2 Plänen/.test(t), 'Karte: Vorgänger aus zwei Plänen gelernt');
await a.locator('.hinweis-kasten', { hasText: 'von Hand dazugehängt' }).getByRole('button', { name: 'Übernehmen', exact: true }).click(); await a.waitForTimeout(800);
const vl2 = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.leistungsvorlage.find((x) => x.werte.kennung === 'test_estrich');
ok(String(vl2.werte.vorgaenger) === 'test_pruef', '„folgt auf“ übernommen: ' + vl2.werte.vorgaenger);
ok(!/von Hand dazugehängt/.test(await a.locator('body').innerText()), 'danach kein Vorschlag mehr');
ok(/eigene Leistung steht in mindestens zwei Projekten/.test(await a.locator('body').innerText()), 'Hinweis über dem Katalog: eigene Leistung in zwei Projekten');
await a.getByRole('button', { name: 'Ansehen und übernehmen …' }).click();
const dl = a.getByRole('dialog', { name: /Leistungen aus Projekten/ }); await dl.waitFor();
ok(await dl.getByRole('checkbox', { name: 'Gerüst umbauen (Test) übernehmen' }).isChecked(), 'im Fenster schon angehakt');
await dl.getByRole('button', { name: /übernehmen$/ }).click(); await a.waitForTimeout(800);
ok(!/in mindestens zwei Projekten/.test(await a.locator('body').innerText()), 'übernommen: Hinweis weg');
ok(fehler.length === 0, 'keine Fehler: ' + fehler.join(' | '));
await br.close();
