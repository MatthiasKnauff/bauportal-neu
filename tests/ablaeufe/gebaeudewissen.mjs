// Gebäudewissen: der Assistent im Gebäudemodell („alles auf einer Seite“ – die fünf Schritte prüft assistent.mjs) rechnet für ein Gebäude die Außenwand-Dämmung
// mit Bandbreiten, Rückfragen und LV-Entwurf; eine Antwort („weiß ich“) macht die Spanne enger. Die Außenwand rechnet über den
// Zustandsvergleich aus den Bauteilvorlagen des Katalogs (WDVS EPS, Rückbau WDVS/Fassade); der Bestand der Wand kommt aus dem Katalog
// „Bestandsaufbauten nach Baualter“ – Stein und Dicke sind offen, bis jemand nachgesehen hat. Was gewählt ist, führt der Server als
// Bauteile, Aufbauten und Schichten ins Gebäudemodell nach (Woher: aus dem Gebäudewissen). Läuft nach f2.mjs und positionen.mjs
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
import { assistentAlles } from './_assistent.mjs';
import { alsGesagt } from './_sagen.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// der Bauteil-Baukasten, die Baustoffe und die Bestandsaufbauten kommen wie die Positionsdatenbank über Verwaltung → Updates
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.getByRole('tab', { name: 'Updates', exact: true }).click();
for (const katalog of ['Bauteil-Baukasten', 'Bestandsaufbauten nach Baualter', 'Baualtersklassen (Häufigkeiten im Bestand)', 'Baustoffe (Wärmeschutz)', 'Streuung der Angebotspreise']) {
  const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: katalog, exact: true }) });
  await kasten.getByRole('button', { name: 'Einspielen' }).click();
  const dlg = a.getByRole('dialog'); await dlg.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 120000 });
  await dlg.getByRole('button', { name: 'Übernehmen' }).click(); await dlg.waitFor({ state: 'detached', timeout: 120000 }); }
await a.locator('.kopf .marke').click(); await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
let s = await S(); let v = s.version?.find((x) => x.werte.projekt === p.id && x.werte.bereich === 'gebaeudemodell');
if (!v) { v = { id: crypto.randomUUID() }; await bef('version', 'anlegen', v.id, { projekt: p.id, bereich: 'gebaeudemodell', name: 'Start', gueltig: true }); }
if (!(s.gebaeude ?? []).some((x) => x.werte.version === v.id && !x.geloescht))
  await bef('gebaeude', 'anlegen', crypto.randomUUID(), { projekt: p.id, version: v.id, name: 'Wissenshaus', nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, keller: 'wu', dach_oben: 'ausgebaut', dachform: 'sattel', tragwerk: 'massiv' });
