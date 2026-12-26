// Aufstockung mit Dateien (26.12.2026): Zeigt die Planung mehr Geschosse, als es heute gibt, schlägt der Assistent die Aufstockung vor und speichert sie erst nach dem OK;
// die IFC-Ausgabe zeigt heute das alte Dach ohne die neuen Geschosse, geplant die neuen ohne das alte Dach. Läuft nach f2, positionen und gebaeudewissen.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { belegVorgeben, planFragen } from './_beleg.mjs';
const B = 'http://localhost:8000', DATEIEN = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 }, acceptDownloads: true })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } })).json()).ergebnis;
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v = crypto.randomUUID();
await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Mehr Geschosse', gueltig: false } }]);
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Mehr Geschosse/ }).click();
const gw = a.locator('.gw'), schritt = (n) => gw.getByRole('list', { name: 'Abfolge' }).getByRole('button', { name: n }), text = async (l) => (await l.innerText()).replace(/\s+/g, ' ');
const lesen = async (datei, zustand) => { const [w] = await Promise.all([a.waitForEvent('filechooser'), gw.getByRole('button', { name: /Plan einlesen \(IFC\)/ }).click()]); await w.setFiles(`${DATEIEN}/${datei}`);
  const f = a.getByRole('dialog', { name: 'Plan einlesen' }); await f.waitFor();
  await planFragen(a, { zustand, umfang: /Das ganze Gebäude/, neuerStand: false });
  const d = a.getByRole('dialog').last(), u = d.getByRole('button', { name: 'Übernehmen' }); await u.waitFor({ timeout: 60000 }); const punkte = (await d.locator('li').allInnerTexts()).join(' || ') + ' || ' + (await d.locator('.vorschau-tabelle tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).join(' || ');
  await u.click(); await a.getByText(/ist ins Gebäudemodell übernommen/).first().waitFor({ timeout: 60000 }); await a.waitForTimeout(2500); return punkte; };
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await gw.waitFor({ timeout: 15000 });
const mein = async () => { const o = await S(), da = (l) => (l ?? []).filter((x) => !x.geloescht && x.werte.version === v); return { teil: da(o.gebaeudeteil), geschoss: da(o.geschoss), bauteil: da(o.bauteil), leistung: da(o.leistung) }; }, dlg = a.getByRole('dialog'), dazu = gw.getByRole('region', { name: 'Anbau' });
const bis = async (gilt, ms = 25000) => { const t = Date.now(); for (;;) { const m = await mein(); if (gilt(m) || Date.now() - t > ms) return m; await a.waitForTimeout(400); } };
// 1 IFC einer Aufstockung ohne Plan: ein Haus aus Angaben, ein Geschoss darauf
await gw.getByRole('radio', { name: /^Ein-/ }).click(); await gw.getByLabel('Baujahr').fill('1965'); await gw.getByLabel(/^Volle Geschosse/).fill('1'); await gw.getByLabel(/^Grundfläche/).fill('90'); await gw.getByRole('button', { name: 'Haus erzeugen' }).click(); await bis((m) => m.bauteil.length > 3);
await schritt(/Zweck und Ziel/).click(); await dazu.getByRole('button', { name: /Aufstockung …/ }).click(); await dlg.waitFor(); await dlg.getByRole('button', { name: 'OK', exact: true }).click(); await dlg.waitFor({ state: 'detached' }); await bis((m) => m.bauteil.some((b) => /@/.test(b.werte.kennung))); await a.waitForTimeout(1500);
const fenster = a.getByRole('dialog', { name: 'IFC ausgeben' }), klar = (t) => t.replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_, h) => h.match(/.{4}/g).map((x) => String.fromCharCode(parseInt(x, 16))).join(''));
const ausgeben = async (zustand) => { await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.waitForTimeout(500); await a.getByRole('button', { name: 'IFC ausgeben' }).first().click(); await fenster.waitFor(); await fenster.getByRole('radio', { name: zustand }).first().click(); await a.waitForTimeout(500);
  const [d] = await Promise.all([a.waitForEvent('download', { timeout: 60000 }), fenster.getByRole('button', { name: 'Herunterladen' }).click()]); await fenster.waitFor({ state: 'detached' }); const inhalt = readFileSync(await d.path()); return { t: klar(inhalt.toString('latin1')), d: await (await fetch('http://127.0.0.1:8091/auswerten', { method: 'POST', headers: { 'x-schluessel': 'x' }, body: inhalt })).json() }; };
