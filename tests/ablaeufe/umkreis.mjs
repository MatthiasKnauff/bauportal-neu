// Adressen: Ort „im Umkreis von 20 km um die Baustelle“ (Wunsch 01.12.2026) – in der Spalte Ort „20 km“ tippen oder im Suchfeld;
// der Kartendienst ist eine Attrappe auf 8096 (frisch.sh setzt WETTER_GEO_URL) und bekommt nur „PLZ Ort“. Läuft nach f2.mjs
import { chromium } from 'playwright';
import http from 'node:http';
const gefragt = [];
const ORTE = { essen: [51.4556, 7.0116], bochum: [51.4818, 7.2162], berlin: [52.52, 13.405] };
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'application/json');
  const text = decodeURIComponent(new URL(q.url, 'http://x').searchParams.get('q') ?? ''); gefragt.push(text);
  const k = Object.keys(ORTE).find((o) => text.toLowerCase().includes(o));
  r.end(JSON.stringify(k ? [{ lat: String(ORTE[k][0]), lon: String(ORTE[k][1]), address: { 'ISO3166-2-lvl4': 'DE-NW' } }] : [])); });
await new Promise((ok) => srv.listen(8096, ok));
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
await bef([['Umkreis Bochum GmbH', '44787', 'Bochum'], ['Umkreis Berlin GmbH', '10115', 'Berlin'], ['Umkreis Essen GmbH', '45127', 'Essen'], ['Umkreis Irgendwo', '', 'Nirgendheim']]
  .map(([name, plz, ort]) => ({ objekt: 'kontakt', art: 'anlegen', objektId: crypto.randomUUID(), werte: { name, art: 'firma', plz, ort, strasse: 'Geheimstraße 7' } })));
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.waitForTimeout(800);
const ohne = a.getByText('immer ohne Projekt beginnen'); if (await ohne.count()) { const alle = a.locator('.platz-links').getByText('Alle', { exact: true }).first(); if (await alle.count()) await alle.click(); }
const suche = a.locator('.menueleiste .filtersuche input').first();
await suche.fill('Umkreis'); await a.keyboard.press('Escape'); await a.waitForTimeout(300);
const namen = async () => (await a.locator('.platz-mitte tbody tr:not([aria-hidden])').allInnerTexts()).map((t) => t.split('\t').map((x) => x.trim()).find(Boolean) ?? '').filter((t) => t.startsWith('Umkreis')).sort();
ok((await namen()).length === 4, 'vier Testadressen: ' + (await namen()).join(', '));
// Spalte Ort: „20 km“ + Enter
const ort = a.getByRole('combobox', { name: 'Ort filtern' });
ok(/30 km/.test(await ort.getAttribute('placeholder')), 'Spalte Ort: Hinweis „30 km“');
await ort.fill('20 km'); await ort.press('Enter');
for (let i = 0; i < 20 && (await namen()).join() !== 'Umkreis Bochum GmbH,Umkreis Essen GmbH'; i++) await a.waitForTimeout(1000);
ok((await namen()).join() === 'Umkreis Bochum GmbH,Umkreis Essen GmbH', '20 km um die Baustelle (Essen): Bochum und Essen, nicht Berlin und kein unbekannter Ort – ' + (await namen()).join(', '));
ok(/\+20 km/.test(await a.locator('.filterkaesten').innerText()), 'Filterkasten: kurz „+20 km“ (17.12.2026)');
ok(gefragt.length > 0 && gefragt.every((q) => !/Geheimstraße|GmbH|Musterprojekt/.test(q)), 'zum Kartendienst von den Adressen nur PLZ und Ort (vom Projekt die Anschrift, für das Bundesland): ' + [...new Set(gefragt)].join(' | '));
// im Suchfeld: „500 km“ → Vorschlag Ort
await a.locator('.filterkaesten .filter-x').first().click(); await a.waitForTimeout(300);
await suche.fill('500 km'); await a.waitForTimeout(300);
const vor = a.locator('.filtersuche-liste [role=option]').filter({ hasText: 'im Umkreis von 500 km' });
ok(await vor.count() === 1, 'Suchfeld: Vorschlag „Ort: im Umkreis von 500 km um die Baustelle“');
await vor.first().dispatchEvent('mousedown'); await suche.fill('Umkreis'); await a.keyboard.press('Escape'); await a.waitForTimeout(500);
ok((await namen()).length === 3, '500 km: auch Berlin, nur der unbekannte Ort nicht – ' + (await namen()).join(', '));
// „+10km“ (um die Baustelle) und „Berlin + 50 km“ (um einen genannten Ort) in der Spalte Ort – ersetzen den Umkreis davor
await ort.fill('+10km'); await ort.press('Enter');
for (let i = 0; i < 10 && (await namen()).join() !== 'Umkreis Essen GmbH'; i++) await a.waitForTimeout(500);
ok((await namen()).join() === 'Umkreis Essen GmbH', '„+10km“: nur Essen (Bochum liegt 14 km weg) – ' + (await namen()).join(', '));
await ort.fill('Berlin + 50 km'); await ort.press('Enter');
for (let i = 0; i < 20 && (await namen()).join() !== 'Umkreis Berlin GmbH'; i++) await a.waitForTimeout(1000);
ok((await namen()).join() === 'Umkreis Berlin GmbH', '„Berlin + 50 km“: um Berlin – ' + (await namen()).join(', '));
ok(/Berlin \+50 km/.test(await a.locator('.filterkaesten').innerText()), 'Filterkasten: „Berlin +50 km“');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close(); srv.close();