await belegVorgeben(a, B); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(1200);
await assistentAlles(a);
const wahl = async (zeile, name) => { await a.locator('.gw .fb-zeile').filter({ hasText: zeile }).getByRole('radio', { name, exact: true }).click(); await a.waitForTimeout(400); };
await wahl('Neue Dämmung', '16 cm');
await a.locator('.gw-zahlen').waitFor({ timeout: 15000 }).catch(() => {});
const text = async () => (await a.locator('.gw').innerText()).replace(/\s+/g, ' ');
let t = await text();
ok(/U-Wert heute [\d,]+ bis [\d,]+/.test(t) && /amtlich pauschal [\d,]+/.test(t), 'U-Wert heute als Spanne, daneben der amtliche Pauschalwert'); ok(/Kosten netto [\d.]+ € bis [\d.]+ €/.test(t), 'Kosten als Spanne');
ok(/Preis am Markt: [\d.]+ € bis [\d.]+ €/.test(t), 'Spanne aus gemessenen Angeboten');
ok(/plausible Gebäude durchgerechnet/.test(t) && /Unter dem Erdgeschoss klärt \d+ % der Unsicherheit bei den Kosten/.test(t) && /Bringt weniger als 5 %: Bauart der Außenwand/.test(t) && /Bringt gerade am meisten/.test(t) && /\d+ % → rund [\d.]+ €/.test(t), 'Rückfragen nach Wirkung: Anteil an der Unsicherheit und was jede Antwort bedeutet');
ok(/Der Anteil sagt, wie viel der Streuung des Ergebnisses im Mittel wegfällt/.test(t) && /Preisstreuung am Markt bleibt bis zur Vergabe/.test(t), 'Rückfragen: das Maß ist erklärt');
ok(/nur Entwurf – noch nicht ausschreibungsreif/.test(t) && /WDVS EPS 032, 16 cm/.test(t) && /Genauigkeit B/.test(t), 'LV-Entwurf mit Schranke');
ok(/Nachbarhäuser direkt angebaut klärt \d+ % der Unsicherheit|Wie viele Nachbarhäuser sind direkt angebaut\?/.test(t), 'Nachbarhäuser offen: als Rückfrage mit Wirkung (danach richtet sich die Außenwand)');
// der Sockel zählt von selbst mit und lässt sich abschalten, der Dachüberstand steht nur als Hinweis da (Entscheidung von Matthias, 26.12.2026)
ok(/Sockel: [\d,]+ m² mitgerechnet \([\d,]+ m Wandlänge × 60 cm, angenommen\) – zusätzlich, weil er unter der Fassade über dem Keller liegt/.test(t) && /Dachüberstand: Die Wand wird außen 16 cm dicker\./.test(t) && /Sockeldämmung/.test(t), 'Sockel mitgerechnet (Haus mit Keller: zusätzlich), Dachüberstand als Hinweis · ' + (/Sockel: .{0,150}/.exec(t)?.[0] ?? 'fehlt'));
await wahl('Sockel mitdämmen', 'nein'); { const ts = await text(); ok(!/Sockel: [\d,]+ m² mitgerechnet/.test(ts) && /Sockel mitdämmen: nein/.test(ts), 'Sockel abgeschaltet: Er zählt nicht mehr und steht unter „Was du entschieden hast“'); } await wahl('Sockel mitdämmen', 'noch offen – mitgerechnet'); await a.waitForTimeout(400);
const vorher = Number((t.match(/([\d.]+) plausible/) ?? [])[1]?.replace(/\./g, ''));
ok(/Dach dämmen – die beiden Wege im Vergleich/.test(t) && /von innen, zwischen den Sparren: rund [\d.]+ €/.test(t) && /von außen, auf den Sparren: rund [\d.]+ €/.test(t), 'Dach: beide Wege nebeneinander, bevor entschieden ist');
await wahl('Außenwand schon gedämmt?', 'nein'); await wahl('Bauart der Außenwand', 'einschalig'); await wahl('Drempelhöhe', '1,00 m'); await wahl('Nachbarhäuser direkt angebaut', 'keins – freistehend'); await wahl('Dach schon gedämmt?', 'nein');
t = await text(); const nachher = Number((t.match(/([\d.]+) plausible/) ?? [])[1]?.replace(/\./g, ''));
ok(/Was sich ändert – Außenwand/.test(t) && /neu Dämmung EPS 032, 16 cm/.test(t) && /bleibt Außenputz Kalkzementputz 2 cm/.test(t) && /bleibt Mauerwerk [A-ZÄÖÜ][^·]* \d+(,\d)? cm/.test(t), 'Was sich ändert: die Dämmung ist neu, Außenputz und Mauerwerk (aus dem Katalog der Bestandsaufbauten) bleiben');
// Stein und Dicke sind offen: für den Wärmeschutz die Rückfrage mit dem U-Wert je Antwort; für die Kosten der Dämmung zählt der Stein nicht
ok(/Bringt weniger als 5 %: [^.]*Wandbaustoff/.test(t), 'der Stein bewegt die Kosten der Dämmung nicht');
const zweck = async (...namen) => { for (const n of namen) await a.getByRole('group', { name: 'Zweck' }).getByRole('button', { name: n, exact: true }).click(); await a.waitForTimeout(400); }; await zweck('Wärmeschutz', 'Kosten'); t = await text();
ok(/(Wandbaustoff k|K)lärt \d+ % der Unsicherheit beim Wärmeverlust der Hülle/.test(t) && /Bestandsaufbauten nach Baualter/.test(t), 'für den Wärmeschutz zählt der Wärmeverlust der Hülle; die Quelle steht dabei');
await zweck('Kosten', 'Wärmeschutz'); t = await text();
ok(/neu Untergrund [^·]*Altputz prüfen/.test(t) && /Grundierung/.test(t), 'einschalig und ungedämmt: der Altputz wird geprüft und grundiert (Untergrund aus der Vorlage)');
ok(!/wird zurückgebaut/.test(t), 'ohne altes WDVS nichts zurückzubauen');
// schon gedämmt: das alte WDVS entfällt, der Rückbau kommt aus der Rückbau-Vorlage – und die Kosten steigen
const kosten = (x) => Number((x.match(/mittel ([\d.]+) €/) ?? [])[1]?.replace(/\./g, ''));
const ohneRueckbau = kosten(t);
await wahl('Außenwand schon gedämmt?', 'ja'); t = await text();
ok(/entfällt Wärmedämmung außen WDVS, Dämmung [\d,]+ cm wird zurückgebaut/.test(t) && /Rückbau nach der Vorlage „Rückbau WDVS\/Fassade“: WDVS abbrechen/.test(t), 'schon gedämmt: altes WDVS entfällt, Rückbau aus der Vorlage');
ok(kosten(t) > ohneRueckbau, `mit Rückbau teurer (${ohneRueckbau} → ${kosten(t)})`);
// Schadstoff: aus der Bauzeit folgt der Verdacht – neben den Kosten; erst der Befund ändert den Rückbau
{ const vorher = kosten(t); ok(/Schadstoffe beim Rückbau/.test(t) && /Außenwand: HBCD im Dämmstoff (ist möglich|war damals die Regel)/.test(t) && /Analyse rund [\d.]+ €\. Bestätigt sie ihn, kostet der Rückbau [\d.]+ € bis [\d.]+ € mehr/.test(t), 'altes WDVS: Verdacht auf HBCD mit Analyse und möglichem Mehrpreis');
  await wahl('Befund', 'nachgewiesen'); t = await text(); ok(kosten(t) > vorher && /In den Kosten stecken dafür/.test(t), `nachgewiesen: Der Rückbau wird teurer (${vorher} → ${kosten(t)})`);
  await wahl('Befund', 'ausgeräumt'); t = await text(); ok(kosten(t) === vorher && /HBCD im Dämmstoff ausgeräumt/.test(t), 'ausgeräumt: die Kosten wie vorher'); await wahl('Befund', 'offen'); t = await text(); }
