// Kataloge: Bauteil-Baukasten über den Katalog-Kanal, im Gebäudemodell ein Aufbau aus einer Vorlage mit Preis aus den Positionen
import { chromium } from 'playwright';
import { belegBeantworten, planFragen } from './_beleg.mjs';
import { readFileSync } from 'node:fs';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const I = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await belegBeantworten(a);
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await zu(a, 'Verwaltung'); await a.getByRole('tab', { name: 'Updates', exact: true }).click();
for (const titel of ['Positionsdatenbank', 'Bauteil-Baukasten']) {
  const kasten = a.locator('.update-kasten').filter({ has: a.getByRole('heading', { name: titel, exact: true }) });
  await kasten.getByRole('button', { name: 'Einspielen' }).click();
  const d = a.getByRole('dialog'); await d.getByRole('button', { name: 'Übernehmen' }).and(a.locator(':not([disabled])')).waitFor({ timeout: 120000 });
  await d.getByRole('button', { name: 'Übernehmen' }).click();
  await d.waitFor({ state: 'detached', timeout: 120000 });
}
await zu(a, 'Kataloge'); await a.getByRole('tab', { name: 'Bauteil-Baukasten', exact: true }).click();
await a.getByText(/\d{3} Bauteilvorlagen/).waitFor({ timeout: 20000 });
ok(true, 'Kataloge → Bauteil-Baukasten: Vorlagen da');
await a.locator('tbody tr:not([aria-hidden])').first().click();
await a.locator('.karte').getByText(/Schichten zur Auswahl/).first().waitFor();
ok(true, 'Karte zeigt die Schichten mit ihren Optionen');
// Gebäudemodell: IFC einlesen, einen Aufbau aus dem Baukasten
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Gebäudemodell');
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
await a.getByRole('dialog').getByLabel('Name der Version').fill('Vorentwurf');
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.locator('.versionswahl .auswahlliste-knopf', { hasText: 'Vorentwurf' }).waitFor();
const [wahl] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: /IFC einlesen/ }).click()]); await wahl.setFiles(`${I}/haus.ifc`);
await planFragen(a); await a.getByRole('dialog').getByText(/Das würde sich ändern/).waitFor();
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText('„haus.ifc“ ist ins Gebäudemodell übernommen.').waitFor();
await a.getByRole('tab', { name: 'Aufbauten', exact: true }).click();
const Z = '.platz-mitte tbody tr:not([aria-hidden])';
await a.locator(Z).first().waitFor();
const zeile = a.locator(Z).filter({ hasText: 'Mauerwerk 36,5' }).first();   // die Wand aus dem Plan (daneben stehen die Aufbauten der Hausregeln)
await zeile.click();
await a.getByRole('button', { name: 'Aus dem Baukasten …' }).click();
const d = a.getByRole('dialog', { name: 'Aufbau aus dem Baukasten' });
await d.locator('.bk-vorlage').first().waitFor({ timeout: 10000 });
ok(/Vorlagen/.test(await d.innerText()), 'Dialog: Vorlagen passend zur Bauteilart vorgefiltert – ' + (await d.locator('.still-text').first().innerText()));
await d.getByLabel('Vorlage suchen').fill('331.02'); await a.waitForTimeout(600);
await d.locator('.bk-vorlage').first().click();
await d.locator('.bk-preis').waitFor();
await d.getByText(/Preis je m²: \d/).waitFor({ timeout: 10000 });
ok(true, 'Preis je Einheit live aus den Positionen: ' + (await d.locator('.bk-preis').innerText()));
const vor = await d.locator('.bk-preis').innerText();
await d.locator('.bk-schicht .auswahlliste-knopf').first().click();
await a.getByRole('option').nth(1).click();
await a.waitForTimeout(200);
ok((await d.locator('.bk-preis').innerText()) !== vor, 'andere Option → anderer Preis');
await d.getByRole('button', { name: 'OK' }).click();
await d.waitFor({ state: 'detached' });
await a.locator('.bk-preis').waitFor();
ok(/Aus dem Baukasten \(Vorlage 331\.02\)/.test(await a.locator('.bk-preis').innerText()), 'Karte: ' + (await a.locator('.bk-preis').innerText()));
ok(/Kosten ≈ [\d.]+ € netto/.test(await a.locator('.bk-preis').innerText()), 'Kosten aus Preis × Menge der Bauteile');
await a.screenshot({ path: '/tmp/pruef/baukasten.png' });
// Allplan: Kundenkataloge aus dem Baukasten herunterladen; ein Plan mit Code am Material bekommt genau diesen Aufbau
await zu(a, 'Kataloge'); await a.getByRole('tab', { name: 'Bauteil-Baukasten', exact: true }).click();
{ const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: 'Allplan-Katalog' }).click()]);
  const pfad = await dl.path(); const { execFileSync } = await import('node:child_process');
  const liste = execFileSync('python3', ['-c', 'import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);n=z.namelist();print(len(n));print(z.read("kukat1/k33102.kat").decode("cp1252").splitlines()[3])', pfad], { encoding: 'utf8' }).trim().split('\n');
  ok(dl.suggestedFilename() === 'allplan-bauteilkatalog.zip' && Number(liste[0]) > 100, `Allplan-Katalog: ${liste[0]} Dateien`);
  ok(/^331\.02\.\d{3}\s+331\.02\.\d{3} /.test(liste[1]), 'Eintrag beginnt mit dem Code: ' + liste[1]); }
