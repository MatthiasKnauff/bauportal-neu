// Projektteams und Benachrichtigungen (05.12.2026): Team mit Leitung, Mitgliedern und Projekten macht die Leute zu Beteiligten
// („über Team“); in der Projektkarte von der anderen Seite zuordnen; Verwaltung → Meldungen: aus · nur Liste · Meldung · Mail. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const befehl = (objekt, art, objektId, werte) => ({ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte });
const post = async (...b) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: b } }); if (!r.ok()) console.log(await r.text()); return r.ok(); };
let o = await S();
const pr = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), leute = o.benutzer.filter((b) => b.werte.name !== 'Matthias');
ok(o.rolle.some((r) => r.werte.kennung === 'teamleitung') && o.rolle.some((r) => r.werte.kennung === 'geschaeftsfuehrung') && o.rolle.some((r) => r.werte.kennung === 'projektassistenz'), 'Rollen ab Werk: Teamleitung, Geschäftsführung, Projektassistenz');
const t = crypto.randomUUID(), tn = `Team Hochbau ${t.slice(0, 4)}`;
ok(await post(befehl('projektteam', 'anlegen', t, { name: tn, leitung: leute[0].id, mitglieder: leute[1]?.id ?? '', projekte: pr.id })), 'Team angelegt');
o = await S();
const ueber = (o.projekt_mitglied ?? []).filter((m) => !m.geloescht && m.werte.team === t);
ok(ueber.length >= 1 && ueber.every((m) => m.werte.projekt === pr.id) && ueber.some((m) => m.werte.benutzer === leute[0].id), 'Leitung und Mitglieder sind über das Team am Projekt beteiligt');
// Projektkarte: das Team steht unter „Wer arbeitet mit“, die Leute „über Team Hochbau“
await a.locator('.kopf').getByRole('button', { name: 'Einstellungen' }).click(); await a.waitForTimeout(500);
await a.locator('.platz-links').getByText('Projekte', { exact: true }).first().click(); await a.waitForTimeout(500);
await a.locator('.platz-mitte').getByText(pr.werte.name, { exact: true }).first().click(); await a.waitForTimeout(600);
const karte = a.locator('.platz-rechts');
ok(await karte.getByRole('group', { name: 'Teams' }).getByText(tn).count() === 1, 'Projektkarte: Team Hochbau unter Teams');
ok(await karte.getByText(/über Team Hochbau/).count() >= 1, 'Projektkarte: Person „über Team Hochbau“');
// von der Projektseite wieder herausnehmen: die Beteiligung über das Team endet
await karte.getByRole('group', { name: 'Teams' }).getByRole('checkbox', { name: tn }).click(); await a.waitForTimeout(800);
o = await S();
ok(!String(o.projektteam.find((x) => x.id === t).werte.projekte ?? '').includes(pr.id) && !(o.projekt_mitglied ?? []).some((m) => !m.geloescht && m.werte.team === t), 'aus der Projektkarte herausgenommen: Team ohne Projekt, keine Beteiligung mehr');
// Regler je Projekt
ok(await karte.getByRole('radiogroup', { name: 'Benachrichtigungen in diesem Projekt' }).or(karte.getByLabel('Benachrichtigungen in diesem Projekt')).count() >= 1, 'Projektkarte: Regler „Benachrichtigungen in diesem Projekt“');
// Verwaltung → Meldungen: Wie (aus · nur Liste · Meldung · Mail), Meldung/Mail zu, für (Teams, Rollen, Personen)
await a.locator('.platz-links').getByText('Meldungen', { exact: true }).first().click(); await a.waitForTimeout(600);
// Regeln als Bausteine (17.12.2026): Schalter, melden ▾, Meldung/Mail zu ▾, für
await a.locator('.meldungen').getByRole('button', { name: 'Bürovorlage bearbeiten …' }).click();
const bd = a.getByRole('dialog').last(); await bd.waitFor();
await bd.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200); await bd.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(300);   // Rechnungen & Nachträge
const tab = bd.locator('.rb-liste');
ok(await tab.locator('.rb-block').count() >= 4, 'Bürovorlage im Assistenten: Bausteine je Bereich');
const zeile = tab.locator('.rb-block').filter({ hasText: 'Skontofrist läuft ab' }).first();
await zeile.getByRole('button', { name: /: melden:/ }).click(); await a.getByRole('option', { name: 'dazu Mail' }).click(); await a.waitForTimeout(500);
ok((await S()).zutun_regel.find((z) => z.werte.regel === 'skonto')?.werte.wie === 'mail', 'Skonto auf „Mail“ gestellt');
await zeile.getByRole('button', { name: /Meldung\/Mail zu/ }).click(); await a.getByRole('option', { name: 'nur übernommene' }).click(); await a.waitForTimeout(500);
ok((await S()).zutun_regel.find((z) => z.werte.regel === 'skonto')?.werte.umfang === 'todos', 'Skonto: Mail nur zu meinen To-dos');
// live: zählt mit den Einstellungen – aus → „–“ (05.12.2026)
{ const m = tab.locator('.rb-block').filter({ hasText: 'Nachträge ohne Entscheidung' }).first();
  await m.locator('.rb-schalter input').uncheck(); await a.waitForTimeout(600);
  const aus = await m.locator('.meld-zahl').innerText();
  await m.locator('.rb-schalter input').check(); await a.waitForTimeout(600);
  ok(aus === '–', `live: aus „${aus}“, an „${await m.locator('.meld-zahl').innerText()}“`); }
