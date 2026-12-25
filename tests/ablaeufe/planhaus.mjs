// Ein vollständiger Bestandsplan sagt, wie das Haus dasteht (25.12.2026) – mit ganzhaus.ifc (dienste/ifcdienst/ganzhaus.py: Keller, EG, OG, leerer Dachraum
// unter einem Satteldach) über die Oberfläche: Der Assistent fragt nicht nach Geschossen und Grundfläche, rechnet nicht mit einem ausgebauten Dachgeschoss und
// nicht ohne Keller. Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { belegVorgeben, planFragen } from './_beleg.mjs';
const B = 'http://localhost:8000', DATEIEN = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } })).json()).ergebnis;
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v = crypto.randomUUID();
ok((await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Ganzes Haus', gueltig: false } }])).every((e) => !e.fehler), 'leere Version');
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Ganzes Haus/ }).click();
const gw = a.locator('.gw'), schritt = (n) => gw.getByRole('list', { name: 'Abfolge' }).getByRole('button', { name: n }), text = async (l) => (await l.innerText()).replace(/\s+/g, ' ');
const angaben = async (eig) => { const o = await S(); return o.angabe.filter((x) => !x.geloescht && x.werte.version === v && x.werte.eigenschaft === eig && !x.werte.traeger).map((x) => ({ ...x.werte, kennung: o.beleg.find((b) => b.id === x.werte.beleg)?.werte.kennung ?? '', stufe: o.beleg.find((b) => b.id === x.werte.beleg)?.werte.stufe })); };

// ---------- einlesen: Die Vorschau sagt, was der Plan zum Haus sagt ----------
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await gw.waitFor({ timeout: 15000 });
{ const [w] = await Promise.all([a.waitForEvent('filechooser'), gw.getByRole('button', { name: /Plan einlesen \(IFC\)/ }).click()]); await w.setFiles(`${DATEIEN}/ganzhaus.ifc`);
  // in dieser Version ist noch nichts eingelesen: Dateien aus anderen Versionen des Projekts stehen nicht als Vorgänger zur Wahl
  { const f = a.getByRole('dialog', { name: 'Plan einlesen' }); await f.waitFor(); ok(!(await f.getByRole('radio', { name: /Neuer Stand von/ }).count()), 'kein „Neuer Stand von …“ in einer Version ohne eingelesene Datei'); }
  await planFragen(a, { zustand: /^Bestand heute/, umfang: /Das ganze Gebäude/ });
  const d = a.getByRole('dialog').last(), u = d.getByRole('button', { name: 'Übernehmen' }); await u.waitFor({ timeout: 60000 }); const t = await text(d), punkte = await d.locator('li').allInnerTexts();
  ok(/Zum Haus sagt der Plan – Grundfläche \(Umriss\): 89,25 m² · Keller vorhanden: ja · Volle Geschosse: 2 · Über dem obersten Geschoss: kaltes Dach \(unbeheizt\) · Dachform: Satteldach\./.test(t), 'die Vorschau nennt Geschosse, Grundfläche, Keller und Dach · ' + (/Zum Haus[^.]+\./.exec(t)?.[0] ?? t.slice(0, 200)));
  ok(punkte.length > 3 && punkte.every((x) => x.trim()), 'kein leerer Hinweis in der Vorschau · ' + punkte.length);
  await u.click(); await a.getByText(/ist ins Gebäudemodell übernommen/).first().waitFor({ timeout: 60000 }); await a.waitForTimeout(1500); }
{ const g = await angaben('geschosszahl'), f = await angaben('haus_grundflaeche_m2'), d = await angaben('dach_oben'), k = await angaben('keller_da');
  ok(g.length === 1 && g[0].zahl === 2 && g[0].kennung.startsWith('ifc:') && g[0].stufe === 'B' && f[0]?.zahl === 89.25 && d[0]?.wort === 'kalt' && k[0]?.wort === 'ja', 'als Aussagen am Gebäude, mit dem Beleg der Datei (Stufe B) · ' + JSON.stringify([g[0]?.zahl, g[0]?.kennung.slice(0, 4), f[0]?.zahl, d[0]?.wort, k[0]?.wort])); }

