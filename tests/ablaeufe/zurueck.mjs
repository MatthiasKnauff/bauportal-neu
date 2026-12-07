// Browser-Zurück (Entscheidung 07.12.2026): Schritte nur für App/Ansicht wechseln und Projekt/Eintrag öffnen; die Adresse hat nur
// Kennungen (App, Ansicht, p-…/e-… als fortlaufende Nummer). Zurück/Vor stellen den Stand wieder her, Neuladen auch. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(300);
const laenge = () => a.evaluate(() => history.length);
const start = await laenge();
await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.waitForTimeout(600);
ok(/[?&]app=adressen/.test(a.url()) && (await laenge()) === start + 1, 'App öffnen: ein Schritt, Adresse mit der App – ' + a.url());
const Z = '.platz-mitte tbody tr:not([aria-hidden])';
// Filter/Suche: kein Schritt
const suche = a.locator('.platz-mitte input[type=search]').first();
if (await suche.count()) { await suche.fill('a'); await a.waitForTimeout(400); await suche.fill(''); await a.waitForTimeout(400); }
ok((await laenge()) === start + 1, 'Suchen und Filtern: kein Schritt');
const zeile = a.locator(Z).first(), name = (await zeile.innerText()).split('\n')[0].trim();
await zeile.click(); await a.waitForTimeout(800);
ok(/[?&]eintrag=e-\d{4,}/.test(a.url()) && !a.url().includes(encodeURIComponent(name.split(/\s/)[0])), 'Eintrag öffnen: Nummer statt Name – ' + a.url());
const mitEintrag = a.url();
ok((await laenge()) === start + 2 && await a.locator('.platz-rechts .karte').count() > 0, 'ein Schritt, Karte offen');
await a.locator('.kopf').getByRole('button', { name: 'Apps', exact: true }).click(); await a.locator('.apps-eintrag', { hasText: /^Zeiten$/ }).click(); await a.waitForTimeout(600);
ok(/[?&]app=zeiten/.test(a.url()), 'andere App');
await a.goBack(); await a.waitForTimeout(1000);
ok(a.url() === mitEintrag && await a.locator('.platz-rechts .karte').count() > 0 && /[?&]app=adressen/.test(a.url()), 'Zurück: wieder Adressen mit dem Eintrag');
await a.goBack(); await a.waitForTimeout(800);
ok(/[?&]app=adressen/.test(a.url()) && !/eintrag=/.test(a.url()) && /Eine Zeile anklicken/.test(await a.locator('.platz-rechts').innerText()), 'noch einmal Zurück: Adressen ohne Eintrag (Karte zu)');
await a.goForward(); await a.waitForTimeout(800);
ok(a.url() === mitEintrag, 'Vor: wieder mit Eintrag');
await a.goto(mitEintrag); await a.waitForTimeout(2000);
ok(/[?&]app=adressen/.test(a.url()) && await a.locator('.platz-rechts .karte').count() > 0, 'Neuladen mit der Adresse: App und Eintrag wieder da');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
