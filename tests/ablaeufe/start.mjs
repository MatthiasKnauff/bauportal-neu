// Startseite wie bisher: App-Kacheln und Widgets auf dem Raster, einrichten am Rechner (ziehen, Größe, ausblenden, zurückholen,
// nur am Handy) und am Handy (lange drücken, ⤢, umsortieren) – je Gerät gespeichert, mit Rückgängig. Kopf am Handy wie bisher.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 }, reducedMotion: 'reduce' }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const teil = (id) => a.locator(`.st-teil[data-id="${id}"]`);
await teil('w:bauzeit').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const raster = async (feld = 'start_pc') => { const w = (await S()).design_wahl?.find((x) => x.werte[feld]); return w ? JSON.parse(w.werte[feld]) : null; };
const box = async (id) => teil(id).boundingBox();

ok(await teil('a:bautagebuch').count() === 1 && await teil('w:zutun').count() === 1 && await teil('w:tagebuch').count() === 1, 'Apps und Widgets (Zu tun, Bauzeitenplan, Bautagebuch) auf dem Raster');
ok(await teil('w:mail').count() === 1 && /Keine offenen Mails|Zuordnen/.test(await teil('w:mail').innerText()), 'Mail-Widget auf dem Raster (offene Mails des Posteingangs)');
const z = await box('w:zutun'), app = await box('a:bautagebuch');
ok(z.y > app.y && z.x < 760, '„Zu tun“ unter den Kacheln, links');
ok(Math.abs(app.height - 64) <= 1, 'Kachel eine Zeile hoch (64 px)');
ok(await teil('w:bauzeit').locator('.bz-z').count() > 0 || /noch keinen Bauzeitenplan|nichts geplant/.test(await teil('w:bauzeit').innerText()), 'Bauzeitenplan: Leistungen der nächsten drei Wochen als Balken (oder der Hinweis, dass es noch keinen gibt)');
ok(/Heute( seit \d\d:\d\d| abwesend)?( · \d+:\d\d von \d+:\d\d h)?/.test(await teil('w:zutun').locator('.zutun-heute').innerText().catch(() => '')), 'Zu tun: Stand der Zeiten heute oben (wie bisher)');
// ＋ an „Meine To-dos“ (05.12.2026): das kleine Fenster „Neue To-do“ mit Projektwahl
await teil('w:zutun').getByRole('button', { name: 'Neue To-do', exact: true }).click();
{ const d = a.getByRole('dialog', { name: 'Neue To-do' }); ok(await d.count() === 1 && await d.locator('.auswahlliste-knopf').count() >= 1, 'Zu tun: ＋ öffnet „Neue To-do“ mit Projektwahl'); await d.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300); }
{ const k = await teil('w:kosten').innerText().catch(() => ''), h = await teil('w:honorar').innerText().catch(() => '');
  ok(/Schätzung LVs[\s\S]*Aufträge[\s\S]*mit Nachträgen[\s\S]*abgerechnet[\s\S]*noch offen/.test(k) || /Noch keine Kostenermittlung/.test(k), 'Kostenstand wie bisher: Schätzung, Aufträge, mit Nachträgen, abgerechnet, noch offen – ' + k.slice(0, 80));
  ok(/Honorar netto[\s\S]*Aufwand/.test(h) || /Noch kein Honorarauftrag/.test(h), 'Honorarstand wie bisher: je Auftrag Honorar und Aufwand – ' + h.slice(0, 80)); }
// „▾“ am Widget: Projekt fest wählen – das Widget bleibt dabei, auch wenn oben ein anderes Projekt gewählt ist (wie bisher)
{ const knopf = teil('w:kosten').locator('.sw-projekt button').first();
  ok(/aktuell: M-001/.test(await knopf.innerText()), 'Widget folgt dem Projekt oben („aktuell: …“)');
  await knopf.click(); await a.locator('[role="option"]').filter({ hasText: /^M-001/ }).first().click(); await a.waitForTimeout(500);
  const r = await raster(); ok(r?.items.find((t) => t.i === 'w:kosten')?.p, 'festes Projekt gespeichert');
  await teil('w:kosten').locator('.sw-projekt button').first().click(); await a.locator('[role="option"]').filter({ hasText: /^aktuell:/ }).first().click(); await a.waitForTimeout(500);
  ok(!(await raster())?.items.find((t) => t.i === 'w:kosten')?.p, 'wieder „aktuell“ – folgt dem Projekt oben'); }
