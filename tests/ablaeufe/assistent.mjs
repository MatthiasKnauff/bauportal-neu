// Gebäudemodell → „Assistent“ (Entscheidungen von Matthias, 22. und 24.12.2026): aus vier Angaben ein Haus, Zweck und Ziel, eine Rückfrage nach der anderen,
// Ergebnis. Läuft nach f2.mjs, positionen.mjs und gebaeudewissen.mjs (die Kataloge sind dann eingespielt); eigenes Projekt, damit nichts vermischt wird.
import { chromium } from 'playwright';
import { belegJetzt } from './_beleg.mjs';
const B = 'http://localhost:8000', br = await chromium.launch(), ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }, fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art: 'anlegen', objektId, werte }] } });
const [pid, vid] = [crypto.randomUUID(), crypto.randomUUID()]; await bef('projekt', pid, { nummer: 'A-1', name: 'Assistentenprojekt' }); await bef('version', vid, { projekt: pid, bereich: 'gebaeudemodell', name: 'Start', gueltig: true });
await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Assistentenprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.locator('.gw').waitFor();
const gw = a.locator('.gw'), text = async () => (await gw.innerText()).replace(/\s+/g, ' '), schritt = (n) => gw.getByRole('list', { name: 'Abfolge' }).getByRole('button', { name: n }), hier = async () => (await gw.locator('.abfolge [aria-current=step]').innerText()).replace(/\s+/g, ' ');
const mein = async () => { const o = await S(), da = (l) => (l ?? []).filter((x) => !x.geloescht && x.werte.version === vid); return { gebaeude: da(o.gebaeude), angabe: da(o.angabe), geschoss: da(o.geschoss), bauteil: da(o.bauteil), leistung: da(o.leistung), beleg: o.beleg.filter((x) => !x.geloescht && x.werte.projekt === pid) }; };
// 1 Gebäude anlegen
ok(/Gebäude anlegen/.test(await hier()) && await schritt(/Rückfragen/).isDisabled(), 'ohne Gebäude: Schritt 1, die übrigen sind gesperrt');
await gw.getByRole('button', { name: 'Haus erzeugen' }).click(); ok(/Bitte noch angeben: Baujahr, Geschosse, Grundfläche/.test(await a.locator('body').innerText()), 'was fehlt, wird genannt – angelegt ist nichts'); ok((await mein()).gebaeude.length === 0, 'kein halbes Gebäude');
await gw.getByRole('radio', { name: /^Ein-\/Zweifamilienhaus/ }).click(); await gw.getByLabel('Baujahr').fill('1975'); await gw.getByLabel(/^Volle Geschosse/).fill('2'); await gw.getByLabel(/^Grundfläche/).fill('90');
ok(/gerechnet als 1969–1978/.test(await text()) && !/Bitte noch angeben/.test(await text()), '„etwa 1975“ meint die Baualtersklasse, der Hinweis ist weg'); await a.screenshot({ path: '/tmp/pruef/assistent-1.png' });
await gw.getByRole('button', { name: 'Haus erzeugen' }).click(); await gw.locator('.as-haus').waitFor({ timeout: 20000 });
await a.waitForTimeout(2500); { const m = await mein(); ok(m.gebaeude.length === 1 && Number(m.gebaeude[0].werte.grundflaeche) === 90 && m.angabe.some((x) => x.werte.eigenschaft === 'baujahr' && x.werte.wort === '1969–1978') && m.geschoss.length >= 2 && m.bauteil.some((x) => /^gw:wand/.test(x.werte.kennung)), `ein Vorgang legt Gebäude und Baujahr an, der Generator Geschosse und Bauteile (${m.geschoss.length} Geschosse, ${m.bauteil.length} Bauteile)`); }
// 2 Das Haus
{ const t = await text(); ok(/Das Haus/.test(await hier()) && /Außenwände [\d.]+ m² Bauart der Außenwand: (ein|zwei)schalig \d+ % · (ein|zwei)schalig \d+ %/.test(t) && /Fenster [\d.]+ m² /.test(t) && /Heizung /.test(t), 'Das Haus: je Bauteil Menge und was es sein kann, mit Häufigkeit'); await a.screenshot({ path: '/tmp/pruef/assistent-2.png' }); }
await gw.getByRole('button', { name: /Weiter: Wofür/ }).click();
// 3 Zweck und Ziel
await gw.getByRole('group', { name: 'Zweck' }).getByRole('button', { name: 'Wärmeschutz', exact: true }).click(); await gw.locator('.fb-zeile').filter({ hasText: 'Neue Dämmung' }).getByRole('radio', { name: '16 cm', exact: true }).click(); await a.waitForTimeout(800);
ok(String((await mein()).gebaeude[0].werte.zwecke) === 'kosten,waermeschutz', 'zwei Zwecke am Gebäude gemerkt'); await a.screenshot({ path: '/tmp/pruef/assistent-3.png' });
await gw.getByRole('button', { name: 'Weiter zu den Rückfragen' }).click(); await gw.locator('.as-frage').waitFor();
// 4 Rückfragen: eine nach der anderen; „weiß ich nicht“ ist eine Antwort; jede Antwort ist eine Aussage mit dem gewählten Beleg
const frage = async () => (await gw.locator('.as-frage h4').count() ? gw.locator('.as-frage h4').innerText() : ''), stand = async () => (await gw.locator('.as-stand').innerText()).replace(/\s+/g, ' ');
const spanne = (t) => { const m = t.match(/Bestand offen ([\d.]+) € bis ([\d.]+) €/); return m ? Number(m[2].replace(/\./g, '')) - Number(m[1].replace(/\./g, '')) : 0; };
const erste = await frage(), vorher = await stand(); ok(/\d+ % → rund [\d.]+ €/.test((await gw.locator('.as-antwort').first().innerText()).replace(/\s+/g, ' ')) && spanne(vorher) > 0, `eine Frage mit Häufigkeit und Folge je Antwort: „${erste}“ · ${vorher.slice(0, 90)}`); await a.screenshot({ path: '/tmp/pruef/assistent-4.png' });
const angaben = (await mein()).angabe.length; await gw.getByRole('button', { name: /weiß ich nicht/ }).click(); await a.waitForTimeout(500);
const zweite = await frage(); ok(zweite !== erste && (await mein()).angabe.length === angaben && /Weißt du nicht: /.test(await text()), `„weiß ich nicht“: nichts gespeichert, die nächste Frage – „${zweite}“`);
await gw.getByRole('button', { name: 'noch einmal fragen' }).click(); await a.waitForTimeout(400); ok(await frage() === erste, 'noch einmal fragen: Sie steht wieder vorn');
// ohne gewählten Beleg gilt keine Antwort von selbst als „vor Ort festgestellt“: Die erste fragt „Woher weißt du das?“, die übrigen nicht mehr (28.12.2026)
ok(/Das fragt das Bauportal bei der ersten Antwort/.test(await text()), 'vor der ersten Antwort steht kein Beleg da');
const klick = [await frage()]; await gw.locator('.as-antwort').first().click(); const dlg = a.getByRole('dialog', { name: 'Woher weißt du das?' }); await dlg.waitFor(); ok((await mein()).angabe.length === angaben, 'die erste Antwort fragt nach dem Beleg, gespeichert ist noch nichts');
await belegJetzt(a, 'vor Ort festgestellt'); await a.waitForTimeout(900);
for (let n = 0; n < 25 && await gw.locator('.as-frage').count(); n++) { klick.push(await frage()); await gw.locator('.as-antwort').first().click(); await a.waitForTimeout(900); ok(!(await dlg.count()), `Antwort ${n + 2}: keine Frage nach dem Beleg mehr`); }
const nachher = await stand(); ok(/Keine Rückfrage mehr, die sich lohnt/.test(await text()) && klick.length >= 3 && new Set(klick).size === klick.length && spanne(nachher) < spanne(vorher), `nach ${klick.length} Antworten ist Schluss, die Spanne ist enger (${spanne(vorher)} → ${spanne(nachher)} €) · ${klick.join(' ')}`);
{ const m = await mein(), b = m.beleg.find((x) => x.werte.quelle === 'vor Ort festgestellt'); ok(b?.werte.stufe === 'A' && m.angabe.filter((x) => x.werte.beleg === b.id).length === klick.length, `${m.angabe.filter((x) => x.werte.beleg === b?.id).map((x) => x.werte.eigenschaft).join()} · jede Antwort ist eine Aussage mit dem Beleg „vor Ort festgestellt“ (A)`); }
await gw.locator('.as-weitere summary').click(); ok(await gw.locator('.fb-zeile').filter({ hasText: 'Landesteil' }).isVisible(), 'Weitere Angaben: alles andere lässt sich trotzdem sagen'); await a.screenshot({ path: '/tmp/pruef/assistent-4b.png' });
await gw.getByRole('button', { name: 'Zum Ergebnis' }).click(); await gw.locator('.gw-zahlen').waitFor();
// 5 Ergebnis
{ const t = await text(); ok(/Ergebnis/.test(await hier()) && /Kosten netto/.test(t) && /Was sich ändert – Außenwand/.test(t) && /nur Entwurf – noch nicht ausschreibungsreif/.test(t), 'Ergebnis: Kosten, was sich ändert, LV-Entwurf'); await a.screenshot({ path: '/tmp/pruef/assistent-5.png', fullPage: true }); }
await a.reload(); await gw.locator('.gw-zahlen').waitFor({ timeout: 20000 }); ok(/Ergebnis/.test(await hier()), 'nach dem Neuladen steht derselbe Schritt offen');
await schritt(/Gebäude anlegen/).click(); ok(await gw.getByLabel(/^Grundfläche/).inputValue() === '90' && await gw.getByLabel('Baujahr').getAttribute('placeholder') === '1969–1978' && await gw.getByLabel('Baujahr').inputValue() === '' && /gerechnet als 1969–1978/.test(await text()), 'jeder Schritt lässt sich wieder öffnen, die Angaben stehen da – bei „etwa“ die Baualtersklasse, kein erfundenes Jahr');
{ const vorher = (await mein()).angabe.filter((x) => x.werte.eigenschaft === 'baujahr').map((x) => x.werte.wort).join(); await gw.getByRole('button', { name: 'Übernehmen und weiter' }).click(); await a.waitForTimeout(900);
  ok((await mein()).angabe.filter((x) => x.werte.eigenschaft === 'baujahr').map((x) => x.werte.wort).join() === vorher && !/Bitte noch angeben/.test(await text()), 'weiter ohne neue Eingabe: Die Klasse bleibt'); await schritt(/Gebäude anlegen/).click(); await a.waitForTimeout(400); }
// mehrere Gebäude in einer Version
await gw.getByRole('button', { name: 'Weiteres Gebäude …' }).click(); await gw.getByLabel('Baujahr').fill('1960'); await gw.getByLabel(/^Volle Geschosse/).fill('1'); await gw.getByLabel(/^Grundfläche/).fill('60'); await gw.getByRole('button', { name: 'Haus erzeugen' }).click(); await gw.locator('.as-haus').waitFor({ timeout: 20000 }); await a.waitForTimeout(1200);
ok((await mein()).gebaeude.map((x) => x.werte.name).sort().join() === 'Gebäude,Gebäude 2' && await gw.getByRole('radiogroup', { name: 'Gebäude' }).getByRole('radio', { name: 'Gebäude 2' }).getAttribute('aria-checked') === 'true', 'ein zweites Gebäude: oben wählbar, das neue ist gewählt');
await gw.getByRole('radiogroup', { name: 'Gebäude' }).getByRole('radio', { name: 'Gebäude', exact: true }).click(); ok(/1969–1978/.test(await text()), 'zurück zum ersten');
ok(fehler.length === 0, 'keine Fehler in der Seite ' + fehler.join(' | ')); await br.close();
