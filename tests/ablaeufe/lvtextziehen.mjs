// Text oder Katalogeintrag aus einer Internetseite (z. B. ausschreiben.de) per Drag & Drop ins LV (18.12.2026): ein Eintrag aus dem Baum
// (Link mit Titel) wird Position bzw. Gliederungspunkt mit „Quelle ↗“, markierter Text eine Position mit Kurz- und Langtext. Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
const zeilen = a.locator('.lvt-zeilen .lvt-zeile[data-id]'); await zeilen.first().waitFor();
await a.locator('.lvt-zeilen').getByText(/Maler aus G/).first().click(); await a.waitForTimeout(500);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const fallen = (ziel, daten) => ziel.evaluate((el, d) => { const dt = new DataTransfer(); for (const [k, v] of Object.entries(d)) dt.setData(k, v);
  el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, daten);
const url = 'https://ausschreiben.de/catalog/beispiel/catalogItem/0001';
await fallen(zeilen.last(), { 'text/plain': url, 'text/uri-list': url, 'text/html': `<a href="${url}"><div><img src="https://ausschreiben.de/assets/orca/catalogTree/outline_note.svg"></div><div> Blasen und Wellen überarbeiten </div></a>` });
await a.waitForTimeout(800);
let p = (await S()).lv_position.find((x) => x.werte.kurztext === 'Blasen und Wellen überarbeiten');
ok(!!p && p.werte.art === 'normal' && /ausschreiben\.de/.test(p.werte.herkunft ?? ''), 'Eintrag aus dem Baum: Position mit dem Link als Herkunft');
const ord = 'https://ausschreiben.de/catalog/beispiel/catalogItem/0002';
await fallen(zeilen.last(), { 'text/plain': ord, 'text/uri-list': ord, 'text/html': `<a href="${ord}"><img src="https://ausschreiben.de/assets/orca/catalogTree/closedFolder.svg"><div> Untergrund Beton </div></a>` });
await a.waitForTimeout(800);
ok((await S()).lv_position.some((x) => x.werte.kurztext === 'Untergrund Beton' && x.werte.art === 'titel'), 'Ordner: Gliederungspunkt');
// ein ganzer Ordner von ausschreiben.de (18.12.2026): mit Unterordnern und Positionen samt Text
{ const cors = { 'access-control-allow-origin': '*' }, h = (n) => `${'0'.repeat(31)}${n}`, gs = (n) => `00000000-0000-0000-0000-00000000000${n}`;
  await a.route('https://catalog.ausschreiben.de/api/v3/CatalogsAz/az', (r) => r.fulfill({ json: { M: [{ key: 'muster_dach', title: 'Muster Dach' }] }, headers: cors }));
  await a.route('https://adeprod0sa.blob.core.windows.net/live-catalog-public/catalog/muster_dach/cache/tree_br.json', (r) => r.fulfill({ json: [[1, h(1), 'Muster Dach', 1, [[2, h(2), 'Abdichtung', 1,
    [[3, h(3), 'Bitumen', 1, [[4, h(4), 'Bahn einlagig', 5]]], [5, h(5), 'Voranstrich', 5]]]]]], headers: cors }));
  await a.route('https://catalog.ausschreiben.de/api/v3/CatalogView/catalogItemGuid/*/details', (r) => { const g = r.request().url().split('/').at(-2);
    r.fulfill({ json: { viewGroups: [{ viewGroup: 100, viewGroupItems: [{ viewGroup: 100, title: g === gs(4) ? 'Bitumenbahn einlagig' : 'Voranstrich auftragen', text: '<p>Text aus dem Katalog.</p>', additionalInfos: [{ title: 'unit', text: 'm2' }] }] }] }, headers: cors }); });
  const u = `https://ausschreiben.de/catalog/muster_dach/catalogItem/${gs(2)}`;
  await fallen(zeilen.last(), { 'text/plain': u, 'text/uri-list': u, 'text/html': `<a href="${u}"><img src="https://ausschreiben.de/assets/orca/catalogTree/closedFolder.svg"><div> Abdichtung </div></a>` });
  await a.waitForTimeout(1500);
  const L = (await S()).lv_position.filter((x) => !x.geloescht), t = (k) => L.find((x) => x.werte.kurztext === k);
  ok(t('Abdichtung')?.werte.art === 'titel' && t('Bitumen')?.werte.art === 'titel', 'ganzer Ordner: Ordner und Unterordner als Gliederungspunkte');
  ok(t('Bitumenbahn einlagig')?.werte.einheit === 'm²' && /Text aus dem Katalog/.test(t('Bitumenbahn einlagig')?.werte.langtext ?? '') && !!t('Voranstrich auftragen'), 'mit allen Positionen darunter, samt Langtext und Einheit');
  ok(String(t('Bitumenbahn einlagig')?.werte.oz ?? '').startsWith(String(t('Bitumen')?.werte.oz ?? 'x') + '.') && String(t('Bitumen')?.werte.oz ?? '').startsWith(String(t('Abdichtung')?.werte.oz ?? 'x') + '.'), 'Ebenen bleiben: ' + [t('Abdichtung'), t('Bitumen'), t('Bitumenbahn einlagig')].map((x) => x?.werte.oz).join(' › ')); }
await fallen(zeilen.last(), { 'text/plain': 'Innenwandputz Q2\n\nKalkzementputz einlagig, 15 mm.\nMit Eckschutzschienen.' });
await a.waitForTimeout(800);
p = (await S()).lv_position.find((x) => x.werte.kurztext === 'Innenwandputz Q2');
ok(!!p && /Kalkzementputz einlagig/.test(p.werte.langtext ?? ''), 'markierter Text: Position mit Kurz- und Langtext');
// der Browser gibt das Bild des Baumeintrags auch als Datei mit (Fehler 18.12.2026: „outline_note_add.svg kann das LV nicht einlesen“)
await zeilen.last().evaluate((el, u) => { const dt = new DataTransfer(); dt.setData('text/plain', u); dt.setData('text/uri-list', u);
  dt.setData('text/html', `<a href="${u}"><img src="https://ausschreiben.de/assets/orca/catalogTree/outline_note_add.svg"><div> Attika abdichten </div></a>`);
  dt.items.add(new File(['<svg/>'], 'outline_note_add.svg', { type: 'image/svg+xml' }));
  el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, 'https://ausschreiben.de/catalog/beispiel/catalogItem/0003');
await a.waitForTimeout(800);
ok((await S()).lv_position.some((x) => x.werte.kurztext === 'Attika abdichten') && !(await a.getByText(/kann das LV nicht einlesen/).count()), 'Link mit Bild als Datei: Position, kein Import-Fehler');
// ausschreiben.de-Link mit Kennung: Kurztext, Langtext und Einheit holt der Browser (die Antwort von ausschreiben.de ist hier ersetzt)
await a.route('https://catalog.ausschreiben.de/api/v3/CatalogView/catalogItemGuid/*/details', (r) => r.fulfill({ json: { viewGroups: [{ viewGroup: 100, viewGroupItems: [{ viewGroup: 100, title: 'Fugen verschließen', text: '<p>Fugen mit Dichtstoff verschließen.</p>', additionalInfos: [{ title: 'unit', text: 'm' }] }] }] }, headers: { 'access-control-allow-origin': '*' } }));
const mit = 'https://ausschreiben.de/catalog/beispiel/catalogItem/0f0f0f0f-1234-4abc-8def-0123456789ab';
await fallen(zeilen.last(), { 'text/plain': mit, 'text/uri-list': mit, 'text/html': `<a href="${mit}"><img src="https://ausschreiben.de/assets/orca/catalogTree/outline_note.svg"><div> Fugen verschließen </div></a>` });
await a.waitForTimeout(800);
p = (await S()).lv_position.find((x) => x.werte.kurztext === 'Fugen verschließen');
ok(!!p && p.werte.langtext === 'Fugen mit Dichtstoff verschließen.' && p.werte.einheit === 'm', 'ausschreiben.de: Langtext und Einheit geholt');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
