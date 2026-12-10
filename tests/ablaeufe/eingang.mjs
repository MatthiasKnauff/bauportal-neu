// Posteingang: ohne Postfach eine klare Auskunft; Mails zu den Projekten stehen in „Alles offen“ unter „Mails“, der Haken erledigt;
// Einstellungen je Person unter Mein Konto. Läuft nach f2.mjs (das Lesen eines echten Postfachs prüft der Server-Test nicht).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const r = await (await a.request.post(B + '/api/eingang/abrufen', { data: {} })).json();
ok(r.neu === 0 && /kein Postfach/.test(r.fehler[0] ?? ''), 'ohne Postfach: Auskunft statt Fehler');
const sch = await S(), mk = sch.benutzer.find((x) => x.werte.anmeldename === 'mk'), pr = sch.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const id = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'eingang', art: 'anlegen', objektId: id,
  werte: { benutzer: mk.id, betreff: 'Frage zur Dachrinne', von_name: 'Dachbau Krüger', von: 'info@dachbau-krueger.de', zeit: new Date().toISOString(), art: 'Nachricht', projekt: pr.id, grund: 'Absender: Dachbau Krüger', mail_id: 'test:1' } }] } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(700);
await a.locator('.alles-offen').getByRole('radio', { name: /^Mails/ }).click(); await a.waitForTimeout(300);
const z = a.locator('.ao-zeile', { hasText: 'Frage zur Dachrinne' });
ok(await z.count() === 1, 'Mail in „Alles offen“ unter „Mails“');   // ab Werk „Nach Projekten“: die Vorschläge kompakt, nur der Titel
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Postfach lesen' }).count() === 1, 'Knopf „Postfach lesen“');
await z.locator('.ao-haken').click(); await a.waitForTimeout(500);
ok((await S()).eingang.find((x) => x.id === id).werte.erledigt === true && await a.locator('.ao-zeile', { hasText: 'Frage zur Dachrinne' }).count() === 0, 'Haken erledigt die Mail');
// Vorschlag wie bisher: eine Frage → „antworten“ in zwei Tagen als Aufgabe
const id2 = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'eingang', art: 'anlegen', objektId: id2,
  werte: { benutzer: mk.id, betreff: 'Fallrohr Nordseite', vorschau: 'Können Sie uns bis Freitag sagen, wo das Fallrohr hinkommt?', von_name: 'Dachbau Krüger', von: 'info@dachbau-krueger.de', zeit: new Date().toISOString(), art: 'Nachricht', projekt: pr.id, mail_id: 'test:2' } }] } });
await a.waitForTimeout(600);
await a.locator('.ao-zeile', { hasText: 'Fallrohr Nordseite' }).locator('.ao-inhalt').click();
const vk = a.locator('.platz-rechts .ao-vorschlag button');
ok(/Aufgabe: Dachbau Krüger antworten: Fallrohr Nordseite – bis /.test(await vk.innerText()), 'Vorschlag: ' + await vk.innerText());
await vk.click(); await a.waitForTimeout(600);
{ const s2 = await S(), m2 = s2.eingang.find((x) => x.id === id2), au = (s2.aufgabe ?? []).find((x) => x.id === m2.werte.aufgabe);
  const in2 = new Date(Date.now() + 2 * 86400000).toLocaleDateString('sv');
  ok(au && au.werte.faellig === in2 && au.werte.personen === mk.id, 'Aufgabe mit Frist in zwei Tagen, an der Mail vermerkt');
  ok(await a.locator('.ao-zeile', { hasText: 'Fallrohr Nordseite' }).filter({ has: a.locator('.ao-mail') }).count() === 0 && await a.locator('.ao-zeile', { hasText: 'Fallrohr Nordseite' }).count() === 1,   // eine eigene To-do trägt kein „To-do“ (steht schon drüber, 05.12.2026)
    'statt der Mail steht die Aufgabe da'); }
