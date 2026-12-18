// Planversand (wie bisher, 02.12.2026): Pläne aus dem Projektordner nach der Plannummerierung, neuester Index vorn, Gewerk erkannt,
// Firmen mit passendem Gewerk vorgewählt, Versand mit den PDFs im Original über den Postausgang, Planversandliste, „versendet“ in der
// Planliste, Gewerk von Hand, Plotauftrag. Test-Dateiserver wie dubletten.mjs. Läuft nach f2.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const pr = S.projekt.find((p) => /Musterprojekt/.test(p.werte.name));
// Projektordner mit Plänen (Test-Dateiserver, nur lesen)
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } }]);
await a.request.post(B + '/api/ablage/kennwort', { data: { kennwort: 'geheim-geheim' } });
const ordner = `Prüf-Plaene-${Date.now()}`, w = `${SMB}/${ordner}`;
fs.mkdirSync(`${w}/9. Pläne/überholt`, { recursive: true }); fs.mkdirSync(`${w}/8. Fotos`, { recursive: true });
const pdf = fs.readFileSync(new URL('../daten/anlage_i_2.pdf', import.meta.url));
for (const n of ['A526 5.1.1.2 Grundriss EG.pdf', 'A526 5.1.1.2 INDEX B Grundriss EG.pdf', 'A526 5.1.1.2 INDEX B Grundriss EG.dwg', 'A526 ELT 5.1.1.3 Elektro OG.pdf', 'A526 5.1.3.1 Schnitt A-A.pdf', 'Baustelleneinrichtung.pdf'])
  fs.writeFileSync(`${w}/9. Pläne/${n}`, pdf);
fs.writeFileSync(`${w}/9. Pläne/überholt/A526 5.1.1.2 INDEX A Grundriss EG.pdf`, pdf);
fs.writeFileSync(`${w}/8. Fotos/A526 5.1.1.9 Foto als PDF.pdf`, pdf);
// eine Elektrofirma des Projekts (Beteiligte) mit E-Mail und eine Rohbaufirma
const elt = crypto.randomUUID(), roh = crypto.randomUUID(), plot = crypto.randomUUID();
await bef([{ objekt: 'projekt', art: 'aendern', objektId: pr.id, werte: { ordner } },
  { objekt: 'kontakt', art: 'anlegen', objektId: elt, werte: { name: 'Elektro Blitz GmbH', art: 'firma', gewerk: 'Elektro', email: 'info@blitz.example' } },
  { objekt: 'kontakt', art: 'anlegen', objektId: roh, werte: { name: 'Rohbau Stein KG', art: 'firma', gewerk: 'Rohbau', email: 'info@stein.example' } },
  { objekt: 'kontakt', art: 'anlegen', objektId: plot, werte: { name: 'Plotshop Essen', art: 'firma', gewerk: 'Plotdienst', email: 'auftrag@plot.example' } },
  { objekt: 'projekt_kontakt', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr.id, kontakt: elt } },
  { objekt: 'projekt_kontakt', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr.id, kontakt: roh } }]);
