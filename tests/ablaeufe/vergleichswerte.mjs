// Vergleichswerte aus Studien (31.12.2026): Neben den Kosten des Assistenten steht, was andere gemessen haben (Gegenprobe je m²), neben der Dauer, wie weit
// Vorgänge von ihr abweichen – gerechnet wird damit nichts. Braucht den Katalog „Vergleichswerte aus Studien“ im Kanal. Läuft nach gebaeudewissen.mjs
import { chromium } from 'playwright';
import { assistentAlles } from './_assistent.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const app = async (name) => { await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: new RegExp(`^${name}$`) }) }).click(); };
const assistent = async () => { await app('Gebäudemodell'); await a.waitForTimeout(1200); await assistentAlles(a); await a.locator('.gw-zahlen').waitFor({ timeout: 15000 }).catch(() => {}); };
const text = async () => (await a.locator('.gw').innerText()).replace(/\s+/g, ' '), kosten = (t) => (t.match(/Kosten netto ([\d.]+ €(?: bis [\d.]+ €)?)/) ?? [])[1];
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
const daemmen = async () => { await a.locator('.gw .fb-zeile').filter({ hasText: 'Neue Dämmung' }).getByRole('radio', { name: '16 cm', exact: true }).first().click(); await a.waitForTimeout(500); };
await assistent(); await daemmen(); const ohne = await text(); ok(!!kosten(ohne) && !/Gegenprobe/.test(ohne), 'ohne den Katalog steht keine Gegenprobe da');
await app('Verwaltung'); await a.getByRole('tab', { name: 'Updates', exact: true }).click();
{ const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: 'Vergleichswerte aus Studien', exact: true }) }); await kasten.getByRole('button', { name: 'Einspielen' }).click();
  const dlg = a.getByRole('dialog'); await dlg.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 60000 }); await dlg.getByRole('button', { name: 'Übernehmen' }).click(); await dlg.waitFor({ state: 'detached', timeout: 60000 }); }
await assistent(); const mit = await text();
ok(/Gegenprobe – was andere gemessen haben, rechnet hier nicht mit: .*Außenwand mit WDVS, 16 cm: hier [\d.]+ € je m² ohne den Rückbau, dort [\d.]+ € je m²/.test(mit) && /IWU, Kostenfunktionen/.test(mit), `Gegenprobe zur Außenwand: ${(mit.match(/Außenwand mit WDVS, 16 cm: [^(]*/) ?? [])[0]}`);
ok(kosten(mit) === kosten(ohne), `die Kosten bleiben, wie sie waren (${kosten(mit)})`);
ok(/dauerten 80 % der Vorgänge zwischen dem 0,65- und dem 1,57-Fachen der geplanten Zeit/.test(mit), 'Dauer: wie weit Vorgänge von der geplanten abweichen');
await a.getByText('Gegenprobe', { exact: true }).scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/vergleichswerte.png' });
await app('Kataloge'); await a.getByText('Vergleichswerte aus Studien', { exact: true }).first().click(); await a.getByText('Asbest in Wand- und Deckenbekleidungen').first().waitFor({ timeout: 10000 }).catch(() => {});
ok(await a.getByText('Asbest in Wand- und Deckenbekleidungen').first().isVisible(), 'Kataloge: die Liste zeigt die Werte mit Quelle'); await a.screenshot({ path: '/tmp/pruef/vergleichswerte-katalog.png' });
ok(!fehler.length, `keine Skriptfehler ${fehler.join(' | ')}`); await br.close();
