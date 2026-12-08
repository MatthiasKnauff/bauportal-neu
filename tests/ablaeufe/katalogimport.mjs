// Kataloge → Import: eine GAEB-Datei als Katalog des Büros, unter Positionen (alle Kataloge) blättern, neu einlesen ersetzt, löschen
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
// GAEB X84 mit dem Programm selbst schreiben (wie ein Export aus einem anderen AVA-Programm)
const x84 = execFileSync('npx', ['tsx', '-e', `import { gaebSchreiben } from './src/module/ava/gaeb'; const p = [{ oz: '01', art: 'titel', kurztext: 'Mauerarbeiten', langtext: '', menge: null, einheit: '', ep: null }, { oz: '01.0010', art: 'normal', kurztext: 'KS-Mauerwerk 17,5', langtext: 'Kalksandstein', menge: 1, einheit: 'm2', ep: null }, { oz: '02', art: 'titel', kurztext: 'Putz', langtext: '', menge: null, einheit: '', ep: null }, { oz: '02.0010', art: 'normal', kurztext: 'Innenputz Gips', langtext: '', menge: 1, einheit: 'm2', ep: null }]; process.stdout.write(gaebSchreiben({ projekt: 'Muster', name: 'Rohbau', nummer: '1' }, p, '84', (oz) => ({ '01.0010': 62.5, '02.0010': 21 })[oz] ?? null));`], { encoding: 'utf8', cwd: process.env.BP_REPO ?? readFileSync('/tmp/pruef/bp_repo.txt', 'utf8').trim() });
writeFileSync('/tmp/pruef/Muster_Katalog_07-19.X84', x84);
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Updates', exact: true }).click();
{ const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: 'Baupreisindex', exact: true }) });
  await kasten.getByRole('button', { name: 'Einspielen' }).click();
  const d = a.getByRole('dialog'); await d.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 120000 });
  await d.getByRole('button', { name: 'Übernehmen' }).click(); await d.waitFor({ state: 'detached', timeout: 120000 }); }
await zu(a, 'Kataloge'); await a.getByRole('tab', { name: 'Import', exact: true }).click();
const einlesen = async (neu) => {
  const d = a.getByRole('dialog');
  const [w] = await Promise.all([a.waitForEvent('filechooser'), d.getByRole('button', { name: 'Datei wählen …' }).click()]); await w.setFiles('/tmp/pruef/Muster_Katalog_07-19.X84');
  if (neu) ok(await d.getByLabel('Name des Katalogs').inputValue() === 'Muster Katalog 07-19', 'Name aus dem Dateinamen vorgeschlagen');
  if (neu) { await d.getByLabel('Name des Katalogs').fill('Musterkatalog'); }
  await d.getByRole('button', { name: 'Einlesen' }).click(); await d.waitFor({ state: 'detached' });
};
await a.getByRole('button', { name: 'Katalog einlesen …' }).click();
await einlesen(true);
await a.getByText(/2 Positionen in „Musterkatalog“ eingelesen/).waitFor();
const Z = '.platz-mitte tbody tr:not([aria-hidden])';
await a.locator(Z, { hasText: 'Musterkatalog' }).click();
ok(/GAEB Muster_Katalog_07-19\.X84/.test(await a.locator(Z).first().innerText()) && /2019-07/.test(await a.locator(Z).first().innerText()), 'Eintrag mit Herkunft und Preisstand aus dem Dateinamen: ' + (await a.locator(Z).first().innerText()).replace(/\s+/g, ' '));
await a.getByRole('button', { name: 'Neu einlesen …' }).click();
await einlesen(false);
await a.getByText(/der bisherige Stand ist ersetzt/).waitFor();
ok(await a.locator(Z).count() === 1, 'neu einlesen ersetzt (kein zweiter Katalog)');
await a.getByRole('tab', { name: 'Positionen', exact: true }).click();   // wie bisher alle Kataloge in einer Liste – links der Katalog
await a.getByRole('treeitem', { name: /Musterkatalog/ }).first().click();
await a.getByText(/^2 Positionen$/).waitFor();
ok(await a.getByRole('treeitem', { name: /Musterkatalog/ }).count() === 1, 'Baum: Katalog → Leistungsbereich');
await a.locator('tbody tr:not([aria-hidden])', { hasText: 'KS-Mauerwerk' }).click();
// Preisstand 2019-07: die Karte zeigt den Preis heute (Baupreisindex und Regionalfaktor stehen links unter „Preise“)
const mittel = /mittel\s*([\d.]+,\d{2})/.exec(await a.locator('.platz-rechts').innerText())?.[1];
const wert = mittel ? Number(mittel.replace(/\./g, '').replace(',', '.')) : 0;
ok(wert > 62.5 && /Baupreisindex/.test(await a.locator('.preise-links').innerText()), `Preisstand 2019-07: Karte rechnet 62,50 € auf heute um (${mittel})`);
// Spalten Tief · Mittel · Hoch (08.12.2026) – in der Standardbreite ohne Rollen zu sehen; Doppelklick öffnet die Position als Fenster
{ const k = await a.locator('thead th').evaluateAll((l) => l.map((x) => [x.textContent.trim(), Math.round(x.getBoundingClientRect().right)]).filter((x) => /^(Tief|Mittel|Hoch)/.test(x[0])));
  const rand = await a.locator('.platz-mitte').first().evaluate((x) => Math.round(x.getBoundingClientRect().right)).catch(() => 1e9);
  ok(k.length === 3 && k.every((x) => x[1] <= rand), 'Spalten Tief, Mittel, Hoch sichtbar: ' + JSON.stringify(k) + ' Rand ' + rand); }
// die Preise stehen ganz da (nicht „1.2…“): schmale Zahlenspalten werden nicht mit zusammengeschoben
{ const eng = await a.locator('tbody tr:not([aria-hidden]) td .zahl').evaluateAll((l) => l.filter((x) => { const z = x.closest('td'); return z.scrollWidth > z.clientWidth + 1; }).length);
  ok(eng === 0, 'kein Preis abgeschnitten (' + eng + ')'); }
await a.locator('tbody tr:not([aria-hidden])', { hasText: 'KS-Mauerwerk' }).dblclick();
{ const f = a.locator('.schwebefenster'); await f.waitFor(); ok(/mittel/.test(await f.innerText()) && /KS-Mauerwerk/.test(await f.innerText()), 'Doppelklick: die Position als Fenster');
  await f.getByRole('button', { name: /schließen/i }).first().click(); ok(await f.count() === 0, 'Fenster wieder zu'); }
{ const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: 'Excel', exact: true }).click()]);
  ok(/^Positionen \d{4}-\d\d-\d\d\.xlsx$/.test(dl.suggestedFilename()), 'Excel: alle gezeigten Positionen – ' + dl.suggestedFilename()); }
await a.getByRole('tab', { name: 'Import', exact: true }).click();
await a.locator(Z, { hasText: 'Musterkatalog' }).click();
await a.getByRole('button', { name: 'Katalog löschen …' }).click();
await a.getByRole('dialog', { name: 'Katalog löschen?' }).getByRole('button', { name: 'Löschen' }).click();
await a.getByText(/ist gelöscht/).waitFor();
await a.getByRole('tab', { name: 'Positionen', exact: true }).click(); await a.waitForTimeout(800);
ok(await a.getByRole('treeitem', { name: /Musterkatalog/ }).count() === 0, 'Löschen nimmt die Positionen mit');
await a.screenshot({ path: '/tmp/pruef/katalogimport.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