await a.screenshot({ path: '/tmp/pruef/start-pc.png', fullPage: true });

// einrichten: ziehen
await a.getByRole('button', { name: '✎ Startseite einrichten' }).click();
ok(await a.locator('.st-einrichten').count() === 1, 'Einrichten: Teile wackeln');
const b1 = await box('a:bautagebuch'), ziel = await box('w:zutun');
await a.mouse.move(b1.x + 30, b1.y + 20); await a.mouse.down(); await a.mouse.move(ziel.x + 30, ziel.y + 25, { steps: 8 }); await a.mouse.up();
await a.waitForTimeout(500);
let r = await raster();
const bt = r?.items.find((x) => x.i === 'a:bautagebuch');
ok(bt && bt.x === 0, 'Kachel gezogen und gespeichert (je Person und Gerät)');
// Größe an der Ecke
await teil('w:tagebuch').locator('.st-ecke').scrollIntoViewIfNeeded();   // nach dem Ziehen liegt das Widget unter dem Fensterrand
const w0 = r.items.find((x) => x.i === 'w:tagebuch'), ecke = await teil('w:tagebuch').locator('.st-ecke').boundingBox();
await a.mouse.move(ecke.x + 4, ecke.y + 4); await a.mouse.down(); await a.mouse.move(ecke.x + 4, ecke.y + 4 + 2 * 74, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(500);
ok((await raster()).items.find((x) => x.i === 'w:tagebuch').h === w0.h + 2, 'Größe an der Ecke ↘: zwei Zeilen höher ' + w0.h + '→' + (await raster()).items.find((x) => x.i === 'w:tagebuch').h);
// ausblenden, zurückholen
await teil('a:adressen').getByRole('button', { name: 'Adressen ausblenden' }).click(); await a.waitForTimeout(400);
ok(await teil('a:adressen').count() === 0 && (await raster()).weg.includes('a:adressen'), '✕ blendet aus');
await a.getByRole('button', { name: '＋ App / Widget' }).click(); await a.getByRole('menuitem', { name: 'App: Adressen' }).click(); await a.waitForTimeout(400);
ok(await teil('a:adressen').count() === 1, '„＋ App / Widget“ holt zurück');
// nur am Handy
await teil('a:dateien').getByLabel('PC').uncheck(); await a.waitForTimeout(400);
ok((await raster()).items.find((x) => x.i === 'a:dateien')?.nur === 'handy' && await teil('a:dateien').evaluate((e) => e.classList.contains('st-blass')), 'Haken „PC“ weg: nur am Handy (beim Einrichten blass)');
// Rückgängig beim Einrichten: Strg+Z (Knöpfe Zurück/Wieder gibt es auf der Startseite nicht mehr – Wunsch 05.12.2026)
ok(await a.getByRole('button', { name: 'Zurück', exact: true }).count() === 0, 'keine Knöpfe Zurück/Wieder auf der Startseite');
await a.locator('.st-gruss h1').click(); await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok((await raster()).items.find((x) => x.i === 'a:dateien')?.nur !== 'handy', 'Strg+Z beim Einrichten holt den Haken zurück');
// Ordner (Wunsch 05.12.2026): Vorschlag, öffnen, heraus, hineinziehen, umbenennen
await a.getByRole('button', { name: 'Ordner-Vorschlag' }).click(); await a.waitForTimeout(500);
{ const R = await raster(); ok(R.ordner?.length === 3 && R.ordner[0].titel === 'Projekt' && R.ordner[0].apps.includes('a:dateien') && await teil('a:dateien').count() === 0 && await teil('o:v1').count() === 1,
    `Ordner-Vorschlag: ${R.ordner?.map((o) => o.titel + ' ' + o.apps.length).join(', ')}`); }
await teil('o:v1').click();   // beim Einrichten: Klick auf den Ordner öffnet ihn
const auf = a.getByRole('list', { name: 'Ordner Projekt' });
ok(await auf.getByRole('listitem').filter({ hasText: 'Bautagebuch' }).count() === 1, 'Klick öffnet den Ordner darunter mit seinen Apps');
ok(await a.locator('.schwebefenster').evaluate((f) => f.scrollHeight <= f.clientHeight + 1 && f.getBoundingClientRect().height - f.querySelector('.st-ordner-auf').getBoundingClientRect().height < 140), 'Ordner so groß wie nötig – ohne Leerraum unten (05.12.2026)');
await auf.getByRole('button', { name: 'Bautagebuch aus dem Ordner' }).click(); await a.waitForTimeout(500);
ok(await teil('a:bautagebuch').count() === 1 && !(await raster()).ordner[0].apps.includes('a:bautagebuch'), '✕ nimmt eine App heraus – sie liegt wieder auf der Startseite');
await a.getByLabel('Name des Ordners').fill('Baustelle'); await a.getByLabel('Name des Ordners').press('Enter'); await a.waitForTimeout(400);
ok((await raster()).ordner[0].titel === 'Baustelle', 'Ordner umbenannt');
await a.locator('.schwebefenster').getByRole('button', { name: 'Fenster schließen' }).click();
{ const q = await teil('a:adressen').boundingBox(), z = await teil('o:v1').boundingBox();
  await a.mouse.move(q.x + 30, q.y + 30); await a.mouse.down(); await a.mouse.move(q.x + 60, q.y + 40, { steps: 3 });
  await a.mouse.move(z.x + z.width / 2, z.y + z.height / 2, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(500); }
ok((await raster()).ordner[0].apps.includes('a:adressen') && await teil('a:adressen').count() === 0, 'App auf den Ordner gezogen: liegt darin');
await a.screenshot({ path: '/tmp/pruef/st-ordner.png' });
await a.getByRole('button', { name: 'Standard-Anordnung' }).click(); await a.waitForTimeout(500);
ok(!(await raster())?.ordner?.length, '„Standard-Anordnung“ ohne Ordner');
await teil('a:dateien').getByLabel('PC').uncheck(); await a.waitForTimeout(400);
await a.getByRole('button', { name: 'Fertig', exact: true }).click();
ok(await teil('a:dateien').count() === 0, 'nach „Fertig“: am Rechner nicht zu sehen');
// im Einrichten öffnet ein Klick nichts, sonst schon
await teil('a:bautagebuch').locator('.kachel').click(); await a.locator('.bt-kacheln, .platz-mitte').first().waitFor();
ok(await a.locator('.st-raster').count() === 0, 'Klick auf die Kachel öffnet die App');

// Handy: eigene Einrichtung, Kopf wie bisher
const h = await (await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })).newPage();
h.on('pageerror', (e) => fehler.push('Handy JS: ' + e.message));
await h.goto(B); await h.getByLabel('Anmeldename').fill('mk'); await h.getByLabel('Kennwort').fill('ein-langes-kennwort'); await h.getByRole('button', { name: 'Anmelden' }).click();
await h.locator('.st-raster').waitFor(); await h.waitForTimeout(500);
const ht = (id) => h.locator(`.st-teil[data-id="${id}"]`);
ok(await h.locator('.st-suche').isVisible(), 'Handy: großes Suchfeld oben');
const erste = await h.locator('.st-teil').first().getAttribute('data-id');
ok(erste === 'w:griffe' && await h.locator('.st-teil').nth(1).getAttribute('data-id') === 'w:zutun', 'Handy: oben die Handgriffe, darunter „Zu tun“ (15.12.2026)');
const ka = await ht('a:bautagebuch').boundingBox();
ok(ka.width < 100, 'Handy: Apps als Symbole, vier je Reihe (15.12.2026)');
for (const n of ['Suchen', 'Hilfe und Änderungen', 'Apps', 'Einstellungen']) ok(await h.locator('.kopf').getByRole('button', { name: n }).isVisible(), `Kopf am Handy: ${n}`);
ok(!(await h.locator('.kopf-status').isVisible()), 'Kopf am Handy: Punkt nur bei Störung');
// lange drücken → einrichten, ⤢ Größe
const p0 = await ht('a:adressen').boundingBox();
await h.mouse.move(p0.x + 20, p0.y + 20); await h.mouse.down(); await h.waitForTimeout(600); await h.mouse.up();
ok(await h.locator('.st-einrichten').count() === 1, 'Handy: lange drücken → einrichten');
ok(await h.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && (await h.locator('.st-knoepfe').boundingBox()).width <= 390, 'Handy beim Einrichten: Knöpfe passen in die Breite, nichts rutscht seitlich (05.12.2026)');
await ht('a:adressen').getByRole('button', { name: 'Größe ändern' }).click(); await h.waitForTimeout(400);
ok((await raster('start_handy'))?.items.find((x) => x.i === 'a:adressen')?.gr === 'k', 'Handy: ⤢ einmal – vom Symbol zur kleinen Kachel');
await ht('a:adressen').getByRole('button', { name: 'Größe ändern' }).click(); await h.waitForTimeout(400);
ok((await raster('start_handy'))?.items.find((x) => x.i === 'a:adressen')?.gr === 'b', 'Handy: ⤢ macht die Kachel breit – eigene Einrichtung fürs Handy');
ok((await ht('a:adressen').boundingBox()).width > 300, '… und sie ist breit');
await h.getByRole('button', { name: 'Fertig', exact: true }).click();
ok(await ht('a:dateien').count() === 1, 'Handy: „nur am Handy“ ist hier zu sehen');
{ const o = h.locator('.st-teil[data-id^="o:"]').first();
  if (await o.count()) { await o.locator('button').first().click(); await h.waitForTimeout(400);
    const k = await h.locator('.st-ordner-app').first().boundingBox();
    ok(k && k.width >= 140 && await h.locator('.schwebefenster').evaluate((f) => f.getBoundingClientRect().right <= innerWidth), `Handy: Ordner mit nicht zu schmalen Apps (${Math.round(k?.width ?? 0)} px)`);
    await h.locator('.schwebefenster').getByRole('button', { name: 'Fenster schließen' }).click(); } }
