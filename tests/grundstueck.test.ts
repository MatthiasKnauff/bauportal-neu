// Grundstückskarte: Ebenen, Ausschnitt in UTM 32, Adressen der Kartendienste, Bodenrichtwerte aus der Sachabfrage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stadtDienste, getMapBei, EBENEN, ausDienst, ausschnitt, ausschnittLesen, ebene, getFeatureInfo, getMap, inNrwUtm, richtwerteLesen } from '../src/kern/grundstueckskarte';

test('Ebenen: Kataster zuerst eingeschaltet, Luftbild unten, nur bekannte', () => {
  assert.deepEqual(EBENEN.map((x) => x.id), ['blass', 'karte', 'luftbild', 'gelaende', 'abk', 'uraufnahme', 'neuaufnahme', 'hoehenlinien', 'versickerung', 'erdwaerme', 'untergrund', 'bergbau', 'starkregen', 'hochwasser', 'bodenrichtwert', 'denkmal', 'bplan', 'kataster', 'hoehen']);
  // Gebäudehöhen (09.12.2026): eine Ebene wie die anderen, zeichnet aber das Bauportal – nicht im PDF, kein Kartendienst
  assert.deepEqual(EBENEN.filter((x) => !ausDienst(x)).map((x) => x.id), ['hoehen']);
  assert.equal(ebene('untergrund')!.layer, 'Planquadrate500m,NZ.HazardArea');   // mit dem 500-m-Raster: dort stehen Bergbau, Methan und Karst samt Legende (Wunsch 04.12.2026)
  assert.deepEqual(EBENEN.filter((x) => x.vorgabe).map((x) => x.id), ['blass', 'kataster'], 'ab Werk: blasse Karte darunter, Kataster darüber');
  assert.equal(ebene('irgendwas'), undefined);
});

test('Ausschnitt um die Baustelle und nur in NRW', () => {
  const a = ausschnitt(362000, 5702000, 0.5, 800, 600);
  assert.deepEqual(a, [361800, 5701850, 362200, 5702150]);
  assert.ok(inNrwUtm(a));
  assert.deepEqual(ausschnittLesen(a.join(',')), a);
  assert.equal(ausschnittLesen('0,0,10,10'), null, 'außerhalb von NRW');
  assert.equal(ausschnittLesen('300000,5600000,420000,5720000'), null, 'zu groß (über 110 km)');
  assert.ok(ausschnittLesen('362000,5702000,400000,5740000'), 'Übersicht bis etwa 100 km (App „Karte“)');
  assert.equal(ausschnittLesen('362000,5702000,x,5702100'), null);
});

test('Adressen: GetMap (WMS 1.3.0, EPSG:25832) und Sachabfrage am Punkt', () => {
  const m = new URL(getMap('https://www.wms.nrw.de', ebene('kataster')!, [361800, 5701850, 362200, 5702150], 800, 600));
  assert.equal(m.pathname, '/geobasis/wms_nw_alkis');
  assert.deepEqual(['REQUEST', 'CRS', 'BBOX', 'WIDTH', 'TRANSPARENT', 'LAYERS'].map((k) => m.searchParams.get(k)),
    ['GetMap', 'EPSG:25832', '361800,5701850,362200,5702150', '800', 'TRUE', 'adv_alkis_flurstuecke,adv_alkis_gebaeude']);
  const f = new URL(getFeatureInfo('https://www.wms.nrw.de', ebene('bodenrichtwert')!, 362000, 5702000, 'application/geo+json'));
  assert.deepEqual(['REQUEST', 'I', 'J', 'BBOX', 'INFO_FORMAT'].map((k) => f.searchParams.get(k)), ['GetFeatureInfo', '50', '50', '361949.5,5701949.5,362050.5,5702050.5', 'application/geo+json']);
});