await wahl('Außenwand schon gedämmt?', 'nein'); t = await text();
ok(nachher < vorher && nachher > 1, `nach den Antworten zu Bauart und Dämmung bleiben wenige Gebäude – Stein und Dicke sind noch offen (${vorher} → ${nachher})`);
// die Fenster (24.12.2026): Verglasung nach der Erhebung offen, Rahmen nach dem Katalog – der U-Wert heute ist eine Spanne aus den amtlichen Pauschalwerten
ok(/Fenster heute 1,6 bis [345],\d W\/m²K · amtlich pauschal/.test(t) && /Bringt weniger als 5 %: [^.]*Verglasung der Fenster/.test(t), 'Fenster: U-Wert heute als Spanne, ohne Tausch ohne Wirkung auf die Kosten');
await wahl('Fenster heute: Verglasung', 'Wärmeschutzglas (ab 1995)'); await wahl('Fenster heute: Rahmen', 'Kunststoff'); t = await text();
ok(/Fenster heute 1,9 W/.test(t), 'Verglasung und Rahmen festgestellt: ein U-Wert');
// nachgesehen: Kalksand-Lochstein, 24 cm – ein Gebäude, ein U-Wert
await wahl('Wandbaustoff', 'Kalksand-Lochstein'); await wahl('Dicke des Mauerwerks', '24 cm'); t = await text();
ok(Number((t.match(/([\d.]+) plausible/) ?? [])[1]?.replace(/\./g, '')) === 1440 && /bleibt Mauerwerk Kalksand-Lochstein 24 cm/.test(t), 'Stein und Dicke festgestellt: offen sind nur noch die Technik (zehn Heizungen × drei Lüftungen × drei Solarthermien × zwei Photovoltaik) und der Keller (beheizt – oder unbeheizt mit sieben möglichen Decken) · ' + (t.match(/([\d.]+) plausible/) ?? [])[1]);
ok(/U-Wert heute [\d,]+ W/.test(t), 'U-Wert heute jetzt ein Wert');
await a.screenshot({ path: '/tmp/pruef/gebaeudewissen.png', fullPage: false });
// gespeichert: als Angaben mit Beleg am Gebäude – nach dem Neuladen steht alles wieder da; Rückgängig nimmt die letzte Antwort zurück
await a.waitForTimeout(1500);
const o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const hausId = (o.gebaeude ?? []).find((x) => x.werte.version === v.id && !x.geloescht)?.id;
// die Belege, die das Programm für die Bibliotheken führt (Häufigkeiten der Bauzeit, Katalog), tragen eine Kennung „bibliothek:…“ – ihre Annahmen stehen als Aussagen daneben
const alleBelege = (o.beleg ?? []).filter((x) => !x.geloescht && x.werte.projekt === p.id), bibliothek = new Set(alleBelege.filter((b) => String(b.werte.kennung ?? '').startsWith('bibliothek:')).map((b) => b.id));
const amHaus = (o.angabe ?? []).filter((x) => !x.geloescht && x.werte.version === v.id), annahmen = amHaus.filter((x) => bibliothek.has(x.werte.beleg));
const meine = amHaus.filter((x) => !bibliothek.has(x.werte.beleg)), belege = alleBelege.filter((b) => !bibliothek.has(b.id));
const stufe = (x) => alleBelege.find((b) => b.id === x.werte.beleg)?.werte.stufe;
ok(annahmen.length > 20 && annahmen.every((x) => x.werte.gebaeude === hausId && !x.werte.traeger && ['C', 'D'].includes(stufe(x))) && annahmen.some((x) => x.werte.eigenschaft === 'bauart' && Number(x.werte.gewicht) > 0),
  `die Annahmen aus den Bibliotheken stehen als Aussagen am Gebäude, jede mit dem Beleg ihrer Bibliothek (${annahmen.length} Annahmen, ${bibliothek.size} Belege)`);
ok(meine.length === 11 && meine.every((x) => x.werte.gebaeude === hausId && stufe(x)), `elf Angaben am Gebäude gespeichert, jede mit ihrem Beleg (${meine.length})`);
ok(belege.length < meine.length && new Set(belege.map((b) => [b.werte.quelle, b.werte.methode, b.werte.stufe].join('|'))).size === belege.length, `ein Beleg je Quelle – mehrere Angaben zeigen auf denselben (${belege.length} Belege)`);
ok(meine.some((x) => x.werte.eigenschaft === 'bauart' && x.werte.wort === 'einschalig' && stufe(x) === 'A') && meine.some((x) => x.werte.eigenschaft === 'daemmung_cm' && Number(x.werte.zahl) === 16 && x.werte.zustand === 'ziel'), 'Bauart (A) und Ziel-Dämmung stehen als Angaben da');
ok(meine.some((x) => x.werte.eigenschaft === 'wandbaustoff' && x.werte.wort === 'Kalksand-Lochstein' && stufe(x) === 'A') && meine.some((x) => x.werte.eigenschaft === 'dicke_cm' && Number(x.werte.zahl) === 24), 'Stein und Dicke stehen als Angaben da');
// Prüffälle (24.12.2026): Was festgestellt ist, steht neben dem, was angenommen war
{ const tp = await text(); ok(/Angenommen und festgestellt \d+ von \d+ Annahmen trafen zu/.test(tp) && /Bauart der Außenwand: einschalig angenommen mit 37 %, wahrscheinlicher schien: zweischalig \(56 %\)/.test(tp), 'Prüffälle: festgestellt gegen angenommen · ' + (/Angenommen und festgestellt.{0,260}/.exec(tp)?.[0] ?? 'fehlt')); }
// … und über alle Häuser (27.12.2026): am Server gerechnet, mit Urteil erst ab 30 Häusern
{ await a.locator('button', { hasText: 'Über alle Häuser' }).click(); const fenster = a.locator('.fenster', { hasText: 'Angenommen und festgestellt' }).last(); await fenster.waitFor(); const tf = (await fenster.innerText()).replace(/\s+/g, ' ');
  ok(/1 Haus/.test(tf) && /Bauart der Außenwand 1 0 % 56 % noch zu wenige/.test(tf), 'Prüffälle über alle Häuser: ' + tf.slice(0, 260));
  await a.screenshot({ path: '/tmp/pruef/pruefung-alle.png' }); await fenster.locator('button', { hasText: 'Schließen' }).click(); }
