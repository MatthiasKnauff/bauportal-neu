// Projektordner nach der Projektvorlage (wie bisher): neues Projekt → Fenster „Projektordner anlegen?“ → Ordner der Vorlage mit dem
// Kürzel des Projekts, Dateien der Vorlage kopiert, Platzhalter weg; das Projekt bekommt den Ordner zugeordnet (Test-Dateiserver).
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } }]);
await a.request.post(B + '/api/ablage/kennwort', { data: { kennwort: 'geheim-geheim' } });
// die Vorlage auf dem Dateiserver (wie im Büro: „A0 Projektvorlage LEER“)
fs.rmSync(`${SMB}/A0 Projektvorlage LEER`, { recursive: true, force: true }); fs.rmSync(`${SMB}/A490 Wohnhaus Kray`, { recursive: true, force: true });
for (const o of ['A780 Testprojekt', 'A790 Schiefes Projekt', 'A790 Gerades Projekt', 'Testprojekt Meier']) fs.rmSync(`${SMB}/${o}`, { recursive: true, force: true });   // aus einem früheren Lauf
for (const d of ['A000 1. Planung/A000 Gewerk 1', 'A000 4. Durchführung/A000 Rechnungsprüfung', 'A000 Fotos']) fs.mkdirSync(`${SMB}/A0 Projektvorlage LEER/${d}`, { recursive: true });
fs.writeFileSync(`${SMB}/A0 Projektvorlage LEER/A000 1. Planung/A000 Adressdatei.xlsx`, 'xlsx');
await a.waitForTimeout(600);