await h.screenshot({ path: '/tmp/pruef/start-handy.png', fullPage: true });
// ↶ am Handy oben im Kopf (wie bisher): Zahl der Schritte, Tippen öffnet die Schritte
const undo = h.locator('.kopf .kopf-undo');
ok(await undo.isVisible() && /\d/.test(await undo.innerText()), 'Handy: ↶ mit Zahl der Schritte im Kopf');
await undo.click(); const blatt = h.getByRole('dialog', { name: 'Rückgängig' });
ok(await blatt.locator('.undo-schritt').count() > 0, 'Handy: Schritte als Liste');
await blatt.getByRole('button', { name: '↶ Letzten Schritt zurück' }).click(); await h.waitForTimeout(500);
ok((await raster('start_handy'))?.items.find((x) => x.i === 'a:adressen')?.gr === 'k', 'Handy: letzter Schritt zurückgenommen (wieder klein)');
if (await blatt.count()) await blatt.getByRole('button', { name: /Schließen|Abbrechen|✕/ }).first().click();
// Apps-Menü am Handy ganz im Bild, fünf Spalten (kompakt, 07.12.2026), dunkel wie die Kopfleiste
await h.locator('.kopf').getByRole('button', { name: 'Apps' }).click();
const al = await h.locator('.apps-liste').boundingBox();
ok(al.x >= 0 && al.x + al.width <= 390, 'Handy: Apps-Menü ganz im Bild');
const e = await h.locator('.apps-eintrag').nth(1).boundingBox(), e5 = await h.locator('.apps-eintrag').nth(5).boundingBox();
ok(Math.abs(e5.x - (await h.locator('.apps-eintrag').nth(0).boundingBox()).x) < 2 && e.x > 50, 'Handy: Apps in fünf Spalten (kompakt, 07.12.2026)');
{ const hg = await h.locator('.apps-liste').evaluate((x) => getComputedStyle(x).backgroundColor); const z = hg.match(/[\d.]+/g).map(Number), k = /^color\(/.test(hg) ? 255 : 1, [r, g, b] = z.slice(0, 3).map((x) => x * k);
  ok(r + g + b < 200, 'Handy: App-Auswahl dunkel (' + hg + ')'); }
await h.screenshot({ path: '/tmp/pruef/apps-handy.png' });
ok((await raster())?.items.find((x) => x.i === 'a:adressen')?.gr === undefined, 'Rechner bleibt, wie er war');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
