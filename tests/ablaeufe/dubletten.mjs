// Dubletten-Schutz (Punkt 44, 02.12.2026): gleicher Inhalt wird nicht zweimal abgelegt – nur ein Verweis, eine zweite Kopie nur
// ausdrücklich; der Abgleich des Projektordners findet Doppeltes (Aufräumliste), folgt Umbenanntem am Inhalt und meldet am
// Portal vorbei Geändertes. Test-Dateiserver wie projektordner.mjs. Läuft nach f2.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 860 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const pr = S.projekt.find((p) => /Musterprojekt/.test(p.werte.name));
// 1) Ablegen über das Bauportal (Testserver: im Speicher des Bauportals): zweimal derselbe Inhalt
const pdf = fs.readFileSync(new URL('../daten/anlage_i_2.pdf', import.meta.url));
const vorschau = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64').toString('base64');
const ablegen = (name, zweite = '') => a.request.post(B + '/api/dokument/ablegen', { data: { id: crypto.randomUUID(), projekt: pr.id, art: 'Prüfung', name, unterordner: 'Eingang', inhalt: pdf.toString('base64'), vorschau, zweite_kopie: zweite } }).then((r) => r.json());
const r1 = await ablegen('erste.pdf'), r2 = await ablegen('zweite.pdf'), r3 = await ablegen('dritte.pdf', 'ja');
ok(!r1.schon && r2.schon && r2.pfad === r1.pfad, `zweites Ablegen mit gleichem Inhalt: nur Verweis auf „${r1.pfad}“`);
ok(!r3.schon && r3.pfad !== r1.pfad, 'mit „zweite Kopie“ ausdrücklich: eine zweite Datei');
const summe = (await import('node:crypto')).createHash('sha256').update(pdf).digest('hex');
const schon = await (await a.request.get(`${B}/api/datei/schon?projekt=${pr.id}&summe=${summe}`)).json();
ok(schon.pfad === r1.pfad, 'Abfrage mit der Prüfsumme findet die vorhandene Datei');
// im Fenster „Ablegen“: Hinweis und Schalter (aus)
await a.goto(B + '/?app=dateien&ansicht=dokumente'); await a.waitForTimeout(1200);
await a.evaluate(async (b64) => {
  const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'noch-einmal.pdf', { type: 'application/pdf' }));
  for (const t of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
}, pdf.toString('base64'));
const d = a.getByRole('dialog', { name: /^Ablegen/ }); await d.waitFor({ timeout: 30000 });
{ const k = d.locator('.feld').filter({ has: a.locator('label', { hasText: /^Projekt$/ }) }).locator('.auswahlliste-knopf').first(); if (!/Musterprojekt/.test(await k.innerText())) { await k.click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); } }
await d.locator('.dok-schon').waitFor({ timeout: 15000 }).catch(async () => { await a.screenshot({ path: '/tmp/pruef/dub-fenster.png' }); });
ok(/liegt schon im Projekt/.test(await d.locator('.dok-schon').innerText()) && !(await d.getByLabel('trotzdem eine zweite Kopie ablegen').isChecked()), 'Fenster: „liegt schon im Projekt“, zweite Kopie aus');
await d.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
{ const v = a.getByRole('dialog').filter({ hasText: 'verwerfen' }); if (await v.count()) await v.getByRole('button', { name: /Verwerfen/ }).click(); }
// Doppelklick auf ein abgelegtes Dokument zeigt das Original (15.12.2026 – vorher dasselbe Kartenfenster); „Original liegt“ nur lesbar
if (await a.locator('.projektwahl-knopf').innerText().then((x) => !/Musterprojekt/.test(x))) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click(); await a.waitForTimeout(1000); }
{ const zeile = a.locator('.tabelle tbody tr').filter({ hasText: 'erste.pdf' }).first();
  if (await zeile.count()) { await zeile.dblclick(); await a.waitForTimeout(800);
    ok(await a.locator('.ansehen, .pdf-ansicht, iframe[src*="/api/dokument/original/"]').count() > 0 && await a.locator('.fenster').filter({ hasText: 'Original liegt' }).count() === 0, 'Dokument: Doppelklick zeigt das Original');
    await a.keyboard.press('Escape'); await a.waitForTimeout(300);
    await zeile.click(); await a.waitForTimeout(300);
    ok(await a.locator('.platz-rechts .feld').filter({ hasText: 'Original liegt' }).locator('button:not([disabled]), input:not([disabled])').count() === 0, 'Dokument: „Original liegt“ lässt sich nicht umschalten');
  } else { await a.screenshot({ path: '/tmp/pruef/dok-liste.png' }); ok(false, 'Dokument erste.pdf in der Liste: ' + (await a.locator('.tabelle tbody tr').allInnerTexts()).slice(0, 3).join(' | ')); } }
