// Alles offen (eine Liste, zwei Orte): Post & Vorgänge zeigt Mängel aus dem Bautagebuch, Erinnerungen und eigene Aufgaben nach Zeit,
// mit Auswahl oben, Haken und „+ Neue Aufgabe“; rechts die Karte des Punkts; die Startseite zeigt „Zu tun“ daraus. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const o = await S();
const ich = o.benutzer.find((x) => x.werte.name === 'Matthias'), pr = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const tag = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('sv');
const b = crypto.randomUUID(), m = crypto.randomUUID(), e = crypto.randomUUID(), ue = crypto.randomUUID();
const befehl = (objekt, art, objektId, werte) => ({ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte });
const r = await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('benutzer', 'aendern', ich.id, { email: 'mk@buero.example' }),
  befehl('tagesbericht', 'anlegen', b, { projekt: pr.id, datum: tag(-3) }),
  befehl('bericht_eintrag', 'anlegen', m, { projekt: pr.id, bericht: b, art: 'mangel', text: 'Riss in der Wand Treppenhaus', frist: tag(-1) }),
  befehl('nachricht', 'anlegen', e, { an: 'mk@buero.example', betreff: 'Erinnerung: Abnahme Fenster vorbereiten', text: 'Notiz', art: 'erinnerung', stand: 'wartet', faellig: tag(0), projekt: pr.id }),
  befehl('honorar_ueberschlag', 'anlegen', ue, { wofuer: 'EFH Am Hang', datum: tag(-2) })] } });
ok(r.ok(), 'Ausgangslage angelegt');
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(500);
await a.getByRole('tab', { name: /Alles offen/ }).or(a.getByRole('button', { name: /Alles offen/ })).first().click(); await a.waitForTimeout(600);
const liste = a.locator('.alles-offen');
await liste.waitFor();
// Vorgabe für alle (Wunsch 10.12.2026): Nach Projekten (Vorschläge links, To-dos in Kästen je Projekt); seit 12.12.2026 „Meine Projekte“ – Vorschläge nur aus eigenen Projekten
{ const ml = a.getByRole('toolbar', { name: 'Menüleiste' });
  ok(await ml.getByRole('button', { name: 'Nach Projekten' }).getAttribute('aria-pressed') === 'true' && await liste.getByRole('radiogroup', { name: 'Welche Projekte' }).getByRole('radio', { name: 'Meine Projekte' }).getAttribute('aria-checked') === 'true'
    && await liste.locator('.ao-zwei.ao-je-projekt').count() === 1, 'ab Werk: Meine Projekte, Nach Projekten');
  // die Prüfungen unten gehen von der Liste des gewählten Projekts ohne Kästen aus – wie eine Person, die das umgestellt hat
  await ml.getByRole('button', { name: 'Nach Projekten' }).click(); await liste.getByRole('radiogroup', { name: 'Welche Projekte' }).getByRole('radio').first().click(); await a.waitForTimeout(400); }
const zeile = (t) => liste.locator('.ao-zeile').filter({ hasText: t });
ok(await zeile('Riss in der Wand').count() === 1, 'Mangel aus dem Bautagebuch steht da');
ok(/Musterprojekt/.test(await zeile('Riss in der Wand').locator('.ao-projekt-klein').innerText()), 'Projekt klein über Art und Titel – auch mit gewähltem Projekt (05.12.2026)');
ok(/Überfällig/.test(await liste.locator('.ao-gruppe').first().innerText()), 'nach Zeit gegliedert, Überfälliges oben und rot');
ok(await zeile('Abnahme Fenster vorbereiten').count() === 1, 'Erinnerung an mich steht da');
ok(await zeile('Honorar-Überschlag zuordnen: EFH Am Hang').count() === 1, 'Honorar-Überschlag ohne Akquise: zuordnen (wie bisher)');
await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('honorar_ueberschlag', 'loeschen', ue, {})] } }); await a.waitForTimeout(800);
ok(await zeile('Honorar-Überschlag zuordnen').count() === 0, 'Überschlag gelöscht: der Punkt ist weg');
// + Neue Aufgabe
// ＋ neben „Meine To-dos“ (05.12.2026): kleines Fenster mit Projektwahl – ab Werk ohne Projekt (21.12.2026, vorher das aktuelle)
await liste.getByRole('button', { name: 'Neue To-do', exact: true }).click();
{ const d = a.getByRole('dialog', { name: 'Neue To-do' }); await d.waitFor();
  ok(!/Musterprojekt/.test(await d.locator('.auswahlliste-knopf').first().innerText()) && (await d.locator('.fenster-knoepfe button').allInnerTexts()).join('|') === 'Abbrechen|OK', 'Neue Aufgabe: oben das Projekt (ab Werk ohne), Abbrechen · OK');
  await d.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();   // hier ins Projekt (die Prüfungen danach rechnen damit)
  await d.getByLabel('Was ist zu tun?').fill('Statik nachfordern'); await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(700); }
