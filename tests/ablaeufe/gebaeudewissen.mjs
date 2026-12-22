// Gebäudewissen (Versuch, 22.12.2026): die Ansicht „Wissen (Versuch)“ im Gebäudemodell rechnet für ein Gebäude die Außenwand-Dämmung
// mit Bandbreiten, Rückfragen und LV-Entwurf; eine Antwort („weiß ich“) macht die Spanne enger. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
let s = await S(); let v = s.version?.find((x) => x.werte.projekt === p.id && x.werte.bereich === 'gebaeudemodell');
if (!v) { v = { id: crypto.randomUUID() }; await bef('version', 'anlegen', v.id, { projekt: p.id, bereich: 'gebaeudemodell', name: 'Start', gueltig: true }); }
if (!(s.gebaeude ?? []).some((x) => x.werte.version === v.id && !x.geloescht))
  await bef('gebaeude', 'anlegen', crypto.randomUUID(), { projekt: p.id, version: v.id, name: 'Wissenshaus', nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, keller: 'wu', dach_oben: 'ausgebaut', dachform: 'sattel', tragwerk: 'massiv', fassade: 'wdvs', fenster: 'kunststoff', heizung: 'wp_luft' });
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(1200);
await a.getByText('Wissen (Versuch)').click(); await a.locator('.gw').waitFor({ timeout: 15000 });
const wahl = async (zeile, name) => { await a.locator('.gw .fb-zeile').filter({ hasText: zeile }).getByRole('radio', { name, exact: true }).click(); await a.waitForTimeout(400); };
ok(/Bitte zuerst das Baujahr wählen/.test(await a.locator('.gw').innerText()), 'ohne Baujahr keine Rechnung');
await wahl('Baujahr', '1969–1978'); await wahl('Neue Dämmung', '16 cm');
await a.locator('.gw-zahlen').waitFor({ timeout: 15000 }).catch(() => {});
const text = async () => (await a.locator('.gw').innerText()).replace(/\s+/g, ' ');
let t = await text();
ok(/U-Wert heute [\d,]+ bis [\d,]+/.test(t), 'U-Wert heute als Spanne'); ok(/Kosten netto [\d.]+ € bis [\d.]+ €/.test(t), 'Kosten als Spanne');
ok(/Preis am Markt: [\d.]+ € bis [\d.]+ €/.test(t), 'Spanne aus gemessenen Angeboten');
ok(/plausible Gebäude durchgerechnet/.test(t) && /Bauart der Außenwand macht die Spanne um [\d.]+ € enger/.test(t), 'Rückfragen nach Wirkung');
ok(/nur Entwurf – noch nicht ausschreibungsreif/.test(t) && /WDVS EPS 032, 16 cm/.test(t) && /Genauigkeit B/.test(t), 'LV-Entwurf mit Schranke');
ok(/Drempelhöhe macht die Spanne um [\d.]+ € enger/.test(t), 'Drempelhöhe offen: als Rückfrage mit Wirkung');
const vorher = Number((t.match(/(\d+) plausible/) ?? [])[1]);
ok(/Dach dämmen – die beiden Wege im Vergleich/.test(t) && /von innen, zwischen den Sparren: rund [\d.]+ €/.test(t) && /von außen, auf den Sparren: rund [\d.]+ €/.test(t), 'Dach: beide Wege nebeneinander, bevor entschieden ist');
await wahl('Außenwand schon gedämmt?', 'nein'); await wahl('Bauart der Außenwand', 'einschalig'); await wahl('Drempelhöhe', '1,00 m'); await wahl('Dach schon gedämmt?', 'nein');
t = await text(); const nachher = Number((t.match(/(\d+) plausible/) ?? [])[1]);
ok(/WDVS EPS 032, 16 cm, Altputz/.test(t), 'einschalig und ungedämmt: Position auf Altputz');
ok(nachher < vorher && nachher === 1, `nach zwei Antworten bleibt ein Gebäude (${vorher} → ${nachher})`);
ok(/U-Wert heute [\d,]+ W/.test(t), 'U-Wert heute jetzt ein Wert');
await a.screenshot({ path: '/tmp/pruef/gebaeudewissen.png', fullPage: false });
// gespeichert: als Aussagen an der Hülle – nach dem Neuladen steht alles wieder da; Rückgängig nimmt die letzte Antwort zurück
await a.waitForTimeout(1500);
const o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const meine = (o.wissen_aussage ?? []).filter((x) => !x.geloescht && x.werte.version === v.id);
ok((o.wissen_element ?? []).filter((x) => x.werte.art === 'huelle' && x.werte.version === v.id).length === 1 && meine.length === 6, `eine Hülle, sechs Aussagen gespeichert (${meine.length})`);
ok(meine.some((x) => x.werte.eigenschaft === 'bauart' && x.werte.wort === 'einschalig' && x.werte.stufe === 'A') && meine.some((x) => x.werte.eigenschaft === 'daemmung_cm' && Number(x.werte.zahl) === 16 && x.werte.zustand === 'ziel'), 'Bauart (A) und Ziel-Dämmung stehen als Aussagen da');
await a.reload(); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 }).catch(() => {});
ok(await a.locator('.gw .fb-zeile').filter({ hasText: 'Bauart der Außenwand' }).getByRole('radio', { name: 'einschalig', exact: true }).getAttribute('aria-checked') === 'true', 'nach dem Neuladen: Bauart steht noch da');
await wahl('Dach dämmen', 'von außen, auf den Sparren (14 cm), neue Deckung'); t = await text();
ok(/Eindeckung Tonziegel/.test(t) && /Aufsparrendämmung PIR/.test(t) && /Dach danach 0,1\d/.test(t), 'Dach von außen: Deckung und Aufsparrendämmung im LV-Entwurf, U-Wert danach unter 0,2');
await wahl('Dach dämmen', 'nein');
// kaltes Dach: die oberste Geschossdecke wird zum Bauteil – eigene U-Werte, eigene Rückfrage, eigene Position ohne Gerüst
const haus = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.gebaeude.find((x) => x.werte.version === v.id && !x.geloescht);
await bef('gebaeude', 'aendern', haus.id, { dach_oben: 'kalt' }); await a.reload(); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 }).catch(() => {});
t = await text();
ok(/Oberste Decke heute [\d,]+ bis [\d,]+/.test(t) && /Oberste Decke schon gedämmt\? macht/.test(t) === false, 'kaltes Dach: U-Wert der obersten Decke als Spanne, ohne Maßnahme keine Kostenwirkung');
await wahl('Oberste Geschossdecke dämmen', '24 cm'); t = await text();
ok(/Dämmung oberste Geschossdecke begehbar, 240 mm/.test(t) && /Oberste Decke schon gedämmt\? macht die Spanne um [\d.]+ € enger/.test(t), 'Ziel 24 cm: Position der Decke im LV-Entwurf, die Rückfrage bewegt jetzt die Kosten');
await wahl('Oberste Geschossdecke schon gedämmt?', 'ja'); t = await text();
ok(/Dämmung oberste Geschossdecke begehbar, 160 mm/.test(t), 'schon gedämmt (im Mittel 12 cm): es fehlen 12 cm – die 16-cm-Position');
ok(fehler.length === 0, 'keine Fehler in der Seite ' + fehler.join(' | ')); await br.close();
