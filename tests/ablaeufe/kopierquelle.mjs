// Kopierquelle (wie bisher): rechts ein anderes LV des Projekts, Titel anhaken bringt alles darunter mit, „← Übernehmen“ unter die markierte Zeile – läuft nach ava.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// zwei eigene Positionen (Katalog „Eigene Positionen des Büros“) – für den Katalogbaum unten
for (const [code, kurz, bereich] of [['E-001', 'Innenputz Q2', 'Putz'], ['E-002', 'Innenputz Q3', 'Putz']])
  await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'eigene_position', art: 'anlegen', objektId: crypto.randomUUID(), werte: { code, kurz, bereich, einheit: 'm²' } }] } });
await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(300);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
const zeilen = a.locator('.lvt-lv.offen ~ .lvt-zeilen .lvt-zeile[data-id], .lvt-zeilen .lvt-zeile[data-id]');
const vorher = await a.locator('.lvt-zeile[data-id]').count();
await a.locator('.lvt-zeile', { hasText: 'Wände streichen' }).first().click(); await a.waitForTimeout(200);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Kataloge' }).click();
const kq = a.locator('.kopierquelle'); await kq.waitFor();
ok(/dieses Projekt/.test(await kq.locator('.auswahlliste-knopf').first().innerText()), 'Quelle: dieses Projekt vorgewählt');
await kq.locator('.auswahlliste-knopf').nth(1).click(); await a.getByRole('option', { name: /Malerarbeiten/ }).first().click(); await a.waitForTimeout(300);
const n = await kq.locator('.kq-zeile').count();
ok(n > 1, `Zeilen des anderen LV: ${n}`);
// Preise wie bei ORCA (09.12.2026): das Quell-LV ist vergeben – vorgewählt der Auftrag, die Liste zeigt seine EP (7,50 statt der Schätzung 8,00);
// wählbar auch ein anderes Angebot, das Mittel, die Schätzpreise des LV oder ohne Preise
{ const wahl = kq.locator('.auswahlliste-knopf', { hasText: 'Preise:' }); ok(/Auftrag: Maler Kunz/.test(await wahl.innerText()), 'Preise: der Auftrag ist vorgewählt – ' + (await wahl.innerText()).replace(/\s+/g, ' '));
  const ep = async () => (await kq.locator('.kq-zeile', { hasText: 'Wände streichen' }).first().locator('.kq-ep').innerText()).trim();
  ok(/7,50/.test(await ep()), 'die Liste zeigt den Auftragspreis: ' + await ep());
  await wahl.click(); const opt = await a.getByRole('option').allInnerTexts();
  ok(opt.some((t) => /Mittel der Angebote/.test(t)) && opt.some((t) => /Schätzpreise dieses LV/.test(t)) && opt.some((t) => /ohne Preise/.test(t)) && opt.filter((t) => /·/.test(t)).length >= 3, 'zur Wahl: die Angebote mit Summe, Mittel, Schätzpreise, ohne – ' + opt.length);
  await a.getByRole('option', { name: 'Schätzpreise dieses LV' }).click(); await a.waitForTimeout(300);
  ok(/8,00/.test(await ep()), 'Schätzpreise dieses LV: ' + await ep());
  await kq.locator('.auswahlliste-knopf', { hasText: 'Preise:' }).click(); await a.getByRole('option', { name: /^Auftrag: Maler Kunz/ }).click(); await a.waitForTimeout(300); }
// Doppelklick auf eine Position der Quelle (09.12.2026): ganz im Fenster wie bei den Katalogen – Texte, Menge und EP
{ await kq.locator('.kq-zeile', { hasText: 'Wände streichen' }).first().locator('.kq-text').dblclick(); const dk = a.getByRole('dialog').last(); await dk.waitFor();
  ok(await dk.locator('.pos-karte').count() === 1 && /Wände streichen/.test(await dk.innerText()) && /EP 7,50/.test(await dk.innerText()), 'Doppelklick: die Position ganz im Fenster – ' + (await dk.innerText()).replace(/\s+/g, ' ').slice(0, 120));
  await dk.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(200); }
