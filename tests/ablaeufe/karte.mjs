// App „Karte“ (Wunsch 04.12.2026): Anschrift frei eingeben oder Projekt/Adresse suchen, Karte mit Ebenen und allen Baustellen, Werte daneben.
// Dieselbe Attrappe der Dienste von NRW wie grundstueck.mjs (8096). Läuft nach f2.mjs.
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
  if (u.pathname.startsWith('/3dg/collections/building/items')) { r.setHeader('content-type', 'application/json');   // ein Nachbarhaus, 8 m hoch (LoD2)
    const v = []; for (const z of [80, 88]) for (const [x, y] of [[0, 0], [1.4e-4, 0], [1.4e-4, 9e-5], [0, 9e-5]]) v.push([7.0116 + 3.6e-4 + x, 51.4556 + y, z]);
    const f = (...k) => [k];
    return r.end(JSON.stringify({ type: 'CityJSON', version: '1.1', vertices: v, CityObjects: { nachbar: { type: 'Building', geometry: [{ type: 'Solid', lod: '2',
      boundaries: [[f(0, 3, 2, 1), f(4, 5, 6, 7), f(0, 1, 5, 4), f(1, 2, 6, 5), f(2, 3, 7, 6), f(3, 0, 4, 7)]] }] } } })); }
  if (u.pathname === '/search') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify([{ lat: '51.4556', lon: '7.0116', address: { 'ISO3166-2-lvl4': 'DE-NW' } }])); }
  if (u.pathname === '/alkis') return r.end('<wfs:FeatureCollection xmlns:wfs="w" xmlns:ave="a"><wfs:member><ave:Flurstueck><ave:gemarkung>Altendorf</ave:gemarkung><ave:flur>3</ave:flur><ave:flstnrzae>123</ave:flstnrzae><ave:flstnrnen>4</ave:flstnrnen><ave:flaeche>412,5</ave:flaeche><ave:lagebeztxt>Musterweg 1</ave:lagebeztxt></ave:Flurstueck></wfs:member></wfs:FeatureCollection>');
  if (u.pathname === '/dgm') { r.statusCode = 503; return r.end(); }
  if (u.searchParams.get('REQUEST') === 'GetFeatureInfo' && u.searchParams.get('INFO_FORMAT') === 'text/html') { r.setHeader('content-type', 'text/html'); return r.end('<table><tr><td><a href="https://beispiel.de/plaene/BP-12.pdf">Plan 12 (PDF)</a></td></tr><img src="https://beispiel.de/x.png"></table>'); }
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
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Karte$/ }) }).click();
await a.locator('.kt').waitFor();
await a.locator('.platz-rechts .gk-werte table').waitFor({ timeout: 10000 });
ok(/123\/4/.test(await a.locator('.platz-rechts .gk-werte').innerText()), 'vorgewählt: die Baustelle des Projekts mit Flurstück 123/4');
ok(await a.getByRole('checkbox', { name: 'Topographische Karte' }).isChecked() && await a.getByRole('checkbox', { name: /Kataster/ }).isChecked(), 'Ebenen: Topographische Karte und Kataster');
await a.locator('.kt .gk-schicht').first().waitFor();
ok(gefragt.some((x) => x.includes('/geobasis/wmts_nw_dtk/tiles/nw_dtk_col/EPSG_25832_16/')), 'Grundkarte als fertige Kacheln von Geobasis NRW (WMTS, 18.12.2026)');
ok(await a.locator('.kt .gk-marke.an').count() === 1, 'die gewählte Baustelle als Punkt hervorgehoben');
ok(/Musterprojekt/.test(await a.locator('.platz-rechts .gk-rechts').innerText()) && await a.locator('.kt .gk-rechts').count() === 0, 'Werte und Ebenen in der rechten Seite (Wunsch 04.12.2026), nicht in der Mitte');
{ const l = a.locator('.platz-rechts').getByRole('button', { name: 'Als bewegliches Fenster lösen' }); ok(await l.count() === 1, 'rechte Seite wie überall: anheften, schweben, als Fenster lösen');
  await l.click(); await a.waitForTimeout(300); ok(/123\/4/.test(await a.locator('.gk-werte').first().innerText()), 'als bewegliches Fenster: Werte bleiben');
  await a.getByRole('button', { name: 'Wieder rechts andocken' }).click(); await a.waitForTimeout(300); }
