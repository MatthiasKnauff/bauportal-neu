// Verwaltung → KI → „Lesen prüfen …“ (30.12.2026): elf erfundene Unterlagen gehen über den KI-Ausgang (hier beantwortet der Ablauf die Fragen selbst); gezählt
// wird, was richtig, falsch und nicht gelesen ist. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000', ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }, fehler = [];
const br = await chromium.launch(), a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const ki = crypto.randomUUID(); await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'ki_anbindung', art: 'anlegen', objektId: ki, werte: { name: 'Prüf-KI', art: 'ollama', adresse: 'http://ollama.test:11434', modell: 'testmodell', aktiv: true } }] } });
const gefragt = [];
await a.route('**/api/ki/text', async (x) => {
  const f = x.request().postDataJSON(); gefragt.push(f);
  const v = f.aufgabe === 'raeume_lesen' ? (f.text.includes('WoFlV') ? '```json\n{"raeume":[{"geschoss":"Erdgeschoss","name":"Wohnen","flaeche":24.7},{"geschoss":"","name":"Summe Erdgeschoss","flaeche":46.13}]}\n```' : 'Das kann ich leider nicht lesen.')
    : f.aufgabe === 'material_deuten' ? '{"nr":3,"p":0.8,"grund":"steht da"}'
      : f.text.includes('ENERGIEAUSWEIS') ? '{"angaben":[{"kennung":"baujahr","wert":1974,"stelle":"Baujahr Gebäude: 1974"},{"kennung":"heizung","wert":"waermepumpe","stelle":"Umstellung auf eine Wärmepumpe"},{"kennung":"lueftung","wert":"keine","stelle":"ausgedachte Stelle"}]}' : '{"angaben":[]}';
  await x.fulfill({ json: { vorschlag: v, extern: false, ersetzt: 0, euro: 0 } });
});
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.getByRole('tab', { name: 'KI', exact: true }).click(); await a.locator('.platz-mitte tbody tr').filter({ hasText: 'Prüf-KI' }).first().click();
await a.getByRole('button', { name: 'Lesen prüfen …' }).click(); const d = a.getByRole('dialog', { name: 'Wie gut liest diese KI?' }); await d.waitFor();
ok(gefragt.length === 0 && /11 Anfragen/.test(await d.innerText()), 'gefragt wird erst nach dem Klick');
await d.getByRole('button', { name: 'Prüfen', exact: true }).click(); await d.getByRole('button', { name: 'Noch einmal prüfen' }).waitFor({ timeout: 20000 }); const t = (await d.innerText()).replace(/\s+/g, ' ');
ok(gefragt.length === 11 && gefragt.every((f) => f.anbindung === ki && !f.projekte?.length), 'elf Anfragen an genau diese KI, ohne Projekt');
ok(/4 von \d\d\)/.test(t) && /3 falsche Vorschläge/.test(t) && /1 vom Bauportal aussortiert/.test(t), 'gezählt ist richtig, falsch und aussortiert · ' + t.slice(0, 900));
ok(/falsch: Heizung: Wärmepumpe/.test(t) && /falsch: Summe Erdgeschoss 46,13 m²/.test(t) && /fehlt: Schlafen 14,32 m²/.test(t) && /Unterlage ohne Angaben nichts erfinden ja/.test(t), 'je Unterlage steht, was fehlt und was falsch ist; eine unlesbare Antwort hat nichts gelesen');
ok(await d.locator('.kip-laeufe tbody tr').count() === 1 && /Prüf-KI · testmodell/.test(await d.locator('.kip-laeufe').innerText()), 'der Lauf ist auf dem Gerät gemerkt');
ok(await a.evaluate(() => { const x = document.querySelector('.fenster'); return !!x && [...x.querySelectorAll('table')].every((y) => y.scrollWidth <= x.clientWidth + 1); }), 'die Tabellen passen in das Fenster'); await a.screenshot({ path: '/tmp/pruef/kipruefung.png' });
await d.getByRole('button', { name: 'Schließen' }).click(); await d.waitFor({ state: 'detached' });
// mitten im Lauf abgebrochen: keine weitere Anfrage, kein Eintrag
await a.unroute('**/api/ki/text'); let n = 0; await a.route('**/api/ki/text', async (x) => { n++; await new Promise((f) => setTimeout(f, 400)); await x.fulfill({ json: { vorschlag: '{}', extern: false, ersetzt: 0, euro: 0 } }).catch(() => {}); });
await a.getByRole('button', { name: 'Lesen prüfen …' }).click(); await d.getByRole('button', { name: 'Prüfen', exact: true }).click(); await a.waitForTimeout(600); await d.getByRole('button', { name: 'Abbrechen' }).click(); const bis = n; await a.waitForTimeout(1200);
ok(n <= bis && n < 4, `abgebrochen: nach ${n} Anfragen ist Schluss`);
await a.getByRole('button', { name: 'Lesen prüfen …' }).click(); ok(await d.locator('.kip-laeufe tbody tr').count() === 1, 'ein abgebrochener Lauf zählt nicht');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | ')); await br.close();
