// LV als Excel aus und ein (Daten wie rech.mjs) – vorher: Rechnungen: Leiste, neue Rechnung mit Sperre der Kette, Schritt für Schritt (Stundenlohn mit Zeilen, freier Zahlbetrag mit Pflichtgrund,
// abschließen), Weg nach Aufmaß, Rechnungsfreigabe als Ausdruck (Vorschau und PDF). Läuft nach f2.mjs (legt seine Daten selbst an).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const projekt = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.projekt[0].id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const lv2 = id(), lv = id(), k1 = id(), p1 = id(), p2 = id(), ag = id(), r2 = id();
const bef = [an('kontakt', { name: 'Maler Kunz', art: 'firma' }, k1),
  an('lv', { projekt, nummer: '034', name: 'Malerarbeiten', status: 'vergeben' }, lv),
  an('lv_position', { projekt, lv, oz: '01', art: 'titel', kurztext: 'Innenwände' }),
  an('lv_position', { projekt, lv, oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', menge: 200, einheit: 'm²', ep: 8 }, p1),
  an('lv_position', { projekt, lv, oz: '01.0020', art: 'normal', kurztext: 'Decken streichen', menge: 80, einheit: 'm²', ep: 10 }, p2),
  an('angebot', { projekt, lv, bieter: k1, eingang: '2026-04-01', beauftragt: true }, ag),
  an('angebot_preis', { projekt, angebot: ag, position: p1, ep: 7.5 }), an('angebot_preis', { projekt, angebot: ag, position: p2, ep: 9 }),
  an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-1', datum: '2026-05-01', geprueft: 1000, einbehalt: 5, status: 'geprueft', pruefweg: 'ohne' }),
  an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-2', datum: '2026-06-01', eingang: '2026-06-02', betrag: 2000, einbehalt: 5, status: 'offen' }, r2),
  an('aufmass', { projekt, lv, position: p1, rechenweg: 'Wand: 10*12 + 10*8', datum: '01.06.2026', ort: 'EG' }),
  an('rechnungsmenge', { projekt, rechnung: r2, position: p1, menge: 210 }), an('lv', { projekt, nummer: '035', name: 'Leer', status: 'bearbeitung' }, lv2)];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
import { readFileSync } from 'node:fs';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
await a.getByRole('tab', { name: 'Leistungsverzeichnis' }).click();
const rz = a.locator('.lvt-lv:not(.offen)', { hasText: 'Malerarbeiten' }); if (await rz.count()) await rz.first().click(); await a.waitForTimeout(300);
{ await a.locator('.ansicht-kopf').getByRole('button', { name: /Ausschreibungsdaten/ }).click();
  const k = a.getByRole('dialog', { name: /Ausschreibungsdaten/ }); await k.getByRole('button', { name: 'übernehmen' }).first().waitFor({ timeout: 5000 }).catch(() => {});
  ok(/Vorschlag: M-001-034-20\d\d/.test(await k.innerText()), 'Vergabenummer vorgeschlagen (Schema {projekt}-{lv}-{jahr})');
  await k.getByRole('button', { name: 'übernehmen' }).first().click(); await a.waitForTimeout(300);
  ok(/^M-001-034-20\d\d$/.test(await k.getByLabel('Vergabenummer').inputValue()), 'übernommen');
  await k.getByRole('button', { name: 'OK' }).click(); await k.waitFor({ state: 'detached' }); }
await leiste.getByRole('button', { name: 'Export' }).click();
const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('menuitem', { name: 'Excel' }).click()]);
const pfad = '/tmp/pruef/' + dl.suggestedFilename(); await dl.saveAs(pfad);
ok(/^LV 034 Malerarbeiten\.xlsx$/.test(dl.suggestedFilename()) && readFileSync(pfad).subarray(0, 2).toString() === 'PK', 'Export Excel: ' + dl.suggestedFilename());
await a.locator('.lvt-lv', { hasText: 'Leer' }).first().click(); await a.waitForTimeout(300);
const [fc] = await Promise.all([a.waitForEvent('filechooser'), leiste.getByRole('button', { name: 'Import' }).click()]);
await fc.setFiles(pfad);
const d = a.locator('.fenster').filter({ hasText: 'Excel einlesen' }); await d.waitFor();
ok(/1 Titel, 2 Positionen/.test(await d.innerText()), 'Vorschau: 1 Titel, 2 Positionen – ' + (await d.innerText()).replace(/\s+/g, ' ').slice(0, 140));
await d.getByRole('button', { name: /Übernehmen/ }).click(); await a.waitForTimeout(400);
const s = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
const neu = s.lv_position.filter((x) => !x.geloescht && x.werte.lv === lv2);
ok(neu.length === 3 && neu.some((x) => x.werte.oz === '01.0010' && x.werte.menge === 200 && x.werte.ep === 8), 'ins leere LV übernommen (mit Menge und EP)');
ok(await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: 'Wände streichen' }).count() === 1, 'im LV-Baum sichtbar');
// Suche im LV: Treffer mit Titel, Rest ausgeblendet
await a.getByLabel('Suchen in der Ausschreibung').fill('Decken'); await a.waitForTimeout(200);
{ const n = await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count(), t = await a.locator('.lvt-zeilen').innerText();
  ok(n === 2 && /Innenwände/.test(t) && /Decken streichen/.test(t) && !/Wände streichen/.test(t), 'Suche „Decken“: Titel und Treffer, ' + n + ' Zeilen'); }
await a.getByLabel('Suchen in der Ausschreibung').press('Escape'); await a.waitForTimeout(200);
ok(await a.locator('.lvt-zeilen .lvt-zeile[data-id]').count() === 3, 'Esc: wieder alle Zeilen');
// Art für mehrere markierte Positionen
await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: 'Wände streichen' }).locator('.lvt-zelle').nth(0).click();
await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: 'Decken streichen' }).locator('.lvt-zelle').nth(0).click({ modifiers: ['Control'] });
await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: 'Decken streichen' }).click({ button: 'right' }); await a.getByRole('menuitem', { name: 'Art ▸' }).click(); await a.waitForTimeout(150); await a.getByRole('menuitem', { name: 'Bedarf (E)' }).click(); await a.waitForTimeout(300);
{ const s2 = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
  ok(s2.lv_position.filter((x) => !x.geloescht && x.werte.lv === lv2 && x.werte.art === 'bedarf').length === 2, 'Art „Bedarf“ für zwei markierte Positionen'); }
await a.keyboard.press('Control+z'); await a.waitForTimeout(300);
{ const s2 = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
  ok(s2.lv_position.filter((x) => !x.geloescht && x.werte.lv === lv2 && x.werte.art === 'normal').length === 2, 'ein Rückgängig für beide'); }
// Doppelklick auf das LV: Ausschreibungsdaten
await a.locator('.lvt-lv.offen').first().dblclick(); await a.waitForTimeout(600);
ok(await a.getByRole('dialog', { name: /Ausschreibungsdaten/ }).getByLabel('Vergabenummer').count() === 1, 'Doppelklick aufs LV öffnet die Ausschreibungsdaten');
await a.getByRole('dialog', { name: /Ausschreibungsdaten/ }).getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
