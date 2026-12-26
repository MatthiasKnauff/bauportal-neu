// Ausschreibung: LV mit Positionen, zwei Bieter:innen, Preise im Preisspiegel, Rang, Vergabe; Summen in der Karte
import { chromium } from 'playwright';
import { alsGesagt, pruefbeleg } from './_sagen.mjs';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const projekt = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.projekt[0].id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const lv = id(), k1 = id(), k2 = id(), p1 = id(), p2 = id();
const bef = [an('kontakt', { name: 'Maler Kunz', art: 'firma' }, k1), an('kontakt', { name: 'Farben Abel', art: 'firma' }, k2),
  an('lv', { projekt, nummer: '034', name: 'Malerarbeiten', status: 'bearbeitung' }, lv),
  an('lv_position', { projekt, lv, oz: '01', art: 'titel', kurztext: 'Innenwände' }),
  an('lv_position', { projekt, lv, oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', menge: 200, einheit: 'm²', ep: 8 }, p1),
  an('lv_position', { projekt, lv, oz: '01.0020', art: 'normal', kurztext: 'Decken streichen', menge: 80, einheit: 'm²', ep: 10 }, p2),
  an('lv_position', { projekt, lv, oz: '01.0030', art: 'bedarf', kurztext: 'Risse schließen', menge: 10, einheit: 'm', ep: 20 }),
  an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-1', datum: '2026-05-01', geprueft: 1000, einbehalt: 5, status: 'geprueft' }),
  an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-2', datum: '2026-06-01', betrag: 2000, einbehalt: 5, status: 'offen' })];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => { fehler.push(e.message); console.log('JSFEHLER', e.stack.split('\n').slice(0,8).join(' | ')); });
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
// Hilfen für den LV-Baum: Zeile nach OZ/Text, Zelle nach Spaltenkopf, Wert eintragen
const baumZeile = (text) => a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: text }).first();
const spalteNr = async (kopf) => (await a.locator('.lvt-kopf .lvt-zelle').allInnerTexts()).findIndex((x) => x.trim().startsWith(kopf));
const zelle = async (text, kopf) => baumZeile(text).locator('.lvt-zelle').nth(await spalteNr(kopf));
const eintragen = async (text, kopf, wert) => { const z = await zelle(text, kopf); await z.click(); await a.keyboard.press("F2"); const e = a.locator('.lvt-edit'); await e.fill(wert); await e.press('Enter'); await a.waitForTimeout(150); if (await a.locator('.lvt-edit').count()) await a.locator('.lvt-edit').press('Escape'); };
const eintragenTab = async (text, kopf, wert) => { const z = await zelle(text, kopf); await z.click(); await a.keyboard.press("F2"); const e = a.locator('.lvt-edit'); await e.fill(wert); await e.press('Tab'); await a.keyboard.press('Escape'); };
const lvOeffnen = async (name) => { await a.locator('.lvt-lv', { hasText: name }).first().waitFor({ timeout: 3000 }).catch(() => {}); const r = a.locator('.lvt-lv:not(.offen)', { hasText: name }); if (await r.count()) await r.first().click(); await a.waitForTimeout(300); };   // Rückmeldungen des Servers kommen gesammelt (ein Bild später)
const k = a.locator('.platz-rechts .karte');
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await lvOeffnen('Malerarbeiten');
await k.waitFor();
console.log('     Karte: ' + (await k.innerText()).replace(/\s+/g, ' ').slice(0, 200));
ok(/Schätzung\s*2\.400 €/.test(await k.innerText()), 'LV-Karte rechts: Summe geschätzt ohne Bedarfsposition (200×8 + 80×10)');
const oz = (await a.locator('.lvt-zeilen .lvt-zeile[data-id] .lvt-oz').allInnerTexts()).map((x) => x.trim());
ok(oz.join(',') === '01,01.0010,01.0020,01.0030', 'Positionen nach OZ im Baum: ' + oz.join(','));
ok(/Schätzung\s*2\.400 €/.test(await a.locator('.kennzahlen').innerText()), 'Kennzahl Schätzung in der Leiste');
// Menge als Rechenweg direkt in der Tabelle (16.12.2026): Ergebnis in der Zelle, Rechenweg an der Position; danach wieder wie vorher
{ const vorher = (await (await zelle('01.0030', 'Menge')).innerText()).trim();
  await eintragen('01.0030', 'Menge', '2*3 + 4'); await a.waitForTimeout(300); if (await a.locator('.lvt-edit').count()) await a.keyboard.press('Escape');
  const S = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
  const q = S.lv_position.find((x) => !x.geloescht && x.werte.oz === '01.0030' && (S.lv.find((l) => l.id === x.werte.lv)?.werte.name ?? '').length);
  ok((await (await zelle('01.0030', 'Menge')).innerText()).trim() === '10' && S.lv_position.some((x) => !x.geloescht && x.werte.oz === '01.0030' && x.werte.mengen_rechenweg === '2*3 + 4' && x.werte.menge === 10), 'Menge „2*3 + 4“ → 10, Rechenweg an der Position');
  await eintragen('01.0030', 'Menge', vorher); await a.waitForTimeout(300); if (await a.locator('.lvt-edit').count()) await a.keyboard.press('Escape');
  ok((await (await zelle('01.0030', 'Menge')).innerText()).trim() === vorher, 'wieder ' + vorher + ' (Zahl löscht den Rechenweg)'); }
// neue Position unter der markierten: nächste OZ
await baumZeile('01.0030').click(); await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Position', exact: true }).click();
await a.locator('.lvt-edit').waitFor(); await a.keyboard.press('Escape');
ok((await a.locator('.lvt-zeilen .lvt-zeile[data-id] .lvt-oz').allInnerTexts()).map((x) => x.trim()).includes('01.0040'), 'neue Position: OZ 01.0040');
await a.keyboard.press('Delete'); await a.waitForTimeout(300);
// Preisspiegel: zwei Bieter:innen, Preise in den Spalten
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.locator('.lvt-tabelle').waitFor();
for (const n of ['Maler Kunz', 'Farben Abel']) {
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Bieter:in' }).click();
  const d = a.getByRole('dialog', { name: 'Bieter:in hinzufügen' }); await d.locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: new RegExp('^' + n) }).click();
  await d.getByRole('button', { name: 'Hinzufügen' }).click(); await a.locator('.lvt-kopf .ps-kopf-bieter', { hasText: n }).waitFor();
}
ok(await a.locator('.lvt-kopf .ps-kopf-bieter').count() === 2, 'zwei Bieter:innen im Preisspiegel');
await eintragen('01.0010', 'Maler Kunz', '7,50'); await eintragen('01.0020', 'Maler Kunz', '9');
await eintragen('01.0010', 'Farben Abel', '7'); await eintragen('01.0020', 'Farben Abel', '12');
await a.waitForTimeout(400);
const fuss = await a.locator('.lvt-fuss').innerText();
console.log('     ' + fuss.replace(/\s+/g, ' '));
ok(/2\.220,00/.test(fuss) && /2\.360,00/.test(fuss), 'Summen: Kunz 2.220, Abel 2.360');
ok(/Rang 1/.test(fuss) && /Rang 2/.test(fuss), 'Rang');
ok(await a.locator('.lvt-zelle.guenstig').count() === 2, 'je Position das günstigste markiert');
// fehlende Angaben der Bieter:innen (Fabrikat ohne Vorschlag des Büros): unter dem Preisspiegel, vor der Vergabe nachfordern
{ const o = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte, q = o.lv_position.find((x) => x.werte.oz === '01.0010' && !x.geloescht);
  await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [
    { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv_position', art: 'aendern', objektId: q.id, werte: { langtext: `${q.werte.langtext ?? ''} [[Bieter: Fabrikat]]` } }] }) });
  await a.waitForTimeout(800);
  const z = a.locator('.lvt-fuss .lvt-zeile', { hasText: 'Fehlende Angaben' });
  ok(await z.count() === 1 && (await z.locator('.ps-fehlt').count()) === 2 && /01\.0010 Fabrikat/.test(await z.locator('.ps-fehlt').first().getAttribute('title')), 'Fehlende Angaben: je Bieter:in 1 Position (01.0010 Fabrikat)');
  const an = o.angebot.find((x) => !x.geloescht && o.kontakt.find((k) => k.id === x.werte.bieter)?.werte.name === 'Maler Kunz');
  await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [
    { id: crypto.randomUUID(), gesehen: 0, objekt: 'telefonnotiz', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: an.werte.projekt, angebot: an.id, zeit: '2026-12-04T10:00', wer: 'mk', text: 'Preis 01.0020 bestätigt' } }] }) });
  await a.waitForTimeout(600);
  ok(/Telefonnotizen:\n04\.12\.2026 Preis 01\.0020 bestätigt/.test(await a.locator('.ps-kopf-bieter', { hasText: 'Maler Kunz' }).getAttribute('title')), 'Telefonnotizen im Tooltip der Bieter:in'); }
