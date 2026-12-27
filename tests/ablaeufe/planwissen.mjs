// Ein eingelesener Plan wirkt im Assistenten (24.12.2026) – mit einer echten IFC-Datei über die Oberfläche: haus.ifc (EG und OG mit je
// einer Außenwand) und dachhaus.ifc (mit Dachgeschoss und Dach), beide aus dienste/ifcdienst/test_dienst.py <Ordner>. Zeigt die Datei nur einen Teil, bleibt die Schätzung und das Ergebnis sagt das; zeigt sie
// das ganze Gebäude, lösen ihre Wände die geschätzten ihres Geschosses ab. Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { assistentAlles } from './_assistent.mjs';
import { belegVorgeben, planFragen } from './_beleg.mjs';
const B = 'http://localhost:8000', DATEIEN = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } })).json()).ergebnis;
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v2 = crypto.randomUUID(); let v = crypto.randomUUID();
const r = await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Plan in Wissen', gueltig: false } },
  { objekt: 'gebaeude', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p.id, version: v, name: 'Mietshaus', nutzung: 'mfh', wohnflaeche: 240, geschosszahl: 3, keller: 'gemauert', dach_oben: 'kalt', dachform: 'sattel', tragwerk: 'massiv' } }]);
ok(r.every((e) => !e.fehler), 'Version mit einem Haus aus drei Geschossen ' + (r.find((e) => e.fehler)?.fehler ?? ''));
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Plan in Wissen/ }).click();
const wissen = async () => { await assistentAlles(a); await a.waitForTimeout(1200); };
const wahl = async (zeile, name) => { await a.locator('.gw .fb-zeile').filter({ hasText: zeile }).getByRole('radio', { name, exact: true }).click(); await a.waitForTimeout(600); };
await wissen(); await wahl('Neue Dämmung', '16 cm'); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 });
const hinweis = async () => (await a.locator('.gw-masshinweis').innerText()).replace(/\s+/g, ' ');
const teile = async () => { const o = await S(); return { b: o.bauteil.filter((x) => !x.geloescht && x.werte.version === v), z: o.beziehung.filter((x) => !x.geloescht && x.werte.version === v && x.werte.art === 'ersetzt'), g: o.geschoss.filter((x) => !x.geloescht && x.werte.version === v) }; };
const bestand = (t) => t.b.filter((x) => /^gw:wand\..+:bestand$/.test(String(x.werte.kennung))).map((x) => x.werte.name).sort();
ok(/folgen aus Wohnfläche, Geschossen und Nachbarhäusern – nach IWU/.test(await hinweis()) && bestand(await teile()).join() === 'Außenwand 1. Obergeschoss,Außenwand 2. Obergeschoss,Außenwand Erdgeschoss,Giebel am kalten Dachraum', 'ohne Plan: drei geschätzte Außenwände und der Giebel am kalten Dachraum');
// Der Giebel am kalten Dachraum (Entscheidung von Matthias, 25.12.2026): gefragt je Haus, bis zur Antwort mitgerechnet
{ const preis = async () => Number((/Kosten netto[^\d]*([\d.]+)/.exec((await a.locator('.gw-zahlen').innerText()).replace(/\s+/g, ' '))?.[1] ?? '').replace(/\./g, '')), geplant = async () => (await teile()).b.some((x) => /^gw:wand\.giebel:ziel$/.test(String(x.werte.kennung)));
  const frage = a.locator('.gw .fb-zeile').filter({ hasText: 'Giebel am kalten Dachraum mitdämmen' }), offen = await frage.getByRole('radio', { name: 'noch offen – mitgerechnet' }).isChecked(), mit = await preis(), mitZiel = await geplant();
  await wahl('Giebel am kalten Dachraum mitdämmen', 'nein'); await a.waitForTimeout(2500); const ohne = await preis(), ohneZiel = await geplant(); await a.locator('.gw').screenshot({ path: '/tmp/pruef/giebel.png' });
  ok(offen && mitZiel && !ohneZiel && ohne > 0 && ohne < mit, `Giebel: offen zählt er mit, „nein“ nimmt ihn aus Kosten und geplantem Bauteil (${mit} → ${ohne} €)`);
  await wahl('Giebel am kalten Dachraum mitdämmen', 'noch offen – mitgerechnet'); await a.waitForTimeout(2000); }
