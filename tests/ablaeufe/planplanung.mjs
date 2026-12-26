// Die Planung eines Hauses als zweiter Plan (25.12.2026): erst ganzhaus.ifc als Bestand, dann ganzhaus-planung.ifc (dieselben Kennungen, zwei Räume unter dem Dach)
// als geplanter Zustand – der Plan sagt „ausgebautes Dachgeschoss“ für „Geplant“, der Assistent rechnet den Dachausbau, ohne dass ihn jemand anklickt.
// Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { belegVorgeben, planFragen } from './_beleg.mjs';
import { alsGesagt } from './_sagen.mjs';
const B = 'http://localhost:8000', DATEIEN = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } })).json()).ergebnis;
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v = crypto.randomUUID();
await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Bestand und Planung', gueltig: false } }]);
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Bestand und Planung/ }).click();
const gw = a.locator('.gw'), schritt = (n) => gw.getByRole('list', { name: 'Abfolge' }).getByRole('button', { name: n }), text = async (l) => (await l.innerText()).replace(/\s+/g, ' ');
const lesen = async (datei, zustand) => { const [w] = await Promise.all([a.waitForEvent('filechooser'), gw.getByRole('button', { name: /Plan einlesen \(IFC\)/ }).click()]); await w.setFiles(`${DATEIEN}/${datei}`);
  const f = a.getByRole('dialog', { name: 'Plan einlesen' }); await f.waitFor();
  await planFragen(a, { zustand, umfang: /Das ganze Gebäude/, neuerStand: false });
  const d = a.getByRole('dialog').last(), u = d.getByRole('button', { name: 'Übernehmen' }); await u.waitFor({ timeout: 60000 }); const punkte = (await d.locator('li').allInnerTexts()).join(' || ') + ' || ' + (await d.locator('.vorschau-tabelle tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()).join(' || ');
  await u.click(); await a.getByText(/ist ins Gebäudemodell übernommen/).first().waitFor({ timeout: 60000 }); await a.waitForTimeout(2500); return punkte; };
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await gw.waitFor({ timeout: 15000 });
await lesen('ganzhaus.ifc', /^Bestand heute/);
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.waitForTimeout(1500);
await gw.getByRole('radio', { name: /^Ein-\/Zweifamilienhaus/ }).click(); await gw.getByLabel('Baujahr').fill('1965'); await gw.getByRole('button', { name: 'Übernehmen und weiter' }).click(); await a.waitForTimeout(4000);
await schritt(/Gebäude anlegen/).click(); await a.waitForTimeout(1500);
const vorschau = await lesen('ganzhaus-planung.ifc', /^Geplanter Zustand/);
ok(/Zum Haus sagt der Plan – .*Über dem obersten Geschoss: ausgebautes Dachgeschoss/.test(vorschau), 'die Vorschau der Planung nennt das ausgebaute Dachgeschoss · ' + (/Zum Haus[^|]+/.exec(vorschau)?.[0] ?? vorschau.slice(0, 200)));
{ const z = Object.fromEntries(vorschau.split(' || ').map((x) => /^(Bauteile|Räume|Bereich)\s+(.*)$/.exec(x)).filter(Boolean).map((m) => [m[1], m[2]])), t = (z.Bauteile ?? '').split(' ').map(Number);
  ok(/geändert gilt auch geplant entfällt/.test(z.Bereich ?? '') && t[1] === 0 && t[2] >= 60, 'was gleich bleibt, steht unter „gilt auch geplant“ und nicht unter „geändert“ (25.12.2026) · Bauteile ' + z.Bauteile + ' · Räume ' + z['Räume']); }
{ const o = await S(), an = o.angabe.filter((x) => !x.geloescht && x.werte.version === v && !x.werte.traeger && x.werte.eigenschaft === 'dach_oben').map((x) => `${x.werte.zustand}=${x.werte.wort}:${o.beleg.find((b) => b.id === x.werte.beleg)?.werte.kennung.slice(0, 4)}`).sort();
  ok(an.join(' ') === 'bestand=kalt:ifc: ziel=ausgebaut:ifc:', 'am Gebäude: heute kaltes Dach, geplant ausgebaut – jede Aussage mit dem Beleg ihrer Datei · ' + an.join(' '));
  const neu = o.raum.filter((x) => !x.geloescht && x.werte.version === v && /^2\./.test(x.werte.nummer)), alt = o.bauteil.filter((x) => !x.geloescht && x.werte.version === v && x.werte.zustand === 'abbruch');
  ok(neu.length === 2 && neu.every((x) => !x.werte.zustand) && alt.length === 0, 'die zwei Räume unter dem Dach sind neu, abgebrochen wird nichts (dieselben Kennungen in beiden Dateien) · ' + neu.length + ' · ' + alt.length); }
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.waitForTimeout(3000);
await schritt(/Zweck und Ziel/).click(); await a.waitForTimeout(3000);
ok(await gw.locator('.fb-zeile').filter({ hasText: 'Dachgeschoss ausbauen' }).first().getByRole('radio', { name: 'ja' }).isChecked(), 'Ziel: „Dachgeschoss ausbauen: ja“ steht da, ohne dass es jemand angeklickt hat');
await schritt(/Ergebnis/).click(); await gw.locator('.gw-zahlen').waitFor({ timeout: 30000 }); await a.waitForTimeout(1500);
{ const t = await text(gw), kosten = Number((/mittel ([\d.]+) €/.exec(t)?.[1] ?? '0').replace(/\./g, ''));
  ok(/Dach heute – Dachraum unbeheizt/.test(t) && /Dach danach 0,\d+ W\/m²K/.test(t) && kosten > 5000 && /Was sich ändert – Dach/.test(t), 'Ergebnis: der Dachausbau ist gerechnet – Dach danach mit U-Wert, Kosten · ' + kosten + ' €'); }

// was heute ist, hat den Bestandsplan als Quelle – auch wo die Planung an derselben Wand dasselbe noch einmal sagt (26.12.2026)
await schritt(/Ergebnis/).click(); await a.waitForTimeout(1500); { const t = await text(gw.getByLabel('Was wir über das Haus wissen')); ok(/Bauart der Außenwand: einschalig ganzhaus\.ifc/.test(t) && !/ganzhaus-planung\.ifc/.test(t), '„Was wir über das Haus wissen“ nennt den Bestandsplan, nicht die Planung'); }
// zeigt die Planung an einer Wand einen anderen Aufbau, rechnet das der Vergleich – in den Zahlen des Assistenten fehlt es, und das steht dort (26.12.2026)
{ const o = await S(), nord = o.bauteil.find((x) => !x.geloescht && x.werte.version === v && x.werte.name === 'Außenwand Nord EG'), alt = o.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === o.beziehung.find((z) => !z.geloescht && z.werte.von === nord.id && z.werte.art === 'hat_aufbau' && z.werte.zustand === 'bestand').werte.nach).sort((x, y) => x.werte.reihe - y.werte.reihe);
  const beleg = o.beziehung.find((z) => !z.geloescht && z.werte.von === nord.id && z.werte.zustand === 'bestand').werte.beleg, neu = crypto.randomUUID(), pw = crypto.randomUUID(), zus = { projekt: p.id, version: v };
  const r = await bef(alsGesagt([{ objekt: 'aufbau', art: 'anlegen', objektId: neu, vorgang: pw, werte: { ...zus, name: 'AW gedämmt laut Planung', art: 'aussenwand', einheit: 'm2' } }, ...[{ material: 'Dämmung EPS 035', dicke: 16 }, ...alt.map((x) => ({ material: x.werte.material, dicke: x.werte.dicke }))].map((w, i) => ({ objekt: 'aufbau_schicht', art: 'anlegen', objektId: crypto.randomUUID(), vorgang: pw, werte: { ...zus, aufbau: neu, ...w, reihe: i + 1 } })),
    ...o.beziehung.filter((z) => !z.geloescht && z.werte.von === nord.id && z.werte.art === 'hat_aufbau' && z.werte.zustand === 'ziel').map((z) => ({ objekt: 'beziehung', art: 'loeschen', objektId: z.id, vorgang: pw })),
    { objekt: 'beziehung', art: 'anlegen', objektId: crypto.randomUUID(), vorgang: pw, werte: { ...zus, von: nord.id, von_art: 'bauteil', art: 'hat_aufbau', nach: neu, nach_art: 'aufbau', zustand: 'ziel', beleg } }], beleg));
  await a.waitForTimeout(3000); const t = await text(gw), l = (await S()).leistung.filter((x) => !x.geloescht && x.werte.version === v && String(x.werte.kennung).startsWith('bauteil:'));
  ok(!r.some((x) => x.fehler) && l.some((x) => x.werte.kennung === `bauteil:${nord.id}:herstellen`) && /Die Planung ändert auch den Aufbau von „Außenwand Nord EG“\. .*in den Zahlen hier fehlen sie/.test(t), 'eine Wand, die die Planung anders zeigt: als Leistung da, im Ergebnis des Assistenten genannt · ' + (r.find((x) => x.fehler)?.fehler ?? '') + l.map((x) => x.werte.kennung.split(':').at(-1)).join());
  // außen gedämmt: neue Fensterbänke an den Fenstern dieser Wand, die bleiben (26.12.2026)
  const o2 = await S(), fen = o2.bauteil.filter((x) => !x.geloescht && x.werte.version === v && x.werte.wand === nord.id && x.werte.art === 'fenster' && x.werte.zustand === 'bestand'), breite = fen.reduce((s, x) => s + (x.werte.laenge || 0) * (x.werte.menge || 1), 0), bank = l.filter((x) => x.werte.kennung.startsWith('bauteil:fensterbank'));
  ok(fen.length ? bank.length === 1 && Math.abs(bank[0].werte.menge - breite) < 0.02 && bank[0].werte.kennung.endsWith('022.03.001.02001') && !!bank[0].beleg?.menge : !bank.length, `Fensterbänke: ${fen.length} Fenster bleiben in dieser Wand, ${bank[0]?.werte.menge ?? 0} m (Breite ${breite}) · Beleg ${!!bank[0]?.beleg?.menge}`);
  // … und der Sockel an dieser Wand (26.12.2026): im Haus mit Keller zusätzlich, ohne Keller von der Fassadendämmung abgezogen; abgeschaltet geht er wieder
  const wand = o2.bauteil.find((x) => x.id === nord.id).werte, her = l.find((x) => x.werte.kennung === `bauteil:${nord.id}:herstellen`), so = l.find((x) => x.werte.kennung === 'bauteil:sockel'), geschoss = o2.geschoss.find((x) => x.id === wand.geschoss).werte, keller = o2.geschoss.some((x) => !x.geloescht && x.werte.version === v && x.werte.gebaeude === geschoss.gebaeude && x.werte.ebene < 0);
  ok(!!so && so.werte.menge > 3 && Math.abs(her.werte.menge - (wand.menge - (keller ? 0 : so.werte.menge))) < 0.02, `Sockel aus der Vorlage: ${so?.werte.menge} m², ${keller ? 'mit' : 'ohne'} Keller – Fassadendämmung ${her.werte.menge} von ${wand.menge} m² · ${so?.werte.rechenweg}`);
  const nein = await bef([{ objekt: 'angabe', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...zus, gebaeude: geschoss.gebaeude, eigenschaft: 'sockel', wort: 'nein', zustand: 'ziel', beleg } }]); await a.waitForTimeout(1500);
  const l3 = (await S()).leistung.filter((x) => !x.geloescht && x.werte.version === v); ok(!nein[0].fehler && !l3.some((x) => x.werte.kennung === 'bauteil:sockel') && Math.abs(l3.find((x) => x.werte.kennung === `bauteil:${nord.id}:herstellen`).werte.menge - wand.menge) < 0.02, 'Sockel abgeschaltet: Er ist weg, die Wand wird ganz gedämmt ' + (nein[0].fehler ?? '')); }
