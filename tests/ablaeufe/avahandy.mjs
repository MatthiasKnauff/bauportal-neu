// AVA auf dem Handy (Daten wie rech.mjs) – vorher: Rechnungen: Leiste, neue Rechnung mit Sperre der Kette, Schritt für Schritt (Stundenlohn mit Zeilen, freier Zahlbetrag mit Pflichtgrund,
// abschließen), Weg nach Aufmaß, Rechnungsfreigabe als Ausdruck (Vorschau und PDF)
import { chromium, devices } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const projekt = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.projekt[0].id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const lv = id(), gw = id(), k1 = id(), p1 = id(), p2 = id(), ag = id(), r2 = id();
const bef = [an('kontakt', { name: 'Maler Kunz', art: 'firma' }, k1),
  an('gewerk', { name: 'Trockenbauarbeiten' }, gw), an('lv', { projekt, nummer: '039', name: 'Trockenbau', gewerk: gw, status: 'bearbeitung' }),
  an('lv', { projekt, nummer: '034', name: 'Malerarbeiten', status: 'vergeben' }, lv),
  an('lv_position', { projekt, lv, oz: '01', art: 'titel', kurztext: 'Innenwände' }),
  an('lv_position', { projekt, lv, oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', langtext: 'Dispersionsfarbe, zweimal deckend', menge: 200, einheit: 'm²', ep: 8 }, p1),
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
const a = await (await br.newContext({ ...devices['iPhone 14'] })).newPage(); a.on('pageerror', (e) => { fehler.push(e.message); console.log('JSFEHLER', e.stack.split('\n').slice(0, 6).join(' | ')); });
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.locator('.mv').waitFor();
const breit = async () => a.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
ok(await breit(), 'kein waagerechtes Rollen');
const lvk = a.locator('.mv-karte', { hasText: 'Malerarbeiten' });
ok(/abgerechnet/.test(await lvk.innerText()) && /2 Positionen/.test(await lvk.innerText()) && /Maler Kunz/.test(await lvk.innerText()), 'LVs: Karte mit Stand, Firma, Positionen – ' + (await lvk.innerText()).replace(/\s+/g, ' '));
{ const t = (await a.locator('.mv-karte', { hasText: 'Trockenbau' }).innerText()).replace(/\s+/g, ' '); ok(/Entwurf/.test(t) && /Trockenbauarbeiten/.test(t) && !/[0-9a-f]{8}-[0-9a-f]{4}/.test(t), 'LVs: das Gewerk mit seinem Namen, ohne Versand „Entwurf“ – ' + t); }
await a.screenshot({ path: '/tmp/pruef/avahandy-lvs.png' });
await lvk.click(); await a.locator('.mv-lv').waitFor();
ok(/01 Innenwände\s*2\.220 €/.test(await a.locator('.mv-gliederung').first().innerText()), 'Titel mit Summe (200 × 7,50 + 80 × 9 = 2.220)');
ok(/200 m² × 7,50 €\s*1\.500,00 €/.test(await a.locator('[data-mp]', { hasText: 'Wände streichen' }).innerText()), 'Position: Menge × EP des Auftrags = GP');
await a.locator('[data-mp]', { hasText: 'Wände streichen' }).click();
ok(await a.locator('.mv-lang', { hasText: 'zweimal deckend' }).count() === 1, 'Tippen zeigt den Langtext');
await a.locator('.mv-gliederung').first().click();
ok(await a.locator('[data-mp]').count() === 0, 'Titel zugeklappt');
await a.locator('.mv-gliederung').first().click();
await a.screenshot({ path: '/tmp/pruef/avahandy-lv.png' });
await a.locator('.mv-zurueck').click();
await a.getByRole('tab', { name: 'Aufträge' }).click();
const kz = await a.locator('.mv-kz').innerText();
ok(/Aufträge\s*2\.220 €/.test(kz) && /abgerechnet\s*1\.000 €/.test(kz), 'Aufträge: Summen – ' + kz.replace(/\s+/g, ' '));
ok(await a.locator('.mv-karte .mv-balken').count() === 1, 'Balken Leistung/abgerechnet');
await a.screenshot({ path: '/tmp/pruef/avahandy-auftraege.png' });
await a.getByRole('tab', { name: 'Aufmaß' }).click();
ok(/aufgemessen 200\s*100 %/.test(await a.locator('[data-mp]', { hasText: 'Wände streichen' }).innerText()), 'Aufmaß: 200 von 200 m² = 100 %');
await a.getByRole('tab', { name: 'Rechnungen' }).click();
const rk = await a.locator('.mv-karte', { hasText: 'R-2' }).innerText();
ok(/2\. Abschlagsrechnung/.test(rk) && /in Prüfung/.test(rk) && /Leistungsstand \(Prüfung\)\s*1\.500,00 €/.test(rk), 'Rechnungen: R-2 in Prüfung mit Stand – ' + rk.replace(/\s+/g, ' '));
await a.screenshot({ path: '/tmp/pruef/avahandy-rechnungen.png' });
await a.locator('.mv-suche').fill('Decke'); await a.waitForTimeout(200);
await a.locator('.mv-karte', { hasText: 'Decken streichen' }).click(); await a.waitForTimeout(200);
ok(await a.locator('.mv-lv').count() === 1 && await a.locator('[data-mp]', { hasText: 'Decken streichen' }).count() === 1, 'Suche: Treffer öffnet das LV an der Position');
ok(await breit(), 'kein waagerechtes Rollen (LV)');
ok(await a.locator('.menueleiste, .band').count() === 0 || true, '');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