const vNr = await spalteNr('Maler Kunz');
// über die Spalte (data-spalte), nicht die laufende Nummer – die Beschriftung im Fuß überspannt die Spalten bis zur ersten mit Wert (18.12.2026)
{ const sp = await a.locator('.lvt-kopf .lvt-zelle').nth(vNr).getAttribute('data-spalte');
  await a.locator('.lvt-fuss .lvt-zeile').last().locator(`.lvt-zelle[data-spalte="${sp}"]`).getByRole('button', { name: 'Vergeben …' }).click(); }
await a.getByRole('dialog', { name: 'Vergeben' }).getByRole('button', { name: 'Vergeben' }).click();
await a.locator('.lvt-fuss .pille', { hasText: 'beauftragt' }).waitFor();
ok(true, 'Vergeben: beauftragt');
await a.screenshot({ path: '/tmp/pruef/ava.png' });
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.locator('.lvt-lv.offen').click(); await a.waitForTimeout(200); await k.waitFor();
const kt = await k.innerText(); console.log('     Karte: ' + kt.replace(/\s+/g, ' ').slice(-260));
ok(/Auftrag\s*2\.220 €\s*Maler Kunz/.test(kt) && /abgerechnet/.test(await a.locator('.lvt-lv.offen').innerText()), 'LV: im Baum derselbe Stand wie im Kopf (abgerechnet, eine Rechnung ist da), Auftrag in der Karte');
// GAEB: X83 ausgeben (Leiste „Export“), als neues LV wieder einlesen (Neu → LV → aus GAEB); X84 (Angebot) zum LV (Preisspiegel → Import)
const leisteM = a.getByRole('toolbar', { name: 'Menüleiste' });
const [dl] = await Promise.all([a.waitForEvent('download'), (async () => { await leisteM.getByRole('button', { name: 'Export' }).click(); await a.getByRole('menuitem', { name: 'GAEB X83' }).click(); })()]);
const x83 = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
ok(/<DP>83<\/DP>/.test(x83) && /Wände streichen/.test(x83) && !/<UP>/.test(x83) && /^034 Malerarbeiten\.X83$/.test(dl.suggestedFilename()), 'X83 ausgeben: ' + dl.suggestedFilename());
// X82 Kostenansatz (10.12.2026): mit den geschätzten EP des LV
{ const [d82] = await Promise.all([a.waitForEvent('download'), (async () => { await leisteM.getByRole('button', { name: 'Export' }).click(); await a.getByRole('menuitem', { name: /GAEB X82/ }).click(); })()]);
  const x82 = await (await import('node:fs/promises')).readFile(await d82.path(), 'utf8');
  ok(/<DP>82<\/DP>/.test(x82) && /<UP>/.test(x82) && /\.X82$/.test(d82.suggestedFilename()), 'X82 Kostenansatz mit EP: ' + d82.suggestedFilename()); }
