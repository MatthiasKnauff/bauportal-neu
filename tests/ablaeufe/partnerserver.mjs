// Partnerportal auf dem eigenen Server (Entscheidung 06.12.2026): das Bauportal (8000) schickt, was freigegeben ist (Terminplan,
// Online-Angebot), an den Server des Partnerportals (8100, BAUPORTAL_ROLLE=partnerportal, eigene Datenbank) und holt Eingänge ab.
// Alte Links leiten weiter, zurückgezogene Freigaben verschwinden. Läuft mit /tmp/pruef/partnerserver.sh (beide Server). Verbunden wird mit „Verbinden“ (kein Schlüssel im Stack).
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
ok((await a.request.get(P + '/abgleich/stand')).status() === 503, 'Spiegel ohne Verbindung: abgewiesen');
ok((await (await a.request.get(P + '/health')).json()).rolle === 'partnerportal', 'Server läuft als Partnerportal');

const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const fid2 = crypto.randomUUID(), offen = crypto.randomUUID().replace(/-/g, '');
// ein kleiner Bauzeitenplan (der Link nennt die Version)
const v = crypto.randomUUID();
await bef('version', 'anlegen', v, { projekt: p.id, bereich: 'bauzeitenplan', name: 'Plan' });
await bef('zeitplan', 'anlegen', crypto.randomUUID(), { projekt: p.id, version: v, anfang: '2027-03-01', arbeitswoche: 5, bundesland: 'NW' });
await bef('vorgang', 'anlegen', crypto.randomUUID(), { projekt: p.id, version: v, name: 'Rohbauarbeiten', dauer: 10, reihe: 1, ebene: 0, gewerk: 'Rohbau' });
await bef('freigabe', 'anlegen', fid2, { projekt: p.id, name: 'Bauherrin Weber', inhalt: 'bauzeitenplan', art: 'mitlaufend', ziel: v, optionen: null, gueltig_bis: '2099-01-01', zurueckgezogen: false, schluessel: offen, erstellt: new Date().toISOString() });

// vor dem Eintragen der Adresse läuft alles im Bauportal
ok((await a.request.get(`${B}/partner/${offen}`, { maxRedirects: 0 })).status() === 200, 'ohne Adresse: Partnerseite im Bauportal');
const einst = (await S()).partnerportal?.[0];
ok(!!einst, 'Einstellung „Partnerportal“ gibt es');
await bef('partnerportal', 'aendern', einst.id, { adresse: P });
ok((await a.request.get(`${B}/partner/${offen}`, { maxRedirects: 0 })).status() === 200 && (await (await a.request.get(B + '/api/partner/abgleich')).json()).verbunden === false, 'Adresse eingetragen, noch nicht verbunden: Links laufen im Bauportal');
ok((await a.request.post(B + '/api/partner/verbinden', { data: {} })).ok() && (await (await a.request.get(B + '/api/partner/abgleich')).json()).verbunden === true, 'Verbinden: Schlüssel erzeugt und übergeben');
ok((await a.request.post(P + '/abgleich/verbinden', { data: { schluessel: 'x'.repeat(43) } })).status() === 409, 'ein zweites Bauportal wird nicht angenommen');
const e1 = await abgleichen();
ok(!!e1 && (await (await a.request.get(B + '/api/partner/abgleich')).json()).letzter?.fehler === null, 'erster Abgleich ohne Fehler (den Stand schickt er selbst oder der 30-s-Takt)');
ok((await abgleichen())?.stand === false, 'zweiter Abgleich ohne Änderung schickt nichts');

// alte Links leiten weiter; die Seite kommt vom eigenen Server
const r = await a.request.get(`${B}/partner/${offen}`, { maxRedirects: 0 });
ok(r.status() === 307 && r.headers().location === `${P}/partner/${offen}`, 'Link im Bauportal leitet zum eigenen Server');
const g = await (await br.newContext()).newPage(); g.on('pageerror', (e) => fehler.push(e.message));
await g.goto(`${P}/partner/${offen}`);
ok(/PDF herunterladen/.test(await g.locator('main').innerText()), 'eigener Server zeigt den Terminplan');
{ const r = await g.request.get(`${P}/partner/${offen}/pdf`); ok(r.status() === 200, 'Terminplan als PDF vom eigenen Server ' + (r.status() === 200 ? '' : r.status() + ' ' + (await r.text()).slice(0, 200))); }
ok(/Musterprojekt/.test(await g.locator('header').innerText()), 'mit Projekt und Büro aus dem Spiegel');