await a.goto(B + '/?app=dateien&ansicht=plaene'); await a.waitForTimeout(1500);
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(500);
ok(await a.getByRole('tab', { name: /^Pläne( \d+)?$/ }).getAttribute('aria-selected') === 'true', 'Pläne & Dateien → Pläne');
const mitte = a.locator('.platz-mitte');
await mitte.locator('tbody tr:not([aria-hidden])').first().waitFor({ timeout: 20000 }).catch(async () => { console.log((await mitte.innerText()).slice(0, 400)); });
const reihen = async () => (await mitte.locator('tbody tr:not([aria-hidden])').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
let R = await reihen();
ok(R.length === 4, `4 Pläne: Grundriss (neuester Index), Elektro, Schnitt, Baustelleneinrichtung – nicht aus „Fotos“ (${R.length})`);
const gr = R.find((t) => /Grundriss EG/.test(t)) ?? '';
ok(/5\.1\.1\.2/.test(gr) && /\bB\b/.test(gr), 'Grundriss mit Index B (neuester Stand)');
ok(/Elektro/.test(R.find((t) => /ELT/.test(t)) ?? ''), 'Gewerk aus der Kennung ELT: Elektro');
ok(/alle Firmen/.test(R.find((t) => /Baustelleneinrichtung/.test(t)) ?? ''), 'PDF ohne Plannummer, Gewerk aus dem Stichwort');
// Datei vom Rechner auf einen Plan ziehen (wie bisher): der Ablegen-Dialog schlägt den Ordner dieses Plans vor
await mitte.locator('tbody tr:not([aria-hidden])', { hasText: 'Schnitt' }).evaluate((tr, b64) => {
  const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'Nachtrag.pdf', { type: 'application/pdf' }));
  tr.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
  tr.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, pdf.toString('base64'));
{ const d = a.getByRole('dialog', { name: /Ablegen – Nachtrag\.pdf/ }); await d.getByLabel('Ordner im Projektordner').waitFor({ timeout: 15000 }).catch(() => {});
  ok(await d.count() === 1 && /9\. Pläne$/.test(await d.getByLabel('Ordner im Projektordner').inputValue()), 'auf den Plan gezogen: Ablegen mit dem Ordner des Plans – ' + (await d.count() ? await d.getByLabel('Ordner im Projektordner').inputValue() : 'kein Dialog'));
  if (await d.count()) { await d.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300); const j = a.getByRole('button', { name: /Verwerfen|Ja/ }); if (await j.count()) await j.first().click(); } }
// Filter im Spaltenkopf (wie in jeder Tabelle)
{ const f = mitte.getByLabel('Titel filtern'); await f.fill('grundriss'); await a.waitForTimeout(300);
  ok((await reihen()).length === 1, 'Spaltenfilter Titel „grundriss“: ein Plan');
  await f.fill(''); await a.waitForTimeout(300); ok((await reihen()).length === 4, 'Spaltenfilter leer: wieder alle'); }
// Filter-Knöpfe über der Liste (18.12.2026): Phase und Planart mit Anzahl; Spalten Phase und Planart ab Werk
{ const k = mitte.locator('.pl-knoepfe');
  ok(await k.getByRole('button', { name: /^Grundriss/ }).count() === 1 && await k.getByRole('button', { name: /^Schnitt/ }).count() === 1, 'Filter-Knöpfe: Planarten');
  await k.getByRole('button', { name: /^Schnitt/ }).click(); await a.waitForTimeout(300);
  ok((await reihen()).length === 1 && /Schnitt A-A/.test((await reihen())[0]), 'Knopf „Schnitt“: nur der Schnitt');
  await k.getByRole('button', { name: /^Schnitt/ }).click(); await a.waitForTimeout(300); ok((await reihen()).length === 4, 'noch einmal: wieder alle');
  ok(await mitte.getByRole('columnheader', { name: /^Phase/ }).count() >= 1 && await mitte.getByRole('columnheader', { name: /^Planart/ }).count() >= 1, 'Spalten Phase und Planart ab Werk'); }
// ältere Stände
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Ältere Stände' }).click(); await a.waitForTimeout(300);
R = await reihen();
ok(R.filter((t) => /Grundriss EG/.test(t)).length === 3 && R.some((t) => /älterer Stand/.test(t)), 'Ältere Stände zeigen: Index A und Ursprungsplan dazu');
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Ältere Stände' }).click(); await a.waitForTimeout(300);
// markiert (wie bisher „📌 markiert“): wer auf dem Plan skizziert hat – Spalte, Filter und Protokoll in der Karte
await bef([{ objekt: 'skizzenstrich', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr.id, ziel: 'datei:9. Pläne/A526 5.1.3.1 Schnitt A-A.pdf', anker: 'ziel:seite:1', form: 'wolke', farbe: '#1f9d55',
  punkte: '[[100,100],[300,200]]', von: (S.benutzer.find((x) => x.werte.anmeldename === 'mk')).id, zeit: new Date().toISOString() } }]);
