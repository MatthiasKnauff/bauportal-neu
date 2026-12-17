// LV-Tabelle (16.12.2026, Prüfprotokoll): mehrere Zeilen mit Strg/Umschalt markieren, zusammen löschen (ein Rückgängig);
// mit gehaltener Strg-Taste ziehen kopiert statt verschiebt. Läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(400);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(600); }
const zeilen = a.locator('.lvt-zeilen .lvt-zeile[data-id]');
const oz = async () => (await a.locator('.lvt-zeilen .lvt-zeile[data-id] .lvt-oz').allInnerTexts()).map((x) => x.trim());
const vorher = await oz(); console.log('     Zeilen:', vorher.join(' '));
const pos = (i) => zeilen.nth(i).locator('.lvt-zelle').nth(2);
// Strg+Klick: zwei markiert
await pos(1).click(); await pos(2).click({ modifiers: ['Control'] }); await a.waitForTimeout(200);
ok(await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').count() === 2, `Strg+Klick: zwei markiert (${await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').count()})`);
// Umschalt+Klick: von … bis
await pos(1).click(); await pos(3).click({ modifiers: ['Shift'] }); await a.waitForTimeout(200);
ok(await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').count() === 3, `Umschalt+Klick: drei markiert (${await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').count()})`);
// Strg + Ziehen: Zeile 1 unter die letzte kopieren
await pos(1).click(); await a.waitForTimeout(100);
const q = await pos(1).boundingBox(), z = await pos(vorher.length - 1).boundingBox();
await a.mouse.move(q.x + 20, q.y + q.height / 2); await a.mouse.down(); await a.keyboard.down('Control');
await a.mouse.move(q.x + 20, q.y + q.height / 2 + 20, { steps: 4 }); await a.mouse.move(z.x + 20, z.y + z.height * 0.8, { steps: 10 }); await a.waitForTimeout(200);
await a.mouse.up(); await a.keyboard.up('Control'); await a.waitForTimeout(600);
const nachher = await oz(); console.log('     nach Strg+Ziehen:', nachher.join(' '));
ok(nachher.length === vorher.length + 1, `Strg+Ziehen kopiert (${vorher.length} → ${nachher.length} Zeilen)`);
await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok((await oz()).length === vorher.length, 'Rückgängig nimmt die Kopie zurück');
// Strg schon vor dem Anfassen gedrückt (übliche Bedienung)
{ await pos(1).click(); await a.waitForTimeout(100);
  const q2 = await pos(1).boundingBox(), z2 = await pos(vorher.length - 1).boundingBox();
  await a.keyboard.down('Control'); await a.mouse.move(q2.x + 20, q2.y + q2.height / 2); await a.mouse.down();
  await a.mouse.move(q2.x + 20, q2.y + q2.height / 2 + 20, { steps: 4 }); await a.mouse.move(z2.x + 20, z2.y + z2.height * 0.8, { steps: 10 }); await a.waitForTimeout(200);
  ok(await a.locator('.lvt-ziel.kopie').count() === 1, 'beim Ziehen mit Strg zeigt die Ziellinie „+ Kopie“');
  await a.mouse.up(); await a.keyboard.up('Control'); await a.waitForTimeout(600);
  ok((await oz()).length === vorher.length + 1, `Strg vorher gedrückt: kopiert (${(await oz()).length} Zeilen)`);
  await a.keyboard.press('Control+z'); await a.waitForTimeout(400); }
// OZ von Hand in der Detailkarte (16.12.2026): Blöcke je Ebene, Nummer, Indexstelle – vergebene Nummer abgelehnt, Lücke und Index gehen
{ const liste = await oz(), i = liste.findIndex((x) => /\.\d{4}$/.test(x) && liste.includes(x.replace(/\d{4}$/, (n) => String(Number(n) + 10).padStart(4, '0'))));
  if (i < 0) ok(false, 'zwei Positionen nebeneinander gefunden: ' + liste.join(' '));
  else {
    const alt = liste[i], naechste = alt.replace(/\d{4}$/, (n) => String(Number(n) + 10).padStart(4, '0'));
    await pos(i).click(); await a.waitForTimeout(400);
    const b = a.locator('.oz-bloecke'); ok(await b.count() === 1 && await b.locator('.oz-block').count() === alt.split('.').length + 1, `Detailkarte: OZ in ${alt.split('.').length + 1} Blöcken (${alt})`);
    await b.getByLabel('Positionsnummer').fill(naechste.split('.').pop()); await b.getByLabel('Positionsnummer').press('Enter'); await a.waitForTimeout(300);
    ok(/schon vergeben/.test(await b.innerText()) && (await oz()).includes(alt), `vergebene Nummer ${naechste} abgelehnt`);
    await b.getByLabel('Positionsnummer').press('Escape');
    const luecke = alt.replace(/\d{4}$/, (n) => String(Number(n) + 5).padStart(4, '0'));
    await b.getByLabel('Positionsnummer').fill(luecke.split('.').pop()); await b.getByLabel(/Indexstelle/).fill('a'); await b.getByLabel(/Indexstelle/).press('Enter'); await a.waitForTimeout(500);
    ok((await oz()).includes(luecke + 'a') && !(await oz()).includes(alt), `Lücke mit Indexstelle: ${alt} → ${luecke}a`);
    await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Zurück', exact: true }).click(); await a.waitForTimeout(500);
    ok((await oz()).includes(alt), 'Rückgängig: wieder ' + alt + ' – ' + (await oz()).join(' ')); }
}
// Art „Titel“ und wieder zurück (Fehler 16.12.2026: der Weg zurück fehlte – ein Gliederungspunkt zeigte rechts kein „Art“ mehr)
{ const liste = await oz(), i = liste.length - 1, ozp = liste[i];
  await pos(i).click(); await a.waitForTimeout(400);
  const artFeld = () => a.locator('.feld[data-art=auswahl]', { has: a.locator('label', { hasText: /^Art(\s|aus|$)/ }) }).locator('.auswahlliste-knopf');
  await artFeld().click(); await a.getByRole('option', { name: 'Titel', exact: true }).click(); await a.waitForTimeout(500);
  ok(await artFeld().count() === 1, `${ozp} als Titel: „Art“ steht rechts weiter da`);
  await artFeld().click(); await a.getByRole('option', { name: 'Position', exact: true }).click(); await a.waitForTimeout(500);
  ok(await a.locator('.oz-bloecke').count() === 1, 'zurück zur Position: wieder mit Ordnungszahl-Blöcken'); }
// auch im Fenster „Eigenschaften …“ (17.12.2026): auf „Allgemein“ die Ordnungszahl in Blöcken statt eines Textfelds
{ const liste = await oz(), i = liste.findIndex((x) => /\.\d{4}$/.test(x));
  await pos(i).click({ button: 'right' }); await a.locator('.kontextmenue').getByText('Eigenschaften …').click(); await a.waitForTimeout(500);
  const f = a.locator('.schwebefenster').last();
  ok(await f.locator('.oz-bloecke').count() === 1 && await f.getByLabel('Positionsnummer').count() === 1, 'Eigenschaften: Ordnungszahl in Blöcken');
  // Art auf Titel und zurück im Fenster (17.12.2026): der Gliederungspunkt hat die Art auch – sonst kein Rückweg; die Auswahl klappt als Liste auf, kein Blatt
  const artWahl = async (t) => { await f.getByRole('button', { name: /^Art/ }).first().click(); await a.waitForTimeout(200);
    ok(await a.locator('.auswahlliste-fenster.blatt').count() === 0, 'Art: aufklappende Liste, kein Pop-up');
    await a.getByRole('option', { name: t, exact: true }).click(); await a.waitForTimeout(500); };
  await f.getByRole('tab', { name: 'Weiteres' }).click(); await artWahl('Titel');
  ok(/Gliederungspunkt/.test(await f.innerText()) && await f.getByText('Die Position ist eine Nachtragsposition').count() === 0, 'im Fenster auf Titel umgeschaltet: Art bleibt, keine Schalter der Position');
  await artWahl('Position');
  ok(await f.getByRole('tab', { name: 'Allgemein' }).count() === 1, 'im Fenster zurück zur Position');
  await f.getByRole('button', { name: /schließen|Schließen/ }).first().click().catch(() => a.keyboard.press('Escape')); await a.waitForTimeout(300); }
// „Bezug auf …“ (Wunsch 16.12.2026): Kontextmenü, dann die Bezugsposition anklicken; Esc bricht ab
{ const liste = await oz(), i = liste.length - 1, j = liste.findIndex((x) => /\.\d{4}$/.test(x));
  await zeilen.nth(i).click({ button: 'right' }); await a.getByRole('menuitem', { name: 'Bezug auf …' }).click(); await a.waitForTimeout(200);
  ok(await a.locator('.lvt-bezugwahl').isVisible(), 'Bezug auf …: Hinweis „Position anklicken …“');
  await a.keyboard.press('Escape'); await a.waitForTimeout(200);
  ok(await a.locator('.lvt-bezugwahl').count() === 0, 'Esc bricht ab');
  await zeilen.nth(i).click({ button: 'right' }); await a.getByRole('menuitem', { name: 'Bezug auf …' }).click(); await a.waitForTimeout(200);
  await pos(j).click(); await a.waitForTimeout(500);
  const meldung = await a.locator('.meldung, [role=status], [role=alert]').allInnerTexts().then((t) => t.join(' '));
  ok(/bezieht sich auf|Als Bezug geht nur/.test(meldung) && await a.locator('.lvt-bezugwahl').count() === 0, `Klick auf ${liste[j]}: Bezug gesetzt oder begründet abgelehnt – ${meldung.slice(0, 140)}`); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
