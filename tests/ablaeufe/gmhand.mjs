// Gebäudemodell ohne Gebäude: zwei Wege – Plan einlesen oder Gebäude anlegen (24.12.2026, der alte Assistent ist weg). Danach Räume und
// Flächen aus einer Wohnflächenberechnung (erfundene Liste): als Aussagen mit der Datei als Beleg, für den gewählten Zustand. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const pid = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { nummer: 'H-1', name: 'Handprojekt' } }] } });
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Handprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(1200);
if (!(await a.getByRole('button', { name: 'Gebäude anlegen …' }).count())) {   // erst die Version
  await a.getByRole('button', { name: /anlegen …$/ }).first().click(); const dv = a.getByRole('dialog'); await dv.getByLabel('Name der Version').fill('Start'); await dv.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(1000); }
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
ok(await a.getByRole('button', { name: 'Plan einlesen (IFC) …' }).count() > 0 && await a.getByRole('button', { name: 'Gebäude anlegen …' }).count() === 1, 'ohne Gebäude: „Plan einlesen“ und „Gebäude anlegen“');
ok(!(await a.getByRole('button', { name: /Assistent/ }).count()), 'kein Assistent mehr im Gebäudemodell');

// Gebäude anlegen: nur die Angaben, aus denen Größe und Form folgen – der Rest steht danach in der Karte
await a.getByRole('button', { name: 'Gebäude anlegen …' }).click();
const d = a.getByRole('dialog'); await d.waitFor();
ok(await d.getByLabel(/Wohn-\/Nutzfläche/).count() === 1 && !(await d.getByText('Wärmeerzeuger').count()) && !(await d.getByText('Bodenklasse').count()), 'das Fenster fragt nur nach Größe, Dach und Keller');
await d.getByLabel('Bezeichnung').fill('Haus selbst'); await d.getByLabel(/Wohn-\/Nutzfläche/).fill('244'); await d.getByLabel(/^Geschosse/).fill('2');
await d.screenshot({ path: 'gm-anlegen.png' });
ok(await d.evaluate((x) => [...x.querySelectorAll('*')].every((e) => getComputedStyle(e).overflowX === 'visible' || e.scrollWidth <= e.clientWidth + 1)), 'ohne waagerechten Scrollbalken');
await d.getByRole('button', { name: 'Anlegen', exact: true }).click(); await a.waitForTimeout(1200);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
{ const g = (await S()).gebaeude.find((x) => !x.geloescht && x.werte.projekt === pid);
  ok(g?.werte.name === 'Haus selbst' && Number(g.werte.wohnflaeche) === 244 && Number(g.werte.geschosszahl) === 2, 'Gebäude mit seinen Angaben angelegt'); }
ok(!(await a.locator('.modell-wege').first().getByRole('button', { name: /Assistent/ }).count()) && await a.locator('.modell-wege').first().getByRole('button', { name: 'Plan einlesen (IFC) …' }).count() === 1, 'links unter der Version: nur „Plan einlesen“');