await zu(a, 'Gebäudemodell');
{ const [w] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: /IFC einlesen/ }).click()]); await w.setFiles(`${I}/haus-allplan.ifc`); }
await planFragen(a); await a.getByRole('dialog').getByText(/Das würde sich ändern/).waitFor();
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText('„haus-allplan.ifc“ ist ins Gebäudemodell übernommen.').waitFor();
await a.getByRole('tab', { name: 'Aufbauten', exact: true }).click();
await a.locator(Z, { hasText: '331.02.004' }).first().click();
await a.locator('.bk-preis').waitFor();
ok(/Vorlage 331\.02/.test(await a.locator('.bk-preis').innerText()), 'IFC mit Code 331.02.004 am Material: Aufbau aus dem Baukasten mit Preis – ' + (await a.locator('.bk-preis').innerText()));
// Schichtmaterial aus dem Allplan-Katalog (Ebene k000) an einer Schicht: Option des Baukastens mit der nächsten Dicke, mit Preis
await zu(a, 'Gebäudemodell');
{ const [w] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: /IFC einlesen/ }).click()]); await w.setFiles(`${I}/haus-schichten.ifc`); }
await planFragen(a); await a.getByRole('dialog').getByText(/Das würde sich ändern/).waitFor();
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText('„haus-schichten.ifc“ ist ins Gebäudemodell übernommen.').waitFor();
await a.getByRole('tab', { name: 'Aufbauten', exact: true }).click();
await a.locator(Z, { hasText: 'Mauerwerk KS' }).first().click();
await a.locator('.bk-preis').waitFor();
{ const werte = await a.locator('input').evaluateAll((L) => L.map((x) => x.value));
  ok(werte.some((w) => /^Mauerwerk KS: /.test(w)), 'Schicht „Mauerwerk KS“ 24 cm wird zur Option aus dem Baukasten: ' + werte.find((w) => /^Mauerwerk KS/.test(w)));
  ok(/Preis [\d,]+ €\/m²/.test(await a.locator('.bk-preis').innerText()), 'mit Preis: ' + (await a.locator('.bk-preis').innerText())); }