await a.waitForTimeout(800);
ok(/📌 markiert · [0-9.]+ · Matthias/.test((await reihen()).find((t) => /Schnitt A-A/.test(t)) ?? '') && !/📌/.test((await reihen()).find((t) => /Elektro OG/.test(t)) ?? ''), 'Planliste: Schnitt „📌 markiert · Datum · Matthias“, Elektroplan nicht markiert');
// Gewerk von Hand (Karte rechts)
await mitte.locator('tbody tr', { hasText: 'Schnitt A-A' }).locator('td').nth(1).click(); await a.waitForTimeout(400);   // auf die Plannummer (die Mitte der Zeile kann das Gewerk sein)
const rechts = a.locator('.platz-rechts');
await rechts.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: 'Rohbau', exact: true }).click(); await a.waitForTimeout(500);
// Planfreigabe (08.12.2026): Prüfvermerk in der Karte – steht danach unter dem Titel in der Liste, gilt für diesen Index
await rechts.locator('.auswahlliste-knopf').nth(1).click(); await a.getByRole('option', { name: 'freigegeben mit Anmerkungen' }).click(); await a.waitForTimeout(500);
ok(/geprüft ✓\* \d\d\.\d\d\.\d{4} Matthias/.test(await mitte.locator('tbody tr', { hasText: 'Schnitt A-A' }).innerText()) && /gilt für den Ursprungsplan/.test(await rechts.innerText()), 'Prüfvermerk: in der Liste unter dem Titel, mit Tag und Person');
ok(/Rohbau/.test((await reihen()).find((t) => /Schnitt A-A/.test(t)) ?? '') && (await snap()).plan_gewerk?.some((z) => z.werte.gewerk === 'Rohbau'), 'Gewerk von Hand: Schnitt → Rohbau');
{ const t = await rechts.innerText(); ok(/Markiert[\s\S]*Matthias: \d+ Markierung(en)?, zuletzt/.test(t), 'Karte: Protokoll der Markierungen'); }
// Elektroplan anhaken → Versenden: die Elektrofirma vorgewählt, die Rohbaufirma nicht
await mitte.locator('tbody tr', { hasText: 'Elektro OG' }).locator('input[type=checkbox]').first().check(); await a.waitForTimeout(200);
ok(/1 Plan gewählt/.test(await a.locator('.pl-wahl').innerText()), 'Leiste unten: 1 Plan gewählt mit Größe');
await a.locator('.pl-wahl').getByRole('button', { name: 'Versenden …' }).click();
const d = a.getByRole('dialog', { name: /Pläne versenden/ }); await d.waitFor();
const an = d.locator('.mail-an');
ok(await an.getByLabel(/Elektro Blitz/).isChecked() && !(await an.getByLabel(/Rohbau Stein/).isChecked()), 'Elektrofirma vorgewählt (passendes Gewerk), Rohbau nicht');
const text = await d.getByLabel('Text', { exact: true }).inputValue();
ok(/A526 ELT 5\.1\.1\.3 Elektro OG\.pdf/.test(text) && !/\{planliste\}/.test(text), 'Planliste steht im Text');
await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(800);
S = await snap();
const n = S.nachricht.find((x) => x.werte.an === 'info@blitz.example' && !x.geloescht);
ok(n && /^datei\|/.test(n.werte.anhaenge) && /Elektro OG\.pdf/.test(n.werte.anhaenge), 'Nachricht im Postausgang mit dem Plan als Anhang aus dem Projektordner');
const v = (S.planversand ?? []).find((x) => x.werte.projekt === pr.id);
ok(v && v.werte.empfaenger === 'Elektro Blitz GmbH' && /Elektro OG/.test(v.werte.plaene) && v.werte.art === 'plaene', 'Planversandliste: Empfänger und Plan');
ok(/✓/.test((await reihen()).find((t) => /Elektro OG/.test(t)) ?? ''), 'Planliste: „versendet“ mit Datum und Empfänger');
// der Anhang entsteht wirklich aus der Datei im Projektordner (Versandstelle, mit den Rechten der Person)
const anh = await a.request.get(`${B}/api/ablage/datei?projekt=${pr.id}&pfad=${encodeURIComponent('9. Pläne/A526 ELT 5.1.1.3 Elektro OG.pdf')}`);
ok(anh.ok() && (await anh.body()).length === pdf.length, 'die Datei ist lesbar wie der Versand sie liest');
// Planversandliste
await a.getByRole('tab', { name: /^Planversandliste( \d+)?$/ }).click(); await a.waitForTimeout(600);
ok(/Elektro Blitz GmbH/.test(await mitte.innerText()), 'Planversandliste zeigt den Versand');
// Planübergabe (14.12.2026): statt „+ Planversand“ mit leerem Formular das Mail-Fenster – Firmen des Projekts, freie Adressen, Dateien aus dem Projekt oder vom Rechner
{ const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
  ok(await leiste.getByRole('button', { name: 'Planübergabe' }).count() === 1 && await leiste.getByRole('button', { name: /^Planversand$/ }).count() === 0, 'Planversandliste: Knopf „Planübergabe“');
  await leiste.getByRole('button', { name: 'Planübergabe' }).click(); await a.waitForTimeout(500);
  const f = a.getByRole('dialog', { name: /Planübergabe/ });
  ok(await f.count() === 1 && /Elektro Blitz/.test(await f.innerText()) && await f.getByRole('button', { name: /Projektordner/ }).count() >= 1, 'Planübergabe: Firmen des Projekts und Dateien aus dem Projektordner');
  await f.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
  { const x = a.getByRole('dialog').filter({ hasText: 'verwerfen' }); if (await x.count()) await x.getByRole('button', { name: /Verwerfen/ }).click(); } }
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await a.waitForTimeout(2500);
ok(/Planversandliste/.test(await a.locator('.druck-vorschau, .druck, [role=dialog]').first().innerText().catch(() => '')), 'Planversandliste drucken (wie bisher als PDF)');
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
{ const x = a.getByRole('dialog').filter({ hasText: 'verwerfen' }); if (await x.count()) await x.getByRole('button', { name: /Verwerfen/ }).click(); }
// Sortieren im Spaltenkopf (Wunsch 07.12.2026): auf, ab, beim dritten Klick wieder die gegebene Reihenfolge
await a.getByRole('tab', { name: /^Pläne( \d+)?$/ }).click(); await mitte.locator('tbody tr:not([aria-hidden])').first().waitFor();
{ const titel = async () => (await mitte.locator('tbody tr:not([aria-hidden])').allInnerTexts()).map((t) => t.split('\n').map((x) => x.trim()).filter(Boolean)[1] ?? '');
  const kopf = mitte.locator('thead th', { hasText: 'Titel' }).getByRole('button').first();
  const vor = await titel(); await kopf.click(); await a.waitForTimeout(300); const auf = await titel();
  await kopf.click(); await a.waitForTimeout(300); const ab = await titel(); await kopf.click(); await a.waitForTimeout(300);
  ok(vor.length > 1 && JSON.stringify(auf) === JSON.stringify([...auf].sort((x, y) => x.localeCompare(y, 'de', { numeric: true }))) && JSON.stringify(ab) === JSON.stringify([...auf].reverse()) && JSON.stringify(await titel()) === JSON.stringify(vor),
    'Planliste: Klick auf „Titel“ sortiert auf, ab und wieder wie gegeben – ' + auf.join(' | ')); }
