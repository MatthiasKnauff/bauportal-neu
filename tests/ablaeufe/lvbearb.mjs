// LV bearbeiten: Baum aus Titeln und Positionen, Zellen bearbeiten, Langtext, neue Zeilen, Nummerieren, Löschen, Sperre nach Vergabe – läuft nach ava.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
const zeilen = a.locator('.lvt-zeilen .lvt-zeile[data-id]');
await zeilen.first().waitFor();
const n0 = await zeilen.count();
console.log('     ' + (await zeilen.allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').slice(0, 50)).join(' | '));
ok(n0 >= 2 && await a.locator('.lvt-zeile.titel').count() >= 0, `LV als Baum: ${n0} Zeilen`);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
// vergeben: in der Menüleiste „Vergabe aufheben“ wie in den anderen Stufen, freischalten am Schloss im Baum (12.12.2026)
if (await a.locator('.lvt-sperre').count()) { ok(await leiste.getByRole('button', { name: 'Vergabe aufheben' }).count() === 1, 'vergeben: „Vergabe aufheben“ in der Menüleiste');
  await a.locator('.lvt-sperre').first().click(); ok(true, 'vergeben: am Schloss freischalten'); }
// neue Position unter der letzten, Kurztext tippen
await zeilen.last().click(); await a.keyboard.press('Insert'); await a.waitForTimeout(400);
await a.keyboard.press('Control+a'); await a.keyboard.type('Wand streichen'); await a.keyboard.press('Tab'); await a.waitForTimeout(200); await a.keyboard.type('42,5'); await a.keyboard.press('Enter'); await a.waitForTimeout(300);

const t = (await zeilen.allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
ok(t.some((x) => /Wand streichen.*42,5/.test(x)), 'neue Position mit Kurztext und Menge: ' + t.find((x) => /Wand/.test(x)));
// Art und Einheit über eine kleine Auswahl in der Zelle (Wunsch 21.12.2026): ▾ in der angeklickten Zelle, Einheit auch frei
const w = zeilen.filter({ hasText: 'Wand streichen' });
await w.locator('[data-spalte="einheit"]').click(); await w.getByRole('button', { name: 'EH wählen' }).click();
await a.getByRole('option', { name: 'm²', exact: true }).click(); await a.waitForTimeout(300);
ok((await w.locator('[data-spalte="einheit"]').innerText()).trim().startsWith('m²'), 'Einheit aus der Auswahl: m²');
await w.locator('[data-spalte="einheit"]').click(); await a.keyboard.press('F2');
await a.getByRole('option', { name: /andere Einheit/ }).click(); await a.getByLabel('Eigene Einheit').fill('Wo'); await a.keyboard.press('Enter'); await a.waitForTimeout(300);
ok((await w.locator('[data-spalte="einheit"]').innerText()).trim().startsWith('Wo'), 'Einheit frei eingetragen: Wo');
await w.locator('[data-spalte="art"]').click(); await w.getByRole('button', { name: 'Art wählen' }).click();
await a.getByRole('option', { name: 'Pauschal', exact: true }).click(); await a.waitForTimeout(300);
ok((await w.locator('[data-spalte="art"]').innerText()).trim().startsWith('P'), 'Art aus der Auswahl: Pauschal (P)');
await w.locator('[data-spalte="art"]').click(); await a.keyboard.press('n'); await a.keyboard.press('Enter'); await a.waitForTimeout(300);
ok((await w.locator('[data-spalte="art"]').innerText()).trim().startsWith('N'), 'Art weiter per Buchstabe tippbar (N)');
// Langtext
await w.locator('.lvt-lang-knopf').click(); await a.locator('.lvt-lang textarea').first().fill('Zweimal deckend'); await a.locator('.lvt-lang textarea').first().blur(); await a.waitForTimeout(200);
ok(await w.locator('.lvt-lang-knopf.an').count() === 1, 'Langtext aufgeklappt und eingetragen');
// Nummerieren und Löschen
await leiste.getByRole('button', { name: 'Nummerieren' }).click(); await a.waitForTimeout(300);
const fen = a.getByRole('dialog');
ok(/^\d+(\.\d+)+$/.test((await fen.locator('.nummerieren-beispiel .oz').innerText()).trim()), 'Nummerieren-Fenster mit Beispiel-OZ');
ok(await fen.locator('.nummerieren-wahl .auswahlliste').count() === 4 && await fen.locator('select').count() === 0, 'vier eigene Auswahlen (Titel / Positionen), keine Systemlisten');
await fen.locator('.nummerieren-feld', { hasText: 'Schrittweite' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: '10', exact: true }).click();
await fen.screenshot({ path: '/tmp/pruef/nummerieren.png' });
await fen.getByRole('button', { name: 'Nummerieren' }).click(); await a.waitForTimeout(300);
ok(await a.getByText(/Ordnungszahl|passen schon/).count() > 0, 'Nummerieren meldet das Ergebnis');
ok(await a.locator('.lvt-ki').count() === 0, 'keine KI im LV (erst einmal raus)');
// Bietertextergänzung nur über das Kontextmenü des Langtexts
const ta = a.locator('.lvt-lang textarea').first();
await ta.click(); await ta.press('End');
await ta.click({ button: 'right' });
await a.getByRole('menuitem', { name: 'Bietertextergänzung einfügen …' }).click();
const bd = a.getByRole('dialog', { name: 'Bietertextergänzung einfügen' });
await bd.getByLabel(/Vorschlag des Büros/).fill('Sto Therm Classic'); await bd.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
ok(/\[\[Bieter: Angebotenes Fabrikat \| Sto Therm Classic\]\]/.test(await ta.inputValue()), 'Kontextmenü: Bietertextergänzung mit Vorschlag eingefügt');
// Checkbox „Pflichtangabe“ (08.12.2026): ab Werk an; aus → freiwilliges Feld [[Bieter?: …]]; mit Vorschlag gesperrt
{ await ta.click({ position: { x: 4, y: 4 } }); await ta.click({ button: 'right', position: { x: 4, y: 4 } });   // Schreibmarke am Anfang – nicht in der Ergänzung von eben
  await a.getByRole('menuitem', { name: 'Bietertextergänzung einfügen …' }).click();
  const hk = bd.getByLabel('Pflichtangabe');
  ok(await hk.isChecked() && await hk.isEnabled(), 'Pflichtangabe: ab Werk an');
  await bd.getByLabel(/Vorschlag des Büros/).fill('X'); await a.waitForTimeout(150);
  ok(await hk.isDisabled(), 'mit Vorschlag: Pflichtangabe gesperrt (der Vorschlag gilt)');
  await bd.getByLabel(/Vorschlag des Büros/).fill(''); await a.waitForTimeout(150);
  ok(await hk.isEnabled() && await hk.isChecked(), 'Vorschlag geleert: Pflichtangabe wieder an – schon beim Tippen');
  // „Entf“ im Fenster gehört dem Feld – die markierte Zeile des LV bleibt (Fehler 08.12.2026)
  { const vorher = await a.locator('.lvt-zeile').count(); await bd.getByLabel(/Was soll die Bieter/).press('Delete'); await a.waitForTimeout(200);
    ok(await a.locator('.lvt-zeile').count() === vorher && !(await a.getByText('Zeile gelöscht').count()), '„Entf“ im Fenster löscht keine Zeile des LV'); }
  await bd.getByLabel(/Was soll die Bieter/).fill('Farbton'); await hk.uncheck();
  await bd.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
  ok(/\[\[Bieter\?: Farbton\]\]/.test(await ta.inputValue()), 'ohne Pflicht: freiwilliges Feld – ' + (await ta.inputValue()).slice(-40));
}

await leiste.getByRole('button', { name: 'Vorbemerkungen' }).click(); await a.waitForTimeout(200);
await a.locator('#lvt-vorbem').fill('Baustelle ist frei zugänglich.'); await a.locator('#lvt-vorbem').blur(); await a.waitForTimeout(300);
await leiste.getByRole('button', { name: 'Vorbemerkungen' }).click(); await leiste.getByRole('button', { name: 'Vorbemerkungen' }).click(); await a.waitForTimeout(200);
ok(await a.locator('#lvt-vorbem').inputValue() === 'Baustelle ist frei zugänglich.', 'Vorbemerkungen gespeichert');
await w.click(); await a.keyboard.press('Delete'); await a.waitForTimeout(300);
ok(await zeilen.filter({ hasText: 'Wand streichen' }).count() === 0, 'Entf löscht');
await leiste.getByRole('button', { name: 'Zurück', exact: true }).click(); await a.waitForTimeout(300);
ok(await zeilen.filter({ hasText: 'Wand streichen' }).count() === 1, 'Rückgängig holt sie wieder');
await zeilen.filter({ hasText: 'Decken streichen' }).click(); await a.waitForTimeout(300);   // eine Position (ein Titel zeigt seine Summen)
ok(await a.locator('.platz-rechts .karte').getByLabel('Kurztext').count() === 1, 'rechts die Karte der markierten Position');
await a.locator('.lvt-kopf .griff').nth(1).dblclick(); await a.waitForTimeout(200);
ok(await a.locator('.lvt-zeilen .lvt-zelle').evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).length) === 0, 'Doppelklick auf eine Trennlinie: nichts abgeschnitten');
// an der OZ ziehen: „Wände streichen“ hinter „Risse schließen“
const von = zeilen.filter({ hasText: 'Wände streichen' }).locator('.lvt-oz'), nachZ = zeilen.filter({ hasText: 'Risse schließen' });
const b1 = await von.boundingBox(), b2 = await nachZ.boundingBox();
await a.mouse.move(b1.x + 10, b1.y + b1.height / 2); await a.mouse.down(); await a.mouse.move(b1.x + 10, b2.y + b2.height * 0.8, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(400);
const nachZiehen = (await zeilen.allInnerTexts()).map((x) => x.replace(/\s+/g, ' '));
ok(nachZiehen.findIndex((x) => /Wände streichen/.test(x)) > nachZiehen.findIndex((x) => /Risse/.test(x)), 'an der OZ gezogen: ' + nachZiehen.find((x) => /Wände/.test(x)));
// Strg+C / Strg+V
const n1 = await zeilen.count();
await zeilen.filter({ hasText: 'Decken streichen' }).click(); await a.keyboard.press('Control+c'); await a.keyboard.press('Control+v'); await a.waitForTimeout(400);
ok(await zeilen.count() === n1 + 1 && await zeilen.filter({ hasText: 'Decken streichen' }).count() === 2, 'Strg+C, Strg+V: Zeile kopiert und darunter eingefügt');
// LV drucken: Vorschau mit Positionen, Titelsumme, Zusammenstellung und Unterschrift
await leiste.getByRole('button', { name: 'Drucken' }).click(); await a.locator('.kontextmenue button', { hasText: 'LV drucken' }).click(); await a.waitForTimeout(800);
const dlg = a.getByRole('dialog');   // die Vorschau liegt in einem abgeschirmten Kasten – getByText sieht hinein
const da = async (t) => (await dlg.getByText(t).count()) > 0;
ok(await da('Wände streichen') && !(await da(/^Summe 01/)) && await da('Zusammenstellung') && await da('Angebotssumme netto') && await da('Erklärung der Bieterin / des Bieters'), 'Drucken wie bisher: Deckblatt, Angebotssumme, Positionen ohne Zwischensummen, Zusammenstellung, Erklärung');
await a.screenshot({ path: '/tmp/pruef/lvdruck.png' });
await a.keyboard.press('Escape'); await a.waitForTimeout(200);
if (await a.getByRole('dialog').count()) await a.getByRole('dialog').getByRole('button', { name: /Schließen|Abbrechen/ }).first().click();
await a.screenshot({ path: '/tmp/pruef/lvbearb.png' });
// Blättern in der Karte der Position („1 von n“) – in der Reihenfolge des Baums
{ await a.keyboard.press('Escape'); const pz = a.locator('.lvt-zeilen .lvt-zeile[data-id]:not(.titel)'); await pz.first().click(); await a.waitForTimeout(300);
  const bl = a.locator('.platz-rechts .karte-blaettern'); const t0 = await bl.innerText().catch(() => '');
{ const lage = await a.evaluate(() => { const b = document.querySelector('.platz-rechts .karte-blaettern'), r = document.querySelector('.platz-rechts .karte-reiter'); return b && r ? b.getBoundingClientRect().top > r.getBoundingClientRect().top : null; });
  if (lage !== null) ok(lage, '„n von m“ steht unter den Reitern – die Reiter springen nicht (12.12.2026)'); }
  await bl.getByRole('button', { name: 'Nächster Eintrag' }).click().catch(() => {}); await a.waitForTimeout(300);
  const t1 = await bl.innerText().catch(() => '');
  ok(/^‹?\s*1 von \d+/.test(t0.trim()) && /2 von/.test(t1) && await a.locator('.lvt-zeile.gewaehlt').count() >= 1, `Blättern in der Karte: ${t0.replace(/\s+/g, ' ')} → ${t1.replace(/\s+/g, ' ')}`); }
// Langtext wandert mit der Auswahl (genau einer offen)
{ const pz = a.locator('.lvt-zeilen .lvt-zeile[data-id]:not(.titel)');
  if (await a.locator('.lvt-lang').count()) { await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Langtexte' }).click(); await a.waitForTimeout(200); }
  await pz.nth(0).click(); await pz.nth(0).locator('.lvt-lang-knopf').click(); await a.waitForTimeout(200);
  const id1 = await pz.nth(1).getAttribute('data-id');
  await pz.nth(1).click(); await a.waitForTimeout(300);
  const bei = await a.evaluate(() => [...document.querySelectorAll('.lvt-lang')].map((l) => { let e = l.previousElementSibling; while (e && !e.matches('.lvt-zeile[data-id]')) e = e.previousElementSibling; return e?.getAttribute('data-id') ?? l.parentElement?.className; }));
  ok(bei.length === 1 && bei[0] === id1, 'Langtext wandert mit der Auswahl: ' + bei.join(',') + ' (erwartet ' + id1 + ')'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
// Ebenen wie in Excel (01.12.2026), hinten im Kopf: „1“ nur oberste Gliederung, „Alle“ alles auf; Alt-Klick auf ▸ klappt den ganzen Ast
{ const n0 = await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count();
  const eb = a.locator('.lvt-kopf .ebenen');
  ok(await eb.getByRole('button', { name: 'Bis Ebene 1 aufklappen' }).count() === 1 && await eb.getByRole('button', { name: /Alle .* aufklappen/ }).count() === 1, 'Ebenen-Knöpfe 1 … Alle im Kopf');
  ok(await a.evaluate(() => { const z = document.querySelector('.lvt-kopf .ebenen').closest('.lvt-zelle'), e = z.querySelector('.ebenen'); return e.getBoundingClientRect().right > z.getBoundingClientRect().right - 30; }), '… hinten in der Kopfzelle');
  await eb.getByRole('button', { name: 'Bis Ebene 1 aufklappen' }).click(); await a.waitForTimeout(200);
  const n1 = await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count();
  ok(await eb.getByRole('button', { name: 'Bis Ebene 1 aufklappen' }).getAttribute('aria-pressed') === 'true', '„1“ ist gewählt');
  await a.locator('.lvt-zeilen .lvt-zeile.titel .klappe').first().click({ modifiers: ['Alt'] }); await a.waitForTimeout(200);
  const n2 = await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count();
  await eb.getByRole('button', { name: /Alle .* aufklappen/ }).click(); await a.waitForTimeout(200);
  ok(n1 < n0 && n2 > n1 && await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count() === n0, `Ebene 1 (${n0} → ${n1}), Alt-Klick öffnet den Ast (${n2}), „Alle“ wieder auf`); }
// Details rechts wie bisher (01.12.2026): Gliederungspunkt mit „＋ Position hier“ und „Umbenennen“, Projekt mit „＋ Neues LV“
{ const t = a.locator('.lvt-zeilen .lvt-zeile.titel[data-id]').first(), tid = await t.getAttribute('data-id');
  await t.locator('.lvt-zelle').nth(2).click(); await a.waitForTimeout(300);
  const d = a.locator('.lv-ueberblick'); const n0 = await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count();
  ok(await d.getByRole('button', { name: '＋ Position hier' }).count() === 1 && await d.getByRole('button', { name: 'Umbenennen' }).count() === 1, 'Gliederungspunkt: „＋ Position hier“ und „Umbenennen“');
  await d.getByRole('button', { name: '＋ Position hier' }).click(); await a.waitForTimeout(300);
  ok(await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count() === n0 + 1 && await a.locator('.lvt-zeilen input, .lvt-zeilen textarea').count() >= 1, '„＋ Position hier“ legt eine Position an, Kurztext gleich zum Tippen');
  await a.keyboard.press('Escape'); await a.keyboard.press('Control+z'); await a.waitForTimeout(300);
  await a.locator(`.lvt-zeile[data-id="${tid}"] .lvt-zelle`).nth(2).click(); await a.waitForTimeout(300);
  await a.locator('.lv-ueberblick').getByRole('button', { name: 'Umbenennen' }).click(); await a.waitForTimeout(200);
  ok(await a.locator(`.lvt-zeile[data-id="${tid}"] :is(input,textarea)`).count() === 1, '„Umbenennen“ öffnet den Kurztext des Gliederungspunkts'); await a.keyboard.press('Escape'); }
// Position rechts wie bisher: Kopf „OZ Kurztext“, nur die Felder der Tabelle und Langtext, „Details bearbeiten …“, Nachtrag als Schalter
{ const z = a.locator('.lvt-zeilen .lvt-zeile[data-id]:not(.titel)').first(); const oz = (await z.locator('.lvt-zelle').first().innerText()).match(/\d[\d.]*/)?.[0] ?? '';
  await z.locator('.lvt-zelle').nth(2).click(); await a.waitForTimeout(300);
  const k = a.locator('.karte').filter({ has: a.getByRole('button', { name: 'Details bearbeiten …' }) });
  // ohne Überschrift (12.12.2026): oben gleich die Reiter Details · Kataloge · Bauteile
  ok(await k.count() === 1 && await k.locator('.karte-kopf').count() === 0 && /^Details/.test(await k.locator('.karte-reiter').innerText()), 'Position rechts: ohne Kopf, oben die Reiter, „Details bearbeiten …“');
  ok(await k.locator('fieldset[data-gruppe="Weiteres"], fieldset[data-gruppe="Druck"]').count() === 0 && await k.getByRole('switch', { name: /Nachtragsposition/ }).count() === 1, '… nur die Felder wie bisher, Nachtrag als Schalter');
  await k.getByRole('button', { name: 'Details bearbeiten …' }).click(); await a.waitForTimeout(300);
  ok(await a.locator('.schwebefenster').count() >= 1, '„Details bearbeiten …“ öffnet das Fenster „Eigenschaften“');
  ok(await a.locator('.platz-rechts').count() === 0, 'solange „Eigenschaften“ offen ist, steht rechts nichts doppelt');
  ok(await a.locator('.schwebefenster-kopf .blaetter-pfeil + .blaetter-pfeil + .hinaus-knopf').count() === 1, 'Loslösen gleich rechts neben ↑ ↓');
  await a.locator('.schwebefenster').getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
  ok(await a.locator('.platz-rechts').count() === 1, 'Fenster zu: rechts wieder da'); }
// Spaltenfilter (09.12.2026): je Spalte ein Feld unter dem Kopf – filtert die Positionen, ihre Titel bleiben als Weg stehen
{ const f = a.locator('.lvt-filterzeile'); const pos = () => a.locator('.lvt-zeilen .lvt-zeile[data-id]:not(.titel)');
  const alle = await a.locator('.lvt-zeile[data-id]').count();
  await f.getByLabel('Bezeichnung filtern').fill('decken'); await a.waitForTimeout(400);
  const t = await a.locator('.lvt-zeile[data-id]').allInnerTexts();
  ok(t.some((x) => /Decken streichen/.test(x)) && !t.some((x) => /Wände streichen/.test(x)) && t.length < alle, `Bezeichnung „decken“: nur Treffer mit ihrem Titel (${t.length} von ${alle})`);
  ok(await a.getByRole('button', { name: 'Filter aufheben' }).count() === 1, 'Hinweis mit „Filter aufheben“');
  await a.getByRole('button', { name: 'Filter aufheben' }).click(); await a.waitForTimeout(300);
  await f.getByLabel('Menge filtern').fill('> 100'); await a.waitForTimeout(400);
  const m = await a.locator('.lvt-zeile[data-id]').allInnerTexts();
  ok(m.some((x) => /Wände streichen/.test(x)) && !m.some((x) => /Decken streichen/.test(x)), 'Menge „> 100“: Zahlenvergleich');
  await a.getByRole('button', { name: 'Filter aufheben' }).click(); await a.waitForTimeout(300);
  ok(await a.locator('.lvt-zeile[data-id]').count() === alle, 'aufgehoben: wieder alle Zeilen'); void pos; }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
