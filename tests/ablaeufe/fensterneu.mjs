// Fensterliste (Wunsch 08.12.2026, Video): neue Fenster unter der aktivierten Zeile bzw. am Ende; beim waagerechten Rollen bleiben Haken,
// Zeilennummer und die festen Spalten stehen, nichts rollt darunter durch; Tabelle deckend (feste und rollende Zellen gleich). Läuft nach tueren.mjs.
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1360, height: 850 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Fensterliste', exact: true }).click(); await a.waitForTimeout(400);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
const fenster = async () => ((await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.tuer ?? []).filter((x) => !x.geloescht && /Fenster/.test(String(x.werte.art)));
const nrs = async () => (await a.locator('.platz-mitte tbody tr:not([aria-hidden])').allInnerTexts()).map((t) => (/F\d+\w?|Flur(?: a)?/.exec(t) ?? [''])[0]);
// zwei Fenster dazu (F01 steht schon aus tueren.mjs): F02, F03
for (let i = 0; i < 2; i++) { const n = (await fenster()).length; await leiste.getByRole('button', { name: 'Fenster', exact: true }).click(); for (let k = 0; k < 20 && (await fenster()).length === n; k++) await a.waitForTimeout(200); }
ok((await fenster()).map((x) => x.werte.nr).sort().join(',') === 'F01,F02,F03', 'ohne aktivierte Zeile: am Ende, Nr. hochgezählt – ' + (await fenster()).map((x) => x.werte.nr).join(','));
// F01 aktivieren → Neu: F01a direkt darunter (F02 gibt es schon)
await a.locator('.platz-mitte tbody tr', { hasText: 'F01' }).first().click(); await a.waitForTimeout(200);
await leiste.getByRole('button', { name: 'Fenster', exact: true }).click(); await a.waitForTimeout(500);
{ const l = await nrs(); ok(l.indexOf('F01a') === l.indexOf('F01') + 1, 'unter der aktivierten Zeile: ' + l.join(' ')); }
// Nr. ohne Zahl: „Flur“ aktiviert → „Flur a“ darunter, nicht oben
{ const f3 = (await fenster()).find((x) => x.werte.nr === 'F03');
  await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'tuer', art: 'aendern', objektId: f3.id, werte: { nr: 'Flur' } }] } }); await a.waitForTimeout(500); }
await a.locator('.platz-mitte tbody tr', { hasText: 'Flur' }).first().click(); await a.waitForTimeout(200);
await leiste.getByRole('button', { name: 'Fenster', exact: true }).click(); await a.waitForTimeout(500);
{ const l = await nrs(); ok(l.indexOf('Flur a') === l.indexOf('Flur') + 1 && l[0] !== '', 'Nr. ohne Zahl: darunter, keine leere Nr. vorn – ' + l.join(' ')); }
// waagerecht rollen: Haken, Nummer und feste Spalten bleiben stehen, deckend
const rolle = a.locator('.platz-mitte .tabelle-rollen').first();
const lage = async () => a.evaluate(() => { const r = document.querySelector('.platz-mitte .tabelle tbody tr:not([aria-hidden])');
  const x = (s) => r.querySelector(s)?.getBoundingClientRect().left ?? null; const k = document.querySelector('.platz-mitte .tabelle thead th.feste-spalte');
  return { haken: x('td.haken-zelle'), nummer: x('td.nummer-zelle'), fest: x('td.feste-spalte'), bg: getComputedStyle(r.querySelector('td.feste-spalte')).backgroundColor,
    tab: getComputedStyle(document.querySelector('.platz-mitte .tabelle')).backgroundColor, kopfZ: k ? getComputedStyle(k).zIndex : '' }; });
const vor = await lage();
await rolle.evaluate((e) => { e.scrollLeft = 400; }); await a.waitForTimeout(300);
const nach = await lage();
ok(vor.haken === nach.haken && vor.nummer === nach.nummer && vor.fest === nach.fest, `beim Rollen fest: Haken ${vor.haken}→${nach.haken}, Nummer ${vor.nummer}→${nach.nummer}, Nr. ${vor.fest}→${nach.fest}`);
ok(nach.bg === nach.tab && nach.tab !== 'rgba(0, 0, 0, 0)', `deckend und gleich: feste Zelle ${nach.bg}, Tabelle ${nach.tab}`);
ok(Number(nach.kopfZ) > 1, 'fester Kopf liegt über den rollenden Kopfzellen (z ' + nach.kopfZ + ')');
await a.screenshot({ path: '/tmp/pruef/fensterneu.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
