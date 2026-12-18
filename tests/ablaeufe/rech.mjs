// Rechnungen: Leiste, neue Rechnung mit Sperre der Kette, Schritt für Schritt (Stundenlohn mit Zeilen, freier Zahlbetrag mit Pflichtgrund,
// abschließen), Weg nach Aufmaß, Rechnungsfreigabe als Ausdruck (Vorschau und PDF)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const projekt = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.projekt[0].id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const lv = id(), k1 = id(), p1 = id(), p2 = id(), ag = id(), r2 = id();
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
  an('rechnungsmenge', { projekt, rechnung: r2, position: p1, menge: 210 })];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => { fehler.push(e.message); console.log('JSFEHLER', e.stack.split('\n').slice(0, 8).join(' | ')); });
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
await a.getByRole('tab', { name: 'Rechnungen' }).click(); await a.locator('.lv-liste-lv', { hasText: 'Malerarbeiten' }).click();
await a.locator('.re-karte').waitFor();
ok(/Maler Kunz/.test(await a.locator('.lv-liste-lv.an, .lv-liste-lv[aria-current]').first().innerText()), 'Auftrag (Firma) am LV im Baum');
ok(/1\. Abschlagsrechnung ✓[\s\S]*R-1/.test(await a.locator('.lv-liste').innerText()) && /R-2/.test(await a.locator('.lv-liste-unter.an').innerText()), 'Baum: R-1 geprüft ✓, R-2 (offen) gewählt');
await a.screenshot({ path: '/tmp/pruef/rech-karte.png' });
ok(/Prüffrist bis 23\.06\.2026/.test(await a.locator('.re-karte .re-frist').innerText()), 'Prüffrist 21 Tage nach Eingang');
// wie bisher „Zahlungen …“: Zahlungen ohne Rechnung am Auftrag – Reiter Zahlungen rechts, zählen als bisherige Zahlungen
{ const rr = a.locator('.re-rechts'); await rr.getByRole('tab', { name: 'Zahlungen' }).click(); await a.waitForTimeout(200);
  const neu = rr.getByPlaceholder(/1\. Abschlag/); await neu.fill('Abschlag vor dem Bauportal'); await neu.press('Enter'); await a.waitForTimeout(400);
  const S0 = await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json(); const zl = S0.objekte.zahlung?.find((x) => !x.geloescht);
  ok(!!zl && zl.werte.lv === lv, 'Zahlung ohne Rechnung am Auftrag angelegt');
  if (zl) await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [{ id: id(), gesehen: 0, objekt: 'zahlung', art: 'aendern', objektId: zl.id, werte: { brutto: 1190 } }] }) });
  await a.waitForTimeout(800);
  ok(/Zusammen netto 1\.000,00/.test(await rr.innerText()), 'netto aus brutto gerechnet: 1.000,00');
  await rr.getByRole('tab', { name: 'Rechnung' }).click(); await a.waitForTimeout(200); }
