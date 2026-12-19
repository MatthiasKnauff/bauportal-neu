// Grundstückskarte (Anforderung 43): aus den Projektdaten öffnen, Kataster eingeschaltet, Luftbild und Bodenrichtwerte zuschaltbar,
// Werte daneben (Flurstück, Fläche, Höhe, Bodenrichtwert), Klick auf den Bodenrichtwert schaltet seine Ebene ein, verschieben, Maßstab,
// im eigenen Fenster. Die Dienste von Geobasis NRW sind eine Attrappe auf 8096 (frisch.sh setzt WETTER_GEO_URL, ALKIS_URL, DGM_URL,
// WMS_NRW_URL); hinaus gehen nur Anschrift bzw. Koordinaten, nie der Projektname. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import http from 'node:http';
import { deflateSync } from 'node:zlib';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
// ein PNG in einer Farbe (b × h), damit die Ebenen zu sehen sind
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; };
const teil = (typ, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const t = Buffer.concat([Buffer.from(typ), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([l, t, c]); };
const png = (b, h, [r, g, bl, al]) => { const kopf = Buffer.alloc(13); kopf.writeUInt32BE(b); kopf.writeUInt32BE(h, 4); kopf[8] = 8; kopf[9] = 6;
  const zeile = Buffer.concat([Buffer.from([0]), Buffer.alloc(b * 4).map((_, i) => [r, g, bl, al][i % 4])]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), teil('IHDR', kopf), teil('IDAT', deflateSync(Buffer.concat(Array(h).fill(zeile)))), teil('IEND', Buffer.alloc(0))]); };
