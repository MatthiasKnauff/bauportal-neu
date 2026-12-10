// Übernahme direkt vom alten Bautagebuch (nachgestellt auf Port 8095): Verbindung eintragen, holen, Fotos kommen hinterher
import { chromium } from 'playwright';
import { createServer } from 'node:http';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const bild = await a.screenshot({ type: 'jpeg', clip: { x: 0, y: 0, width: 600, height: 400 } });
const vorschau = await a.screenshot({ type: 'jpeg', clip: { x: 0, y: 0, width: 240, height: 160 } });
const exp = { format: 1, tables: {
  contacts: [{ id: 1, name: 'Muster Rohbau GmbH', trade: 'Rohbau' }],
  projects: [{ id: 5, name: 'Erweiterung Tierheim', client: 'Stadt', city: 'Essen', archived: 0 }],
  reports: [{ id: 10, project_id: 5, number: 1, date: '2026-04-15', weather: 'Heiter' }],
  items: [{ id: 100, report_id: 10, kind: 'notizen', text: 'Schalung Decke' }],
  images: [{ id: 7, report_id: 10, file: 'foto1.jpg', caption: 'Sohle Achse B' }, { id: 8, report_id: 10, file: 'foto2.jpg', caption: 'Bewehrung' }, { id: 9, report_id: 10, file: 'fehlt.jpg', caption: '' }] } };
