import { chromium } from 'playwright';
import { belegBeantworten, belegJetzt, planFragen } from './_beleg.mjs';
import { readFileSync } from 'node:fs';
import http from 'node:http';
// Attrappe für Ortssuche und LoD2 (Umgebung im 3D): ein Nachbarhaus 10 × 10 m, rund 25 m östlich der Baustelle – läuft nur für diese
// Prüfung (sonst bekämen auch Wetter, Kataster … Antworten, und Hinweise lägen über dem 3D-Bild)
const lod2 = [];
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); r.setHeader('content-type', 'application/json');
  if (u.pathname === '/search') return r.end(JSON.stringify([{ lat: '51.4556', lon: '7.0116', address: { 'ISO3166-2-lvl4': 'DE-NW' } }]));
  if (u.pathname.startsWith('/3dg/collections/building/items')) { lod2.push(u.search);
    const v = []; for (const z of [80, 88]) for (const [x, y] of [[0, 0], [1.4e-4, 0], [1.4e-4, 9e-5], [0, 9e-5]]) v.push([7.0116 + 3.6e-4 + x, 51.4556 + y, z]);
    const f = (...k) => [k];
    return r.end(JSON.stringify({ type: 'CityJSON', version: '1.1', vertices: v, CityObjects: { nachbar: { type: 'Building', geometry: [{ type: 'Solid', lod: '2',
      boundaries: [[f(0, 3, 2, 1), f(4, 5, 6, 7), f(0, 1, 5, 4), f(1, 2, 6, 5), f(2, 3, 7, 6), f(3, 0, 4, 7)]] }] } } })); }
  r.statusCode = 404; r.end();
});
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000', I = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1400, height: 880 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await belegBeantworten(a);
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
const Z = '.platz-mitte tbody tr:not([aria-hidden])';
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Gebäudemodell');
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
await a.getByRole('dialog').getByLabel('Name der Version').fill('Vorentwurf');
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.locator('.versionswahl .auswahlliste-knopf', { hasText: 'Vorentwurf' }).waitFor();
const einlesen = async (datei) => { const [wahl] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: /IFC einlesen/ }).click()]); await wahl.setFiles(`${I}/${datei}`); await planFragen(a); await a.getByRole('dialog').getByText(/Das würde sich ändern/).waitFor(); };
await einlesen('haus.ifc');
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText('„haus.ifc“ ist ins Gebäudemodell übernommen.').waitFor();
await a.getByRole('tab', { name: '3D', exact: true }).click();
await a.locator('canvas').first().waitFor();
ok(await a.getByLabel('Bauteile waagerecht auseinander').count() === 1, '3D: Regler „Wände waagerecht auseinander“ (⇔)');
await a.getByLabel('Bauteile waagerecht auseinander').fill('0.5'); await a.waitForTimeout(300); await a.getByLabel('Bauteile waagerecht auseinander').fill('0');
await a.waitForTimeout(800);
{ // Strg-Klick wählt im 3D-Modell dazu – dieselbe Auswahl wie in der Tabelle, „Gemeinsam bearbeiten“ ändert alle (Wunsch 30.11.2026)
  const cv = a.locator('.mitte-3d canvas').first();
  // klicken, bis die Mitte ein Bauteil trifft (Karte rechts)
  for (let i = 0; i < 20 && !(await a.locator('.platz-rechts .karte').count()); i++) {
    const b = await cv.boundingBox(); await cv.click({ position: { x: b.width / 2, y: b.height / 2 } }); await a.waitForTimeout(500);
  }
  await a.waitForTimeout(800);   // die Karte rechts ist auf, das Bild hat sich angepasst
  const r = await cv.boundingBox();
  const leiste = a.getByRole('toolbar', { name: 'Auswahl' });
  const anzahl = async () => ((await leiste.count()) ? Number((/^(\d+) von/.exec(await leiste.locator('b').innerText()) ?? [])[1] ?? 0) : 0);
  outer: for (let y = 0.1; y <= 0.9; y += 0.03) for (let x = 0.1; x <= 0.9; x += 0.025) {
    const vor = await anzahl(), pos = { x: r.width * x, y: r.height * y };
    // nur Stellen, an denen das Bild selbst liegt (nicht die Legende darüber)
    if (!(await a.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName === 'CANVAS', [r.x + pos.x, r.y + pos.y]))) continue;
    await cv.click({ position: pos, modifiers: ['Control'] }); await a.waitForTimeout(120);
    if (await anzahl() < vor) { await cv.click({ position: pos, modifiers: ['Control'] }); await a.waitForTimeout(120); }   // schon in der Auswahl: Strg-Klick nimmt es ab – wieder dazu
    if (await anzahl() >= 2) break outer;
  }
  const n = await anzahl();
  ok(n >= 2, `3D: Strg-Klick wählt dazu – ${n} gewählt, Leiste unten wie in der Tabelle`);
  await leiste.getByRole('button', { name: 'Gemeinsam bearbeiten …' }).click();
  const d = a.getByRole('dialog');
  ok(new RegExp(`${n} Bauteile \\(gewählt\\)`).test(await d.innerText()), `Gemeinsam bearbeiten: ${n} Bauteile`);
  await d.getByLabel('Gewerk', { exact: true }).fill('Test3D'); await d.getByRole('button', { name: `Bei allen ${n} übernehmen` }).click(); await belegJetzt(a); await a.waitForTimeout(600);
  const snap = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const bt = Object.values(snap.bauteil ?? {}).filter((x) => (x.werte ?? x).gewerk === 'Test3D').length;
  ok(bt === n, `Gewerk bei allen ${n} gewählten Bauteilen gesetzt (${bt})`);
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Zurück' }).click(); await a.waitForTimeout(300);
  await leiste.getByRole('button', { name: 'Auswahl aufheben' }).click().catch(() => {});
}
const L = a.locator('.platz-links');
const feldKnopf = (t) => L.locator('.filter-feld .auswahlliste-knopf', { hasText: new RegExp('^' + t) });
const knoepfe = async () => (await L.locator('.filter-feld').allInnerTexts()).map((x) => x.replace(/[▾\s]+$/, '').trim());
ok(await feldKnopf('Bauteilart').count() === 1, 'Sammelfilter links im 3D: Knopf Bauteilart – ' + (await knoepfe()).join(', '));
// Umgebung (Entscheidung 04.12.2026): Nachbarhäuser aus LoD2 grau dazu – geladen erst beim Einschalten. Nach der Strg-Klick-Suche: das Testmodell hat zwei
// Wände in derselben Ebene, welche ein Klick trifft, kippt bei jedem neuen Bild – die Strg-Klick-Suche oben soll davon unberührt bleiben
{ await new Promise((x) => srv.listen(8096, x)); const k = a.getByRole('button', { name: 'Umgebung' }); ok(await k.count() === 1 && lod2.length === 0, '3D: Knopf „Umgebung“, noch nichts geladen');
  await k.click(); await a.waitForTimeout(1500);
  const t = await (await a.request.post(B + '/api/grundstueck/umgebung', { data: { projekt: (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id } })).json();
  ok(lod2.length >= 1 && /bbox=/.test(lod2[0]) && await a.getByRole('button', { name: 'Umgebung' }).getAttribute('aria-pressed') === 'true' && t.teile?.length === 1 && t.teile[0].i.length === 36,
    `3D: Umgebung geladen und eingeschaltet (${lod2.length} Abfrage, ${t.teile?.length} Haus, ${(t.teile?.[0]?.i.length ?? 0) / 3} Dreiecke)`);
  await a.getByRole('button', { name: 'Umgebung' }).click(); srv.close(); }
// Grundriss (wie im bisherigen Bauportal): je Geschoss von oben, Räume aus dem Plan als Fläche – Klick zeigt rechts die Raumkarte
{ await a.getByRole('tab', { name: 'Grundriss', exact: true }).click();
  const bild = a.locator('.grundriss-bild'); await bild.waitFor({ timeout: 8000 });
  const tabs = await a.getByRole('tablist', { name: 'Geschoss' }).getByRole('tab').allInnerTexts();
  ok(tabs.length >= 2 && await bild.locator('.gr-wand').getAttribute('d').then((d) => (d ?? '').length > 20), 'Grundriss: Geschoss-Reiter ' + tabs.join(', ') + ', Wände von oben');
  const r = bild.locator('.gr-raum:not(.frei)');
  ok(await r.count() === 1 && /Wohnen – 1[0-9],?\d* m²/.test(await r.locator('title').textContent()), 'Grundriss: Raum „0.01 Wohnen“ aus dem Raumbuch – ' + await r.locator('title').textContent().catch(() => '–'));
  await r.locator('path').click({ force: true }); await a.waitForTimeout(300);
  ok(await r.evaluate((x) => x.classList.contains('an')) && /Wohnen/.test(await a.locator('.platz-rechts').getByLabel(/^Bezeichnung/).inputValue()), 'Grundriss: Klick auf den Raum zeigt rechts seine Karte'); }
await a.getByRole('tab', { name: 'Bauteile', exact: true }).click();
await a.locator(Z, { hasText: 'Außenwand Nord' }).waitFor();
const vorher = await a.locator(Z).count();
ok(await feldKnopf('Lage').count() === 1, 'Bauteile (Baum nach Art/Geschoss): dazu Knopf Lage – ' + (await knoepfe()).join(', '));
await feldKnopf('Lage').click();
const opt = a.getByRole('listbox', { name: 'Lage' }).getByRole('option', { name: /^außen/ });
ok(/außen\s*\d+/.test(await opt.innerText()), 'Knopf öffnet die Werte mit Anzahl: ' + (await opt.innerText()).replace(/\s+/g, ' '));
await opt.click();
ok(/Lage · 1/.test(await feldKnopf('Lage').innerText()), 'Knopf zeigt, dass ein Wert gewählt ist: ' + (await feldKnopf('Lage').innerText()).trim());
const aussen = await a.locator(Z).count();
ok(aussen > 0 && aussen < vorher, `Chip „außen“ filtert: ${aussen} von ${vorher}`);
ok(await L.locator('.filterkasten').count() === 1, 'Filterkasten „Lage“ steht oben');
const summe = await a.locator('.platz-mitte tfoot .summenzeile').innerText();
ok(summe.includes(`Summe (${aussen})`) && summe.includes('38,5') && summe.includes('m²'), 'vorläufige Summe der Menge: ' + summe.replace(/\s+/g, ' '));   // die zwei Außenwände (38,5 m²), dazu das Fenster in der Außenwand
await L.locator('.filterwert-text').first().click();
ok(await a.locator(Z).count() === vorher - aussen, 'Klick auf den Wert: NICHT außen');
await L.locator('.filterwert-text').first().click();
await a.screenshot({ path: '/tmp/pruef/sammel-1.png' });
ok(!/gleichzeitig/.test(await a.locator('body').innerText()), 'keine Meldung „gleichzeitig überschrieben“ nach dem Rechnen der 3D-Ansicht');
ok(await a.locator('.menueleiste').getByRole('button', { name: /Gemeinsam bearbeiten/ }).count() === 0, 'kein Knopf „Gemeinsam bearbeiten“ mehr in der Menüleiste');
await a.locator('.platz-mitte thead input[type=checkbox]').first().click();
const leiste = a.getByRole('toolbar', { name: 'Auswahl' });
const r0 = await leiste.boundingBox(), g = await leiste.getByRole('button', { name: 'Leiste verschieben' }).boundingBox();
await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await a.mouse.down(); await a.mouse.move(g.x + 5, g.y - 300, { steps: 5 }); await a.mouse.up();
const r1 = await leiste.boundingBox();
ok(r1.y < r0.y - 250, `Leiste am Griff verschoben (${Math.round(r0.y)} → ${Math.round(r1.y)})`);
await leiste.getByRole('button', { name: 'Leiste verschieben' }).dblclick();
ok(Math.abs((await leiste.boundingBox()).y - r0.y) < 2, 'Doppelklick: Leiste wieder unten');
await leiste.getByRole('button', { name: 'Gemeinsam bearbeiten …' }).click();
const d = a.getByRole('dialog');
ok((await d.locator('h2, .dialog-titel').first().innerText()).includes(`${aussen} Bauteile (gewählt)`), 'Maske: Titel mit Anzahl gewählt');
ok(await d.locator('.sammel-feld.verschieden').count() > 0, 'Maske zeigt „verschieden“');
await d.getByLabel('Gewerk').fill('Rohbau');
ok(await d.locator('.sammel-feld.geaendert').count() === 1 && (await d.locator('.sammel-zahl').innerText()).includes('1 Feld'), 'geändertes Feld markiert');
await a.screenshot({ path: '/tmp/pruef/sammel-2.png' });
await d.getByRole('button', { name: /Bei allen .* übernehmen/ }).click();
await a.getByText(new RegExp(`Gewerk geändert – ${aussen} Bauteile`)).first().waitFor();

await a.locator(Z).first().click();
ok(await a.locator('.karte').getByLabel('Gewerk').inputValue() === 'Rohbau', 'Gewerk steht im Bauteil');
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
ok(await a.locator('.karte').getByLabel('Gewerk').inputValue() === '', 'ein Rückgängig nimmt es für alle zurück');
// Tabelle: Spalte am Kopf mit der Maus verschieben
const koepfe = async () => (await a.locator('.platz-mitte thead tr').first().locator('th').allInnerTexts()).map((x) => x.split('\n')[0].trim()).filter(Boolean);
const k0 = await koepfe();
await a.keyboard.press('Escape'); await a.locator('.platz-mitte thead th', { hasText: /^Menge/ }).dragTo(a.locator('.platz-mitte thead th', { hasText: new RegExp('^' + k0[0]) }), { targetPosition: { x: 5, y: 10 } });
const k1 = await koepfe();
ok(k1.indexOf('Menge') < k0.indexOf('Menge'), 'Tabelle: Menge am Kopf nach vorn gezogen – ' + k1.join(' | '));
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