const kt = await a.locator('.re-karte .re-leistung').innerText();
ok(/Leistungsstand nach Aufmaß 1\.500,00/.test(kt) && /laut Firma 1\.575,00/.test(kt) && /1 Position weicht ab/.test(kt), 'Leistung nach Aufmaß: 200 × 7,50 = 1.500, laut Firma 210 × 7,50, eine Abweichung – ' + kt.replace(/\s+/g, ' '));
ok(/Leistungsstand netto \(Prüfung\)\s*1\.500,00/.test(await a.locator('.re-karte .ava-leiter').innerText()), 'Rechenleiter mit dem Stand der Prüfung');
// Prüfvermerk aus den Abweichungen
await a.locator('.re-freigabe').getByRole('button', { name: 'übernehmen' }).click(); await a.waitForTimeout(200);
ok(/Pos\. 01\.0010: 200 statt 210 m²/.test(await a.locator('.re-freigabe textarea').inputValue()), 'Vorschlag für den Prüfvermerk übernommen');
// neue Rechnung: Abschlag gesperrt (R-2 offen), Stundenlohn geht
await leiste.getByRole('button', { name: 'Rechnung', exact: true }).click();
ok(await a.getByRole('menuitem', { name: 'Abschlagsrechnung – gesperrt' }).count() === 1 && await a.getByRole('menuitem', { name: 'Stundenlohnrechnung' }).count() === 1, 'Menü: Abschlag gesperrt, Stundenlohn frei');
await a.getByRole('menuitem', { name: 'Abschlagsrechnung – gesperrt' }).click(); await a.waitForTimeout(200);
ok(/Erst 2\. Abschlagsrechnung \(Nr\. R-2\) fertig prüfen/.test(await a.locator('body').innerText()), 'Hinweis: erst R-2 prüfen');
await leiste.getByRole('button', { name: 'Rechnung', exact: true }).click(); await a.getByRole('menuitem', { name: 'Stundenlohnrechnung' }).click();
const f = a.locator('.fenster').filter({ hasText: 'Rechnung prüfen' }); await f.waitFor();
ok(/1 Rechnung/.test(await f.locator('.re-schritte button.hier').innerText()), 'Schritt für Schritt öffnet bei 1 Rechnung');
await f.getByLabel('Rechnungsnr.').fill('S-1'); await f.getByLabel('Rechnungsnr.').press('Tab');
await f.getByRole('button', { name: 'Weiter →' }).click();
await a.screenshot({ path: '/tmp/pruef/rech-schritt2.png' });
ok(!/Wie wird geprüft/.test(await f.innerText()) && await f.getByRole('button', { name: /Zeile \(Lohn/ }).count() === 1, 'Stundenlohn: ohne den Schritt „Wie prüfen?“ gleich die Stundenzettel (15.12.2026)');
await f.getByRole('button', { name: /Zeile \(Lohn/ }).click(); await a.waitForTimeout(200);
const zl = f.locator('.re-zeilen tbody tr').first();
await zl.locator('input').nth(0).fill('Facharbeiter 12.06.'); await zl.locator('input').nth(0).press('Tab');
await zl.locator('input').nth(1).fill('4'); await zl.locator('input').nth(1).press('Tab');
await zl.locator('input').nth(3).fill('55'); await zl.locator('input').nth(3).press('Tab'); await a.waitForTimeout(200);
ok(/220,00/.test(await f.locator('.re-zeilen tfoot').innerText()) && /Leistungsstand netto 220,00 €/.test(await f.locator('.re-summe').innerText()), '3: Stundenzettel 4 h × 55 = 220');
await f.getByRole('button', { name: 'Weiter →' }).click();
ok(/Leistungsstand netto \(Prüfung\)\s*220,00/.test(await f.locator('.ava-leiter').innerText()), '4: Rechenleiter mit 220');
// 4: Abzug brutto nur dieser Rechnung anlegen und per Drag & Drop auf die Nettoseite ziehen (15.12.2026, wie bisher)
await f.locator('.ava-leiter').getByRole('button', { name: '＋ Abzug brutto' }).click(); await a.waitForTimeout(200);
{ const w = f.locator('.lt-einmal').last().getByLabel('Abzug: Wert'); await w.fill('20'); await w.press('Tab'); await a.waitForTimeout(250);
  const zeilenText = async () => (await f.locator('.ava-leiter tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
  let Z = await zeilenText(); const ib = Z.findIndex((x) => /^Abzüge brutto/i.test(x)), ia = (await f.locator('.ava-leiter tr').evaluateAll((L) => L.findIndex((r) => !!r.querySelector('.lt-einmal'))));
  ok(ib >= 0 && ia > ib && Z.some((x) => /Auszahlung an die Firma/.test(x)), '4: Abzug brutto (nur diese Rechnung) unter „Abzüge brutto“, direkt in seiner Zeile bearbeitbar: ' + Z.join(' | '));
  const von = await f.locator('.ava-leiter tr', { has: a.locator('.lt-einmal') }).locator('td').last().boundingBox(), nach = await f.locator('.ava-leiter tr.lt-kopf').first().boundingBox();
  await a.mouse.move(von.x + 10, von.y + von.height / 2); await a.mouse.down(); await a.mouse.move(von.x + 10, von.y - 10, { steps: 4 });
  await a.mouse.move(nach.x + 140, nach.y + nach.height / 2, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(300);
  Z = await zeilenText(); const ib2 = Z.findIndex((x) => /^Abzüge brutto/i.test(x)), ia2 = await f.locator('.ava-leiter tr').evaluateAll((L) => L.findIndex((r) => !!r.querySelector('.lt-einmal')));
  ok(ia2 >= 0 && ia2 < ib2, '4: per Drag & Drop auf die Nettoseite: ' + Z.join(' | '));
  await f.locator('.ava-leiter .lt-einmal').last().getByRole('button', { name: 'Abzug entfernen' }).click(); await a.waitForTimeout(200); }
await f.getByRole('button', { name: 'Weiter →' }).click();
await f.getByRole('button', { name: /abweichender Zahlbetrag/ }).click(); await a.waitForTimeout(200);
ok(await f.getByRole('button', { name: /Prüfung abschließen/ }).isDisabled(), '5: freier Zahlbetrag ohne Begründung – Abschließen gesperrt');
await f.getByLabel('Zahlbetrag netto, frei festgesetzt in €').fill('150'); await f.getByLabel('Zahlbetrag netto, frei festgesetzt in €').press('Tab');
await f.getByLabel(/Begründung \(Pflicht/).fill('Stundenzettel unvollständig'); await f.getByLabel(/Begründung \(Pflicht/).press('Tab'); await a.waitForTimeout(200);
await a.screenshot({ path: '/tmp/pruef/rech-schritt5.png' });
await f.getByRole('button', { name: /Prüfung abschließen/ }).click(); await a.waitForTimeout(300);
ok(/geprüft am/.test(await f.locator('.re-knoepfe').innerText()), 'abgeschlossen: geprüft am …');
await f.getByRole('button', { name: 'Fertig' }).click();
const s = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
const sr = s.rechnung.find((x) => !x.geloescht && x.werte.nummer === 'S-1');
ok(sr && sr.werte.status === 'geprueft' && sr.werte.geprueft === 220 && sr.werte.zahlbetrag_hand === 150 && sr.werte.art === 'stundenlohn', 'gespeichert: Stundenlohn geprüft, 220, frei 150');
ok(/frei festgesetzt – Stundenzettel unvollständig\s*150,00/.test(await a.locator('.re-karte .ava-leiter').innerText()), 'Karte: Rechenleiter mit freiem Zahlbetrag und Grund');
// zurück zu R-2: zur Aufmaßprüfung springen
await a.locator('.lv-liste-unter', { hasText: 'R-2' }).click(); await a.locator('.re-karte').getByRole('button', { name: 'Zur Aufmaßprüfung' }).click();
await a.locator('.lvt-zeilen').waitFor();
ok(await a.getByRole('tab', { name: 'Aufmaßprüfung' }).getAttribute('aria-selected') === 'true' && /R-2/.test(await a.locator('.am-rechnung.an').innerText()), '„Zur Aufmaßprüfung“: dort mit R-2');
// Freigabe: Vorschau mit Zahlbetrag, Prüfblatt, Massenermittlung
await a.getByRole('tab', { name: 'Rechnungen' }).click(); await a.locator('.lv-liste-unter', { hasText: 'R-2' }).click();
await a.locator('.re-karte').getByRole('button', { name: /Freigabepaket/ }).click();
const dv = a.locator('.fenster').filter({ hasText: 'Rechnungsfreigabe' }); await dv.waitFor(); await a.waitForTimeout(500);
const vt = await dv.locator('.bogen').innerText().catch(() => '');
ok(/Zahlbetrag/.test(vt) && /Prüfblatt/.test(vt) && /Massenermittlung/.test(vt) && /Wand: 10\*12 \+ 10\*8/.test(vt) && /1\.500,00/.test(vt), 'Vorschau: Zahlbetrag, Prüfblatt, Massenermittlung – ' + vt.replace(/\s+/g, ' ').slice(0, 300));
await a.screenshot({ path: '/tmp/pruef/rech-freigabe.png' });
const pdf = await fetch(B + '/api/druck/pdf', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ ausdruck: 'ava.freigabe', objekt: r2 }) });
ok(pdf.ok && /pdf/.test(pdf.headers.get('content-type') ?? ''), 'PDF vom Server: ' + pdf.status + ' ' + (pdf.ok ? '' : await pdf.text()));
await dv.getByRole('button', { name: 'Schließen' }).click();
// Mehrmenge im Aufmaß → Nachtrag mit derselben Leistung und dem EP des Auftrags
await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [an('aufmass', { projekt, lv, position: p1, rechenweg: '+ 50', ort: 'OG' })] }) });
await a.getByRole('tab', { name: 'Aufmaßprüfung' }).click(); await a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: '01.0010' }).first().click(); await a.locator('.am-karte').waitFor();
await a.locator('.am-karte').getByRole('button', { name: 'Nachtrag für die Mehrmenge' }).click(); await a.waitForTimeout(300);
{ const s3 = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
  const nt = s3.nachtrag.find((x) => !x.geloescht && x.werte.lv === lv), np = s3.lv_position.find((x) => !x.geloescht && x.werte.nachtrag === nt?.id && x.werte.art === 'normal');
  ok(nt && nt.werte.nummer === 'N1' && nt.werte.stand === 'angemeldet' && np && np.werte.menge === 50 && np.werte.ep === 7.5 && np.werte.kurztext === 'Wände streichen', 'Nachtrag N1 für die Mehrmenge: 50 m² × 7,50'); }
