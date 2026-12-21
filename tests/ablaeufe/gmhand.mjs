// Gebäudemodell ohne Gebäude (20.12.2026): nur zwei Wege – Plan einlesen oder Assistent; „Von Hand anlegen“ und „Neu“ gibt es nicht mehr.
// Ohne Größe legt der Assistent nur das Gebäude an (statt abzubrechen) – so lässt sich weiter alles selbst eintragen. Läuft nach f2.mjs.
import { chromium } from 'playwright';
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
if (await a.getByRole('button', { name: /anlegen …$/ }).count() && !(await a.getByRole('button', { name: 'Von Hand anlegen' }).count())) {   // erst die Version
  await a.getByRole('button', { name: /anlegen …$/ }).first().click(); const dv = a.getByRole('dialog'); await dv.getByLabel('Name der Version').fill('Start'); await dv.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(1000); }
ok(!(await a.getByRole('button', { name: 'Von Hand anlegen' }).count()), 'kein „Von Hand anlegen“ mehr');
ok(!(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neu', exact: true }).count()), 'kein „Neu“ in der Menüleiste');
// Assistent als Dialog (21.12.2026): eine Frage nach der anderen – „Weiter →“, bis das Feld da ist
const bis = async (d, label) => { for (let i = 0; i < 15 && !(await d.getByLabel(label).count()); i++) { await d.getByRole('button', { name: 'Weiter →' }).click(); await a.waitForTimeout(150); } return d.getByLabel(label); };
await a.getByRole('button', { name: 'Mit dem Assistenten …' }).click();
const as = a.getByRole('dialog', { name: /Assistent/ }); await as.waitFor();
ok(/Was wird gemacht\?/.test(await as.innerText()) && /Vorschau/.test(await as.innerText()), 'Assistent als Dialog: erste Frage „Was wird gemacht?“, mit Vorschau');
await (await bis(as, 'Bezeichnung')).fill('Haus selbst');
ok(/Was wird gemacht\?/.test(await as.locator('.as-verlauf').innerText()), 'beantwortete Frage steht im Verlauf');
await as.getByRole('button', { name: 'Vorschau' }).click();
const vs = a.getByRole('dialog', { name: /Vorschau/ }); await vs.getByText(/nur das Gebäude/).waitFor({ timeout: 8000 });
ok(true, 'ohne Größe: Hinweis „nur das Gebäude“');
await vs.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1500);
ok(await a.getByText('Haus selbst').count() > 0, 'Gebäude ohne Schätzung angelegt');
// Maßnahme Anbau: der Assistent legt den Gebäudeteil gleich mit an (statt der früheren Frage „Erweiterung“)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Assistent' }).click();
const as2 = a.getByRole('dialog', { name: /Assistent/ }); await as2.waitFor();
ok(!(await as2.getByText('Erweiterung', { exact: true }).count()) && !(await as2.getByText('Neuer Keller am Anbau').count()), 'keine Fragen „Erweiterung“ und „Neuer Keller am Anbau“ mehr');
await as2.getByText('Anbau', { exact: true }).first().click();
await (await bis(as2, /Wohn-\/Nutzfläche/)).fill('120');
await as2.getByRole('button', { name: 'Vorschau' }).click();
const vs2 = a.getByRole('dialog', { name: /Vorschau/ });
ok(await vs2.getByText(/Gebäudeteil angelegt/).waitFor({ timeout: 8000 }).then(() => true, () => false), 'Anbau: Gebäudeteil wird angelegt');
await vs2.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1500);

