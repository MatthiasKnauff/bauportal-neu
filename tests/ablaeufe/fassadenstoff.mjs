// Dämmstoff der Fassade (27.12.2026): im Assistenten ein anderer Dämmstoff als EPS – Preis, U-Wert, Gebäudemodell. Nach gebaeudewissen.mjs (spielt die Kataloge ein).
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
import { assistentAlles } from './_assistent.mjs';
const B = 'http://localhost:8000', br = await chromium.launch(), fehler = [], ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 1500 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte, id = () => crypto.randomUUID();
const senden = async (befehle) => { const r = await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: id(), gesehen: 0, art: 'anlegen', ...b })) } })).json(); const f = r.ergebnis?.find((x) => x.fehler); if (f) throw new Error(JSON.stringify(f)); };
const p = id(), v = id(), g = id(), beleg = id(), sagt = (eigenschaft, wort) => ({ objekt: 'angabe', objektId: id(), werte: { projekt: p, version: v, gebaeude: g, eigenschaft, wort, zustand: 'bestand', beleg } });
await senden([{ objekt: 'projekt', objektId: p, werte: { name: 'A960 Fassadenstoff' } }]);
await senden([{ objekt: 'version', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Start', gueltig: true } }, { objekt: 'beleg', objektId: beleg, werte: { projekt: p, quelle: 'Ortstermin', methode: 'gemessen', stufe: 'A' } }]);
await senden([{ objekt: 'gebaeude', objektId: g, werte: { projekt: p, version: v, name: 'Haus 1965', nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, keller: 'wu', kellernutzung: 'nutz', dach_oben: 'ausgebaut', dachform: 'sattel', nachbarn: 'frei' } }]);
await senden([sagt('baujahr', '1958–1968'), sagt('bauart', 'einschalig'), sagt('gedaemmt', 'nein')]);
await belegVorgeben(a, B); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /A960/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(1500);
await assistentAlles(a); await a.locator('.gw-zahlen').waitFor({ timeout: 30000 });
const text = async () => { await a.waitForTimeout(900); return (await a.locator('.gw').innerText()).replace(/\s+/g, ' '); };
const zeile = (titel) => a.locator('.gw .fb-zeile').filter({ hasText: titel }).first(), wahl = (titel, wert) => zeile(titel).getByRole('radio', { name: wert, exact: true }).click(), gewaehlt = (titel) => zeile(titel).locator('[aria-checked="true"]').innerText();
const lese = (t) => ({ kosten: Number((t.match(/([\d.]+) €/) ?? [])[1]?.replace(/\./g, '')), u: Number(t.match(/amtlich pauschal [\d,]+ U-Wert danach ([\d,]+)/)?.[1]?.replace(',', '.')) });
ok(await zeile('Dämmstoff der Fassade').count() === 0, 'ohne neue Dämmung steht kein Dämmstoff zur Wahl');
await wahl('Neue Dämmung', '22 cm'); let t = await text(); const eps = lese(t);
ok(/EPS/.test(await gewaehlt('Dämmstoff der Fassade')) && /Neue Dämmung \(EPS 032\)/.test(t) && /WDVS EPS 032, 22 cm/.test(t), 'vorgewählt ist EPS 032 wie bisher');
await zeile('Dämmstoff der Fassade').getByRole('radio', { name: /^Mineralwolle-Platte/ }).click(); t = await text(); const mw = lese(t);
ok(/^24 cm/.test(await gewaehlt('Neue Dämmung')), 'Mineralwolle gibt es nicht in 22 cm: Es gilt die nächste dickere Dicke, 24 cm');
ok(/WDVS Mineralwolle 035, 24 cm/.test(t) && !/WDVS EPS/.test(t) && !/Brandriegel/.test(t), 'im LV-Entwurf das WDVS aus Mineralwolle, kein EPS und kein Brandriegel');
ok(/Dämmstoff der neuen Fassadendämmung: Mineralwolle-Platte/.test(t), 'unter „Was du entschieden hast“ steht der Stoff');
await zeile('Dämmstoff der Fassade').getByRole('radio', { name: /^Holzfaser/ }).click(); t = await text(); const hf = lese(t);
console.log('     ' + (await a.locator('.gw-zahlen').innerText()).replace(/\s+/g, ' ').slice(0, 200));
ok(hf.u > mw.u && hf.kosten > mw.kosten && mw.kosten > eps.kosten, `U-Wert und Kosten folgen dem Stoff (EPS ${eps.u} / ${eps.kosten} €, Mineralwolle ${mw.u} / ${mw.kosten} €, Holzfaser ${hf.u} / ${hf.kosten} €)`);
await a.waitForTimeout(6000); const s = await S(), auf = s.aufbau.find((x) => !x.geloescht && x.werte.version === v && x.werte.kennung === 'gw:wand:ziel'), schichten = s.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === auf?.id), daemmung = schichten.find((x) => /Holzfaser auf Massivwand 24 cm/.test(x.werte.material));
ok(daemmung && s.baustoff.find((x) => x.id === daemmung.werte.baustoff)?.werte.kennung === 'bs-wf_040_platte', 'im Gebäudemodell steht die Holzfaser mit ihrem Baustoff');
await a.screenshot({ path: '/tmp/pruef/fassadenstoff.png', fullPage: true });
// nur ein Geschoss: dieselbe Wahl gilt dort, mit den Dicken dieses Stoffs
{ const innen = a.getByRole('region', { name: 'Innen', exact: true }), reihe = innen.locator('tr').filter({ has: a.locator('td', { hasText: /^Fassade$/ }) });
  await innen.getByRole('radio', { name: 'Erdgeschoss' }).click(); await reihe.getByRole('button').first().click(); await a.getByRole('option', { name: /^neue Dämmung \(Holzfaser.*14 cm/ }).click();
  await zeile('Dämmstoff der Fassade').getByRole('radio', { name: /^Mineralwolle-Lamelle/ }).click(); ok(/Erdgeschoss: Die dort gewählte Dicke gibt es in Mineralwolle-Lamelle/.test(await text()), 'eine Dicke am Geschoss, die es im neuen Stoff nicht gibt, wird gemeldet'); }
ok(!fehler.length, `keine Fehler im Browser ${fehler.join(' | ')}`);
await br.close();