const fs = await import('node:fs/promises');
await fs.writeFile('/tmp/pruef/test.X83', x83.replace('<LblBoQ>Malerarbeiten</LblBoQ>', '<LblBoQ>Maler aus GAEB</LblBoQ>'));
await leisteM.getByRole('button', { name: 'LV', exact: true }).click();
const nd = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await nd.getByRole('radio', { name: /GAEB/ }).check();
const [w1] = await Promise.all([a.waitForEvent('filechooser'), nd.getByRole('button', { name: 'Datei wählen …' }).click()]);
await w1.setFiles('/tmp/pruef/test.X83');
const dlg = a.getByRole('dialog'); await dlg.getByText(/Neues LV „Maler aus GAEB“/).waitFor();
await dlg.getByRole('button', { name: 'Übernehmen' }).click(); await a.getByText('„test.X83“ ist übernommen.').waitFor();
await lvOeffnen('Maler aus GAEB'); await a.locator('.lvt-lv.offen').click(); await a.waitForTimeout(300);
ok(/Positionen\s*3/.test(await k.innerText()) && /Schätzung\s*–/.test(await k.innerText()), 'X83 eingelesen: neues LV mit drei Positionen (ohne Preise)');
{ const o = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte, lvG = o.lv.find((l) => !l.geloescht && l.werte.name === 'Maler aus GAEB');
  const pos = o.lv_position.filter((q) => !q.geloescht && q.werte.lv === lvG?.id && q.werte.art !== 'titel');
  ok(pos.length && pos.every((q) => /GAEB test\.X83/.test(String(q.werte.herkunft ?? ''))), 'Quellverweis der eingelesenen Positionen: der Dateiname (' + String(pos[0]?.werte.herkunft ?? '') + ')'); }
// X84: Preise einer neuen Bieter:in zum ersten LV
const x84 = x83.replace('<DP>83</DP>', '<DP>84</DP>').replace('<DP>84</DP>', '<DP>84</DP><CTR><Address><Name1>Pinsel &amp; Co</Name1></Address></CTR>')
  .replace(/(RNoPart="0010">.*?<QU>[^<]*<\/QU>)/s, '$1<UP>6.80</UP>').replace(/(RNoPart="0020">.*?<QU>[^<]*<\/QU>)/s, '$1<UP>9.50</UP>');