await kq.locator('.kq-zeile:not(.titel)').nth(2).locator('.kq-text').click();   // ein Klick wählt nur diese Zeile (der Doppelklick oben hatte seine markiert)
const gew = Number((/(\d+) Position/.exec(await kq.locator('.kq-hinweis').innerText()) ?? [])[1]);
ok(gew === 1, `eine Position gewählt: ${gew}`);
await kq.getByRole('button', { name: '← Übernehmen' }).click(); await a.waitForTimeout(600);
const nachher = await a.locator('.lvt-zeile[data-id]').count();
ok(nachher === vorher + 1, `im LV eingefügt: ${vorher} → ${nachher} Zeilen`);
const texte = await a.locator('.lvt-zeile[data-id]').allInnerTexts(), i = texte.findIndex((t) => /Wände streichen/.test(t));
ok(i >= 0 && /Risse/.test(texte[i + 1] ?? '') && /Decken/.test(texte[i + 2] ?? ''), 'Position direkt unter der markierten Zeile eingefügt');
// Quellverweis (Wunsch 09.12.2026): in den Eigenschaften steht, woher die Position kam – Klick öffnet die Quelle im Fenster
{ await a.locator('.lvt-zeile[data-id]').nth(i + 1).locator('.lvt-text').first().dblclick();   // die eingefügte Zeile (Risse schließen)
  await a.waitForTimeout(500);
  const e = a.getByRole('dialog').last(); await e.getByRole('tab', { name: 'Weiteres' }).click(); await a.waitForTimeout(200);
  const v = e.locator('.quellverweis button.verweis'); const t = (await v.innerText()).trim();
  ok(/LV/.test(t) && /Pos\./.test(t), 'Quellverweis nennt LV und Position: ' + t);
  await v.click(); const q = a.getByRole('dialog').last(); await q.locator('.pos-karte').waitFor();
  ok(/Risse/.test(await q.innerText()), 'Klick: die Quelle im Fenster – ' + (await q.innerText()).replace(/\s+/g, ' ').slice(0, 160));
  await q.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(200);
  await a.getByRole('dialog').last().getByRole('button', { name: 'Schließen' }).last().click(); await a.waitForTimeout(300); }
// ein Titel kommt hinter den Titel der markierten Position (Titel und Positionen nicht gemischt)
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
await kq.locator('.kq-zeile.titel').first().locator('input').check(); await kq.getByRole('button', { name: '← Übernehmen' }).click(); await a.waitForTimeout(600);
ok((await a.locator('.lvt-zeile[data-id]').allInnerTexts()).some((t) => /^\s*02\s+Innenwände/.test(t)), 'Titel als 02 hinter dem Titel der markierten Position');
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
ok(await a.locator('.lvt-zeile[data-id]').count() === vorher, 'ein Rückgängig nimmt alles zurück');
// Ziehen: eine Position aus der Kopierquelle auf die untere Hälfte von „Decken streichen“
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
{ const q = kq.locator('.kq-zeile:not(.titel)').first(), z = a.locator('.lvt-zeile', { hasText: 'Decken streichen' }).first();
  const bq = await q.boundingBox(), bz = await z.boundingBox();
  await a.mouse.move(bq.x + 120, bq.y + bq.height / 2); await a.mouse.down(); await a.mouse.move(bq.x + 100, bq.y + 30, { steps: 4 });
  await a.mouse.move(bz.x + 200, bz.y + bz.height * 0.75, { steps: 8 }); await a.waitForTimeout(100);
  ok(await a.locator('.lvt-ziel').count() === 1, 'beim Ziehen: Einfügelinie im LV');
  await a.mouse.up(); await a.waitForTimeout(500); }
{ const t = await a.locator('.lvt-zeile[data-id]').allInnerTexts(), i = t.findIndex((x) => /Decken streichen/.test(x));
  ok(t.length === vorher + 1 && /Wände streichen/.test(t[i + 1] ?? ''), 'gezogen: unter „Decken streichen“ eingefügt'); }