const stockwerke = (x) => [...x.t.matchAll(/IFCBUILDINGSTOREY\('[^']*',[^,]*,'([^']*)'/g)].map((m) => m[1]), mitKoerper = (x, was) => [...x.t.matchAll(/IFC(?:WALL|ROOF|SLAB)\w*\('[^']*',[^,]*,'([^']*)',[^;]*;/g)].filter((m) => was.test(m[1]) && !/,\$,\$,[^,]*,[^,]*\);$/.test(m[0])).map((m) => m[1]);
{ const heute = await ausgeben(/Bestand heute/), ziel = await ausgeben(/Geplanter Zustand/); console.log('     heute: ' + stockwerke(heute).join(', ') + ' · geplant: ' + stockwerke(ziel).join(', '));
  ok(!/Aufstockung/.test(heute.t) && !stockwerke(heute).includes('1. Obergeschoss'), 'Ausgabe „Bestand heute“: nichts von der Aufstockung'); ok(stockwerke(ziel).includes('1. Obergeschoss') && /Außenwand 1\. Obergeschoss · Aufstockung/.test(ziel.t), 'Ausgabe „Geplant“: das neue Geschoss mit seinen Wänden');
  ok(!heute.d.fehler && !ziel.d.fehler, 'beide Dateien lassen sich wieder lesen'); ok(/DEMOLISH/.test(ziel.t) && !/DEMOLISH/.test(heute.t), 'was mit dem alten Dach geht, ist geplant als Abbruch gekennzeichnet'); }
// 2 der Vorschlag aus dem Plan: Aufstockung wieder weg, dann die Planung mit mehr Geschossen einlesen
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await schritt(/Zweck und Ziel/).click(); await dazu.getByRole('button', { name: 'entfernen' }).click(); await bis((m) => !m.teil.length && !m.bauteil.some((b) => /@/.test(b.werte.kennung ?? '')));
await schritt(/Gebäude anlegen/).click(); await a.waitForTimeout(1200); await lesen('ganzhaus-planung.ifc', /^Geplanter Zustand/); await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.waitForTimeout(2500); await schritt(/Zweck und Ziel/).click(); await a.waitForTimeout(1500); await a.screenshot({ path: '/tmp/pruef/aufplan-1.png', fullPage: true });
{ const t = await text(dazu); ok(/Der Plan des geplanten Hauses zeigt 1 Geschoss mehr als heute\./.test(t), 'der Vorschlag steht in Schritt 3 · ' + t.slice(0, 160)); ok(!(await mein()).teil.length, 'gespeichert ist noch nichts');
  await dazu.getByRole('button', { name: /Als Aufstockung übernehmen/ }).click(); await dlg.waitFor(); ok(await dlg.getByLabel(/^Geschosse dazu/).inputValue() === '1', 'die Zahl der Geschosse steht aus dem Plan da'); await a.screenshot({ path: '/tmp/pruef/aufplan-2.png' }); await dlg.getByRole('button', { name: 'OK', exact: true }).click(); await dlg.waitFor({ state: 'detached' }); }
{ const m = await bis((x) => x.teil.length && x.leistung.some((l) => /@/.test(l.werte.kennung ?? ''))); await a.waitForTimeout(2000); const n = await mein(), waende = n.bauteil.filter((b) => b.werte.art === 'aussenwand' && !b.werte.zustand); console.log('     neue Außenwände: ' + waende.map((b) => `${b.werte.name} (${b.werte.kennung ?? ''})`).slice(0, 14).join(' | ')); void m;
  ok(n.teil.length === 1, 'nach dem OK steht die Aufstockung da'); ok(!waende.some((b) => /^gw:neu\.wand/.test(b.werte.kennung ?? '')) , 'Wände, die der Plan schon zeigt, stehen nicht doppelt da'); }
await schritt(/Ergebnis/).click(); await a.waitForTimeout(1500); { const t = await text(gw); await a.screenshot({ path: '/tmp/pruef/aufplan-3.png', fullPage: true }); ok(/Schon als eigene Bauteile aus dem Plan im Gebäudemodell/.test(t), 'und das Ergebnis sagt, was deshalb in seinen Kosten fehlt'); }
ok(!fehler.length, 'keine Fehler in der Seite ' + fehler.join(' | ')); await br.close();
