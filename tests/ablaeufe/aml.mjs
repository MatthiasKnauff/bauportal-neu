// Aufmaßprüfung: Aufmaß der Firma einlesen (CSV, GAEB X31), → Menge der Firma mit Rückfrage, Anteil je Aufmaßzeile. Läuft nach ava.mjs und bsp.mjs
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
writeFileSync('/tmp/pruef/aufmass.csv', 'Aufmaß Malerarbeiten;;\nPos.;Bezeichnung;Menge\n1.10;Wand Nord;100\n1.10;Wand Süd;120,5\n01.0020;Decke;80\n99.99;Unbekannt;3\n');
await zu(a, 'Ausschreibung & Abrechnung');
await a.getByRole('tab', { name: 'Aufmaßprüfung' }).click();
// das LV bleibt über die Schritte der Abfolge gewählt – ein Klick auf das schon offene LV würde es zuklappen
if (!(await a.locator('.lvt-lv.offen', { hasText: 'Malerarbeiten' }).count())) await a.locator('.lvt-lv', { hasText: 'Malerarbeiten' }).first().click();
await a.locator('.am-einlesen').waitFor();
// der Wert der Spalte ohne den Knopf „→ übernehmen“ davor
const firmaVon = async (oz) => (await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: oz }).first().locator('.lvt-zelle[data-spalte="firma"]').evaluate((z) => [...z.childNodes].filter((n) => n.nodeName !== 'BUTTON').map((n) => n.textContent).join(''))).trim();
const vorher = await firmaVon('01.0010');
const [fc] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: 'Aufmaß einlesen' }).click()]);
await fc.setFiles('/tmp/pruef/aufmass.csv');
const d = a.locator('.fenster').filter({ hasText: 'Aufmaß einlesen' });
await d.waitFor();
const t = await d.innerText();
ok(/„Pos\.“.*„Menge“/.test(t), 'Spalten erkannt (Kopf in Zeile 2)');
ok(/220,5 \(2\)/.test(t), 'zwei Zeilen addiert: 220,5');
ok(/Ohne passende Position \(1\): 99\.99/.test(t), 'fremde OZ gemeldet');
ok(/Übernehmen \(\d\)/.test(await d.getByRole('button', { name: /Übernehmen/ }).innerText()), 'Übernehmen mit Anzahl');
await a.screenshot({ path: '/tmp/pruef/aml-1.png' });
await d.getByRole('button', { name: /Übernehmen/ }).click();
await a.waitForTimeout(400);
ok(await firmaVon('01.0010') === '220,5', 'lt. Firma übernommen (220,5)');
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
ok(await firmaVon('01.0010') === vorher, 'ein Rückgängig → wieder „' + vorher + '“');
// GAEB X31 der Firma (10.12.2026): dieselbe Vorschau, Menge je Position nach der OZ
writeFileSync('/tmp/pruef/aufmass.x31', '<?xml version="1.0" encoding="UTF-8"?><GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA31/3.2"><QtyDeterm><DP>31</DP><BoQ><BoQBody>'
  + '<BoQCtgy RNoPart="01"><BoQBody><Itemlist><Item RNoPart="0010"><QtyDeterm><Qty>33,5</Qty><QDetermItem><QTakeoff Row="x"/></QDetermItem></QtyDeterm></Item></Itemlist></BoQBody></BoQCtgy></BoQBody></BoQ></QtyDeterm></GAEB>');
{ const [f31] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: 'Aufmaß einlesen' }).click()]);
  await f31.setFiles('/tmp/pruef/aufmass.x31');
  const g = a.locator('.fenster').filter({ hasText: 'aufmass.x31' }); await g.waitFor();
  const gt = await g.innerText();
  ok(/GAEB X31 \(Mengenermittlung\)/.test(gt) && /33,5/.test(gt), 'GAEB X31 gelesen: 33,5');
  await g.getByRole('button', { name: /Übernehmen/ }).click(); await a.waitForTimeout(400);
  ok(await firmaVon('01.0010') === '33,5', 'lt. Firma aus GAEB übernommen (33,5)');
  await a.keyboard.press('Control+z'); await a.waitForTimeout(400); }