// Online-Angebot über den eigenen Server: LV und Positionen im Spiegel, Preis dort eintragen, nach dem Abgleich am Angebot im Bauportal
const lv = crypto.randomUUID(), pos = crypto.randomUUID(), firma = crypto.randomUUID(), ang = crypto.randomUUID(), sa = crypto.randomUUID().replace(/-/g, '');
await bef('lv', 'anlegen', lv, { projekt: p.id, name: 'Fliesen', online_angebot: true, vergabeart: 'Preisanfrage (privat)', abgabe: '2099-01-29' });
await bef('lv_position', 'anlegen', pos, { projekt: p.id, lv, reihe: 1, oz: '01', art: 'normal', kurztext: 'Bodenfliesen', menge: 40, einheit: 'm2' });
await bef('kontakt', 'anlegen', firma, { art: 'firma', name: 'Fliesen Kaya' });
await bef('angebot', 'anlegen', ang, { projekt: p.id, lv, bieter: firma });
await bef('freigabe', 'anlegen', crypto.randomUUID(), { projekt: p.id, name: 'Fliesen Kaya', inhalt: 'angebot', ziel: ang, gueltig_bis: '2099-01-29', zurueckgezogen: false, schluessel: sa, erstellt: new Date().toISOString() });
await abgleichen();
await g.goto(`${P}/partner/${sa}`);
await g.getByLabel(/^Passwort/).fill('fliesen-passwort'); await g.getByLabel('Noch einmal').fill('fliesen-passwort'); await g.getByRole('button', { name: 'Festlegen' }).click();   // Passwort liegt auf dem eigenen Server
ok(/Angebot: .*Fliesen/.test(await g.locator('main').innerText()), 'Online-Angebot auf dem eigenen Server');
// Live-Mitsehen über den eigenen Server: das Bauportal meldet es dorthin und holt die Eingänge gleich ab
{ const melden = async () => (await (await a.request.post(B + '/api/online/mitsehen', { data: { lv } })).json());
  ok((await melden()).ids?.length === 1, 'Mitsehen ans Partnerportal gemeldet');
  await g.waitForFunction(() => document.body.classList.contains('mitsehen'), null, { timeout: 8000 }).catch(() => undefined);
  ok(await g.evaluate(() => document.body.classList.contains('mitsehen')), 'Bieter auf dem eigenen Server sieht: Büro sieht mit');
  await g.getByLabel('Einheitspreis 01').fill('50'); await g.waitForTimeout(2000); await melden(); await g.waitForTimeout(1500);
  ok((await S()).angebot_preis.some((x) => x.werte.angebot === ang && x.werte.ep === 50), 'Eingabe ohne Speichern und ohne Abgleich im Bauportal'); }
await g.getByLabel('Einheitspreis 01').fill('64,90'); await g.getByRole('button', { name: /Jetzt bin ich fertig/ }).click();
ok(/ist abgegeben/.test(await g.locator('main').innerText()), 'dort abgegeben');
const q = await g.request.get(`${P}/partner/${sa}/quittung`);
ok(q.status() === 200 && /pdf/.test(q.headers()['content-type'] ?? ''), 'PDF-Quittung vom eigenen Server ' + (q.status() === 200 ? '' : q.status()));
await abgleichen();
ok((await S()).angebot_preis.some((x) => x.werte.angebot === ang && x.werte.ep === 64.9) && /abgegeben/.test(String((await S()).angebot.find((x) => x.id === ang)?.werte.online ?? '')), 'nach dem Abgleich: Preis und „abgegeben“ im Bauportal');
// beauftragt: der Spiegel zeigt den Auftrag, das Auftrags-LV kommt als PDF mit
await bef('angebot', 'aendern', ang, { beauftragt: true }); await abgleichen();
await g.goto(`${P}/partner/${sa}`);
ok(/Ihr Auftrag: .*Fliesen/.test(await g.locator('main').innerText()), 'beauftragt: Seite des Auftrags auf dem eigenen Server');
{ const u = await g.request.get(`${P}/partner/${sa}/unterlage/lv`); ok(u.status() === 200 && /pdf/.test(u.headers()['content-type'] ?? ''), 'Auftrags-LV aus dem Spiegel ' + u.status()); }
// Rechnung auf dem eigenen Server: vereinbarter Preis aus dem Spiegel, eingereicht kommt sie beim Abgleich ins Bauportal
await g.getByLabel('Rechnungsnummer').fill('R-7'); await g.getByLabel('Rechnungsdatum').fill('2026-12-07'); await g.getByLabel('Menge bisher 01').fill('10');
ok(/649,00 €/.test(await g.locator('.rsumme').innerText()), 'Preis aus dem Spiegel: 10 × 64,90');
await g.getByRole('button', { name: 'Rechnung einreichen' }).click(); await abgleichen();
ok((await S()).rechnung.some((x) => x.werte.nummer === 'R-7' && x.werte.betrag === 649), 'nach dem Abgleich: Rechnung im Bauportal');