await a.locator('.projektwahl-knopf').click();
await a.getByRole('searchbox').first().fill('Wohnhaus Kray');
await a.getByRole('button', { name: '＋ Neues Projekt' }).click();
const neu = a.getByRole('dialog');
await neu.getByLabel('Projektnummer').fill('A490');
await neu.getByRole('button', { name: 'Anlegen' }).click();
const f = a.getByRole('dialog', { name: 'Projektordner anlegen?' });
await f.waitFor();
const text = await f.innerText();
ok(/noch keinen Projektordner/.test(text) && (await f.getByLabel('Name des Projektordners').inputValue()) === 'A490 Wohnhaus Kray' && /Vorlage: A0 Projektvorlage LEER/.test(text), 'nach „Anlegen“: Fenster mit Ort und Vorlage');
ok((await f.getByLabel('Kürzel für Ordner und Dateien').inputValue()) === 'A490', 'Kürzel aus der Projektnummer vorgeschlagen');
ok(/4 Ordner der Vorlage/.test(text), 'Ordner der Vorlage gezählt (ohne Platzhalter „Gewerk 1“)');
await f.getByRole('button', { name: 'Anlegen' }).click();
await a.getByText(/Projektordner angelegt – 4 Ordner, 1 Datei aus der Vorlage/).waitFor();
const da = (p) => fs.existsSync(`${SMB}/A490 Wohnhaus Kray/${p}`);
ok(da('A490 1. Planung') && da('A490 4. Durchführung/A490 Rechnungsprüfung') && da('A490 Fotos') && !da('A490 1. Planung/A490 Gewerk 1'), 'Ordner mit dem Kürzel des Projekts, Platzhalter weg');
ok(fs.readFileSync(`${SMB}/A490 Wohnhaus Kray/A490 1. Planung/A490 Adressdatei.xlsx`, 'utf8') === 'xlsx', 'Datei der Vorlage kopiert und umbenannt');
await a.waitForTimeout(800);
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(S.projekt.find((x) => x.werte.nummer === 'A490')?.werte.ordner === 'A490 Wohnhaus Kray', 'dem Projekt zugeordnet');
// noch ein Projekt mit demselben Kürzel-Ordner: nichts anlegen, nur zuordnen
await a.locator('.projektwahl-knopf').click();
await a.getByRole('searchbox').first().fill('Kray zweit');
await a.getByRole('button', { name: '＋ Neues Projekt' }).click();
await a.getByRole('dialog').getByLabel('Projektnummer').fill('A490');
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.getByText(/Den Projektordner „A490 Wohnhaus Kray“ gibt es schon – er ist jetzt zugeordnet/).waitFor();
ok(!(await a.getByRole('dialog', { name: 'Projektordner anlegen?' }).count()), 'vorhandener Ordner mit Unterordnern: keine Frage, nur zugeordnet');
// abweichend vom Vorschlag (08.12.2026): anderer Name/Ort im Fenster → dort angelegt und zugeordnet
fs.rmSync(`${SMB}/Sonder`, { recursive: true, force: true }); fs.mkdirSync(`${SMB}/Sonder`, { recursive: true });
await a.locator('.projektwahl-knopf').click();
await a.getByRole('searchbox').first().fill('Woanders');
await a.getByRole('button', { name: '＋ Neues Projekt' }).click();
await a.getByRole('dialog').getByLabel('Projektnummer').fill('A491');
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
const w = a.getByRole('dialog', { name: 'Projektordner anlegen?' }); await w.waitFor();
await w.getByRole('button', { name: 'ändern …' }).click();
const of = a.getByRole('dialog', { name: 'Ordner auf dem Dateiserver wählen' }); await of.waitFor();
await of.getByRole('button', { name: '▤ Sonder', exact: true }).click(); await of.getByRole('button', { name: 'Diesen Ordner nehmen' }).click();
const nameFeld = w.getByLabel('Name des Projektordners'); await nameFeld.fill('A491 Sonderweg'); await nameFeld.press('Tab');
await w.getByText('Sonder /').waitFor();
await w.getByRole('button', { name: 'Anlegen' }).click();
await a.getByText(/Projektordner angelegt/).waitFor();
ok(fs.existsSync(`${SMB}/Sonder/A491 Sonderweg/A491 Fotos`), 'anderer Ort: dort nach der Vorlage angelegt');
await a.waitForTimeout(800);
const S2 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(S2.projekt.find((x) => x.werte.nummer === 'A491')?.werte.ordner === 'Sonder/A491 Sonderweg', 'anderer Ort: dem Projekt zugeordnet');
// Projekt ohne eingetragenen Ordner (z. B. aus dem bisherigen Bauportal übernommen): der Ordner wird wie bisher an der Projektnummer erkannt
fs.mkdirSync(`${SMB}/A777 Altbau Steele/A777 Pläne`, { recursive: true }); fs.writeFileSync(`${SMB}/A777 Altbau Steele/A777 Pläne/Grundriss.pdf`, '%PDF-1.4');
fs.mkdirSync(`${SMB}/A450 Siedlung/A450.2 Haus Zwei`, { recursive: true }); fs.writeFileSync(`${SMB}/A450 Siedlung/A450.2 Haus Zwei/Lage.txt`, 'x');
const p777 = crypto.randomUUID(), p4502 = crypto.randomUUID(), p888 = crypto.randomUUID();
await bef([{ objekt: 'projekt', art: 'anlegen', objektId: p777, werte: { nummer: 'A777', name: 'Altbau Steele' } }, { objekt: 'projekt', art: 'anlegen', objektId: p4502, werte: { nummer: 'A450.2', name: 'Haus Zwei' } },
  { objekt: 'projekt', art: 'anlegen', objektId: p888, werte: { nummer: 'A888', name: 'ohne Ordner' } }]);