await a.screenshot({ path: '/tmp/pruef/schichten.png' });
// Gebäudemodell auf mehrere LVs (Wunsch 05.12.2026): je Leistungsbereich ein LV, alles in einem Schritt – solange das Modell Aufbauten hat
await zu(a, 'Ausschreibung & Abrechnung');
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click();
{ const nd = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await nd.getByRole('radio', { name: /Gebäudemodell auf mehrere LVs/ }).check();
  const reihen = nd.locator('.modell-aufteilen tbody tr'); await reihen.first().waitFor();
  const n = await reihen.count(), texte = (await reihen.allInnerTexts()).map((t) => t.split('\t')[0]);
  ok(n >= 2, `je Leistungsbereich eine Zeile: ${texte.join(' · ')}`);
  // 07.12.2026: kein seitliches Rollen im Fenster, keine zweite Fläche (innere Schattierung)
  for (const r of ['', 'glas', 'verlauf']) { await a.evaluate((r) => document.documentElement.setAttribute('data-rahmen', r), r);
    const m = await nd.evaluate((d) => { const f = d.querySelector('.formular'), roll = [...d.querySelectorAll('*')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).overflowX !== 'hidden');
      return { bg: getComputedStyle(f).backgroundColor, roll: roll.map((e) => e.className).join(',') }; });
    ok(m.bg === 'rgba(0, 0, 0, 0)' && !m.roll, `Rahmen „${r || 'ab Werk'}“: keine innere Fläche, nichts rollt seitlich (${m.bg} ${m.roll})`); }
  await a.evaluate(() => document.documentElement.removeAttribute('data-rahmen'));
  const lvVor = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.lv?.filter((x) => !x.geloescht).length ?? 0;
  await nd.getByRole('button', { name: 'Aufteilen' }).click(); await nd.waitFor({ state: 'detached' });
  // mit den Hausregeln sind es viele Leistungsbereiche – warten, bis alle LVs mit ihren Positionen da sind
  let o; const mitPosition = () => new Set((o.lv_position ?? []).filter((x) => !x.geloescht && String(x.werte.quelle ?? '').startsWith('modell|') && x.werte.art === 'normal').map((x) => x.werte.lv)).size;
  for (let i = 0; i < 40; i++) { o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte; if ((o.lv ?? []).filter((x) => !x.geloescht).length - lvVor >= n && mitPosition() >= n) break; await a.waitForTimeout(500); }
  const neu = (o.lv ?? []).filter((x) => !x.geloescht).length - lvVor, pos = (o.lv_position ?? []).filter((x) => !x.geloescht && String(x.werte.quelle ?? '').startsWith('modell|') && x.werte.art === 'normal');
  ok(neu === n && pos.length >= n, `${neu} LVs angelegt, ${pos.length} Positionen aus dem Modell`);
  { const mit = new Set(pos.map((x) => x.werte.lv)), ohne = (o.lv ?? []).filter((x) => !x.geloescht && !mit.has(x.id)).slice(-n).filter((x) => !mit.has(x.id)).map((x) => x.werte.name);
  ok(mit.size === n, `jede Position in genau einem LV ihres Leistungsbereichs – ${mit.size} von ${n}${ohne.length ? `, ohne Position: ${ohne.join(', ')}` : ''}`); }
  // Schätzpreise gleich beim Aufteilen (Entscheidung 20.12.2026)
  let o2; for (let i = 0; i < 40; i++) { o2 = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte; if ((o2.lv_position ?? []).some((x) => !x.geloescht && pos.some((p) => p.id === x.id) && x.werte.ep != null && x.werte.ep !== '')) break; await a.waitForTimeout(500); }
  const mitEp = (o2.lv_position ?? []).filter((x) => !x.geloescht && pos.some((p) => p.id === x.id) && x.werte.ep != null && x.werte.ep !== '');
  ok(mitEp.length > 0 && mitEp.filter((x) => x.werte.katalog).every((x) => !x.werte.ep_herkunft), `Schätzpreise gleich mit: ${mitEp.length} von ${pos.length} Positionen haben einen EP – mit Nummer der Baudaten den Preis dieser Position, nicht den einer ähnlichen`); }