// ---------- Schritt 1: Geschosse und Grundfläche stehen da, mit Herkunft ----------
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.waitForTimeout(1500);
{ const g = gw.getByLabel(/^Volle Geschosse/), f = gw.getByLabel(/^Grundfläche/);
  ok(await g.inputValue() === '2' && await f.inputValue() === '89,25' && /ohne Dach und Keller – aus dem Plan/.test(await text(gw)) && /außen gemessen – aus dem Plan/.test(await text(gw)), 'Schritt 1: zwei Geschosse und 89,25 m² stehen da, „aus dem Plan“ · ' + await g.inputValue() + ' · ' + await f.inputValue());
  await gw.getByRole('radio', { name: /^Ein-\/Zweifamilienhaus/ }).click(); await gw.getByLabel('Baujahr').fill('1965'); await gw.getByRole('button', { name: 'Übernehmen und weiter' }).click(); await a.waitForTimeout(4000);
  const haus = (await S()).gebaeude.find((x) => !x.geloescht && x.werte.version === v);
  ok(haus && !haus.werte.geschosszahl && !haus.werte.grundflaeche && (await angaben('geschosszahl')).length === 1, 'übernommen: Am Gebäude steht dazu nichts Eigenes, die Aussage des Plans bleibt die einzige'); }

// ---------- Schritt 2: kaltes Dach und Keller sind gesagt – kein Fall „ausgebaut“, kein Fall „kein Keller“ ----------
{ const t = await text(gw);
  ok(/Größe und Kubatur kommen aus dem Plan/.test(t) && /Über dem obersten Geschoss: kaltes Dach \(unbeheizt\) ?B/.test(t) && /Unter dem Erdgeschoss: unbeheizter Keller \d+ % · beheizter Keller \d+ % ?C/.test(t) && !/kein Keller/.test(t) && !/ausgebautes Dachgeschoss \d+ %/.test(t),
    'Schritt 2: kaltes Dach aus dem Plan (B); beim Keller bleibt nur offen, ob er beheizt ist · ' + (/Oberste Geschossdecke.*?Heizung/.exec(t)?.[0] ?? t.slice(0, 300)));
  const wand = Number(/Außenwände (\d+) m²/.exec(t)?.[1]);
  ok(wand > 165 && wand < 175, 'die Außenwand ist die aus dem Plan (acht Wände in EG und OG, rund 170 m²) – ohne geschätzte Wand eines Dachgeschosses · ' + wand); }

// ---------- Ziel: „Ganzes Haus“ nennt die Kellerräume und lässt sie ausnehmen ----------
await schritt(/Zweck und Ziel/).click(); await a.waitForTimeout(1500);
{ const innen = gw.locator('.as-innen'), summe = async () => Number(((await text(innen)).match(/Zusammen[^\d]*([\d.]+) €/)?.[1] ?? '0').replace(/\./g, ''));
  ok(!/im KG/.test(await text(innen)), 'solange innen nichts geplant ist, steht kein Hinweis zum Keller da');
  await innen.getByRole('button', { name: 'Renovierung' }).click(); await a.waitForTimeout(3000);
  const mit = await summe(), t = await text(innen);
  ok(/Zum ganzen Haus gehören hier auch 2 Räume im KG \(73,3 m²\)/.test(t) && mit > 0, 'Renovierung im ganzen Haus: Der Hinweis nennt die zwei Kellerräume · ' + (/Zum ganzen Haus[^.]+\./.exec(t)?.[0] ?? '') + ' · ' + mit);
  await innen.getByRole('button', { name: 'KG ausnehmen' }).click(); await a.waitForTimeout(3000);
  const ohne = await summe();
  ok(!/Zum ganzen Haus gehören/.test(await text(innen)) && ohne > 0 && ohne < mit * 0.85, 'ausgenommen: Der Hinweis ist weg, die Kosten sinken · ' + mit + ' → ' + ohne);
  await innen.getByRole('button', { name: 'Auswahl leeren' }).click(); await a.waitForTimeout(1500); }
