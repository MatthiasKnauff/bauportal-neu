// ORCA AVA → LV (Wunsch 08.12.2026): im Reiter „Kataloge“ des LV die Quelle „ORCA AVA (.ava)“, Datei lesen, Gewerk und Angebot wählen,
// Positionen ins LV übernehmen – die Einheitspreise des Angebots werden die Schätzpreise. Läuft nach ava.mjs. Die Projektdatei kommt nicht ins
// Repo (echte Projekte): ihr Pfad steht in /tmp/pruef/orca.txt – ohne Datei wird der Ablauf übersprungen.
import { chromium } from 'playwright';
import { existsSync, readFileSync } from 'node:fs';
const datei = existsSync('/tmp/pruef/orca.txt') ? readFileSync('/tmp/pruef/orca.txt', 'utf8').trim() : '';
if (!datei || !existsSync(datei)) { console.log('ok   übersprungen: keine ORCA-Datei in /tmp/pruef/orca.txt'); process.exit(0); }
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(300);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
const vorher = await a.locator('.lvt-zeile[data-id]').count();
await a.locator('.lvt-zeile', { hasText: 'Wände streichen' }).first().click(); await a.waitForTimeout(200);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Kataloge' }).click();
const kq = a.locator('.kopierquelle'); await kq.waitFor();
// Quelle wählen: der Dateidialog geht gleich auf
const wahl = a.waitForEvent('filechooser');
await kq.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: /ORCA AVA/ }).click();
await (await wahl).setFiles(datei);
await kq.locator('.kq-zeile').first().waitFor({ timeout: 30000 });
ok(/ORCA:/.test(await kq.locator('.auswahlliste-knopf').first().innerText()), 'Quelle zeigt die gelesene Datei');
const gewerk = await kq.locator('.auswahlliste-knopf').nth(1).innerText();
ok(/LV:/.test(gewerk), `Gewerk gewählt: ${gewerk.replace(/\s+/g, ' ')}`);
const preise = await kq.locator('.auswahlliste-knopf').nth(2).innerText();
ok(/Preise:/.test(preise), `Angebot für die Preise: ${preise.replace(/\s+/g, ' ')}`);
const n = await kq.locator('.kq-zeile').count();
ok(n > 3, `Zeilen des Gewerks: ${n}`);
// erste Position mit Preis übernehmen
const pos = kq.locator('.kq-zeile:not(.titel)').filter({ has: a.locator('.kq-ep', { hasText: /\d/ }) }).first();
const kurz = (await pos.locator('.kq-text > span').first().innerText()).trim(), ep = (await pos.locator('.kq-ep').innerText()).trim();
await pos.locator('input').check();
await kq.getByRole('button', { name: '← Übernehmen' }).click(); await a.waitForTimeout(800);
ok(await a.locator('.lvt-zeile[data-id]').count() === vorher + 1, 'eine Position im LV');
const zeile = a.locator('.lvt-zeile[data-id]', { hasText: kurz }).first();
ok(await zeile.count() === 1 && (await zeile.innerText()).includes(ep.replace(/\s*€/, '')), `„${kurz}“ mit dem Preis des Angebots (${ep})`);
// anderes Angebot: Mittel der Angebote
await kq.locator('.auswahlliste-knopf').nth(2).click();
const mittel = a.getByRole('option', { name: 'Mittel der Angebote' });
if (await mittel.count()) { await mittel.click(); await a.waitForTimeout(200); ok(true, 'Mittel der Angebote wählbar'); } else await a.keyboard.press('Escape');
await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok(await a.locator('.lvt-zeile[data-id]').count() === vorher, 'Rückgängig nimmt die Position wieder heraus');
await a.screenshot({ path: '/tmp/pruef/orca.png' });
ok(!fehler.length, `ohne JS-Fehler ${fehler.join(' | ')}`);
await br.close();