// mehrere ziehen (wie bisher, Wunsch 07.12.2026): Klick und Strg+Klick wählen zwei, Ziehen an einer gewählten nimmt beide mit
{ const q = kq.locator('.kq-zeile:not(.titel)'), n0 = await a.locator('.lvt-zeile[data-id]').count(), z = a.locator('.lvt-zeile', { hasText: 'Decken streichen' }).first();
  await q.nth(0).locator('.kq-text').click(); await q.nth(1).locator('.kq-text').click({ modifiers: ['Control'] });
  ok(/2 Positionen/.test(await kq.locator('.kq-hinweis').innerText()), 'Klick und Strg+Klick: 2 gewählt');
  const bq = await q.nth(1).boundingBox(), bz = await z.boundingBox();
  await a.mouse.move(bq.x + 120, bq.y + bq.height / 2); await a.mouse.down(); await a.mouse.move(bq.x + 100, bq.y + 30, { steps: 4 });
  await a.mouse.move(bz.x + 200, bz.y + bz.height * 0.75, { steps: 8 }); await a.waitForTimeout(100); await a.mouse.up(); await a.waitForTimeout(500);
  ok(await a.locator('.lvt-zeile[data-id]').count() === n0 + 2, `zwei auf einmal gezogen: ${n0} → ${await a.locator('.lvt-zeile[data-id]').count()}`);
  await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
  await a.locator('.lvt-zeile', { hasText: 'Decken streichen' }).first().click(); await a.waitForTimeout(200); }
// Ziehen mit markiertem Text (Fehler 08.12.2026): war in der Liste Text markiert, zog der Browser den Text statt der Position – jetzt zieht
// die Position, und beim Ziehen wird nichts markiert
{ const q = kq.locator('.kq-zeile:not(.titel)').first(), n0 = await a.locator('.lvt-zeile[data-id]').count(), z = a.locator('.lvt-zeile', { hasText: 'Decken streichen' }).first();
  await q.evaluate((el) => getSelection().selectAllChildren(el));
  const bt = await q.locator('.kq-text').boundingBox(), bz = await z.boundingBox();
  await a.mouse.move(bt.x + 20, bt.y + bt.height / 2); await a.mouse.down(); await a.mouse.move(bt.x + 10, bt.y + 30, { steps: 4 });
  await a.mouse.move(bz.x + 200, bz.y + bz.height * 0.75, { steps: 8 }); await a.waitForTimeout(100); await a.mouse.up(); await a.waitForTimeout(500);
  ok(await a.locator('.lvt-zeile[data-id]').count() === n0 + 1 && await a.evaluate(() => String(getSelection())) === '', `mit markiertem Text gezogen: ${n0} → ${await a.locator('.lvt-zeile[data-id]').count()}, nichts markiert`);
  await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
  await a.locator('.lvt-zeile', { hasText: 'Decken streichen' }).first().click(); await a.waitForTimeout(200); }
