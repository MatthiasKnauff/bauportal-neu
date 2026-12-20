// KI-Modus (Wunsch 20.12.2026): jede Person schaltet die KI in der Kopfleiste an oder aus (✨, gemerkt je Gerät) – aus: kein KI-Knopf
// an den Feldern; hat die Verwaltung keine Anbindung eingeschaltet, fehlt der Schalter ganz. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); const fehler = [];
a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, ...b }] } });
const schalter = a.getByRole('switch', { name: 'KI-Modus' });
ok(await schalter.count() === 0, 'ohne eingeschaltete KI-Anbindung: kein Schalter in der Kopfleiste');
const ki = crypto.randomUUID();
await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: ki, werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://ollama.test:11434', modell: 'test', aktiv: true } });
await schalter.waitFor({ timeout: 5000 });
ok(await schalter.getAttribute('aria-checked') === 'true', 'Anbindung eingeschaltet: Schalter da, ab Werk an');
// ein langes Textfeld: Bautagebuch-Notiz hat den KI-Knopf
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(400);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Projekte$|^Verwaltung$/ }) }).first().click().catch(() => {});
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.waitForTimeout(800);
await a.locator('.platz-mitte tbody tr:not([aria-hidden])').first().click(); await a.waitForTimeout(600);
const knopf = a.locator('.platz-rechts .ki-knopf');
ok(await knopf.count() > 0, `KI-Modus an: KI-Knopf am Textfeld (${await knopf.count()})`);
await schalter.click(); await a.waitForTimeout(300);
ok(await schalter.getAttribute('aria-checked') === 'false' && await knopf.count() === 0, 'ausgeschaltet: kein KI-Knopf mehr');
await a.reload(); await a.locator('.st-raster, .platz-mitte').first().waitFor(); await a.waitForTimeout(800);
ok(await a.getByRole('switch', { name: 'KI-Modus' }).getAttribute('aria-checked') === 'false', 'gemerkt: nach dem Neuladen noch aus');
await a.getByRole('switch', { name: 'KI-Modus' }).click(); await a.waitForTimeout(300);
ok(await a.getByRole('switch', { name: 'KI-Modus' }).getAttribute('aria-checked') === 'true', 'wieder an');
// Verwaltung schaltet die Anbindung aus: Schalter weg
await bef({ objekt: 'ki_anbindung', art: 'aendern', objektId: ki, werte: { aktiv: false } }); await a.waitForTimeout(800);
ok(await a.getByRole('switch', { name: 'KI-Modus' }).count() === 0, 'Verwaltung aus: Schalter weg');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