// wie bisher „In der PDF ohne LV-Position“: Zeilen der Rechnung der Firma ohne OZ – übernehmen als Positionen (rückgängig) oder Summe frei
{ const r3 = id(), zl = [{ text: 'Facharbeiter Std.', menge: 8, einheit: 'h', ep: 52.5, gp: 420, seite: 1, zeile: [0, 0, 1, 0.1] }, { text: 'Kleinmaterial', menge: 1, einheit: 'psch', ep: 35, gp: 35, seite: 1, zeile: [0, 0.1, 1, 0.2] }];
  await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-3', datum: '2026-07-01', status: 'offen', auslese: JSON.stringify({ stellen: {}, summen: {}, zeilen: zl }) }, r3)] }) });
  await a.getByRole('tab', { name: 'Rechnungen' }).click(); await a.waitForTimeout(500); await a.locator('.lv-liste-unter', { hasText: 'R-3' }).click(); await a.waitForTimeout(300);
  const box = a.locator('.re-karte .re-ohne'); await box.waitFor();
  // § 13b UStG (18.12.2026): Häkchen im Kopf – die Leiter ohne Umsatzsteuer, Zahlbetrag = netto
  { const k = a.locator('.re-karte'); const h = k.getByRole('switch', { name: /§ 13b UStG/ });
  await h.click(); await a.waitForTimeout(500); const t = await k.locator('.ava-leiter').innerText();
  ok(/Umsatzsteuer schuldet der Auftraggeber \(§ 13b UStG\)/.test(t) && !/\+ Umsatzsteuer/.test(t) && (() => { const n = /Zahlbetrag netto\s*(-?[\d.,]+)/.exec(t)?.[1], z = /§ 13b UStG\)\s*0,00 €\s*Zahlbetrag\s*(-?[\d.,]+)/.exec(t)?.[1]; return !!n && n === z; })(), '§ 13b: Leiter ohne Umsatzsteuer, Zahlbetrag = netto – ' + t.replace(/\s+/g, ' ').slice(-160));
  await h.click(); await a.waitForTimeout(400); ok(/\+ Umsatzsteuer 19 %/.test(await k.locator('.ava-leiter').innerText()), '§ 13b aus: wieder mit Umsatzsteuer'); }
  ok(/2 Zeilen · 455,00 € netto/.test(await box.innerText()) && await box.locator('tbody tr').count() === 2, 'Zeilen ohne LV-Position mit Summe');
  await box.getByRole('button', { name: 'Als Positionen ins LV' }).click(); await a.waitForTimeout(500);
  const pos = async () => (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.lv_position.filter((x) => !x.geloescht && x.werte.lv === lv && x.werte.kurztext === 'Facharbeiter Std.');
  const p3 = await pos(); ok(p3.length === 1 && p3[0].werte.oz === '01.0030' && /Übernommen: Als Positionen ins LV/.test(await box.innerText()), 'als Position 01.0030 ins LV');
  await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
  ok((await pos()).length === 0 && await box.getByRole('button', { name: /Summe frei übernehmen \(455,00/ }).count() === 1, 'Strg+Z nimmt die Positionen zurück');
  await box.getByRole('button', { name: /Summe frei übernehmen/ }).click(); await a.waitForTimeout(500);
  const r3w = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.rechnung.find((x) => x.id === r3).werte;
  ok(r3w.geprueft === 455 && r3w.pruefweg === 'ohne', 'Summe frei: 455 geprüft, ohne Aufmaß');
  // wie bisher „→ LV“: Position der Rechnung ohne Aufmaß als Nachtrag (beauftragt) mit dem EP der Rechnung ins LV – für die Kostenkontrolle
  const rz = id(); await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [an('rechnungszeile', { projekt, rechnung: r3, text: 'Zulage Ecken', menge: 4, einheit: 'St', ep: 12 }, rz)] }) });
  await a.waitForTimeout(800);
  const zt = a.locator('.re-karte .re-zeilen'); await zt.getByRole('button', { name: '→ LV' }).click(); await a.waitForTimeout(500);
  const s4 = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
  const zp = s4.lv_position.find((x) => !x.geloescht && x.werte.lv === lv && x.werte.kurztext === 'Zulage Ecken'), znt = zp && s4.nachtrag.find((x) => x.id === zp.werte.nachtrag);
  ok(zp && znt && znt.werte.stand === 'beauftragt' && s4.angebot_preis.some((x) => !x.geloescht && x.werte.position === zp.id && x.werte.ep === 12) && s4.rechnungszeile.find((x) => x.id === rz).werte.position === zp.id
    && /✓ N\d\.0010/.test(await zt.innerText()), 'Position → LV: Nachtrag beauftragt mit EP 12, Zeile zeigt ✓ ' + (zp?.werte.oz ?? '')); }
