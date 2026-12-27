import { datei } from './_datei.mjs';
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const ollama = createServer((req, res) => { let roh = ''; req.on('data', (t) => (roh += t)); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'gemma3:12b' }] }));
  res.end(JSON.stringify({ message: { content: 'In der Sohle wurde ein Riss festgestellt.' }, prompt_eval_count: 40, eval_count: 20 }));
}); });
await new Promise((r) => ollama.listen(11499, '127.0.0.1', r));
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
const Z = '.platz-mitte tbody tr:not([aria-hidden])';
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
// KI im Büro einrichten (nachgestellt)
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'KI', exact: true }).click();
await a.getByRole('button', { name: 'KI-Anbindung', exact: true }).click();
await a.getByRole('dialog').getByLabel('Bezeichnung *').fill('KI im Büro'); await a.getByRole('dialog').getByLabel(/Adresse von Ollama/).fill('http://127.0.0.1:11499');
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.locator('.karte').getByRole('button', { name: 'Modelle abrufen' }).click(); await a.locator('.karte').getByRole('radio', { name: 'gemma3:12b' }).click();
await a.locator('.karte').getByRole('switch', { name: 'Eingeschaltet' }).click();
// Bericht
await zu(a, 'Bautagebuch');
await a.getByRole('button', { name: 'Tagesbericht', exact: true }).click();
let d = a.getByRole('dialog');
ok(/\d\d:\d\d/.test(await d.getByLabel('Uhrzeit').innerText()), 'neuer Bericht: Uhrzeit ist vorbelegt');
await d.getByRole('button', { name: 'Anlegen' }).click();
const k = a.locator('.bt-seite');
await k.getByText('Matthias').first().waitFor();
ok(true, 'Bauleitung ist, wer den Bericht anlegt');
await k.getByRole('switch', { name: 'aufgeräumt' }).click();
ok(await k.getByRole('switch', { name: 'aufgeräumt' }).getAttribute('aria-checked') === 'true', 'Kontrolle als Schalter im Kopf');
ok(!(await k.locator('.bt-nicht-heute').count()) && (await k.locator('.bt-info').innerText()).includes(new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })), 'Kopf: Bericht von heute');
const liste = (t) => k.locator(`fieldset.unterliste[aria-label="${t}"]`);
// Anwesende über die Firma
const aw = k.locator('#abschnitt-anwesend');
await aw.locator('.auswahlliste-knopf').click();
// wie bisher: erst die Firmen des Projekts (hier noch keine), der Rest über die Suche unten in der Liste
ok(/Noch keine – unten suchen/.test(await a.locator('.auswahlliste-fenster').innerText()), 'Anwesende: erst die Projektbeteiligten, Rest über die Suche');
await a.locator('.auswahlliste-fenster input[type=search]').fill('Muster Roh');
await a.getByRole('option', { name: /Muster Rohbau GmbH/ }).click();
await aw.getByLabel('Art der Tätigkeit Muster Rohbau GmbH').fill('Bewehrung, Betonage'); await aw.getByLabel('Art der Tätigkeit Muster Rohbau GmbH').blur();
await aw.getByRole('button', { name: 'Personen mehr' }).click(); await aw.getByRole('button', { name: 'Personen mehr' }).click();
await aw.getByRole('textbox', { name: 'Personen', exact: true }).fill('5'); await aw.getByRole('textbox', { name: 'Personen', exact: true }).blur();
ok(/5 Personen/.test(await aw.locator('.bt-karte-kopf').innerText()), 'Anwesende: Zähler, Summe der Personen im Kopf');
// Notiz, Mängel
await liste('Notizen').getByLabel('Notizen: neuer Eintrag').fill('Lieferung Mauersteine am Freitag'); await liste('Notizen').getByLabel('Notizen: neuer Eintrag').press('Control+Enter');
for (const t of ['Abstandhalter fehlen', 'riss sohle']) { await liste('Mängel').getByLabel('Mängel: neuer Eintrag').fill(t); await liste('Mängel').getByLabel('Mängel: neuer Eintrag').press('Control+Enter'); }
ok(await liste('Mängel').locator('li').count() === 2 && (await k.locator('#abschnitt-mangel .bt-anzahl').innerText()) === '2', 'zwei Mängel eingetragen');
ok(/Mängel\s*2/.test(await a.getByRole('tablist', { name: 'Abschnitte des Berichts' }).innerText()), 'links: Abschnitte mit Anzahl');
await liste('Mängel').getByRole('checkbox', { name: 'Erledigt: Abstandhalter fehlen' }).click();
ok(await liste('Mängel').locator('li.erledigt').count() === 1, 'Mangel abgehakt');
await liste('Mängel').locator('li').nth(1).locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: /Muster Rohbau GmbH/ }).click();
await liste('Mängel').locator('li').nth(1).getByLabel('Frist').fill('2026-12-01'); await liste('Mängel').locator('li').nth(1).getByLabel('Frist').blur();
// KI am Eintrag
await liste('Mängel').locator('li').nth(1).locator('.ki-knopf').click();
await a.getByRole('dialog').getByRole('button', { name: 'Vorschlag holen' }).click();
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
ok(await liste('Mängel').getByLabel('Text: In der Sohle wurde ein Riss festgestellt.').count() === 1, 'KI-Vorschlag am Eintrag übernommen');
await a.screenshot({ path: '/tmp/pruef/bt-1.png', fullPage: false });
// Fotos
await a.screenshot({ path: '/tmp/pruef/foto-quelle.png', clip: { x: 0, y: 0, width: 1200, height: 800 } });
await datei(a, k.locator('fieldset.bilder').getByRole('button', { name: '+ Fotos hinzufügen' }), ['/tmp/pruef/foto-quelle.png']);
await k.locator('fieldset.bilder figure img').waitFor({ timeout: 30000 });
await a.waitForFunction(() => { const i = document.querySelector('fieldset.bilder figure img'); return i && i.complete && i.naturalWidth > 0; });
ok(await k.locator('fieldset.bilder figure img').evaluate((i) => i.naturalWidth) === 800, 'Foto abgelegt, Vorschaubild 800 px breit');
await k.getByLabel('Beschriftung: foto-quelle.png').fill('Sohle vor dem Betonieren'); await k.getByLabel('Beschriftung: foto-quelle.png').blur();
const orig = await a.request.get(B + (await k.locator('fieldset.bilder figure a').getAttribute('href')));
ok(orig.status() === 200 && orig.headers()['content-type'] === 'image/png' && (await orig.body()).length > 5000, 'Original lässt sich wieder holen');
await k.locator('fieldset.bilder figure a').first().click();
await a.locator('.platz-rechts .foto-ansicht').waitFor();
ok(/1 von 1/.test(await a.locator('.foto-ansicht .karte-kopf').innerText()) && await a.locator('.foto-ansicht').getByLabel('Beschreibung').inputValue() === 'Sohle vor dem Betonieren', 'Klick aufs Foto: rechts groß mit „1 von 1“ und Beschreibung');
await k.locator('fieldset.bilder').scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/bt-4.png' });
await a.locator('.foto-ansicht').press('Escape');   // kein Kreuz mehr: Esc oder Reiter wechseln
// Wunsch 10.12.2026: passen Datum/Uhrzeit des Fotos nicht zum Bericht, fragt ein kleines Fenster – „übernehmen“ setzt sie am Bericht
{ const bId = await a.evaluate(() => new URLSearchParams(location.search).get('eintrag') ?? '');
  await datei(a, k.locator('fieldset.bilder').getByRole('button', { name: '+ Fotos hinzufügen' }), [(process.env.BP_REPO ?? readFileSync('/tmp/pruef/bp_repo.txt', 'utf8').trim()) + '/tests/daten/foto_exif_2025.jpg']);
  const f = a.getByRole('dialog', { name: 'Fotos passen nicht zum Bericht' }); await f.waitFor({ timeout: 15000 });
  ok(/02\.06\.2025 um 10:10/.test(await f.innerText()), 'Rückfrage nennt Datum und Uhrzeit des Fotos');
  await f.getByRole('button', { name: 'Datum und Uhrzeit der Fotos übernehmen' }).click();
  await k.locator('fieldset.bilder figure img').nth(1).waitFor({ timeout: 30000 });
  const b = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.tagesbericht.filter((x) => !x.geloescht && x.werte.datum === '2025-06-02');
  ok(b.length === 1 && b[0].werte.uhrzeit === '10:15', `Bericht übernimmt Datum und Uhrzeit (Viertelstunde) des Fotos (${bId})`);
  await a.keyboard.press('Control+z'); await a.waitForTimeout(800);   // zurück auf das Datum des Berichts – der Ablauf geht damit weiter
  ok(!(await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.tagesbericht.some((x) => !x.geloescht && x.werte.datum === '2025-06-02'), 'Strg+Z nimmt die Übernahme zurück'); }
// Eintrag anklicken: rechts das Detail
await liste('Mängel').locator('li').nth(0).click();
await a.locator('.bt-rechts .karte').waitFor();
ok(await a.locator('.bt-rechts .karte').getByLabel('Text').count() >= 1, 'Eintrag angeklickt: rechts das Detail');
await a.locator('.bt-rechts .karte').getByLabel('Text').first().focus(); await a.keyboard.press('Escape');   // angeheftet: kein Kreuz, Esc schließt
// Bericht bearbeiten
await k.getByRole('button', { name: 'Kopfdaten bearbeiten' }).click();
ok(await k.locator('.bt-kopf-felder').getByLabel('Uhrzeit').count() === 1 && await k.locator('.bt-kopf-felder').getByLabel('Temperatur in °C').count() === 1, 'ein Stift: Kopfdaten und Wetter direkt im Bericht');
ok(await k.locator('.bt-stift').count() === 1, 'nur ein Stift im Kopf');
ok(await a.locator('.bt-rechts').getByRole('button', { name: /schließen|Schließen/ }).count() === 0, 'rechts kein ×');
await k.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(200);
ok(await k.locator('.bt-kopf-felder').count() === 0, '✓ übernimmt und schließt');
await k.getByRole('button', { name: 'Kopfdaten bearbeiten' }).click();
await k.locator('.bt-kopf-felder').getByLabel('Temperatur in °C').fill('12'); await a.keyboard.press('Enter'); await a.waitForTimeout(300);
ok(await k.locator('.bt-kopf-felder').count() === 0 && /12 °C/.test(await k.locator('.bt-wetter').innerText()), 'Enter übernimmt: 12 °C im Kopf');
await a.screenshot({ path: '/tmp/pruef/bt-seite.png' });
// Zweiter Bericht von gestern, Kalender und Liste
await a.getByRole('button', { name: 'Tagesbericht', exact: true }).click();
d = a.getByRole('dialog'); const gestern = new Date(Date.now() - 86400000).toLocaleDateString('sv'); await d.getByLabel('Datum *').fill(gestern); await d.getByRole('button', { name: 'Anlegen' }).click();
await k.locator('.bt-nicht-heute').waitFor();
ok(/nicht von heute/.test(await k.locator('.bt-nicht-heute').innerText()), 'Bericht von gestern: „nicht von heute“ in Rot');
const heuteTag = String(Number(new Date().toLocaleDateString('sv').slice(8)));
if (gestern.slice(0, 7) === new Date().toLocaleDateString('sv').slice(0, 7)) {
  await a.locator('.bt-tag.bericht', { hasText: new RegExp('^' + heuteTag + '$') }).click();
  ok((await k.locator('.bt-info').innerText()).includes(new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })), 'Kalender: Klick auf heute öffnet den Bericht von heute');
}
await a.getByRole('radio', { name: 'Liste' }).click();
ok(await a.locator('.bt-berichte li').count() === 2, 'Liste: zwei Berichte');
await a.locator('.bt-berichte button', { hasText: 'Nr. 1' }).click();
await a.getByRole('radio', { name: 'Kalender' }).click();
// Verlauf
await k.getByRole('button', { name: /Verlauf \(\d+\)/ }).click();
ok(await a.getByRole('dialog', { name: 'Verlauf' }).locator('li').count() >= 5, 'Verlauf mit Einträgen');
await a.screenshot({ path: '/tmp/pruef/bt-verlauf.png' });
await a.getByRole('dialog', { name: 'Verlauf' }).getByRole('button', { name: 'Schließen' }).click();
// Projektweite Liste
await a.getByRole('tab', { name: 'Mängel', exact: true }).click();
await a.getByText('2 Einträge').waitFor();
ok((await a.locator(Z).allInnerTexts()).some((t) => t.includes('Muster Rohbau GmbH') && t.includes('01.12.2026')), 'Mängel-Liste des Projekts zeigt Firma und Frist');
await a.getByRole('button', { name: 'Eintrag', exact: true }).click();
d = a.getByRole('dialog');
ok(await d.getByLabel('Art').count() === 0 && await d.getByLabel('Text').count() === 1, 'neuer Mangel aus der Liste: Art steht fest, Text lässt sich eintragen');
await d.getByRole('button', { name: 'Abbrechen' }).click();
await a.screenshot({ path: '/tmp/pruef/bt-2.png' });
// Druck
await a.getByRole('tab', { name: 'Berichte', exact: true }).click();
await k.locator('.bt-kopf').waitFor();
await a.getByRole('button', { name: 'PDF', exact: true }).click();
const f = a.getByRole('dialog'); const blatt = f.locator('.druck-blatt');
await blatt.locator('.formtitel').waitFor();   // ab Werk das Formular wie bisher (27.11.2026)
const text = await blatt.locator('.bogen').innerText();
ok(['Anwesende', 'Muster Rohbau GmbH', 'Bewehrung, Betonage', 'Lieferung Mauersteine', 'In der Sohle wurde ein Riss', '01.12.2026', 'Baustelle aufgeräumt', 'Sohle vor dem Betonieren'].every((t) => text.includes(t)) && await blatt.locator('.bildraster img').count() === 2, 'Vorschau zeigt Kopf, Kontrollen und die Listen');
await blatt.getByText('Art der Tätigkeit').first().click();
ok(await f.getByText(/Spalte Art der Tätigkeit/).count() === 1, 'Klick auf eine Spalte stellt die Spalte ein');
await f.getByRole('button', { name: 'Einstellungen der Seite' }).click(); await a.waitForTimeout(300); await a.screenshot({ path: '/tmp/pruef/bt-seite.png' });
await f.getByRole('button', { name: 'Layout' }).click(); await a.getByRole('option', { name: 'Tagesblatt mit Unterschriften' }).click(); await a.waitForTimeout(400);
ok((await blatt.locator('.formtitel').innerText()) === 'Bautagebuch – Tagesblatt' && (await blatt.locator('.bogen').innerText()).includes('Kenntnisnahme Bauherrschaft'), 'Vorlage Tagesblatt gewählt');
await a.screenshot({ path: '/tmp/pruef/bt-vorlage.png' });
await a.screenshot({ path: '/tmp/pruef/bt-3.png' });
const [dl] = await Promise.all([a.waitForEvent('download', { timeout: 60000 }), f.getByRole('button', { name: 'PDF herunterladen' }).click()]);
writeFileSync('/tmp/pruef/bt.pdf', readFileSync(await dl.path()));
ok(readFileSync('/tmp/pruef/bt.pdf').subarray(0, 5).toString() === '%PDF-', 'PDF: ' + dl.suggestedFilename());
await f.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click().catch(() => {});
await k.getByText(/Als PDF exportiert:/).waitFor({ timeout: 10000 });
ok(true, 'Kopf: „Als PDF exportiert …“');
console.log(fehler.length ? fehler.join('\n') : 'keine JavaScript-Fehler');
await br.close(); ollama.close();
