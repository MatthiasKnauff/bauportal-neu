// Verwaltung → System → Ablage aufräumen (wie im alten Bauportal): Seite, Kacheln je Art nach einer Untersuchung, „Kein Problem“.
// Lokal ohne Dateiserver: die Untersuchung meldet, dass die Ablage fehlt; das Ergebnis wird für den Test direkt gesetzt. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click();
await a.getByRole('tab', { name: 'Ablage aufräumen' }).click();
await a.getByText('Noch nicht gesucht.').waitFor();
ok(true, 'Seite „Ablage aufräumen“ unter System');
// neu nach Mock (07.12.2026): schmal, Zeitraum, Projekte (alle oder Auswahl mit Häkchen), zwei Schalter
// zwei Spalten (08.12.2026): links Suche und Ordner – die Funde kommen rechts daneben
ok(await a.locator('.ab-links').evaluate((e) => e.getBoundingClientRect().width / e.parentElement.getBoundingClientRect().width) < 0.5, 'linke Spalte: Suche und Ordner, weniger als die halbe Breite');
ok(await a.getByLabel(/Nur in Ordnern mit Änderungen/).isChecked() && !(await a.getByLabel(/Tiefe Suche/).isChecked()), 'Schalter: nur geänderte Ordner an, tiefe Suche aus');
await a.getByRole('button', { name: /Projekte wählen/ }).click();
const haken = a.locator('.auswahlliste-fenster .auswahlliste-haken').first(); await haken.click(); await a.keyboard.press('Escape');
ok(/1 Projekt gewählt/.test(await a.locator('.ab-seite').innerText()) && /1 Projekt · geändert/.test(await a.locator('.ab-los').innerText()), 'Auswahl mit Häkchen: 1 Projekt');
await a.getByRole('button', { name: 'Alle Projekte' }).click();
ok(/Alle Projekte · geändert seit 1 Monat · nur Ordner mit Änderungen/.test(await a.locator('.ab-los').innerText()), 'Zusammenfassung über „Suchen“');
await a.locator('.ab-los').getByRole('button', { name: 'Suchen', exact: true }).click(); await a.waitForTimeout(800);
ok(/Ablage|Dateidienst|Dateiserver/.test(await a.getByText('Die Ablage ist noch nicht eingerichtet').count() ? 'Ablage' : ''), 'ohne Ablage: verständliche Meldung');
const r = await a.request.post(B + '/api/ablagepruefung/ok', { data: { schluessel: 'doppelt:0123456789abcdef', an: true } });
ok(r.status() === 200, '„Kein Problem“ angenommen (gezeigt wird es an den Funden – aufraeumensmb.mjs)');
await a.request.post(B + '/api/ablagepruefung/ok', { data: { schluessel: 'doppelt:0123456789abcdef', an: false } });
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
