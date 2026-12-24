// Kataloge: Positionsdatenbank über den Katalog-Kanal einspielen, nachschlagen (Baum, Suche, Blättern), Gebäudekennwerte und Kostenrahmen
import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// Einspielen über Verwaltung → Updates
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Updates', exact: true }).click();
for (const titel of ['Positionsdatenbank', 'Gebäudekennwerte (NHK 2010)', 'Baupreisindex']) {
  const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: titel, exact: true }) });
  const t0 = Date.now();
  await kasten.getByRole('button', { name: 'Einspielen' }).click();
  const d = a.getByRole('dialog'); await d.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 120000 });
  await d.getByRole('button', { name: 'Übernehmen' }).click();
  await d.waitFor({ state: 'detached', timeout: 120000 });
  console.log(`     ${titel}: eingespielt in ${Date.now() - t0} ms`);
}
// Nachschlagen
await zu(a, 'Kataloge'); await a.getByRole('tab', { name: 'Positionen', exact: true }).click();
// wie viele es sein müssen, sagt der Katalog-Kanal selbst (Beschreibung der Positionsdatenbank) – keine feste Zahl, der Katalog wächst
const erwartet = Number(/^(\d+) Leistungspositionen/.exec((await (await fetch('http://127.0.0.1:8094/index.json')).json()).kataloge.find((k) => k.id === 'positionen').beschreibung)[1]).toLocaleString('de-DE');
await a.getByText(new RegExp(`${erwartet.replace('.', '\\.')} Positionen`)).waitFor({ timeout: 30000 });
ok(true, `Positionen: alle ${erwartet} da, ohne sie aufs Gerät zu laden`);
const Z = 'tbody tr:not([aria-hidden])';
ok(await a.locator(Z).count() > 10, 'Tabelle zeigt die ersten Positionen');
let t0 = Date.now(); await a.getByRole('combobox', { name: 'Suchen' }).fill('kalksandstein 17,5');
await a.waitForFunction((alle) => /^\d[\d.]* Positionen?$/.test(document.querySelector('.zaehler')?.textContent ?? '') && !(document.querySelector('.zaehler')?.textContent ?? '').startsWith(alle), erwartet);
console.log(`     Suche „kalksandstein 17,5“: ${await a.locator('.zaehler').innerText()} in ${Date.now() - t0} ms`);
ok(Number((await a.locator('.zaehler').innerText()).split(' ')[0].replace('.', '')) > 0, 'Suche nach Wortanfängen findet Positionen');
ok(await a.locator(`${Z} mark`).count() > 0 && /kalksandstein/i.test(await a.locator(`${Z} mark`).first().innerText()), 'Suchwörter in der Bezeichnung markiert (wie bisher)');
await a.getByRole('combobox', { name: 'Suchen' }).press('Enter');
await a.getByRole('combobox', { name: 'Suchen' }).fill('012.02');
await a.locator(Z).first().filter({ hasText: '012.02' }).waitFor({ timeout: 15000 }).catch(() => {});
ok((await a.locator(Z).first().innerText()).includes('012.02'), 'Suche nach Nummer');
await a.getByRole('combobox', { name: 'Suchen' }).fill('');
await a.getByText(`${erwartet} Positionen`).waitFor();
// Suchfeld wie in jeder Liste (08.12.2026, „wie bei den Adressen“): Getipptes schlägt Äste der Gliederung vor, ein Klick führt hinein
await a.getByRole('combobox', { name: 'Suchen' }).fill('Mauerarb'); await a.waitForTimeout(500);
{ const v = a.getByRole('listbox', { name: 'Vorschläge' }); const t = await v.innerText().catch(() => '');
  ok(/Kataloge/i.test(t) && /Mauerarbeiten/.test(t) && /\d/.test(t), 'Vorschläge: Äste der Kataloge mit Zahl – ' + t.replace(/\s+/g, ' ').slice(0, 120));
  await v.getByRole('option', { name: /Mauerarbeiten/ }).first().click(); await a.waitForTimeout(900);
  ok(await a.getByRole('combobox', { name: 'Suchen' }).inputValue() === '' && await a.locator('[role=treeitem][aria-selected=true]', { hasText: 'Mauerarbeiten' }).count() === 1 && !(await a.locator('.zaehler').innerText()).startsWith(erwartet), 'Klick auf den Vorschlag wählt den Ast: ' + await a.locator('.zaehler').innerText());
  await a.getByRole('treeitem', { name: /^Alle Kataloge/ }).click(); await a.getByText(`${erwartet} Positionen`).waitFor(); }