const auf = ((await S()).aufgabe ?? []).filter((x) => !x.geloescht);
ok(auf.length === 1 && auf[0].werte.titel === 'Statik nachfordern' && auf[0].werte.von === ich.id && auf[0].werte.personen === ich.id && auf[0].werte.projekt === pr.id, 'Aufgabe für mich im Projekt angelegt');
ok(await zeile('Statik nachfordern').count() === 1, 'neue Aufgabe in der Liste (ohne Datum)');
ok(await a.locator('aside, .details, .rechts').getByText('Was ist zu tun?').count() > 0, 'rechts die Karte der Aufgabe');
ok(/Angelegt von Matthias/.test(await a.locator('.platz-rechts .karte-vermerk').first().innerText().catch(() => '')) && await a.locator('.platz-rechts').getByLabel('Angelegt von').count() === 0, 'Herkunft als Textvermerk „Angelegt von …“, kein Eingabefeld');
// schmale Details, langer Projektname (05.12.2026): die Karte bleibt so breit wie die Seite – kein Querscrollen (Ursache: <fieldset> hat ab Browser min-width: min-content)
{ const alt = pr.werte.name; await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('projekt', 'aendern', pr.id, { name: alt + ' Volckmarstraße 31, Erweiterung Wohnhaus' })] } }); await a.waitForTimeout(700);
  await a.evaluate(() => document.querySelector('.plaetze').style.setProperty('--rechts-breite', '290px')); await a.waitForTimeout(200);
  ok(await a.locator('.platz-rechts .karte').evaluate((k) => [...k.querySelectorAll('*')].every((e) => e.getBoundingClientRect().right <= k.getBoundingClientRect().right + 1)), 'schmale Details mit langem Projektnamen: nichts ragt über die Karte');
  await a.evaluate(() => document.querySelector('.plaetze').style.removeProperty('--rechts-breite'));
  await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('projekt', 'aendern', pr.id, { name: alt })] } }); await a.waitForTimeout(500); }
