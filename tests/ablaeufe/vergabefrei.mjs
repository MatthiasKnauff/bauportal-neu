// Freigabe der Vergabe durch die Bauherr:in online (08.12.2026): Link „Vergabevorschlag“ aus „Angebote & Preisspiegel“, Passwort am Link,
// PDF ansehen, Rückfrage (To-do), freigeben (Name und Datum am LV, To-do), danach gesperrt. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const lv = crypto.randomUUID(), pos = crypto.randomUUID(), firma = crypto.randomUUID(), ang = crypto.randomUUID(), herr = crypto.randomUUID(), fid = crypto.randomUUID(), s = crypto.randomUUID().replace(/-/g, '');
await bef('lv', 'anlegen', lv, { projekt: p.id, nummer: '07', name: 'Estricharbeiten', vergabeart: 'Preisanfrage (privat)', vergabe_begruendung: 'Wirtschaftlichstes Angebot.' });
await bef('lv_position', 'anlegen', pos, { projekt: p.id, lv, reihe: 1, oz: '01.0010', art: 'normal', kurztext: 'Zementestrich', menge: 100, einheit: 'm2' });
await bef('kontakt', 'anlegen', firma, { art: 'firma', name: 'Estrich Schulte GmbH' });
await bef('kontakt', 'anlegen', herr, { art: 'person', name: 'Berta Bauherrin', email: 'berta@example.org' });
await bef('angebot', 'anlegen', ang, { projekt: p.id, lv, bieter: firma });
await bef('angebot_preis', 'anlegen', crypto.randomUUID(), { projekt: p.id, angebot: ang, position: pos, ep: 25 });
await bef('freigabe', 'anlegen', fid, { projekt: p.id, name: 'Berta Bauherrin', kontakt: herr, inhalt: 'vergabe', ziel: lv, stand: JSON.stringify({ titel: '07 Estricharbeiten' }), gueltig_bis: '2099-01-29', zurueckgezogen: false, schluessel: s, erstellt: new Date().toISOString() });

const g = await (await br.newContext()).newPage(); g.on('pageerror', (e) => fehler.push(e.message));
await g.goto(`${B}/partner/${s}`);
const text = async () => g.locator('main').innerText();
ok(/Passwort festlegen/.test(await text()) && !/Vergabe freigeben/.test(await text()), 'erster Aufruf: Passwort festlegen');
ok((await g.request.get(`${B}/partner/${s}/vergabe.pdf`)).status() === 404, 'ohne Anmeldung kein PDF');
ok((await g.request.post(`${B}/partner/${s}/vergabe`, { form: { aktion: 'frei', name: 'Fremd', ja: '1' }, maxRedirects: 0 })).status() === 303 && !(await S()).lv.find((x) => x.id === lv).werte.vergabe_frei_am, 'ohne Anmeldung keine Freigabe');
await g.getByLabel(/^Passwort/).fill('bauherrin-2026'); await g.getByLabel('Noch einmal').fill('bauherrin-2026'); await g.getByRole('button', { name: 'Festlegen' }).click();
ok(/Vergabevorschlag · 07 Estricharbeiten/.test(await text()) && /Vergabe freigeben/.test(await text()) && /Rückfrage statt Freigabe/.test(await text()), 'Seite: Vorschlag, freigeben, Rückfrage');
{ const r = await g.request.get(`${B}/partner/${s}/vergabe.pdf`), b = await r.body();
  ok(r.status() === 200 && b.subarray(0, 5).toString() === '%PDF-' && b.length > 3000, 'Vergabevorschlag als PDF'); }