// der Server hat das Gebäudemodell nachgeführt: je Wand der Bestand und die Dämmung, dazu Gerüst und Fensterbänke, das Dach im Bestand
const gw = (o.bauteil ?? []).filter((x) => !x.geloescht && x.werte.version === v.id && String(x.werte.kennung ?? '').startsWith('gw:')), mit = (rx) => gw.filter((x) => rx.test(x.werte.kennung));
ok(mit(/^gw:wand\..+:bestand$/).length === 3 && mit(/^gw:wand\..+:bestand$/).every((x) => x.werte.zustand === 'bestand') && mit(/^gw:wand\..+:ziel$/).length === 3 && mit(/^gw:wand\..+:ziel$/).every((x) => !x.werte.zustand && Number(x.werte.menge) > 0),
  'im Gebäudemodell: je Wand eine Zeile im Bestand und eine für die Dämmung');
ok(mit(/^gw:dach:bestand$/).length === 1 && mit(/^gw:fenster\..+:bestand$/).length === 3 && mit(/^gw:heizung:bestand$/).length === 1 && mit(/^gw:decke\..+:bestand$/).length === 2 && mit(/^gw:kellerdecke:bestand$/).length === 1 && gw.length === 14, `dazu die Fenster je Wand, die Decken (über dem Keller, angenommen unbeheizt, die Kellerdecke), das Dach und die Heizung im Bestand – vierzehn Bauteile (${gw.length})`);
// Gerüst und Fensterbänke sind Leistungen, keine Bauteile (Plan-Dokument, Punkt 9): mit Kostengruppe-Feld, Rechenweg und ihrer Position als Aufbau
{ const alleGl = (o.leistung ?? []).filter((x) => !x.geloescht && x.werte.version === v.id && String(x.werte.kennung ?? '').startsWith('gw:')), gl = alleGl.filter((x) => x.werte.art !== 'herstellen');
  // die Dämmung je Wand ist eine Leistung „herstellen“ am geplanten Bauteil (Plan-Dokument, Punkt 21)
  ok(alleGl.filter((x) => x.werte.art === 'herstellen').length === 3 && alleGl.filter((x) => x.werte.art === 'herstellen').every((x) => gw.some((b) => b.id === x.werte.bauteil && /:ziel$/.test(b.werte.kennung))), 'je Wand eine Leistung „herstellen“ am geplanten Bauteil');
  ok(gl.length === 4 && gl.some((x) => x.werte.kennung === 'gw:leibung' && x.werte.einheit === 'm' && x.werte.menge > 20) && gl.some((x) => x.werte.kennung === 'gw:sockel' && x.werte.menge > 10 && /angenommen/.test(x.werte.name)) && gl.some((x) => x.werte.kennung === 'gw:geruest' && x.werte.art === 'geruest') && gl.some((x) => x.werte.kennung === 'gw:fensterbank' && x.werte.art === 'anschluss')
    && gl.every((x) => Number(x.werte.menge) > 0 && x.werte.aufbau && String(x.werte.rechenweg ?? '').length > 5), `Gerüst, Fensterbänke, Leibungen und Sockel stehen als Leistungen da (${gl.map((x) => x.werte.kennung).join(', ')})`); }