const gefragt = [];
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); gefragt.push(decodeURIComponent(q.url));
  if (u.pathname === '/search') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify([{ lat: '51.4556', lon: '7.0116', address: { 'ISO3166-2-lvl4': 'DE-NW' } }])); }
  // Flurstücksauskunft: tatsächliche Nutzung – eine Fläche rings um die Baustelle (51.4556 / 7.0116 ≈ E 361852, N 5702367)
  if (u.pathname === '/alkis' && /Nutzung/.test(u.searchParams.get('TYPENAMES') ?? '')) return r.end('<wfs:FeatureCollection xmlns:wfs="w" xmlns:ave="a" xmlns:gml="g"><wfs:member><ave:Nutzung><ave:nutzart>Wohnbaufläche</ave:nutzart><ave:geometrie><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList srsDimension="2">361700 5702200 362000 5702200 362000 5702500 361700 5702500 361700 5702200</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></ave:geometrie></ave:Nutzung></wfs:member></wfs:FeatureCollection>');
  if (u.pathname === '/alkis') return r.end('<wfs:FeatureCollection xmlns:wfs="w" xmlns:ave="a"><wfs:member><ave:Flurstueck><ave:gemarkung>Altendorf</ave:gemarkung><ave:flur>3</ave:flur><ave:flstnrzae>123</ave:flstnrzae><ave:flstnrnen>4</ave:flstnrnen><ave:flaeche>412,5</ave:flaeche><ave:lagebeztxt>Musterweg 1</ave:lagebeztxt></ave:Flurstueck></wfs:member></wfs:FeatureCollection>');
  if (u.pathname === '/dgm') { r.statusCode = 503; return r.end(); }
  if (u.searchParams.get('REQUEST') === 'GetFeatureInfo') { r.setHeader('content-type', 'application/geo+json'); return r.end(JSON.stringify({ type: 'FeatureCollection', features: [{ properties: { BRW: '420', NUTA: 'W', BRZNAME: 'Altendorf Süd', STAG: '2026-01-01' } }] })); }
  if (u.pathname.includes('/tiles/')) { r.setHeader('content-type', 'image/png'); return r.end(png(256, 256, u.pathname.includes('dop') ? [120, 160, 100, 255] : [0, 0, 0, 0])); }   // fertige Kacheln von NRW (WMTS)
  if (u.searchParams.get('REQUEST') === 'GetMap') {
    const b = Number(u.searchParams.get('WIDTH')), h = Number(u.searchParams.get('HEIGHT'));
    const farbe = u.pathname.includes('dop') ? [120, 160, 100, 255] : u.pathname.includes('boris') ? [255, 200, 0, 90] : [0, 0, 0, 0];
    r.setHeader('content-type', 'image/png'); return r.end(png(b, h, farbe));
  }
  r.statusCode = 404; r.end();
});
await new Promise((x) => srv.listen(8096, x));
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click();
await a.getByRole('tab', { name: 'Projekte', exact: true }).click();
await a.locator('.platz-mitte tbody tr', { hasText: 'Musterprojekt' }).first().click(); await a.waitForTimeout(300);
await a.locator('.platz-rechts').getByRole('button', { name: 'Grundstückskarte …' }).click();
const d = a.getByRole('dialog', { name: /^Grundstückskarte – M-001 Musterprojekt/ }); await d.waitFor();
await d.locator('.gk-werte table').waitFor({ timeout: 10000 });
const werte = await d.locator('.gk-werte').innerText();
ok(/123\/4/.test(werte) && /Altendorf, Flur 3/.test(werte) && /413 m²|412,5|413/.test(werte), 'Werte: Flurstück 123/4, Altendorf, Flur 3, Fläche');
ok(/420 €\/m²/.test(werte) && /Stichtag 01\.01\.2026/.test(werte), 'Bodenrichtwert 420 €/m² mit Stichtag');
ok(/Höhendienst|nicht erreichbar|Fehler/.test(werte), 'Höhe nicht da: Hinweis statt Abbruch');
ok(/Tatsächliche Nutzung\s*Wohnbaufläche/.test(werte) && /Musterweg 1/.test(werte), 'Flurstücksauskunft: Lage und tatsächliche Nutzung (19.12.2026)');
ok(await d.getByRole('checkbox', { name: /Kataster/ }).isChecked() && !(await d.getByRole('checkbox', { name: 'Luftbild' }).isChecked()), 'Kataster eingeschaltet, Luftbild aus');
await d.locator('.gk-schicht').first().waitFor();
ok(await d.locator('.gk-schicht').count() === 2 && (await d.locator('.gk-schicht').first().getAttribute('aria-label')) === 'Blasse Karte (Hintergrund)', 'ab Werk: blasse Karte unter dem Kataster');
await d.getByRole('checkbox', { name: 'Blasse Karte (Hintergrund)' }).uncheck(); await a.waitForTimeout(400);
ok(await d.locator('.gk-schicht').count() === 1 && (await d.locator('.gk-schicht').first().getAttribute('aria-label')) !== 'Blasse Karte (Hintergrund)', 'blasse Karte lässt sich ausschalten');
await d.getByRole('checkbox', { name: 'Luftbild' }).check(); await a.waitForTimeout(400);
ok(await d.locator('.gk-schicht').count() === 2 && (await d.locator('.gk-schicht').first().getAttribute('aria-label')) === 'Luftbild', 'Luftbild dazu, unter dem Kataster');
await d.locator('.gk-wert', { hasText: 'Bodenrichtwert' }).click(); await a.waitForTimeout(400);
ok(await d.getByRole('checkbox', { name: 'Bodenrichtwerte' }).isChecked() && await d.locator('.gk-schicht').count() === 3 && await d.getByRole('checkbox', { name: /Hochwasser/ }).count() === 1, 'Klick auf den Bodenrichtwert schaltet seine Ebene ein');
ok(await d.locator('.gk-legenden section', { hasText: 'Bodenrichtwerte' }).locator('.gk-legende img').count() === 0 && await d.locator('.gk-legenden section', { hasText: 'Bodenrichtwerte' }).locator('.gk-zeichen li').count() === 2, 'Bodenrichtwerte: eigene Legende (Zonengrenze, Wert) statt der Kästchen des Dienstes');
// verschieben und Maßstab: neue Ausschnitte, die Marke der Baustelle wandert mit
const vorher = gefragt.filter((x) => x.includes('GetMap')).length, marke0 = await d.locator('.gk-marke').boundingBox();
const k = await d.locator('.gk-karte').boundingBox();
await a.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await a.mouse.down(); await a.mouse.move(k.x + k.width / 2 + 80, k.y + k.height / 2 + 40, { steps: 5 }); await a.mouse.up(); await a.waitForTimeout(600);
const marke1 = await d.locator('.gk-marke').boundingBox();
ok(Math.abs(marke1.x - marke0.x - 80) <= 2 && Math.abs(marke1.y - marke0.y - 40) <= 2, `verschoben: die Baustelle wandert mit (${Math.round(marke1.x - marke0.x)}, ${Math.round(marke1.y - marke0.y)})`);
{ const neu = gefragt.filter((x) => x.includes('GetMap')).length - vorher, alle = await d.locator('.gk-kachel').count();
  ok(neu < alle / 2, `verschoben: nur neue Randkacheln geholt (${neu} von ${alle} Kacheln)`); }