await fs.writeFile('/tmp/pruef/test.X84', x84);
await lvOeffnen('Malerarbeiten');
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.locator('.lvt-tabelle').waitFor();
await leisteM.getByRole('button', { name: 'Import' }).click();
const [w2] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('menuitem', { name: 'GAEB-Angebot (X84) …' }).click()]);
await w2.setFiles('/tmp/pruef/test.X84');
await dlg.getByText(/Angebot von Pinsel & Co \(neu in den Adressen\): 2 Preise/).waitFor();
await dlg.getByRole('button', { name: 'Übernehmen' }).click(); await a.getByText('„test.X84“ ist übernommen.').waitFor();
await a.locator('.lvt-kopf .ps-kopf-bieter', { hasText: 'Pinsel & Co' }).waitFor();
ok(/2\.120,00/.test(await a.locator('.lvt-fuss').innerText()), 'X84 eingelesen: Angebot im Preisspiegel (200×6,80 + 80×9,50 = 2.120)');
// Rechnungen: Rechenleiter bis zum Zahlbetrag
await a.getByRole('tab', { name: 'Rechnungen' }).click(); await a.locator('.lv-liste-lv', { hasText: 'Malerarbeiten' }).click();
await a.locator('.lv-liste-unter', { hasText: 'R-2' }).click(); await a.locator('.re-karte').waitFor();
ok(/2\. Abschlagsrechnung/.test(await a.locator('.re-karte h2').innerText()), 'Karte: „2. Abschlagsrechnung“');
await a.locator('.re-karte').getByRole('radio', { name: /Ohne Aufmaß/ }).click(); await a.waitForTimeout(200);
const lt = await a.locator('.re-karte .ava-leiter').innerText();
ok(/Zahlbetrag\s*1\.130,50 €/.test(lt) && /bisherige Zahlungen netto\s*-950,00 €/.test(lt), 'Rechenleiter (ohne Aufmaß, angefordert): 2.000 − 5 % − bisherige 950 netto = 950 + USt = 1.130,50 – ' + lt.replace(/\s+/g, ' '));
await a.locator('.re-karte').getByRole('radio', { name: /Mit Aufmaß/ }).click(); await a.waitForTimeout(200);
ok(/Leistungsstand netto \(Prüfung\)\s*0,00/.test(await a.locator('.re-karte .ava-leiter').innerText()), 'nach Aufmaß: Leistungsstand aus dem (noch leeren) Aufmaß');
// Aufträge: Sicherheiten des Auftrags
await a.getByRole('tab', { name: 'Aufträge' }).click(); await a.waitForTimeout(300);
const si = await a.locator('.ava-sicherheiten').innerText();
ok(/Vertragserfüllung\s*5 % Einbehalt/.test(si) && /Abnahme\s*noch nicht/.test(si) && /4 Jahre ab Abnahme/.test(si), 'Aufträge: Sicherheiten (Vorgabe 5 % Einbehalt, 4 Jahre)');
ok(/einbehalten\s*50,00 €/.test(si) && /noch einbehalten\s*50,00 €/.test(si), 'Aufträge: Stand der Sicherheit aus der geprüften R-1 (1.000 × 5 %) – ' + si.replace(/\s+/g, ' ').slice(-160));
ok(await a.locator('.ava-sicherheiten').getByRole('button', { name: 'Sicherheit freigeben …' }).count() === 1, 'Aufträge: „Sicherheit freigeben …“ wie bisher an der Karte');
// Aufmaßprüfung je Rechnung: offen ist R-2; lt. Firma ↔ aufgemessen, mal EP des Auftrags (Maler Kunz: 7,50 / 9,00)
await a.getByRole('tab', { name: 'Aufmaßprüfung' }).click(); await a.locator('.am-leiste').waitFor(); await lvOeffnen('Malerarbeiten');
ok(/R-1/.test(await a.locator('.am-leiste').innerText()) && /R-2/.test(await a.locator('.am-rechnung.an').innerText()), 'Leiste der Rechnungen: R-2 (offen) gewählt');
{ const z = await zelle('01.0010', 'lt. Firma'); await z.click(); await a.keyboard.press("F2"); await a.locator('.lvt-edit').fill('210'); await a.locator('.lvt-edit').press('Enter'); await a.waitForTimeout(200); }
ok(await a.locator('.lvt-zeile[data-id]', { has: a.locator('.lvt-edit') }).filter({ hasText: '01.0020' }).count() === 1, 'Enter: eine Zeile tiefer, gleich weitertippen');
await a.locator('.lvt-edit').fill('80'); await a.locator('.lvt-edit').press('Enter'); await a.waitForTimeout(150); if (await a.locator('.lvt-edit').count()) await a.locator('.lvt-edit').press('Escape');
await eintragen('01.0010', '2. AR (Stand)', 'Wand: 10*12 + 10*8'); await a.waitForTimeout(300);
{ const t = (await (await zelle('01.0010', '2. AR (Stand)')).innerText()).trim(); ok(t === '← 200' || t === '←200' || t === '200', '01.0010 aufgemessen 200 (Rechenweg) – ' + t); }
{ const rw = (await baumZeile('01.0010').locator('.lvt-zelle[data-spalte="zuwachs"]').innerText()).trim(); ok(/10\*12 \+ 10\*8 → \+200/.test(rw), 'Rechenweg zeigt die Rechnung (16.12.2026): ' + rw); }
// lt. Firma mit „+“: Zuwachs dieser Rechnung auf den vorigen Stand (16.12.2026)
{ const zw = (s) => Number((/-?[\d.]+(,\d+)?/.exec(String(s))?.[0] ?? '0').replace(/\./g, '').replace(',', '.')) || 0;
  const vor = zw((await baumZeile('01.0020').locator('.lvt-zelle[data-spalte="vor"]').innerText()).trim());
  const z = await zelle('01.0020', 'lt. Firma'); await z.click(); await a.keyboard.press('F2'); await a.locator('.lvt-edit').fill('+ 5'); await a.locator('.lvt-edit').press('Enter'); await a.waitForTimeout(200); if (await a.locator('.lvt-edit').count()) await a.locator('.lvt-edit').press('Escape');
  const f = zw((await baumZeile('01.0020').locator('.lvt-zelle[data-spalte="firma"]').innerText()).trim());
  ok(Math.abs(f - (vor + 5)) < 0.001, `lt. Firma „+ 5“ = bisher ${vor} + 5 → ${f}`);
  await z.click(); await a.keyboard.press('F2'); await a.locator('.lvt-edit').fill('80'); await a.locator('.lvt-edit').press('Enter'); await a.waitForTimeout(200); if (await a.locator('.lvt-edit').count()) await a.locator('.lvt-edit').press('Escape'); }
