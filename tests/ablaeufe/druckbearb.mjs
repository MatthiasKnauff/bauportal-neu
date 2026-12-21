// In der Druckvorschau bearbeiten wie bisher (ava-werkzeuge.js, PV-A1 B1): ein Wert aus den Daten öffnet nur dieses Feld – gespeichert,
// wo er herkommt (LV, Projekt); eine Position öffnet ihre Eigenschaften; „✎ Bearbeitbares zeigen“ (gemerkt); Esc schließt nur das oberste Fenster.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const lvDrucken = async (s, prName, lvName) => {   // LV-Druckvorschau wie im Bauportal: Projekt, App, LV wählen, Drucken → LV drucken
  await s.goto(B); await s.locator('.projektwahl-knopf').waitFor();
  await s.locator('.projektwahl-knopf').click(); await s.getByRole('option', { name: prName }).first().click();
  await s.goto(B + '/?app=ava'); await s.locator('.ansicht-kopf .kopf-lv .auswahlliste-knopf').waitFor();
  await s.locator('.ansicht-kopf .kopf-lv .auswahlliste-knopf').click(); await s.getByRole('listbox', { name: 'Leistungsverzeichnis' }).getByRole('option', { name: lvName }).click(); await s.waitForTimeout(400);
  await s.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await s.locator('.kontextmenue button', { hasText: 'LV drucken' }).click();
};
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = S.projekt.find((x) => !x.geloescht), lv = crypto.randomUUID(), pos = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: pr.id, nummer: '08', name: 'Druckprobe' } },
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv_position', art: 'anlegen', objektId: pos, werte: { projekt: pr.id, lv, oz: '01.0010', art: 'normal', kurztext: 'Probeposition', menge: 2, einheit: 'Stk' } }] } });
await lvDrucken(a, pr.werte.name, /Druckprobe/);
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor({ timeout: 15000 }); await a.waitForTimeout(800);
ok(await d.getByRole('radio', { name: 'Ansehen' }).count() === 0 && await d.getByRole('radio', { name: 'Skizzieren' }).count() === 0, 'LV: kein Skizzieren in der Druckvorschau – ohne Wahl auch keine Zeile „Ansicht“ (12.12.2026) (entsteht aus den Daten, 09.12.2026)');
const wert = (k) => d.locator(`[data-wert="${k}"]`).first();
ok(await wert('name').count() === 1 && await wert('projekt.name').count() === 1, 'Werte aus LV und Projekt sind anklickbar');
// LV-Wert (Mock „Drucklayout direkt bearbeiten“, entschieden): rechts nur dieses Feld mit ◀ vorige · Feld n von N · nächste ▶, im LV gespeichert
await wert('name').click(); await a.waitForTimeout(300);
const r0 = d.locator('.druck-wert'); await r0.waitFor();
ok(/Feld \d+ von \d+/.test(await r0.innerText()) && /gilt nur für dieses/.test(await r0.innerText()), 'rechts: Feld n von N, gilt nur für dieses LV');
ok(await r0.locator('.karte input, .karte textarea').count() <= 2, 'nur dieses Feld rechts');
await r0.locator('.karte input').first().fill('Druckprobe neu'); await r0.locator('.karte input').first().press('Tab'); await a.waitForTimeout(600);
ok(/Druckprobe neu/.test(await wert('name').innerText()), 'geändert – die Vorschau zeigt den neuen Wert');
// nächste ▶ geht in der Reihenfolge des Ausdrucks weiter
{ const vor = await r0.innerText(); await r0.getByRole('button', { name: 'nächste ▶' }).click(); await a.waitForTimeout(300); ok((await r0.innerText()) !== vor, 'nächste ▶: das nächste Feld'); }
// leerer Wert (wie bisher anklickbar): Abgabe bis
await d.locator('[data-wert="abgabe"]').first().click(); await a.waitForTimeout(300);
ok(/abgabe/i.test(await r0.innerText()), 'leerer Wert anklickbar – sein Feld steht rechts');
// Projekt-Wert: im Projekt
await wert('projekt.name').click(); await a.waitForTimeout(300);
ok(/gilt für das Projekt/.test(await r0.innerText()), 'Projektwert: Feld des Projekts');
// Esc: zurück zu den Einstellungen, die Druckvorschau bleibt
await r0.locator('.karte input').first().focus(); await a.keyboard.press('Escape'); await a.waitForTimeout(300);
ok(await d.locator('.druck-wert').count() === 0 && await d.isVisible(), 'Esc: zurück, die Druckvorschau bleibt');
// An Ort und Stelle bearbeiten (Wunsch 21.12.2026): Klick auf Kurztext, Menge, Einheit, Langtext → Eingabe genau darüber, Enter übernimmt
const zeile = d.locator(`[data-ziel="lv_position:${pos}"]`).first();
await zeile.locator('[data-feld="kurztext"]').click(); await a.waitForTimeout(450);
const ein = a.locator('.druck-inline');
ok(await ein.count() === 1 && await ein.inputValue() === 'Probeposition', 'Klick auf den Kurztext: Eingabe an Ort und Stelle mit dem Wert');
{ const r1 = await zeile.locator('[data-feld="kurztext"]').boundingBox(), r2 = await ein.boundingBox(); ok(Math.abs(r1.x - r2.x) < 4 && Math.abs(r1.y - r2.y) < 4, 'die Eingabe liegt genau über dem Text'); }
await ein.fill('Probeposition geändert'); await ein.press('Enter'); await a.waitForTimeout(900);
ok(await ein.count() === 0 && /Probeposition geändert/.test(await zeile.innerText()), 'Enter übernimmt – die Vorschau zeigt den neuen Kurztext');
await zeile.locator('[data-feld="menge"]').click(); await a.waitForTimeout(450);
await ein.fill('3,5'); await ein.press('Enter'); await a.waitForTimeout(900);
ok(/3,5/.test(await zeile.locator('[data-feld="menge"]').innerText()), 'Menge an Ort und Stelle: 3,5');
await zeile.locator('[data-feld="einheit"]').click(); await a.waitForTimeout(450);
await ein.fill('m²'); await ein.press('Escape'); await a.waitForTimeout(500);
ok(/St/.test(await zeile.locator('[data-feld="einheit"]').innerText()), 'Esc verwirft');
ok(await a.getByRole('dialog', { name: /Eigenschaften/ }).count() === 0, 'ein Klick öffnet kein Positionsfenster');
// Position: ihre Eigenschaften – nur mit Doppelklick
await zeile.locator('.oz').dblclick();
const f = a.getByRole('dialog', { name: /Eigenschaften/ }); await f.waitFor();
ok(await f.isVisible() && await f.locator('.blaetter-pfeil').count() === 2, 'Position öffnet dasselbe Fenster wie aus der Tabelle (schwebend, mit ↑ ↓)');
ok(await f.evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + 20)?.closest('.schwebefenster') === el; }), '… und liegt über der Druckvorschau');
await f.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
// „Bearbeitbares zeigen“ gibt es nicht mehr (12.12.2026): die Vorschau ist das PDF, Bearbeitbares zeigt sich beim Darüberfahren
ok(await d.getByText('Bearbeitbares zeigen').count() === 0, 'kein „Bearbeitbares zeigen“');
// PDF ohne Kennzeichen
const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: lv } });
ok(r.ok(), 'PDF wie gewohnt');
{ const { writeFileSync } = await import('node:fs'); const { execFileSync } = await import('node:child_process');
  writeFileSync('/tmp/pruef/lv-kopf.pdf', await r.body());
  const seiten = execFileSync('pdftotext', ['-layout', '/tmp/pruef/lv-kopf.pdf', '-']).toString().split('\f');
  const oben = (t) => t.split('\n').find((z) => z.trim()) ?? '';
  ok(/LV 08 Druckprobe neu/.test(oben(seiten[1])) && new RegExp(pr.werte.name).test(oben(seiten[1])), 'Kopfzeile ab Seite 2: links das LV, rechts das Projekt');
  ok(!/LV 08 Druckprobe neu\s+\S/.test(oben(seiten[0])) || !new RegExp(pr.werte.name).test(oben(seiten[0])), 'erste Seite ohne Kopfzeile');
  ok(!/\u0001|\u0002/.test(seiten.join('')), 'im PDF keine Kennzeichen'); }