// Plotauftrag: Plotdienst vorgewählt, Ausführung im Text
await a.getByRole('tab', { name: /^Pläne( \d+)?$/ }).click(); await mitte.locator('tbody tr:not([aria-hidden])').first().waitFor();
await mitte.locator('tbody tr', { hasText: 'Grundriss EG' }).locator('input[type=checkbox]').first().check();
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Plotauftrag …' }).click();
// erst die Ausführung als Knöpfe (wie bisher), dann die Mail
const po = a.getByRole('dialog', { name: /Plotauftrag/ }); await po.waitFor();
await po.getByLabel('Sätze').fill('2'); await po.getByRole('radio', { name: 'Schwarz-weiß' }).click(); await po.getByRole('radio', { name: 'An die Baustelle' }).click();
ok(await po.getByLabel('Adresse der Baustelle').count() === 1, 'Plotauftrag: Adresse nur bei Lieferung an die Baustelle');
await po.getByLabel('Adresse der Baustelle').fill('Musterweg 1'); await a.screenshot({ path: '/tmp/pruef/plotoptionen.png' }); await po.getByRole('button', { name: 'Weiter zur Mail' }).click(); await a.waitForTimeout(500);
const pd = a.getByRole('dialog', { name: /Plotauftrag/ }); await pd.waitFor();
ok(await pd.locator('.mail-an').getByLabel(/Plotshop Essen/).isChecked() && /Ausführung: 2 Sätze, schwarz-weiß und gefaltet\./.test(await pd.getByLabel('Text', { exact: true }).inputValue()) && /an die Baustelle \(Musterweg 1\)/.test(await pd.getByLabel('Text', { exact: true }).inputValue()), 'Plotauftrag: Plotdienst vorgewählt, gewählte Ausführung im Text');
await a.screenshot({ path: '/tmp/pruef/plotauftrag.png' });
await pd.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
{ const x = a.getByRole('dialog').filter({ hasText: 'verwerfen' }); if (await x.count()) await x.getByRole('button', { name: /Verwerfen/ }).click(); }
await a.screenshot({ path: '/tmp/pruef/plaene.png' });
// wie bisher aus der gespeicherten Liste: „Stand“ in der Leiste, „Neu einlesen“ liest jetzt (die Liste bleibt stehen)
{ ok(/Stand \d\d\.\d\d\., \d\d:\d\d/.test(await a.locator('.zaehler').first().innerText()), 'Stand der gespeicherten Liste: ' + await a.locator('.zaehler').first().innerText());
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neu einlesen' }).click(); await a.waitForTimeout(1500);
  ok(await a.locator('.platz-mitte tbody tr:not([aria-hidden])').count() >= 4, 'Neu einlesen: Liste wieder da'); }