// Vergabevorschlag über den eigenen Server (08.12.2026): PDF aus dem Spiegel, Freigabe kommt beim Abgleich ans LV
{ const sv = crypto.randomUUID().replace(/-/g, ''), h = await (await br.newContext()).newPage();
  await bef('freigabe', 'anlegen', crypto.randomUUID(), { projekt: p.id, name: 'Berta Bauherrin', inhalt: 'vergabe', art: 'mitlaufend', ziel: lv, stand: JSON.stringify({ titel: 'Fliesen' }), gueltig_bis: '2099-01-29', zurueckgezogen: false, schluessel: sv, erstellt: new Date().toISOString() });
  await abgleichen(); await h.goto(`${P}/partner/${sv}`);
  await h.getByLabel(/^Passwort/).fill('bauherrin-2026'); await h.getByLabel('Noch einmal').fill('bauherrin-2026'); await h.getByRole('button', { name: 'Festlegen' }).click();
  ok(/Vergabevorschlag · Fliesen/.test(await h.locator('main').innerText()), 'Vergabevorschlag auf dem eigenen Server');
  { const u = await h.request.get(`${P}/partner/${sv}/vergabe.pdf`); ok(u.status() === 200 && /pdf/.test(u.headers()['content-type'] ?? ''), 'Vergabevorschlag als PDF aus dem Spiegel ' + u.status()); }
  await h.getByRole('checkbox').check(); await h.getByRole('button', { name: 'Vergabe freigeben' }).click();
  ok(/Freigegeben am .* durch Berta Bauherrin/.test(await h.locator('main').innerText()), 'dort freigegeben');
  await abgleichen();
  ok(/^Berta Bauherrin \(online/.test(String((await S()).lv.find((x) => x.id === lv)?.werte.vergabe_frei_durch ?? '')), 'nach dem Abgleich: Freigabe am LV im Bauportal'); }

// zurückziehen: nach dem Abgleich ist die Seite dort weg
await bef('freigabe', 'aendern', fid2, { zurueckgezogen: true });
await abgleichen();
ok((await g.request.get(`${P}/partner/${offen}`)).status() === 404, 'zurückgezogen: dort weg');

// Verwaltung zeigt den Stand
await a.goto(B + '/?app=verwaltung&ansicht=partnerportal'); await a.waitForTimeout(1500);
ok(/zuletzt abgeglichen/.test(await a.locator('.partner-stand').innerText()), 'Verwaltung → Partnerportal: Stand des Abgleichs');
// Vorführen (19.12.2026): Bild und Ton gehen vom Bauportal an den Partnerportal-Server, die Zuschauerseite liegt dort
{ const v = await (await a.request.post(B + '/api/vorfuehren', { data: { titel: 'Probe über den eigenen Server' } })).json();
  const jpeg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64').toString('base64');
  const t = await (await a.request.post(`${B}/api/vorfuehren/${v.schluessel}/takt`, { data: { bild: jpeg, ton: Buffer.from('ton').toString('base64'), tonTyp: 'audio/webm' } })).json();
  const z = await (await br.newContext()).newPage(); await z.goto(`${P}/partner/vorfuehren/${v.schluessel}`);
  ok(/Probe über den eigenen Server/.test(await z.locator('main').innerText()) && t.ende === false, 'Vorführen: Zuschauerseite auf dem Partnerportal-Server mit dem Titel');
  ok(await z.evaluate((u) => fetch(u, { credentials: 'same-origin' }).then((r) => r.status), `/partner/vorfuehren/${v.schluessel}/bild?n=1`) === 200, 'Vorführen: das Bild liegt dort (für die Zuschauerin dieses Links)');
  ok((await (await a.request.post(`${B}/api/vorfuehren/${v.schluessel}/takt`, { data: {} })).json()).zuschauer.length === 1, 'Vorführen: das Bauportal erfährt, wer dort zusieht');
  await a.request.post(`${B}/api/vorfuehren/${v.schluessel}/takt`, { data: { ende: true } });
  await z.reload(); ok(/läuft gerade nicht/.test(await z.locator('main').innerText()), 'Vorführen beendet: dort vorbei'); }
// Trennen: Links laufen wieder im Bauportal, das Partnerportal ist frei für eine neue Verbindung
ok((await a.request.post(B + '/api/partner/trennen', { data: {} })).ok() && (await a.request.get(`${B}/partner/${offen}`, { maxRedirects: 0 })).status() !== 307, 'Trennen: Links wieder im Bauportal');
ok((await a.request.get(P + '/abgleich/stand')).status() === 503, 'Partnerportal nach dem Trennen: mit keinem Bauportal verbunden');
ok((await a.request.post(B + '/api/partner/verbinden', { data: {} })).ok(), 'danach neu verbinden');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