// Fälligkeit setzen: Erinnerung wartet im Postausgang, steht aber nicht doppelt in der Liste; Aufgabe an jemand anderen: Mitteilung
await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('aufgabe', 'aendern', auf[0].id, { faellig: tag(2) })] } }); await a.waitForTimeout(800);
const erin = () => S().then((o) => (o.nachricht ?? []).filter((x) => !x.geloescht && x.werte.quelle === `aufgabe|${auf[0].id}`));
let ae = await erin();
ok(ae.length === 1 && ae[0].werte.stand === 'wartet' && ae[0].werte.an === 'mk@buero.example' && String(ae[0].werte.faellig).slice(0, 10) === tag(2) && /Aufgabe fällig: Statik/.test(ae[0].werte.betreff), 'Erinnerung zur Fälligkeit wartet');
ok(await zeile('Statik nachfordern').count() === 1, 'Erinnerung steht nicht doppelt in der Liste');
const andere = (await S()).benutzer.find((x) => x.id !== ich.id && !x.geloescht);
if (andere) {
  await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('benutzer', 'aendern', andere.id, { email: 'kollegin@buero.example' })] } });
  const k = crypto.randomUUID();
  await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('aufgabe', 'anlegen', k, { titel: 'Bemusterung vorbereiten', von: ich.id, personen: andere.id, projekt: pr.id })] } }); await a.waitForTimeout(800);
  const mt = ((await S()).nachricht ?? []).filter((x) => x.werte.quelle === `aufgabe|${k}|neu`);
  ok(mt.length === 1 && mt[0].werte.an === 'kollegin@buero.example' && mt[0].werte.art === 'mitteilung' && /Matthias hat dir eine Aufgabe gegeben/.test(mt[0].werte.text), 'Mitteilung an die Kollegin');
  ok(await liste.getByRole('radio', { name: /^Warte auf 1/ }).count() === 1 && await zeile('Bemusterung').count() === 0, 'an andere gegeben: unter „Warte auf“, nicht in „Alle“');
  await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('aufgabe', 'loeschen', k, {})] } }); await a.waitForTimeout(400);
} else ok(false, 'zweite Person für die Mitteilung');
// Termin (Firma laut Plan erwartet, nicht da) – und in den Einstellungen abschaltbar
const firma = (await S()).kontakt.find((x) => !x.geloescht);
await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('bericht_eintrag', 'anlegen', crypto.randomUUID(), { projekt: pr.id, bericht: b, art: 'anwesend', firma: firma.id, nicht_da: true })] } }); await a.waitForTimeout(700);
ok(await liste.locator('.ao-zeile').filter({ hasText: '1 Tag nicht da' }).count() === 1, 'Termin: Firma nicht da steht da');
const rg = ((await S()).zutun_regel ?? []), rgl = (k) => rg.find((x) => x.werte.regel === k);
ok(rg.length >= 15 && rgl('termine')?.werte.wie === 'meldung' && rgl('terminruege')?.werte.wert === 5 && rgl('vergabe')?.werte.wie === 'aus', 'Zu-tun-Regeln ab Werk (wie bisher): Termine an, Terminrüge ab 5 AT, Vergabe aus');
await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('zutun_regel', 'aendern', rgl('termine').id, { wie: 'aus' })] } }); await a.waitForTimeout(700);
ok(await liste.locator('.ao-zeile').filter({ hasText: 'nicht da' }).count() === 0, 'Regel „Firma erwartet, nicht da“ aus: weg');
await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('zutun_regel', 'aendern', rgl('termine').id, { wie: 'liste' })] } }); await a.waitForTimeout(500);
// Klick auf den Mangel: rechts die Karte des Eintrags
// die Liste rollt in der Mitte (Fehler 05.12.2026: ließ sich nicht nach unten rollen) – jede Spalte für sich (Wunsch 05.12.2026)
ok(await a.locator('.alles-offen').evaluate((e) => e.getBoundingClientRect().bottom <= e.closest('.platz-mitte').getBoundingClientRect().bottom + 1
  && [...e.querySelectorAll('.ao-spalte > .ao-liste')].length === 2 && [...e.querySelectorAll('.ao-spalte > .ao-liste')].every((l) => getComputedStyle(l).overflowY === 'auto')), 'Alles offen bleibt in der Mitte, Vorschläge und Meine To-dos rollen je für sich');
// ein Mangel (Karte des Eintrags): „Später“ steht in der Karte rechts – die Liste bleibt breit, die Details bleiben rechts (Fehler 05.12.2026)
{ const vorher = (await a.locator('.alles-offen').boundingBox()).width;
  await zeile('Riss in der Wand').locator('.ao-inhalt').click(); await a.waitForTimeout(400);
  const rechts = a.locator('.platz-rechts');
  ok(await rechts.getByText('Riss in der Wand Treppenhaus').count() > 0 && Math.abs((await a.locator('.alles-offen').boundingBox()).width - vorher) < 5, `Karte des Mangels rechts, Liste unverändert breit (${Math.round(vorher)} px)`);
  // Doppelklick: die Eigenschaften als Fenster über der Ansicht (Popup, kein eigenes Browserfenster)
  await zeile('Riss in der Wand').locator('.ao-inhalt').dblclick(); await a.waitForTimeout(500);
  const pop = a.getByRole('dialog').filter({ hasText: 'Riss in der Wand' });
  ok(await pop.count() > 0 && a.context().pages().length === 1, 'Doppelklick öffnet die Eigenschaften als Fenster über der Ansicht');
  await a.keyboard.press('Escape'); await a.waitForTimeout(300);
  while (await a.getByRole('dialog').count()) { await a.getByRole('dialog').last().getByRole('button', { name: /^(Schließen|OK|Abbrechen)$/ }).first().click(); await a.waitForTimeout(300); }
}
await zeile('Riss in der Wand').locator('.ao-inhalt').click(); await a.waitForTimeout(400);
ok(await a.getByText('Erledigung').count() > 0, 'rechts die Karte des Mangels');
// Auswahl oben
await liste.getByRole('radio', { name: /^Mängel/ }).click(); await a.waitForTimeout(300);
ok(await liste.locator('.ao-zeile').count() === 1, 'Auswahl „Mängel“ zeigt nur den Mangel');
await liste.getByRole('radio', { name: /^Alle \d/ }).click(); await a.waitForTimeout(300);
// Mängelliste als PDF zum Weitergeben: die offenen Mängel der Liste
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await a.getByRole('menuitem', { name: /^Mängelliste/ }).click();
const dv = a.getByRole('dialog', { name: /Mängelliste/ }); await dv.waitFor(); await a.waitForTimeout(800);
const dhtml = await a.evaluate(() => document.querySelector('.druck-blatt-wurzel')?.shadowRoot?.innerHTML ?? '');
ok(/Riss in der Wand Treppenhaus/.test(dhtml) && /Mängelliste/.test(dhtml), 'Mängelliste als PDF: mit dem offenen Mangel');
await dv.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
// To-do-Liste und Excel (Wunsch 05.12.2026): was die Liste zeigt
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).count() === 1, 'ein „Drucken“ (Gleiches zusammengefasst)');
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await a.getByRole('menuitem', { name: /^To-do-Liste/ }).click();
{ const dt = a.getByRole('dialog', { name: /To-do-Liste/ }); await dt.waitFor(); await a.waitForTimeout(800);
  const h = await a.evaluate(() => document.querySelector('.druck-blatt-wurzel')?.shadowRoot?.innerHTML ?? '');
  ok(/Statik nachfordern/.test(h) && /To-do-Liste/.test(h), 'To-do-Liste als PDF: mit der eigenen To-do');
  await dt.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300); }
{ const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Excel' }).click()]);
  ok(/^Alles offen .*\.xlsx$/.test(dl.suggestedFilename()), 'Excel: ' + dl.suggestedFilename()); }