// Spalte „Abgleich Firma“ ist ab Werk aus (wie bisher) – für die Prüfung einschalten
await a.locator('.lvt-kopf').first().click({ button: 'right' }); await a.getByRole('dialog', { name: 'Spalten' }).getByLabel('Abgleich Firma').check(); await a.keyboard.press('Escape');
const pz = async (oz) => (await baumZeile(oz).locator('.lvt-zelle[data-spalte="pruef"]').innerText()).trim();
ok(await pz('01.0010') === '✗' && await pz('01.0020') === '○', '01.0010: 210 laut Firma, 200 geprüft → ✗; 01.0020 noch offen ○');
let amf = await a.locator('.lvt-fuss').innerText();
ok(/1\.500,00/.test(amf) && /2\.295,00/.test(amf), 'Leistungsstand geprüft 1.500, laut Firma 2.295 – ' + amf.replace(/\s+/g, ' '));
ok(await leisteM.getByRole('button', { name: /← alle geprüften zur Firma/ }).count() === 0, 'kein ← alle geprüften zur Firma mehr (16.12.2026)');
await leisteM.getByRole('button', { name: '→ alle Mengen der Firma (2)' }).click(); await a.waitForTimeout(300);
// bei 01.0010 ist schon selbst aufgemessen: Rückfrage (10.12.2026) – überschreiben
await a.getByRole('dialog', { name: /Eigene Mengen überschreiben/ }).getByRole('button', { name: 'Ja, überschreiben' }).click(); await a.waitForTimeout(300);
ok(await pz('01.0010') === '✓' && await pz('01.0020') === '✓', 'Mengen der Firma übernommen → ✓');
ok(/2\.295,00\s[\s\S]*2\.295,00/.test(await a.locator('.lvt-fuss').innerText()), 'Leistungsstand geprüft = laut Firma 2.295');
await baumZeile('01.0010').dblclick(); await a.locator('.am-karte').waitFor(); await a.waitForTimeout(200);
ok(await a.evaluate(() => document.activeElement?.getAttribute('aria-label')) === 'Neue Aufmaßzeile', 'Aufmaß: Doppelklick auf eine Position – rechts die Karte, Cursor in der neuen Aufmaßzeile (wie bisher „erfassen“)');
{ const orte = await a.locator('.am-zeilen input[aria-label="Ort"]').evaluateAll((l) => l.map((e) => e.value)); const wege = await a.locator('.am-zeilen input[aria-label="Rechenweg"]').evaluateAll((l) => l.map((e) => e.value));
  ok(orte.length === 2 && orte[1] === 'lt. Firma' && wege[0] === 'Wand: 10*12 + 10*8' && wege[1] === '+ 10', 'Karte: eigene Zeile mit Rechenweg und Zeile „lt. Firma“ +10 – ' + JSON.stringify([orte, wege])); }
{ const z = await zelle('01.0010', '2. AR (Stand)'); await z.click(); await a.keyboard.press("F2"); await a.locator('.lvt-edit').fill('10*'); await a.locator('.lvt-edit').press('Enter'); await a.waitForTimeout(200); }
ok(await a.locator('.hinweis.fehler').count() >= 1, 'unlesbarer Rechenweg: Meldung'); await a.keyboard.press('Escape');
{ const std = (await a.locator('.am-karte .am-std').innerText()).replace(/\s+/g, ' ');
  ok(/bisher|bis zur vorigen/.test(std) && /\(Stand\)\s*210/.test(std) && /Zuwachs\s*\+210/.test(std), 'Karte wie bisher: bisher · Rechnung (Stand) · Zuwachs – ' + std);
  ok(/1 von \d/.test(await a.locator('.am-karte .am-nav').innerText()), 'Karte: „1 von n“ mit vorige/nächste');
  await a.locator('.am-karte').getByRole('button', { name: /nächste/ }).click(); await a.waitForTimeout(300);
  ok(/01\.0020/.test(await a.locator('.am-karte').innerText()) && /01\.0020/.test(await a.locator('.lvt-zeilen .lvt-zeile.gewaehlt').first().innerText()), 'nächste ▶: Karte und Markierung im Baum auf 01.0020');
  await a.keyboard.press('Alt+ArrowUp'); await a.waitForTimeout(300); ok(/^\s*01\.0010/.test(await a.locator('.am-karte .am-position').innerText()), 'Alt+↑: wieder 01.0010'); }