// Rückfrage: To-do im Büro, die Freigabe bleibt möglich
await g.getByLabel('Was möchten Sie vorher klären?').fill('Warum nicht die Firma aus dem Ort?'); await g.getByRole('button', { name: 'Rückfrage senden' }).click();
ok(/Ihre Rückfrage vom .* ist beim Büro angekommen/.test(await text()) && /Vergabe freigeben/.test(await text()), 'Rückfrage angekommen, freigeben geht weiter');
await g.waitForTimeout(600);
ok((await S()).aufgabe.some((x) => /Rückfrage zum Vergabevorschlag 07 Estricharbeiten von Berta Bauherrin/.test(x.werte.titel) && /Firma aus dem Ort/.test(x.werte.notiz)), 'To-do mit der Rückfrage');
// freigeben: nur mit Namen und Häkchen
ok((await g.request.post(`${B}/partner/${s}/vergabe`, { form: { aktion: 'frei', name: 'Berta Bauherrin' }, maxRedirects: 0 })).headers().location?.endsWith('m=name'), 'ohne Häkchen keine Freigabe');
await g.getByLabel('Ihr Name').fill('Berta Bauherrin'); await g.getByRole('checkbox').check(); await g.getByRole('button', { name: 'Vergabe freigeben' }).click();
ok(/Freigegeben am .* durch Berta Bauherrin/.test(await text()) && await g.getByRole('button', { name: 'Vergabe freigeben' }).count() === 0, 'freigegeben – danach kein Formular mehr');
await g.waitForTimeout(600);
{ const w = (await S()).lv.find((x) => x.id === lv).werte;
  ok(w.vergabe_frei_am === new Date().toLocaleDateString('sv', { timeZone: 'Europe/Berlin' }) && /^Berta Bauherrin \(online, /.test(w.vergabe_frei_durch), 'am LV: freigegeben am / durch (online)');
  ok((await S()).aufgabe.some((x) => /Vergabe freigegeben: 07 Estricharbeiten/.test(x.werte.titel)), 'To-do „Vergabe freigegeben“'); }
ok((await g.request.post(`${B}/partner/${s}/vergabe`, { form: { aktion: 'frage', text: 'noch was' }, maxRedirects: 0 })).status() === 303 && !(await S()).aufgabe.some((x) => x.werte.notiz === 'noch was'), 'nach der Freigabe nichts mehr');

// im Bauportal: Knopf „Freigabe Bauherr:in“ in Angebote & Preisspiegel, Fenster mit dem Link und „freigegeben“
await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.waitForTimeout(500);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Estricharbeiten' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(500); }
const knopf = a.getByRole('button', { name: 'Freigabe Bauherr:in' });
ok(await knopf.count() === 1, 'Knopf „Freigabe Bauherr:in“');
if (await knopf.count()) { await knopf.click();
  const d = a.locator('.freigeben');
  ok(/mit eigenem Passwort/.test(await d.innerText()) && /freigegeben\s+am/.test(await d.innerText()) && /Berta Bauherrin/.test(await d.innerText()) && await d.getByText('Fortschritt zeigen').count() === 0, 'Fenster: Link der Bauherr:in, „freigegeben am“, keine Terminplan-Optionen');
  await d.getByLabel('oder Name').fill('Karl Mitbauherr'); await a.getByRole('button', { name: 'Link anlegen' }).click(); await a.waitForTimeout(400);
  const f = (await S()).freigabe.find((x) => x.werte.name === 'Karl Mitbauherr');
  ok(f && f.werte.inhalt === 'vergabe' && f.werte.ziel === lv && /Estricharbeiten/.test(f.werte.stand), 'neuer Link: Vergabevorschlag dieses LV');
  await a.getByRole('dialog').getByRole('button', { name: 'Schließen', exact: true }).last().click(); }
// Ausdrucke: Vergabevorschlag und Eröffnungsprotokoll als PDF
for (const aus of ['ava.vergabevorschlag', 'ava.eroeffnung']) { const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: aus, objekt: lv } });
  ok(r.status() === 200 && (await r.body()).subarray(0, 5).toString() === '%PDF-', `${aus} als PDF`); }
