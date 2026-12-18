// To-dos anderer (Entscheidung 18.12.2026): Projekt-To-dos sieht, wer das Projekt sieht – in Alles offen unter „Meine To-dos“ im Bereich
// „To-dos anderer“, ohne Haken (abhaken und ändern nur Zuständige und wer es angelegt hat); ohne Projekt nur, wer markiert ist („sieht es“).
// „Für wen“: mit Projekt stehen alle Mitglieder als Knöpfe da, ein Klick macht rot „zuständig“. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const o = await S();
const ich = o.benutzer.find((x) => x.werte.name === 'Matthias'), pr = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const knust = crypto.randomUUID(), p1 = crypto.randomUUID(), o1 = crypto.randomUUID(), o2 = crypto.randomUUID();
const befehl = (objekt, art, objektId, werte) => ({ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte });
const r = await a.request.post(B + '/api/befehle', { data: { befehle: [
  befehl('benutzer', 'anlegen', knust, { name: 'Knust', anmeldename: 'knust', rolle: o.rolle.find((x) => x.werte.kennung === 'mitarbeiter').id }),
  befehl('projekt_mitglied', 'anlegen', crypto.randomUUID(), { projekt: pr.id, benutzer: knust }),
  befehl('projekt_mitglied', 'anlegen', crypto.randomUUID(), { projekt: pr.id, benutzer: ich.id }),
  befehl('aufgabe', 'anlegen', p1, { titel: 'Fenstermaße prüfen', projekt: pr.id, von: knust, personen: knust }),
  befehl('aufgabe', 'anlegen', o1, { titel: 'Urlaubsplan abstimmen', von: knust, personen: `${knust},s:${ich.id}` }),
  befehl('aufgabe', 'anlegen', o2, { titel: 'Privates von Knust', von: knust, personen: knust })] } });
ok(r.ok(), 'Ausgangslage: Knust mit drei To-dos');
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(500);
await a.getByRole('tab', { name: /Alles offen/ }).or(a.getByRole('button', { name: /Alles offen/ })).first().click(); await a.waitForTimeout(600);
const alleKnopf = a.getByRole('radio', { name: 'Alle Projekte' }).or(a.getByRole('button', { name: 'Alle Projekte' })).first();
if (await alleKnopf.count()) await alleKnopf.click(); await a.waitForTimeout(400);
const bereich = a.locator('.ao-andere');
ok(await a.getByRole('heading', { name: /To-dos anderer/ }).count() === 1, 'Bereich „To-dos anderer“ unter „Meine To-dos“');
const t = await bereich.innerText();
// Trenner zwischen den eigenen und den anderen To-dos (18.12.2026): ziehen ändert die Höhe der eigenen
{ const g = a.getByRole('separator', { name: /Höhe von „Meine To-dos“/ }).or(a.locator('.ao-todos .griff-trenner.waagerecht')).first();
  const vor = (await a.locator('.ao-todos .ao-meine').boundingBox()).height, b = await g.boundingBox();
  await a.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await a.mouse.down(); await a.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 120, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(200);
  const nach = (await a.locator('.ao-todos .ao-meine').boundingBox()).height;
  ok(nach > vor + 60, `Trenner gezogen: „Meine To-dos“ höher (${Math.round(vor)} → ${Math.round(nach)} px)`); }
ok(/Fenstermaße prüfen/.test(t) && /zuständig: Knust/.test(t), 'Projekt-To-do von Knust, mit Zuständigem');
ok(/Urlaubsplan abstimmen/.test(t) && !/Privates von Knust/.test(t), 'ohne Projekt: nur, was mir gezeigt wird');
ok(await bereich.locator('.ao-haken:not(.leer)').count() === 0, 'ohne Haken – abhaken nur Zuständige');
await bereich.getByText('Fenstermaße prüfen').click(); await a.waitForTimeout(500);
const karte = a.locator('.platz-rechts');
ok(await karte.getByLabel(/Was ist zu tun/).evaluate((e) => e.readOnly || e.disabled) && await karte.getByRole('button', { name: /löschen/ }).count() === 0, 'Karte nur ansehen, ohne Löschen (nicht zuständig)');
// eigenes To-do zum Projekt: alle Mitglieder als Knöpfe, ein Klick macht „zuständig“
const mein = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('aufgabe', 'anlegen', mein, { titel: 'Mein Projekt-To-do', projekt: pr.id, von: ich.id, personen: ich.id })] } });
await a.waitForTimeout(1200);
await a.locator('.ao-todos').getByText('Mein Projekt-To-do').first().click(); await a.waitForTimeout(500);
const wahl = karte.locator('.zustaendig-wahl');
ok(await wahl.count() === 1 && /Knust/.test(await wahl.innerText()) && /Matthias/.test(await wahl.innerText()), 'Für wen: die Projektmitglieder als Knöpfe');
ok(await wahl.locator('.personenwahl-chip.zustaendig').filter({ hasText: 'Matthias' }).count() === 1, 'ich: rot „zuständig“');
const reihe = async () => (await wahl.locator('.personenwahl-chip button.aktiv').allInnerTexts()).map((t) => t.replace(/zuständig/, '').trim());
const vorher = await reihe();
await wahl.locator('.personenwahl-chip').filter({ hasText: 'Knust' }).locator('button.aktiv').click(); await a.waitForTimeout(600);
const w = (await S()).aufgabe.find((x) => x.id === mein).werte.personen;
ok(String(w).split(',').includes(knust) && !String(w).split(',').includes(ich.id), 'Knust per Klick zuständig, ich nicht mehr (genau eine Person): ' + w);
ok(JSON.stringify(await reihe()) === JSON.stringify(vorher), 'Reihenfolge der Knöpfe bleibt beim Klick');
ok(await wahl.locator('.personenwahl-chip.zustaendig').count() === 1, 'genau ein roter Knopf');
// ein Knopf ohne ✕ ist ein ganzes Oval (nicht rechts abgeschnitten)
ok(await wahl.locator('.personenwahl-chip').filter({ hasText: 'Knust' }).locator('button.aktiv').evaluate((e) => getComputedStyle(e).borderTopRightRadius !== '0px'), 'Knopf ohne ✕: ganzes Oval');
ok(await wahl.locator('.personenwahl-chip').filter({ hasText: 'Knust' }).locator('.personenwahl-weg').count() === 0, 'Mitglieder lassen sich nicht abwählen');
await a.screenshot({ path: '/tmp/pruef/todosandere.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