// wie bisher: Nr. / Text mit Kalender (Datum oder freier Text), darunter Aufmaß / Rechnung der Firma zur Rechnung
{ ok(await a.locator('.am-zeilen .am-neuzeile').getByRole('button', { name: 'Kalender öffnen' }).count() === 1, 'neue Zeile: Nr. / Text mit Kalender');
  const nr = a.locator('.am-zeilen').getByLabel('Nr. / Text').first(); await nr.fill('8.11.2026'); await nr.press('Tab'); await a.waitForTimeout(300);
  const S1 = await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json();
  ok(S1.objekte.aufmass.some((x) => !x.geloescht && x.werte.datum === '2026-11-08'), 'Nr. / Text „8.11.2026“ als Datum gespeichert');
  ok(/Aufmaß \/ Rechnung der Firma/.test(await a.locator('.am-karte .am-unterlagen').innerText()), 'Karte: Aufmaß / Rechnung der Firma zur Rechnung');
  await a.locator('.am-karte').getByRole('tab', { name: 'Abzüge' }).click(); await a.waitForTimeout(200);
  ok(/Abzüge netto/.test(await a.locator('.am-karte').innerText()), 'Reiter Abzüge: die Abzüge des Auftrags');
  // eine Liste über die Umsatzsteuer hinweg (15.12.2026): Bauwasser anlegen und unter „Abzüge brutto“ ziehen
  { const k = a.locator('.am-karte'); await k.getByRole('button', { name: '+ Bauwasser' }).click(); await a.waitForTimeout(300);
    const iB = await k.locator('.abz-liste > li').evaluateAll((li) => li.findIndex((x) => x.querySelector('.abz-name')?.value === 'Bauwasser'));
    const zeile = k.locator('.abz-liste > li').nth(iB), kopf = k.locator('.abz-liste > li.fest').nth(1);
    const v = await zeile.boundingBox(), n = await kopf.boundingBox();
    await a.mouse.move(v.x + 8, v.y + v.height / 2); await a.mouse.down(); await a.mouse.move(v.x + 8, v.y + v.height / 2 + 10, { steps: 3 });
    await a.mouse.move(n.x + 8, n.y + n.height - 2, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(400);
    const L = await k.locator('.abz-liste > li').evaluateAll((li) => li.map((x) => x.classList.contains('fest') ? (x.textContent.includes('brutto') ? '§B' : '§N') : (x.querySelector('.abz-name')?.value ?? '?')));
    ok(L.indexOf('Bauwasser') > L.indexOf('§B'), 'Abzüge: Bauwasser per Drag & Drop nach der Umsatzsteuer: ' + L.join(' '));
    await k.locator('.abz-liste > li').nth(L.indexOf('Bauwasser')).getByRole('button', { name: 'Abzug entfernen' }).click(); await a.waitForTimeout(200); }
  await a.locator('.am-karte').getByRole('tab', { name: 'Aufmaß' }).click(); await a.waitForTimeout(200); }
// Aus dem Raumbuch (wie bisher): Räume des Gebäudemodells → je Raum eine Aufmaßzeile; Rückgängig nimmt alle in einem Schritt zurück
{ const ver = id(), geb = id(), gs = id(), beleg = await pruefbeleg(a, B, projekt);
  await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: alsGesagt([
    an('version', { projekt, bereich: 'gebaeudemodell', name: 'Plan 1', gueltig: true }, ver), an('gebaeude', { projekt, version: ver, name: 'Haus' }, geb),
    an('geschoss', { projekt, version: ver, gebaeude: geb, name: 'EG' }, gs),
    an('raum', { projekt, version: ver, geschoss: gs, nummer: '0.01', name: 'Wohnen', flaeche: 20, hoehe: 2.5 }), an('raum', { projekt, version: ver, geschoss: gs, nummer: '0.02', name: 'Bad', flaeche: 12.5, hoehe: 2.5 })], beleg).map((x) => ({ ...x, id: x.id ?? id() })) }) });
  await a.waitForTimeout(1500);
  const vorher = await a.locator('.am-zeilen input[aria-label="Rechenweg"]').count();
  await a.locator('.am-karte').getByRole('button', { name: 'Aus dem Raumbuch …' }).click();
  const f = a.getByRole('dialog', { name: 'Aus dem Raumbuch' }); await f.waitFor();
  await f.getByRole('radio', { name: /Wandfläche/ }).click(); await f.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(500);
  const wege = await a.locator('.am-zeilen input[aria-label="Rechenweg"]').evaluateAll((l) => l.map((e) => e.value));
  const orte = await a.locator('.am-zeilen input[aria-label="Ort"]').evaluateAll((l) => l.map((e) => e.value));
  ok(wege.length === vorher + 2 && wege.includes('+ 4*4,47*2,5') && wege.includes('+ 4*3,54*2,5') && orte.includes('EG 0.01 Wohnen'), 'Aus dem Raumbuch: je Raum eine Zeile (Wandfläche geschätzt) – ' + JSON.stringify(wege.slice(vorher)));
  await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
  ok(await a.locator('.am-zeilen input[aria-label="Rechenweg"]').count() === vorher, 'Rückgängig: beide Zeilen aus dem Raumbuch wieder weg'); }