test('Bodenrichtwerte: Wert, Nutzung, Zone, Stichtag – gleiche Zone einmal, Unbekanntes unter „weitere“', () => {
  const j = JSON.stringify({ type: 'FeatureCollection', features: [
    { properties: { BRW: '420', NUTA: 'W - Wohnbaufläche', BRZNAME: 'Altendorf Süd', STAG: '2026-01-01T00:00:00', GFZ: '1,2', OBJECTID: 7 } },
    { properties: { BRW: '420', NUTA: 'W - Wohnbaufläche', BRZNAME: 'Altendorf Süd', STAG: '2026-01-01' } },
    { properties: { verfuegbarkeit: 'ja' } },
  ] });
  const r = richtwerteLesen(j);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0]!.wert, r[0]!.nutzung, r[0]!.zone, r[0]!.stichtag, r[0]!.weitere], [420, 'W - Wohnbaufläche', 'Altendorf Süd', '2026-01-01', [['gfz', '1,2']]]);
  assert.deepEqual(richtwerteLesen('kein json'), []);
  assert.deepEqual(richtwerteLesen(JSON.stringify({ features: [{ properties: { brw: '1.250,50' } }] }))[0]!.wert, 1250.5);
});

test('Bebauungspläne: Dienste der Städte aus dem Büro – nur https mit Namen, eigene Angaben bleiben, WMS-Angaben setzt die Abfrage', () => {
  const d = stadtDienste('Essen | https://geo.example.de/wms?map=bplan.map&REQUEST=GetCapabilities | bplan_umring\nKaputt | http://geo.example.de/wms | x\nIntern | https://192.168.1.5/wms | x\nOhne Layer | https://geo.example.de/wms |\n', 'bplan');
  assert.deepEqual(d, [{ stadt: 'Essen', adresse: 'https://geo.example.de/wms?map=bplan.map', layer: 'bplan_umring' }]);
  assert.deepEqual(stadtDienste('', 'bplan').map((x) => [x.adresse, x.layer]), [['https://geodaten.metropoleruhr.de/inspire/bodennutzung/metropoleruhr', 'bplan']], 'leer: Metropole Ruhr (RVR)');
  // Denkmäler (vierte Spalte „Denkmal“): eigene Liste; ohne eigene Bebauungsplan-Dienste bleibt dafür die Vorgabe
  const k = 'Köln | https://geoportal.stadt-koeln.de/wss/service/denkmalliste_wms/guest | Denkmal | Denkmal';
  assert.deepEqual(stadtDienste(k, 'denkmal'), [{ stadt: 'Köln', adresse: 'https://geoportal.stadt-koeln.de/wss/service/denkmalliste_wms/guest', layer: 'Denkmal' }]);
  assert.deepEqual(stadtDienste(k, 'bplan').map((x) => x.layer), ['bplan']);
  assert.deepEqual(stadtDienste('', 'denkmal'), []);
  const u = new URL(getMapBei(d[0]!.adresse, d[0]!.layer, [360000, 5700000, 360100, 5700100], 100, 100));
  assert.equal(u.searchParams.get('map'), 'bplan.map'); assert.equal(u.searchParams.get('LAYERS'), 'bplan_umring'); assert.equal(u.searchParams.get('CRS'), 'EPSG:25832'); assert.equal(u.searchParams.get('TRANSPARENT'), 'TRUE');
});