ok(gw.every((x) => x.herkunft?.menge === 'gebaeudewissen' && x.werte.gebaeude === hausId), 'Woher: aus dem Gebäudewissen, jede Zeile zeigt auf ihr Gebäude');
const aufbau = (kennung) => (o.aufbau ?? []).find((x) => !x.geloescht && x.werte.version === v.id && x.werte.kennung === kennung), schichtenVon = (id) => (o.aufbau_schicht ?? []).filter((x) => !x.geloescht && x.werte.aufbau === id).sort((x, y) => x.werte.reihe - y.werte.reihe);
const bestandWand = schichtenVon(aufbau('gw:wand:bestand')?.id).map((x) => x.werte.material), zielWand = schichtenVon(aufbau('gw:wand:ziel')?.id);
ok(bestandWand.length === 3 && /Kalksand-Lochstein 24 cm/.test(bestandWand[1]) && /Kalksand-Lochstein 24 cm/.test(aufbau('gw:wand:bestand')?.werte.name ?? ''), `Aufbau im Bestand: drei Schichten, das Mauerwerk wie festgestellt (${bestandWand.join(' | ')})`);
const neu = zielWand.filter((x) => String(x.werte.kennung).startsWith('wdvs:')), alt = zielWand.filter((x) => ['aussenputz', 'trag', 'innenputz'].includes(x.werte.kennung));
ok(neu.some((x) => x.werte.kennung === 'wdvs:Dämmung' && Number(x.werte.dicke) === 16 && /^\[\["/.test(x.werte.teile ?? '')) && neu.some((x) => /Altputz prüfen/.test(x.werte.material) && x.werte.teile),
  `Aufbau geplant: die neuen Schichten mit ihren Positionen (${neu.map((x) => x.werte.material).join(' | ')})`);
ok(alt.length === 3 && alt.every((x) => !x.werte.teile && Number(x.werte.dicke) > 0) && zielWand.length === neu.length + 3 && zielWand.indexOf(alt[0]) > zielWand.indexOf(neu[neu.length - 1]),
  'Aufbau geplant: dahinter die drei Schichten des Bestands, ohne Positionen (für den U-Wert) – von außen nach innen');
ok(mit(/^gw:wand\..+:ziel$/).every((x) => x.werte.aufbau === aufbau('gw:wand:ziel')?.id), 'die Zeilen der Dämmung tragen den geplanten Aufbau');
// die Preise sind auf heute und die Region umgerechnet wie in den Baukosten: Mit dem Regionalfaktor des Projekts folgen die Kosten
const ohneFaktor = kosten(await text());
await bef('projekt', 'aendern', p.id, { regionalfaktor: 1.2 }); await a.waitForTimeout(2000);
const mitFaktor = kosten(await text());
ok(Math.abs(mitFaktor / ohneFaktor - 1.2) < 0.01, `Regionalfaktor des Projekts 1,2: die Kosten folgen (${ohneFaktor} → ${mitFaktor} €)`);
await bef('projekt', 'aendern', p.id, { regionalfaktor: null }); await a.waitForTimeout(1500);
await a.reload(); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 }).catch(() => {});
ok(await a.locator('.gw .fb-zeile').filter({ hasText: 'Bauart der Außenwand' }).getByRole('radio', { name: 'einschalig', exact: true }).getAttribute('aria-checked') === 'true', 'nach dem Neuladen: Bauart steht noch da');
await wahl('Dach dämmen', 'von außen, auf den Sparren (14 cm), neue Deckung'); t = await text();
ok(/Eindeckung Tonziegel/.test(t) && /Aufsparrendämmung PIR/.test(t) && /Dach danach 0,1\d/.test(t) && /Was sich ändert – Dach/.test(t) && /bleibt Bekleidung innen/.test(t), 'Dach von außen: Deckung und Aufsparrendämmung im LV-Entwurf, U-Wert danach unter 0,2');
// auch im Gebäudemodell: das Dach als geplante Zeile mit seinen Positionen, der Dachfang als Gerüst – und nach „nein“ wieder weg
await a.waitForTimeout(1500);
const gefuehrt = async () => { const s = await S(); return [...s.bauteil, ...(s.leistung ?? []).filter((x) => x.werte.art !== 'herstellen')].filter((x) => !x.geloescht && x.werte.version === v.id && String(x.werte.kennung ?? '').startsWith('gw:')).map((x) => x.werte.kennung); };   // Bauteile und Leistungen
ok(['gw:dach:ziel', 'gw:dach:rueckbau', 'gw:dach:fang'].every((k) => gw.every((x) => x.werte.kennung !== k)) && (await gefuehrt()).filter((k) => /^gw:dach:(ziel|rueckbau|fang)$/.test(k)).length === 3, 'Dach von außen: drei Zeilen mehr im Gebäudemodell (Dach als Bauteil, Rückbau der Deckung und Dachfanggerüst als Leistungen)');
await wahl('Dach dämmen', 'nein'); await a.waitForTimeout(1500);
ok((await gefuehrt()).filter((k) => /^gw:dach:(ziel|rueckbau|fang)$/.test(k)).length === 0 && (await gefuehrt()).length === 18, 'zurückgenommen: die Zeilen des Dachs gehen, alles andere bleibt');
// Fenster tauschen: je m² aus der Vorlage „Fenstertausch Bestand“, Ausbau nach dem Rahmen; die Fensterbank bringt hier das WDVS mit
{ const ohneTausch = kosten(await text()); await wahl('Fenster tauschen', 'Kunststofffenster Uw 0,95'); t = await text();
  ok(/Fenster danach 0,95 W/.test(t) && kosten(t) > ohneTausch * 1.2, `Fenster tauschen: U-Wert danach 0,95, die Kosten steigen (${ohneTausch} → ${kosten(t)} €)`);
  ok(/Was sich ändert – Fenster/.test(t) && /ersetzt Fenster Kunststofffenster, Wärmeschutzglas → Kunststofffenster Uw 0,95/.test(t) && /Ausbau nach der Vorlage „Fenster ausbauen“: \S/.test(t) && !/Alu-Fensterbank außen erneuern/.test(t), 'was sich ändert: das Fenster wird ersetzt, ausgebaut nach der Vorlage; die Fensterbank zählt nicht doppelt');
  await a.waitForTimeout(1500); await a.locator('.gw-kasten').filter({ hasText: 'Was sich ändert – Fenster' }).scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/wissen-fenster.png' });
  const s1 = await S(), gf = [...s1.bauteil, ...s1.leistung].filter((x) => !x.geloescht && x.werte.version === v.id && /^gw:fenster\./.test(String(x.werte.kennung ?? '')));
  const auf = s1.aufbau.find((x) => !x.geloescht && x.werte.version === v.id && x.werte.kennung === 'gw:fenster:ziel');
  ok(['bestand', 'ziel', 'herstellen', 'rueckbau'].every((k) => gf.filter((x) => String(x.werte.kennung).endsWith(':' + k)).length === 3) && auf?.werte.u_wert === 0.95, `im Gebäudemodell: je Wand das Fenster im Bestand und geplant, Einbau und Ausbau als Leistung; der U-Wert steht am Aufbau (${auf?.werte.u_wert})`);
  await wahl('Fenster tauschen', 'nein'); await a.waitForTimeout(1500);
  ok((await gefuehrt()).length === 18, 'zurückgenommen: die neuen Fenster gehen'); }
// kaltes Dach: die oberste Geschossdecke wird zum Bauteil – eigene U-Werte, eigene Rückfrage, eigene Position ohne Gerüst
const haus = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.gebaeude.find((x) => x.werte.version === v.id && !x.geloescht);
await bef('gebaeude', 'aendern', haus.id, { dach_oben: 'kalt' }); await a.reload(); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 }).catch(() => {});
t = await text();
ok(/Oberste Decke heute [\d,]+ bis [\d,]+/.test(t) && /Oberste Decke schon gedämmt\? klärt/.test(t) === false, 'kaltes Dach: U-Wert der obersten Decke als Spanne, ohne Maßnahme keine Kostenwirkung');
await wahl('Oberste Geschossdecke dämmen', '24 cm'); t = await text();
ok(/Dämmung oberste Geschossdecke begehbar, 240 mm/.test(t), 'Ziel 24 cm: Position der Decke im LV-Entwurf');
await wahl('Oberste Geschossdecke schon gedämmt?', 'ja'); t = await text();
ok(/Dämmung oberste Geschossdecke begehbar, 160 mm/.test(t), 'schon gedämmt (im Mittel 12 cm): es fehlen 12 cm – die 16-cm-Position');
// Dachausbau (24.12.2026): heute kalt, geplant ausgebaut – die Schräge wird gedämmt und bekleidet, zurückzubauen ist nichts; die Decke liegt dann im beheizten Haus
await wahl('Oberste Geschossdecke dämmen', 'keine'); await wahl('Oberste Geschossdecke schon gedämmt?', 'nein'); const vorAusbau = kosten(await text());
await wahl('Dachgeschoss ausbauen', 'ja'); t = await text();
ok(/Dach heute – Dachraum unbeheizt/.test(t) && /Oberste Decke danach – liegt im beheizten Haus/.test(t) && kosten(t) > vorAusbau, `Dachausbau: Das Dach wird zur Grenze nach oben (${vorAusbau} → ${kosten(t)} €)`);
{ const vorher = kosten(t), u = (x) => Number(/Dach danach ([\d,]+)/.exec(x)?.[1].replace(',', '.')); const u16 = u(t);
  await wahl('Dämmung der Dachschräge', '24 cm zwischen den Sparren'); t = await text();
  ok(u(t) < u16 && kosten(t) > vorher && /neu Zwischen den Sparren Dachschrägenbekleidung mit Zwischensparrendämmung 240 mm/.test(t) && /bleibt Dachdeckung/.test(t), `24 statt 16 cm: U-Wert ${u16} → ${u(t)}, ${vorher} → ${kosten(t)} €`);
  await a.locator('.gw-kasten').filter({ hasText: 'Was sich ändert – Dach' }).scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/wissen-dachausbau.png' });
  await a.waitForTimeout(1500); const s1 = await S(), da = (l) => l.filter((x) => !x.geloescht && x.werte.version === v.id), ziel = da(s1.bauteil).find((x) => x.werte.kennung === 'gw:dach:ziel'), auf = ziel && da(s1.aufbau).find((x) => x.id === ziel.werte.aufbau), sch = da(s1.aufbau_schicht).filter((x) => x.werte.aufbau === auf?.id);
  ok(/^Dachgeschoss ausbauen: .*24 cm/.test(String(auf?.werte.name)) && sch.find((x) => x.werte.kennung === 'zwischen')?.werte.dicke === 24 && da(s1.leistung).some((x) => x.werte.kennung === 'gw:dach:herstellen') && !da(s1.leistung).some((x) => /^gw:dach:(rueckbau|fang)$/.test(String(x.werte.kennung))) && da(s1.bauteil).some((x) => x.werte.kennung === 'gw:wand.geschoss:2:bestand'),
    `im Gebäudemodell: das geplante Dach mit seinen Schichten, Herstellen als Leistung, kein Rückbau; Giebel und Drempel gehören zur Hülle (${auf?.werte.name})`); }