// wie bisher in der Zeile: Datei mit Größe und Datum, Gewerk mit Grund, „noch nicht versendet“
{ const t = (await reihen()).find((x) => /Grundriss EG/.test(x)) ?? '';
  ok(/\.pdf · [0-9,]+ (KB|MB|B) · \d/.test(t) && /(erkannt|nicht erkannt|von Hand)/.test(t), 'Zeile wie bisher: Datei mit Größe und Datum, Grund des Gewerks – ' + t.replace(/\s+/g, ' ').slice(0, 160)); }
// Stand der Pläne für „Pläne nicht versendet“ (wie bisher bei jeder Einlesung gemerkt)
let PP = (await snap()).plan_projekt?.find((x) => x.werte.projekt === pr.id);
ok(PP && /Grundriss EG/.test(PP.werte.plaene) && !/Foto/.test(PP.werte.plaene), 'Stand der Pläne gemerkt (ohne den Foto-Ordner)');
// Ordnerwahl: den Foto-Ordner dazunehmen, dann wieder ab Werk
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Ordner …' }).click();
const od = a.getByRole('dialog', { name: /Ordner der Planliste/ }); await od.waitFor();
ok(!(await od.getByLabel(/8\. Fotos/).isChecked()) && await od.getByLabel(/9\. Pläne/).isChecked(), 'Ordnerwahl: ab Werk ohne Fotos');
await od.getByLabel(/8\. Fotos/).check(); await od.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(800);
ok((await reihen()).some((t) => /Foto als PDF/.test(t)), 'Ordnerwahl: Fotos dazugenommen – die PDF dort erscheint');
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Ordner …' }).click();
await a.getByRole('dialog', { name: /Ordner der Planliste/ }).getByRole('button', { name: 'Ab Werk' }).click(); await a.waitForTimeout(800);
ok(!(await reihen()).some((t) => /Foto als PDF/.test(t)), 'Ordnerwahl: ab Werk wieder ohne Fotos');
// Einstellungen: Verwaltung → Apps → Pläne & Dateien (ab Werk ausgefüllt)
await a.goto(B + '/?app=verwaltung&ansicht=app_dateien'); await a.waitForTimeout(1200);
ok(/Phasen/.test(await a.locator('.platz-mitte').innerText()) && /5 = Ausführungsplan/.test((await snap()).plan_einstellung?.[0]?.werte.phasen ?? ''), 'Einstellungen Planversand: Phasen ab Werk ausgefüllt');
{ // Aus dem Projektordner (06.12.2026): Pläne oder alle Dateien, mit Suche, mehrere anhaken
{ const lvId = crypto.randomUUID(); await bef([{ objekt: 'lv', art: 'anlegen', objektId: lvId, werte: { projekt: pr.id, nummer: '01', name: 'Fenster' } }]); }
await a.goto(B + '/?app=ava'); await a.waitForTimeout(1500);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Fenster/ }).first().click(); await a.waitForTimeout(300);
const d = a.locator('.vr-unterlagen');
await d.getByRole('button', { name: 'Aus dem Projektordner …' }).click();
{ const w = a.getByRole('dialog', { name: /Unterlagen für die Bieter:innen/ }); await w.waitFor(); await w.locator('.dw-liste li').first().waitFor({ timeout: 15000 });
  if (await w.getByRole('radio', { name: 'Pläne' }).getAttribute('aria-checked') !== 'true') await w.getByRole('radio', { name: 'Pläne' }).click();
  ok(await w.locator('.dw-liste label').count() === 4, `Planwahl: je Plan der neueste Stand (${await w.locator('.dw-liste label').count()})`);
  await w.getByLabel('Suchen').fill('schnitt'); await a.waitForTimeout(200);
  ok(await w.locator('.dw-liste label').count() === 1, 'Suche „schnitt“: ein Plan');
  await w.locator('.dw-liste label').first().click();
  await w.getByRole('radio', { name: 'Alle Dateien' }).click(); await w.getByLabel('Suchen').fill('foto'); await a.waitForTimeout(200);
  ok(await w.locator('.dw-liste label').count() === 1, 'Alle Dateien: auch außerhalb der Pläne (Fotos), Suche im Ordner');
  await w.locator('.dw-liste label').first().click();
  await w.getByRole('button', { name: '2 Dateien nehmen' }).click(); await a.waitForTimeout(1500);
  const t2 = await d.innerText();
  ok(/Schnitt A-A\.pdf/.test(t2) && /Foto als PDF\.pdf/.test(t2), 'beide Dateien stehen bei den Unterlagen'); }
}
// eingeladen zum Skizzieren auf einem Plan (18.12.2026): wer den Plan verlässt, kommt an seine Stelle in der Planliste – außer „Hier bleiben“
{ await a.keyboard.press('Escape'); await a.waitForTimeout(300);
  for (const d of await a.getByRole('dialog').all()) { const ab = d.getByRole('button', { name: 'Abbrechen' }); if (await ab.count()) await ab.first().click().catch(() => {}); }
  await a.goto(B + '/?app=post'); await a.waitForTimeout(1200);
  const ichId = (await snap()).benutzer.find((x) => x.werte.anmeldename === 'mk').id;
  const einl = async () => bef([{ objekt: 'skizze_einladung', art: 'anlegen', objektId: crypto.randomUUID(), werte: { an: ichId, von: ichId, ziel: 'datei:9. Pläne/A526 5.1.3.1 Schnitt A-A.pdf', projekt: pr.id, name: 'A526 5.1.3.1 Schnitt A-A.pdf', zeit: new Date().toISOString() } }]);
  await einl(); await a.waitForTimeout(1000);
  await a.locator('.einladung-hinweis').getByRole('button', { name: 'Mitmachen' }).click(); await a.waitForTimeout(1200);
  await a.getByRole('button', { name: 'Schließen' }).first().click(); await a.waitForTimeout(400);
  const f = a.getByRole('dialog', { name: 'Zur Planliste?' });
  ok(await f.count() === 1, 'Plan verlassen: Frage „Zur Planliste?“');
  await f.getByRole('button', { name: 'Zur Planliste' }).click(); await a.waitForTimeout(2500);
  ok(await a.getByRole('tab', { name: /^Pläne( \d+)?$/ }).getAttribute('aria-selected') === 'true' && /Schnitt A-A/.test(await a.locator('.platz-mitte tbody tr.gewaehlt, .platz-mitte tbody tr[aria-selected="true"]').first().innerText().catch(() => '')), 'in der Planliste, der Plan gewählt');
  await einl(); await a.waitForTimeout(1000);
  await a.locator('.einladung-hinweis').getByRole('button', { name: 'Mitmachen' }).click(); await a.waitForTimeout(1200);
  await a.getByRole('button', { name: 'Schließen' }).first().click(); await a.waitForTimeout(400);
  await a.getByRole('dialog', { name: 'Zur Planliste?' }).getByRole('button', { name: 'Hier bleiben' }).click(); await a.waitForTimeout(400);
  ok(await a.getByRole('dialog', { name: 'Zur Planliste?' }).count() === 0, '„Hier bleiben“: kein Sprung'); }
fs.rmSync(w, { recursive: true, force: true });
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