test('Schichtung: gemerkte Reihenfolge, neue Ebenen an ihrer Stelle, blasse Karte schaltbar, Kataster nur bis 1:5 500', async () => {
  const { reiheLesen, schichten, legendeAus } = await import('../src/kern/grundstueckskarte');
  const r = reiheLesen(['kataster', 'luftbild', 'gibtsnicht']);
  assert.ok(r.indexOf('kataster') < r.indexOf('luftbild') && !r.includes('gibtsnicht') && r.length === EBENEN.length, 'gemerkte Folge bleibt, Unbekanntes fällt weg, alle da');
  assert.deepEqual(schichten(reiheLesen([]), new Set(['blass', 'kataster']), 0.4).map((e) => e.id), ['blass', 'kataster'], 'blasse Karte an: unter dem Kataster');
  assert.deepEqual(schichten(reiheLesen([]), new Set(['kataster']), 0.4).map((e) => e.id), ['kataster'], 'blasse Karte aus: bleibt aus, auch wenn nichts deckt');
  assert.deepEqual(schichten(reiheLesen([]), new Set(['blass', 'kataster']), 3.2).map((e) => e.id), ['blass'], 'Kataster weit weg: nur die blasse Karte');
  assert.ok(EBENEN.find((e) => e.id === 'blass')!.vorgabe, 'blasse Karte ab Werk an');
  assert.ok(EBENEN.find((e) => e.id === 'bodenrichtwert')!.zeichen?.length, 'Bodenrichtwerte mit eigener Legende statt 14 Kästchen des Dienstes');
  assert.equal(legendeAus('<Layer><Name>a</Name><Style><LegendURL><OnlineResource xlink:href="https://x.de/l.png?a=1&amp;b=2"/></LegendURL></Style></Layer>', 'a'), 'https://x.de/l.png?a=1&b=2');
});

test('Kacheln: festes Raster je Maßstab, bedecken den Ausschnitt lückenlos', async () => {
  const { kachelnFuer, kachelAusschnitt, KACHEL } = await import('../src/kern/grundstueckskarte');
  const L = kachelnFuer({ e: 362000, n: 5702000 }, 1, 800, 600, 0);
  assert.ok(L.some((k) => k.links <= 0 && k.oben <= 0) && L.some((k) => k.links + KACHEL >= 800 && k.oben + KACHEL >= 600), 'Ecken bedeckt');
  // Raster von NRW (EPSG_25832_16): Ursprung oben links, Stufe 1 = Ebene 15 (0,1493 m je Bildpunkt, 38,22 m je Kachel)
  const k = 256 * 533.1823959624464 * 0.00028;
  assert.deepEqual(kachelAusschnitt(1, 10, 20), [-46133.17 + 10 * k, 6301219.54 - 21 * k, -46133.17 + 11 * k, 6301219.54 - 20 * k].map((x) => Math.round(x * 100) / 100), 'Ausschnitt einer Kachel im Raster von NRW');
  { const { wmtsAdresse, ebene } = await import('../src/kern/grundstueckskarte');
    assert.equal(wmtsAdresse('https://www.wmts.nrw.de', ebene('karte')!, 1, 10, 20), 'https://www.wmts.nrw.de/geobasis/wmts_nw_dtk/tiles/nw_dtk_col/EPSG_25832_16/15/10/20.png', 'fertige Kachel von NRW');
    assert.equal(wmtsAdresse('https://www.wmts.nrw.de', ebene('luftbild')!, 0, 1, 2), 'https://www.wmts.nrw.de/geobasis/wmts_nw_dop/tiles/nw_dop/EPSG_25832_16/16/1/2'); }
  // die Kachel unter einem Punkt enthält ihn
  { const m = { e: 362000, n: 5702000 }, x = kachelnFuer(m, 3, 2, 2, 0)[0]!, a = kachelAusschnitt(3, x.i, x.j); assert.ok(a[0] <= m.e && m.e <= a[2] && a[1] <= m.n && m.n <= a[3], 'Punkt liegt in seiner Kachel'); }
  assert.ok(kachelnFuer({ e: 362000, n: 5702000 }, 1, 800, 600).length > L.length, 'mit Rand: eine Kachel mehr ringsum');
});

