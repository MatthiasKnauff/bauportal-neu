// Umgebung der Baustelle (Zensus 2022, 26.12.2026): Der Katalog kommt über Verwaltung → Updates (ganz Deutschland, zwei Teile); liegt die Baustelle in einer
// Zelle mit Auszählung, steht im Assistenten, womit die Umgebung heizt, und die Annahme zur Heizung nennt den Zensus als Quelle. Läuft nach
// gebaeudewissen.mjs (Kataloge, Musterprojekt mit „Wissenshaus“). Der Standort steht am Projekt – gesucht wird nichts.
import { chromium } from 'playwright';
import { assistentAlles } from './_assistent.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const oeffnen = async () => { await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
  await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(1200); await assistentAlles(a); await a.waitForTimeout(1500); };
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
// der Standort der Baustelle: Essen-Bredeney, Zelle N3148E4111 (458 beheizte Wohngebäude, 255 davon Ein- und Zweifamilienhäuser)
await bef('projekt', 'aendern', p.id, { lat: 51.4068778, lon: 6.9908713 });
// ohne den Katalog: Der Assistent sagt, dass er fehlt – und rechnet wie bisher
await oeffnen();
let zeile = a.locator('[data-umgebung]');
ok(/Der Katalog „Zensus 2022“ ist nicht eingespielt/.test(await zeile.innerText().catch(() => '')), 'ohne Katalog: Der Hinweis nennt ihn und wo er eingespielt wird');
ok(!(await S()).projekt.find((x) => x.id === p.id).werte.umgebung, '… am Projekt steht nichts');
// der Katalog: ganz Deutschland
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.getByRole('tab', { name: 'Updates', exact: true }).click();
const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: 'Zensus 2022 (Gebäude nach Baujahr, Typ und Energieträger)', exact: true }) });
const start = Date.now(); await kasten.getByRole('button', { name: 'Einspielen' }).click();
const dlg = a.getByRole('dialog'); await dlg.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 300000 });
ok(/89\.449 Gitterzellen des Zensus 2022 werden eingespielt/.test(await dlg.innerText()), 'Vorschau: 89.449 Einträge (die Zellen und ganz Deutschland)');
await dlg.getByRole('button', { name: 'Übernehmen' }).click(); await dlg.waitFor({ state: 'detached', timeout: 300000 });
console.log(`     eingespielt in ${Math.round((Date.now() - start) / 1000)} s`);
await a.locator('.kopf .marke').click(); await a.locator('.st-raster').waitFor();
// der Assistent holt die Umgebung: Sie steht danach am Projekt und in Schritt 2
await oeffnen(); await a.waitForTimeout(2500);
const u = JSON.parse((await S()).projekt.find((x) => x.id === p.id).werte.umgebung || '{}');
ok(u.zelle === 'N3148E4111' && u.fuer === '51.4068778,6.9908713' && /^\d{3}:\d+( \d{3}:\d+)+$/.test(u.z) && u.de?.frei > 9000000, 'am Projekt: der Auszug der Zelle, wofür er geholt wurde, und die Bauweise für ganz Deutschland');
zeile = a.locator('[data-umgebung]'); const t = await zeile.innerText().catch(() => '');
ok(/Umgebung der Baustelle \(Zensus 2022, Gitterzelle N 3148, E 4111\): Von \d+ Ein- und Zweifamilienhäusern( der Baujahre [\d bisa]+)? heizen \d+ % mit Gas, \d+ % mit Heizöl/.test(t), 'Schritt 2: womit die Umgebung heizt – ' + t.slice(0, 160));
// die Annahme zur Heizung trägt den Zensus als Quelle; die bisherige (IWU allein) steht daneben
const s = await S(), g = s.gebaeude.find((x) => x.werte.projekt === p.id && !x.geloescht && x.werte.name === 'Wissenshaus');
const quellen = [...new Set(s.angabe.filter((x) => !x.geloescht && x.werte.gebaeude === g.id && x.werte.eigenschaft === 'heizung' && x.werte.gewicht != null).map((x) => s.beleg.find((b) => b.id === x.werte.beleg)?.werte.quelle ?? ''))];
ok(quellen.some((q) => /^Zensus 2022, Gitterzelle N 3148, E 4111: Energieträger der Heizung von \d+ Ein- und Zweifamilienhäusern/.test(q)) && quellen.some((q) => /^IWU/.test(q)), 'Annahme zur Heizung: Beleg „Zensus 2022 …“, die bisherige bleibt daneben – ' + quellen.length + ' Belege');
ok(!(await a.locator('.gw').innerText()).includes('Die Annahmen aus den Bibliotheken werden gerade'), 'gerechnet wird mit dem, was gespeichert ist – nichts fehlt');
ok(fehler.length === 0, 'keine Fehler in der Seite' + (fehler.length ? ': ' + fehler[0] : ''));
await br.close();