// Wohnflächen einlesen: Geschosse entstehen mit, Räume und Flächen sind Aussagen mit der Datei als Beleg
const datei = (name, zeilen) => { const p = `/tmp/pruef/${name}`; writeFileSync(p, zeilen.map((z) => z.join(';')).join('\n') + '\n'); return p; };
const eins = datei('wohnflaechen-1.csv', [['Bezeichnung', 'Grundfläche [m²]', 'Fläche nach WoFlV [m²]'], ['Erdgeschoss', '', ''], ['Wohnfläche', '', ''], ['Wohnen', '24,5', '24,5'], ['Küche', '11,25', '11,25'], ['1. Obergeschoss', '', ''], ['Wohnfläche', '', ''], ['Bad', '9,1', '7,4'], ['Gesamtsumme', '', '43,15']]);
const zwei = datei('wohnflaechen-2.csv', [['Bezeichnung', 'Grundfläche [m²]', 'Fläche nach WoFlV [m²]'], ['Erdgeschoss', '', ''], ['Wohnfläche', '', ''], ['Wohnen', '24,5', '24,5'], ['Küche', '12', '12'], ['Diele', '6', '6'], ['Gesamtsumme', '', '42,5']]);
await a.locator('.platz-links .ansichten-nav').getByRole('tab', { name: /^Räume/ }).click(); await a.waitForTimeout(700);
const einlesen = async (pfad) => { const [w] = await Promise.all([a.waitForEvent('filechooser'), leiste.getByRole('button', { name: 'Wohnflächen einlesen' }).click()]); await w.setFiles(pfad); const f = a.getByRole('dialog', { name: 'Wohnflächen einlesen' }); await f.waitFor(); return f; };
let f = await einlesen(eins);
ok(await f.getByRole('table', { name: 'Räume der Datei' }).locator('tbody tr').count() === 3 && /3 Räume: 3 neu/.test(await f.innerText()) && /Erdgeschoss \(neu\)/.test(await f.innerText()), 'drei Räume aus der Datei, die Geschosse entstehen mit');
ok(/9,1/.test(await f.getByRole('row', { name: /Bad/ }).innerText()), 'die Grundfläche zählt, nicht die nach Wohnflächenverordnung');
await f.screenshot({ path: 'gm-wohnflaechen.png' });
await f.getByRole('button', { name: 'Übernehmen' }).click();
ok(await f.isVisible() && await a.getByText('Bitte wählen, für welchen Zustand die Datei gilt.').count() > 0, 'ohne Zustand geht es nicht weiter – nichts wird still vergeben');
await f.getByRole('radio', { name: /^Bestand heute/ }).click(); await f.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1800);
let o = await S(); const da = (l) => (l ?? []).filter((x) => !x.geloescht && x.werte.projekt === pid);
const raeume = da(o.raum), beleg = da(o.beleg).find((b) => /wohnflaechen-1/.test(b.werte.quelle ?? ''));
ok(raeume.length === 3 && raeume.every((r) => r.werte.geschoss) && raeume.some((r) => r.werte.name === 'Bad' && Number(r.werte.flaeche) === 9.1), 'drei Räume im Gebäudemodell, jeder in seinem Geschoss');
ok(da(o.geschoss).map((g) => Number(g.werte.ebene)).sort().join() === '0,1', 'Geschosse mit ihrer Ebene');
ok(beleg?.werte.stufe === 'B' && beleg.werte.methode === 'plan' && da(o.angabe).filter((x) => x.werte.eigenschaft === 'flaeche' && x.werte.beleg === beleg.id && x.werte.zustand === 'bestand').length === 3, 'die Flächen sind Aussagen für „Bestand heute“ mit der Datei als Beleg (Stufe B)');
ok(raeume.every((r) => r.werte.zustand === 'bestand'), 'die Räume gibt es im Bestand');
// neuer Stand derselben Liste: geänderte Fläche, ein Raum dazu, der fehlende bleibt
f = await einlesen(zwei);
ok(/3 Räume: 1 neu, 1 mit anderer Fläche, 1 schon so da/.test(await f.innerText()), 'zweite Datei: ein Raum neu, eine Fläche anders, einer schon da');
await f.getByRole('radio', { name: /^Bestand heute/ }).click(); await f.getByRole('radio', { name: /Neuer Stand von/ }).click(); await f.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1800);
o = await S();
ok(da(o.raum).length === 4 && Number(da(o.raum).find((r) => r.werte.name === 'Küche').werte.flaeche) === 12, 'die neue Fläche gilt, „Bad“ bleibt stehen');
ok(da(o.beleg).find((b) => /wohnflaechen-2/.test(b.werte.quelle ?? ''))?.werte.loest_ab === beleg.id, 'der neue Stand löst den älteren ab');
await a.keyboard.press('Control+z'); await a.waitForTimeout(1200);
ok(da((await S()).raum).length === 3 && Number(da((await S()).raum).find((r) => r.werte.name === 'Küche').werte.flaeche) === 11.25, 'Rückgängig nimmt das Einlesen als Ganzes zurück');
// derselbe Raum in zwei Zuständen: die zweite Liste als Planung – der Bestand behält seine Fläche; die Diele gibt es dann nur geplant
f = await einlesen(zwei);
await f.getByRole('radio', { name: /^Geplanter Zustand/ }).click(); await f.getByRole('radio', { name: /^Eine weitere Datei/ }).click(); await f.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1800);
o = await S(); const kueche = da(o.raum).find((r) => r.werte.name === 'Küche'), diele = da(o.raum).find((r) => r.werte.name === 'Diele');
const flaechen = (id) => da(o.angabe).filter((x) => x.werte.traeger === id && x.werte.eigenschaft === 'flaeche').map((x) => `${x.werte.zustand} ${Number(x.werte.zahl)}`).sort().join(', ');
ok(flaechen(kueche.id) === 'bestand 11.25, ziel 12' && diele?.werte.zustand === '', `die Küche hat je Zustand ihre Fläche (${flaechen(kueche.id)}), die Diele ist neu`);
f = await einlesen(eins); await f.getByRole('radio', { name: /^Bestand heute/ }).click();
ok(/Genau diese Datei wurde schon eingelesen/.test(await f.innerText()) && /3 Räume: 3 schon so da/.test(await f.innerText()), 'dieselbe Datei noch einmal: im Bestand steht alles schon so da');
await f.getByRole('button', { name: 'Abbrechen' }).click(); if (await a.getByRole('button', { name: 'Verwerfen' }).count()) await a.getByRole('button', { name: 'Verwerfen' }).click();
f = await einlesen(datei('wohnflaechen-3.csv', [['Bezeichnung', 'Grundfläche [m²]'], ['Erdgeschoss', ''], ['Wohnfläche', ''], ['Diele', '5'], ['Gesamtsumme', '5']])); await f.getByRole('radio', { name: /^Bestand heute/ }).click();
ok(/1 Raum: 1 in diesem Zustand noch nicht da/.test(await f.innerText()), 'ein Raum, den es bisher nur geplant gibt');
await f.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1800); o = await S();
ok(da(o.raum).find((r) => r.werte.name === 'Diele').werte.zustand === 'bestand' && da(o.raum).length === 4, 'jetzt gibt es die Diele auch im Bestand – kein zweiter Raum');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