ok(await a.getByRole('radiogroup', { name: 'Welche Projekte' }).getByRole('radio').count() === 3, 'Umschalter „Projekt | Meine Projekte | Alle Projekte“ statt Haken');
// Suchen in der Menüleiste
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByLabel('Suchen').fill('Riss'); await a.waitForTimeout(300);
ok(await liste.locator('.ao-zeile').count() === 1, 'Suchen in der Menüleiste sucht in der Liste');
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByLabel('Suchen').fill(''); await a.waitForTimeout(200);
// Zwei Spalten (05.12.2026): links Vorschläge, rechts „Meine To-dos“ – → übernimmt den Mangel als To-do (Drag & Drop geht genauso)
const vorschlaege = liste.locator('section[aria-label="Vorschläge"]'), todos = liste.locator('section[aria-label="Meine To-dos"]');
ok(await vorschlaege.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).count() === 1 && await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).count() === 0, 'Mangel steht links bei den Vorschlägen');
await vorschlaege.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).locator('.ao-rueber').click(); await a.waitForTimeout(500);
ok(await vorschlaege.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).count() === 0 && await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).count() === 1, '→: der Mangel ist jetzt eine To-do (rechts), links weg');
// zurückziehen (Wunsch 05.12.2026): per Drag & Drop nach links – weder erledigt noch gelöscht, der Vorschlag steht wieder links
await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).dragTo(vorschlaege); await a.waitForTimeout(500);
const rissAufgabe = async () => ((await S()).aufgabe ?? []).find((x) => /Riss in der Wand/.test(String(x.werte.titel)));
ok(await vorschlaege.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).count() === 1 && await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).count() === 0
  && (await rissAufgabe())?.werte.zurueckgelegt === true && !(await rissAufgabe())?.geloescht && (await rissAufgabe())?.werte.erledigt !== true, 'Drag & Drop nach links: zurück bei den Vorschlägen – nicht erledigt, nicht gelöscht');
// und per Drag & Drop wieder herüber: dieselbe To-do kommt zurück
const vorher = (await rissAufgabe()).id;
await vorschlaege.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).dragTo(todos); await a.waitForTimeout(500);
ok(await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).count() === 1 && (await rissAufgabe()).id === vorher && !(await rissAufgabe()).werte.zurueckgelegt
  && ((await S()).aufgabe ?? []).filter((x) => /Riss in der Wand/.test(String(x.werte.titel))).length === 1, 'Drag & Drop nach rechts: dieselbe To-do wieder da (keine zweite)');