// ---------- nur die Planung, kein Bestand: Das ist ein Neubau – Schritt 1 schlägt es vor, mit Geschossen und Fläche aus dem Plan ----------
{ const v2 = crypto.randomUUID(); await bef([{ objekt: 'version', art: 'anlegen', objektId: v2, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Nur Planung', gueltig: false } }]);
  await a.reload(); await a.locator('.platz-links .versionswahl .auswahlliste-knopf').waitFor({ timeout: 30000 }); await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Nur Planung/ }).click();
  await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await gw.waitFor({ timeout: 15000 });
  await lesen('ganzhaus-planung.ifc', /^Geplanter Zustand/);
  await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.waitForTimeout(3000);
  const t = await text(gw), f = await gw.getByLabel('m² je Einheit, Zeile 1').inputValue();
  ok(await gw.getByRole('radio', { name: /^Neubau/ }).isChecked() && await gw.getByLabel(/^Volle Geschosse/).inputValue() === '2' && /ohne Dach und Keller – aus dem Plan/.test(t), 'Schritt 1: „Neubau“ ist gewählt, zwei Geschosse stehen „aus dem Plan“ da');
  ok(f === '195,4' && /Aus dem Plan: 12 Räume über dem Keller mit zusammen 195,4 m² – als Fläche vorgeschlagen/.test(t), 'die Fläche der Räume aus dem Plan ist vorgeschlagen · ' + f + ' · ' + (/Aus dem Plan:[^.]+\./.exec(t)?.[0] ?? ''));
  await gw.getByRole('button', { name: /Haus erzeugen|Übernehmen und weiter/ }).click(); await a.waitForTimeout(6000);
  await schritt(/Ergebnis/).click(); await gw.locator('.gw-zahlen').waitFor({ timeout: 30000 }); await a.waitForTimeout(1500);
  const e = await text(gw);
  ok(/Das sind nicht die Kosten des ganzen Hauses\. Es fehlen: .*Außenwand.*Fenster/.test(e) && !/je m² Wohnfläche [\d.]+ €/.test(e), 'Ergebnis: Es steht da, dass die Bauteile aus dem Plan in diesen Kosten fehlen – ohne Preis je m² · ' + (/Es fehlen:[^–]+/.exec(e)?.[0] ?? e.slice(0, 200))); }
ok(!fehler.length, 'keine Fehler der Seite · ' + fehler.join(' | ')); await br.close();
