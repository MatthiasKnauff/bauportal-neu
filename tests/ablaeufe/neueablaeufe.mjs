// Neue Abläufe (08.12.2026): Baubesprechung mit Protokoll und To-dos, Prüfliste je Leistungsphase mit Projektabschluss,
// Bauantrag: Nachforderungen & Auflagen, Mängel: Nachfrist und Ersatzvornahme, Ausdruck Gewährleistungsfristen. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const lebt = (l) => (l ?? []).filter((x) => !x.geloescht);
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), ich = (await S()).benutzer.find((x) => x.werte.name === 'Matthias');
const zu = async (n) => { await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); await a.waitForTimeout(600); };

// 1 Baubesprechung: Punkt für jemanden aus dem Büro wird To-do; erledigt gilt in beide Richtungen; offene Punkte laufen in die nächste mit
const b1 = crypto.randomUUID(), p1 = crypto.randomUUID(), p2 = crypto.randomUUID(), p3 = crypto.randomUUID();
ok((await bef('baubesprechung', 'anlegen', b1, { projekt: p.id, nummer: 1, thema: 'Baubesprechung', datum: '2026-12-01', ort: 'Baustelle' })).ok(), 'Besprechung anlegen');
await bef('besprechungspunkt', 'anlegen', p1, { projekt: p.id, besprechung: b1, reihe: 1, text: 'Fensterdetail klären', art: 'aufgabe', personen: ich.id, frist: '2026-12-10', erledigt: false });
await bef('besprechungspunkt', 'anlegen', p2, { projekt: p.id, besprechung: b1, reihe: 2, text: 'Estrich ist trocken', art: 'info', personen: ich.id, erledigt: false });
await bef('besprechungspunkt', 'anlegen', p3, { projekt: p.id, besprechung: b1, reihe: 3, text: 'Gerüst umsetzen', art: 'aufgabe', erledigt: false });
{ const s = await S(), pk = s.besprechungspunkt.find((x) => x.id === p1), td = lebt(s.aufgabe).find((x) => x.id === pk.werte.aufgabe);
  ok(!!td && td.werte.titel === 'Fensterdetail klären' && td.werte.faellig === '2026-12-10' && String(td.werte.personen) === ich.id && /Besprechung Nr\. 1 vom 01\.12\.2026/.test(td.werte.notiz), 'Punkt fürs Büro: To-do mit Frist, Person und Herkunft');
  ok(!s.besprechungspunkt.find((x) => x.id === p2).werte.aufgabe && !s.besprechungspunkt.find((x) => x.id === p3).werte.aufgabe, 'Information und Punkt ohne Person aus dem Büro: kein To-do');
  await bef('besprechungspunkt', 'aendern', p1, { frist: '2026-12-12' });
  ok(lebt((await S()).aufgabe).find((x) => x.id === td.id).werte.faellig === '2026-12-12', 'Frist am Punkt geändert: To-do zieht mit');
  await bef('aufgabe', 'aendern', td.id, { erledigt: true });
  ok((await S()).besprechungspunkt.find((x) => x.id === p1).werte.erledigt === true, 'To-do abgehakt: Punkt erledigt');
  await bef('besprechungspunkt', 'aendern', p1, { erledigt: false });
  ok(lebt((await S()).aufgabe).find((x) => x.id === td.id).werte.erledigt === false, 'Punkt wieder offen: To-do auch'); }