// wie bisher „Mit KI zuordnen“: Vorschlag je Zeile, gilt erst mit ✓ – die Menge kommt zur Menge laut Firma (KI-Antwort im Test vorgegeben)
{ const r4 = id(), ki = id();
  await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [an('ki_anbindung', { name: 'Claude', art: 'claude', modell: 'claude-test', aktiv: true }, ki),
    an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-4', datum: '2026-08-01', status: 'offen', auslese: JSON.stringify({ stellen: {}, summen: {}, zeilen: [{ text: 'Wände nachstreichen', menge: 12, einheit: 'm²', ep: 7.5, gp: 90, seite: 1, zeile: [0, 0, 1, 0.1] }] }) }, r4)] }) });
  await a.route('**/api/ki/text', (rt) => rt.fulfill({ json: { vorschlag: '{"zuordnung":[{"zeile":1,"oz":"01.0010","p":0.9,"grund":"gleiche Leistung"}]}', extern: true, ersetzt: 0 } }));
  await a.waitForTimeout(600); await a.locator('.lv-liste-unter', { hasText: 'R-4' }).click(); await a.waitForTimeout(300);
  const box = a.locator('.re-karte .re-ohne'); await box.getByRole('button', { name: /Mit KI zuordnen/ }).click(); await a.waitForTimeout(400);
  { const kt = await box.innerText(); ok(/→\s*01\.0010\s*Wände streichen\?\s*90\s*%/.test(kt), 'KI-Vorschlag an der Zeile – ' + kt.replace(/\s+/g, ' ')); }
  await box.getByRole('button', { name: '✓' }).click(); await a.waitForTimeout(500);
  const s5 = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
  ok(s5.rechnungsmenge.some((m) => !m.geloescht && m.werte.rechnung === r4 && m.werte.position === p1 && m.werte.menge === 12) && /→ 01\.0010 Wände streichen ✓/.test(await box.innerText())
    && await box.getByRole('button', { name: /Summe frei/ }).count() === 0, 'zugeordnet: 12 m² laut Firma an 01.0010, keine offenen Zeilen mehr');
  await a.unroute('**/api/ki/text'); }
// Auftrag ohne LV: Firma und Summe, Einzelrechnung ohne Einbehalt
await a.getByRole('tab', { name: 'Rechnungen' }).click();
await leiste.getByRole('button', { name: 'Frei vergeben …' }).click();
const ol = a.locator('.fenster').filter({ hasText: 'Frei vergeben' }); await ol.waitFor();
await ol.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(200);
ok(await ol.count() === 0, 'Frei vergeben: Abbrechen schließt das Fenster');
await leiste.getByRole('button', { name: 'Frei vergeben …' }).click(); await ol.waitFor();
ok(await ol.locator('[role=radio]').evaluateAll((L) => L.every((b) => b.scrollWidth <= b.clientWidth + 1)), 'Frei vergeben: kein Textüberlauf in den drei Arten');
ok(await ol.getByRole('radio', { name: 'Auftrag auf Grundlage eines LV' }).count() === 1 && await ol.getByRole('radio', { name: 'Rechnung ohne Auftrag' }).count() === 1, 'Ein Fenster, drei Arten');
await ol.getByRole('radio', { name: 'Auftrag ohne LV' }).click();
await ol.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: 'Maler Kunz' }).click();
await ol.getByLabel(/Auftragssumme/).fill('800'); await ol.getByLabel(/Auftragssumme/).press('Tab');
await ol.getByRole('button', { name: 'Vergeben' }).click(); await a.waitForTimeout(300);
{ const g = a.locator('.lv-liste-gruppe .lv-liste-unter.an'); ok(/Maler Kunz \(ohne LV\)/.test(await g.innerText().catch(() => '')) && /800,00/.test(await g.innerText().catch(() => '')), 'Auftrag ohne LV in der Gruppe „Ohne LV“ gewählt, Auftrag 800'); }
await leiste.getByRole('button', { name: 'Rechnung', exact: true }).click();
ok(await a.getByRole('menuitem').count() === 2 && await a.getByRole('menuitem', { name: 'Einzelrechnung (ohne LV)' }).count() === 1, 'ohne LV: nur Einzel- und Stundenlohnrechnung');
await a.getByRole('menuitem', { name: 'Einzelrechnung (ohne LV)' }).click();
const f2 = a.locator('.fenster').filter({ hasText: 'Rechnung prüfen' }); await f2.waitFor();
await f2.getByLabel('gefordert netto').fill('300'); await f2.getByLabel('gefordert netto').press('Tab');
ok(await f2.getByLabel('Einb. %').count() === 0 && await f2.locator('.re-schritte button').count() === 4, 'Einzelrechnung: ohne Einbehalt im Kopf, ohne Schritt „Wie prüfen?“');
await f2.getByRole('button', { name: '2 Leistung' }).click();
await f2.getByLabel('geprüfter Betrag netto in €').fill('280'); await f2.getByLabel('geprüfter Betrag netto in €').press('Tab'); await a.waitForTimeout(200);
await f2.getByRole('button', { name: '3 Abzüge' }).click();
const l2 = await f2.locator('.ava-leiter').innerText();
ok(/Leistungsstand netto \(Prüfung\)\s*280,00/.test(l2) && !/Einbehalt/.test(l2) && /Zahlbetrag netto\s*280,00/.test(l2) && /Kürzung\s*-20,00/.test(l2), 'Einzelrechnung: 280 geprüft, kein Einbehalt, Kürzung 20 – ' + l2.replace(/\s+/g, ' '));
await f2.getByRole('button', { name: '4 Freigabe' }).click(); await f2.getByRole('button', { name: 'Fertig' }).click();
// Rechnung ohne Auftrag (wie bisher): je Firma gesammelt, oben in der Liste, gleich mit der ersten Rechnung; „In einen Auftrag umwandeln“
await leiste.getByRole('button', { name: 'Frei vergeben …' }).click();
{ const f = a.locator('.fenster').filter({ hasText: 'Frei vergeben' }); await f.waitFor(); await f.getByRole('radio', { name: 'Rechnung ohne Auftrag' }).click();
  await f.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: 'Maler Kunz' }).click();
  // erst die Angaben der Rechnung im Fenster, angelegt bei „Rechnung anlegen“ (Entscheidung 15.12.2026)
  await f.getByLabel('Rechnungsnr.').fill('R-77'); await f.getByLabel('gefordert netto').fill('783,75'); await f.getByLabel('gefordert netto').press('Tab');
  await f.getByRole('button', { name: 'Rechnung anlegen' }).click(); await a.waitForTimeout(600);
  ok(await a.locator('.fenster').filter({ hasText: 'Rechnung prüfen' }).count() === 0, 'Rechnung ohne Auftrag: kein Assistent von selbst');
  { const r = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.rechnung.find((x) => !x.geloescht && x.werte.nummer === 'R-77');
    ok(r && r.werte.betrag === 783.75 && r.werte.art === 'einzel', 'Rechnung mit Nr. und Forderung aus dem Fenster angelegt'); }
  { const g = await a.locator('.lv-liste-gruppe').innerText().catch(() => '');
    ok(/Ohne LV/.test(g) && /Maler Kunz · 1\. Rechnung|Maler Kunz · .*Rechnung/.test(g) && !(await a.locator('.lv-liste-lv', { hasText: '(ohne Auftrag)' }).count()), 'Gruppe „Ohne LV“: die Rechnung direkt, kein Ordner je Firma: ' + g.replace(/\s+/g, ' ')); }
  // Doppelklick auf die Rechnung öffnet sie im großen Fenster – bearbeitbar (15.12.2026: vorher geschah nichts)
  { const z = a.locator('.lv-liste-gruppe .lv-liste-unter', { hasText: 'Rechnung' }).last(); if (await z.count()) { await z.dblclick(); await a.waitForTimeout(600);
      const fw = a.locator('.schwebefenster, .sf').filter({ hasText: /Rechnung/ }).last();
      ok(await fw.count() === 1 && await fw.locator('input:not([disabled])').count() > 0, 'Doppelklick auf die Rechnung: großes Fenster, bearbeitbar');
      await a.keyboard.press('Escape'); await a.waitForTimeout(200); const x = fw.getByRole('button', { name: /Schließen|×|✕/ }).first(); if (await fw.count() && await x.count()) await x.click().catch(() => {}); await a.waitForTimeout(200); }
    else ok(false, 'keine Rechnungszeile unter dem LV'); }
  // Sammel-LVs nur, wo sie hingehören (15.12.2026): nicht unter Leistungsverzeichnis, Versand & Rücklauf, Aufmaßprüfung; unter Aufträge erst als Auftrag
  { const zu = async (ansicht) => { await a.goto(`${B}/?app=ava&ansicht=${ansicht}`); await a.waitForTimeout(1500); return a.locator('.platz-mitte, .platz-links').allInnerTexts().then((x) => x.join(' ')); };
    for (const v of ['lv', 'versand', 'aufmass']) { const tx = await zu(v); ok(!/\(ohne Auftrag\)|\(ohne LV\)/.test(tx), `${v}: keine LVs ohne Positionen`); }
    const tx = await zu('auftraege'); ok(!/\(ohne Auftrag\)/.test(tx), 'Aufträge: keine Rechnungen ohne Auftrag');
    await zu('rechnungen'); await a.locator('.lv-liste-gruppe .lv-liste-unter', { hasText: 'Maler Kunz ·' }).first().click(); await a.waitForTimeout(400); }
  const lvs = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.lv.filter((x) => !x.geloescht && x.werte.ohne_auftrag);
  ok(lvs.length === 1, 'je Firma ein Eintrag „ohne Auftrag“');
  await leiste.getByRole('button', { name: 'In einen Auftrag umwandeln' }).click(); await a.waitForTimeout(400);
  ok(!(await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.lv.some((x) => !x.geloescht && x.werte.ohne_auftrag), 'In einen Auftrag umwandeln'); }
