// Kein „Einen Moment …“ für Arbeit im Hintergrund (am Handy mit langsamem Netz häufig): Speichern geht leise, der Stand oben sagt
// „Wird gespeichert …“; nur was man selbst angestoßen hat und wartet, zeigt den Warte-Hinweis. Läuft nach f2.mjs (am Handy ist die Verwaltung nur zum Ansehen – geprüft wird darum im breiten Fenster; die Ursache ist dieselbe)
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1200, height: 800 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
await a.goto('http://localhost:8000/?app=verwaltung&ansicht=buero'); await a.waitForTimeout(1500);
const feld = a.getByLabel('Kurzname (z. B. „Zu erledigen von GK3“ im Tagesbericht)');
ok(await feld.count() === 1, 'Feld zum Ändern gefunden');
// langsames Netz beim Speichern
let gespeichert = 0;
await a.route('**/api/befehle', async (r) => { if (r.request().method() === 'POST') { await new Promise((f) => setTimeout(f, 2500)); gespeichert++; } await r.continue(); });
let warte = false; const uhr = setInterval(async () => { try { if (await a.locator('.warte').count()) warte = true; } catch { /* zu */ } }, 200);
const neu = 'Prüf ' + Date.now();
await feld.fill(neu); await feld.blur();
await a.waitForTimeout(4000); clearInterval(uhr);
ok(gespeichert > 0, 'die Änderung ging an den Server');
const S = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
ok((S.buero ?? []).some((x) => JSON.stringify(x?.werte ?? {}).includes(neu)), 'und ist gespeichert');
ok(!warte, 'Speichern bei langsamem Netz: kein „Einen Moment …“');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