const mass0 = await d.locator('.gk-massstab').innerText();
await d.getByRole('button', { name: 'Weiter weg' }).click(); await a.waitForTimeout(300);
ok((await d.locator('.gk-massstab').innerText()) !== mass0, `Maßstab: ${mass0} → ${await d.locator('.gk-massstab').innerText()}`);
await d.getByRole('button', { name: 'Zur Baustelle' }).click(); await a.waitForTimeout(300);
const m2 = await d.locator('.gk-marke').boundingBox(), k2 = await d.locator('.gk-karte').boundingBox();
ok(Math.abs(m2.x + m2.width / 2 - (k2.x + k2.width / 2)) <= 2, 'Zur Baustelle: wieder in der Mitte');
ok(!gefragt.some((x) => /Musterprojekt|M-001/.test(x)), 'hinaus gehen Anschrift und Koordinaten, nie der Projektname');
ok(gefragt.filter((x) => x.includes('GetMap')).every((x) => /CRS=EPSG:25832/.test(x)), 'Karten in UTM 32');
// Kacheln: feste Adressen, gemerkt – noch einmal dieselbe Ansicht fragt den Kartendienst nicht erneut
{ const n0 = gefragt.filter((x) => x.includes('GetMap')).length;
  const r = await a.request.get('http://localhost:8000' + await d.locator('.gk-kachel').first().getAttribute('src'));
  ok(r.status() === 200 && /max-age=604800/.test(r.headers()['cache-control'] ?? '') && gefragt.filter((x) => x.includes('GetMap')).length === n0, 'Kachel aus dem Zwischenspeicher des Servers, eine Woche im Browser'); }
{ const w = gefragt.filter((x) => x.includes('GetMap')).map((x) => /WIDTH=(\d+)/.exec(x)?.[1]); ok(w.length > 0 && w.every((x) => x === '256'), 'Karte aus Kacheln zu 256 × 256'); }
// Werkzeuge wie in TIM-online (19.12.2026): Strecke, Fläche, Koordinate, Absprung nach TIM-online
{ const W = d.getByRole('toolbar', { name: 'Werkzeuge der Karte' }), kb = await d.locator('.gk-karte').boundingBox(), mx = kb.x + kb.width / 2, my = kb.y + kb.height / 2;
  const mpp = Number((await d.locator('.gk-massstab').innerText()).replace(/\D/g, '')) / 100;   // „x m“ auf 100 px
  const tim = await W.getByRole('link', { name: /TIM-online/ }).getAttribute('href');
  ok(/^https:\/\/www\.tim-online\.nrw\.de\/tim-online2\/\?center=36\d{4},570\d{4}&scale=\d+$/.test(tim ?? ''), 'TIM-online öffnet denselben Ort: ' + tim);
  const geholt = gefragt.length;
  await W.getByRole('button', { name: 'Strecke' }).click();
  await a.mouse.click(mx - 100, my); await a.waitForTimeout(150); await a.mouse.click(mx + 100, my); await a.waitForTimeout(300);
  const st = await d.locator('.gk-messwert').innerText(), soll = 200 * mpp;
  const ist = Number(/Strecke ([\d.,]+) m/.exec(st)?.[1]?.replace(/\./g, '').replace(',', '.'));
  ok(Math.abs(ist - soll) / soll < 0.03, `Strecke messen: ${st.split('\n')[0]} (200 px ≈ ${soll} m)`);
  ok(gefragt.length === geholt && await d.locator('.gk-marke').count() === 1, 'beim Messen wird keine Stelle gewählt und nichts abgefragt');
  await W.getByRole('button', { name: 'Fläche' }).click();
  for (const [x, y] of [[-50, -50], [50, -50], [50, 50], [-50, 50]]) { await a.mouse.click(mx + x, my + y); await a.waitForTimeout(120); }
  const fl = await d.locator('.gk-messwert').innerText(), fsoll = (100 * mpp) ** 2;
  const fist = Number(/Fläche ([\d.,]+) m²/.exec(fl)?.[1]?.replace(/\./g, '').replace(',', '.'));
  ok(Math.abs(fist - fsoll) / fsoll < 0.05 && /Umfang/.test(fl) && await d.locator('.gk-mess polygon').count() === 1, `Fläche messen: ${fl.split('\n')[0]} (≈ ${fsoll} m²)`);
  await d.locator('.gk-messwert').getByRole('button', { name: 'Letzten Punkt weg' }).click();
  ok(await d.locator('.gk-mess circle').count() === 3, 'Letzten Punkt weg');
  await a.keyboard.press('Escape'); await a.waitForTimeout(200);
  ok(await d.locator('.gk-mess').count() === 0 && await d.isVisible(), 'Esc löscht die Messung, das Fenster bleibt offen');
  await W.getByRole('button', { name: 'Koordinate' }).click();
  await a.mouse.click(mx, my); await a.waitForTimeout(800);
  const ko = await d.locator('.gk-messwert').innerText();
  ok(/E 361\.8\d\d,\d\d · N 5\.702\.3\d\d,\d\d/.test(ko) && /UTM 32/.test(ko), 'Koordinate der Stelle: ' + ko.split('\n')[0]);
  ok(gefragt.some((x) => x.startsWith('/dgm')), 'Koordinate fragt die Geländehöhe ab');
  await W.getByRole('button', { name: 'Wählen' }).click();
  ok(await d.locator('.gk-messwert').count() === 0, 'Wählen: kein Messwert mehr'); }
await a.screenshot({ path: '/tmp/pruef/grundstueck.png' });
// schmal: Werte unter der Karte
await a.setViewportSize({ width: 700, height: 900 }); await a.waitForTimeout(400);
const kb = await d.locator('.gk-karte').boundingBox(), wb = await d.locator('.gk-werte').boundingBox();
ok(wb.y > kb.y + kb.height - 2, 'schmal: Werte unter der Karte');
await a.screenshot({ path: '/tmp/pruef/grundstueck-schmal.png' });
await a.setViewportSize({ width: 1500, height: 900 });
ok(await d.getByRole('button', { name: 'Im eigenen Fenster' }).count() === 0, 'kein „Im eigenen Fenster“ mehr – man zieht das Fenster über den Rand hinaus (11.12.2026)');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close(); srv.close();