await wahl('Dachgeschoss ausbauen', 'nein'); await a.waitForTimeout(1200);
// was über dem obersten Geschoss liegt, ist nicht gesagt: Dann fragt „Wissen“ danach – und sagt, dass Dach und Decke bis dahin fehlen
await bef('gebaeude', 'aendern', haus.id, { dach_oben: '' }); await a.reload(); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 }).catch(() => {}); t = await text();
ok(/Solange das offen ist, werden beide Fälle gerechnet/.test(t) && /zu 42 % unbeheizt, zu 21 % teilweise und zu 37 % ganz beheizt/.test(t) && /Über dem obersten Geschoss klärt \d+ %|Was liegt über dem obersten Geschoss\?|Bringt weniger als 5 %: [^.]*Über dem obersten Geschoss/.test(t), 'nicht gesagt, was oben liegt: „Wissen“ rechnet beide Fälle und fragt danach und nennt die Häufigkeit');
await wahl('Über dem obersten Geschoss', 'kaltes Dach (unbeheizt)'); ok(/Oberste Decke heute/.test(await text()), 'beantwortet: Die oberste Geschossdecke rechnet mit');
await wahl('Über dem obersten Geschoss', 'unbekannt'); await bef('gebaeude', 'aendern', haus.id, { dach_oben: 'kalt' }); await a.waitForTimeout(1000);
// die untere Grenze der Hülle (24.12.2026): Am Gebäude steht ein Keller, aber nicht, ob er beheizt ist – „Wissen“ fragt danach; über dem unbeheizten Keller zählt seine Decke
t = await text(); ok(/Solange das offen ist, werden die Fälle nebeneinander gerechnet/.test(t) && /zu 47 % einen unbeheizten/.test(t) , 'nicht gesagt, ob der Keller beheizt ist: „Wissen“ rechnet die Fälle und fragt danach');
const bis = async (muster) => { let x = await text(); for (let i = 0; i < 60 && !muster.test(x); i++) { await a.waitForTimeout(250); x = await text(); } return x; };   // bis die neue Rechnung dasteht
await wahl('Unter dem Erdgeschoss', 'unbeheizter Keller'); t = await bis(/Kellerdecke heute [\d,]+ bis/);
ok(/Kellerdecke heute [\d,]+ bis [\d,]+ W/.test(t), 'unbeheizter Keller: U-Wert der Kellerdecke als Spanne (Bauart und Dämmung offen)');
{ const vorher = kosten(t); await wahl('Kellerdecke schon gedämmt?', 'nein'); await a.locator('.gw .fb-zeile').filter({ hasText: 'Kellerdecke dämmen' }).getByRole('radio', { name: /100 mm/ }).first().click(); t = await bis(/Kellerdecke danach 0,2/);
  ok(/Kellerdecke danach 0,2\d W/.test(t) && kosten(t) > vorher && /Was sich ändert – Kellerdecke/.test(t) && /neu Dämmung unter der Decke/.test(t), `Kellerdecke von unten dämmen: U-Wert danach, die Kosten steigen (${vorher} → ${kosten(t)} €)`);
  await a.waitForTimeout(1500); await a.locator('.gw-kasten').filter({ hasText: 'Was sich ändert – Kellerdecke' }).scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/wissen-kellerdecke.png' });
  const s1 = await S(), da = (l) => l.filter((x) => !x.geloescht && x.werte.version === v.id && /^gw:kellerdecke/.test(String(x.werte.kennung))), auf = da(s1.aufbau).find((x) => x.werte.kennung === 'gw:kellerdecke:ziel');
  ok(da(s1.bauteil).length === 2 && da(s1.leistung).map((x) => x.werte.kennung).join() === 'gw:kellerdecke:herstellen' && auf?.werte.u_wert > 0.2 && auf.werte.u_wert < 0.3, `im Gebäudemodell: die Decke im Bestand und geplant, der Aufbau trägt den U-Wert (${auf?.werte.u_wert}), Dämmen als Leistung`); }
