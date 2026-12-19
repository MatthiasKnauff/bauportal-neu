// ausschreiben.de als Quelle der Kopierquelle (18.12.2026): Kataloge A–Z, Baum eines Herstellers, Suche, Übernehmen holt den Text – alles aus dem Browser.
// Die Antworten von ausschreiben.de sind hier ersetzt (der Prüfserver ist ohne Internet). Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const G1 = '0f0f0f0f-1234-4abc-8def-0123456789ab', G2 = 'dd510435-1949-48d2-ac41-e6f04ed84c35';
const cors = { 'access-control-allow-origin': '*' };
await a.route('https://catalog.ausschreiben.de/api/v3/CatalogsAz/az', (r) => r.fulfill({ json: { M: [{ key: 'muster_putz', title: 'Muster GmbH – Putze' }] }, headers: cors }));
await a.route('https://adeprod0sa.blob.core.windows.net/live-catalog-public/catalog/muster_putz/cache/tree_br.json', (r) => r.fulfill({ json: [[1, '00000000000000000000000000000001', 'Muster GmbH – Putze', 1, [[2, '00000000000000000000000000000002', 'Innenputz', 1, [[3, G1.replace(/-/g, ''), 'Kalkputz innen', 5]]]]]], headers: cors }));
await a.route('https://searchservice.ausschreiben.de/api/v3/Search/searchTerm/**', (r) => r.fulfill({ json: { totalCatalogItemHitsCount: 1, catalogItemHits: [{ guid: G2, titleHtml: 'Gipsputz einlagig', teaserHtml: '', catalogKey: 'muster_putz', catalogName: 'Muster GmbH – Putze', itemType: 0 }] }, headers: cors }));
await a.route('https://catalog.ausschreiben.de/api/v3/CatalogView/catalogItemGuid/*/details', (r) => { const g = r.request().url().split('/').at(-2);
  r.fulfill({ json: { viewGroups: [{ viewGroup: 100, viewGroupItems: [{ viewGroup: 100, title: g === G1 ? 'Kalkputz innen' : 'Gipsputz einlagig', text: '<p>Langtext von ausschreiben.de</p>', additionalInfos: [{ title: 'unit', text: 'm2' }] }] }] }, headers: cors }); });
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
await a.locator('.lvt-zeilen .lvt-zeile[data-id]').first().waitFor();
await a.locator('.lvt-zeilen').getByText(/Maler aus G/).first().click(); await a.waitForTimeout(400);
const vorher = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.lv_position.length;
await a.locator('.menueleiste').getByRole('button', { name: 'Kataloge' }).click();
const q = a.locator('.kopierquelle'); await q.waitFor();
await q.getByRole('button', { name: /Quelle:/ }).first().click(); await a.getByRole('option', { name: 'ausschreiben.de' }).click();
await q.getByText('Muster GmbH – Putze').click(); await q.getByText('Innenputz', { exact: true }).click();
await q.locator('.kb-pos', { hasText: 'Kalkputz innen' }).locator('.auswahl-haken').check();
await q.getByRole('button', { name: '← Übernehmen' }).click(); await a.waitForTimeout(1000);
let o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.lv_position;
let p = o.find((x) => x.werte.kurztext === 'Kalkputz innen');
ok(!!p && p.werte.langtext === 'Langtext von ausschreiben.de' && p.werte.einheit === 'm²' && new RegExp(G1).test(p.werte.herkunft ?? ''), 'Baum: Position mit Langtext, Einheit und Quelle übernommen');
await q.locator('.kb-kopf input[type=search]').fill('Gipsputz'); await q.locator('.kb-pos', { hasText: 'Gipsputz einlagig' }).waitFor();
await q.locator('.kb-pos', { hasText: 'Gipsputz einlagig' }).locator('.auswahl-haken').check();
// eine Zeile im LV wählen (Ziel des Einfügens): die Kopierquelle bleibt, wie sie ist – Suche und Haken (Fehler 18.12.2026: fing neu an)
await a.locator('.lvt-zeilen .lvt-zeile[data-id]').first().click(); await a.waitForTimeout(600);
ok(await q.locator('.kb-pos', { hasText: 'Gipsputz einlagig' }).locator('.auswahl-haken').isChecked().catch(() => false), 'Zeile im LV gewählt: Suche und Haken bleiben');
await q.getByRole('button', { name: '← Übernehmen' }).click(); await a.waitForTimeout(1000);
o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.lv_position;
ok(o.some((x) => x.werte.kurztext === 'Gipsputz einlagig') && o.length === vorher + 2, 'Suche: Treffer übernommen');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