// frei eingegebene Anschrift
const n0 = gefragt.length;
await a.locator('.kt-kopf .auswahlliste-knopf').click();
await a.keyboard.type('Kettwiger Straße 1, 45127 Essen'); await a.waitForTimeout(200);
await a.getByRole('option', { name: /auf der Karte suchen/ }).click(); await a.waitForTimeout(800);
ok(gefragt.slice(n0).some((x) => /\/search.*Kettwiger Straße 1, 45127 Essen/.test(x)), 'freie Anschrift: geht an den Ortsdienst');
await a.locator('.platz-rechts .gk-werte table').waitFor({ timeout: 10000 });
ok(await a.locator('.kt .gk-marke.an').count() === 1 && /Kettwiger/.test(await a.locator('.kt-kopf').innerText()), 'freie Anschrift: als Punkt auf der Karte, Werte daneben');
// Klick auf eine Baustelle wählt das Projekt
// (die Attrappe setzt jede Anschrift auf denselben Punkt – die Baustelle liegt unter der freien Anschrift)
await a.locator('.kt .gk-marke:not(.an)').first().dispatchEvent('click'); await a.waitForTimeout(500);
ok(/Musterprojekt/.test(await a.locator('.kt-kopf').innerText()), 'Klick auf eine Baustelle wählt ihr Projekt');
ok(await a.getByRole('button', { name: 'Tabelle' }).count() === 0, 'kein Umschalter Karten/Tabelle (die Mitte ist die Karte)');
ok(/Musterprojekt/.test(await a.locator('.platz-links').innerText()), 'links die Baustellen als Liste');
ok(!gefragt.some((x) => /Musterprojekt|M-001/.test(x)), 'hinaus gehen Anschrift und Koordinaten, nie ein Name');
// Starkregen vom Bund (BKG) und Bebauungspläne der Städte (Entscheidung 04.12.2026)
await a.getByRole('checkbox', { name: /Starkregen/ }).check(); await a.waitForTimeout(800);
ok(gefragt.some((x) => x.includes('/wms_starkregen') && x.includes('nw_tiefe_agw') && /CRS=EPSG:25832/.test(x)), 'Starkregen: Hinweiskarte des BKG (Überflutungstiefe NRW) geholt');
await a.getByRole('checkbox', { name: /Bebauungspläne/ }).check(); await a.waitForTimeout(300);
ok(await a.locator('.kt .gk-schicht[aria-label^="Bebauungspläne (Dienste der Städte): Metropole Ruhr"]').count() === 1, 'Bebauungspläne: ohne Eintrag im Büro die Übersicht Metropole Ruhr (RVR)');
await a.getByRole('checkbox', { name: /Bodenrichtwerte/ }).check(); await a.locator('.gk-kartenlinks a', { hasText: 'Plan 12 (PDF)' }).first().waitFor({ timeout: 8000 }).catch(() => {});
ok(await a.locator('.gk-kartenlinks a', { hasText: 'Plan 12 (PDF)' }).first().getAttribute('href').catch(() => '') === 'https://beispiel.de/plaene/BP-12.pdf', 'Links aus den Karten: was der Dienst an der Stelle verlinkt (z. B. ein PDF), als Link bei den Werten');
await a.getByRole('checkbox', { name: /Bodenrichtwerte/ }).uncheck(); await a.waitForTimeout(300);
{ const sch = a.locator('.kt .gk-schicht[data-ebene="bplan"]'), op = async () => Number(await sch.evaluate((x) => getComputedStyle(x).opacity));
  ok(Math.abs(await op() - 0.6) < 0.01, 'Bebauungspläne ab Werk durchscheinend (60 %)');
  await a.getByRole('slider', { name: /Deckkraft Bebauungspläne/ }).fill('30'); await a.waitForTimeout(200);
  ok(Math.abs(await op() - 0.3) < 0.01 && /30 %/.test(await a.locator('.platz-rechts .gk-ebenen > li', { hasText: 'Bebauungspläne' }).innerText()), 'Deckkraft je Ebene einstellbar (Regler, 30 %)');
  ok(await a.getByRole('slider', { name: /Deckkraft Starkregen/ }).count() === 1, 'Regler bei jeder eingeschalteten Ebene'); }