// die Geschosse (24.12.2026): aus den Angaben geführt – in der Liste, im 3D, und jedes geführte Bauteil in seinem Geschoss
const geschosse = async () => (await S()).geschoss.filter((x) => !x.geloescht && x.werte.version === v).sort((x, y) => x.werte.ebene - y.werte.ebene), geschaetzteGeschosse = await geschosse();
ok(geschaetzteGeschosse.map((x) => `${x.werte.ebene} ${x.werte.name}`).join() === '-1 Keller,0 Erdgeschoss,1 1. Obergeschoss,2 2. Obergeschoss' && geschaetzteGeschosse.every((x) => String(x.werte.kennung).startsWith('gw:geschoss:')), 'ohne Plan: vier Geschosse aus den Angaben · ' + geschaetzteGeschosse.map((x) => x.werte.name).join());
{ await a.getByRole('tab', { name: 'Geschosse', exact: true }).click(); await a.waitForTimeout(600); const t = (await a.locator('.platz-mitte tbody').first().innerText()).replace(/\s+/g, ' ');
  ok(/2,9 ?D 106,4 ?C/.test(t) && /Keller/.test(t) && /Erdgeschoss/.test(t) && /2\. Obergeschoss/.test(t), 'die Liste „Geschosse“ zeigt sie, die Fläche mit der Stufe des Verfahrens, die Höhe als eigener Richtwert · ' + t.slice(0, 200)); await a.screenshot({ path: '/tmp/pruef/wissen-geschosse.png' });
  await a.getByRole('tab', { name: /^3D/ }).first().click(); await a.waitForTimeout(1500); await a.screenshot({ path: '/tmp/pruef/wissen-3d.png' });
  ok(await a.locator('.platz-mitte canvas').count() > 0 && !/noch kein|Kein Plan/i.test(await a.locator('.platz-mitte').innerText()), '3D zeigt das Haus aus den Angaben'); }
// offene Werte (Entscheidung 23.12.2026): Solange Bauart und Stein offen sind, steht am Bauteil der wahrscheinlichste Aufbau grau, mit Trefferchance;
// die Karte nennt Spanne und Möglichkeiten
{ await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.waitForTimeout(600);
  const z = a.locator('.platz-mitte tbody tr').filter({ hasText: 'Außenwand Erdgeschoss' }).first(), offen = z.locator('.wert-offen');
  const t = (await offen.first().innerText().catch(() => '')).replace(/\s+/g, ' ');
  ok(/^Außenwand im Bestand: .+ · \d+ % ?D$/.test(t), 'offener Aufbau grau mit Trefferchance · ' + t);
  await z.locator('.belegstufe').last().click(); const k = (await a.locator('.eigenschaftskarte').innerText()).replace(/\s+/g, ' ');
  ok(/offen/.test(k) && /Trefferchance \d+ %/.test(k) && /Spanne Wandstärke [\d,]+ bis [\d,]+ cm/.test(k) && /Möglichkeiten .+ \d+ % .+ \d+ %/.test(k) && /Belegstufe D/.test(k) && /Folgt aus .*C ?Bauart der Außenwand: /.test(k), 'die Karte: Trefferchance, Spanne, Möglichkeiten, schwächste Stufe D, und woraus er folgt · ' + k.slice(0, 260));
  await a.screenshot({ path: '/tmp/pruef/wissen-offen.png' });
  // … und an jeder Schicht des Aufbaus (27.12.2026): in seiner Karte grau mit Trefferchance, ein Klick nennt die Möglichkeiten
  await a.getByRole('tab', { name: 'Aufbauten', exact: true }).click(); await a.locator('.platz-mitte tbody tr').filter({ hasText: 'Außenwand im Bestand' }).first().click();
  const schichten = a.getByRole('group', { name: /^Schichten/ }), zeilen = schichten.locator('.unterliste-zeile.wert-offen'); await zeilen.first().waitFor({ timeout: 10000 });
  await zeilen.nth(await zeilen.count() - 2).locator('.belegstufe').click(); const s = (await a.locator('.eigenschaftskarte').innerText()).replace(/\s+/g, ' ');
  ok(/· \d+ % ?D/.test((await zeilen.first().innerText()).replace(/\s+/g, ' ')) && /Trefferchance \d+ %/.test(s) && /Möglichkeiten .+ \d+ %/.test(s) && /· Material/.test(s) && /Folgt aus .*Bauart der Außenwand: /.test(s) && /Wirkt auf Aufbau: Außenwand im Bestand/.test(s), 'an der Schicht: Trefferchance, Möglichkeiten, woraus sie folgt und worauf sie wirkt · ' + s.slice(0, 220));
  await a.screenshot({ path: '/tmp/pruef/wissen-offen-schicht.png' }); }