// Zweiter Durchlauf (Fehler 21.12.2026): die vom ersten Durchlauf geschätzte BGF darf nicht als Antwort zurückkommen – sonst rechnet er
// mit der alten BGF statt mit der Wohnfläche (Bodenplatte 740 statt 556 m²). Dazu: Assistent und Plan auch links unter der Version und in der Gebäudekarte.
ok(await a.locator('.modell-wege').first().getByRole('button', { name: 'Assistent …' }).count() === 1, 'Assistent-Knopf links unter der Version');
await a.locator('.modell-wege').first().getByRole('button', { name: 'Assistent …' }).click();
const as3 = a.getByRole('dialog', { name: /Assistent/ }); await as3.waitFor();
ok(await (await bis(as3, /Brutto-Grundfläche/)).inputValue() === '', 'geschätzte BGF kommt nicht als Antwort zurück');
ok(await as3.getByLabel(/Wohn-\/Nutzfläche/).inputValue() === '120', 'eingegebene Wohnfläche bleibt');
await as3.getByLabel(/Wohn-\/Nutzfläche/).fill('800'); await as3.getByLabel(/Geschosse/).fill('2');
await as3.getByRole('button', { name: 'Vorschau' }).click(); const vs3 = a.getByRole('dialog', { name: /Vorschau/ }); await vs3.getByRole('button', { name: 'Übernehmen' }).waitFor({ timeout: 8000 });
const t3 = await vs3.innerText();
ok(/Rechteck 29,3 × 19,5 m/.test(t3), 'Grundfläche aus Wohnfläche und zwei Geschossen (800 / 0,7 / 2 = 571,4 m² = 29,3 × 19,5)');
ok(!/Geschosszahl offen/.test(t3), 'keine Annahme „Geschosszahl offen“');
await vs3.getByRole('button', { name: 'Abbrechen' }).click();
// Schnellwahl und Bauteiltabelle (21.12.2026): „Badsanierung“ füllt Maßnahme und Tabelle vor; je Zeile bleibt · erneuern · neu · Rückbau
await a.locator('.modell-wege').first().getByRole('button', { name: 'Assistent …' }).click();
const as4 = a.getByRole('dialog', { name: /Assistent/ }); await as4.waitFor();
await as4.getByRole('group', { name: 'Schnellwahl' }).getByRole('button', { name: 'Badsanierung' }).click();
const tab = await bis(as4, 'Bauteiltabelle');
ok(await tab.getByRole('radiogroup', { name: 'Bäder, Sanitär' }).getByRole('radio', { name: 'erneuern', exact: true }).getAttribute('aria-checked') === 'true', 'Badsanierung: Bäder „erneuern“ vorgewählt');
ok(await tab.getByRole('radiogroup', { name: 'Dach' }).getByRole('radio', { name: 'bleibt', exact: true }).getAttribute('aria-checked') === 'true', 'Dach bleibt');
await as4.screenshot({ path: 'gm-tabelle.png' });
ok(await as4.evaluate((d) => [...d.querySelectorAll('*')].every((e) => getComputedStyle(e).overflowX === 'visible' || e.scrollWidth <= e.clientWidth + 1)), 'Bauteiltabelle ohne waagerechten Scrollbalken');
await tab.getByRole('radiogroup', { name: 'Küchen' }).getByRole('radio', { name: 'neu', exact: true }).click();
await tab.getByRole('radiogroup', { name: 'Innentüren' }).getByRole('radio', { name: 'Rückbau', exact: true }).click();
ok(await tab.getByRole('radiogroup', { name: 'Küchen' }).getByRole('radio', { name: 'neu', exact: true }).getAttribute('aria-checked') === 'true', 'Küchen auf „neu“ gesetzt');
await as4.getByRole('button', { name: 'Weiter →' }).click(); await a.waitForTimeout(150);
const verlauf = await as4.locator('.as-verlauf').innerText();
ok(/erneuern: Bäder, Sanitär/.test(verlauf) && /neu: Küchen/.test(verlauf) && /Rückbau: Innentüren/.test(verlauf), 'Verlauf fasst die Tabelle zusammen: ' + verlauf.replace(/\s+/g, ' ').slice(0, 200));
// Reiter je Gebäudeteil (21.12.2026): „＋ Teil“ nimmt eine Aufstockung dazu – eigener Reiter mit ihren Fragen
ok(await as4.getByRole('tablist', { name: 'Gebäudeteile' }).getByRole('tab', { name: 'Bestand' }).count() === 1, 'Reiter „Bestand“');
await as4.locator('.as-teile .auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Aufstockung', exact: true }).click(); await a.waitForTimeout(200);
ok(await as4.getByRole('tab', { name: 'Aufstockung' }).getAttribute('aria-selected') === 'true' && await as4.getByText('Aufstockung: Bauweise').count() === 1, '＋ Teil → Reiter „Aufstockung“ mit ihren Fragen');
await as4.getByRole('tab', { name: 'Bestand' }).click(); await a.waitForTimeout(150);
ok(await as4.getByText('Aufstockung: Bauweise').count() === 0, 'zurück im Reiter „Bestand“');
await as4.getByRole('button', { name: 'Abbrechen' }).first().click();
// Räume (21.12.2026, freiwillig): Wohnflächenberechnung einlesen (erfundene Liste) → Räume im Modell, Wohnfläche als Summe
await a.locator('.modell-wege').first().getByRole('button', { name: 'Assistent …' }).click();
const as5 = a.getByRole('dialog', { name: /Assistent/ }); await as5.waitFor();
for (let i = 0; i < 15 && !(await as5.getByRole('button', { name: 'Wohnflächenberechnung einlesen …' }).count()); i++) { await as5.getByRole('button', { name: 'Weiter →' }).click(); await a.waitForTimeout(150); }
ok(/Welche Räume gibt es\?/.test(await as5.innerText()), 'Schritt „Räume“ (freiwillig)');
{ const [w] = await Promise.all([a.waitForEvent('filechooser'), as5.getByRole('button', { name: 'Wohnflächenberechnung einlesen …' }).click()]); await w.setFiles('/tmp/pruef/wohnflaeche-beispiel.csv'); }
await as5.getByRole('table', { name: 'Räume' }).waitFor({ timeout: 5000 });
ok(await as5.getByRole('table', { name: 'Räume' }).locator('tbody tr').count() === 3 && /Wohnfläche 43,15 m²/.test(await as5.innerText()), 'drei Räume aus der Wohnflächenberechnung, Wohnfläche 43,15 m²');
await as5.getByLabel('Raum 2', { exact: true }).fill('Küche EG'); await a.waitForTimeout(100);
ok(await as5.getByLabel('Raum 2', { exact: true }).inputValue() === 'Küche EG', 'Raum umbenannt – das Feld behält beim Tippen den Fokus');
await as5.getByRole('button', { name: 'Vorschau' }).click();
const vs5 = a.getByRole('dialog', { name: /Vorschau/ }); await vs5.getByRole('button', { name: 'Übernehmen' }).waitFor({ timeout: 8000 });
ok(/3 Räume mit Fläche/.test(await vs5.innerText()), 'Vorschau: 3 Räume');
await vs5.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1500);
{ const S = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const r = (S.raum ?? []).filter((x) => !x.geloescht && String(x.werte.kennung ?? '').startsWith('assistent:'));
  ok(r.length === 3 && r.some((x) => x.werte.name === 'Küche EG' && Number(x.werte.flaeche) === 11.25 && x.werte.geschoss) && r.some((x) => x.werte.name === 'Bad' && x.werte.nutzung === 'Bad/WC'), 'Räume im Gebäudemodell, mit Geschoss und Raumart'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
