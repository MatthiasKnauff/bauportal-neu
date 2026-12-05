// Menüleiste eng (Fehler 05.12.2026): „Finden“ im Bauzeitenplan (hier: Leistungskatalog, dieselbe Filtersuche) öffnete ein winziges Suchfeld – aufgeklappt geht die Suche über die ganze Leiste
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const br = await chromium.launch();
const a = await (await br.newContext({ viewport: { width: 1000, height: 800 } })).newPage();
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click(); await a.waitForTimeout(1200);
if (await a.getByText(/gibt es für .* noch nicht/).count()) {
  await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
  const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Startplan'); await d.getByRole('button', { name: 'Anlegen' }).click();
}
await a.locator('.bzp').waitFor(); await a.waitForTimeout(800);
const s = a.locator('.menueleiste input.suche').first(); await s.click(); await a.waitForTimeout(300);
const w = (await s.boundingBox()).width;
ok(await a.locator('.menueleiste.band-kompakt').count() === 1 && w > 400, `enge Leiste: die Suche geht beim Klick über die Leiste (${Math.round(w)} px)`);
await a.locator('.menueleiste').screenshot({ path: '/tmp/pruef/bzp-suche.png' });
await a.evaluate(() => document.activeElement?.blur?.());
// Druckdialog wie bisher (05.12.2026): Titel, Bänderung, Standard, Drucken, Senden – und „auf N Seiten hoch“
await a.setViewportSize({ width: 1600, height: 950 }); await a.waitForTimeout(400);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Drucken/ }).first().click();
const d = a.getByRole('dialog', { name: 'Bauzeitenplan drucken' }); await d.waitFor();
const kn = await d.locator('.fenster-knoepfe button').allInnerTexts();
ok(['Standard', 'Drucken …', 'Senden …'].every((t) => kn.includes(t)) && await d.getByText('Bänderung').count() === 1 && await d.getByLabel('Titel').count() === 1, 'Druckdialog: ' + kn.join(' | '));
await d.getByRole('button', { name: 'Senden …' }).click(); await a.waitForTimeout(500);
ok(/Bauzeitenplan „Startplan“\.pdf/.test(await a.getByRole('dialog', { name: 'Bauzeitenplan senden' }).innerText()), 'Senden: Mail-Dialog mit dem Plan als Anhang');
await a.screenshot({ path: '/tmp/pruef/bzp-senden.png' });
await br.close();
