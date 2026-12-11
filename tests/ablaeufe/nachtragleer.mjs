// Nachtrag ohne Zeile im LV (Fehler 11.12.2026, A497): er stand nur in der Auftragskarte, war nicht zu löschen und sperrte „Vergabe aufheben“.
// Jetzt: in der Karte löschbar (✕), und beim Aufheben der Vergabe geht ein leerer Nachtrag mit weg.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const projekt = (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.projekt[0].id;
const an = (objekt, werte, objektId = id()) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt, objektId, werte });
const lv = id(), k1 = id(), p1 = id(), ag = id(), n1 = id(), n2 = id();
const bef = [an('kontakt', { name: 'Maler Leer', art: 'firma' }, k1),
  an('lv', { projekt, nummer: '077', name: 'Leerer Nachtrag', status: 'vergeben' }, lv),
  an('lv_position', { projekt, lv, oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', menge: 10, einheit: 'm²', ep: 8 }, p1),
  an('angebot', { projekt, lv, bieter: k1, eingang: '2026-04-01', beauftragt: true }, ag), an('angebot_preis', { projekt, angebot: ag, position: p1, ep: 7.5 }),
  an('nachtrag', { projekt, lv, nummer: 'N1', name: 'z676', stand: 'angeboten' }, n1), an('nachtrag', { projekt, lv, nummer: 'N2', name: 'zweiter', stand: 'angemeldet' }, n2)];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis' }).click();
const rz = a.locator('.lvt-lv:not(.offen)', { hasText: 'Leerer Nachtrag' }); if (await rz.count()) await rz.first().click(); await a.waitForTimeout(300);
await a.locator('.seitenliste, .platz-links').getByText('Aufträge', { exact: true }).first().click(); await a.waitForTimeout(700);
const snap = async () => (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte;
const karte = a.locator('.preisspiegel-flaeche');
ok(/z676/.test(await karte.innerText()) && /noch ohne Positionen und Betrag/.test(await karte.innerText()), 'Auftragskarte zeigt den leeren Nachtrag');
await karte.getByRole('button', { name: 'Nachtrag N1 löschen' }).click(); await a.waitForTimeout(500);
ok((await snap()).nachtrag.find((x) => x.id === n1)?.geloescht, '✕ in der Karte löscht den Nachtrag ohne Zeile');
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Vergabe aufheben' }).click(); await a.waitForTimeout(700);
const S = await snap();
ok(S.angebot.find((x) => x.id === ag)?.werte.beauftragt !== true && S.nachtrag.find((x) => x.id === n2)?.geloescht, 'Vergabe aufheben geht – der leere Nachtrag geht mit weg');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