const w = (zeile, name) => gw.locator('.fb-zeile').filter({ hasText: zeile }).first().getByRole('radio', { name }).first();
await w('Neue Dämmung', /^16 cm/).click(); await a.waitForTimeout(2500); await w('Fenster', /Kunststofffenster Uw 0,95/).click(); await a.waitForTimeout(2500);

// ---------- Ergebnis: Die Kellerwände stehen verständlich da ----------
await schritt(/Ergebnis/).click(); await gw.locator('.gw-zahlen').waitFor({ timeout: 30000 }); await a.waitForTimeout(1500);
{ const t = await text(gw.locator('.gw-masshinweis'));
  ok(/Gerechnet wird mit 8 Außenwänden und 16 Fenstern aus dem Gebäudemodell \(Plan\)/.test(t) && /4 Außenwände stehen im Keller – hier zählen die Wände der Geschosse darüber\./.test(t) && !/zählen hier nicht/.test(t), 'Ergebnis: acht Wände zählen, die vier im Keller stehen für sich · ' + t.slice(0, 260)); }
// … geführt: Gerüst und Fensterbänke tragen den Beleg des Plans; den angenommenen Wandaufbau, den keine Wand mehr hat, gibt es nicht; der Aufbau der alten Fenster entfällt geplant
{ const o = await S(), meine = (l) => l.filter((x) => !x.geloescht && x.werte.version === v), beleg = (z, f) => o.beleg.find((b) => b.id === z?.beleg?.[f])?.werte.stufe ?? null;
  const l = meine(o.leistung), auf = meine(o.aufbau), kn = (k) => auf.find((x) => x.werte.kennung === k);
  ok(beleg(l.find((x) => x.werte.kennung === 'gw:geruest'), 'menge') === 'B' && beleg(l.find((x) => x.werte.kennung === 'gw:fensterbank'), 'menge') === 'B', 'Gerüst und Fensterbänke: Menge mit dem Beleg des Plans (B)');
  ok(!kn('gw:wand:bestand') && kn('gw:fenster:bestand')?.werte.zustand === 'abbruch', 'kein angenommener Wandaufbau neben den Wänden aus dem Plan; der Aufbau der alten Fenster entfällt · ' + JSON.stringify([!!kn('gw:wand:bestand'), kn('gw:fenster:bestand')?.werte.zustand])); }

// ---------- wer es besser weiß: eine andere Zahl in Schritt 1 steht als eigene Angabe neben der des Plans und gilt ----------
await schritt(/Gebäude anlegen/).click(); await a.waitForTimeout(1200);
await gw.getByLabel(/^Volle Geschosse/).fill('3'); await gw.getByRole('button', { name: 'Übernehmen und weiter' }).click(); await a.waitForTimeout(4000);
{ const g = await angaben('geschosszahl');
  ok(g.length === 2 && g.some((x) => x.zahl === 2 && x.kennung.startsWith('ifc:')) && g.some((x) => x.zahl === 3 && x.stufe === 'A'), 'drei Geschosse eingetragen: eigene Angabe (vor Ort festgestellt, A) neben der des Plans · ' + JSON.stringify(g.map((x) => [x.zahl, x.stufe])));
  await schritt(/Gebäude anlegen/).click(); await a.waitForTimeout(1200);
  ok(await gw.getByLabel(/^Volle Geschosse/).inputValue() === '3' && /ohne Dach und Keller – hier angegeben/.test(await text(gw)), 'das Feld zeigt die eigene Angabe'); }
ok(!fehler.length, 'keine Fehler in der Seite ' + fehler.join(' | '));
await br.close();
