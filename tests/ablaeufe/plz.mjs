// PLZ ergänzen (Wunsch 07.12.2026: „bei Eindeutigkeit wird PLZ ergänzt“): nach Straße und Ort der Baustelle trägt das Bauportal die leere
// PLZ ein, wenn alle Treffer des Kartendiensts dieselbe haben – sonst bleibt sie leer. Kartendienst = Attrappe auf 8096 (frisch.sh setzt
// WETTER_GEO_URL); sie bekommt nur Straße und Ort. Läuft nach f2.mjs und ava.mjs (die Projektdaten öffnen sich aus der Projektzeile über einem LV).
import { chromium } from 'playwright';
import http from 'node:http';
const gefragt = [];
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'application/json');
  const u = new URL(q.url, 'http://x'), st = u.searchParams.get('street') ?? '', ort = u.searchParams.get('city') ?? ''; if (st) gefragt.push(`${st}|${ort}`);   // ohne Straße: die Suche nach dem Bundesland der Baustelle (server/bundesland.ts)
  const t = /Rüttenscheider/.test(st) ? [{ address: { postcode: '45130' } }, { address: { postcode: '45130' } }]
    : /Hauptstraße/.test(st) ? [{ address: { postcode: '45127' } }, { address: { postcode: '45276' } }] : [];
  r.end(JSON.stringify(t)); });
await new Promise((ok) => srv.listen(8096, ok));
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const projekt = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt.find((p) => !p.geloescht && /Musterprojekt/.test(p.werte.name));
const id = (await projekt()).id;
const bef = (w) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt', art: 'aendern', objektId: id, werte: w }] } });
await bef({ strasse: '', plz: '', ort: '' });
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('button', { name: /Projektdaten/ }).first().click();
const d = a.getByRole('dialog', { name: 'Projektdaten' }); await d.waitFor();
const ab = d.locator('details.abschnitt', { has: a.locator('summary', { hasText: /Baustelle/ }) }).first();
if (await ab.getAttribute('open') === null) await ab.locator('summary').click();
const feld = (t) => ab.locator('.feld', { has: a.locator('label', { hasText: t }) }).locator('input').first();
await feld(/^Straße und Hausnummer/).fill('Rüttenscheider Str. 10'); await feld(/^Straße und Hausnummer/).press('Tab');
await feld(/^Ort/).fill('Essen'); await feld(/^Ort/).press('Tab'); await a.waitForTimeout(1200);
ok(await feld(/^PLZ/).inputValue() === '45130', 'eindeutig: PLZ ergänzt – ' + await feld(/^PLZ/).inputValue());
ok(gefragt.length >= 1 && gefragt.every((g) => g === 'Rüttenscheider Str. 10|Essen'), 'hinaus nur Straße und Ort: ' + gefragt.join(' · '));
// nicht eindeutig: bleibt leer
await feld(/^PLZ/).fill(''); await feld(/^PLZ/).press('Tab');
await feld(/^Straße und Hausnummer/).fill('Hauptstraße 1'); await feld(/^Straße und Hausnummer/).press('Tab'); await a.waitForTimeout(1200);
ok(await feld(/^PLZ/).inputValue() === '', 'nicht eindeutig: PLZ bleibt leer');
// eine eingetragene PLZ wird nie überschrieben
await feld(/^PLZ/).fill('45128'); await feld(/^PLZ/).press('Tab');
await feld(/^Straße und Hausnummer/).fill('Rüttenscheider Str. 12'); await feld(/^Straße und Hausnummer/).press('Tab'); await a.waitForTimeout(1200);
ok(await feld(/^PLZ/).inputValue() === '45128', 'eingetragene PLZ bleibt');
await a.screenshot({ path: '/tmp/pruef/plz.png' });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close(); srv.close();
