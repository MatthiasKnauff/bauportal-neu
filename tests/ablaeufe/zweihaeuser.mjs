// Zwei Gebäude in einer IFC-Datei (27.12.2026) – zweihaeuser.ifc (dienste/ifcdienst/ganzhaus.py, hof=True): das Wohnhaus mit Keller und Satteldach und ein Hinterhaus
// mit zwei Geschossen und Flachdach, die Geschosse beider heißen gleich und liegen gleich hoch. Jedes Haus bekommt seine Geschosse, seine Größe, sein Dach.
// Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { belegVorgeben, planFragen } from './_beleg.mjs';
const B = 'http://localhost:8000', DATEIEN = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Hof mit zwei Häusern', gueltig: false } }] } });
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Hof mit zwei Häusern/ }).click();
const gw = a.locator('.gw'), text = async (l) => (await l.innerText()).replace(/\s+/g, ' ');

await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await gw.waitFor({ timeout: 15000 });
{ const [w] = await Promise.all([a.waitForEvent('filechooser'), gw.getByRole('button', { name: /Plan einlesen \(IFC\)/ }).click()]); await w.setFiles(`${DATEIEN}/zweihaeuser.ifc`);
  await planFragen(a, { zustand: /^Bestand heute/, umfang: /Das ganze Gebäude/ });
  const d = a.getByRole('dialog').last(), u = d.getByRole('button', { name: 'Übernehmen' }); await u.waitFor({ timeout: 60000 }); const t = await text(d); await a.screenshot({ path: '/tmp/pruef/zweihaeuser-vorschau.png' });
  ok(/Zu „Wohnhaus Musterweg 7“ sagt der Plan – Grundfläche \(Umriss\): 89,25 m² · Keller vorhanden: ja · Volle Geschosse: 2 · Über dem obersten Geschoss: kaltes Dach \(unbeheizt\) · Dachform: Satteldach\./.test(t), 'die Vorschau nennt das Wohnhaus für sich · ' + (/Zu „Wohnhaus[^.]+\./.exec(t)?.[0] ?? t.slice(0, 300)));
  ok(/Zu „Hinterhaus“ sagt der Plan – Grundfläche \(Umriss\): 48 m² · [^.]*Volle Geschosse: 2 · [^.]*Dachform: Flachdach/.test(t), '… und das Hinterhaus für sich · ' + (/Zu „Hinterhaus[^.]+\./.exec(t)?.[0] ?? '-'));
  await u.click(); await a.getByText(/ist ins Gebäudemodell übernommen/).first().waitFor({ timeout: 60000 }); }
let o; for (let i = 0; i < 40; i++) { o = await S(); if (o.angabe.filter((x) => x.werte.version === v && x.werte.eigenschaft === 'geschosszahl').length === 2) break; await a.waitForTimeout(250); }
const meine = (l) => l.filter((x) => !x.geloescht && x.werte.version === v), haus = (n) => meine(o.gebaeude).find((x) => x.werte.name === n)?.id, ebenen = (n) => meine(o.geschoss).filter((x) => x.werte.gebaeude === haus(n)).map((x) => `${x.werte.name} ${x.werte.ebene}`).sort().join(', ');
ok(meine(o.gebaeude).length === 2 && ebenen('Wohnhaus Musterweg 7') === 'DG 2, EG 0, KG -1, OG 1' && ebenen('Hinterhaus') === 'EG 0, OG 1', `je Haus seine eigenen Geschosse · ${ebenen('Wohnhaus Musterweg 7')} | ${ebenen('Hinterhaus')}`);
const sagt = (n, e) => { const x = meine(o.angabe).filter((y) => y.werte.gebaeude === haus(n) && y.werte.eigenschaft === e && !y.werte.traeger).map((y) => y.werte.wort || y.werte.zahl); return x.length === 1 ? x[0] : x; };
ok(sagt('Wohnhaus Musterweg 7', 'dach_oben') === 'kalt' && sagt('Hinterhaus', 'dach_oben') === 'nichts' && sagt('Hinterhaus', 'haus_grundflaeche_m2') === 48 && sagt('Hinterhaus', 'unter_eg') === 'kein_keller', 'die Aussagen stehen am richtigen Gebäude, je Eigenschaft eine');

// ---------- im Assistenten ist jedes Haus wählbar und zeigt seine Maße ----------
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.waitForTimeout(1500); await a.screenshot({ path: '/tmp/pruef/zweihaeuser.png' });
const masse = async () => [await gw.getByLabel(/^Volle Geschosse/).inputValue(), await gw.getByLabel(/^Grundfläche/).inputValue()].join(' / '), erst = await masse();
await gw.getByRole('radiogroup', { name: 'Gebäude', exact: true }).getByRole('radio', { name: 'Hinterhaus' }).click(); await a.waitForTimeout(1200); const dann = await masse();
ok(erst === '2 / 89,25' && dann === '2 / 48', 'Schritt 1 zeigt je Haus Geschosse und Grundfläche aus dem Plan · ' + erst + ' → ' + dann);
ok(!fehler.length, 'keine Fehler in der Seite ' + fehler.join(' | '));
await br.close();
