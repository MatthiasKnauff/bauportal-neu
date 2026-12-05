// Vor Ort erkennen (iPhone-Kurzbefehl, wie bisher): unter Mein Konto einrichten, persönliche Adresse, Meldung an der Baustelle →
// Besuch (nur Projekt, Tag, Uhrzeit) und Tagesbericht angelegt, Letzte Besuche live; „Fahrt beginnt“ (CarPlay verbindet) startet eine Fahrt;
// unbekannter Schlüssel abgelehnt, „Neuer Schlüssel“ macht die alte Adresse ungültig. Der Kartendienst ist eine Attrappe auf 8096
// (frisch.sh setzt WETTER_GEO_URL/WETTER_URL); jede Anschrift liegt dort auf demselben Punkt. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import http from 'node:http';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const LAT = 51.4556, LON = 7.0116, gefragt = [];
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'); gefragt.push(decodeURIComponent(q.url)); r.setHeader('content-type', 'application/json');
  if (u.pathname === '/search') return r.end(JSON.stringify([{ lat: String(LAT), lon: String(LON), address: { 'ISO3166-2-lvl4': 'DE-NW' } }]));
  if (u.pathname.startsWith('/wetter')) return r.end(JSON.stringify({ hourly: { time: [], temperature_2m: Array(24).fill(7), relative_humidity_2m: Array(24).fill(80), precipitation: Array(24).fill(0), weather_code: Array(24).fill(3), wind_speed_10m: Array(24).fill(10) } }));
  r.statusCode = 404; r.end();
});
await new Promise((x) => srv.listen(8096, x));
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
{ const mk0 = (await S()).benutzer.find((x) => x.werte.anmeldename === 'mk');   // Erinnerungen gehen an die Mailadresse
  if (!mk0.werte.email) await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'aendern', objektId: mk0.id, werte: { email: 'mk@example.org' } }] } }); }