// ← an der To-do geht auch, Strg+Z holt sie wieder
await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).getByRole('button', { name: /Zurück zu den Vorschlägen/ }).click(); await a.waitForTimeout(400);
ok(await vorschlaege.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).count() === 1, '←: zurück bei den Vorschlägen');
await vorschlaege.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).locator('.ao-rueber').click(); await a.waitForTimeout(500);
// In meinen Kalender (wie bisher): Rechtsklick auf die To-do mit Fälligkeit → Mail an mich mit termin.ics
await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).click({ button: 'right' }); await a.waitForTimeout(200);
const kal = a.locator('.kontextmenue').getByRole('menuitem', { name: /In meinen Kalender/ });
if (await kal.count()) { await kal.click(); await a.waitForTimeout(500);
  const n = ((await S()).nachricht ?? []).find((x) => /^termin\|aufgabe\|/.test(String(x.werte.anhaenge ?? '')));
  ok(!!n || await a.getByText(/fehlt die E-Mail-Adresse/).count() > 0, 'In meinen Kalender: Nachricht mit Kalendereinladung im Postausgang (oder Hinweis auf fehlende Adresse)');
} else { ok(false, 'Kontextmenü an der To-do: „In meinen Kalender“'); await a.keyboard.press('Escape'); }
ok(await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).locator('.ao-art').innerText() === 'Mangel' && await todos.locator('.ao-zeile', { hasText: 'Statik nachfordern' }).locator('.ao-art').count() === 0, 'To-do aus einem Mangel heißt weiter „Mangel“, eine eigene trägt kein „To-do“ (steht schon drüber)');
// Haken an der To-do: erledigt auch den Mangel
const t0 = Date.now(); await todos.locator('.ao-zeile', { hasText: 'Riss in der Wand' }).locator('.ao-haken').click(); const dauer = Date.now() - t0; await a.waitForTimeout(600);
ok(((await S()).bericht_eintrag ?? []).find((x) => x.id === m)?.werte.erledigt === true, 'Haken an der To-do erledigt den Mangel im Bautagebuch');
ok(await zeile('Riss in der Wand').count() === 0, 'erledigter Mangel ist weg');
// „Erledigte“ (Wunsch 05.12.2026): unten in den Listen, durchgestrichen; der Haken nimmt es zurück · „Nach Projekten“: Kästen je Projekt
{ const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
  await leiste.getByRole('button', { name: 'Erledigte' }).click(); await a.waitForTimeout(400);
  const erl = a.locator('.alles-offen .ao-zeile.erledigt', { hasText: 'Riss in der Wand' });
  ok(await erl.count() === 1 && (((await S()).bericht_eintrag ?? []).find((x) => x.id === m)?.werte.erledigt_am ?? '').length === 10, 'Erledigte: der Mangel steht einmal unten (als To-do), mit Datum');
  // Erledigt am: vorbelegt, von Hand änderbar (Entscheidung 06.12.2026)
  const am = async (werte) => { await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'bericht_eintrag', art: 'aendern', objektId: m, werte }] } }); return ((await S()).bericht_eintrag ?? []).find((x) => x.id === m)?.werte.erledigt_am ?? ''; };
  ok(await am({ erledigt_am: '2026-11-30' }) === '2026-11-30', 'Erledigt am von Hand geändert');
  ok(await am({ erledigt: false }) === '' && await am({ erledigt: true, erledigt_am: '2026-11-28' }) === '2026-11-28', 'Haken weg: leer; mit eigenem Datum abgehakt: das Datum gilt');
  await leiste.getByRole('button', { name: 'Nach Projekten' }).click(); await a.waitForTimeout(400);
  ok(await a.locator('.alles-offen .ao-kasten').count() >= 1 && await a.locator('.alles-offen .ao-zeile.kompakt').count() >= 1, 'Nach Projekten: To-dos in Kästen, Vorschläge kompakt');
  await a.locator('.alles-offen .ao-kasten').first().getByRole('button', { name: /^Neue To-do: / }).click();
  { const d = a.getByRole('dialog', { name: 'Neue To-do' }); await d.waitFor();
    ok(/Musterprojekt/.test(await d.locator('.auswahlliste-knopf').innerText()), 'Neue Aufgabe im Kasten: das Projekt des Kastens vorgewählt');
    await d.getByLabel('Was ist zu tun?').fill('Kasten-Aufgabe'); await d.getByLabel('Was ist zu tun?').press('Enter'); await a.waitForTimeout(600); }
  ok(await a.locator('.alles-offen .ao-kasten').first().getByText('Kasten-Aufgabe').count() === 1, 'Neue To-do steht im Kasten');
  // Drag & Drop in einen anderen Projekt-Kasten ändert das Projekt der To-do (nur eigene, nicht aus einem Vorschlag)
  const zweite = crypto.randomUUID();   // eine To-do ohne Projekt – gibt den zweiten Kasten
  await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('aufgabe', 'anlegen', zweite, { titel: 'Ohne-Projekt-Aufgabe', personen: ich.id, von: ich.id })] } }); await a.waitForTimeout(800);
  const alleProjekte = a.getByRole('radiogroup', { name: 'Welche Projekte' }).getByRole('radio', { name: 'Alle Projekte' });
  if (await alleProjekte.count()) { await alleProjekte.click(); await a.waitForTimeout(300); }
  if (await a.locator('.alles-offen .ao-kasten').count() >= 2) {
    const vorher = ((await S()).aufgabe ?? []).find((x) => x.werte.titel === 'Kasten-Aufgabe')?.werte.projekt;
    await a.locator('.alles-offen .ao-zeile', { hasText: 'Kasten-Aufgabe' }).dragTo(a.locator('.alles-offen .ao-kasten').last()); await a.waitForTimeout(600);
    const nach = ((await S()).aufgabe ?? []).find((x) => x.werte.titel === 'Kasten-Aufgabe')?.werte.projekt;
    ok(nach !== vorher && await a.locator('.alles-offen .ao-kasten').last().getByText('Kasten-Aufgabe').count() === 1, 'To-do in einen anderen Projekt-Kasten gezogen: Projekt geändert');
  } else ok(false, 'Für Drag & Drop zwischen Kästen fehlt ein zweiter Kasten');
  await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('aufgabe', 'loeschen', zweite)] } }); await a.waitForTimeout(500);
  // To-dos lassen sich im Fenster löschen (Wunsch 05.12.2026) – Doppelklick, „Löschen“ links unten; wieder weg, damit die Zählungen unten stimmen
  await a.locator('.alles-offen .ao-zeile', { hasText: 'Kasten-Aufgabe' }).locator('.ao-inhalt').dblclick();
  { const d = a.getByRole('dialog').filter({ hasText: 'Kasten-Aufgabe' }); await d.getByRole('button', { name: 'Löschen' }).click(); await a.waitForTimeout(500); }
  ok(((await S()).aufgabe ?? []).find((x) => x.werte.titel === 'Kasten-Aufgabe')?.geloescht === true && await a.getByRole('dialog').count() === 0, 'To-do im Fenster gelöscht');
  if (await alleProjekte.count()) { await a.getByRole('radiogroup', { name: 'Welche Projekte' }).getByRole('radio').first().click(); await a.waitForTimeout(300); }
  await leiste.getByRole('button', { name: 'Nach Projekten' }).click(); await leiste.getByRole('button', { name: 'Erledigte' }).click(); await a.waitForTimeout(300);
}
console.log(`     Haken: ${dauer} ms`);
// Startseite: Zu tun
await a.getByTitle('Zur Startseite').click(); await a.locator('.st-raster').waitFor();
const zt = a.locator('.zutun'); await zt.waitFor();
ok((await zt.innerText()).includes('Musterprojekt') && /3 offen/.test(await zt.innerText()) && (await zt.locator('.ao-zeile').filter({ hasText: 'Statik nachfordern' }).count()) === 1, 'Startseite „Zu tun“ zeigt die nächsten Punkte (mit Projekt)');
await zt.locator('.ao-zeile').filter({ hasText: 'Statik nachfordern' }).locator('.ao-haken').click(); await a.waitForTimeout(600);
ok(((await S()).aufgabe ?? []).find((x) => x.id === auf[0].id)?.werte.erledigt === true && /2 offen/.test(await zt.innerText()), 'Haken auf der Startseite erledigt die Aufgabe');
ok((await erin()).length === 0, 'erledigt: die Erinnerung ist gelöscht (sammelt sich nicht an)');
// Neu … → Aufgabe
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neu …' }).click();
const n = a.getByRole('dialog', { name: 'Neu anlegen' }); ok(/Musterprojekt/.test(await n.locator('.auswahlliste-knopf').first().innerText()), 'Neu anlegen: oben das Projekt (ab Werk das aktuelle)');
await n.getByRole('radio', { name: /^To-do/ }).click(); await n.waitFor({ state: 'detached' });
{ const d = a.getByRole('dialog', { name: 'Neue To-do' }); await d.getByLabel('Was ist zu tun?').fill('Neue Aufgabe'); await d.getByRole('button', { name: 'OK' }).click(); } await a.waitForTimeout(700);
ok(((await S()).aufgabe ?? []).filter((x) => !x.geloescht && x.werte.erledigt !== true).length === 1 && await a.locator('.alles-offen').count() === 1, 'Neu … → Aufgabe legt an und zeigt „Alles offen“');
// Rechnung in Prüfung: steht mit Prüffrist (VOB/B § 16) da, Klick führt in die Rechnungen des LVs
{ const sch = await S(), pr = sch.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), lv = { id: crypto.randomUUID() };
  {
    const rid = crypto.randomUUID();
    await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: lv.id, werte: { projekt: pr.id, nummer: '9', name: 'Maler' } }, { id: crypto.randomUUID(), gesehen: 0, objekt: 'rechnung', art: 'anlegen', objektId: rid, werte: { projekt: pr.id, lv: lv.id, nummer: 'AR-7', art: 'abschlag', eingang: tag(-17), status: 'offen' } }] } });
    await a.waitForTimeout(800);
    const z = a.locator('.ao-zeile', { hasText: 'AR-7' });
    ok(await z.count() === 1 && (await z.innerText()).includes(`${tag(4).slice(8, 10)}.${tag(4).slice(5, 7)}.`), 'Rechnung in Prüfung mit Prüffrist 21 Tage ab Eingang – ab 7 Tagen vor Fristende (Regel wie bisher)');
    await z.locator('.ao-inhalt').click(); await a.waitForTimeout(300);
    await a.locator('.platz-rechts').getByRole('button', { name: 'Öffnen' }).click(); await a.waitForTimeout(800);
    ok(await a.getByRole('tab', { name: 'Rechnungen', exact: true }).getAttribute('aria-selected') === 'true' || /Rechnungen/.test(await a.locator('.kopf').innerText()), 'Öffnen führt in die Rechnungen des LVs');
  }
}
// Später zeigen und ausblenden (je Person, wie bisher), wieder zeigen unter Mein Konto; eigene Abweichung „für mich aus“
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(500);
await a.getByRole('tab', { name: /Alles offen/ }).first().click(); await a.waitForTimeout(500);
await liste.locator('.ao-zeile').filter({ hasText: 'nicht da' }).locator('.ao-inhalt').click();
await a.locator('.platz-rechts').getByRole('button', { name: 'morgen' }).click(); await a.waitForTimeout(500);
ok(await liste.locator('.ao-zeile').filter({ hasText: 'nicht da' }).count() === 0, 'Später: morgen – der Punkt ist bis dahin weg');
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click();
await a.getByRole('tab', { name: 'Mein Konto', exact: true }).click();
const zr = a.locator('.zutun-zurueck'); await zr.waitFor();
ok(/nicht da/.test(await zr.innerText()) && /bis /.test(await zr.innerText()), 'Mein Konto zeigt Zurückgestelltes: ' + (await zr.innerText()).replace(/\s+/g, ' '));
await zr.getByRole('button', { name: 'wieder zeigen' }).click(); await a.waitForTimeout(400);
// Regeln nur noch Schritt für Schritt (17.12.2026): Mein Konto zeigt den Knopf, der Assistent die Bausteine je Bereich
const kk = a.locator('aside.karte[aria-label="Meine Regeln für „Alles offen“"]');
ok(await kk.locator('.rb-block').count() === 0, 'Mein Konto → Meldungen: keine lange Seite mehr, nur der Assistent');
await kk.getByRole('button', { name: /Assistent neu starten|Regeln einrichten/ }).click();
const ad = a.getByRole('dialog').last(); await ad.waitFor();
await ad.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(300);   // Wie melden
// Benachrichtigungen per Mail an mich aus – auch bis zu einem Tag (wie bisher „Keine Mails an mich“)
const mk = ad.locator('.rb-fuer-alle');
await mk.getByRole('radio', { name: 'aus', exact: true }).click(); await a.waitForTimeout(500);
const ichW = async () => (await S()).benutzer.find((x) => x.werte.mails === 'aus')?.werte ?? {};
ok((await ichW()).mails === 'aus' && await mk.getByText(/aus bis einschließlich/).count() > 0, 'Benachrichtigungen per Mail: aus – „aus bis“ erscheint');
await mk.getByRole('radio', { name: 'an', exact: true }).click(); await a.waitForTimeout(500);
ok(!(await ichW()).mails, 'wieder an');
await ad.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200);   // Rechnungen & Nachträge
await ad.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(300);   // Baustelle & Termine
const regeln = ad.locator('.rb-liste');
ok(/wie Büro/.test(await regeln.locator('.rb-block').first().locator('.meld-herkunft').innerText()), 'klein „wie Büro“ am Baustein');
{ const t = await regeln.locator('.rb-block', { hasText: 'Firma erwartet, nicht da' }).locator('.meld-zahl').innerText(); ok(/^1 in der Liste/.test(t), 'Zähler je Art (live): „Firma erwartet, nicht da“ – ' + t); }
// für mich aus, dann „wie Büro“ zurück
{ const z = regeln.locator('.rb-block', { hasText: 'Firma erwartet, nicht da' });
  await z.locator('.rb-schalter input').uncheck(); await a.waitForTimeout(500);
  ok(/persönlich/.test(await z.locator('.meld-herkunft').innerText()), 'für mich aus: klein „persönlich“');
  await z.locator('.meld-herkunft').getByRole('button', { name: 'wie Büro' }).click(); await a.waitForTimeout(800);
  ok(!/persönlich/.test(await z.locator('.meld-herkunft').innerText()) && /^\d+ in der Liste/.test(await z.locator('.meld-zahl').innerText()), '„wie Büro“: zurück auf die Einstellung des Büros – die Art zählt wieder'); }
