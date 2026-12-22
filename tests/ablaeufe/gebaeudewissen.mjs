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
await a.getByText('Wissen (Versuch)').click(); await a.locator('.gw-zahlen').waitFor({ timeout: 15000 }).catch(() => {});
const text = async () => (await a.locator('.gw').innerText()).replace(/\s+/g, ' ');
let t = await text();
ok(/U-Wert heute [\d,]+ bis [\d,]+/.test(t), 'U-Wert heute als Spanne'); ok(/Kosten netto [\d.]+ € bis [\d.]+ €/.test(t), 'Kosten als Spanne');
ok(/Preis am Markt: [\d.]+ € bis [\d.]+ €/.test(t), 'Spanne aus gemessenen Angeboten');
ok(/plausible Gebäude durchgerechnet/.test(t) && /Bauart der Außenwand macht die Spanne um [\d.]+ € enger/.test(t), 'Rückfragen nach Wirkung');
ok(/nur Entwurf – noch nicht ausschreibungsreif/.test(t) && /WDVS EPS 032, 16 cm/.test(t) && /Genauigkeit B/.test(t), 'LV-Entwurf mit Schranke');
const vorher = Number((t.match(/(\d+) plausible/) ?? [])[1]);
await a.locator('.gw .fb-zeile').filter({ hasText: 'Schon gedämmt?' }).getByRole('radio', { name: 'nein' }).click(); await a.waitForTimeout(300);
await a.locator('.gw .fb-zeile').filter({ hasText: 'Bauart der Außenwand' }).getByRole('radio', { name: 'einschalig' }).click(); await a.waitForTimeout(300);
t = await text(); const nachher = Number((t.match(/(\d+) plausible/) ?? [])[1]);
ok(/WDVS EPS 032, 16 cm, Altputz/.test(t), 'einschalig und ungedämmt: Position auf Altputz');
ok(nachher < vorher && nachher === 1, `nach zwei Antworten bleibt ein Gebäude (${vorher} → ${nachher})`);
ok(/U-Wert heute [\d,]+ W/.test(t), 'U-Wert heute jetzt ein Wert');
await a.screenshot({ path: '/tmp/pruef/gebaeudewissen.png', fullPage: false });
ok(fehler.length === 0, 'keine Fehler in der Seite ' + fehler.join(' | ')); await br.close();
