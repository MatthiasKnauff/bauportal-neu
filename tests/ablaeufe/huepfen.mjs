// Nichts springt beim Wechsel der Ansichten (Fehler 10.12.2026): die Suche links oben steht in allen Ansichten der Ausschreibung
// (auch „Nachverfolgen“, das ohne Projekt geht), Kopfzeile und linke Liste stehen beim Umschalten LV ⇄ Fensterliste ⇄ Türliste still. Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const fehler = []; a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const lage = () => a.evaluate(() => { const t = [...document.querySelectorAll('.platz-links *')].find((x) => x.childElementCount === 0 && x.textContent.trim() === 'Kostenberechnung');
  return { liste: t ? Math.round(t.getBoundingClientRect().top) : null, suche: !!document.querySelector('.platz-links input[type=search]') }; });
await a.goto(`${B}/?app=ava&ansicht=lv`); await a.locator('.platz-links input[type=search]').first().waitFor(); await a.waitForTimeout(800);
const start = await lage();
for (const n of ['Fensterliste', 'Türliste', 'Nachverfolgen', 'Versand & Rücklauf', 'Leistungsverzeichnis']) {
  await a.locator('.platz-links').getByText(n, { exact: true }).first().click(); await a.waitForTimeout(900);
  const l = await lage();
  ok(l.suche && l.liste === start.liste, `${n}: Suche links oben da, Liste links steht still (${l.liste} statt ${start.liste})`);
}
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
