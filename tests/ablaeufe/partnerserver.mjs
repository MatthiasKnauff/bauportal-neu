// Partnerportal auf dem eigenen Server (Entscheidung 06.12.2026): das Bauportal (8000) schickt, was freigegeben ist, an den Server des
// Partnerportals (8100, BAUPORTAL_ROLLE=partnerportal, eigene Datenbank) und holt Eingänge ab. Alte Links leiten weiter, Zugänge liegen
// dort, zurückgezogene Freigaben verschwinden. Läuft mit /tmp/pruef/partnerserver.sh (beide Server, gleicher PARTNERPORTAL_SCHLUESSEL).
import { chromium } from 'playwright';
const B = 'http://localhost:8000', P = 'http://127.0.0.1:8100';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const abgleichen = async () => (await (await a.request.post(B + '/api/partner/abgleich', { data: {} })).json()).ergebnis;

// ohne Schlüssel kommt niemand an den Spiegel
ok((await a.request.get(P + '/abgleich/stand')).status() === 401, 'Spiegel ohne Schlüssel: abgewiesen');
ok((await (await a.request.get(P + '/health')).json()).rolle === 'partnerportal', 'Server läuft als Partnerportal');

const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const konto = crypto.randomUUID(), fid = crypto.randomUUID(), schluessel = crypto.randomUUID().replace(/-/g, ''), offen = crypto.randomUUID().replace(/-/g, ''), fid2 = crypto.randomUUID();
const stand = JSON.stringify({ titel: 'Kostenschätzung', unter: 'Stand Entwurf', tabellen: [{ titel: '', spalten: [{ titel: 'KG' }, { titel: 'Betrag', rechts: true }], zeilen: [{ zellen: ['300', '410.000 €'] }, { zellen: ['Summe', '410.000 €'] }] }] });
await bef('partner_konto', 'anlegen', konto, { name: 'Bauherrin Weber', email: 'weber@example.org', gesperrt: false });
await bef('freigabe', 'anlegen', fid, { projekt: p.id, name: 'Bauherrin Weber', inhalt: 'kosten', ziel: '', stand, gueltig_bis: '2099-01-01', zurueckgezogen: false, schluessel, konto, nachrichten: true, erstellt: new Date().toISOString() });
await bef('freigabe', 'anlegen', fid2, { projekt: p.id, name: 'Firma Dach', inhalt: 'kosten', ziel: '', stand, gueltig_bis: '2099-01-01', zurueckgezogen: false, schluessel: offen, nachrichten: true, erstellt: new Date().toISOString() });

// vor dem Eintragen der Adresse läuft alles im Bauportal
ok((await a.request.get(`${B}/partner/${offen}`, { maxRedirects: 0 })).status() === 200, 'ohne Adresse: Partnerseite im Bauportal');
const einst = (await S()).partnerportal?.[0];
ok(!!einst, 'Einstellung „Partnerportal“ gibt es');
await bef('partnerportal', 'aendern', einst.id, { adresse: P });
const e1 = await abgleichen();
ok(!!e1 && e1.stand === true, 'erster Abgleich schickt den Stand');
ok((await abgleichen())?.stand === false, 'zweiter Abgleich ohne Änderung schickt nichts');

// alte Links leiten weiter; die Seite kommt vom eigenen Server
const r = await a.request.get(`${B}/partner/${offen}`, { maxRedirects: 0 });
ok(r.status() === 307 && r.headers().location === `${P}/partner/${offen}`, 'Link im Bauportal leitet zum eigenen Server');
const g = await (await br.newContext()).newPage(); g.on('pageerror', (e) => fehler.push(e.message));
await g.goto(`${P}/partner/${offen}`);
ok(/Kostenschätzung/.test(await g.locator('main').innerText()) && /410\.000/.test(await g.locator('main').innerText()), 'eigener Server zeigt die Freigabe');
ok(/Musterprojekt/.test(await g.locator('header').innerText()), 'mit Projekt und Büro aus dem Spiegel');

// Nachricht: Eingang dort, To-do im Bauportal erst nach dem Abgleich
await g.getByLabel('Nachricht').fill('Bitte die KG 400 noch ergänzen.'); await g.getByRole('button', { name: 'Nachricht senden' }).click();
ok(/angekommen/.test(await g.locator('main').innerText()), 'Nachricht dort angenommen');
ok(!(await S()).aufgabe.some((x) => /KG 400/.test(String(x.werte.notiz ?? ''))), 'vor dem Abgleich noch kein To-do');
const e2 = await abgleichen();
ok(e2?.eingaenge >= 1 && (await S()).aufgabe.some((x) => /KG 400/.test(String(x.werte.notiz ?? '')) && x.werte.partner === fid2), 'nach dem Abgleich: To-do im Bauportal');
await abgleichen();
await g.goto(`${P}/partner/${offen}`);
ok(/Bisher geschickt \(1\)/.test(await g.locator('main').innerText()), 'dort: „Bisher geschickt“ aus dem Spiegel');