// in der Oberfläche: neue Besprechung bekommt Nr. 2 und das Thema der letzten; „offene Punkte übernehmen“
// E1 (11.12.2026): „Besprechungen“ steht nicht mehr im Menü – die Besprechung steht im Verlauf, ein Klick dort führt auf ihre Seite
await zu('Post & Vorgänge'); await a.waitForTimeout(400);
ok(await a.getByRole('tab', { name: 'Besprechungen' }).count() === 0 && await a.getByRole('tab', { name: 'Vorgänge', exact: true }).count() === 0, 'Menü: Vorgänge, Abnahmen, Besprechungen sind keine eigenen Seiten mehr');
await a.getByRole('tab', { name: 'Verlauf' }).click(); await a.locator('.post-verlauf').waitFor(); await a.getByRole('radio', { name: /^Besprechungen/ }).click(); await a.waitForTimeout(300);
await a.locator('.post-verlauf tbody tr:not([aria-hidden])').filter({ hasText: 'Besprechung' }).first().click(); await a.waitForTimeout(800);
ok(await a.getByText('Baubesprechung').count() >= 1 && await a.locator('.post-verlauf').count() === 0, 'Klick im Verlauf: die Seite „Besprechungen“ mit der Besprechung');
const b2 = crypto.randomUUID(); await bef('baubesprechung', 'anlegen', b2, { projekt: p.id, nummer: 2, thema: 'Baubesprechung', datum: '2026-12-08' }); await a.waitForTimeout(800);
await a.locator('tbody tr:not([aria-hidden])').filter({ hasText: '08.12.2026' }).first().click(); await a.waitForTimeout(500);
{ const kn = a.getByRole('button', { name: /2 offene Punkte aus Nr\. 1 übernehmen/ });
  ok(await kn.count() === 1, 'Knopf „2 offene Punkte aus Nr. 1 übernehmen“ (ohne die Information)');
  if (await kn.count()) { await kn.click(); await a.waitForTimeout(800);
    const s = await S(), neu = lebt(s.besprechungspunkt).filter((x) => x.werte.besprechung === b2);
    ok(neu.length === 2 && neu.every((x) => x.werte.aus) && lebt(s.aufgabe).filter((x) => x.werte.titel === 'Fensterdetail klären').length === 1, 'übernommen: zwei Punkte, das To-do bleibt eines');
    ok(await a.locator('.unterliste li').count() === 2 && await kn.count() === 0, 'die Punkte stehen in der Karte, der Knopf ist weg'); } }
{ const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'post.besprechung', objekt: b1 } });
  ok(r.status() === 200 && (await r.body()).subarray(0, 5).toString() === '%PDF-', 'Besprechungsprotokoll als PDF ' + (r.status() === 200 ? '' : (await r.text()).slice(0, 200))); }

// 2 Mängel: Rüge → Nachfrist → Ersatzvornahme
const fi = crypto.randomUUID(), rg = crypto.randomUUID();
await bef('kontakt', 'anlegen', fi, { art: 'firma', name: 'Putz Krause GmbH' });
await bef('postvorgang', 'anlegen', rg, { projekt: p.id, art: 'ruege13', datum: '2026-11-20', firma: fi, betreff: 'Mängelrüge nach Abnahme', text: '1. Riss im Putz', frist: '2026-12-04' });
await a.getByRole('tab', { name: 'Verlauf' }).click(); await a.locator('.post-verlauf').waitFor(); await a.waitForTimeout(600);   // Vorgänge stehen im Verlauf (E1)
await a.locator('tbody tr:not([aria-hidden])').filter({ hasText: 'Putz Krause' }).first().click(); await a.waitForTimeout(500);
ok(await a.getByRole('button', { name: /Nächster Schritt: Nachfrist/ }).count() === 1 && await a.getByRole('button', { name: /Nächster Schritt: Ersatzvornahme/ }).count() === 1, 'Rüge nach Abnahme: nächster Schritt Nachfrist oder Ersatzvornahme');
await a.getByRole('button', { name: /Nächster Schritt: Nachfrist/ }).click(); await a.waitForTimeout(900);
{ const nf = lebt((await S()).postvorgang).find((x) => x.werte.art === 'nachfrist');
  ok(!!nf && nf.werte.bezug_auf === rg && nf.werte.firma === fi && !!nf.werte.frist && /§ 13 Abs\. 5 Nr\. 2 VOB\/B/.test(nf.werte.einleitung) && /Nachfrist bis zum/.test(nf.werte.einleitung) && /Riss im Putz/.test(nf.werte.text), 'Nachfrist: bezieht sich auf die Rüge, Satz nach der Abnahme, Sachverhalt übernommen');
  ok(await a.getByRole('button', { name: /Nächster Schritt: Ersatzvornahme/ }).count() === 1, 'an der Nachfrist: nächster Schritt Ersatzvornahme');
  await a.getByRole('button', { name: /Nächster Schritt: Ersatzvornahme/ }).click(); await a.waitForTimeout(900);
  const ev = lebt((await S()).postvorgang).find((x) => x.werte.art === 'ersatz');
  ok(!!ev && ev.werte.bezug_auf === nf.id && /auf Ihre Kosten durch ein anderes Unternehmen/.test(ev.werte.einleitung) && !/§ 8 Abs\. 3/.test(ev.werte.einleitung), 'Ersatzvornahme: Satz nach der Abnahme (§ 13), über die Nachfrist zur Rüge');
  const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'post.vorgang', objekt: nf.id } }); ok(r.status() === 200, 'Nachfrist als PDF'); }