const lies = async (umfang, datei = 'haus.ifc', neuerStand = true) => {
  await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.waitForTimeout(500);
  const [w] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: /IFC\) einlesen|IFC einlesen|Plan einlesen/ }).first().click()]); await w.setFiles(`${DATEIEN}/${datei}`);
  await planFragen(a, { zustand: /^Bestand heute/, umfang, neuerStand });
  const d = a.getByRole('dialog').last(), t = await d.getByRole('button', { name: 'Übernehmen' }).waitFor({ timeout: 30000 }).then(() => d.innerText());
  await d.getByRole('button', { name: 'Übernehmen' }).click(); await a.getByText(/ist ins Gebäudemodell übernommen/).first().waitFor({ timeout: 30000 }); await a.waitForTimeout(1200); await wissen(); return t.replace(/\s+/g, ' '); };
await lies(/Nur einen Teil/);
{ const t = await teile(), f = t.b.find((x) => x.werte.art === 'fenster' && !String(x.werte.kennung).startsWith('gw:'));
  // Entscheidung vom 24.12.2026: Die Wände des Teilplans zählen, der Rest ihres Geschosses bleibt geschätzt
  ok(bestand(t).join() === 'Außenwand 1. Obergeschoss (übrige),Außenwand 2. Obergeschoss,Außenwand Erdgeschoss (übrige),Giebel am kalten Dachraum' && /Gerechnet wird mit 2 Außenwänden .*wo der Plan nur einen Teil des Geschosses zeigt, bleibt der Rest geschätzt/.test(await hinweis()),
    'Datei zeigt einen Teil: Ihre zwei Wände zählen, der Rest beider Geschosse bleibt geschätzt · ' + bestand(t).join() + ' · ' + await hinweis());
  ok(f && f.werte.laenge === 1.26 && f.werte.hoehe === 1.38, 'das Fenster kennt Breite und Höhe als Zahlen – ' + JSON.stringify([f?.werte.laenge, f?.werte.hoehe])); }
const vorschau = await lies(/Das ganze Gebäude/);
{ const t = await teile(), plan = t.b.filter((x) => x.werte.art === 'aussenwand' && !String(x.werte.kennung).startsWith('gw:')), neu = t.b.filter((x) => /:ziel:/.test(String(x.werte.kennung)));
  ok(/neu ist nur die Angabe, was sie zeigt/.test(vorschau), 'dieselbe Datei als ganzes Gebäude: Die Vorschau sagt, dass nur diese Angabe neu ist');
  ok(/Gerechnet wird mit 2 Außenwänden und 1 Fenster aus dem Gebäudemodell \(Plan\)/.test(await hinweis()) && bestand(t).join() === 'Außenwand 2. Obergeschoss', 'jetzt rechnet „Wissen“ mit den zwei Wänden aus dem Plan; geschätzt bleibt nur das 2. Obergeschoss · ' + bestand(t).join());
  { const g = await geschosse(), eg = g.filter((x) => x.werte.ebene === 0);
    ok(eg.length === 1 && eg[0].id === geschaetzteGeschosse[1].id && !String(eg[0].werte.kennung).startsWith('gw:') && new Set(g.map((x) => x.werte.ebene)).size === g.length, 'das Erdgeschoss aus dem Plan führt das geschätzte weiter, jede Ebene gibt es einmal · ' + g.map((x) => `${x.werte.ebene} ${x.werte.name} ${x.werte.hoehe}`).join()); }
  ok(plan.length === 2 && neu.length === 2 && neu.every((n) => t.z.some((z) => z.werte.nach === n.id && plan.some((w) => w.id === z.werte.von && w.werte.menge === n.werte.menge))), 'das Geplante hängt an den Wänden aus dem Plan, mit ihrer Fläche und „wird ersetzt durch“'); }