// ein Katalog als Baum (wie bisher in den Katalogen)
await kq.locator('.auswahlliste-knopf').first().click();
ok(await a.getByPlaceholder('Andere Projekte suchen …').count() === 1, 'Quelle: weitere Projekte über die Suche (oben nur die eigenen aktiven, 14.12.2026)');
await a.getByRole('option', { name: /Eigene Positionen/ }).click();
ok(await kq.getByRole('combobox', { name: /durchsuchen/ }).count() === 1 && await kq.locator('.kb-oft .chip').count() === 0 && await kq.locator('.katalogbaum').count() === 1 && /Quelle:/.test(await kq.locator('.kb-kopf').first().innerText()) && await kq.locator('.kb-kopf').count() === 1, 'Katalog als Baum: Quelle und Suchfeld in einer Zeile, keine ★-Knöpfe');
// Neubau/Altbau und Gewerk stehen in den Spalten (08.12.2026): Filterzeile unter dem Tabellenkopf, Neubau/Altbau ganz hinten als kleine Wahl
ok(await kq.getByRole('radiogroup', { name: 'Neubau oder Altbau' }).count() === 0 && await kq.getByRole('button', { name: 'Neubau oder Altbau' }).count() === 1, 'Neubau/Altbau: klein in der Filterzeile');
{ const kopf = (await kq.locator('.kb-spalten').first().innerText()).replace(/\s+/g, ' ');
  ok(/OZ Kurztext.*Gewerk EH EP N\/A/.test(kopf), 'Tabellenkopf OZ · Kurztext · Gewerk · EH · EP · N/A – ' + kopf);
  const f = kq.getByLabel('Kurztext filtern'); await f.fill('Q3'); await a.waitForTimeout(900);
  const t = await kq.locator('.kb-pos[data-qid]').allInnerTexts();
  ok(t.length >= 1 && t.every((x) => /Q3/.test(x)), 'Filterzeile: Kurztext „Q3“ filtert beim Tippen – ' + t.length + ' Treffer');
  await f.press('Enter'); await a.waitForTimeout(600);
  ok(await kq.locator('.filterkasten').count() === 1 && await f.inputValue() === '', 'Enter: fester Filter als Kasten');
  const ep = kq.getByLabel('EP filtern'); await ep.fill('< 100000'); await a.waitForTimeout(900);
  ok(!fehler.length && await kq.locator('.kb-pos[data-qid]').count() >= 0, 'EP „< 100000“: Zahlenfilter ohne Fehler');
  await ep.fill(''); await kq.locator('.filterkasten > .filter-x').first().click(); await a.waitForTimeout(600); }
ok(!/überall/.test(await kq.locator('.katalogbaum').innerText()), '„Suchen in“ entfällt (Entwurf 08.12.2026)');
// Filterzeile „Gewerk“ sucht in Bereich und Untergruppe (08.12.2026: „000 Baustelleneinrichtung“ ist der Bereich)
{ const g = kq.getByLabel('Gewerk filtern'); await g.fill('Putz'); await a.waitForTimeout(900);
  const n = await kq.locator('.kb-pos[data-qid]').count(); ok(n >= 2, 'Gewerk „Putz“ trifft den Bereich – ' + n + ' Treffer');
  await g.fill('gibtesnicht'); await a.waitForTimeout(900);
  ok(await kq.locator('.kb-pos[data-qid]').count() === 0, 'Gewerk ohne Treffer: leer');
  await g.fill(''); await a.waitForTimeout(700); }
// Kopf flach in einer Zeile und fest: nur die Liste rollt, Suchfeld und Filter bleiben oben (08.12.2026)
{ const kopf = await kq.locator('.kb-kopf').boundingBox(), aussen = kq.locator('.kq-liste');
  const hoch = await kq.locator('.kb-kopf').evaluate((el) => Math.max(...[...el.querySelectorAll('button, input')].map((x) => x.getBoundingClientRect().height)));
  ok(hoch <= 28 && kopf.height <= 96, `Kopf des Katalogs flach: Felder ${Math.round(hoch)} px hoch, Kopf ${Math.round(kopf.height)} px (schmale Seite: drei niedrige Zeilen, breit: eine)`);
  await a.setViewportSize({ width: 2100, height: 900 }); await a.waitForTimeout(300);
  { const b = await kq.locator('.kb-kopf').boundingBox(); ok(b.height <= 34 || b.width < 620, `breite Seite: eine Zeile (${Math.round(b.height)} px bei ${Math.round(b.width)} px Breite)`); }
  await a.setViewportSize({ width: 1600, height: 900 }); await a.waitForTimeout(300);
  ok(await aussen.evaluate((el) => getComputedStyle(el).overflowY === 'hidden' && el.scrollHeight <= el.clientHeight + 1), 'außen rollt nichts – der Kopf kann nicht wegrollen');
  await a.screenshot({ path: '/tmp/pruef/kqflach.png' }); }