// Zum Vorgang (Entscheidung 06.12.2026): das Bauportal schlägt den Vorgang vor (gleicher Betreff, Firma als Absender), der Mensch bestätigt
{ const kr = crypto.randomUUID(), vg = crypto.randomUUID(), id3 = crypto.randomUUID();
  await a.request.post(B + '/api/befehle', { data: { befehle: [
    { id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'anlegen', objektId: kr, werte: { name: 'Dachbau Krüger GmbH', art: 'firma', email: 'info@dachbau-krueger.de' } },
    { id: crypto.randomUUID(), gesehen: 0, objekt: 'postvorgang', art: 'anlegen', objektId: vg, werte: { projekt: pr.id, art: 'ruege4', firma: kr, datum: '2026-11-20', betreff: 'Mängelrüge Dachrinne' } },
    { id: crypto.randomUUID(), gesehen: 0, objekt: 'eingang', art: 'anlegen', objektId: id3, werte: { benutzer: mk.id, betreff: 'AW: Mängelrüge Dachrinne', vorschau: 'Wir kommen am Montag.', von_name: 'Dachbau Krüger',
      von: 'info@dachbau-krueger.de', zeit: new Date().toISOString(), art: 'Mangel', projekt: pr.id, mail_id: 'test:3' } }] } });
  await a.waitForTimeout(600);
  await a.locator('.ao-zeile', { hasText: 'AW: Mängelrüge Dachrinne' }).locator('.ao-inhalt').click(); await a.waitForTimeout(300);
  const zv = a.locator('.platz-rechts .ao-vorschlag', { hasText: 'Zum Vorgang' });
  ok(/Zum Vorgang: Mängelrüge Dachrinne \(20\.11\.2026\)/.test(await zv.innerText()) && /gleicher Betreff, Absender ist die Firma/.test(await zv.innerText()), 'Vorschlag: ' + await zv.innerText());
  await zv.getByRole('button').click(); await a.waitForTimeout(500);
  ok((await S()).eingang.find((x) => x.id === id3).werte.vorgang === vg, 'bestätigt: die Mail gehört zum Vorgang');
  await a.locator('.platz-rechts').getByRole('button', { name: 'Mängelrüge Dachrinne' }).click(); await a.waitForTimeout(900);
  ok(/AW: Mängelrüge Dachrinne/.test(await a.locator('.vg-schrift').innerText()), 'im Schriftverkehr des Vorgangs');
}
// Mein Konto: Rhythmus

await a.getByRole('button', { name: /Matthias/ }).click(); await a.getByRole('menuitem', { name: 'Mein Konto · Kennwort …' }).click(); await a.waitForTimeout(500);
await a.locator('.feld', { hasText: 'Postfach lesen' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: /zweimal/ }).click(); await a.waitForTimeout(500);
await a.locator('.feld', { hasText: 'Tage in' }).locator('input').fill('3'); await a.keyboard.press('Tab'); await a.waitForTimeout(500);
const ich = (await S()).benutzer.find((x) => x.id === mk.id).werte;
ok(ich.eingang_rhythmus === 'zweimal' && Number(ich.eingang_tage) === 3, 'Mein Konto: Rhythmus und Tage gespeichert');
// Mails sofort (10.12.2026): Microsoft prüft die Adresse beim Anlegen des Abos – das Bauportal gibt den Schlüssel als Text zurück;
// Meldungen ohne passendes Abo nimmt es an, tut aber nichts (ohne Anmeldung erreichbar, geschützt durch das Geheimnis je Abo)
{ const fremd = await (await br.newContext()).newPage();
  const v = await fremd.request.post(B + '/api/mail/push?validationToken=pruef%201', { headers: { 'content-type': 'text/plain' }, data: '' });
  ok(v.status() === 200 && (await v.text()) === 'pruef 1' && /text\/plain/.test(v.headers()['content-type'] ?? ''), 'Push-Adresse: Prüfung durch Microsoft');
  const m = await fremd.request.post(B + '/api/mail/push', { data: { value: [{ subscriptionId: 'x', clientState: 'falsch' }] } });
  ok(m.status() === 202, 'Push-Meldung angenommen (ohne passendes Abo wirkungslos)'); await fremd.close(); }
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
