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
  if (u.pathname === '/alkis') return r.end('<wfs:FeatureCollection xmlns:wfs="w" xmlns:ave="a"><wfs:member><ave:Flurstueck><ave:gemarkung>Altendorf</ave:gemarkung><ave:flur>3</ave:flur><ave:flstnrzae>123</ave:flstnrzae><ave:flstnrnen>4</ave:flstnrnen><ave:flaeche>412,5</ave:flaeche><ave:lagebeztxt>Musterweg 1</ave:lagebeztxt></ave:Flurstueck></wfs:member></wfs:FeatureCollection>');
  if (u.pathname === '/dgm') { r.statusCode = 503; return r.end(); }
  if (u.searchParams.get('REQUEST') === 'GetFeatureInfo') { r.setHeader('content-type', 'application/geo+json'); return r.end(JSON.stringify({ type: 'FeatureCollection', features: [{ properties: { BRW: '420', NUTA: 'W', BRZNAME: 'Altendorf Süd', STAG: '2026-01-01' } }] })); }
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
await a.screenshot({ path: '/tmp/pruef/grundstueck.png' });
// schmal: Werte unter der Karte
await a.setViewportSize({ width: 700, height: 900 }); await a.waitForTimeout(400);
const kb = await d.locator('.gk-karte').boundingBox(), wb = await d.locator('.gk-werte').boundingBox();
ok(wb.y > kb.y + kb.height - 2, 'schmal: Werte unter der Karte');
await a.screenshot({ path: '/tmp/pruef/grundstueck-schmal.png' });
await a.setViewportSize({ width: 1500, height: 900 });
// im eigenen Fenster
const [f] = await Promise.all([a.context().waitForEvent('page'), d.getByRole('button', { name: 'Im eigenen Fenster' }).click()]);
await f.waitForLoadState(); f.on('pageerror', (e) => fehler.push('Fenster JS: ' + e.message));
await f.locator('.gk-werte table').waitFor({ timeout: 10000 });
ok(/Grundstückskarte/.test(await f.title()) && await a.getByRole('dialog', { name: /^Grundstückskarte/ }).count() === 0, 'im eigenen Fenster; das Fenster im Bauportal ist zu');
ok(await f.getByRole('checkbox', { name: 'Luftbild' }).isChecked(), 'Ebenen gemerkt');
await f.screenshot({ path: '/tmp/pruef/grundstueck-fenster.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close(); srv.close();
