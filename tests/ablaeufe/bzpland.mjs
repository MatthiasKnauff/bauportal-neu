// Bundesland der Baustelle (27.12.2026): Es steht einmal am Projekt, alle Stellen rechnen den Bauzeitenplan mit denselben Feiertagen – Balkenplan
// und Projektinformationen nennen dasselbe Ende. Der Kartendienst ist eine Attrappe auf 8096 (frisch.sh setzt WETTER_GEO_URL):
// erst gestört, dann kennt er NRW und Sachsen. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import http from 'node:http';
let gestoert = true;
const srv = http.createServer((q, r) => { if (gestoert) { r.statusCode = 503; return r.end(); }
  r.setHeader('content-type', 'application/json'); const text = new URL(q.url, 'http://x').searchParams.get('q') ?? '';
  r.end(JSON.stringify([{ lat: '51.4556', lon: '7.0116', address: { 'ISO3166-2-lvl4': /Sachsenweg/.test(text) ? 'DE-SN' : 'DE-NW' } }])); });
await new Promise((ok) => srv.listen(8096, ok));
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const tun = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, art: 'anlegen', ...x })) } });
const projekt = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt.find((p) => !p.geloescht && /Musterprojekt/.test(p.werte.name));
const id = (await projekt()).id, v = crypto.randomUUID();
const land = async (soll) => { for (let i = 0; i < 40; i++) { if (((await projekt()).werte.bundesland ?? '') === soll) return true; await a.waitForTimeout(250); } return false; };
const umziehen = (w) => tun([{ objekt: 'projekt', art: 'aendern', objektId: id, werte: w }]);
await umziehen({ strasse: 'Ruhrweg 5', plz: '45127', ort: 'Essen' }); await a.waitForTimeout(2500);
ok(((await projekt()).werte.bundesland ?? '') === '', 'Kartendienst gestört: kein Bundesland, nichts gemerkt');
gestoert = false;
await umziehen({ strasse: 'Ruhrweg 6' });
ok(await land('NW'), 'Dienst wieder da: Bundesland NRW am Projekt');
// 20 Arbeitstage ab 10.05.2027: in NRW ist Fronleichnam frei
await tun([{ objekt: 'version', objektId: v, werte: { projekt: id, bereich: 'bauzeitenplan', name: 'Landplan', gueltig: true } },
  { objekt: 'zeitplan', objektId: crypto.randomUUID(), werte: { projekt: id, version: v, anfang: '2027-05-10', arbeitswoche: '5' } },
  { objekt: 'vorgang', objektId: crypto.randomUUID(), werte: { projekt: id, version: v, name: 'Rohbau', dauer: 20, reihe: 1 } }]);
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click(); await a.locator('.bzp').waitFor();
const fuss = async () => (await a.locator('body').innerText()).replace(/\s+/g, ' ');
const info = async () => { await a.getByRole('tab', { name: 'Projektinformationen' }).click(); const d = a.getByRole('dialog', { name: 'Projektinformationen' }); const t = await d.innerText(); await d.getByRole('button', { name: 'Abbrechen' }).click(); return /(\d\d\.\d\d\.\d{2,4}) \(berechnet\)/.exec(t)?.[1] ?? t; };
const balken = async () => /Ende \S*\s*(\d\d\.\d\d\.\d{2,4})/.exec(await fuss())?.[1] ?? '';
ok(/Nordrhein-Westfalen \(Baustelle\)/.test(await fuss()), 'Balkenplan: Feiertage der Baustelle');
ok(/^08\.06\./.test(await balken()) && await balken() === await info(), `Balkenplan und Projektinformationen: dasselbe Ende (${await balken()} und ${await info()})`);
const pdf = async () => (await a.request.post(B + '/api/bauzeitenplan/pdf', { data: { version: v } })).status();
ok(await pdf() === 200, 'PDF entsteht');
// andere Anschrift: Sachsen ohne Fronleichnam – der offene Plan rechnet von selbst neu
await umziehen({ strasse: 'Sachsenweg 1' });
ok(await land('SN'), 'neue Anschrift: Bundesland neu gesucht');
for (let i = 0; i < 20 && !/Sachsen \(Baustelle\)/.test(await fuss()); i++) await a.waitForTimeout(250);
ok(/^07\.06\./.test(await balken()) && await balken() === await info(), `ohne Neuladen: Ende ${await balken()}, Projektinformationen ${await info()}`);
ok(!fehler.length, 'keine JavaScript-Fehler' + fehler.join(' | '));
await br.close(); srv.close();