// das Fenster aus dem Plan ist das des Hauses (24.12.2026): kein geschätztes im Erdgeschoss daneben; getauscht tritt das neue neben es – mit seinen Maßen
{ await wahl('Fenster tauschen', 'Holzfenster Uw 0,95'); await a.waitForTimeout(1200); const t = await teile(), f = t.b.find((x) => x.werte.art === 'fenster' && !String(x.werte.kennung).startsWith('gw:'));
  const neu = t.b.find((x) => String(x.werte.kennung).endsWith(':ziel:' + f?.id)), geschaetzt = t.b.filter((x) => /^gw:fenster\..+:bestand$/.test(String(x.werte.kennung))).map((x) => x.werte.name);
  ok(neu && neu.werte.laenge === 1.26 && neu.werte.hoehe === 1.38 && neu.werte.geschoss === f.werte.geschoss && t.z.some((z) => z.werte.von === f.id && z.werte.nach === neu.id) && !geschaetzt.includes('Fenster Erdgeschoss'),
    'Fenster aus dem Plan: das neue tritt daneben, mit Breite, Höhe und Geschoss · geschätzt bleiben ' + geschaetzt.join(', '));
  await wahl('Fenster tauschen', 'nein'); }
// Folgt aus / wirkt auf: vom geplanten Bauteil zur Wand aus dem Plan und zurück
{ await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.waitForTimeout(600);
  const z = a.locator('.platz-mitte tbody tr').filter({ hasText: /Außenwand Nord: / }).first(); await z.locator('.belegstufe.stufe-b').first().click();
  const karte = a.locator('.eigenschaftskarte'), text = async () => (await karte.innerText()).replace(/\s+/g, ' ');
  const k1 = await text(); await karte.locator('.ek-hin').first().click(); await a.waitForTimeout(800); const k2 = await text();
  ok(/Folgt aus B Außenwand Nord · 22 m²/.test(k1) && /^Außenwand Nord · /.test(k2) && /Wirkt auf Geplant: Außenwand Nord: /.test(k2) && await a.locator('.platz-mitte tbody tr.gewaehlt').filter({ hasText: 'Außenwand Nord' }).count() === 1, 'Karte: Die geplante Menge folgt aus der Wand im Plan, ein Klick führt hin, und dort steht, worauf sie wirkt · ' + k1.slice(0, 200) + ' | ' + k2.slice(0, 300));
  await a.screenshot({ path: '/tmp/pruef/folgt.png' }); }
