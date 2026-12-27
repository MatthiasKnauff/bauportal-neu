// Aufbauten aus einem Plan bekommen Vorschläge aus dem Bauteil-Baukasten, ohne KI (Entscheidung von Matthias, 25.12.2026): nach Baustoff und Dicke, übernommen wird erst,
// was jemand bestätigt. Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt).
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
import { alsGesagt } from './_sagen.mjs';
const B = 'http://localhost:8000', br = await chromium.launch(), ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }, fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte, id = () => crypto.randomUUID();
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v = id(), bg = id();
const bef = async (l) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: alsGesagt(l, bg).map((b) => ({ id: id(), gesehen: 0, ...b })) } })).json()).ergebnis;
const zus = { projekt: p.id, version: v }, liste = [{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Neubau aus dem Plan', gueltig: false } }, { objekt: 'beleg', art: 'anlegen', objektId: bg, werte: { projekt: p.id, quelle: 'Plan', methode: 'plan', stufe: 'B' } }];
const aufbau = (name, art, ...s) => { const x = id(); liste.push({ objekt: 'aufbau', art: 'anlegen', objektId: x, vorgang: x, werte: { ...zus, name, art, einheit: 'm2' } });
  s.forEach(([material, dicke], i) => { const y = id(); liste.push({ objekt: 'aufbau_schicht', art: 'anlegen', objektId: y, vorgang: y, werte: { ...zus, aufbau: x, material, dicke, reihe: i + 1 } }); }); return x; };
const wand = aufbau('AW Plan', 'aussenwand', ['Außenputz', 1.5], ['EPS 035', 18], ['Kalksandstein', 17.5], ['Innenputz', 1.5]), unklar = aufbau('AW unklar', 'aussenwand', ['Mauerwerk', 24], ['Putz', 1.5]);
const decke = aufbau('Decke Plan', 'decke', ['Parkett', 1.5], ['Zementestrich', 5], ['Trittschalldämmung', 3], ['EPS 035', 4], ['Stahlbeton', 20], ['Innenputz', 1]);
const holz = aufbau('Holzdecke Plan', 'decke', ['Parkett', 1.5], ['Zementestrich', 5], ['Trittschalldämmung', 3], ['OSB', 2.2], ['Holzbalken', 24], ['Lattung', 3], ['Gipskarton', 1.25]);
// Bauteile, von denen der Plan nur die Größe nennt (26.12.2026): sie bekommen die übliche Ausführung vorgeschlagen, nie vorab angehakt
const teil = (name, werte) => { const x = id(); liste.push({ objekt: 'bauteil', art: 'anlegen', objektId: x, werte: { ...zus, name, ...werte } }); return x; };
const fe = [1, 2].map((i) => teil(`Fenster ${i}`, { art: 'fenster', lage: 'aussen', einheit: 'stk', menge: 1, laenge: 1.3, hoehe: 1.4 })), _ = teil('Decke über EG', { art: 'decke', lage: 'innen', einheit: 'm2', menge: 60, aufbau: decke }), da = teil('Dachfläche', { art: 'dach', lage: 'aussen', einheit: 'm2', menge: 80 });
const r = await bef(liste); ok(r.every((x) => !x.fehler), 'Version mit vier Aufbauten ' + (r.find((x) => x.fehler)?.fehler ?? ''));
await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Neubau aus dem Plan/ }).click();
await a.getByRole('tab', { name: 'Aufbauten', exact: true }).click(); await a.waitForTimeout(800);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Vorlagen vorschlagen' }).click();
const d = a.getByRole('dialog', { name: /Aufbauten dem Baukasten zuordnen/ }); await d.waitFor({ timeout: 20000 }); await a.waitForTimeout(400); await a.screenshot({ path: '/tmp/pruef/planvorlagen.png' });
const zeilen = d.locator('table').first().locator('tbody tr'), ohne = d.getByRole('heading', { name: 'Bauteile ohne Aufbau' }).locator('xpath=following-sibling::table').locator('tbody tr'), t = (await zeilen.first().innerText()).replace(/\s+/g, ' ');
ok(await zeilen.count() === 3 && /AW Plan/.test(t) && /331\.01/.test(t) && !/Vorschlag der KI/.test(t), 'ohne KI: ein Vorschlag für die erkannte Wand, keiner für „Mauerwerk“ · ' + t.slice(0, 260));
ok(!(await S()).aufbau.find((x) => x.id === wand).werte.vorlage, 'vor dem Übernehmen steht nichts im Gebäudemodell');
if (!await zeilen.first().locator('input[type=checkbox]').isChecked()) await zeilen.first().locator('input[type=checkbox]').click();
const dz = zeilen.nth(1), dt = (await dz.innerText()).replace(/\s+/g, ' '); ok(/Decke Plan/.test(dt) && /353\.02 Estrich \+ Parkett 351\.02 StB-Decke komplett 354\.01/.test(dt) && !/Vorschlag der KI/.test(dt) && !await dz.locator('input').isChecked(), 'Decke mit Fußboden: je Teil eine Vorlage, nicht angehakt · ' + dt.slice(0, 500)); await dz.locator('input').click();
const hz = zeilen.filter({ hasText: 'Holzdecke Plan' }), ht = (await hz.innerText()).replace(/\s+/g, ' '); ok(/353\.02 .*351\.04 .*354\.08 /.test(ht) && !await hz.locator('input').isChecked(), 'Holzbalkendecke mit Fußboden (27.12.2026): je Teil eine Vorlage · ' + ht.slice(0, 500)); await hz.locator('input').click();
const ot = (await ohne.allInnerTexts()).map((x) => x.replace(/\s+/g, ' ')); ok(ot.length === 2 && ot.some((x) => /2 Stück/.test(x) && /334\.06/.test(x)) && ot.some((x) => /80 m²/.test(x) && /361\.02.*363\.01/.test(x)) && !await ohne.locator('input:checked').count(), 'Fenster und Dach ohne Aufbau: Vorschlag nach der Größe, nicht angehakt · ' + ot.join(' | '));
for (const h of await ohne.locator('input[type=checkbox]').all()) await h.click();
await d.getByRole('button', { name: 'Angehakte übernehmen' }).click();
for (let i = 0; i < 40; i++) { const o = await S(); if (o.bauteil.find((x) => x.id === da).werte.aufbau && o.aufbau.find((x) => x.id === holz).werte.vorlage) break; await a.waitForTimeout(250); }
{ const o = await S(), au = (x) => o.aufbau.find((y) => y.id === o.bauteil.find((z) => z.id === x).werte.aufbau); ok(au(fe[0])?.werte.vorlage === '334.06' && au(fe[0]).id === au(fe[1]).id && au(da)?.werte.vorlage === '361.02+363.01' && o.aufbau_schicht.filter((y) => y.werte.aufbau === au(da).id && y.werte.teile).length >= 3, 'die Fenster teilen sich einen Aufbau, das Dach hat Dachstuhl und Deckung mit Positionen'); }
{ const o = await S(), l = o.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === decke).sort((x, y) => x.werte.reihe - y.werte.reihe).map((x) => `${x.werte.material}|${x.werte.dicke}|${x.werte.teile ? 'mit' : 'ohne'}`);
  ok(/^353\.02\+351\.02/.test(o.aufbau.find((x) => x.id === decke).werte.vorlage) && l.some((x) => /^Parkett.*\|1\.5\|mit/.test(x)) && l.some((x) => /^Dämmung.*\|4\|mit/.test(x)) && l.includes('Trittschalldämmung|3|ohne') && l.some((x) => /^Estrich.*\|5\|mit/.test(x)) && l.findIndex((x) => /^Decke/.test(x)) > l.findIndex((x) => /^Estrich/.test(x)), `Decke: von oben nach unten Belag, Estrich, Dämmung, Rohdecke mit Positionen, die Trittschallplatte bleibt · ${l.join(' · ')}`); }
{ const o = await S(), l = o.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === holz).sort((x, y) => x.werte.reihe - y.werte.reihe), t = l.map((x) => `${x.werte.material}|${x.werte.dicke}|${x.werte.teile ? 'mit' : 'ohne'}`), i = l.findIndex((x) => /^Balkenlage/.test(x.werte.material));
  ok(l[i - 1]?.werte.material === 'Luft zwischen den Balken' && l[i - 1].werte.dicke + l[i].werte.dicke === 24 && l[i].werte.gefach_breite === 12 && l[i].werte.teile && Math.abs(l.reduce((m, x) => m + (x.werte.dicke ?? 0), 0) - 39.95) < 0.01, `Holzbalkendecke: Dämmung und Luft zwischen den Balken, zusammen so hoch wie im Plan · ${t.join(' · ')}`); }
