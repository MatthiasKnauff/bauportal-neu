// Erinnerungen aus dem Bauzeitenplan (Verwaltung → Meldungen, wie bisher): erster Einsatz einer Firma → Erinnerung an die
// Bauleitung des Projekts mit Vorlauf im Postausgang; Termin verschoben → Erinnerung zieht mit; Einstellung aus → gelöscht.
// Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const tun = async (befehle) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, art: 'anlegen', objektId: crypto.randomUUID(), ...b })) } }); if (!r.ok()) console.log(await r.text()); };
const laufen = () => a.request.post(B + '/api/post/planerinnerungen', { data: {} });
const plus = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv');
const montag = (n) => { const d = new Date(Date.now() + n * 86400000); d.setDate(d.getDate() + ((8 - d.getDay()) % 7)); return d.toLocaleDateString('sv'); };

let o = await S();
const p = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), bernd = o.benutzer.find((x) => x.werte.name === 'Bernd');
const firma = o.kontakt.find((k) => String(k.werte.email ?? '').includes('@'));
const v = crypto.randomUUID(), rohbau = crypto.randomUUID(), start = montag(21);
await tun([{ objekt: 'benutzer', art: 'aendern', objektId: bernd.id, werte: { email: 'bernd@buero.example' } },
  { objekt: 'projekt_mitglied', werte: { projekt: p.id, benutzer: bernd.id } },
  { objekt: 'version', objektId: v, werte: { projekt: p.id, bereich: 'bauzeitenplan', name: 'Plan' } }]);
await tun([{ objekt: 'zeitplan', werte: { projekt: p.id, version: v, anfang: start, arbeitswoche: 5, bundesland: 'NW' } },
  { objekt: 'vorgang', objektId: rohbau, werte: { projekt: p.id, version: v, name: 'Rohbauarbeiten', dauer: 10, reihe: 1, ebene: 0, gewerk: 'Rohbau', firma: firma.id } },
  { objekt: 'vorgang', werte: { projekt: p.id, version: v, name: 'Elektro Rohinstallation', dauer: 5, reihe: 2, ebene: 0, gewerk: 'Elektro', anfang_nicht_vor: plus(60) } }]);
o = await S();
ok(o.version.find((x) => x.id === v)?.werte.gueltig === true, 'Bauzeitenplan als gültige Version');

await laufen();
const erinnerungen = async () => ((await S()).nachricht ?? []).filter((x) => !x.geloescht && String(x.werte.quelle ?? '').startsWith('bzp|'));
let E = await erinnerungen();
const ro = E.find((x) => x.werte.quelle.includes(`|k:${firma.id}|`));
ok(ro && ro.werte.an === 'bernd@buero.example' && ro.werte.stand === 'wartet' && ro.werte.art === 'erinnerung', 'Erinnerung an die Bauleitung im Postausgang');
ok(ro && String(ro.werte.faellig).slice(0, 10) === new Date(new Date(start).getTime() - 7 * 86400000).toLocaleDateString('sv') && ro.werte.betreff.includes(firma.werte.name), `7 Tage vor dem ersten Einsatz (${ro?.werte.faellig}): ${ro?.werte.betreff}`);
ok(E.some((x) => x.werte.quelle.includes('|offen|') && /Firma noch offen: 1 Gewerk/.test(x.werte.betreff)), 'Gewerk ohne Firma: „Firma noch offen“');
await laufen();
ok((await erinnerungen()).length === E.length, 'zweiter Lauf: nichts doppelt');

// Termin im Plan verschoben → die wartende Erinnerung fällt weg, eine neue zum neuen Termin entsteht
await tun([{ objekt: 'zeitplan', art: 'aendern', objektId: o.zeitplan.find((z) => z.werte.version === v).id, werte: { anfang: montag(35) } }]);
await laufen();
E = await erinnerungen();
ok(E.filter((x) => x.werte.quelle.includes(`|k:${firma.id}|`)).map((x) => x.werte.stand).sort().join(',') === 'wartet', 'verschoben: alte gelöscht, neue wartet');

// Versuch im Plan gelöscht (02.12.2026: Meldungen sammeln sich nicht an): die Leistung weg → ihre wartende Erinnerung ist gleich mit weg – ohne eigenen Lauf
await tun([{ objekt: 'vorgang', art: 'loeschen', objektId: rohbau }]); await a.waitForTimeout(3500);
ok((await erinnerungen()).every((x) => !x.werte.quelle.includes(`|k:${firma.id}|`)), 'Leistung gelöscht: ihre Erinnerung ist gleich mit gelöscht (nicht nur verworfen)');
ok(!((await S()).nachricht ?? []).some((x) => !x.geloescht && x.werte.stand === 'verworfen'), 'im Postausgang sammelt sich nichts „verworfen“ an');
// ⚙ in Post & Vorgänge → Verwaltung → Meldungen: aus → alles Wartende gelöscht
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.kopf').getByRole('button', { name: 'Einstellungen' }).click(); await a.waitForTimeout(600);
ok(await a.locator('.platz-mitte').getByRole('heading', { name: 'Meldungen', exact: true }).count() === 1, '⚙ führt zu Verwaltung → Meldungen');
const haken = a.getByLabel('Erinnerungen aus den Bauzeitenplänen verschicken');
ok(await haken.isChecked(), 'Einstellungen: ab Werk an');
ok((await a.getByLabel(/^Vorlauf/).inputValue()) === '7', 'Vorlauf ab Werk 7 Tage');
await haken.uncheck(); await a.waitForTimeout(800);
await laufen();
ok((await erinnerungen()).every((x) => x.werte.stand !== 'wartet'), 'aus: keine wartende Erinnerung mehr');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