// Rechnung ohne Auftrag mit Positionen → „Ein LV daraus machen“ (16.12.2026): eigenes LV, vergeben, die Rechnung als Schlussrechnung dazu
{ const sl = id(), sa = id(), r9 = id(), zl = [{ text: 'Estrich CT-C25', menge: 80, einheit: 'm2', ep: 24, gp: 1920, seite: 1, zeile: [0, 0, 1, 0.1] }, { text: 'Randdämmstreifen', menge: 60, einheit: 'm', ep: 1.5, gp: 90, seite: 1, zeile: [0, 0.1, 1, 0.2] }];
  await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [
    an('lv', { projekt, name: 'Maler Kunz (ohne Auftrag)', status: 'vergeben', ohne_lv: true, ohne_auftrag: true, ve_prozent: 0, ma_prozent: 0 }, sl), an('angebot', { projekt, lv: sl, bieter: k1, beauftragt: true }, sa),
    an('rechnung', { projekt, lv: sl, firma: k1, art: 'einzel', nummer: 'R-90', datum: '2026-12-10', status: 'offen', auslese: JSON.stringify({ stellen: {}, summen: {}, zeilen: zl }) }, r9)] }) });
  await a.goto(`${B}/?app=ava&ansicht=rechnungen`); await a.waitForTimeout(1500);
  await a.locator('.lv-liste-gruppe .lv-liste-unter', { hasText: 'Maler Kunz ·' }).first().click(); await a.waitForTimeout(400);
  const box = a.locator('.re-karte .re-ohne'); await box.waitFor();
  ok(await box.getByRole('button', { name: 'Als Positionen ins LV' }).count() === 0 && await box.getByRole('button', { name: 'Ein LV daraus machen' }).count() === 1, 'Rechnung ohne Auftrag: „Ein LV daraus machen“ statt „ins LV“');
  await box.getByRole('button', { name: 'Ein LV daraus machen' }).click(); await a.waitForTimeout(800);
  const s9 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte, re9 = s9.rechnung.find((x) => x.id === r9), neu = s9.lv.find((x) => x.id === re9.werte.lv);
  const pos9 = s9.lv_position.filter((x) => !x.geloescht && x.werte.lv === neu?.id), auf9 = s9.angebot.find((x) => !x.geloescht && x.werte.lv === neu?.id && x.werte.beauftragt);
  ok(neu && !neu.werte.ohne_lv && pos9.length === 2 && auf9?.werte.bieter === k1 && re9.werte.art === 'schluss', `eigenes LV mit 2 Positionen, an Maler Kunz vergeben, Rechnung als Schlussrechnung (${neu?.werte.name})`);
  ok(s9.lv.find((x) => x.id === sl)?.geloescht === true, 'das leere Sammel-LV ist weg');
  ok(s9.rechnungsmenge.filter((x) => !x.geloescht && x.werte.rechnung === r9).map((x) => x.werte.menge).sort((x, y) => x - y).join() === '60,80', 'Menge laut Firma je Position'); }
