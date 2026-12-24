// Fenster vom Browser lösen (11.12.2026): ein bewegliches Fenster oder ein Dialog steht über „Loslösen“ oben rechts als freies Fenster
// außerhalb – nicht mehr durch Ziehen über den Rand (es sprang irgendwohin). Es steht dann außerhalb (Bild-im-Bild von Edge/Chrome) – dieselben Knoten, bedienbar; schließen holt es zurück. Das alte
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
// Loslösen fragt die Art (14.12.2026): obenauf (Bild-im-Bild) oder als eigenes Fenster
const loesen = (wo, art = 'Obenauf lösen') => Promise.all([c.waitForEvent('page'), (async () => { await wo.getByRole('button', { name: /^Loslösen/ }).click(); await a.getByRole('menuitem', { name: new RegExp(art) }).click(); })()]);
const sf = a.locator('.schwebefenster').first(); await sf.waitFor();
const g = await sf.boundingBox();
// über den Rand ziehen löst nichts mehr aus: das Fenster bleibt in der Seite
await a.mouse.move(g.x + 60, g.y + 14); await a.mouse.down(); await a.mouse.move(40, g.y + 14, { steps: 6 }); await a.mouse.move(-40, g.y + 14, { steps: 4 }); await a.mouse.up(); await a.waitForTimeout(400);
ok(c.pages().length === 1 && await a.locator('.schwebefenster').count() === 1, 'über den Rand gezogen: nichts springt hinaus, das Fenster bleibt in der Seite');
const [pop] = await loesen(sf);
await pop.waitForTimeout(800);
ok(await pop.locator('.schwebefenster.draussen').count() === 1 && await a.locator('.schwebefenster').count() === 0, '„Loslösen“: das Fenster steht als freies Fenster außerhalb, in der Seite nicht mehr');
ok(await pop.evaluate(() => getComputedStyle(document.querySelector('.schwebefenster')).position) === 'static', 'draußen füllt es sein Fenster (Stil der Seite übernommen)');
// bedienbar: ein Reiter im herausgezogenen Fenster (Klicks laufen über das Dokument der Oberfläche)
const reiter = pop.getByRole('tab', { name: 'Gebäudemodell' });
if (await reiter.count()) { await reiter.click(); await pop.waitForTimeout(500); ok(await reiter.getAttribute('aria-selected') === 'true', 'draußen bedienbar: Reiter „Gebäudemodell“ gewählt'); }
// eine Auswahlliste im herausgezogenen Fenster klappt dort auf (nicht in der Seite)
const knopf = pop.locator('.auswahlliste-knopf').first();
if (await knopf.count()) { await knopf.click(); await pop.waitForTimeout(300); ok(await pop.locator('.auswahlliste-fenster').count() === 1 && await a.locator('.auswahlliste-fenster').count() === 0, 'Auswahlliste klappt im herausgezogenen Fenster auf'); await pop.keyboard.press('Escape'); }
await pop.close(); await a.waitForTimeout(700);
// „Zurück zum Tab“ bzw. Schließen des freien Fensters dockt die rechte Seite wieder an (Wunsch 12.12.2026, vorher bewegliches Fenster)
ok(await a.locator('.schwebefenster').count() === 0 && await a.locator('.platz-rechts').count() === 1, 'eigenes Fenster zu: die Details stehen wieder rechts');
ok(await a.locator('.platz-rechts .hinaus-knopf').count() === 1, 'angedockt: ⧉ für das freie Fenster gleich daneben');
// als eigenes Fenster (14.12.2026): frei groß – das Bearbeitungsfenster wächst mit dem Fenster mit (Bild-im-Bild begrenzt der Browser)
{ const [popF] = await loesen(a.locator('.platz-rechts'), 'Als eigenes Fenster lösen'); await popF.waitForTimeout(800);
  await popF.setViewportSize({ width: 1500, height: 1300 }); await popF.waitForTimeout(300);
  const h = await popF.evaluate(() => document.querySelector('.schwebefenster')?.getBoundingClientRect().height ?? 0);
  ok(await popF.locator('.schwebefenster.draussen').count() === 1 && h >= 1290, `eigenes Fenster: so hoch wie das Fenster (${Math.round(h)} px bei 1300)`);
  await popF.close(); await a.waitForTimeout(700);
  ok(await a.locator('.platz-rechts').count() === 1, 'eigenes Fenster zu: die Details stehen wieder rechts'); }
// ein Dialog (Neue Version) genauso
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
const d = a.getByRole('dialog').last(); await d.waitFor();
const [pop2] = await loesen(d);
await pop2.waitForTimeout(800);
ok(await pop2.locator('.fenster-hinter.draussen').count() === 1 && await a.locator('.fenster-hinter').count() === 0, 'Dialog über „Loslösen“: steht draußen, die Seite ist frei');
await pop2.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(800);
ok(await a.locator('.fenster-hinter').count() === 0 && pop2.isClosed(), 'Abbrechen im Dialog draußen: Dialog zu, eigenes Fenster auch');
// die Druckvorschau draußen: „Schließen“ schließt sie wirklich, das freie Fenster geht mit zu (Wunsch 12.12.2026)
await a.goto(B + '/?app=adressen'); await a.waitForTimeout(2000);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken', exact: true }).click();
const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor(); await a.waitForTimeout(600);
const [pop3] = await loesen(dv);
await pop3.waitForTimeout(800);
ok(await pop3.getByRole('dialog', { name: /Druckvorschau/ }).count() === 1, 'Druckvorschau draußen');
await pop3.getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(800);
ok(pop3.isClosed() && await a.getByRole('dialog', { name: /Druckvorschau/ }).count() === 0, '„Schließen“ draußen: Druckvorschau zu, freies Fenster auch');
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