await a.locator('.kopf').getByRole('button', { name: /^M$|Matthias/ }).first().click();
await a.getByText('Mein Konto · Kennwort …').click();
const v = a.locator('aside.karte[aria-label="Vor Ort erkennen"]'); await v.waitFor();
ok(await v.getByRole('button', { name: /Vor Ort erkennen einrichten/ }).count() === 1 && await v.locator('.vorort-adresse').count() === 0, 'noch nicht eingerichtet: nur der Knopf');
await v.getByRole('button', { name: /Vor Ort erkennen einrichten/ }).click(); await a.waitForTimeout(500);
const karte = v.locator('.karte');
ok(await karte.count() === 1, 'eingerichtet: Einstellungen als Detailkarte');
ok(await karte.getByRole('checkbox', { name: 'Fr' }).getAttribute('aria-checked') === 'true' && await karte.getByRole('checkbox', { name: 'Sa' }).getAttribute('aria-checked') === 'false', 'ab Werk Mo–Fr');
// für den Test: jeden Tag und rund um die Uhr
for (const t of ['Sa', 'So']) await karte.getByRole('checkbox', { name: t }).click();
for (const [n, w] of [['Arbeitszeit von', '00:00'], ['bis', '23:59']]) { const f = karte.getByLabel(n, { exact: true }); await f.fill(w); await f.press('Tab'); }
await a.waitForTimeout(500);
const E = (await S()).vorort_einstellung?.find((x) => x.werte.tage);
ok(E && E.werte.tage.split(',').length === 7 && E.werte.von === '00:00' && E.werte.bis === '23:59' && E.werte.radius === 250, 'Einstellungen gespeichert (Tage, Arbeitszeit, 250 m)');
const adr = await v.locator('.vorort-adresse input').first().inputValue(), adrEin = await v.locator('.vorort-adresse input').nth(1).inputValue();
ok(/\/api\/vorort\?k=[\w-]{16,}&lat=$/.test(adr) && adrEin === adr.replace('&lat=', '&ereignis=ein&lat='), 'persönliche Adresse und die für „Fahrt beginnt“');
ok(await v.locator('.vorort-anleitung summary').count() === 1 && await v.getByRole('button', { name: /Jetzt mit diesem Gerät testen/ }).count() === 1, 'Anleitung und „mit diesem Gerät testen“');
ok(/Noch keine Besuche/.test(await v.innerText()), 'Letzte Besuche: noch keine');
// Meldung wie vom iPhone (Kurzbefehl: GET, Antwort als Text)
const melde = async (u, lat = LAT, lon = LON) => { const r = await fetch(`${u}${lat}&lon=${lon}`); return [r.status, await r.text()]; };
const [s1, t1] = await melde(adr);
ok(s1 === 200 && /^Vor Ort: .+ – Tagesbericht Nr\. \d+ angelegt/.test(t1), 'an der Baustelle: ' + t1);
await a.waitForTimeout(800);
const sch = await S(), mk = sch.benutzer.find((x) => x.werte.anmeldename === 'mk'), heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
const bs = sch.vorort_besuch.filter((x) => !x.geloescht && x.werte.benutzer === mk.id);
ok(bs.length === 1 && bs[0].werte.tag === heute && bs[0].werte.bericht === true && !JSON.stringify(bs[0].werte).includes(String(LAT)), 'Besuch: Projekt, Tag, Uhrzeit – keine Koordinaten');
const tb = sch.tagesbericht.filter((x) => !x.geloescht && x.werte.datum === heute && x.werte.projekt === bs[0].werte.projekt);
ok(tb.length === 1 && tb[0].werte.bauleitung === mk.id, 'Tagesbericht angelegt (Bauleitung: ich)');
ok(/Tagesbericht angelegt/.test(await v.locator('.vorort-besuche').innerText()), 'Letzte Besuche: live da');
// abends erinnern (zentrale Stelle, wartet bis zum Ende der Arbeitszeit), weg, sobald der Bericht als PDF erstellt ist
const erinnerung = async () => (await S()).nachricht?.filter((x) => !x.geloescht && String(x.werte.quelle ?? '').startsWith('vorort|') && x.werte.stand === 'wartet') ?? [];
{ const n = await erinnerung();
  ok(n.length === 1 && n[0].werte.faellig === heute && n[0].werte.uhrzeit === '23:59' && /noch nicht fertig/.test(n[0].werte.betreff) && n[0].werte.art === 'erinnerung', 'Erinnerung wartet bis zum Ende der Arbeitszeit: ' + (n[0]?.werte.betreff ?? '–')); }
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'tagesbericht', art: 'aendern', objektId: tb[0].id, werte: { pdf: 'erstellt' } }] } });
await a.waitForTimeout(300);
ok((await erinnerung()).length === 0, 'Tagesbericht fertig (PDF): Erinnerung fällt weg');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'tagesbericht', art: 'loeschen', objektId: tb[0].id }] } });
await a.waitForTimeout(300);
{ const n = await erinnerung(); ok(n.length === 1 && /fehlt$/.test(n[0].werte.betreff), 'Tagesbericht gelöscht: Erinnerung „fehlt“ kommt zurück'); }
const [, t2] = await melde(adr);
ok(/^Vor Ort: .+Tagesbericht nicht vergessen/.test(t2) && (await S()).tagesbericht.filter((x) => !x.geloescht && x.werte.datum === heute && x.werte.projekt === bs[0].werte.projekt).length === 0, 'zweite Meldung: kein neuer Tagesbericht (je Tag nur einmal angelegt) – ' + t2);
const [, t3] = await melde(adr, 51.6, 7.3);
ok(t3 === 'Keine Baustelle in der Nähe.', 'weit weg: ' + t3);
// CarPlay verbindet: Fahrt läuft
const [, t4] = await melde(adrEin);
ok(/^🚗 Fahrt gestartet/.test(t4) && (await S()).zeit_lauf.some((x) => !x.geloescht && x.werte.fahrt), 'Fahrt beginnt: ' + t4);
// fremder Schlüssel, neuer Schlüssel
ok((await melde(adr.replace(/k=[\w-]+/, 'k=falsch')))[0] === 403, 'unbekannter Schlüssel: abgelehnt');
await v.getByRole('button', { name: 'Neuer Schlüssel' }).click(); await a.waitForTimeout(400);
const adr2 = await v.locator('.vorort-adresse input').first().inputValue();
ok(adr2 !== adr && (await melde(adr))[0] === 403 && (await melde(adr2))[0] === 200, 'Neuer Schlüssel: alte Adresse ungültig, neue gilt');
ok(!gefragt.some((x) => /Musterprojekt|M-001/.test(x)), 'zum Kartendienst geht nie der Projektname');
await v.screenshot({ path: '/tmp/pruef/vorort.png' });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close(); srv.close();