const o = await S(), sch = o.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === wand).sort((x, y) => x.werte.reihe - y.werte.reihe).map((x) => `${x.werte.material}|${x.werte.dicke}|${x.werte.teile ? 'mit' : 'ohne'}`);
ok(o.aufbau.find((x) => x.id === wand).werte.vorlage === '331.01' && !o.aufbau.find((x) => x.id === unklar).werte.vorlage && sch.some((x) => /Dämmung|dämmung/.test(x) && /\|18\|mit/.test(x)) && sch.some((x) => /Tragschicht.*\|17\.5\|mit/.test(x)) && sch.some((x) => x === 'Außenputz|1.5|ohne'), 'übernommen: Positionen aus der Vorlage, die Dicken aus dem Plan bleiben · ' + sch.join(' · '));
// … mit KI bekommt auch das Übrige einen Vorschlag – nur das: Was nach Baustoff und Dicke schon zugeordnet ist, wird nicht mehr gefragt (Nachbau der Büro-KI)
let gefragt = ''; const ki = createServer((q, res) => { let roh = ''; q.on('data', (x) => (roh += x)); q.on('end', () => { res.setHeader('content-type', 'application/json'); if (q.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'test' }] }));
  gefragt = JSON.parse(roh).messages?.map((m) => m.content).join('\n') ?? roh; res.end(JSON.stringify({ message: { content: JSON.stringify({ zuordnungen: [{ nr: 1, code: '331.01', p: 0.4, grund: 'Mauerwerk mit Putz' }] }) }, prompt_eval_count: 40, eval_count: 20 })); }); });
await new Promise((x) => ki.listen(11499, '127.0.0.1', x));
await bef([{ objekt: 'ki_anbindung', art: 'anlegen', objektId: id(), werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://127.0.0.1:11499', modell: 'test', aktiv: true } }]);
await a.reload(); await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Vorlagen vorschlagen' }).click({ timeout: 20000 });
await d.waitFor({ timeout: 20000 }); await a.waitForTimeout(400); const k = (await zeilen.first().innerText()).replace(/\s+/g, ' ');
ok(await zeilen.count() === 1 && /AW unklar/.test(k) && /Vorschlag der KI/.test(k) && !await zeilen.locator('input[type=checkbox]').isChecked() && !/AW Plan/.test(gefragt), 'mit KI: Vorschlag für das Übrige, als solcher benannt und nicht angehakt · ' + k.slice(0, 160)); ki.close();
ok(fehler.length === 0, 'keine Fehler in der Seite ' + fehler.join(' | '));
await br.close();