// Ebenen unter den Werten, mit Legende; Drag & Drop schichtet um (Wunsch 04.12.2026)
ok(await a.locator('.platz-rechts .gk-ebenen > li').count() >= 10, 'Ebenen stehen rechts (in der rechten Seite) unter den Werten');
ok(gefragt.some((x) => /GetCapabilities/i.test(x)) || await a.locator('.platz-rechts .gk-legende img').count() >= 1, 'Legende: eingeschaltete Ebenen holen ihre Legende');
{ const alt0 = await a.locator('.kt .gk-karte .gk-schicht').evaluateAll((L) => L.map((x) => x.getAttribute('aria-label')));
  const von = a.locator('.platz-rechts .gk-ebenen > li', { hasText: 'Topographische Karte' }), nach = a.locator('.platz-rechts .gk-ebenen > li').first();
  await a.locator('.platz-rechts .gk-ebenen').evaluate((l) => l.scrollIntoView({ block: 'end' })); await a.waitForTimeout(200);
  const v = await von.boundingBox(), z = await nach.boundingBox();
  await a.mouse.move(v.x + 6, v.y + v.height / 2); await a.mouse.down(); await a.mouse.move(v.x + 6, z.y + 2, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(600);
  const alt1 = await a.locator('.kt .gk-karte .gk-schicht').evaluateAll((L) => L.map((x) => x.getAttribute('aria-label')));
  ok(/Topographische Karte/.test(await a.locator('.platz-rechts .gk-ebenen > li').first().innerText()) && alt1.at(-1) === 'Topographische Karte', `Drag & Drop: Topographische Karte jetzt oben (${alt0.join(', ')} → ${alt1.join(', ')})`); }
// Klick auf eine Stelle der Karte wählt sie (Werte dazu)
{ const k = await a.locator('.kt .gk-karte').boundingBox(); const n0 = gefragt.length;
  await a.mouse.click(k.x + 40, k.y + 60); await a.waitForTimeout(800);
  ok(/angeklickte Stelle/.test(await a.locator('.kt').innerText()) && gefragt.slice(n0).some((x) => /alkis|GetFeatureInfo/.test(x)), 'Klick in die Karte: diese Stelle gewählt, Werte abgefragt'); }
// PDF / Drucken: die gewohnte Druckseite mit Karte, Angaben und Legende; Ziehen verschiebt den Ausschnitt; der Server liefert das PDF
{ await a.locator('.platz-rechts button', { hasText: 'PDF / Drucken' }).click(); await a.waitForTimeout(1200);
  const wurzel = a.locator('.druck-blatt-wurzel');
  const html0 = await wurzel.evaluate((w) => w.shadowRoot?.innerHTML ?? '');
  ok(/class="kbild"/.test(html0) && /class="kspalte"/.test(html0), 'PDF / Drucken öffnet die Druckseite: Karte mit Angaben rechts');
  ok(/class="knord"/.test(html0) && /class="kleiste"/.test(html0) && /0 · \d+ m/.test(html0), 'Plan im Maßstab: Nordpfeil und Maßstabsleiste (19.12.2026)');
  const k = await wurzel.evaluate((w) => { const r = w.shadowRoot.querySelector('.kbild').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const bild0 = await wurzel.evaluate((w) => w.shadowRoot.querySelector('.kbild img')?.getAttribute('src'));
  await a.mouse.move(k.x + k.w / 2, k.y + k.h / 2); await a.mouse.down(); await a.mouse.move(k.x + k.w / 2 + 60, k.y + k.h / 2 + 20, { steps: 5 }); await a.mouse.up(); await a.waitForTimeout(500);
  const bild1 = await wurzel.evaluate((w) => w.shadowRoot.querySelector('.kbild img')?.getAttribute('src'));
  ok(bild0 && bild1 && bild0 !== bild1, 'Ziehen in der Vorschau verschiebt den Ausschnitt');
  const r = await a.request.post('http://localhost:8000/api/druck/pdf', { data: { ausdruck: 'karte.grundstueck', objekt: '', ohne: [],
    karte: { titel: 'Karte Test', mitte: { e: 362000, n: 5702000 }, massstab: 1000, ebenen: [{ id: 'blass', d: 45 }, { id: 'kataster', d: 100 }] } } });
  if (r.status() === 200) (await import('node:fs')).writeFileSync('/tmp/pruef/karte.pdf', await r.body());
  await a.screenshot({ path: '/tmp/pruef/karte-druck.png' });
  ok(r.status() === 200 && /pdf/.test(r.headers()['content-type'] ?? ''), 'Druckwerk: der Server liefert das PDF der Karte (' + r.status() + (r.status() === 200 ? '' : ' ' + (await r.text()).slice(0, 200)) + ')');
  await a.locator('.fenster button', { hasText: 'Schließen' }).last().click(); }
// Gebäudehöhen aus dem 3D-Gebäudemodell (Wunsch 05.12.2026): seit 09.12.2026 eine Ebene in der Liste wie die anderen (schichten, Deckkraft)
{ const sch = a.locator('.gk-ebenen').getByRole('checkbox', { name: /Gebäudehöhen/ }); ok(await sch.count() === 1, 'Gebäudehöhen: eine Zeile der Ebenenliste'); await sch.check();
  ok(await a.getByLabel('Deckkraft Gebäudehöhen (3D-Gebäudemodell)').count() === 1, 'Gebäudehöhen: mit Deckkraft wie jede Ebene');
  for (let i = 0; i < 6 && /Gebäudehöhen[^\n]*\s*– erst näher/.test(await a.locator('.gk-ebenen').innerText()); i++) { await a.getByRole('button', { name: 'Näher' }).first().click(); await a.waitForTimeout(300); }
  await a.locator('.gk-zeichnung .gk-hoehe').first().waitFor({ timeout: 10000 });
  ok(await a.locator('.gk-zeichnung .gk-hoehe').count() >= 1, 'Gebäudehöhen: das Nachbarhaus als getönte Grundfläche über der Karte');
  for (let i = 0; i < 3 && !(await a.locator('.gk-hoehe-text').count()); i++) { await a.getByRole('button', { name: 'Näher' }).first().click(); await a.waitForTimeout(300); }
  ok(/^8 m$/.test((await a.locator('.gk-hoehe-text').first().textContent().catch(() => '')) ?? ''), 'nah dran mit der Höhe: 8 m');
  await a.screenshot({ path: '/tmp/pruef/karte-hoehen.png' });
  await sch.uncheck(); }
// Denkmäler: Dienste der Städte wie Bebauungspläne – ohne eingetragenen Dienst der Hinweis auf Verwaltung → Büro → Kartendienste
{ const h = a.getByRole('checkbox', { name: /Denkmäler/ }).first(); await h.check(); await a.waitForTimeout(400);
  ok(/Denkmäler \(Dienste der Städte\): noch kein Kartendienst/.test(await a.locator('body').innerText()), 'Denkmäler: ohne Dienst der Hinweis auf die Kartendienste im Büro');
  await h.uncheck(); await a.waitForTimeout(300); }
// 3D (Wunsch 21.12.2026): Gebäude und Nachbarbebauung wie im Gebäudemodell, die Karte als Fläche darunter, mit der Maus drehen
{ await a.getByRole('radiogroup', { name: 'Darstellung' }).getByRole('radio', { name: '3D' }).click();
  const k3 = a.locator('.karte-3d .ansicht3d canvas'); await k3.waitFor({ timeout: 10000 });
  await a.locator('.karte-3d .ansicht3d-oben button', { hasText: /^Karte$/ }).waitFor({ timeout: 15000 });
  ok(await a.locator('.karte-3d .ansicht3d-oben button[aria-pressed="true"]', { hasText: 'Umgebung' }).count() === 1, '3D: Umgebung (Nachbarbebauung) gleich an');
  ok(gefragt.some((x) => x.startsWith('/3dg/')) && gefragt.some((x) => /REQUEST=GetMap/.test(x)), '3D: Nachbarhäuser aus LoD2 und die Ebenen der Karte als Bild geholt');
  await a.waitForTimeout(600); await a.locator('.karte-3d').screenshot({ path: '/tmp/pruef/karte-3d-start.png' });
  const r3 = await k3.boundingBox();
  await a.mouse.move(r3.x + r3.width / 2, r3.y + r3.height / 2); await a.mouse.down(); await a.mouse.move(r3.x + r3.width / 2 + 120, r3.y + r3.height / 2 + 40, { steps: 6 }); await a.mouse.up();
  await a.mouse.wheel(0, -300); await a.waitForTimeout(400);
  await a.locator('.karte-3d').screenshot({ path: '/tmp/pruef/karte-3d.png' });
  ok(!(await a.locator('.karte-3d .ansicht3d-fehler').count()), '3D: ohne Fehlermeldung, Ziehen dreht, Rad zoomt');
  await a.locator('.karte-3d .ansicht3d-oben button', { hasText: /^Karte$/ }).click(); await a.waitForTimeout(200);
  ok(await a.locator('.karte-3d .ansicht3d-oben button[aria-pressed="false"]', { hasText: /^Karte$/ }).count() === 1, '3D: „Karte“ schaltet die Fläche aus');
  await a.getByRole('radiogroup', { name: 'Darstellung' }).getByRole('radio', { name: '2D' }).click(); await a.waitForTimeout(300);
  ok(await a.locator('.gk-karte').count() >= 1, 'zurück in 2D'); }
await a.screenshot({ path: '/tmp/pruef/karte.png' });
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close(); srv.close();