// 2) Abgleich des Projektordners (Test-Dateiserver, nur lesen)
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } }]);
await a.request.post(B + '/api/ablage/kennwort', { data: { kennwort: 'geheim-geheim' } });
const ordner = `Prüf-Dubletten-${Date.now()}`, wurzel = `${SMB}/${ordner}`;
fs.mkdirSync(`${wurzel}/Pläne`, { recursive: true }); fs.mkdirSync(`${wurzel}/Alt`, { recursive: true });
fs.writeFileSync(`${wurzel}/Pläne/Grundriss.pdf`, 'grundriss-inhalt-1234'); fs.writeFileSync(`${wurzel}/Alt/Grundriss Kopie.pdf`, 'grundriss-inhalt-1234');
fs.writeFileSync(`${wurzel}/Pläne/Schnitt.pdf`, 'schnitt-inhalt-ABCDEFG'); fs.writeFileSync(`${wurzel}/Notiz.txt`, 'einmalig');
await bef([{ objekt: 'projekt', art: 'aendern', objektId: pr.id, werte: { ordner } }]); await a.waitForTimeout(400);
const ab = async () => (await a.request.post(B + '/api/datei/abgleich', { data: { projekt: pr.id } })).json();
let g = await ab();
ok(g.dateien === 4 && g.gerechnet === 2, `Abgleich: 4 Dateien, gerechnet nur die 2 gleich großen (${g.dateien}/${g.gerechnet})`);
let u = await (await a.request.get(`${B}/api/datei/uebersicht?projekt=${pr.id}`)).json();
ok(u.doppelt.some((x) => x.dateien.map((y) => y.pfad).sort().join('|') === 'Alt/Grundriss Kopie.pdf|Pläne/Grundriss.pdf'), 'Aufräumliste: Grundriss doppelt');
// ein Dokument zeigt auf den Schnitt (Verweis), dann wird er am Portal vorbei verschoben – der Eintrag folgt
const dok = crypto.randomUUID();
await bef([{ objekt: 'dokument', art: 'anlegen', objektId: dok, werte: { projekt: pr.id, name: 'Schnitt.pdf', art: 'Plan', eingang: '2026-12-02', ort: 'ablage', pfad: 'Pläne/Schnitt.pdf' } }]);
await ab();   // Schnitt bekommt seine Prüfsumme erst, wenn es auf seine Größe ankommt: einmal ändern, damit er gerechnet wird
fs.writeFileSync(`${wurzel}/Pläne/Schnitt.pdf`, 'schnitt-inhalt-ABCDEFX'); fs.writeFileSync(`${wurzel}/Pläne/Schnitt Größe gleich.pdf`, 'xxxxxxxxxxxxxxxxxxxxxx');
g = await ab(); fs.rmSync(`${wurzel}/Pläne/Schnitt Größe gleich.pdf`);
fs.mkdirSync(`${wurzel}/Neu`); fs.renameSync(`${wurzel}/Pläne/Schnitt.pdf`, `${wurzel}/Neu/Schnitt 2026.pdf`);
g = await ab();
ok(g.umbenannt.some((x) => x.von === 'Pläne/Schnitt.pdf' && x.nach === 'Neu/Schnitt 2026.pdf'), 'verschoben und umbenannt: am Inhalt erkannt ' + JSON.stringify(g.umbenannt));
S = await snap();
ok(S.dokument.find((x) => x.id === dok)?.werte.pfad === 'Neu/Schnitt 2026.pdf', 'der Eintrag folgt der Datei');
// am Portal vorbei geändert
fs.writeFileSync(`${wurzel}/Pläne/Grundriss.pdf`, 'grundriss-inhalt-56789');   // andere Größe: erkannt ohne auf die Änderungszeit des Dateiservers (Sekunden) zu warten
g = await ab(); u = await (await a.request.get(`${B}/api/datei/uebersicht?projekt=${pr.id}`)).json();
ok(u.geaendert.some((x) => x.pfad === 'Pläne/Grundriss.pdf') && !u.doppelt.some((x) => x.dateien.some((y) => y.pfad === 'Pläne/Grundriss.pdf')), 'geändert am Portal vorbei gemeldet, nicht mehr doppelt');
// die Ansicht
await a.goto(B + '/?app=dateien&ansicht=doppelt'); await a.locator('.platz-mitte').first().waitFor({ timeout: 30000 }); await a.waitForTimeout(800);
if (!(await a.locator('.dd').count())) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(1200); }
await a.locator('.dd .dd-zeile', { hasText: 'Grundriss.pdf' }).waitFor({ timeout: 10000 }).catch(() => undefined);
ok(/Am Portal vorbei geändert/.test(await a.locator('.dd').innerText()) && await a.locator('.dd-zeile', { hasText: 'Grundriss.pdf' }).count() === 1, 'Ansicht „Doppelte Dateien“ zeigt die Listen');
await a.locator('.dd-zeile', { hasText: 'Grundriss.pdf' }).getByRole('button', { name: 'Gesehen' }).click(); await a.waitForTimeout(500);
ok(await a.locator('.dd-zeile').count() === 0, '„Gesehen“ nimmt sie aus der Liste');
await a.screenshot({ path: '/tmp/pruef/dubletten.png' });
// Eingang (Scans) steht im Rahmen wie die übrigen Ansichten – keine Sackgasse (Fehler 10.12.2026)
await a.goto(B + '/?app=dateien&ansicht=eingang'); await a.locator('.platz-mitte').first().waitFor({ timeout: 30000 }); await a.waitForTimeout(800);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
ok(await leiste.getByRole('button', { name: 'Neu laden' }).count() === 1 && await leiste.getByRole('button', { name: /Alle neuen ablegen/ }).count() === 1, 'Eingang: Knöpfe in der Menüleiste');
await a.locator('.platz-links').getByText('Doppelte Dateien', { exact: true }).first().click(); await a.waitForTimeout(800);
ok(await a.locator('.dd').count() === 1, 'Eingang: links zurück zu einer anderen Ansicht');
fs.rmSync(wurzel, { recursive: true, force: true });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