// „← Übernehmen“ steht links, gleich hinter der Preiswahl
{ const u = await kq.getByRole('button', { name: '← Übernehmen' }).boundingBox(), l = await kq.locator('.kb-liste').boundingBox();
  ok(u && l && u.x < l.x + l.width / 2, `Übernehmen links (${Math.round(u.x - l.x)} px vom Rand)`); }
// Spalten wählen und ordnen wie in jeder Tabelle (Baustein Spaltenwahl, Rechtsklick auf den Kopf) – 08.12.2026
{ const kopf = kq.locator('.kb-spalten').first(), feld = a.getByRole('dialog', { name: 'Spalten' });
  await kq.getByLabel('Kurztext filtern').fill('Q3'); await a.waitForTimeout(900);
  const zellen = () => kq.locator('.kb-pos[data-qid]').first().locator('> span').count();
  const vorher = await zellen();
  await kopf.click({ button: 'right', position: { x: 60, y: 8 } }); await feld.waitFor();
  ok(await feld.getByLabel('Kurztext').isDisabled(), 'Spaltenfeld: Kurztext bleibt immer');
  await feld.getByLabel('Gewerk').uncheck(); await a.waitForTimeout(200);
  const k1 = (await kopf.innerText()).replace(/\s+/g, ' ');
  ok(!/Gewerk/.test(k1) && await kq.getByLabel('Gewerk filtern').count() === 0 && await zellen() === vorher - 1, 'Gewerk ausgeblendet: Kopf, Filterzeile und Zeilen – ' + k1);
  const bk = await kq.locator('.kb-pos[data-qid] .kb-text').first().boundingBox(); ok(bk.width > 80, `Kurztext nutzt den Platz (${Math.round(bk.width)} px)`);
  await feld.getByRole('button', { name: 'Standard' }).click(); await a.waitForTimeout(200);
  ok(/OZ Kurztext.*Gewerk EH EP N\/A/.test((await kopf.innerText()).replace(/\s+/g, ' ')), '„Standard“ stellt die Spalten wieder her');
  await feld.getByRole('button', { name: 'Spalten schließen' }).click(); await kq.getByLabel('Kurztext filtern').fill(''); await a.waitForTimeout(700); }
