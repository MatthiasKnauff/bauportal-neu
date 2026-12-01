// Kopfleiste und Abfolge ausblenden (Heftzwecke oben rechts, Entscheidung 01.12.2026, in allen Apps): erst die Kopfleiste, dann die
// Abfolge – die Menüleiste bleibt immer; ein weiterer Klick holt alles zurück. An der Oberkante erscheint das Weggeblendete wieder.
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const sichtbar = (s) => a.locator(s).first().isVisible();
// App ohne Abfolge (Adressen): Kopfleiste weg – nächster Klick holt sie zurück
await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.locator('.menueleiste').waitFor();
await a.getByRole('button', { name: /^Kopfleiste ausblenden/ }).click();
ok(!(await sichtbar('.kopf')) && await sichtbar('.menueleiste'), 'ohne Abfolge: Kopfleiste weg, Menüleiste da');
await a.getByRole('button', { name: /^Kopfleiste wieder anheften/ }).click();
ok(await sichtbar('.kopf') && await sichtbar('.menueleiste'), '… zweiter Klick: alles wieder da');
// App mit Abfolge (Bauantrag): erst Kopfleiste, dann Abfolge, Menüleiste bleibt
await a.locator('.kopf .marke').click(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Bauantrag$/ }) }).click(); await a.waitForTimeout(500);
await a.getByRole('button', { name: /anlegen …$/ }).click(); const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Hauptantrag'); await d.getByRole('button', { name: 'Anlegen' }).click();
await a.locator('.abfolge').waitFor();
await a.getByRole('button', { name: /^Kopfleiste ausblenden/ }).click();
ok(!(await sichtbar('.kopf')) && await sichtbar('.abfolge') && await sichtbar('.menueleiste'), 'Stufe 1: Kopfleiste weg, Abfolge und Menüleiste da');
await a.getByRole('button', { name: /^Auch die Abfolge ausblenden/ }).click();
ok(!(await sichtbar('.kopf')) && !(await sichtbar('.abfolge')) && await sichtbar('.menueleiste'), 'Stufe 2: auch die Abfolge weg, die Menüleiste bleibt');
const vorher = (await a.locator('.platz-mitte').boundingBox()).y;
await a.mouse.move(700, 300); await a.mouse.move(700, 2); await a.waitForTimeout(200);
ok(await sichtbar('.kopf') && await sichtbar('.abfolge'), 'Maus an der Oberkante: Kopfleiste und Abfolge erscheinen');
ok((await a.locator('.platz-mitte').boundingBox()).y === vorher, 'dabei verschiebt sich nichts');
await a.mouse.move(700, 600); await a.waitForTimeout(600);
ok(!(await sichtbar('.kopf')) && !(await sichtbar('.abfolge')), 'Maus weg: wieder ausgeblendet');
await a.reload(); await a.locator('.platz-mitte').waitFor(); await a.waitForTimeout(500);
ok(!(await sichtbar('.abfolge')) && await sichtbar('.menueleiste'), 'nach dem Neuladen gemerkt');
await a.getByRole('button', { name: /^Kopfleiste und Abfolge wieder anheften/ }).click();
ok(await sichtbar('.kopf') && await sichtbar('.abfolge'), 'ein Klick: alles wieder angeheftet');
await a.locator('.kopf .marke').click(); await a.locator('.st-raster').waitFor();
ok(await sichtbar('.kopf'), 'Startseite: Kopf immer da');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