// LV frei vergeben (ohne Angebotsverfahren): Preise wie geschätzt, eine davon eingetippt
{ const lv2 = id(), q1 = id(), q2 = id();
  await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [an('lv', { projekt, nummer: '040', name: 'Bodenbelag' }, lv2),
    an('lv_position', { projekt, lv: lv2, oz: '01.0010', art: 'normal', kurztext: 'Parkett verlegen', menge: 50, einheit: 'm²', ep: 40 }, q1),
    an('lv_position', { projekt, lv: lv2, oz: '01.0020', art: 'normal', kurztext: 'Sockelleisten', menge: 60, einheit: 'm', ep: 6 }, q2)] }) });
  await a.waitForTimeout(1500);
  await leiste.getByRole('button', { name: 'Frei vergeben …' }).click();
  const f = a.locator('.fenster').filter({ hasText: 'Frei vergeben' }); await f.waitFor();
  await f.getByRole('radio', { name: 'Auftrag auf Grundlage eines LV' }).click();
  await f.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: 'Maler Kunz' }).click();
  await f.getByLabel('Leistungsverzeichnis').click().catch(() => {}); const opt = a.getByRole('option', { name: /040 Bodenbelag/ }); if (await opt.count()) await opt.click();
  await f.getByRole('radio', { name: 'Preise eintippen' }).click();
  await f.getByLabel('EP 01.0010').fill('38'); await f.getByLabel('EP 01.0010').press('Tab');
  await f.getByRole('button', { name: 'Vergeben' }).click(); await a.waitForTimeout(800);
  const S = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte, ang = S.angebot.find((x) => !x.geloescht && x.werte.lv === lv2 && x.werte.beauftragt);
  const pr = (pos) => S.angebot_preis.find((x) => !x.geloescht && x.werte.angebot === ang?.id && x.werte.position === pos)?.werte.ep;
  ok(!!ang && ang.werte.bieter === k1 && pr(q1) === 38 && pr(q2) === 6, `LV frei vergeben: Auftrag an die Firma, eingetippter und geschätzter Preis (${pr(q1)} / ${pr(q2)})`); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