// ↩ ins Gebäudemodell (Wunsch 05.12.2026): im LV eine andere Katalog-Position eingesetzt – der Pfeil gibt sie an die Schicht zurück
{ let o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const offen = await a.locator('.lvt-zeile[data-id]:not(.titel)').first().getAttribute('data-id');
  const pz = o.lv_position.find((x) => x.id === offen), teile = String(pz.werte.quelle).split('|'), alt = teile[teile.length - 2];
  const neu = alt.replace(/\d$/, (d) => String((Number(d) + 1) % 10));
  await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, art: 'aendern', objekt: 'lv_position', objektId: offen, werte: { katalog: neu } }] } });
  const pfeil = a.locator(`.lvt-zeile[data-id="${offen}"]`).locator('button[aria-label="Ins Gebäudemodell zurück"]');   // erscheint wie die anderen Knöpfe der Zeile beim Darüberfahren
  await a.reload(); await a.locator(`.lvt-zeile[data-id="${offen}"]`).waitFor({ timeout: 15000 });   // die Änderung kam über eine andere Verbindung
  await pfeil.waitFor({ state: 'attached', timeout: 10000 });
  ok(/→/.test(await pfeil.getAttribute('title')), '↩ am Ende der Zeile: ' + await pfeil.getAttribute('title'));
  await pfeil.click({ force: true }); await a.waitForTimeout(800);
  o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const imModell = [...o.aufbau_schicht, ...o.aufbau].filter((x) => !x.geloescht && String(x.werte.teile ?? '').includes(`"${neu}"`));
  ok(imModell.length >= 1 && String(o.lv_position.find((x) => x.id === offen).werte.quelle).includes(`|${neu}|`), `↩: Position ${alt} → ${neu} in der Schicht, die Zeile bleibt verbunden`); }
await zu(a, 'Gebäudemodell');
// Raumbuch (wie bisher): Plan ohne Räume → zwei Räume aus den Wänden; „Raumbuch: Vorschläge“ gibt Boden, Wand, Decke aus dem Baukasten –
// gleiche Aufbauten = eine Zeile der Bauteile (Böden 11,88 + 11,44 m², Wände Umfang × Höhe), Rückgängig nimmt alles zurück.
// In einer eigenen Version – die gültige behält ihre Aufbauten (danach rechnet kosten.mjs damit)
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
await a.getByRole('dialog').getByLabel('Name der Version').fill('Raumbuch'); await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.locator('.versionswahl .auswahlliste-knopf', { hasText: 'Raumbuch' }).waitFor();
await a.getByRole('tab', { name: 'Räume', exact: true }).click();
{ const [w] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: /IFC einlesen/ }).click()]); await w.setFiles(`${I}/raeume.ifc`); }
await planFragen(a); await a.getByRole('dialog').getByText(/Das würde sich ändern/).waitFor();
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText('„raeume.ifc“ ist ins Gebäudemodell übernommen.').waitFor();
await a.getByRole('tab', { name: 'Räume', exact: true }).click();
await a.locator(Z, { hasText: 'EG.02' }).waitFor();
await a.getByRole('button', { name: 'Raumbuch: Vorschläge' }).click();
await a.getByText(/Raumbuch: Vorschläge für 2 Räume übernommen/).waitFor();
await a.getByRole('tab', { name: 'Bauteile', exact: true }).click();
const boeden = a.locator(Z, { hasText: 'Böden: ' }), waende = a.locator(Z, { hasText: 'Wände: ' }), decken = a.locator(Z, { hasText: 'Decken: ' });
await decken.waitFor({ timeout: 10000 });
ok(await boeden.count() === 1 && /23,32/.test(await boeden.innerText()) && /EG\.01, EG\.02/.test(await boeden.innerText()), 'Raumbuch: eine Zeile Böden für beide Räume – ' + (await boeden.innerText()).replace(/\s+/g, ' '));
ok(/7[23],\d/.test(await waende.innerText()) && /23,32/.test(await decken.innerText()), 'Wände Umfang × Höhe, Decken wie Böden – ' + (await waende.innerText()).replace(/\s+/g, ' '));
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Zurück' }).click();
await decken.waitFor({ state: 'detached', timeout: 10000 });
ok(await boeden.count() === 0 && await waende.count() === 0, 'Rückgängig nimmt das Raumbuch samt den Bauteilen zurück');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