await a.locator('.gw .fb-zeile').filter({ hasText: 'Kellerdecke dämmen' }).getByRole('radio', { name: 'nein', exact: true }).click(); await wahl('Unter dem Erdgeschoss', 'unbekannt'); await a.waitForTimeout(1200);
// die Heizung (24.12.2026, technischer Generator): womit geheizt wird, ist angenommen – beim Tausch hängt der Rückbau daran
t = await text(); ok(/Heizung heute Gaskessel \(Zentralheizung\) angenommen, trifft zu \d+ % zu/.test(t), 'Heizung heute: der wahrscheinlichste Wärmeerzeuger mit seiner Trefferchance');
{ const vorher = kosten(t); await wahl('Neue Heizung', 'Luft-Wasser-Wärmepumpe'); t = await text(); const mitWp = kosten(t);
  ok(mitWp > vorher + 15000 && /Was sich ändert – Heizung/.test(t) && /ersetzt Wärmeerzeuger Gaskessel \(Zentralheizung\) → Monoblock 8 kW im Bestand/.test(t) && /Heizung klärt \d+ % der Unsicherheit|Womit wird heute geheizt\?|Bringt weniger als 5 %: [^.]*Heizung/.test(t) && /Rückbau „Etagenheizung“: Der Baukasten hat dafür keine Vorlage/.test(t), `neue Wärmepumpe: Kosten ${vorher} → ${mitWp} €, der Bestand steht unter dem, was offen ist, was der Baukasten nicht kennt, steht da`);
  await wahl('Heizung heute', 'Ölkessel (Zentralheizung)'); await wahl('Leistung der neuen Heizung', 'Monoblock 12 kW im Bestand'); t = await text();
  ok(kosten(t) > mitWp && /Rückbau: Ölkessel und Öltank bis 5\.000 l entsorgen/.test(t) && !/Etagenheizung“: Der Baukasten/.test(t) && /Heizung heute Ölkessel \(Zentralheizung\) festgestellt/.test(t), `Ölkessel festgestellt, 12 kW: ${mitWp} → ${kosten(t)} €, der Tank geht mit`);
  await a.locator('.gw-kasten').filter({ hasText: 'Was sich ändert – Heizung' }).scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/wissen-heizung.png' });
  await a.waitForTimeout(1500); const s1 = await S(), da = (l) => l.filter((x) => !x.geloescht && x.werte.version === v.id && /^gw:heizung/.test(String(x.werte.kennung)));
  ok(da(s1.bauteil).length === 2 && da(s1.bauteil).every((x) => x.werte.art === 'heizung' && x.werte.einheit === 'stk') && da(s1.leistung).map((x) => x.werte.kennung).sort().join() === 'gw:heizung:herstellen,gw:heizung:rueckbau', 'im Gebäudemodell: die Heizung im Bestand und geplant, Herstellen und Rückbau als Leistungen');
  await wahl('Neue Heizung', 'nein'); await a.waitForTimeout(1200); const s2 = await S();
  ok(!s2.angabe.some((x) => !x.geloescht && x.werte.version === v.id && x.werte.eigenschaft === 'heizung_leistung'), 'zurückgenommen: Die Leistung der verworfenen Heizung geht mit'); }