// ins LV nach VOB/C (Entscheidung 24.12.2026): Das Fenster (1,26 × 1,38 = 1,74 m²) in der Außenwand Nord wird übermessen, die Nettomenge steht im Rechenweg
{ await bef([{ objekt: 'version', art: 'aendern', objektId: v, werte: { gueltig: true } }]);   // LVs folgen der gültigen Version, nicht der gerade angesehenen
  const app = async (name) => { await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: new RegExp(`^${name}$`) }) }).click(); await a.waitForTimeout(800); };
  const vorher = new Set(((await S()).lv ?? []).map((x) => x.id)); await app('Ausschreibung & Abrechnung'); await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click();
  const nd = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await nd.getByRole('radio', { name: /Gebäudemodell auf mehrere LVs/ }).check(); await nd.locator('.modell-aufteilen tbody tr').first().waitFor(); await nd.getByRole('button', { name: 'Aufteilen' }).click(); await nd.waitFor({ state: 'detached' });
  await a.waitForTimeout(2500);   // der Server hat nachgezogen: Er rechnet dasselbe, geändert ist nichts
  let r = [], pos = []; for (let i = 0; i < 40 && !r.length; i++) { await a.waitForTimeout(500); pos = ((await S()).lv_position ?? []).filter((x) => !x.geloescht && !vorher.has(x.werte.lv) && x.werte.art === 'normal'); r = pos.filter((x) => x.werte.mengen_rechenweg); }
  const summe = (t) => t.split(';').reduce((n, z) => n + Number(z.split(':').at(-1).trim().replace(',', '.')), 0), eine = r.find((x) => /EPS/.test(x.werte.kurztext)) ?? r[0];
  ok(r.length > 0 && !pos.some((x) => x.werte.modell_vorher && !JSON.parse(x.werte.modell_vorher).neu) && r.every((x) => /^netto: [\d,]+; übermessen \(1 Öffnung bis 2,5 m², ATV DIN 1[\d/]+\): 1,74$/.test(x.werte.mengen_rechenweg) && Math.abs(summe(x.werte.mengen_rechenweg) - Number(x.werte.menge)) < 0.006), `LV nach VOB/C, vom Server bestätigt (${pos.filter((x) => x.werte.modell_vorher && !JSON.parse(x.werte.modell_vorher).neu).length} nachträglich geändert): ${r.length} von ${pos.length} Positionen übermessen, z. B. ${eine?.werte.kurztext}: ${eine?.werte.menge} m² = ${eine?.werte.mengen_rechenweg}`);
  await a.screenshot({ path: '/tmp/pruef/lv-uebermessen.png' }); await app('Gebäudemodell'); }
// Die Nordwand hat im Plan eigene Schichten: Der geplante Aufbau trägt sie weiter, die Dämmung kommt davor – die Wand im OG ohne Schichten bekommt den üblichen (25.12.2026)
{ const o = await S(), lebt = (l) => (l ?? []).filter((x) => !x.geloescht), plan = lebt(o.bauteil).filter((x) => x.werte.version === v && x.werte.art === 'aussenwand' && !String(x.werte.kennung).startsWith('gw:')), schichten = (id) => lebt(o.aufbau_schicht).filter((x) => x.werte.aufbau === id).sort((x, y) => x.werte.reihe - y.werte.reihe);
  const ziel = (wand) => lebt(o.bauteil).find((x) => /^gw:wand\..+:ziel:/.test(String(x.werte.kennung)) && String(x.werte.kennung).endsWith(wand.id)), nord = plan.find((x) => /Nord/.test(x.werte.name)), og = plan.find((x) => /OG/.test(x.werte.name)), zn = schichten(ziel(nord)?.werte.aufbau), eigene = schichten(nord.werte.aufbau), beleg = eigene[0]?.beleg?.material;
  ok(eigene.length === 3 && zn.length > 3 && JSON.stringify(zn.slice(-3).map((x) => [x.werte.material, x.werte.dicke])) === JSON.stringify(eigene.map((x) => [x.werte.material, x.werte.dicke])) && !!beleg && zn.slice(-3).every((x) => x.beleg?.material === beleg) && zn.some((x) => x.werte.dicke === 16 && !x.beleg?.material), 'die gedämmte Nordwand behält ihre Schichten aus dem Plan, mit dessen Beleg · ' + zn.map((x) => `${x.werte.material} ${x.werte.dicke ?? '–'}`).join(' / ').slice(0, 260));
  ok(ziel(og) && ziel(og).werte.aufbau !== ziel(nord).werte.aufbau && lebt(o.aufbau).find((x) => x.id === ziel(og).werte.aufbau)?.werte.kennung === 'gw:wand:ziel', 'die Wand ohne Schichten im Plan bekommt den für das Haus üblichen Aufbau'); }