const liste = async (projekt, pfad = '') => (await a.request.get(`${B}/api/ablage/liste?projekt=${projekt}&pfad=${encodeURIComponent(pfad)}`)).json();
ok((await liste(p777)).eintraege?.some((x) => x.name === 'A777 Pläne'), 'ohne eingetragenen Ordner: „A777 Altbau Steele“ an der Nummer erkannt');
ok((await liste(p777, 'A777 Pläne')).eintraege?.some((x) => x.name === 'Grundriss.pdf'), '… und darin weiter');
ok((await liste(p4502)).eintraege?.some((x) => x.name === 'Lage.txt'), 'Unterprojekt A450.2 im Ordner des Hauptprojekts');
ok(/keinen Ordner, der mit der Projektnummer beginnt/.test((await liste(p888)).fehler ?? ''), 'kein passender Ordner: klare Meldung');
// 08.12.2026: Projekt ohne Projektnummer – das Kürzel steht im Namen (bis zum ersten Leerzeichen) und gilt auch für Ordner und Dateien
const p780 = crypto.randomUUID(), pOhne = crypto.randomUUID();
await bef([{ objekt: 'projekt', art: 'anlegen', objektId: p780, werte: { name: 'A780 Testprojekt' } }, { objekt: 'projekt', art: 'anlegen', objektId: pOhne, werte: { name: 'Testprojekt Meier' } }]);
const stand = async (projekt, mehr = '') => (await a.request.get(`${B}/api/ablage/projektordner?projekt=${projekt}${mehr}`)).json();
const s780 = await stand(p780);
ok(s780.pfad === 'A780 Testprojekt' && s780.kuerzel === 'A780' && s780.ordner.includes('A780 4. Durchführung/A780 Rechnungsprüfung') && !s780.ordner.some((x) => /A000/.test(x)), 'ohne Projektnummer: Kürzel aus dem Namen, in allen Ordnern ' + JSON.stringify(s780.ordner));
const sB = await stand(p780, '&kuerzel=B12');
ok(sB.kuerzel === 'B12' && sB.ordner.includes('B12 Fotos'), 'Kürzel im Fenster geändert: gilt für die Ordner');
const sO = await stand(pOhne);
ok(sO.kuerzel === '' && sO.ordner.includes('Fotos') && sO.ordner.includes('4. Durchführung/Rechnungsprüfung'), 'Name ohne Kürzel: das der Vorlage fällt weg ' + JSON.stringify(sO.ordner));
const r780 = await (await a.request.post(`${B}/api/ablage/projektordner`, { data: { projekt: p780 } })).json();
ok(fs.existsSync(`${SMB}/A780 Testprojekt/A780 1. Planung/A780 Adressdatei.xlsx`) && !fs.existsSync(`${SMB}/A780 Testprojekt/A000 Fotos`), 'angelegt: Ordner und Datei mit A780 ' + JSON.stringify(r780));
// Ordnernamen angleichen (08.12.2026): ein Projektordner, der noch „A000 …“ enthält – Vorschau, dann umbenennen; Dokumente ziehen mit
{ fs.mkdirSync(`${SMB}/A790 Schiefes Projekt/A000 1. Planung`, { recursive: true }); fs.mkdirSync(`${SMB}/A790 Schiefes Projekt/A000 Fotos`, { recursive: true }); fs.writeFileSync(`${SMB}/A790 Schiefes Projekt/A000 1. Planung/A000 Liste.txt`, 'x');
  const p790 = crypto.randomUUID(), dok = crypto.randomUUID();
  await bef([{ objekt: 'projekt', art: 'anlegen', objektId: p790, werte: { nummer: 'A790', name: 'Schiefes Projekt', ordner: 'A790 Schiefes Projekt' } },
    { objekt: 'dokument', art: 'anlegen', objektId: dok, werte: { projekt: p790, name: 'Liste', ort: 'ablage', pfad: 'A000 1. Planung/A000 Liste.txt' } }]);
  const v = await (await a.request.get(`${B}/api/ablage/ordnernamen?projekt=${p790}`)).json();
  ok(v.kuerzel === 'A790' && v.vorlagenKuerzel === 'A000' && v.umbenennen.length === 3 && v.umbenennen[0].pfad === 'A000 1. Planung/A000 Liste.txt' && !v.stamm, 'Vorschau: 3 Namen, tiefste zuerst, Stammordner passt – ' + JSON.stringify(v).slice(0, 260));
  ok(fs.existsSync(`${SMB}/A790 Schiefes Projekt/A000 Fotos`), 'die Vorschau ändert nichts');
  // im Fenster: Knopf in Pläne & Dateien
  await a.reload(); await a.waitForTimeout(1200); await a.locator('.kopf .marke').click(); await a.locator('.st-raster').waitFor();
  await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Schiefes Projekt/ }).click();
  await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Pläne und Dateien$/ }) }).click(); await a.waitForTimeout(800);
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Ordnernamen angleichen …' }).click();
  const d = a.getByRole('dialog', { name: 'Ordnernamen angleichen' }); await d.waitFor();
  ok(await d.locator('.po-name').count() === 3 && /A790 Fotos/.test(await d.innerText()) && (await d.getByLabel('Kürzel des Projekts').inputValue()) === 'A790', 'Fenster: Vorschau der drei neuen Namen, Kürzel A790');
  await a.screenshot({ path: '/tmp/pruef/ordnernamen.png' });
  await d.getByRole('button', { name: '3 umbenennen' }).click(); await a.getByText(/3 Namen angeglichen/).waitFor();
  ok(fs.existsSync(`${SMB}/A790 Schiefes Projekt/A790 1. Planung/A790 Liste.txt`) && fs.existsSync(`${SMB}/A790 Schiefes Projekt/A790 Fotos`) && !fs.existsSync(`${SMB}/A790 Schiefes Projekt/A000 Fotos`), 'auf dem Dateiserver umbenannt');
  ok(await a.locator('.platz-links, .platz-mitte').getByText('A790 Fotos').first().isVisible({ timeout: 4000 }).catch(() => false) || await a.getByText('A790 Fotos').first().waitFor({ timeout: 4000 }).then(() => true, () => false), 'Pläne und Dateien zeigt die neuen Namen ohne Neuladen');
  const S3 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
  ok(S3.dokument.find((x) => x.id === dok)?.werte.pfad === 'A790 1. Planung/A790 Liste.txt', 'das Dokument des Projekts zeigt auf den neuen Pfad');
  const v2 = await (await a.request.get(`${B}/api/ablage/ordnernamen?projekt=${p790}`)).json();
  ok(v2.umbenennen.length === 0, 'danach ist nichts mehr anzugleichen');
  // Projektname geändert: das Bauportal fragt, ob der Stammordner mitgehen soll (Vorschau, Stammordner angehakt)
  await bef([{ objekt: 'lv', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p790, nummer: '01', name: 'Rohbau' } }]); await a.waitForTimeout(500);
  await a.locator('.kopf .marke').click(); await a.locator('.st-raster').waitFor();
  await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(900);
  await a.getByRole('button', { name: /Projektdaten/ }).first().click(); const pd = a.getByRole('dialog', { name: 'Projektdaten' }); await pd.waitFor(); await a.screenshot({ path: '/tmp/pruef/pd.png' });
  const nf = pd.getByLabel(/^(Projektname|Name|Bezeichnung)/).first(); await nf.fill('Gerades Projekt'); await nf.blur(); await a.waitForTimeout(400);
  const dn = a.getByRole('dialog', { name: 'Ordnernamen angleichen' }); await dn.waitFor({ timeout: 8000 });
  ok(/Stammordner: „A790 Schiefes Projekt“ → „A790 Gerades Projekt“/.test((await dn.innerText()).replace(/\s+/g, ' ')) && await dn.locator('.haken-zeile input').first().isChecked(), 'Projektname geändert: Frage nach dem Stammordner, angehakt – ' + (await dn.innerText()).replace(/\s+/g, ' ').slice(0, 200));
  await dn.getByRole('button', { name: '1 umbenennen' }).click(); await a.getByText(/Stammordner umbenannt/).waitFor();
  await pd.getByRole('button', { name: /^(OK|Schließen|Speichern)$/ }).last().click();
  const S4 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
  ok(fs.existsSync(`${SMB}/A790 Gerades Projekt/A790 Fotos`) && !fs.existsSync(`${SMB}/A790 Schiefes Projekt`) && S4.projekt.find((x) => x.id === p790)?.werte.ordner === 'A790 Gerades Projekt', 'Stammordner umbenannt, am Projekt eingetragen'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
