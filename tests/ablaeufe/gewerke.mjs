// Bauzeitenplan → Gewerke & Firmen: je Gewerk aus dem Plan Firma, Vergabe, Einsatz; Firma wandert in die Leistungen – läuft nach bzp.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true })).newPage();
a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click();
// Gewerke in den Plan: Rohbau (3 Leistungen, eine davon schon mit Nachunternehmer), Dach (2)
{ const o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
  const vs = o.vorgang.filter((v) => !v.geloescht).sort((x, y) => x.werte.reihe - y.werte.reihe);
  const nu = o.kontakt.find((k) => k.werte.name === 'Muster Rohbau GmbH').id;
  const bef = vs.slice(0, 5).map((v, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'vorgang', art: 'aendern', objektId: v.id, werte: { gewerk: i < 3 ? 'Rohbau' : 'Dach', ...(i === 2 ? { firma: nu } : {}) } }));
  await a.request.post(B + '/api/befehle', { data: { befehle: bef } }); }
await a.waitForTimeout(800);
await a.getByRole('tab', { name: 'Gewerke & Firmen' }).click();
await a.waitForTimeout(1500); await a.screenshot({ path: '/tmp/pruef/gewerke-vor.png' }); await a.locator('table.gf-tabelle').waitFor();
const zeilen = a.locator('table.gf-tabelle > tbody > tr:not(.gf-leistung)');
const n = await zeilen.count();
const g = 'Rohbau';
ok(n >= 2 && /Gewerke/.test(await a.locator('.gewerke-firmen .ps-kopf').innerText()), `${n} Gewerke aus dem Plan, erstes: ${g}`);
ok(await zeilen.filter({ hasText: 'Rohbau' }).locator('.gf-zeit b').count() >= 1, 'Einsatz im Plan als Balken');
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const vorher = (await snap()).vorgang.filter((v) => !v.geloescht && v.werte.gewerk === g);
// neue Firma direkt in der Auswahl anlegen
await a.getByRole('button', { name: new RegExp(`^Firma ${g}`) }).click();
await a.getByLabel(`Firma ${g} suchen`).fill('Testbau Neumann');
await a.locator('.auswahlliste-neu').click();
await a.waitForTimeout(600);
let s = await snap();
const k = s.kontakt.find((x) => x.werte.name === 'Testbau Neumann');
const pk = s.projekt_kontakt.find((x) => x.werte.kontakt === k?.id);
const mit = s.vorgang.filter((v) => !v.geloescht && v.werte.gewerk === g && v.werte.firma === k?.id).length;
ok(!!k && k.werte.gewerk === g && pk?.werte.aufgabe === g && pk.werte.vergabe === 'offen', 'neue Firma in den Adressen, als Beteiligte mit Aufgabe = Gewerk');
ok(mit === 1, `bei ${mit} Leistung ohne Firma eingetragen – Sammelzeile und Nachunternehmer bleiben`);
ok(/1 Leistung weicht ab/.test(await a.locator('.gewerke-firmen .ps-kopf').innerText()), 'Kopf: 1 Leistung weicht ab');
await a.getByRole('button', { name: new RegExp(`^Vergabe ${g}`) }).click(); await a.getByRole('option', { name: 'beauftragt' }).click();
await a.waitForTimeout(300);
ok(/1 beauftragt/.test(await a.locator('.gewerke-firmen .ps-kopf').innerText()), 'Vergabe: beauftragt');
await a.getByRole('button', { name: `Leistungen ${g}` }).click(); await a.locator('tr.gf-leistung').first().waitFor(); await a.waitForTimeout(200);
ok(await a.locator('tr.gf-leistung').count() === 2 && await a.locator('tr.gf-leistung .gf-abw').count() === 1, 'aufgeklappt: zwei Leistungen (ohne Sammelzeile), eine weicht ab');
await a.locator('tr.gf-leistung').getByRole('button', { name: '↺ wie Gewerk' }).click(); await a.waitForTimeout(300);
ok(/0 Leistung|Gewerke · 1 mit Firma · 1 beauftragt/.test(await a.locator('.gewerke-firmen .ps-kopf').innerText()) && await a.locator('tr.gf-leistung .gf-abw').count() === 0, '↺ wie Gewerk: keine Abweichung mehr');
const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: 'Excel' }).click()]);
ok(/\.xlsx$/.test(dl.suggestedFilename()), 'Excel: ' + dl.suggestedFilename());
await a.screenshot({ path: '/tmp/pruef/gewerke.png' });
for (let i = 0; i < 3; i++) { await a.keyboard.press('Control+z'); await a.waitForTimeout(400); }
s = await snap();
ok(!s.vorgang.some((v) => !v.geloescht && v.werte.firma === k.id) && !s.projekt_kontakt.some((x) => !x.geloescht && x.werte.kontakt === k.id), 'dreimal Rückgängig: Firma wieder weg – aus Plan und Beteiligten');
// Firmenliste drucken: das Adressverzeichnis mit den Firmen der Gewerke
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click();
{ const dv = a.getByRole('dialog', { name: /Adressverzeichnis/ }); await dv.waitFor(); await a.waitForTimeout(500);
  const t = await dv.locator('.bogen').innerText().catch(() => '');
  ok(/Muster Rohbau GmbH/.test(t) && /Firmen im Bauzeitenplan/.test(t), 'Firmenliste drucken – ' + t.replace(/\s+/g, ' ').slice(0, 140));
  await dv.getByRole('button', { name: 'Schließen' }).click(); }
// Filtern wie in jeder Tabelle: die Filterzeile im Kopf; oben kein Suchfeld (es suchte in den Projektbeteiligten)
{ ok(await a.getByPlaceholder(/durchsuchen/).count() === 0, 'oben kein Suchfeld mehr');
  const alle = await zeilen.count(), erstes = (await zeilen.first().locator('td').first().locator('b').innerText()).trim();
  await a.getByLabel('Gewerk · Leistungsbereich (VOB/C) filtern').fill(erstes); await a.waitForTimeout(200);
  ok(await zeilen.count() >= 1 && await zeilen.count() < alle, `Spaltenfilter Gewerk „${erstes}“: ${await zeilen.count()} von ${alle}`);
  await a.getByLabel('Gewerk · Leistungsbereich (VOB/C) filtern').fill(''); await a.waitForTimeout(200);
  ok(await zeilen.count() === alle, 'Filter leer: wieder alle');
  const passt = await a.locator('.gf-tabelle .filterzeile th').evaluateAll((l) => l.every((th) => { const i = th.querySelector('input'); return !i || i.getBoundingClientRect().right <= th.getBoundingClientRect().right + 0.5; }));
  ok(passt, 'Filterfelder so breit wie ihre Spalte (wie in der Tabelle)'); }
// Spalten wählen und ordnen wie in jeder Tabelle (Rechtsklick auf den Kopf) – das Gewerk bleibt
{ const kopf = a.locator('.gf-tabelle thead tr').first();
  await kopf.click({ button: 'right' });
  const feld = a.locator('.spaltenfeld'); await feld.waitFor();
  await feld.getByText('Kontakt', { exact: true }).click(); await feld.getByLabel('Spalten schließen').click(); await a.waitForTimeout(200);
  const th = await a.locator('.gf-tabelle thead tr').first().locator('th').allInnerTexts();
  ok(!th.some((t) => t.trim() === 'Kontakt') && th.length === 5, 'Spalte Kontakt ausgeblendet: ' + th.join(' | '));
  ok(await a.locator('.gf-tabelle tbody tr').first().locator('td').count() === 5, 'Zeilen haben dieselben Spalten'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