// → Menge der Firma (Entscheidung 10.12.2026, 3A/3B): wo das Büro schon selbst aufgemessen hat, erst nach Rückfrage – „Nein“ vorgewählt
{ const zelle = (oz, sp) => a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: oz }).first().locator(`.lvt-zelle[data-spalte="${sp}"]`);
  const stand = async () => (await zelle('01.0010', 'stand').innerText().catch(() => '')).trim();
  // → gibt es nur, wo die Firma etwas anderes sagt als der geprüfte Stand (ab ava.mjs stimmen beide mit 210 überein): die Firma meldet 220,5
  { const [fc2] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: 'Aufmaß einlesen' }).click()]); await fc2.setFiles('/tmp/pruef/aufmass.csv');
    const d2 = a.locator('.fenster').filter({ hasText: 'Aufmaß einlesen' }); await d2.getByRole('button', { name: /Übernehmen/ }).click(); await a.waitForTimeout(400); }
  const knopf = zelle('01.0010', 'firma').locator('button');
  if (await knopf.count()) {
    const vorher = await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: '01.0010' }).first().innerText();
    await knopf.click(); const f = a.getByRole('dialog', { name: 'Eigene Mengen überschreiben?' });
    ok(await f.count() === 1, 'eigenes Aufmaß da: Rückfrage vor dem Überschreiben');
    await a.keyboard.press('Enter'); await a.waitForTimeout(400);
    ok(await f.count() === 0 && await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: '01.0010' }).first().innerText() === vorher, '„Nein“ ist vorgewählt: eigenes Aufmaß bleibt');
    await knopf.click(); await f.getByRole('button', { name: 'Ja, überschreiben' }).click(); await a.waitForTimeout(400);
    ok(await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: '01.0010' }).first().innerText() !== vorher, '„Ja“: Menge der Firma übernommen');
    await a.keyboard.press('Control+z'); await a.waitForTimeout(400); await a.keyboard.press('Control+z'); await a.waitForTimeout(400);   // Übernahme und Einlesen zurück
  } else ok(false, `Knopf „→“ an 01.0010 fehlt (lt. Firma ${await firmaVon('01.0010')}, geprüft ${await stand()})`); }
// anerkannter Anteil je Aufmaßzeile (09.12.2026): 100 m zu 70 % zählen als 70 – ein Rückgängig nimmt den Anteil zurück
{ await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: '01.0010' }).first().dblclick(); await a.waitForTimeout(600);
  // Enter geht seit der neuen Aufmaßkarte zur nächsten Position – Umschalt+Enter bleibt bei dieser
  const neu = a.getByLabel('Neue Aufmaßzeile'); await neu.fill('+ 100'); await neu.press('Shift+Enter'); await a.waitForTimeout(500);
  // die Eingabezeile für die nächste Zeile steht seit der neuen Aufmaßkarte mit in der Tabelle – gemeint ist die letzte Aufmaßzeile
  const zeile = a.locator('.am-zeilen tbody tr').filter({ has: a.getByLabel('Rechenweg') }).last();
  ok(await zeile.getByLabel('Rechenweg').inputValue() === '+ 100', 'die neue Zeile steht unten');
  const menge = async () => (await zeile.locator('td.zahl').last().innerText()).split('\n')[0].trim();
  ok(await menge() === '+100', 'neue Zeile: +100 (' + await menge() + ')');
  const an = zeile.getByLabel('anerkannt in Prozent'); await an.fill('70'); await an.press('Tab'); await a.waitForTimeout(500);
  ok(await menge() === '+70', 'zu 70 % anerkannt: +70 (' + await menge() + ')');
  await an.fill('170'); await an.press('Tab'); await a.waitForTimeout(400);
  ok(await menge() === '+70' && await an.inputValue() === '70', 'mehr als 100 wird abgelehnt, das Feld zeigt wieder 70');
  await a.screenshot({ path: '/tmp/pruef/aml-anteil.png' }); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