// Auswahl wie in ORCA (12.12.2026): Teile und Positionen nur für diesen Ausdruck – die Vorschau folgt sofort
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
if (await a.getByRole('dialog', { name: /Druckvorschau/ }).count()) { await a.getByRole('dialog', { name: /Druckvorschau/ }).getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(300); }
await lvDrucken(a, pr.werte.name, /Druckprobe/);
{ const v = a.getByRole('dialog', { name: /Druckvorschau/ }); await v.waitFor({ timeout: 15000 }); await a.waitForTimeout(800);
  const blatt = () => v.locator('.druck-blatt .bogen').first().innerText();
  ok(await v.getByText('Was drucken?').count() === 1 && await v.getByRole('checkbox', { name: 'Deckblatt' }).count() === 1 && await v.getByRole('checkbox', { name: 'Leistungen' }).count() === 1, 'Was drucken?: Deckblatt, Leistungen … als Häkchen (14.12.2026)');
  ok(await v.getByRole('radiogroup', { name: 'Papiergröße' }).count() === 1 && await v.getByRole('radiogroup', { name: 'Ausrichtung' }).count() === 1, 'Papier: Größe und Ausrichtung getrennt');
  await v.screenshot({ path: '/tmp/pruef/druck-kompakt.png' });
  ok(await v.getByText('Vorlagen verwalten …').count() === 0 && await v.locator('.druck-abschnitte').count() === 0, 'ohne „Vorlagen verwalten“ und „Abschnitte“');
  ok(/Angebotsabgabe/.test(await blatt()), 'ab Werk mit Deckblatt');
  await v.getByRole('checkbox', { name: 'Deckblatt' }).click(); await a.waitForTimeout(500);
  ok(!/Angebotsabgabe/.test(await blatt()) && /Angaben zur Ausschreibung/.test(await blatt()), 'Deckblatt ab: verschwindet sofort aus der Vorschau');
  await v.getByRole('checkbox', { name: 'Deckblatt' }).click(); await a.waitForTimeout(500);
  ok(/Angebotsabgabe/.test(await blatt()), 'Deckblatt wieder an');
  // Ansichten & Fotos (17.12.2026): eine Auswahlliste – Fenster und Türen je wie Position / alle / keine und mit Maßen, dazu Fotos; sie bleibt offen
  const aw = v.locator('.auswahlliste-knopf', { hasText: 'Fenster wie Position' });
  ok(await aw.count() === 1 && /Fotos/.test(await aw.innerText()), 'Ansichten & Fotos: ab Werk wie Position, mit Fotos');
  await aw.click(); await a.waitForTimeout(300);
  const liste = a.getByRole('listbox', { name: 'Ansichten & Fotos' });
  ok(await liste.getByRole('option').count() === 9, 'je drei Möglichkeiten für Fenster und Türen, Maße, Fotos');
  await liste.getByRole('option', { name: 'keine' }).first().click(); await a.waitForTimeout(300);
  ok(await liste.isVisible(), 'die Liste bleibt offen');
  await liste.getByRole('checkbox', { name: /Fotos mitdrucken/ }).click(); await a.waitForTimeout(300);
  await a.keyboard.press('Escape'); await a.waitForTimeout(300);
  ok(/Fenster keine/.test(await aw.innerText().catch(() => '')) || /Fenster keine/.test(await v.locator('.auswahlliste-knopf', { hasText: 'Fenster keine' }).innerText()), 'Fenster: keine');
  ok(/ohne Fotos/.test(await v.locator('.auswahlliste-knopf', { hasText: 'Fenster keine' }).innerText()), 'ohne Fotos');
  // gilt nur für diesen Ausdruck: die Einstellung des Büros bleibt
  const vorher = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.druckeinstellung ?? {};
  await v.getByRole('checkbox', { name: /Kurztexte/i }).click(); await a.waitForTimeout(500);
  const nachher = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.druckeinstellung ?? {};
  ok(Object.keys(nachher).length === Object.keys(vorher).length, 'Kurztexte: nur für diesen Ausdruck, keine Einstellung des Büros geändert');
  // mehrfach umschaltbar (12.12.2026: ging genau einmal – der Schalter bekam „ja“ statt an/aus)
  const kurz = v.getByRole('checkbox', { name: /Kurztexte/i });
  ok(await kurz.isChecked(), 'Kurztexte an');
  await kurz.click(); await a.waitForTimeout(300); ok(!(await kurz.isChecked()), 'wieder aus');
  await kurz.click(); await a.waitForTimeout(300); ok(await kurz.isChecked(), 'und wieder an');
  await v.getByRole('button', { name: 'Schließen', exact: true }).click(); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
