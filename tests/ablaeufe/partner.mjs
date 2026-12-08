// Partnerportal Stufe 1 (entschieden 30.11.2026): Bauzeitenplan freigeben – persönlicher Link ohne Anmeldung (/partner/…),
// mitlaufend oder fester Stand, nur ein Gewerk, Zurückziehen; die Seite zeigt nur, was die Freigabe nennt. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const tun = async (befehle) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, art: 'anlegen', objektId: crypto.randomUUID(), ...b })) } }); if (!r.ok()) console.log(await r.text()); };
// ein Bauzeitenplan mit zwei Gewerken
let o = await S();
const p = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v = crypto.randomUUID(), rohbau = crypto.randomUUID();
await tun([{ objekt: 'version', objektId: v, werte: { projekt: p.id, bereich: 'bauzeitenplan', name: 'Plan' } }]);
await tun([{ objekt: 'zeitplan', werte: { projekt: p.id, version: v, anfang: '2027-03-01', arbeitswoche: 5, bundesland: 'NW' } },
  { objekt: 'vorgang', objektId: rohbau, werte: { projekt: p.id, version: v, name: 'Rohbauarbeiten', dauer: 10, reihe: 1, ebene: 0, gewerk: 'Rohbau', fortschritt: 40 } },
  { objekt: 'vorgang', werte: { projekt: p.id, version: v, name: 'Elektro Rohinstallation', dauer: 5, reihe: 2, ebene: 0, gewerk: 'Elektro' } }]);

await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click(); await a.waitForTimeout(1200);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Freigeben' }).click();
const d = a.getByRole('dialog', { name: 'Bauzeitenplan freigeben' }); await d.waitFor();
const neu = async (wer, f = async () => {}) => { await d.getByLabel('oder Name').fill(wer); await f(); await d.getByRole('button', { name: 'Link anlegen' }).click(); await a.waitForTimeout(700);
  return ((await S()).freigabe ?? []).find((x) => !x.geloescht && x.werte.name === wer); };
const bauherr = await neu('Bauherr Müller');
ok(bauherr && /^[A-Za-z0-9_-]{32}$/.test(bauherr.werte.schluessel) && bauherr.werte.art === 'mitlaufend' && bauherr.werte.gueltig_bis, 'Link angelegt: persönlicher Schlüssel, mitlaufend, mit Ablaufdatum');
const fest = await neu('Statik Fest', async () => { await d.getByRole('radio', { name: 'fester Stand' }).click(); });
ok(fest?.werte.art === 'fest' && JSON.parse(fest.werte.stand).vorgaenge.length === 2, 'fester Stand: die Daten von jetzt sind gespeichert');
// mehrere Gewerke mit Häkchen (08.12.2026) – keins gewählt = alle
const gw = d.getByRole('group', { name: /Nur diese Gewerke/ });
const elektro = await neu('Elektro Kunz', async () => { await gw.getByRole('checkbox', { name: 'Elektro' }).click(); });
ok(JSON.stringify(JSON.parse(elektro?.werte.optionen ?? '{}').gewerke) === '["Elektro"]', 'nur ein Gewerk angehakt');
const beide = await neu('Beide Gewerke', async () => { await gw.getByRole('checkbox', { name: 'Rohbau' }).click(); });   // Elektro ist noch an
ok(JSON.stringify(JSON.parse(beide?.werte.optionen ?? '{}').gewerke) === '["Elektro","Rohbau"]', 'zwei Gewerke angehakt – ' + beide?.werte.optionen);
ok((await d.locator('.freigabe-link').count()) === 4, 'Liste der Links');

// ohne Anmeldung: eigener Browser ohne Sitzung
const gast = await (await br.newContext()).newPage();
const r = await gast.goto(`${B}/partner/${bauherr.werte.schluessel}`);
ok(r.status() === 200 && (await r.headerValue('cache-control')) === 'no-store' && /noindex/.test(await r.headerValue('x-robots-tag')), 'Seite ohne Anmeldung, nicht im Zwischenspeicher, nicht für Suchmaschinen');
const plan = async (s) => (await gast.request.get(`${B}/partner/${s}/plan`)).text();
ok(/Rohbauarbeiten/.test(await plan(bauherr.werte.schluessel)) && /Elektro Rohinstallation/.test(await plan(bauherr.werte.schluessel)), 'Plan zu sehen');
ok(!/Rohbauarbeiten/.test(await plan(elektro.werte.schluessel)) && /Elektro Rohinstallation/.test(await plan(elektro.werte.schluessel)), 'nur Elektro');
ok(/Rohbauarbeiten/.test(await plan(beide.werte.schluessel)) && /Elektro Rohinstallation/.test(await plan(beide.werte.schluessel)), 'zwei Gewerke: beide zu sehen');
// am Handy: der Plan als Liste wie im Bauportal am Handy („Jetzt“), ohne den großen Plan
const handy = await (await br.newContext({ viewport: { width: 390, height: 800 }, isMobile: true })).newPage();
await handy.goto(`${B}/partner/${bauherr.werte.schluessel}`);
ok(await handy.locator('.jetzt').isVisible() && !(await handy.locator('iframe').isVisible()) && /Läuft gerade|Beginnt in den nächsten 14 Tagen/.test(await handy.locator('.jetzt').innerText())
  && (await handy.locator('.jk').count()) + (await handy.locator('details').count()) > 0, 'am Handy: Liste „Jetzt“ statt des großen Plans');
ok(await handy.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'am Handy: kein Querscrollen');
await handy.screenshot({ path: '/tmp/pruef/partner-handy.png', fullPage: true });
ok(!(await gast.locator('.jetzt').isVisible()) && await gast.locator('iframe').isVisible(), 'am großen Bildschirm der Plan');
const pdf = await gast.request.get(`${B}/partner/${bauherr.werte.schluessel}/pdf`);
ok(pdf.ok() && pdf.headers()['content-type'] === 'application/pdf', 'PDF ohne Anmeldung');
// Plan ändern: mitlaufend sieht es, fester Stand nicht
await tun([{ objekt: 'vorgang', art: 'aendern', objektId: rohbau, werte: { name: 'Rohbau Keller und EG' } }]);
ok(/Rohbau Keller und EG/.test(await plan(bauherr.werte.schluessel)) && /Rohbauarbeiten/.test(await plan(fest.werte.schluessel)), 'mitlaufend zeigt den neuen Stand, fest den alten');
ok((await gast.request.get(`${B}/api/schnappschuss`)).status() === 401, 'sonst nichts ohne Anmeldung');
// zurückziehen und falscher Schlüssel
await d.locator('.freigabe-link', { hasText: 'Bauherr Müller' }).getByRole('button', { name: 'Zurückziehen' }).click(); await a.waitForTimeout(600);
ok((await gast.request.get(`${B}/partner/${bauherr.werte.schluessel}`)).status() === 404, 'zurückgezogen: gilt nicht mehr');
ok((await gast.request.get(`${B}/partner/${'x'.repeat(32)}`)).status() === 404, 'falscher Schlüssel: gilt nicht');
await d.locator('.freigabe-link', { hasText: 'Bauherr Müller' }).getByRole('button', { name: 'Wieder freigeben' }).click(); await a.waitForTimeout(600);
ok((await gast.request.get(`${B}/partner/${bauherr.werte.schluessel}`)).status() === 200, 'wieder freigegeben');
ok(((await S()).freigabe ?? []).find((x) => x.id === bauherr.id)?.werte.geoeffnet, 'zuletzt geöffnet steht an der Freigabe');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
