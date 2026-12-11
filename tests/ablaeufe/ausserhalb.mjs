// Fenster aus dem Browser ziehen (Wunsch 11.12.2026): ein bewegliches Fenster oder ein Dialog, über den Rand des Browsers hinaus gezogen,
// steht als eigenes Fenster außerhalb (Bild-im-Bild von Edge/Chrome) – dieselben Knoten, bedienbar; schließen holt es zurück. Das alte
// „In eigenem Fenster öffnen“ (zweites Browserfenster mit Titelleiste) gibt es nicht mehr. Läuft nach f2.mjs.
// Ohne Bildschirm kennt Chromium kein Bild-im-Bild: hier vertritt es ein Popup derselben Seite (gleiches Verhalten: requestWindow, pagehide).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const c = await br.newContext({ viewport: { width: 1500, height: 900 } }); const fehler = [];
await c.addInitScript(() => {
  const bip = { window: null, requestWindow: async (o) => { const w = window.open('', `bip${Date.now()}`, `popup,width=${o.width},height=${o.height}`); bip.window = w; w.addEventListener('pagehide', () => { bip.window = null; }); return w; } };
  window.documentPictureInPicture = bip;
});
const a = await c.newPage();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
c.on('page', (pg) => pg.on('pageerror', (e) => fehler.push(e.message))); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.goto(B + '/?app=bauzeitenplan'); await a.waitForTimeout(1500);
if (!(await a.locator('.bzp-flaeche').count())) { await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
  const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Startplan'); await d.getByRole('button', { name: 'Anlegen' }).click(); }
await a.locator('.bzp-flaeche').waitFor(); await a.waitForTimeout(600);
ok(await a.getByRole('button', { name: 'In eigenem Fenster öffnen' }).count() === 0, 'kein „In eigenem Fenster öffnen“ mehr');
// Details als bewegliches Fenster lösen, dann am Kopf über den linken Rand des Browsers hinaus ziehen
await a.locator('.platz-rechts').getByRole('button', { name: 'Als bewegliches Fenster lösen' }).click(); await a.waitForTimeout(500);
const sf = a.locator('.schwebefenster').first(); await sf.waitFor();
// eine freie Stelle im Kopf (nicht auf einem Reiter oder Knopf)
const g = await sf.evaluate((f) => { const k = f.querySelector('.karte-kopf, .karte-reiter'), r = k.getBoundingClientRect();
  for (let x = r.right - 10; x > r.left; x -= 8) { const e = document.elementFromPoint(x, r.top + r.height / 2); if (e && k.contains(e) && !e.closest('button, input')) return { x: x - 30, y: r.top + r.height / 2 - 8 }; }
  return { x: r.left, y: r.top }; });
const [pop] = await Promise.all([c.waitForEvent('page'), (async () => {
  await a.mouse.move(g.x + 30, g.y + 8); await a.mouse.down(); await a.mouse.move(g.x - 200, g.y + 8, { steps: 6 }); await a.mouse.move(-40, g.y + 8, { steps: 4 }); await a.mouse.up(); })()]);
await pop.waitForTimeout(800);
ok(await pop.locator('.schwebefenster.draussen').count() === 1 && await a.locator('.schwebefenster').count() === 0, 'über den Rand gezogen: das Fenster steht im eigenen Fenster, in der Seite nicht mehr');
ok(await pop.evaluate(() => getComputedStyle(document.querySelector('.schwebefenster')).position) === 'static', 'draußen füllt es sein Fenster (Stil der Seite übernommen)');
// bedienbar: ein Reiter im herausgezogenen Fenster (Klicks laufen über das Dokument der Oberfläche)
const reiter = pop.getByRole('tab', { name: 'Planung' });
if (await reiter.count()) { await reiter.click(); await pop.waitForTimeout(500); ok(await reiter.getAttribute('aria-selected') === 'true', 'draußen bedienbar: Reiter „Planung“ gewählt'); }
// eine Auswahlliste im herausgezogenen Fenster klappt dort auf (nicht in der Seite)
const knopf = pop.locator('.auswahlliste-knopf').first();
if (await knopf.count()) { await knopf.click(); await pop.waitForTimeout(300); ok(await pop.locator('.auswahlliste-fenster').count() === 1 && await a.locator('.auswahlliste-fenster').count() === 0, 'Auswahlliste klappt im herausgezogenen Fenster auf'); await pop.keyboard.press('Escape'); }
await pop.close(); await a.waitForTimeout(700);
ok(await a.locator('.schwebefenster').count() === 1 && await a.locator('.schwebefenster.draussen').count() === 0, 'eigenes Fenster zu: das Fenster ist wieder in der Seite');
// ein Dialog (Neue Version) genauso
await a.getByRole('button', { name: 'Wieder rechts andocken' }).first().click(); await a.waitForTimeout(400);
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
const d = a.getByRole('dialog').last(); await d.waitFor(); const t = await d.locator('.fenster-titel').boundingBox();
const [pop2] = await Promise.all([c.waitForEvent('page'), (async () => {
  await a.mouse.move(t.x + 40, t.y + 10); await a.mouse.down(); await a.mouse.move(t.x + 40, -30, { steps: 6 }); await a.mouse.up(); })()]);
await pop2.waitForTimeout(800);
ok(await pop2.locator('.fenster-hinter.draussen').count() === 1 && await a.locator('.fenster-hinter').count() === 0, 'Dialog über den oberen Rand gezogen: steht draußen, die Seite ist frei');
await pop2.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(800);
ok(await a.locator('.fenster-hinter').count() === 0 && pop2.isClosed(), 'Abbrechen im Dialog draußen: Dialog zu, eigenes Fenster auch');
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