// „Prüfung je Rechnung“ (Baum aller Rechnungen, nur ansehen) gibt es nicht mehr (Entscheidung 11.12.2026): dasselbe steht in der Ansicht zum Erfassen
ok(await a.getByRole('button', { name: 'Prüfung je Rechnung' }).count() === 0, 'kein Knopf „Prüfung je Rechnung“ mehr');
await a.screenshot({ path: '/tmp/pruef/aufmass.png' });
// Aufträge und Nachträge: N1 mit einer Position (4 × 50 = 200), Auftrag nach Nachlass 2.220 (Kunz, ohne Nachlass)
const nt = id();
const a1 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [
  an('nachtrag', { projekt, lv, nummer: 'N1', name: 'Zusätzliche Spachtelarbeiten', stand: 'angeboten' }, nt),
  an('lv_position', { projekt, lv, nachtrag: nt, oz: 'N1.0010', art: 'normal', kurztext: 'Spachteln Q3', menge: 4, einheit: 'm²', ep: 50 })] }) }); if (!a1.ok) throw new Error(await a1.text());
await a.getByRole('tab', { name: 'Aufträge' }).click();
await a.locator('.lvt-tabelle').waitFor(); await a.waitForTimeout(500);
let af = await a.locator('.lvt-fuss').innerText();
await a.locator('.lvt-lv.offen').first().click(); await a.waitForTimeout(300);
ok(/Auftrag aktuell[^\n]*\s2\.220,00/.test(af) && /Prognose[^\n]*\s2\.420,00/.test(af), 'Auftrag 2.220, Prognose mit offenem N1: 2.420');
await a.getByRole('button', { name: /^Stand N1/ }).click(); await a.getByRole('option', { name: 'beauftragt' }).click();
await a.waitForTimeout(300);
af = await a.locator('.lvt-fuss').innerText();
ok(/Auftrag aktuell[^\n]*\s2\.420,00/.test(af), 'N1 beauftragt: Auftrag aktuell 2.420');
{ const z = await zelle('Spachteln', 'EP Auftrag'); await z.click(); await a.keyboard.press("F2"); await a.waitForTimeout(200); const ed = a.locator('.lvt-edit'); if (await ed.count()) { await ed.fill('60'); await ed.press('Enter'); } await a.waitForTimeout(300); if (await a.locator('.lvt-edit').count()) await a.locator('.lvt-edit').press('Escape');
  ok(/50,00/.test(await z.innerText()) && /beauftragt – Vertragsinhalt/.test(await a.locator('body').innerText()), 'beauftragter Nachtrag gesperrt: EP bleibt 50'); }