await a.locator('.platz-mitte').click({ position: { x: 5, y: 5 } }).catch(() => {});
// wie bisher alle Kataloge in einer Liste: links „Kataloge“ mit „Alle Kataloge“; Filter wie in jeder Liste (Filterzeile, Enter → Kasten links)
ok(await a.getByRole('treeitem', { name: /^Alle Kataloge/ }).count() === 1 && /Baupreisindex \d/.test(await a.locator('.preise-links').innerText()), 'links „Alle Kataloge“, darunter der Stand der Preise');
{ const vorher = await a.locator('.zaehler').innerText();
  await a.getByLabel('Einheit filtern', { exact: true }).fill('St'); await a.waitForTimeout(1200);
  const z1 = await a.locator('.zaehler').innerText();
  ok(z1 !== vorher && (await a.locator(Z).allInnerTexts()).slice(0, 5).every((t) => /\bSt\b/.test(t)), `Filterzeile: Einheit „St“ (${z1})`);
  await a.getByLabel('Einheit filtern', { exact: true }).press('Enter'); await a.waitForTimeout(800);
  ok(await a.locator('.filterkasten').count() === 1 && await a.locator('.zaehler').innerText() === z1, 'Enter: fester Filter links als Kasten');
  await a.locator('.filterkasten .filterwert-text').first().click(); await a.waitForTimeout(1200);
  ok(await a.locator('.zaehler').innerText() !== z1 && (await a.locator(Z).allInnerTexts()).slice(0, 5).every((t) => !/\tSt\t/.test(t)), 'Klick: NICHT – alle außer St: ' + await a.locator('.zaehler').innerText() + ' / ' + z1 + ' / ' + JSON.stringify((await a.locator(Z).allInnerTexts()).slice(0, 2)) + ' / ' + await a.locator('.filterkaesten').innerText());
  await a.locator('.filterkasten .filter-x').first().click(); await a.waitForTimeout(1200);
  ok(await a.locator('.zaehler').innerText() === vorher, 'Filter weg: wieder alle'); }
