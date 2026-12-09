// Suche der Ausschreibung links oben: „dieses LV · Projekt · alle Projekte“, Treffer bei Positionen und Firmen; der LV-Baum blendet aus
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
const suche = a.getByLabel('Suchen in der Ausschreibung');
ok(await suche.isVisible(), 'Suchfeld links oben');
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(400);
ok(await suche.isVisible(), 'auch in Versand & Rücklauf dieselbe Suche');
await a.getByRole('radiogroup', { name: 'Suchen in' }).getByRole('radio', { name: 'Projekt', exact: true }).click();
await suche.fill('Decken'); await a.waitForTimeout(300);
const t = a.getByRole('list', { name: 'Treffer' });
ok(/Malerarbeiten/.test(await t.innerText()) && /Decken/.test(await t.innerText()), 'Treffer im Projekt: LV Malerarbeiten mit „Decken“');
await suche.fill('Kunz'); await a.waitForTimeout(300);
ok(/Maler Kunz/.test(await t.innerText()) && /Angebot/.test(await t.innerText()), 'Firma als Treffer (Angebot)');
await suche.fill('Decken'); await a.waitForTimeout(200);
await t.getByRole('listitem').filter({ hasText: 'Malerarbeiten' }).first().click(); await a.waitForTimeout(700);
const n = await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count(), z = await a.locator('.lvt-zeilen').innerText();
ok(/Decken stre/.test(z) && !/Wände stre/.test(z), `Klick öffnet das LV, der Baum zeigt nur die Treffer (${n} Zeilen)`);
// Fundstellen (Wunsch 09.12.2026): alle Stellen im Inhalt hervorgehoben, Zähler n / m, ▼ und Enter springen weiter
{ const zahl = a.locator('.fundstellen-zahl'); const m = /(\d+) \/ (\d+)/.exec(await zahl.innerText()) ?? [];
  const hl = await a.evaluate(() => CSS.highlights.get('fundstelle')?.size ?? 0);
  ok(Number(m[2]) >= 1 && Number(m[1]) === 1 && hl === Number(m[2]), `Fundstellen hervorgehoben: ${await zahl.innerText()} (${hl} markiert)`);
  await a.getByRole('button', { name: 'Nächste Fundstelle' }).click(); await a.waitForTimeout(100);
  const zwei = await zahl.innerText(); ok(Number(m[2]) === 1 ? /^1 \//.test(zwei) : /^2 \//.test(zwei), '▼ springt weiter: ' + zwei);
  await suche.press('Shift+Enter'); await a.waitForTimeout(100);
  ok(/^1 \//.test(await zahl.innerText()), 'Umschalt+Enter springt zurück: ' + await zahl.innerText());
  ok(await a.evaluate(() => CSS.highlights.get('fundstelle-aktiv')?.size ?? 0) === 1, 'die aktuelle Fundstelle ist eigens markiert'); }
await suche.fill(''); await a.waitForTimeout(300);
ok(await a.evaluate(() => CSS.highlights.get('fundstelle')?.size ?? 0) === 0 && !(await a.locator('.fundstellen').count()), 'leere Suche: keine Markierung, kein Zähler');
ok(/Wände stre/.test(await a.locator('.lvt-zeilen').innerText()), 'leere Suche: wieder alles');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