test('Links aus der Sachabfrage: Text und Adresse, ohne Symbole, Schemata und den Dienst selbst', async () => {
  const { linksAus } = await import('../src/kern/grundstueckskarte');
  const html = '<html xmlns="http://www.w3.org/1999/xhtml"><img src="https://stadt.de/wms?request=GetLegendGraphic"><td><a href="https://stadt.de/bplan/123.pdf">Bebauungsplan Nr. 123</a></td>'
    + '<td>https://stadt.de/bplan/123_begruendung.pdf</td><a href="/info/123.html">Info</a><img src="https://stadt.de/x.png"></html>';
  assert.deepEqual(linksAus(html, 'https://stadt.de/wms'), [{ text: 'Bebauungsplan Nr. 123', url: 'https://stadt.de/bplan/123.pdf' },
    { text: 'Info', url: 'https://stadt.de/info/123.html' }, { text: '123_begruendung.pdf', url: 'https://stadt.de/bplan/123_begruendung.pdf' }]);
});

test('Grundstückskarte über die Druckseite: Platz, Ausschnitt, Einstellungen, Auftrag (04.12.2026)', async () => {
  const { kartenMass, druckAusschnitt, karteHtml, kartenAuftragLesen, massstabAus, SPALTE, ABSTAND } = await import('../src/kern/kartendruck');
  const { anhaengeVon, anhangText } = await import('../src/module/verwaltung/versand');
  const satz = { breite: 273, hoehe: 178 };
  assert.deepEqual(kartenMass(satz, true, false).breite, 273 - SPALTE - ABSTAND, 'Angaben rechts: Karte schmaler');
  assert.ok(kartenMass(satz, false, true).hoehe < kartenMass(satz, false, false).hoehe, 'Legende unten: Karte niedriger');
  const k = { titel: 'T', mitte: { e: 362000, n: 5702000 }, massstab: 1000, ebenen: [{ id: 'kataster', d: 100 }] };
  const a = druckAusschnitt(k, { breite: 200, hoehe: 100 });
  assert.deepEqual([a[2] - a[0], a[3] - a[1]], [200, 100], '1 : 1000 – 200 mm sind 200 m');
  assert.equal(massstabAus(0.2), 1000, '0,2 m je Bildpunkt ≈ 1 : 756 → 1 : 1000');
  const d = { auftrag: k, bilder: [], angaben: [['Fläche', '413 m²'] as [string, string]], legenden: [{ titel: 'Kataster', bilder: ['x.png'] }], quellen: 'Q' };
  const h = (st: string, kl: string, i: string) => `<div class="${kl}" data-stelle="${st}">${i}</div>`;
  assert.match(karteHtml('karte', d, {}, { breite: 200, hoehe: 100 }, h), /kspalte[\s\S]*Fläche[\s\S]*klegende/, 'ab Werk: Angaben und Legende rechts');
  assert.match(karteHtml('karte', d, { 'karte.legende': 'unten', 'karte.angaben.aus': 'ja' }, { breite: 200, hoehe: 100 }, h), /klegende unten/, 'Legende unten');
  assert.doesNotMatch(karteHtml('karte', d, { 'karte.legende': 'aus' }, { breite: 200, hoehe: 100 }, h), /klegende/, 'ohne Legende');
  assert.equal(kartenAuftragLesen({ ...k, massstab: 5 }), undefined, 'Maßstab außerhalb: abgelehnt');
  assert.equal(kartenAuftragLesen({ ...k, ebenen: Array.from({ length: 30 }, () => ({ id: 'x', d: 500 })) })!.ebenen.length, 16);
  const t = anhangText({ art: 'druck', ausdruck: 'karte.grundstueck', id: '', karte: JSON.stringify({ ...k, titel: 'A|B' }) });
  const z = anhaengeVon({ anhaenge: t })[0] as { id: string; karte?: string };
  assert.equal(z.id, ''); assert.equal(JSON.parse(z.karte!).titel, 'A|B', 'Mail-Anhang trägt den Ausschnitt mit');
});