// „für“ mit Team (05.12.2026): das Team bleibt als Team stehen, eine Person darunter ausgenommen (durchgestrichen)
{ const fuer = zeile.getByRole('group', { name: 'für Personen und Teams' });
  await fuer.getByRole('button', { name: /hinzufügen/ }).click(); await a.getByRole('option', { name: new RegExp(tn) }).click(); await a.waitForTimeout(500);
  ok(String((await S()).zutun_regel.find((z) => z.werte.regel === 'skonto')?.werte.fuer) === `t:${t}`, 'für: Team gewählt – gespeichert als Team');
  await fuer.locator('.personenwahl-mitglied').first().click(); await a.waitForTimeout(500);
  ok(String((await S()).zutun_regel.find((z) => z.werte.regel === 'skonto')?.werte.fuer).includes(`,-${leute[0].id}`) && await fuer.locator('.personenwahl-mitglied.ohne').count() === 1, 'Person im Team angeklickt: ausgenommen, durchgestrichen'); }
// gewählter Knopf in der Mitte: NICHT (durchgestrichen), ✕ nimmt heraus (05.12.2026)
{ const fuer = zeile.getByRole('group', { name: 'für Personen und Teams' });
  await fuer.locator('.personenwahl-chip').first().locator('button').first().click(); await a.waitForTimeout(500);
  const w = String((await S()).zutun_regel.find((z) => z.werte.regel === 'skonto')?.werte.fuer);
  ok(w.split(',').includes(`-t:${t}`) && await fuer.locator('.personenwahl-chip.nicht').count() === 1, 'Team-Knopf in der Mitte angeklickt: NICHT – ' + w);
  await fuer.locator('.personenwahl-chip.nicht .personenwahl-weg').click(); await a.waitForTimeout(500);
  ok(!String((await S()).zutun_regel.find((z) => z.werte.regel === 'skonto')?.werte.fuer).includes(t), '✕ nimmt das Team heraus'); }
await bd.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
// je Person und Art nur eine eigene Abweichung (05.12.2026: zwei widersprachen sich, „für mich“ sprang zurück)
{ const ich = (await S()).benutzer.find((b) => b.werte.name === 'Matthias');
  const e1 = await post(befehl('zutun_eigen', 'anlegen', crypto.randomUUID(), { benutzer: ich.id, regel: 'wiki', wie: 'aus' }));
  const r = await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('zutun_eigen', 'anlegen', crypto.randomUUID(), { benutzer: ich.id, regel: 'wiki', wie: 'mail' })] } });
  ok(e1 && /schon eine eigene Einstellung/.test(await r.text()), 'zweite eigene Abweichung für dieselbe Art abgelehnt'); }
// Pipeline am Server (05.12.2026): neue Punkte auf „Mail“ in einer wartenden Mail je Person; umgestellt → neu gerechnet, leer → gelöscht
{ const ich = (await S()).benutzer.find((b) => b.werte.name === 'Matthias');
  await post(befehl('benutzer', 'aendern', ich.id, { email: 'mk@buero.example' }));
  const rgM = (await S()).zutun_regel.find((z) => z.werte.regel === 'maengel');
  await post(befehl('zutun_regel', 'aendern', rgM.id, { wie: 'mail', umfang: 'alle', projekte: 'alle', fuer: '' }));
  const lauf = async () => (await a.request.post(B + '/api/offen/melden')).json();
  await lauf();   // zum ersten Mal: was da ist, gilt als bekannt
  const tb = crypto.randomUUID();
  await post(befehl('tagesbericht', 'anlegen', tb, { projekt: pr.id, datum: new Date().toLocaleDateString('sv') }),
    befehl('bericht_eintrag', 'anlegen', crypto.randomUUID(), { projekt: pr.id, bericht: tb, art: 'mangel', text: 'Pipeline-Mangel am Fenster' }));
  await lauf();
  const wartet = () => S().then((o) => (o.nachricht ?? []).filter((n) => !n.geloescht && n.werte.quelle === `offen|${ich.id}` && n.werte.stand === 'wartet'));
  const w1 = await wartet();
  ok(w1.length === 1 && /Pipeline-Mangel/.test(String(w1[0].werte.text)), 'neuer Mangel auf „Mail“: eine wartende Mail im Postausgang');
  await post(befehl('zutun_regel', 'aendern', rgM.id, { wie: 'liste' })); await lauf();
  ok((await wartet()).length === 0, 'auf „nur Liste“ umgestellt: die wartende Mail ist wieder weg');
  await post(befehl('zutun_regel', 'aendern', rgM.id, { wie: 'meldung', umfang: 'todos' })); }
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
