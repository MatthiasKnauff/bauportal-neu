// Handy (29.11.2026): die Seite reicht bis zur Leiste unten und über die ganze Breite; die Menüleiste ist eine Zeile –
// Ansicht ▾, Zurück, wenige Knöpfe, Lupe, ⋯ (Rest als Menü); Listen ohne eigene Kachel als Standardkarte – läuft nach f2.mjs und bautagebuch.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const h = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage(); h.on('pageerror', (e) => fehler.push(e.message));
await h.goto(B); await h.getByLabel('Anmeldename').fill('mk'); await h.getByLabel('Kennwort').fill('ein-langes-kennwort'); await h.getByRole('button', { name: 'Anmelden' }).click(); await h.locator('.st-raster').waitFor();
await h.locator('.projektwahl-knopf').click(); await h.getByRole('option', { name: /Musterprojekt/ }).click(); await h.waitForTimeout(500);
const zu = async (n) => { await h.locator('.kopf .marke').click(); await h.locator('.kachel').filter({ has: h.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); await h.waitForTimeout(1000); };
const L = h.getByRole('toolbar', { name: 'Menüleiste' });
const masse = () => h.evaluate(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(); return { leiste: r('.menueleiste').height, plaetze: r('.plaetze'), unten: r('.handyleiste').top, mitte: r('.platz-mitte')?.width }; });

await zu('Adressen');
let m = await masse();
ok(Math.round(m.plaetze.bottom) >= Math.round(m.unten) && Math.round(m.mitte) === 390, `bildschirmfüllend: Inhalt bis zur Leiste unten, volle Breite (${Math.round(m.plaetze.bottom)}/${Math.round(m.unten)}, ${Math.round(m.mitte)} px)`);
ok(m.leiste < 60, `Menüleiste eine Zeile (${Math.round(m.leiste)} px)`);
ok(await L.getByRole('button', { name: 'Tabelle' }).count() === 0, 'kein Umschalter Karten/Tabelle am Handy');

await zu('Bautagebuch');
m = await masse();
ok(m.leiste < 60, `Bautagebuch: eine Zeile (${Math.round(m.leiste)} px)`);
ok(await L.getByRole('button', { name: 'PDF' }).isVisible() && await L.getByRole('button', { name: 'Standort' }).isVisible(), 'draußen: PDF und Standort (wie bisher)');
ok(/Nr\. 1/.test(await L.locator('.mh-links').innerText()), 'links in der Leiste: der Bericht zum Wechseln (wie bisher)');
ok(await h.getByRole('button', { name: 'Bericht Schritt für Schritt' }).isVisible(), 'groß: Bericht Schritt für Schritt');
ok(!(await L.getByRole('button', { name: 'Löschen' }).isVisible().catch(() => false)), 'Löschen nicht in der Leiste');
await L.getByRole('button', { name: 'Weitere Befehle' }).click();
ok(await h.getByRole('menuitem', { name: 'Löschen' }).count() === 1 && await h.getByRole('menuitem', { name: 'Senden' }).count() === 1, '⋯: Löschen und Senden im Menü');
ok(await h.locator('.kontextmenue button').count() <= 9, 'höchstens 9 Punkte');
await h.getByRole('menuitem', { name: /^Ansicht/ }).click();   // im Bautagebuch steht links der Bericht – die Ansichten in „⋯“
await h.getByRole('menuitem', { name: 'Mängel' }).click(); await h.waitForTimeout(800);
ok(/Mängel/.test(await L.getByRole('button', { name: 'Ansicht wählen' }).innerText()), 'Ansicht ▾ zeigt die gewählte Ansicht');
ok(await h.locator('.standardkarte').count() >= 1 && await h.locator('table').count() === 0, 'Mängel als Karten statt Tabelle');
await L.getByRole('button', { name: 'Suchen' }).click(); await h.keyboard.type('Riss'); await h.waitForTimeout(400);
ok(await h.locator('.standardkarte').count() === 1, 'Lupe: Suchfeld klappt auf und filtert');
ok(await L.getByRole('button', { name: 'Weitere Befehle' }).isHidden(), 'beim Suchen nur das Suchfeld');

await zu('Verwaltung');
await L.getByRole('button', { name: 'Ansicht wählen' }).click();
ok(await h.locator('.kontextmenue button').count() <= 9, 'Verwaltung: Ansichten nach Abschnitten, höchstens 9 Punkte');
await h.keyboard.press('Escape');

ok(!fehler.length, 'keine JavaScript-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