// 3 Bauantrag: Nachforderung und Auflage – offen in „Alles offen“, erledigt weg
{ let v = lebt((await S()).version).find((x) => x.werte.bereich === 'bauantrag' && x.werte.projekt === p.id);
  if (!v) { await zu('Bauantrag'); await a.waitForTimeout(1500); v = lebt((await S()).version).find((x) => x.werte.bereich === 'bauantrag' && x.werte.projekt === p.id); }
  if (!v) { const id = crypto.randomUUID(); const r = await bef('version', 'anlegen', id, { projekt: p.id, bereich: 'bauantrag', name: 'Bauantrag', gueltig: true }); v = r.ok() ? { id } : null; }
  if (!v) ok(false, 'kein Bauantrag im Musterprojekt anzulegen');
  else { const n1 = crypto.randomUUID();
    // in der App: Prüfen & Ausdruck → „Nachforderungen & Auflagen“ – eine Auflage festhalten
    await zu('Bauantrag'); await a.getByRole('tab', { name: 'Prüfen & Ausdruck' }).click(); await a.waitForTimeout(900);
    { const k = a.locator('[aria-label="Von der Behörde"]'); ok(await k.count() === 1, 'Bauantrag → Prüfen & Ausdruck: Karte „Nachforderungen & Auflagen“');
      if (await k.count()) { await k.getByLabel('Was verlangt die Behörde?').fill('Stellplatznachweis vor Baubeginn'); await k.getByRole('button', { name: 'Festhalten' }).click(); await a.waitForTimeout(600);
        ok(lebt((await S()).antragspunkt).some((x) => x.werte.text === 'Stellplatznachweis vor Baubeginn' && x.werte.version === v.id) && /Stellplatznachweis/.test(await k.innerText()), 'Punkt festgehalten, steht in der Liste'); } }
    ok((await bef('antragspunkt', 'anlegen', n1, { projekt: p.id, version: v.id, art: 'nachforderung', text: 'Entwässerungsplan fehlt', datum: '2026-12-01', frist: '2026-12-15', erledigt: false })).ok(), 'Nachforderung anlegen');
    await zu('Post & Vorgänge'); await a.getByRole('tab', { name: 'Alles offen' }).click(); await a.waitForTimeout(1200);
    ok(await a.getByText(/Nachforderung: Entwässerungsplan fehlt/).count() >= 1, '„Alles offen“ zeigt die Nachforderung');
    await bef('antragspunkt', 'aendern', n1, { erledigt: true }); await a.waitForTimeout(900);
    ok(await a.getByText(/Nachforderung: Entwässerungsplan fehlt/).count() === 0, 'erledigt: nicht mehr offen'); } }

