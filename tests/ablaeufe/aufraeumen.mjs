// Verwaltung → System → Ablage aufräumen (wie im alten Bauportal): Seite, Kacheln je Art nach einer Untersuchung, „Kein Problem“.
// Lokal ohne Dateiserver: die Untersuchung meldet, dass die Ablage fehlt; das Ergebnis wird für den Test direkt gesetzt. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click();
await a.getByRole('tab', { name: 'Ablage aufräumen' }).click();
await a.getByText('Noch nicht untersucht.').waitFor();
ok(true, 'Seite „Ablage aufräumen“ unter System');
await a.getByRole('button', { name: 'Untersuchen', exact: true }).click(); await a.waitForTimeout(800);
ok(/Ablage|Dateidienst|Dateiserver/.test(await a.getByText('Die Ablage ist noch nicht eingerichtet').count() ? 'Ablage' : ''), 'ohne Ablage: verständliche Meldung');
const r = await a.request.post(B + '/api/ablagepruefung/ok', { data: { schluessel: 'doppelt:0123456789abcdef', an: true } });
ok((await r.json()).ok.includes('doppelt:0123456789abcdef'), '„Kein Problem“ gemerkt');
await a.request.post(B + '/api/ablagepruefung/ok', { data: { schluessel: 'doppelt:0123456789abcdef', an: false } });
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
