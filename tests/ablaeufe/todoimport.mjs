// To-do-Listen einlesen (Wunsch 18.12.2026): in Post & Vorgänge → Verlauf neben „Export CSV“ der Knopf „Import To-dos …“ – eine Liste
// (hier als Text mit Aufzählung, wie aus Word) mit Projekt-Überschriften wird zu To-dos im Projekt; Erledigtes ist ab Werk abgewählt. Läuft nach f2.mjs
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), nr = String(pr.werte.nummer || '');
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(800);
await a.locator('.platz-links').getByText('Verlauf', { exact: true }).click(); await a.waitForTimeout(800);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
const datei = '/tmp/todoliste.txt';
writeFileSync(datei, `${nr} ${pr.werte.name}\n- Statik anfordern\nliegt beim Prüfer\n- [x] Termin gemacht\n- Zaun klären\n`);
const [wahl] = await Promise.all([a.waitForEvent('filechooser'), leiste.getByRole('button', { name: /Import To-dos/ }).click()]);
await wahl.setFiles(datei);
const d = a.getByRole('dialog', { name: /To-dos einlesen/ }); await d.waitFor();
const t = await d.innerText();
ok(/Statik anfordern/.test(t) && /Termin gemacht/.test(t) && /Zaun klären/.test(t), 'Vorschau: drei To-dos');
ok(await d.locator('tbody input[type=checkbox]:checked').count() === 2, 'Erledigtes ab Werk abgewählt');
await d.getByRole('button', { name: /^Einlesen/ }).click(); await a.waitForTimeout(800);
const neu = (await S()).aufgabe.filter((x) => ['Statik anfordern', 'Termin gemacht', 'Zaun klären'].includes(x.werte.titel));
const statik = neu.find((x) => x.werte.titel === 'Statik anfordern'), zaun = neu.find((x) => x.werte.titel === 'Zaun klären');
ok(neu.length === 2 && statik?.werte.projekt === pr.id, 'To-do im Projekt aus der Überschrift');
ok(/liegt beim Prüfer/.test(String(statik?.werte.notiz ?? '')) && zaun?.werte.projekt === pr.id, 'Absatz außerhalb der Aufzählung: Notiz der To-do davor');
// derselbe Import auch in „Alles offen“, wo die To-dos stehen (Wunsch 19.12.2026)
await a.locator('.platz-links').getByText('Alles offen', { exact: true }).click(); await a.waitForTimeout(800);
ok(await leiste.getByRole('button', { name: /Import To-dos/ }).isVisible(), 'Import To-dos auch in „Alles offen“');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