// Filterkästen wie in jeder Liste, kompakt: Enter hält das Getippte als „Kurztext enthält …“ fest, „-Wort“ als NICHT; ✕ nimmt den Kasten weg
{ const feld = kq.getByRole('combobox', { name: /durchsuchen/ }), kasten = kq.locator('.filterkasten');
  await feld.fill('Putz'); await feld.press('Enter'); await a.waitForTimeout(700);
  ok(await kasten.count() === 1 && /Kurztext[\s\S]*enthält „Putz“/.test(await kasten.first().innerText()) && await feld.inputValue() === '', 'Enter: Kasten „Kurztext enthält „Putz““ – ' + (await kq.locator('.filtersatz').innerText().catch(() => '')));
  { const b = await kasten.first().boundingBox(); ok(b.height < 34, `kompakt: der Kasten ist eine Zeile hoch (${Math.round(b.height)} px)`); await a.screenshot({ path: '/tmp/pruef/kq.png' }); }
  await feld.fill('-Sockel'); await feld.press('Enter'); await a.waitForTimeout(700);
  ok(await kasten.locator('.filterwert.nicht').count() === 1, '„-Sockel“: als NICHT im selben Kasten');
  await kasten.first().locator('> .filter-x').click(); await a.waitForTimeout(500);
  ok(await kasten.count() === 0 && await kq.locator('.kb-gewerk').count() >= 1, '✕ nimmt den Filter weg, der Baum steht wieder da'); }
{ const gw = kq.locator('.kb-gewerk'); ok(await gw.count() === 1, 'ein Gewerk (Putz)');
  // Suchfeld wie in jeder Liste (08.12.2026): Getipptes schlägt Gewerke vor – und sucht beim Tippen, ohne Enter
  { const feld = kq.getByRole('combobox', { name: /durchsuchen/ }); await feld.fill('Put'); await a.waitForTimeout(700);
    const v = a.getByRole('listbox', { name: 'Vorschläge' }); ok(/Gewerke/i.test(await v.innerText().catch(() => '')), 'Vorschläge: Gewerke – ' + (await v.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 80));
    await feld.fill(''); await a.waitForTimeout(300); }
  if (await gw.count()) { await gw.first().click(); await kq.locator('.kb-pos[data-qid] input').first().waitFor({ timeout: 8000 });
    const pfeil = await gw.first().locator('.klappe').boundingBox(), haken = await kq.locator('.kb-pos[data-qid] input').first().boundingBox();
    ok(haken.x > pfeil.x + pfeil.width / 2, `Positionen eingerückt hinter die Pfeilspitze (${Math.round(pfeil.x)} → ${Math.round(haken.x)})`);
    // Preiswahl (08.12.2026): Katalog tief · mittel · hoch, eigene – „ohne Preise“ zeigt und übernimmt keinen
    { const wahl = kq.locator('.kq-optionen .auswahlliste-knopf'), eps = () => kq.locator('.kb-pos[data-qid] .kb-ep').allInnerTexts();
      const vorher = (await eps()).join('|');
      await wahl.click(); const namen = await a.getByRole('option').allInnerTexts();
      ok(['ohne Preise', 'Katalog tief', 'Katalog mittel', 'Katalog hoch', 'Median eigene', 'Neuester eigener'].every((n) => namen.some((x) => x.trim() === n)), 'Preise: ' + namen.join(' · '));
      await a.getByRole('option', { name: 'ohne Preise' }).click(); await a.waitForTimeout(200);
      ok((await eps()).every((x) => !x.trim()), '„ohne Preise“: keine Preise in der Liste – ' + JSON.stringify(await eps()) + ' ' + await wahl.innerText());
      await wahl.click(); await a.getByRole('option', { name: 'Katalog mittel' }).click(); await a.waitForTimeout(200);
      ok((await eps()).join('|') === vorher, '„Katalog mittel“ wie vorher: ' + vorher); }
    await kq.locator('.kb-pos[data-qid] input').first().check();
    ok(/1 Position/.test(await kq.locator('.kq-hinweis').innerText()), 'angehakt: 1 Position gewählt');
    // wie bisher (07.12.2026): Klick wählt nur diese, Strg+Klick dazu, Doppelklick zeigt die Karte der Position
    const pos = kq.locator('.kb-pos[data-qid]');
    if (await pos.count() >= 2) {
      await a.screenshot({ path: '/tmp/pruef/kq2.png' });
      await pos.nth(1).locator('.kb-text').click(); ok(/1 Position/.test(await kq.locator('.kq-hinweis').innerText()) && await pos.nth(1).evaluate((x) => x.classList.contains('an')), 'Klick wählt nur diese');
      await pos.nth(0).locator('.kb-text').click({ modifiers: ['Control'] }); ok(/2 Positionen/.test(await kq.locator('.kq-hinweis').innerText()), 'Strg+Klick wählt dazu'); }
    await pos.first().locator('.kb-text').dblclick(); const dk = a.getByRole('dialog').last(); await dk.waitFor();
    ok(await dk.locator('.pos-karte').count() === 1, 'Doppelklick: Karte der Position im Fenster');
    await dk.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(200);
    // Drag & Drop aus dem Katalog ins LV (Fehler 07.12.2026: ging nicht)
    { const n0 = await a.locator('.lvt-zeile[data-id]').count(), z = a.locator('.lvt-zeile', { hasText: 'Decken streichen' }).first();
      const bq = await pos.first().boundingBox(), bz = await z.boundingBox();
      await a.mouse.move(bq.x + 150, bq.y + bq.height / 2); await a.mouse.down(); await a.mouse.move(bq.x + 130, bq.y + 30, { steps: 4 });
      await a.mouse.move(bz.x + 200, bz.y + bz.height * 0.75, { steps: 8 }); await a.waitForTimeout(100);
      ok(await a.locator('.lvt-ziel').count() === 1, 'Katalog: beim Ziehen Einfügelinie im LV');
      await a.mouse.up(); await a.waitForTimeout(500);
      ok(await a.locator('.lvt-zeile[data-id]').count() === n0 + 1, `Katalog: Position ins LV gezogen (${n0} → ${await a.locator('.lvt-zeile[data-id]').count()})`);
      await a.keyboard.press('Control+z'); await a.waitForTimeout(400); await a.locator('.lvt-zeile', { hasText: 'Decken streichen' }).first().click(); await a.waitForTimeout(200); } } }
