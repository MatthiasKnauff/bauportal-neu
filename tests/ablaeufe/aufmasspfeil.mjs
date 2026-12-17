// Aufmaßprüfung (Wunsch 11.12.2026): die Pfeile zwischen „lt. Firma“ und dem geprüften Stand lassen sich hin und her tippen – nach → steht
// an derselben Stelle ↩, das genau diesen Schritt zurücknimmt; danach steht wieder →.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const projekt = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.projekt[0].id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const lv = id(), k1 = id(), p1 = id(), ag = id(), re = id();
const bef = [an('kontakt', { name: 'Maler Pfeil', art: 'firma' }, k1),
  an('lv', { projekt, nummer: '079', name: 'Pfeile hin und her', status: 'vergeben' }, lv),
  an('lv_position', { projekt, lv, oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', menge: 10, einheit: 'm²', ep: 8 }, p1),
  an('angebot', { projekt, lv, bieter: k1, eingang: '2026-04-01', beauftragt: true, auftragsdatum: '2026-04-10' }, ag), an('angebot_preis', { projekt, angebot: ag, position: p1, ep: 7.5 }),
  an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-1', datum: '2026-05-01', status: 'offen', pruefweg: 'aufmass' }, re),
  an('rechnungsmenge', { projekt, rechnung: re, position: p1, menge: 4 })];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis' }).click();
const rz = a.locator('.lvt-lv:not(.offen)', { hasText: 'Pfeile hin und her' }); if (await rz.count()) await rz.first().click(); await a.waitForTimeout(300);
await a.locator('.seitenliste, .platz-links').getByText('Aufmaßprüfung', { exact: true }).first().click(); await a.waitForTimeout(900);
const zeile = a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: 'Wände streichen' }).first();
const aufmass = async () => (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.aufmass.filter((x) => x.werte.position === p1 && !x.geloescht).length;
const hin = zeile.getByRole('button', { name: /Menge der Firma übernehmen/ }), her = zeile.getByRole('button', { name: /^Zurück: geprüft/ });
ok(await hin.count() === 1 && await her.count() === 0, 'weicht ab: → steht da');
await hin.click(); await a.waitForTimeout(500);
ok(await aufmass() === 1 && await hin.count() === 0 && await her.count() === 1, '→ übernommen: an derselben Stelle steht ↩ ');
await her.click(); await a.waitForTimeout(500);
ok(await aufmass() === 0 && await hin.count() === 1 && await her.count() === 0, '↩ nimmt genau diesen Schritt zurück – → steht wieder da');
await hin.click(); await a.waitForTimeout(500);
ok(await aufmass() === 1 && await her.count() === 1, 'und wieder hin');
// die letzte, ungeprüfte Rechnung lässt sich auch hier löschen (16.12.2026) – ein Rückgängig holt sie zurück
{ const l = a.getByRole('toolbar', { name: 'Menüleiste' }); const k = l.getByRole('button', { name: 'Löschen …' });
  ok(await k.count() === 1, 'Aufmaß: „Rechnung in den Papierkorb“ bei der letzten offenen Rechnung'); await k.click(); await a.waitForTimeout(500);
  // Löschassistent (17.12.2026): die Rechnung mit ihrem Aufmaß vorgewählt
  const dl = a.getByRole('dialog', { name: 'Löschen' }); await dl.waitFor(); await dl.getByRole('button', { name: /in den Papierkorb/ }).click(); await a.waitForTimeout(500);
  const S = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
  const lvId = S.lv_position.find((q) => q.id === p1)?.werte.lv;
  ok(S.rechnung.filter((x) => !x.geloescht && x.werte.lv === lvId).length === 0, 'Rechnung gelöscht');
  ok(S.aufmass.filter((x) => !x.geloescht && x.werte.lv === lvId).length === 0, 'ihr Aufmaß ist mit weg (16.12.2026)'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