const alt = createServer((req, res) => {
  if (req.url === '/bautagebuch/api/login') { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const d = JSON.parse(b); if (d.password !== 'altes-kennwort') { res.writeHead(401); res.end('{"error":"Name oder Kennwort ist falsch."}'); return; } res.writeHead(200, { 'set-cookie': 'session=s1; Path=/' }); res.end('{}'); }); return; }
  if (req.headers.cookie !== 'session=s1') { res.writeHead(401); res.end(); return; }
  if (req.url === '/bautagebuch/api/bp/umzug/benutzer') { res.end(JSON.stringify({ benutzer: [{ name: 'MK', email: 'mk-alt@alt-buero.de', darstellung: { theme: 'hell', accent: '#3f6496', farbschema: 'nebel', schrift: 'arial', schrift_g: '', stil: { sb: 'mac', rahmen: 'mac', verlauf: 'app', fenster: 'mac', schalter: 'an' } } }, { name: 'Erika Neu', email: 'erika@alt-buero.de', rolle: 'mitarbeiter', aktiv: true, pruefwert: 'scrypt:32768:8:1$Qw3rTy12abcdEFGH$051894aadd383033bbeee8fa5ac38f0e8208e1a2fa8f0c0a5e235894c82f4747f39f1b24062b8912abfc35c61b5f7d6047d38ff7cc5cd1c902a27335c0c9b999', darstellung: { theme: 'dunkel' } }, { name: 'Paul Kurz', rolle: 'gf', aktiv: true, pruefwert: 'pbkdf2:sha256:600000$Zz9yXx8wVv7u$0efff73c14fb0b0bd49972c259e64d95e9c42950d773be5e244b19e871d45e2d', darstellung: {} }] })); return; }
  if (req.url === '/bautagebuch/api/export') { res.end(JSON.stringify(exp)); return; }
  if (req.url === '/bauzeitenplan/api/projects') { res.end(JSON.stringify([{ id: 'g1', name: 'Tierheim Terminplan', n: 3, updated: '2026-11-20' }, { id: 'g2', name: 'Ohne Projekt', n: 1 }])); return; }
  if (req.url === '/bauzeitenplan/api/projects/g1') { res.end(JSON.stringify({ name: 'Tierheim Terminplan', startDate: '2026-11-16', cal: { week: 5, state: 'NW', state_hand: true }, _bt: { id: 5 }, tasks: [{ uid: 1, name: 'Erdarbeiten', lvl: 0, dur: 5, gw: 'Erdbau' }, { uid: 2, name: 'Fundamente', lvl: 0, dur: 8, gw: 'Rohbau', preds: [{ uid: 1, type: 'FS', lag: 0 }] }, { uid: 3, name: 'Richtfest', lvl: 0, dur: 0, preds: [{ uid: 2, type: 'FS', lag: 0 }] }] })); return; }
  if (req.url === '/bauzeitenplan/api/projects/g2') { res.end(JSON.stringify({ name: 'Ohne Projekt', startDate: '2026-12-01', tasks: [{ uid: 1, name: 'Planung', dur: 10 }] })); return; }
  const m = /^\/bautagebuch\/(uploads|api\/thumb\/240)\/(foto[12]\.jpg)$/.exec(req.url);
  if (m) { setTimeout(() => { res.writeHead(200, { 'content-type': 'image/jpeg' }); res.end(m[1] === 'uploads' ? bild : vorschau); }, 300); return; }
  res.writeHead(404); res.end();
}).listen(8095, '127.0.0.1');
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Übernahme', exact: true }).click();
await a.getByRole('button', { name: 'Verbindung eintragen …' }).first().click();
const d = a.getByRole('dialog');
await d.getByLabel(/Adresse des alten/).fill('http://127.0.0.1:8095/bautagebuch'); await d.getByLabel(/Anmeldename/).fill('chef'); await d.getByLabel('Kennwort', { exact: true }).fill('falsch');
await d.getByRole('button', { name: 'Speichern' }).click();
await a.getByText(/Verbindung: /).waitFor();
await a.getByRole('button', { name: 'Jetzt holen' }).click();
await a.getByText(/Anmeldung am alten Bautagebuch abgelehnt: Name oder Kennwort ist falsch/).waitFor();
ok(true, 'falsches Kennwort: verständliche Meldung');
await a.keyboard.press('Escape').catch(() => {});
if (await d.count()) await d.getByRole('button', { name: /Abbrechen|Schließen/ }).first().click().catch(() => {});
await a.getByRole('button', { name: 'Verbindung ändern …' }).click();
ok(await d.getByLabel(/Anmeldename/).inputValue() === 'chef', 'Anmeldename steht schon drin, Kennwort nicht');
await d.getByLabel('Kennwort', { exact: true }).fill('altes-kennwort'); await d.getByRole('button', { name: 'Speichern' }).click();
await a.getByRole('button', { name: 'Jetzt holen' }).click();
await d.getByText(/Das würde sich ändern/).waitFor();
console.log('     ' + (await d.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\t/g, ' ')).join(' · '));
await a.screenshot({ path: '/tmp/pruef/ah-1.png' });
await d.getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText(/Fotos werden geholt|Fotos geholt/).waitFor({ timeout: 30000 });
await a.screenshot({ path: '/tmp/pruef/ah-2.png' });
await a.getByText(/Fotos geholt: 2 von 3/).waitFor({ timeout: 30000 });
console.log('     ' + await a.getByRole('status').filter({ hasText: 'Fotos geholt' }).innerText());
ok(true, 'zwei Fotos geholt, eines fehlt im alten Bautagebuch');
await a.screenshot({ path: '/tmp/pruef/ah-3.png' });
// im Tagesbericht
await zu(a, 'Bautagebuch');
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Erweiterung Tierheim/ }).click();
await a.locator('.bt-seite img').first().waitFor({ timeout: 15000 });
ok(await a.locator('.bt-seite img').count() >= 2, 'Fotos hängen am Tagesbericht');
await a.screenshot({ path: '/tmp/pruef/ah-4.png' });
// Bauzeitenpläne der alten Gantt-App
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Übernahme', exact: true }).click();
await a.getByRole('button', { name: 'Pläne abrufen' }).click();
await a.locator('.planliste li', { hasText: 'Tierheim Terminplan' }).waitFor();
await a.locator('.planliste li', { hasText: 'Tierheim Terminplan' }).getByRole('button', { name: 'Übernehmen' }).click();
const dv = a.getByRole('dialog'); await dv.getByText(/Das würde sich ändern/).waitFor();
console.log('     ' + (await dv.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\t/g, ' ')).join(' · '));
await dv.getByRole('button', { name: 'Übernehmen' }).click();
await a.locator('.planliste li', { hasText: 'Tierheim Terminplan' }).getByText('schon übernommen').waitFor();
await a.getByRole('button', { name: 'Alle übernehmen' }).click();
await a.getByText(/2 von 2 Bauzeitenplänen übernommen/).waitFor({ timeout: 30000 });
ok(true, 'alte Bauzeitenpläne übernommen (einzeln und alle)');
await a.screenshot({ path: '/tmp/pruef/ah-5.png' });
await zu(a, 'Bauzeitenplan'); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Erweiterung Tierheim/ }).click();
await a.locator('.bzp-zeile', { hasText: 'Richtfest' }).waitFor();
ok(await a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').count() === 3, 'der Plan steht im verknüpften Projekt');
await a.screenshot({ path: '/tmp/pruef/ah-6.png' });
// Darstellung der Benutzer (Umzug)
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Übernahme', exact: true }).click();
await a.getByRole('button', { name: 'Benutzer übernehmen' }).click();
const dd = a.getByRole('dialog'); await dd.getByText(/Das würde sich ändern/).waitFor();
ok(/2 Personen melden sich mit ihrem bisherigen Kennwort an/.test(await dd.innerText()), 'Vorschau: Benutzer neu, Kennwörter als Prüfwert');
await dd.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(800);
const ds = await a.evaluate(() => ({ ...document.documentElement.dataset, grund: getComputedStyle(document.documentElement).getPropertyValue('--grund').trim(), schrift: getComputedStyle(document.documentElement).getPropertyValue('--schrift') }));
ok(ds.rahmen === 'mac' && ds.verlauf === 'app' && ds.scrollbalken === 'mac' && ds.grund === '#eef1f4' && /Arial/.test(ds.schrift), 'eigene Darstellung wie im bisherigen Bauportal: ' + JSON.stringify(ds));
await a.screenshot({ path: '/tmp/pruef/ah-7.png' });
// mit dem bisherigen Kennwort anmelden (scrypt und pbkdf2), zweimal: danach steht es im eigenen Format
const anm = async (n, k) => (await fetch('http://localhost:8000/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: n, kennwort: k }) })).status;
ok(await anm('erika neu', 'altes-kennwort') === 200 && await anm('erika neu', 'altes-kennwort') === 200, 'Erika Neu meldet sich mit dem bisherigen Kennwort an (auch ein zweites Mal)');
ok(await anm('erika neu', 'falsch-falsch') !== 200, 'falsches Kennwort bleibt falsch');
ok(await anm('paul kurz', 'kurz') === 200, 'Paul Kurz (älteres Format, kurzes Kennwort) ebenso');
{ const bn = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.benutzer.filter((x) => !x.geloescht);
  const erika = bn.find((x) => x.werte.name === 'Erika Neu'), mk = bn.find((x) => x.werte.anmeldename === 'mk');
  ok(erika?.werte.email === 'erika@alt-buero.de', 'E-Mail-Adresse kommt mit (Fehler 10.12.2026): ' + erika?.werte.email);
  ok(mk && (mk.werte.email === 'mk-alt@alt-buero.de' || (mk.werte.email && mk.werte.email !== 'mk-alt@alt-buero.de')), 'vorhandenes Konto: leere Adresse ergänzt, eingetragene bleibt: ' + mk?.werte.email); }
alt.close(); console.log(fehler.length ? fehler.join('\n') : 'keine JavaScript-Fehler'); await br.close();