await a.locator('.platz-rechts').getByRole('tab', { name: 'Details' }).click(); ok(await kq.count() === 0, 'Reiter „Details“ zeigt wieder die Zeile');
await a.screenshot({ path: '/tmp/pruef/kopierquelle.png' });
// Reiter rechts wie bisher: Details · Kataloge · Bauteile (ohne Planung, 07.12.2026) · Nachrichten (11.12.2026); Kontextmenü „Aus dem Gebäudemodell …“ öffnet „Bauteile“
{ const r = a.locator('.platz-rechts');
  ok(JSON.stringify(await r.getByRole('tab').allInnerTexts()) === JSON.stringify(['Details', 'Kataloge', 'Bauteile', 'Nachrichten']), 'Reiter rechts: ' + (await r.getByRole('tab').allInnerTexts()).join(' · '));
  await a.locator('.lvt-zeilen .lvt-zeile.titel[data-id]').first().click({ button: 'right' }); await a.waitForTimeout(200);
  const m = a.getByRole('menuitem', { name: 'Aus dem Gebäudemodell …' });
  if (await m.count()) { await m.click(); await a.waitForTimeout(300); ok(await r.getByRole('tab', { name: 'Bauteile' }).getAttribute('aria-selected') === 'true' && await r.getByRole('button', { name: '← Übernehmen' }).count() === 1, 'Kontextmenü „Aus dem Gebäudemodell …“ öffnet den Reiter „Bauteile“'); }
  else { const unter = a.getByRole('menuitem', { name: /Neu/ }); await unter.first().hover(); await a.waitForTimeout(200); ok(false, 'Kontextmenü: ' + (await a.locator('.kontextmenue').innerText()).replace(/\s+/g, ' ')); }
  await a.keyboard.press('Escape');
  }
// rechte Seite zugeklappt (08.12.2026, wie im alten Portal): je Reiter eine Lasche an der Schiene – ein Klick zeigt genau diesen Reiter
{ await a.locator('.platz-rechts').getByRole('button', { name: /^Lösen – blendet/ }).first().click(); await a.waitForTimeout(400);
  const laschen = a.locator('.schiene.rechts .schiene-senk'); const namen = (await laschen.allInnerTexts()).map((x) => x.trim());
  ok(JSON.stringify(namen) === '["Details","Kataloge","Bauteile","Nachrichten"]', 'Schiene rechts: Laschen ' + namen.join(' · '));
  { const r = await laschen.nth(0).boundingBox(); await a.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 4 }); } await a.locator('.platz-rechts.schwebend').waitFor();
  ok(await a.locator('.platz-rechts.schwebend [role=tab][aria-selected=true]').innerText() === 'Details', 'Maus auf die Lasche „Details“: eingeblendet mit diesem Reiter');
  await a.locator('.platz-rechts.schwebend').getByRole('button', { name: 'Anheften' }).first().click(); await a.waitForTimeout(300); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
