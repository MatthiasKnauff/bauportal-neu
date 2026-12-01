// Was ist neu: kommt nach dem Anmelden nur, solange es Ungesehenes gibt; „?“ hat dann keinen Punkt; über das „?“-Menü jederzeit,
// „Zeigen ›“ springt in die App – läuft nach f2.mjs (dort hat mk es schon gesehen)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(1200);
ok(await a.getByRole('dialog', { name: 'Was ist neu' }).count() === 0, 'schon gesehen: kommt nicht wieder von selbst');
ok(await a.locator('.kopf-neu').count() === 0, 'kein Punkt am „?“');
await a.getByRole('button', { name: 'Hilfe und Änderungen' }).click();
await a.getByRole('menuitem', { name: /Was ist neu/ }).click();
const d = a.getByRole('dialog', { name: 'Was ist neu' }); await d.waitFor();
ok(await d.locator('.was-neu-eintrag').count() >= 3 && /Stand 2245440/.test(await d.innerText()), 'je Stand die Einträge');
ok(await d.locator('.was-neu-eintrag.neu').count() === 0, 'nichts mehr als neu markiert');
await d.locator('.was-neu-eintrag', { hasText: 'Bautagebuch durch' }).getByRole('button', { name: 'Zeigen ›' }).click();
await a.locator('.kopf .modulname', { hasText: 'Bautagebuch' }).waitFor();
ok(true, 'Zeigen › öffnet das Bautagebuch');
const sw = a.locator('.scheinwerfer'); await sw.waitFor();
ok(/Bautagebuch durch/.test(await sw.innerText()), 'Rundgang: Scheinwerfer mit dem gewählten Eintrag');
let n = 0; while (await sw.getByRole('button', { name: 'Weiter' }).count() && n < 10) { await sw.getByRole('button', { name: 'Weiter' }).click(); n++; }
ok(n >= 1, `Weiter durch ${n + 1} Schritte`);
await sw.getByRole('button', { name: 'Fertig' }).click();
ok(await a.locator('.scheinwerfer').count() === 0, 'Fertig schließt den Rundgang');
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