test('Links aus der Sachabfrage: bei mehreren Plänen steht der Planname vor dem Link (Aufbau wie beim RVR)', async () => {
  const { linksAus } = await import('../src/kern/grundstueckskarte');
  const block = (name: string, nr: number) => `<div class="info-block"><table><tr class="odd"><td><b>offizieller Name:</b></td><td>${name}</td></tr>`
    + `<tr><td><b>Kommune:</b></td><td>Essen</td></tr><tr><td><b>Download des B-Plan:</b></td><td><a href="https://wapps.essen.de/plan?ordnr=${nr}">Link zum Plan</a><br></td></tr></table></div>`;
  assert.deepEqual(linksAus(block('Altstadt - Ost', 117) + block('Rüttenscheid Nord', 5), 'https://geodaten.metropoleruhr.de/inspire/bodennutzung/metropoleruhr'), [
    { text: 'Altstadt - Ost: Link zum Plan', url: 'https://wapps.essen.de/plan?ordnr=117' },
    { text: 'Rüttenscheid Nord: Link zum Plan', url: 'https://wapps.essen.de/plan?ordnr=5' }]);
});

test('Messen und TIM-online: Strecke, Umfang, Fläche, Adresse', async () => {
  const { streckeLaenge, flaecheInhalt, timOnlineAdresse } = await import('../src/kern/grundstueckskarte');
  const q = [{ e: 0, n: 0 }, { e: 30, n: 0 }, { e: 30, n: 40 }];
  assert.equal(streckeLaenge(q), 70);
  assert.equal(streckeLaenge(q, true), 120, 'ringsum zurück zum Anfang');
  assert.equal(flaecheInhalt(q), 600);
  assert.equal(flaecheInhalt([...q].reverse()), 600, 'Umlaufsinn egal');
  assert.equal(flaecheInhalt(q.slice(0, 2)), 0);
  assert.equal(timOnlineAdresse(361234.4, 5701234.6, 1000), 'https://www.tim-online.nrw.de/tim-online2/?center=361234,5701235&scale=1000');
});

test('Flurstücksauskunft: tatsächliche Nutzung am Punkt aus ave:Nutzung', async () => {
  const { nutzungLesen } = await import('../src/kern/kataster');
  const flaeche = (art: string, bez: string, name: string, x0: number) => `<wfs:member><ave:Nutzung><ave:nutzart>${art}</ave:nutzart>${bez ? `<ave:bez>${bez}</ave:bez>` : ''}${name ? `<ave:name>${name}</ave:name>` : ''}
    <ave:geometrie><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList srsDimension="2">${x0} 0 ${x0 + 10} 0 ${x0 + 10} 10 ${x0} 10 ${x0} 0</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></ave:geometrie></ave:Nutzung></wfs:member>`;
  const gml = `<wfs:FeatureCollection xmlns:wfs="w" xmlns:ave="a" xmlns:gml="g">${flaeche('Wohnbaufläche', '', '', 0)}${flaeche('Straßenverkehr', 'Fußgängerzone', 'Kettwiger Straße', 10)}${flaeche('Wohnbaufläche', '', '', 0)}</wfs:FeatureCollection>`;
  assert.deepEqual(nutzungLesen(gml, 5, 5), ['Wohnbaufläche'], 'nur die Fläche unter dem Punkt, ohne Doppelte');
  assert.deepEqual(nutzungLesen(gml, 15, 5), ['Straßenverkehr – Fußgängerzone (Kettwiger Straße)']);
  assert.deepEqual(nutzungLesen(gml, 50, 5), []);
});

test('Plan im Maßstab: Maßstabsleiste mit runder Länge, 20 bis 50 mm', async () => {
  const { massstabsleiste } = await import('../src/kern/kartendruck');
  assert.deepEqual(massstabsleiste(500), { meter: 10, mm: 20 });
  assert.deepEqual(massstabsleiste(1000), { meter: 20, mm: 20 });
  assert.deepEqual(massstabsleiste(2500), { meter: 50, mm: 20 });
  for (const m of [250, 2000, 5000, 10000, 25000]) { const l = massstabsleiste(m); assert.ok(l.mm >= 20 && l.mm <= 50, `1:${m} → ${l.meter} m = ${l.mm} mm`); }
});
