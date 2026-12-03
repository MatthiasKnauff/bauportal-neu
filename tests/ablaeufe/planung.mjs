// Planungsassistent wie im bisherigen Bauportal (29.11.2026): Reiter „Planung“ rechts neben „Details“, Schritt für Schritt mit Punkten
// (8 Schritte), Kacheln „Was wird gebaut?“ legen das Gebäude im Gebäudemodell an, Leistungen in Abschnitten mit n/m, Dauer von Hand,
// Bauzeit-Faktor, Baubeginn, „Bauzeitenplan aus den Angaben erzeugen“; „Alles auf einer Seite“ – läuft nach f2.mjs (Kataloge über den Kanal)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const zu = async (n) => { await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
// Kataloge des Assistenten einspielen
await zu('Verwaltung'); await a.getByRole('tab', { name: 'Updates', exact: true }).click();
for (const t of ['Leistungen für den Bauzeitenplan', 'Regeln des Planungsassistenten']) {
  const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: t, exact: true }) }); await kasten.waitFor({ timeout: 15000 });
  if (!(await kasten.getByRole('button', { name: 'Einspielen' }).count())) continue;
  await kasten.getByRole('button', { name: 'Einspielen' }).click();
  const d = a.getByRole('dialog'); await d.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 60000 });
  await d.getByRole('button', { name: 'Übernehmen' }).click(); await d.waitFor({ state: 'detached', timeout: 60000 });
}
ok((await S()).leistungsvorlage?.length > 50, 'Kataloge eingespielt');
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu('Bauzeitenplan'); await a.waitForTimeout(800);
if (!(await a.locator('.bzp-flaeche').count())) { await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
  const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Startplan'); await d.getByRole('button', { name: 'Anlegen' }).click(); }
await a.locator('.bzp-flaeche').waitFor(); await a.waitForTimeout(600);
const rechts = a.locator('.platz-rechts');
ok(await rechts.getByRole('tab', { name: 'Details' }).count() === 1 && await rechts.getByRole('tab', { name: 'Planung' }).count() === 1, 'rechts die Reiter Details · Planung');
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Assistent' }).click(); await a.waitForTimeout(600);
ok((await rechts.getByRole('tab', { name: 'Planung' }).getAttribute('aria-selected')) === 'true', '„Assistent“ springt auf den Reiter „Planung“');
const pa = rechts.locator('.pa');
ok(await pa.locator('.pa-dots button').count() === 8, 'acht Schritte als Punkte');
const titel = async () => (await pa.locator('h3').first().textContent()).trim();
const weiter = async () => { await pa.locator('.pa-weiter .knopf.haupt').click(); await a.waitForTimeout(500); };
// zu „Was wird gebaut?“
await pa.locator('.pa-dots button').nth(1).click(); await a.waitForTimeout(400);
ok(await titel() === 'Was wird gebaut?', 'Schritt „Was wird gebaut?“');
ok(/Schritt 2 von 8/.test(await pa.innerText()), 'Schritt 2 von 8');
const vorher = (await S()).gebaeude?.filter((x) => !x.geloescht).length ?? 0;
await pa.getByRole('radio', { name: /Ein-\/Zweifamilienhaus/ }).click(); await a.waitForTimeout(800);
const gebs = (await S()).gebaeude.filter((x) => !x.geloescht);
ok(gebs.length >= 1 && gebs.some((g) => g.werte.nutzung === 'efh'), `Kachel legt das Gebäude im Gebäudemodell an (vorher ${vorher})`);
await weiter(); ok(await titel() === 'Größe des Gebäudes', 'Weiter: Größe');
const fl = pa.getByLabel('Wohn-/Nutzfläche in m²'); await fl.fill('140'); await fl.blur(); await a.waitForTimeout(400);
const gs = pa.getByLabel('Geschosse (ohne Keller und Dach)'); await gs.fill('2'); await gs.blur(); await a.waitForTimeout(400);
ok((await S()).gebaeude.some((g) => Number(g.werte.wohnflaeche) === 140), 'Fläche steht am Gebäude');
ok(await pa.locator('.pa-eg').count() === 1, 'Notizen zu diesem Abschnitt');
await pa.getByLabel('Notiz', { exact: true }).fill('Bodengutachten abwarten'); await pa.getByRole('button', { name: '＋ Notiz' }).click(); await a.waitForTimeout(400);
ok(JSON.parse((await S()).zeitplan.find((z) => !z.geloescht).werte.assistent || '{}').notizen?.eck?.[0] === 'Bodengutachten abwarten', 'Notiz steht am Kalender');
await weiter(); ok(await titel() === 'Bauweise', 'Weiter: Bauweise');
ok(await pa.getByRole('radiogroup', { name: /Tragwerk/ }).count() === 1, 'Bauweise als Kacheln');
await weiter(); ok(await titel() === 'Was liegt über dem obersten Geschoss?', 'Weiter: Dach');
await pa.getByRole('radio', { name: /ausgebautes Dach/ }).click(); await a.waitForTimeout(400);
await weiter(); ok(await titel() === 'Leistungen', 'Weiter: Leistungen');
const n = parseInt((await pa.locator('.pa-h b').first().textContent()) ?? '0');
ok(n > 20, `Empfehlung des Katalogs: ${n} Leistungen`);
ok(await pa.locator('details.pa-ph').count() > 3 && /\d+ \/ \d+/.test(await pa.locator('details.pa-ph summary').first().innerText()), 'Abschnitte mit n / m');
await pa.locator('details.pa-ph summary').first().click(); await a.waitForTimeout(300);
const haken = pa.locator('details.pa-ph').first().locator('input[type=checkbox]').first();
await haken.click(); await a.waitForTimeout(500);
ok(parseInt((await pa.locator('.pa-h b').first().textContent()) ?? '0') < n, 'Leistung abwählen');
const dauer = pa.locator('details.pa-ph').first().locator('.pa-d').nth(1);
await dauer.fill('17'); await dauer.blur(); await a.waitForTimeout(500);
let zp = (await S()).zeitplan.find((z) => !z.geloescht);
ok(Object.values(JSON.parse(zp.werte.assistent || '{}').dauern ?? {}).includes(17), 'Dauer von Hand steht am Kalender');
await pa.getByLabel('Bauzeit-Faktor').fill('1,2'); await pa.getByLabel('Bauzeit-Faktor').blur(); await a.waitForTimeout(500);
zp = (await S()).zeitplan.find((z) => !z.geloescht);
ok(JSON.parse(zp.werte.assistent).faktor === 1.2, 'Bauzeit-Faktor 1,2');
// eigene Leistung im ersten Abschnitt
const erster = pa.locator('details.pa-ph').first();
await erster.getByLabel('Name der eigenen Leistung').fill('Baumschutz einrichten'); await erster.getByLabel('Dauer in Arbeitstagen').fill('3');
await erster.getByRole('button', { name: '＋ Leistung' }).click(); await a.waitForTimeout(500);
ok(/Baumschutz einrichten/.test(await erster.innerText()) && /eigene/.test(await erster.innerText()), 'eigene Leistung im Abschnitt, gleich gewählt');
// Reihenfolge ziehen: dritte Zeile vor die erste
const z = erster.locator('label.pa-l'); const name2 = (await z.nth(2).innerText()).split('\n')[0];
await z.nth(2).locator('.pa-grip').dragTo(z.nth(0)); await a.waitForTimeout(500);
ok((await z.nth(0).innerText()).startsWith(name2.slice(0, 12)), `Reihenfolge gezogen: „${name2}“ steht vorn`);
// Vorlage speichern und laden
await pa.getByRole('button', { name: 'Vorlage speichern …' }).click();
{ const d = a.getByRole('dialog', { name: 'Vorlage speichern' }); await d.getByRole('textbox').fill('EFH Test'); await d.getByRole('button', { name: 'Speichern' }).click(); await a.waitForTimeout(500); }
ok((await S()).planvorlage?.some((v) => v.werte.name === 'EFH Test'), 'Vorlage gespeichert');
await pa.getByRole('button', { name: 'Vorlage laden ▾' }).click();
{ const d = a.getByRole('dialog', { name: 'Vorlage laden' }); ok(/EFH Test/.test(await d.innerText()), 'Vorlage in der Liste'); await d.getByRole('button', { name: 'Laden' }).first().click(); await a.waitForTimeout(500); }
await pa.getByLabel('Leistung suchen').fill('estrich'); await a.waitForTimeout(300);
ok((await pa.locator('label.pa-l:visible').allInnerTexts()).every((t) => /estrich/i.test(t)), 'Suche über alle Abschnitte');
await pa.getByLabel('Leistung suchen').fill('');
await weiter(); ok(await titel() === 'Wann ist Baubeginn?', 'Weiter: Baubeginn');
await weiter(); ok(await titel() === 'Was daraus entsteht', 'Weiter: Was daraus entsteht');
ok(/Ein-\/Zweifamilienhaus/.test(await pa.innerText()), 'Zusammenfassung des Gebäudes');
await pa.getByRole('button', { name: /Bauzeitenplan aus den Angaben erzeugen/ }).click();
const v = a.getByRole('dialog'); await v.getByRole('button', { name: /Übernehmen/ }).first().waitFor({ timeout: 60000 });
await v.getByRole('button', { name: /Übernehmen/ }).first().click(); await a.waitForTimeout(1500);
const vg = (await S()).vorgang.filter((x) => !x.geloescht);
ok(vg.length > 20, `Plan erzeugt: ${vg.length} Vorgänge`);
ok(vg.some((x) => x.werte.name === 'Baumschutz einrichten' && Number(x.werte.dauer) === 3), 'eigene Leistung im Plan, 3 AT');
// „Alles auf einer Seite“
await pa.getByRole('radio', { name: 'Alles auf einer Seite' }).click(); await a.waitForTimeout(500);
ok(await pa.locator('.pa-sec').count() === 7, 'Alles auf einer Seite: sieben Abschnitte');
await a.screenshot({ path: '/tmp/pa/neu-planung.png' });
// Gebäudeteile (wie bisher): ein Anbau bekommt seinen eigenen Ablauf, dazu „Gemeinsames“ – Beginn und fertig je Teil
{ const O = await S(), g = O.gebaeude.find((x) => !x.geloescht);
  const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, art: 'anlegen', objekt: 'gebaeudeteil', objektId: crypto.randomUUID(),
    werte: { projekt: g.werte.projekt, version: g.werte.version, gebaeude: g.id, name: 'Anbau Ost', lage: 'anbau', reihe: 1 } }] } });
  ok(r.ok(), 'Gebäudeteil angelegt'); await a.waitForTimeout(1200);
  ok(/2 Gebäudeteilen \(.*Anbau Ost\)/.test(await pa.innerText()), 'Planung nennt die Gebäudeteile');
  await pa.getByRole('button', { name: /Bauzeitenplan aus den Angaben erzeugen/ }).click();
  const v2 = a.getByRole('dialog'); await v2.getByRole('button', { name: /Übernehmen/ }).first().waitFor({ timeout: 60000 });
  ok(/Gebäudeteile/.test(await v2.innerText()), 'Vorschau: Hinweis auf die Gebäudeteile');
  await v2.getByRole('button', { name: /Übernehmen/ }).first().click(); await a.waitForTimeout(1500);
  const vg2 = (await S()).vorgang.filter((x) => !x.geloescht), namen = vg2.map((x) => x.werte.name);
  ok(namen.includes('Gemeinsames') && namen.includes('Anbau Ost') && namen.includes('Anbau Ost – Beginn') && namen.includes('Anbau Ost – fertig'), 'Plan mit Block „Gemeinsames“ und dem Anbau mit Beginn und fertig');
  ok(vg2.filter((x) => x.werte.teil === 'Anbau Ost' && /Bodenplatte|Fundament/.test(String(x.werte.name))).length > 0 && vg2.filter((x) => x.werte.teil === 'Gemeinsames' && /Baustelleneinrichtung/.test(String(x.werte.name))).length === 2,
    'Anbau mit eigener Gründung, Baustelleneinrichtung nur einmal (einrichten und räumen)'); }
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
