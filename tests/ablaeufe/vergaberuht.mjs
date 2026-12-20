// Vergabe aufheben wie im bisherigen Bauportal (11.12.2026): mit Nachtrag und Rechnung wird nur die Beauftragung aufgehoben – nach Eintippen
// des Firmennamens. Auftrag, Nachtrag und Rechnung bleiben, ruhen aber; „Wieder beauftragen“ holt alles zurück.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const projekt = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.projekt[0].id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const lv = id(), k1 = id(), p1 = id(), ag = id(), n1 = id(), nt = id(), np = id(), re = id();
const bef = [an('kontakt', { name: 'Maler Ruht', art: 'firma' }, k1),
  an('lv', { projekt, nummer: '078', name: 'Ruhender Auftrag', status: 'vergeben' }, lv),
  an('lv_position', { projekt, lv, oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', menge: 10, einheit: 'm²', ep: 8 }, p1),
  an('angebot', { projekt, lv, bieter: k1, eingang: '2026-04-01', beauftragt: true, auftragsdatum: '2026-04-10' }, ag), an('angebot_preis', { projekt, angebot: ag, position: p1, ep: 7.5 }),
  an('nachtrag', { projekt, lv, nummer: 'N1', name: 'Zusatzanstrich', stand: 'beauftragt' }, n1),
  an('lv_position', { projekt, lv, nachtrag: n1, oz: 'N1', art: 'titel', kurztext: 'Zusatzanstrich' }, nt),
  an('lv_position', { projekt, lv, nachtrag: n1, oz: 'N1.0010', art: 'normal', kurztext: 'Sockel streichen', menge: 5, einheit: 'm', ep: 4 }, np),
  an('rechnung', { projekt, lv, firma: k1, art: 'abschlag', nummer: 'R-1', datum: '2026-05-01', geprueft: 50, einbehalt: 5, status: 'geprueft', pruefweg: 'ohne' }, re)];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis' }).click();
const rz = a.locator('.lvt-lv:not(.offen)', { hasText: 'Ruhender Auftrag' }); if (await rz.count()) await rz.first().click(); await a.waitForTimeout(300);
const seite = (n) => a.locator('.seitenliste, .platz-links').getByText(n, { exact: true }).first().click();
await seite('Aufträge'); await a.waitForTimeout(700);
const snap = async () => { const s = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
  return { beauftragt: ((x) => !!x && !x.geloescht && x.werte.beauftragt === true)(s.angebot.find((x) => x.id === ag)), ruht: s.lv.find((x) => x.id === lv)?.werte.auftrag_ruht ?? null, status: s.lv.find((x) => x.id === lv)?.werte.status,
    re: !s.rechnung.find((x) => x.id === re)?.geloescht, nt: !s.nachtrag.find((x) => x.id === n1)?.geloescht, datum: s.angebot.find((x) => x.id === ag)?.werte.auftragsdatum }; };
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Vergabe aufheben' }).click();
const d = a.getByRole('dialog', { name: 'Vergabe aufheben' }); await d.waitFor();
const t = (await d.innerText()).replace(/\s+/g, ' ');
ok(/Maler Ruht/.test(t) && /1 Nachtrag/.test(t) && /1 Rechnung/.test(t) && /Bleibt, ruht aber/.test(t), 'Fenster zeigt, was aufgehoben wird und was ruht: ' + t.slice(0, 200));
ok(await d.getByRole('button', { name: 'Beauftragung aufheben' }).isDisabled(), 'mit Rechnung: erst nach Eintippen des Firmennamens');
await d.getByLabel(/Zum Bestätigen „/).fill('maler ruht'); await d.getByRole('button', { name: 'Beauftragung aufheben' }).click(); await a.waitForTimeout(600);
let s = await snap();
ok(!s.beauftragt && s.ruht === ag && s.status === 'versendet' && s.re && s.nt && s.datum, 'nur die Beauftragung ist aufgehoben – Nachtrag, Rechnung und Auftragsdatum bleiben: ' + JSON.stringify(s));
const hin = a.locator('.ruht-hinweis'); await hin.waitFor();
ok(/Maler Ruht/.test(await hin.innerText()) && /1 Nachtrag und 1 Rechnung ruhen/.test((await hin.innerText()).replace(/\s+/g, ' ')), 'Aufträge: Hinweis, dass der Auftrag ruht – ' + (await hin.innerText()).replace(/\s+/g, ' ').slice(0, 160));
await seite('Leistungsverzeichnis'); await a.waitForTimeout(700);
ok(await a.locator('.lvt-zeilen .lvt-zeile', { hasText: 'Sockel streichen' }).count() === 0 && await a.locator('.lvt-zeilen .lvt-zeile', { hasText: 'Wände streichen' }).count() === 1, 'LV bearbeiten: die Nachtragsposition steht nicht in der Ausschreibung');
await seite('Kostenkontrolle'); await a.waitForTimeout(800);
{ const zeile = a.locator('tr, .lvt-zeile', { hasText: 'Ruhender Auftrag' }).first(); const kt = (await zeile.innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(kt && !/50,00/.test(kt), 'Kostenkontrolle: die Rechnung zählt nicht – ' + kt.slice(0, 140)); }
await seite('Aufträge'); await a.waitForTimeout(600);
await a.locator('.ruht-hinweis').getByRole('button', { name: 'Wieder beauftragen' }).click(); await a.waitForTimeout(600);
s = await snap();
ok(s.beauftragt && !s.ruht && s.status === 'vergeben' && s.datum === '2026-04-10', 'Wieder beauftragen: Auftrag wie vorher – ' + JSON.stringify(s));
ok(await a.locator('.ruht-hinweis').count() === 0 && await a.locator('.lvt-zeilen .lvt-zeile', { hasText: 'Sockel streichen' }).count() === 1, 'der Hinweis ist weg, der Nachtrag steht wieder im Auftrag');
// Auftrag löschen (12.12.2026): nur der Auftrag mit seinem Baum, das LV bleibt; Rechnungen mit Warnung; wiederherstellen
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Löschen …' }).click();
// Löschassistent (17.12.2026): am beauftragten Angebot, Nachtrag und Rechnung hängen daran – vorgewählt mit allem; Rückgängig holt alles zurück
{ const dl = a.getByRole('dialog', { name: 'Löschen' }); await dl.waitFor(); const t2 = (await dl.innerText()).replace(/\s+/g, ' ');
  ok(/beauftragt/.test(t2) && /Nachtrag/.test(t2) && /Rechnung/.test(t2), 'Auftrag löschen: die Kette mit Nachtrag und Rechnung – ' + t2.slice(0, 200));
  const best = dl.getByLabel(/Zur Bestätigung eintippen/); if (await best.count()) { const soll = /„([^“]+)“/.exec(await dl.getByText(/Zur Bestätigung eintippen/).innerText())?.[1] ?? ''; await best.fill(soll); }
  await dl.getByRole('button', { name: /in den Papierkorb/ }).click(); await a.waitForTimeout(600); }
s = await snap();
ok(!s.beauftragt && !s.nt && !s.re && s.status === 'versendet', 'gelöscht: Auftrag mit Nachtrag und Rechnung, das LV steht wieder in der Ausschreibung – ' + JSON.stringify(s));
await a.keyboard.press('Control+z'); await a.waitForTimeout(800);
s = await snap();
ok(s.beauftragt && s.nt && s.re && s.status === 'vergeben' && s.datum === '2026-04-10', 'Rückgängig: mit Nachtrag, Rechnung und Auftragsdatum – ' + JSON.stringify(s));
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