// Material der Außenwand (Entscheidung 24.12.2026: nur Eindeutiges automatisch): Die Nordwand hat Schichten mit „Mauerwerk“, die Wand im OG keine – die
// Rückfrage zeigt den Wortlaut des Plans, die KI darf eine Antwort vorschlagen, gespeichert wird davon nichts
{ await wissen(); const frage = a.locator('.as-frage'), knopf = frage.getByRole('button', { name: /Was ist gemeint/ }), f = async () => (await frage.innerText()).replace(/\s+/g, ' ');
  for (let i = 0; i < 4 && !/Außenwand|Mauerwerk/.test(await frage.locator('h4').innerText()); i++) { await frage.getByRole('button', { name: /weiß ich nicht/ }).click(); await a.waitForTimeout(500); }   // erst die Fragen, die mehr bringen
  ok(/Im Plan steht: Außenputz 2 cm · Mauerwerk 36,5 cm · Innenputz 1,5 cm \(Außenwand Nord\)/.test(await f()) && await knopf.count() === 0, 'Rückfrage zur Wand: Der Wortlaut des Plans steht dabei, ohne KI kein Knopf · ' + (await f()).slice(0, 220));
  const buero = crypto.randomUUID(); await bef([{ objekt: 'ki_anbindung', art: 'anlegen', objektId: buero, werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://ollama.test:11434', modell: 'test', aktiv: true } }]);
  let gefragt = null; await a.route('**/api/ki/text', (r) => { gefragt = r.request().postDataJSON(); return r.fulfill({ json: { vorschlag: '{"nr": 1, "p": 0.7, "grund": "Dicke und Baujahr passen"}', extern: false, ersetzt: 0 } }); });
  const zahlVorher = (await S()).angabe.filter((x) => !x.geloescht).length; await knopf.waitFor({ timeout: 5000 }); await knopf.click(); await a.locator('.as-antwort.vorgeschlagen').waitFor({ timeout: 5000 });
  ok(gefragt?.aufgabe === 'material_deuten' && /Mauerwerk 36,5 cm/.test(gefragt.text) && /Mögliche Antworten:\n1: /.test(gefragt.text) && /Vorschlag der KI: .+ \(70 %\) – Dicke und Baujahr passen – gilt erst, wenn du/.test(await f()) && (await S()).angabe.filter((x) => !x.geloescht).length === zahlVorher, 'die KI schlägt eine Antwort vor, gespeichert ist nichts · ' + (await f()).match(/Vorschlag der KI[^.]+/)?.[0]);
  await a.screenshot({ path: '/tmp/pruef/im-plan.png' }); await bef([{ objekt: 'ki_anbindung', art: 'loeschen', objektId: buero }]);   // die nächsten Abläufe bringen ihre eigene mit
  // haben alle Außenwände denselben Aufbau, sagt der Plan es selbst – mit seinem Beleg; woraus das Mauerwerk ist, bleibt die Frage
  const o = await S(), waende = o.bauteil.filter((x) => !x.geloescht && x.werte.version === v && x.werte.art === 'aussenwand' && !String(x.werte.kennung).startsWith('gw:')), nord = waende.find((x) => /Nord/.test(x.werte.name)), og = waende.find((x) => /OG/.test(x.werte.name)), wie = o.beziehung.find((x) => !x.geloescht && x.werte.von === nord.id && x.werte.art === 'hat_aufbau');
  const r3 = await bef([{ objekt: 'beziehung', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p.id, version: v, von: og.id, von_art: 'bauteil', art: 'hat_aufbau', nach: wie.werte.nach, nach_art: 'aufbau', zustand: 'bestand', beleg: wie.werte.beleg } }]);
  await a.waitForTimeout(1500); const t = (await a.locator('.gw').first().innerText()).replace(/\s+/g, ' ');
  ok(!r3.some((x) => x.fehler) && /Zur Außenwand sagt der Plan: Bauart der Außenwand einschalig, Dicke[^,]* 36,5 cm, [^(]*nein \(.*haus\.ifc/.test(t), 'alle Außenwände gleich: Bauart, Dicke und „nicht gedämmt“ kommen aus dem Plan · ' + (r3.find((x) => x.fehler)?.fehler ?? '') + (t.match(/Zur Außenwand sagt der Plan[^)]+\)/)?.[0] ?? t.slice(0, 300)));
  ok(!/Wie ist die Außenwand gebaut|Wie dick ist das Mauerwerk/.test(t), 'danach wird nicht mehr gefragt'); await a.screenshot({ path: '/tmp/pruef/plan-sagt.png' }); }
// ein Haus mit ausgebautem Dachgeschoss: Giebel und Dach kommen aus dem Plan (dachhaus.ifc – zwei Dachflächen ohne Mengenangabe, 45°)
v = v2; await a.getByRole('tab', { name: 'Bauteile', exact: true }).click();
{ const r2 = await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Dach in Wissen', gueltig: false } },
    { objekt: 'gebaeude', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p.id, version: v, name: 'Haus mit Dach', nutzung: 'efh', wohnflaeche: 160, geschosszahl: 1, keller: 'ohne', dach_oben: 'ausgebaut', dachform: 'sattel' } }]);
  ok(r2.every((e) => !e.fehler), 'Version mit einem Haus mit ausgebautem Dachgeschoss ' + (r2.find((e) => e.fehler)?.fehler ?? '')); }