// Zugang: der Link kommt vom eigenen Server, Anmelden dort
const z = await (await a.request.post(B + '/api/partner/zugang', { data: { konto } })).json();
ok(String(z.adresse ?? '').startsWith(`${P}/partner/anmelden/`), 'Zugang: Anmeldelink vom eigenen Server');
const w = await (await br.newContext()).newPage();
await w.goto(`${P}/partner/${schluessel}`);
ok(/Anmelden/.test(await w.locator('main').innerText()), 'Freigabe mit Zugang: erst anmelden');
await w.goto(z.adresse); await w.goto(`${P}/partner/${schluessel}`);
ok(/Kostenschätzung/.test(await w.locator('main').innerText()), 'nach dem Anmelden: Freigabe sichtbar');
const st = await (await a.request.post(B + '/api/partner/stand', { data: { konto } })).json();
ok(st.geraete === 1, 'Stand aus dem eigenen Server: 1 angemeldetes Gerät');
await abgleichen();
ok(String((await S()).partner_konto.find((x) => x.id === konto)?.werte.angemeldet ?? '') !== '', 'Anmeldung kommt als Eingang ins Bauportal');
await a.request.post(B + '/api/partner/abmelden', { data: { konto } });
await w.goto(`${P}/partner/${schluessel}`);
ok(/Anmelden/.test(await w.locator('main').innerText()), 'überall abmelden wirkt dort');

// Online-Angebot über den eigenen Server: LV und Positionen im Spiegel, Preis dort eintragen, nach dem Abgleich am Angebot im Bauportal
const lv = crypto.randomUUID(), pos = crypto.randomUUID(), firma = crypto.randomUUID(), ang = crypto.randomUUID(), sa = crypto.randomUUID().replace(/-/g, '');
await bef('lv', 'anlegen', lv, { projekt: p.id, name: 'Fliesen', online_angebot: true, vergabeart: 'Preisanfrage (privat)', abgabe: '2099-01-29' });
await bef('lv_position', 'anlegen', pos, { projekt: p.id, lv, reihe: 1, oz: '01', art: 'normal', kurztext: 'Bodenfliesen', menge: 40, einheit: 'm2' });
await bef('kontakt', 'anlegen', firma, { art: 'firma', name: 'Fliesen Kaya' });
await bef('angebot', 'anlegen', ang, { projekt: p.id, lv, bieter: firma });
await bef('freigabe', 'anlegen', crypto.randomUUID(), { projekt: p.id, name: 'Fliesen Kaya', inhalt: 'angebot', ziel: ang, gueltig_bis: '2099-01-29', zurueckgezogen: false, nachrichten: true, hochladen: true, schluessel: sa, erstellt: new Date().toISOString() });
await abgleichen();
await g.goto(`${P}/partner/${sa}`);
ok(/Angebot: .*Fliesen/.test(await g.locator('main').innerText()), 'Online-Angebot auf dem eigenen Server');
await g.getByLabel('Einheitspreis 01').fill('64,90'); await g.getByRole('button', { name: /Jetzt bin ich fertig/ }).click();
ok(/ist abgegeben/.test(await g.locator('main').innerText()), 'dort abgegeben');
const q = await g.request.get(`${P}/partner/${sa}/quittung`);
ok(q.status() === 200 && /pdf/.test(q.headers()['content-type'] ?? ''), 'PDF-Quittung vom eigenen Server');
await abgleichen();
ok((await S()).angebot_preis.some((x) => x.werte.angebot === ang && x.werte.ep === 64.9) && /abgegeben/.test(String((await S()).angebot.find((x) => x.id === ang)?.werte.online ?? '')), 'nach dem Abgleich: Preis und „abgegeben“ im Bauportal');

// zurückziehen: nach dem Abgleich ist die Seite dort weg
await bef('freigabe', 'aendern', fid2, { zurueckgezogen: true });
await abgleichen();
ok((await g.request.get(`${P}/partner/${offen}`)).status() === 404, 'zurückgezogen: dort weg');

// Verwaltung zeigt den Stand
await a.goto(B + '/?app=verwaltung&ansicht=partnerportal'); await a.waitForTimeout(1500);
ok(/zuletzt abgeglichen/.test(await a.locator('.partner-konto').innerText()), 'Verwaltung → Partnerportal: Stand des Abgleichs');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