// Baum: Sammlung → Leistungsbereich
await a.getByRole('treeitem', { name: /^Positionsdatenbank/ }).click();
await a.waitForTimeout(800);
ok(!(await a.locator('.zaehler').innerText()).startsWith(erwartet), `Baum: Katalog „Positionsdatenbank“ (${await a.locator('.zaehler').innerText()})`);
// Blättern: ans Ende rollen holt die nächste Seite
const hoehe = () => a.locator('.tabelle-rollen').first().evaluate((el) => el.scrollHeight);
const vorher = await hoehe();
await a.locator('.tabelle-rollen').first().evaluate((el) => { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); });
await a.waitForFunction((v) => document.querySelector('.tabelle-rollen').scrollHeight > v, vorher, { timeout: 10000 }).catch(() => {});
const nachher = await hoehe();
ok(nachher > vorher, 'Rollen ans Ende lädt die nächste Seite');
await a.locator(Z).first().click();
await a.locator('.karte .pos-lang').first().waitFor();
ok(await a.locator('.karte .pos-preise > div').count() === 3, 'Klick zeigt die Position rechts wie bisher: Preise tief · mittel · hoch, Langtext');
await a.screenshot({ path: '/tmp/pruef/positionen.png' });
// Verrechnungslöhne des Büros (Entscheidung 05.12.2026): Lohn je Gewerk eintragen – die Katalogpreise rechnen damit
{ const k = a.locator('.karte .pos-tabelle'); const lohnZeile = k.locator('tr', { hasText: 'Verrechnungslohn' });
  for (let i = 1; i < 25 && !(await lohnZeile.count()); i++) { await a.locator(Z).nth(i).click(); await a.waitForTimeout(250); }   // eine Position mit Zeitansatz
  if (await lohnZeile.count()) {
    const gewerk = (await lohnZeile.locator('td').first().innerText()).replace('Verrechnungslohn ', '').trim();
    const mittel = async () => Number((await a.locator('.karte .pos-preise .mittel b').innerText()).replace(/[^\d,]/g, '').replace(',', '.'));
    const vorher = await mittel();
    await a.getByRole('button', { name: 'Verrechnungslöhne …' }).click();
    const d = a.getByRole('dialog', { name: 'Verrechnungslöhne' }); await d.getByLabel(`Verrechnungslohn ${gewerk}`).waitFor();
    ok(await d.locator('tbody tr').count() >= 1, `je Gewerk der Lohn des Katalogs: ${await d.locator('tbody tr').count()} Gewerke`);
    await d.getByLabel(`Verrechnungslohn ${gewerk}`).fill('150'); await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(800);
    ok(await mittel() > vorher && /Büro/.test(await lohnZeile.innerText()), `mit 150 €/h für ${gewerk}: ${vorher} → ${await mittel()} €`);
    await a.getByRole('button', { name: 'Verrechnungslöhne …' }).click();
    await d.getByLabel(`Verrechnungslohn ${gewerk}`).fill(''); await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(800);
    ok(await mittel() === vorher, 'leer: wieder der Lohn des Katalogs');
  } else ok(false, 'Position ohne Kalkulation – Verrechnungslohn nicht prüfbar'); }
// Mehrfachauswahl wie bisher: Haken, Leiste „＋ In den Korb“ / „Aus dem Korb“
{ const h = a.locator(`${Z} .auswahl-haken`);
  await h.nth(1).check(); await h.nth(2).check();
  const leiste = a.getByRole('toolbar', { name: 'Auswahl' });
  await leiste.getByRole('button', { name: '＋ In den Korb' }).click();
  await a.getByRole('list', { name: 'Positionen im Korb' }).locator('li').nth(1).waitFor();
  ok(await a.getByRole('list', { name: 'Positionen im Korb' }).locator('li').count() === 2, 'zwei gewählt → „＋ In den Korb“ legt beide hinein');
  await leiste.getByRole('button', { name: 'Aus dem Korb' }).click();
  await a.getByText('Der Korb ist leer.', { exact: false }).waitFor();
  ok(true, '„Aus dem Korb“ nimmt sie wieder heraus');
  await a.keyboard.press('Escape'); }
// Gebäudekennwerte
await a.getByRole('tab', { name: 'Gebäudekennwerte', exact: true }).click();
await a.getByText(/77 Gebäudekennwerte/).waitFor();
ok(true, 'Gebäudekennwerte: 77 Einträge');
// Kopf und Filterzeile bleiben beim Rollen zusammen oben stehen – auch bei zweizeiliger Überschrift (der ganze Tabellenkopf steht)
{ const r = a.locator('.tabelle-rollen:visible').first(); await r.evaluate((el) => { el.scrollTop = 400; }); await a.waitForTimeout(200);
  const lage = await r.evaluate((el) => { const k = el.querySelector('thead tr:not(.filterzeile) th:not([rowspan])'), f = el.querySelector('.filterzeile th'); return [Math.round(k.getBoundingClientRect().top - el.getBoundingClientRect().top), Math.round(f.getBoundingClientRect().top - k.getBoundingClientRect().bottom)]; });
    ok(lage[0] <= 1 && Math.abs(lage[1]) <= 2, `beim Rollen: Kopfzeile oben (${lage[0]}), Filterzeile direkt darunter (${lage[1]})`); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