await a.reload(); await a.locator('.platz-links .versionswahl .auswahlliste-knopf').waitFor(); await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Dach in Wissen/ }).click();
await wissen(); await wahl('Dach dämmen', /von außen/); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 });
const drempel = () => a.locator('.gw .fb-zeile').filter({ hasText: /Drempelhöhe|Dachneigung/ }).count();
ok(await drempel() === 2 && (await teile()).b.some((x) => x.werte.kennung === 'gw:dach:bestand'), 'ohne Plan: nach Drempel und Neigung wird gefragt, das Dach ist geschätzt');
await lies(/Das ganze Gebäude/, 'dachhaus.ifc', false);   // ein anderes Haus, nicht der neue Stand von haus.ifc
{ const t = await teile(), dach = t.b.filter((x) => x.werte.art === 'dach' && !String(x.werte.kennung).startsWith('gw:')), neu = t.b.filter((x) => /^gw:dach:ziel:/.test(String(x.werte.kennung)));
  ok(dach.map((x) => x.werte.menge).sort().join() === '55.16,56.57', 'die Dachflächen stehen mit ihrer geneigten Fläche da · ' + dach.map((x) => x.werte.menge).join());
  ok(/Gerechnet wird mit 2 Außenwänden und 2 Dachflächen \(mit Überstand\) aus dem Gebäudemodell \(Plan\) – ihre Flächen lösen die Schätzung ab\.$/.test((await hinweis()).trim()), 'Wände, Giebel und Dach aus dem Plan – nichts bleibt geschätzt · ' + await hinweis());
  const sagt = (await a.locator('.gw').first().innerText()).replace(/\s+/g, ' ').match(/Zum Dach sagt der Plan:.*?(?= Eine Angabe hier)/)?.[0] ?? '';
  ok(/gedämmt[^,]* ja, .*12 cm \(.*dachhaus\.ifc/.test(sagt) && !/Ist das Dach schon gedämmt/.test(await a.locator('.gw').first().innerText()), 'dass das Dach gedämmt ist und wie dick, steht im Plan – danach wird nicht mehr gefragt · ' + sagt);
  ok(!bestand(t).length && !t.b.some((x) => x.werte.kennung === 'gw:dach:bestand') && await drempel() === 0, 'kein geschätztes Dach daneben, nach Drempel und Neigung wird nicht mehr gefragt');
  ok(neu.length === 2 && neu.every((n) => t.z.some((z) => z.werte.nach === n.id && dach.some((d) => d.id === z.werte.von && d.werte.menge === n.werte.menge))), 'das geplante Dach hängt an den Dachflächen aus dem Plan'); }
ok(!fehler.length, 'keine Fehler auf der Seite ' + fehler.join(' | '));
await br.close();