await ad.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
// Ein Klick am Hinweis: „Diese Art nicht mehr zeigen“ (Kontextmenü) – nur für mich, wieder an unter Mein Konto → Meldungen
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(500);
await a.getByRole('tab', { name: /Alles offen/ }).first().click(); await a.waitForTimeout(500);
await liste.locator('.ao-zeile').filter({ hasText: 'nicht da' }).click({ button: 'right' }); await a.waitForTimeout(200);
const km = a.locator('.kontextmenue');
ok(await km.getByRole('menuitem', { name: 'Diese Art nicht mehr zeigen' }).count() === 1 && await km.getByRole('menuitem').count() <= 9, 'Kontextmenü am Hinweis: öffnen, später, ausblenden, diese Art nicht mehr zeigen');
await km.getByRole('menuitem', { name: 'Diese Art nicht mehr zeigen' }).click(); await a.waitForTimeout(500);
ok(await liste.locator('.ao-zeile').filter({ hasText: 'nicht da' }).count() === 0 && ((await S()).zutun_eigen ?? []).some((x) => x.werte.regel === 'termine' && x.werte.wie === 'aus'), 'ein Klick: die Art ist für mich aus (Büro-Regel bleibt an)');
// ⚙ in Post & Vorgänge → Verwaltung → Meldungen: Notbremse, Bündeln, alle Arten mit Zähler, Erinnerungen aus dem Bauzeitenplan
await a.locator('.kopf').getByRole('button', { name: 'Einstellungen' }).click(); await a.waitForTimeout(600);
const mb = a.locator('.platz-mitte .meldungen');
ok(await mb.getByRole('heading', { name: 'Meldungen' }).count() === 1 && await mb.getByText('Erinnerungen aus den Bauzeitenplänen verschicken').count() > 0, '⚙ in Post & Vorgänge führt zu Verwaltung → Meldungen (eine Seite)');
ok(await mb.locator('.rb-block').count() === 0 && await mb.getByRole('button', { name: 'Bürovorlage bearbeiten …' }).count() === 1, 'Meldungen: Bürovorlage nur über den Assistenten');
await mb.locator('.meld-notbremse').getByRole('radio', { name: 'Benachrichtigungen aus' }).click(); await a.waitForTimeout(500);
ok(await mb.locator('.meld-notbremse.aktiv').count() === 1 && (await S()).mailserver?.[0]?.werte.mail_aus === 'benachrichtigungen', 'Notbremse: Benachrichtigungen aus – rot markiert');
await mb.locator('.meld-notbremse').getByRole('radio', { name: 'normal' }).click(); await a.waitForTimeout(500);
ok(await mb.locator('.meld-notbremse.aktiv').count() === 0, 'Notbremse wieder gelöst');
await a.getByRole('tab', { name: 'Mail & Versand', exact: true }).click(); await a.waitForTimeout(500);
ok(await a.locator('.platz-mitte').getByText('Erinnerungen bündeln').count() === 0, 'Mail & Versand: Bündeln und Notbremse stehen nur unter Meldungen');
await a.getByRole('tab', { name: 'Meldungen', exact: true }).click(); await a.waitForTimeout(400); await a.screenshot({ path: '/tmp/pruef/meldungen.png', fullPage: true });
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
