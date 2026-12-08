// Schalter „Projektnummer verwenden“ (Büro, 08.12.2026): aus heißt ein Projekt überall nur nach seinem Namen – Kopfzeile, Projektwahl, Projektkarte
// (kein Feld „Projektnummer“), Ordnervorschlag ohne Nummer vorn. An: wie bisher „Nummer Name“. Läuft nach f2 (Musterprojekt).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), buero = S.buero[0];
const schalter = async (an) => { await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'buero', art: 'aendern', objektId: buero.id, werte: { projektnummer: an } }] } });
  await a.waitForLoadState('load').catch(() => {}); await a.waitForTimeout(2500); await a.locator('.projektwahl-knopf').waitFor(); };
const nr = String(pr.werte.nummer ?? '');
ok(!!nr && (await a.locator('.projektwahl-knopf').innerText()).includes(nr), `an (Tests): Kopfzeile mit Nummer „${nr}“`);
await schalter(false);
const kopf = await a.locator('.projektwahl-knopf').innerText();
ok(!kopf.includes(nr) && /Musterprojekt/.test(kopf), 'aus: die Seite lädt neu, Kopfzeile nur mit dem Namen – ' + kopf.replace(/\s+/g, ' '));
await a.locator('.projektwahl-knopf').click();
ok(!(await a.getByRole('listbox').last().innerText()).includes(nr), 'Projektwahl ohne Nummer'); await a.keyboard.press('Escape');
await a.goto(B + '/?app=verwaltung&ansicht=projekte'); await a.waitForTimeout(1500);
ok(await a.locator('thead th', { hasText: 'Projektnummer' }).count() === 0 && await a.locator('thead th', { hasText: 'Projektname' }).count() === 1, 'Projektliste: keine Spalte „Projektnummer“');
await a.locator('tbody tr:not([aria-hidden])', { hasText: 'Musterprojekt' }).first().click(); await a.waitForTimeout(600);
ok(await a.locator('.platz-rechts').getByLabel('Projektnummer').count() === 0 && await a.locator('.platz-rechts').getByLabel('Projektname').count() >= 1, 'Projektkarte: kein Feld „Projektnummer“');
await schalter(true);
ok((await a.locator('.projektwahl-knopf').innerText()).includes(nr), 'wieder an: Nummer wieder da');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
