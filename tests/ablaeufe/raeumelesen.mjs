// Gebäudemodell → „Räume“ → „Wohnflächen einlesen“ mit einem Grundriss oder einer Liste als Text, PDF oder Scan (Plan-Dokument, Phase 6; KI-Schicht): Die KI
// (hier antwortet der Ablauf selbst) nennt Räume und Flächen; was so nicht in der Datei steht, fehlt, gespeichert wird nur Angehaktes – als bestätigte Aussagen
// mit der Datei als Beleg. Eigenes Projekt, mit dem Dateidienst.
import { chromium } from 'playwright';
const B = 'http://localhost:8000', br = await chromium.launch(), ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }, fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (...befehle) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, art: 'anlegen', ...b })) } })).json()).ergebnis;
const [pid, vid, gid, ki] = Array.from({ length: 4 }, () => crypto.randomUUID()), zus = { projekt: pid, version: vid };
const r = [...await bef({ objekt: 'projekt', objektId: pid, werte: { nummer: 'R-1', name: 'Räumeprojekt' } }), ...await bef({ objekt: 'version', objektId: vid, werte: { projekt: pid, bereich: 'gebaeudemodell', name: 'Start', gueltig: true } }), ...await bef({ objekt: 'gebaeude', objektId: gid, werte: { ...zus, name: 'Haus', nutzung: 'efh' } })];
ok(r.every((x) => !x.fehler), 'Projekt mit einem Gebäude ' + (r.find((x) => x.fehler)?.fehler ?? ''));
await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Räumeprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.locator('.platz-links .ansichten-nav').getByRole('tab', { name: /^Räume/ }).click(); await a.waitForTimeout(700);
const knopf = a.locator('.menueleiste, .menueband, header, .leiste').getByRole('button', { name: 'Wohnflächen einlesen' }).first(), waehlen = async () => { const [w] = await Promise.all([a.waitForEvent('filechooser'), knopf.click()]); return w; };
{ const w = await waehlen(); ok(!/pdf/.test(await w.element().getAttribute('accept') ?? ''), 'ohne KI: nur Excel und CSV'); }
await bef({ objekt: 'ki_anbindung', objektId: ki, werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://ollama.test:11434', modell: 'test', aktiv: true } }); await a.waitForTimeout(1500);
let gefragt = null; const antwort = { raeume: [{ geschoss: 'Erdgeschoss', name: 'Wohnen', flaeche: 24.5 }, { geschoss: 'Erdgeschoss', name: 'Küche', flaeche: 11.25 }, { geschoss: '', name: 'Hobbyraum', flaeche: 18 }, { geschoss: 'Erdgeschoss', name: 'Sauna', flaeche: 11.25 }] };
await a.route('**/api/ki/text', (x) => { gefragt = x.request().postDataJSON(); return x.fulfill({ json: { vorschlag: JSON.stringify(antwort), extern: false, ersetzt: 0 } }); });
const lesen = async () => { const w = await waehlen(); await w.setFiles({ name: 'Grundriss.txt', mimeType: 'text/plain', buffer: Buffer.from('Grundriss Erdgeschoss M 1:100\nWohnen 24,50 m²\nKüche 11,25 m²\nHobbyraum 18,00 m²\n') }); const f = a.getByRole('dialog', { name: 'Wohnflächen einlesen' }); await f.waitFor({ timeout: 15000 }); return f; };
let f = await lesen(); const t = async () => (await f.innerText()).replace(/\s+/g, ' ');
ok(gefragt?.aufgabe === 'raeume_lesen' && gefragt.projekte?.[0] === pid && /Küche 11,25/.test(gefragt.text), 'die KI bekommt den Text der Datei');
ok(await f.locator('tbody tr').count() === 3 && !/Sauna/.test(await t()) && /Ein Raum, den die KI genannt hat, fehlt hier/.test(await t()), 'drei Räume; die Sauna steht nicht in der Datei und fehlt');
ok(await f.locator('input:checked').count() === 0 && /0 von 3 Räumen angehakt/.test(await t()), 'nichts ist vorgewählt');
await f.getByRole('radio', { name: /^Bestand heute/ }).click(); await f.getByRole('button', { name: 'Übernehmen' }).click(); ok(await f.isVisible() && await a.getByText('Bitte anhaken, welche Räume stimmen.').count() > 0, 'ohne Haken geht es nicht weiter');
await f.getByRole('checkbox', { name: 'alle Räume' }).check(); ok(await f.locator('tbody input:checked').count() === 3 && /3 von 3 Räumen angehakt, 53,75 m²/.test(await t()), 'der Haken im Kopf wählt alle, die Summe steht dabei');
await f.getByRole('button', { name: 'Übernehmen' }).click(); ok(await f.isVisible() && await a.getByText('Bitte wählen, in welchem Geschoss die Räume liegen.').count() > 0, 'zum Hobbyraum nennt die Datei kein Geschoss – es wird gefragt');
await f.getByText('Geschoss wählen …').click(); await a.getByRole('option', { name: 'Kellergeschoss' }).click(); ok(/Kellergeschoss \(neu\) Hobbyraum/.test(await t()), 'das gewählte Geschoss steht am Raum');
await f.getByRole('checkbox', { name: /^Küche/ }).uncheck(); await a.screenshot({ path: '/tmp/pruef/raeumelesen.png' });
await f.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1800);
const da = (l) => (l ?? []).filter((x) => !x.geloescht && x.werte.projekt === pid);
{ const o = await S(), b = da(o.beleg)[0], l = [...da(o.angabe), ...da(o.beziehung)].filter((x) => x.werte.beleg === b?.id), raeume = da(o.raum);
  ok(raeume.map((x) => `${x.werte.name} ${Number(x.werte.flaeche)} ${x.werte.zustand}`).sort().join(', ') === 'Hobbyraum 18 bestand, Wohnen 24.5 bestand', 'zwei Räume mit Fläche, im Bestand da · ' + raeume.map((x) => JSON.stringify(x.werte)).join(' '));
  ok(da(o.geschoss).map((x) => Number(x.werte.ebene)).sort().join() === '-1,0', 'ihre Geschosse sind mit entstanden');
  ok(b?.werte.von_ki === true && b.werte.stufe === 'B' && b.werte.quelle === 'Räume aus „Grundriss.txt“' && l.length > 0 && l.every((x) => x.werte.bestaetigt === true && x.werte.zustand === 'bestand'), 'ein Beleg „von der KI“, jede Aussage und Verbindung bestätigt'); }
f = await lesen(); ok(/Genau diese Datei wurde schon eingelesen/.test(await t()), 'dieselbe Datei noch einmal: derselbe Beleg');
await f.getByRole('radio', { name: /^Bestand heute/ }).click(); await f.getByRole('checkbox', { name: 'alle Räume' }).check(); await f.getByText('Geschoss wählen …').click(); await a.getByRole('option', { name: 'Kellergeschoss' }).click(); ok(/1 neu, 2 schon so da/.test(await t()), 'nur die Küche fehlt noch');
await f.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1500); { const o = await S(); ok(da(o.raum).length === 3 && da(o.beleg).length === 1, 'drei Räume, weiter ein Beleg'); }
await bef({ objekt: 'ki_anbindung', art: 'loeschen', objektId: ki }); ok(fehler.length === 0, 'keine Fehler in der Seite ' + fehler.join(' | ')); await br.close();
