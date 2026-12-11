// LV löschen mit der Kette (Daten wie rech.mjs) – vorher: Rechnungen: Leiste, neue Rechnung mit Sperre der Kette, Schritt für Schritt (Stundenlohn mit Zeilen, freier Zahlbetrag mit Pflichtgrund,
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
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis' }).click();
const rz = a.locator('.lvt-lv:not(.offen)', { hasText: 'Malerarbeiten' }); if (await rz.count()) await rz.first().click(); await a.waitForTimeout(300);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Löschen', exact: true }).click();   // wie bisher über die Menüleiste
const d = a.locator('.fenster').filter({ hasText: 'Leistungsverzeichnis löschen' }); await d.waitFor();
const t = await d.innerText();
// wie bisher (12.11.2026): mit Angeboten, Auftrag oder Rechnungen bleibt die Kette – gelöscht wird nur das LV, nach Eintippen der LV-Nummer
ok(/3 Positionen/.test(t) && /1 Angebot/.test(t) && /Auftrag/.test(t) && /2 Rechnungen/.test(t) && /Bleibt unverändert/.test(t), 'Kette gezeigt: ' + t.replace(/\s+/g, ' ').slice(0, 240));
ok(await d.getByRole('button', { name: 'LV löschen' }).isDisabled() && await d.getByRole('button', { name: 'Archivieren statt löschen' }).count() === 1, 'erst nach Eintippen der LV-Nummer; „Archivieren statt löschen“ angeboten');
await d.getByLabel('LV-Nummer zum Bestätigen').fill('034'); await d.getByRole('button', { name: 'LV löschen' }).click(); await a.waitForTimeout(500);
const z = async () => { const s = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte; const l = s.lv.find((x) => x.id === lv);
  return { weg: !!l?.werte.lv_weg, papierkorb: !!l?.geloescht, pos: s.lv_position.filter((x) => x.werte.lv === lv && !x.geloescht).length, re: s.rechnung.filter((x) => x.werte.lv === lv && !x.geloescht).length, ang: s.angebot.filter((x) => x.werte.lv === lv && !x.geloescht).length }; };
let s1 = await z();
ok(s1.weg && !s1.papierkorb && s1.pos === 3 && s1.re === 2 && s1.ang === 1, 'nur das LV ist „gelöscht“ – Angebote, Auftrag, Rechnungen bleiben: ' + JSON.stringify(s1));
ok(await a.locator('.lvt-lv', { hasText: 'Malerarbeiten' }).count() === 0, 'in der Ausschreibung (LV) steht es nicht mehr');
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.waitForTimeout(600);
ok(await a.locator('.lvt-lv', { hasText: 'Malerarbeiten' }).locator('.lvt-weg').count() >= 1, 'unter Angebote steht es weiter – mit „LV gelöscht“');
// unter „Aufträge“ steht, dass das LV gelöscht ist – mit „LV wiederherstellen“
await a.locator('.lvt-lv', { hasText: 'Malerarbeiten' }).first().click(); await a.locator('.seitenliste, .platz-links').getByText('Aufträge', { exact: true }).first().click(); await a.waitForTimeout(700);
ok(await a.getByRole('button', { name: 'LV wiederherstellen' }).count() === 1, 'Aufträge: Hinweis „LV gelöscht“ mit „LV wiederherstellen“');
await a.getByRole('button', { name: 'LV wiederherstellen' }).click(); await a.waitForTimeout(400);
s1 = await z();
ok(!s1.weg, 'Klick auf „LV gelöscht ↩“ stellt es wieder her');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