// Bieterfragen: beantwortete Frage geht über „Bieterfragen beantworten“ an alle angeschriebenen – ohne die Firma, danach „verschickt am“
{ const fr = crypto.randomUUID(), k2 = crypto.randomUUID();
  await bef('kontakt', 'aendern', firma, { email: 'estrich@example.org' }); await bef('angebot', 'aendern', ang, { angeschrieben: '2026-12-01' });
  await bef('bieterfrage', 'anlegen', fr, { projekt: p.id, lv, angebot: ang, eingang: '2026-12-02', frage: 'Welche Estrichgüte ist gemeint?', antwort: 'CT-C25-F4 nach DIN EN 13813.' });
  await bef('bieterfrage', 'anlegen', k2, { projekt: p.id, lv, eingang: '2026-12-03', frage: 'Gibt es Baustrom?' });
  await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(600);
  { const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Estricharbeiten' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
  ok(await a.getByRole('button', { name: '1 Frage', exact: true }).count() === 1, 'Spalte „Fragen“ bei der Bieter:in (beantwortet, nicht rot)');
  const kn = a.getByRole('button', { name: 'Bieterfragen beantworten' });
  ok(await kn.count() === 1 && await kn.isEnabled(), 'Knopf „Bieterfragen beantworten“ (eine Antwort offen)');
  if (await kn.count() && await kn.isEnabled()) { await kn.click();
    const d = a.getByRole('dialog').filter({ hasText: 'Antworten auf Bieterfragen' }).last(); await d.waitFor();
    const t = await d.locator('textarea').last().inputValue();
    ok(/Frage 1: Welche Estrichgüte ist gemeint\?\nAntwort: CT-C25-F4/.test(t) && !/Baustrom/.test(t) && !/Schulte/.test(t), 'Text der Mail: Frage und Antwort, ohne die unbeantwortete, ohne die Firma');
    await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(900);
    const z = (await S()).bieterfrage;
    ok(!!z.find((x) => x.id === fr).werte.verschickt_am && !z.find((x) => x.id === k2).werte.verschickt_am, 'nach dem Versand: „an alle verschickt am“ an der beantworteten Frage'); } }
// Sicherheiten und Gewährleistung (08.12.2026): Abnahme eingetragen → Erinnerung zur Begehung drei Monate vor Ende der Verjährung;
// Bürgschaft eingegangen → Erinnerung zur Rückgabe, fällt weg, sobald sie zurück ist
{ const ich = (await S()).benutzer.find((x) => x.werte.anmeldename === 'mk' || x.werte.name === 'mk') ?? (await S()).benutzer[0]; await bef('benutzer', 'aendern', ich.id, { email: 'mk@buero.example' });
  const r1 = await bef('lv', 'aendern', lv, { abnahme: '2026-06-15', gewaehrleistung_jahre: 5, ma_form: 'buergschaft', ma_eingang: '2026-07-01' });
  ok(r1.ok(), 'Abnahme und Bürgschaft am LV eintragen ' + (r1.ok() ? '' : await r1.text()));
  const q = async (was) => (await S()).nachricht.filter((x) => !x.geloescht && x.werte.quelle === `lv|${lv}|${was}` && x.werte.stand === 'wartet');
  const bg = await q('begehung'), ma = await q('ma');
  ok(bg.length >= 1 && bg[0].werte.faellig === '2031-03-15' && /Gewährleistung endet am 15\.06\.2031/.test(bg[0].werte.betreff), 'Erinnerung „Gewährleistung endet“ drei Monate vorher');
  ok(ma.length >= 1 && ma[0].werte.faellig === '2031-06-15' && (await q('ve')).length === 0, 'Erinnerung „Bürgschaft Mängelansprüche zurückgeben“ zum Ende der Verjährung');
  await bef('lv', 'aendern', lv, { ma_rueckgabe: '2031-06-20' });
  ok((await q('ma')).length === 0 && (await q('begehung')).length === bg.length, 'Bürgschaft zurück: die Erinnerung fällt weg, die Begehung bleibt'); }
ok(fehler.length === 0, 'keine Fehler auf den Seiten ' + fehler.join(' | '));
await br.close();