// 4 Prüfliste & Abschluss
await zu('Post & Vorgänge'); await a.getByRole('tab', { name: 'Prüfliste & Abschluss' }).click(); await a.waitForTimeout(600);
ok(await a.getByText('LPh 1 · Grundlagenermittlung').count() === 1 && await a.getByText('Projektabschluss').count() >= 1 && await a.getByText('0 von 5').count() === 1, 'Prüfliste: Abschnitte LPh 1–9 und Projektabschluss, LPh 1 mit 5 Punkten');
await a.getByLabel('Ortsbesichtigung').check(); await a.waitForTimeout(500);
ok(await a.getByText('1 von 5').count() === 1 && lebt((await S()).lph_haken).some((h) => h.werte.punkt === '1:b' && h.werte.erledigt === true && h.werte.von === ich.id), 'Haken: 1 von 5, mit Tag und Person');
{ const ab = a.getByRole('button', { name: 'Projekt abschließen' }); ok(await ab.isDisabled(), '„Projekt abschließen“ erst mit allen Punkten des Abschlusses');
  for (const t of [/Unterlagen an die Bauherr:in/, /Schlussrechnungen aller Firmen/, /Liste der Gewährleistungsfristen/]) await a.getByLabel(t).check();
  await a.waitForTimeout(500); ok(await ab.isEnabled(), 'alle drei abgehakt: Knopf frei');
  await ab.click(); await a.waitForTimeout(600);
  ok((await S()).projekt.find((x) => x.id === p.id).werte.status === 'abgeschlossen' && await a.getByText('Projekt abgeschlossen').count() === 1, 'Projekt steht auf „Abgeschlossen“');
  const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.gewaehrleistung', objekt: p.id } });
  ok(r.status() === 200 && (await r.body()).subarray(0, 5).toString() === '%PDF-', 'Gewährleistungsfristen als PDF ' + (r.status() === 200 ? '' : (await r.text()).slice(0, 200))); }
// Verwaltung: Punkt streichen, eigener Punkt
await zu('Verwaltung'); await a.getByRole('tab', { name: 'Prüfliste Leistungsphasen' }).click(); await a.waitForTimeout(600);
await a.getByLabel('Beratung zum Leistungs- und Untersuchungsbedarf').uncheck(); await a.waitForTimeout(400);
{ const f = a.getByPlaceholder('Eigener Punkt des Büros').first(); await f.fill('Baugrundgutachten angefordert'); await f.press('Enter'); await a.waitForTimeout(500); }
await zu('Post & Vorgänge'); await a.getByRole('tab', { name: 'Prüfliste & Abschluss' }).click(); await a.waitForTimeout(600);
ok(await a.getByText('1 von 5').count() === 1 && await a.getByLabel('Baugrundgutachten angefordert').count() === 1 && await a.getByLabel('Beratung zum Leistungs- und Untersuchungsbedarf').count() === 0, 'Liste des Büros: ein Punkt gestrichen, ein eigener dazu');
// 5 Eignung: Nachweis läuft ab → Erinnerung 30 Tage vorher; neues Datum zieht sie mit, ohne Datum fällt sie weg
{ await bef('benutzer', 'aendern', ich.id, { email: 'mk@buero.example' });
  await bef('kontakt', 'aendern', fi, { freistellung_bis: '2027-03-31' });
  const q = async () => lebt((await S()).nachricht).filter((x) => x.werte.quelle === `kontakt|${fi}|freistellung_bis` && x.werte.stand === 'wartet');
  ok((await q()).length === 1 && (await q())[0].werte.faellig === '2027-03-01' && /Freistellungsbescheinigung läuft ab: Putz Krause/.test((await q())[0].werte.betreff), 'Freistellung läuft ab: Erinnerung 30 Tage vorher');
  await bef('kontakt', 'aendern', fi, { freistellung_bis: '2028-03-31' }); ok((await q()).length === 1 && (await q())[0].werte.faellig === '2028-03-01', 'neues Datum: die Erinnerung zieht mit');
  await bef('kontakt', 'aendern', fi, { freistellung_bis: null }); ok((await q()).length === 0, 'Datum weg: Erinnerung weg'); }
// 6 Planfreigabe: Prüfvermerk je Plan und Index
{ const pf = crypto.randomUUID(); const r = await bef('plan_freigabe', 'anlegen', pf, { projekt: p.id, plan: 'A-101', index: 'b', stand: 'anmerkung', am: '2026-12-08', von: ich.id, notiz: 'Maßkette fehlt' });
  ok(r.ok() && lebt((await S()).plan_freigabe).some((x) => x.id === pf && x.werte.stand === 'anmerkung'), 'Planfreigabe: Prüfvermerk speichern ' + (r.ok() ? '' : await r.text())); }
ok(fehler.length === 0, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