// Lüftung, Solarthermie, Photovoltaik (24.12.2026): angenommen „keine“ mit Trefferchance; das Neue kommt aus der Vorlage und steht im Gebäudemodell
{ t = await text(); const vorher = kosten(t);
  ok(/Lüftung heute keine angenommen, trifft zu 9\d % zu/.test(t) && /Solarthermie heute keine angenommen/.test(t) && /Photovoltaik heute keine angenommen/.test(t), 'Lüftung und Solaranlagen heute: angenommen, mit Trefferchance');
  await wahl('Neue Photovoltaik', 'Photovoltaik mit Batteriespeicher'); await wahl('Neue Lüftung', 'zentral mit Wärmerückgewinnung, je Wohnung'); await a.waitForTimeout(1500); t = await text();
  ok(kosten(t) > vorher + 12000 && /Was sich ändert – Photovoltaik/.test(t) && /PV Aufdach 8 kWp/.test(t) && /Batteriespeicher LFP nutzbar 10 kWh/.test(t) && /Was sich ändert – Lüftung/.test(t) && /Lüftungsgerät mit WRG bis 200 m³\/h/.test(t) && /Lüftungsanlage nein 9\d % · /.test(t), `neu gewählt: Photovoltaik mit Speicher und Wohnungslüftung rechnen mit (${vorher} → ${kosten(t)})`);
  await a.locator('.gw-kasten').filter({ hasText: 'Was sich ändert – Photovoltaik' }).scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/wissen-anlagen.png' });
  const s1 = await S(), da = (l) => l.filter((x) => !x.geloescht && x.werte.version === v.id && /^gw:(lueftung|photovoltaik|solarthermie)/.test(String(x.werte.kennung))).map((x) => `${x.werte.kennung} ${x.werte.art}`).sort().join();
  ok(da(s1.bauteil) === 'gw:lueftung:ziel lueftung,gw:photovoltaik:ziel elektro' && da(s1.leistung) === 'gw:lueftung:herstellen herstellen,gw:photovoltaik:herstellen herstellen', 'im Gebäudemodell: die neuen Anlagen als Technik, ohne Bestand · ' + da(s1.bauteil));
  await wahl('Neue Photovoltaik', 'nein'); await wahl('Neue Lüftung', 'nein'); await a.waitForTimeout(1200); }
// ein Plan bringt die Außenwand des Erdgeschosses (24.12.2026): „Wissen“ rechnet mit ihrer Fläche statt der Schätzung und sagt das am Ergebnis;
// im Gebäudemodell tritt das Geplante neben die Wand aus dem Plan – die geschätzte Wand des Erdgeschosses gibt es nicht mehr
{
  const o1 = await S(), beleg = o1.beleg.find((x) => !x.geloescht && x.werte.projekt === p.id && !String(x.werte.kennung ?? '').startsWith('bibliothek:')).id;
  const eg = crypto.randomUUID(), pw = crypto.randomUUID(), sende = (b) => a.request.post(B + '/api/befehle', { data: { befehle: alsGesagt([{ gesehen: 0, ...b }], beleg, 'bestand').map((x) => ({ id: crypto.randomUUID(), herkunft: 'ifc', ...x })) } });
  const vorher = o1.bauteil.filter((x) => !x.geloescht && x.werte.version === v.id && /^gw:wand\.(?!giebel).+:bestand$/.test(String(x.werte.kennung))).length;
  await sende({ objekt: 'geschoss', art: 'anlegen', objektId: eg, werte: { projekt: p.id, version: v.id, name: 'EG (Plan)', ebene: 0, gebaeude: haus.id } });
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'beleg', art: 'aendern', objektId: beleg, werte: { umfang: 'ganz' } }] } });   // die Quelle zeigt das ganze Gebäude
  const r = await (await sende({ objekt: 'bauteil', art: 'anlegen', objektId: pw, werte: { projekt: p.id, version: v.id, kennung: 'ifc-wand-1', name: 'Außenwand Süd (Plan)', art: 'aussenwand', lage: 'aussen', geschoss: eg, flaeche: 50, menge: 50, einheit: 'm2', zustand: 'bestand' } })).json();
  await a.waitForTimeout(1500); await a.reload(); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 }).catch(() => {});
  const o2 = await S(), meine = o2.bauteil.filter((x) => !x.geloescht && x.werte.version === v.id);
  const hinweis = (await a.locator('.gw-masshinweis').innerText()).replace(/\s+/g, ' ');
  ok(!r.ergebnis?.[0]?.fehler && /Gerechnet wird mit 1 Außenwand aus dem Gebäudemodell \(Plan\)/.test(hinweis), 'Wand aus dem Plan: „Wissen“ rechnet mit ihr und sagt es am Ergebnis · ' + (r.ergebnis?.[0]?.fehler ?? hinweis.slice(0, 90)));
  ok(meine.filter((x) => /^gw:wand\.(?!giebel).+:bestand$/.test(String(x.werte.kennung))).length === vorher - 1, 'im Gebäudemodell: die geschätzte Wand des Erdgeschosses gibt es nicht mehr');
  ok(!meine.some((x) => /^gw:wand\.giebel/.test(String(x.werte.kennung))), 'der Plan zeigt das ganze Haus: Ein Giebel am kalten Dachraum wird nicht dazugeschätzt (25.12.2026)'); }
ok(fehler.length === 0, 'keine Fehler in der Seite ' + fehler.join(' | ')); await br.close();