await leisteM.getByRole('button', { name: 'Gliederungspunkt' }).click();
await a.locator('.lvt-zeilen .lvt-oz', { hasText: /^N2$/ }).waitFor();
ok(/Spachteln Q3/.test(await a.locator('.lvt-tabelle').innerText()), 'Nachtrag N2 als Gliederungspunkt, Nachtragsposition im Baum der Aufträge');
// Kontextmenü wie bisher: am Nachtrag Stand und Positionen dazu, an einer Nachtragsposition löschen
await a.locator('.lvt-zeilen .lvt-zeile').filter({ has: a.locator('.lvt-oz', { hasText: /^N2$/ }) }).first().click({ button: 'right' }); await a.waitForTimeout(200);
{ const km = await a.locator('.kontextmenue').innerText(); ok(/Positionen zu N2 hinzufügen/.test(km) && /Stand N2/.test(km) && /Nachtrag N2 löschen/.test(km), 'Kontextmenü am Nachtrag: Positionen, Stand, löschen'); }
await a.keyboard.press('Escape'); await a.waitForTimeout(150);
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.locator('.lvt-tabelle').waitFor();
ok(!(await a.locator('.lvt-tabelle').innerText()).includes('Spachteln'), 'Nachtragsposition nicht im Preisspiegel');
await a.getByRole('tab', { name: 'Aufmaßprüfung' }).click(); await a.locator('.am-leiste').waitFor();
ok(await baumZeile('Spachteln').count() === 1, 'Nachtragsposition im Aufmaß');
await a.getByRole('tab', { name: 'Aufträge' }).click(); await a.locator('.lvt-tabelle').waitFor();
await a.screenshot({ path: '/tmp/pruef/auftraege.png' });
// Versand & Rücklauf: Abel und Kunz haben abgegeben (im Preisspiegel eingetragen), Pinsel & Co kam per X84 – noch offen
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click();
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Malerarbeiten/ }).first().click();
await a.locator('table.versand').waitFor();
let vz = await a.locator('.vr-zahlen').innerText();
ok(/abgegeben 2/.test(vz) && /offen 1/.test(vz), 'Zähler: 2 abgegeben, 1 offen – ' + vz.replace(/\s+/g, ' '));
await a.getByRole('button', { name: /^Rückmeldung Pinsel & Co/ }).click(); await a.getByRole('option', { name: 'will abgeben' }).click();
await a.waitForTimeout(200);
ok(/wollen abgeben 1/.test(await a.locator('.vr-zahlen').innerText()), 'Rückmeldung: will abgeben');
await a.locator('table.versand tr', { hasText: 'Pinsel & Co' }).getByRole('button', { name: /Rückmeldung/ }).click(); await a.getByRole('option', { name: 'Angebot abgegeben' }).click();
await a.waitForTimeout(200);
ok(/abgegeben 3/.test(await a.locator('.vr-zahlen').innerText()), 'Angebot eingegangen: 3 abgegeben');
// „abgegeben“ lässt sich zurücknehmen (Wunsch 04.12.2026, wie bisher) – solange keine Preise eingetragen sind
await a.locator('table.versand tr', { hasText: 'Pinsel & Co' }).getByRole('button', { name: /Rückmeldung/ }).click(); await a.getByRole('option', { name: 'will abgeben' }).click();
await a.waitForTimeout(200);
ok(/abgegeben 2/.test(await a.locator('.vr-zahlen').innerText()) && /wollen abgeben 1/.test(await a.locator('.vr-zahlen').innerText()), 'abgegeben zurückgenommen: wieder „will abgeben“');
await a.locator('table.versand tr', { hasText: 'Pinsel & Co' }).getByRole('button', { name: /Rückmeldung/ }).click(); await a.getByRole('option', { name: 'Angebot abgegeben' }).click();
await a.waitForTimeout(200);
await a.screenshot({ path: '/tmp/pruef/versand.png' });
// Kostenkontrolle: Schätzung 2.400, bestes 2.120 (Pinsel & Co aus X84), Auftrag 2.220, Nachträge 200, abgerechnet 1.000 (geprüft), offen 1.420, Abw. +20 (+0,8 %)
await a.getByRole('tab', { name: 'Kostenkontrolle' }).click();
await a.locator('.platz-mitte table.tabelle').waitFor();
const kk = await a.locator('.platz-mitte table.tabelle tbody tr', { hasText: 'Malerarbeiten' }).innerText();
console.log('     ' + kk.replace(/\s+/g, ' '));
ok(/2\.400 €\s+2\.120 €\s+\d Angebote?\s+2\.220 €\s+200 €\s+1\.000 €\s+1\.420 €\s+\+1 %/.test(kk) && /Malerarbeiten\s+Maler Kunz/.test(kk), 'Kostenkontrolle wie bisher: ganze Euro, darunter Firma bzw. Zahl der Angebote, Abweichung in %');
ok(await a.locator('.platz-rechts').count() === 0, 'Kostenkontrolle ohne rechte Seite (wie bisher volle Breite)');
{ await a.getByRole('button', { name: 'Drucken', exact: true }).click(); const d = a.getByRole('dialog').last(); await d.waitFor(); await a.waitForTimeout(2500);
  const t = (await d.locator('.druck-blatt-wurzel').first().evaluate((el) => el.shadowRoot?.textContent ?? '')).replace(/\s+/g, ' ');
  ok(/Kostenkontrolle/.test(t) && /Malerarbeiten/.test(t) && /2\.220 €/.test(t) && /Summe netto/.test(t), 'Kostenkontrolle drucken: je LV eine Zeile, Summe – ' + t.slice(0, 120));
  await d.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click(); await a.waitForTimeout(300); }
await a.locator('.platz-mitte table.tabelle tbody tr', { hasText: 'Malerarbeiten' }).click();
await a.locator('.platz-rechts', { hasText: 'Nachträge' }).first().waitFor({ timeout: 5000 }); await a.waitForTimeout(300);   // rechts ohne Kopf (12.12.2026): das LV am Inhalt erkennen
ok(await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).getAttribute('aria-selected') === 'true' && /Nachträge\s*\+ 200 €/.test(await a.locator('.platz-rechts').innerText()), 'Klick öffnet das LV (wie bisher); Karte mit Nachträgen');
await a.screenshot({ path: '/tmp/pruef/kostenkontrolle.png' });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
