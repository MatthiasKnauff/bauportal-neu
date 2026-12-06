// Personal → Personalakte wie bisher: Ordner „Büro/Personal/<Name>“ mit 01 Vertrag … 07 Austritt (beim ersten Öffnen angelegt), Dokumente
// hineinziehen legt sie im gewählten Ordner ab, keine Vorschaubilder, jedes Öffnen im Einsichtsprotokoll. Läuft auf frischem Stand mit SMB-Testserver.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
const projekt = (await ruf('/api/schnappschuss')).d.objekte.projekt[0].id;
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
const ich = (await ruf('/api/schnappschuss')).d.objekte.benutzer.find((x) => x.werte.anmeldename === 'mk');
await bef({ objekt: 'personal_person', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: ich.id, taetigkeit: 'Architekt' } });
const AK = `${SMB}/Büro/Personal/${ich.werte.name}`;
rmSync(AK, { recursive: true, force: true }); rmSync(`${SMB}/Akquise/Anbau Müller`, { recursive: true, force: true });   // Stand früherer Läufe
const l = await ruf(`/api/ablage/alle?projekt=akte:${ich.id}`);
ok(l.status === 200 && existsSync(`${AK}/01 Vertrag & Nachträge`) && existsSync(`${AK}/07 Austritt`), 'erstes Öffnen legt die Ordner der Akte an');
ok((await ruf(`/api/personal/einsicht?benutzer=${ich.id}`)).d?.eintraege.some((x) => x.was === 'Akte geöffnet'), 'Öffnen steht im Einsichtsprotokoll');
writeFileSync(`${AK}/03 Lohn & Gehalt/Abrechnung.pdf`, '%PDF-1.4');
ok((await ruf(`/api/ablage/vorschau?projekt=akte:${ich.id}&pfad=${encodeURIComponent('03 Lohn & Gehalt/Abrechnung.pdf')}`)).status === 404, 'keine Vorschaubilder aus der Akte');

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
await ctx.addInitScript(() => { try { localStorage.setItem('bp.dateien.form', 'liste'); } catch { /* */ } });
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B + '/?app=personal&ansicht=personen'); await a.waitForTimeout(1500);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden|Gesehen/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
await a.locator('.platz-mitte tbody tr:not([aria-hidden])').first().click(); await a.waitForTimeout(800);
await a.getByRole('button', { name: 'Akte öffnen …' }).click(); await a.waitForTimeout(2500);
const baum = a.locator('.alle-baum');
ok(/Akte Matthias/.test(await baum.innerText()) && /01 Vertrag & Nachträge/.test(await baum.innerText()), 'Karte der Person → „Akte öffnen“: Ordnerbaum der Akte – ' + (await baum.innerText()).replace(/\s+/g, ' ').slice(0, 120));
ok(await a.getByRole('row', { name: /Abrechnung\.pdf/ }).count() === 1, 'Dokument der Akte in der Liste');
await baum.getByText('01 Vertrag & Nachträge', { exact: true }).click(); await a.waitForTimeout(400);
await a.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['%PDF-1.4 Vertrag'], 'Arbeitsvertrag.pdf', { type: 'application/pdf' }));
  for (const t of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); });
await a.waitForTimeout(2500);
ok(existsSync(`${AK}/01 Vertrag & Nachträge/Arbeitsvertrag.pdf`), 'hineingezogen: im gewählten Ordner der Akte abgelegt');
ok((await ruf(`/api/personal/einsicht?benutzer=${ich.id}`)).d?.eintraege.some((x) => /Dokument abgelegt: 01 Vertrag/.test(x.was)), 'Ablegen steht im Einsichtsprotokoll');
// Akquise (wie bisher): „Dateien öffnen …“ in der Karte → Akquise/<Name> auf dem Dateiserver, Hineinziehen legt dort ab
await bef({ objekt: 'akquise', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Anbau Müller', stand: 'anfrage', archiviert: false } });
await a.goto(B + '/?app=akquise&ansicht=akquisen'); await a.waitForTimeout(1500);
await a.locator('.platz-mitte tbody tr:not([aria-hidden])', { hasText: 'Anbau Müller' }).click(); await a.waitForTimeout(600);
await a.getByRole('button', { name: 'Dateien öffnen …' }).click(); await a.waitForTimeout(2500);
ok(existsSync(`${SMB}/Akquise/Anbau Müller`) && /Akquise\/Anbau Müller/.test(await a.locator('.alle-baum').innerText()), 'Akquise: Ordner „Akquise/Anbau Müller“ angelegt und gezeigt');
await a.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['Anfrage'], 'Anfrage.txt', { type: 'text/plain' }));
  for (const t of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); });
await a.waitForTimeout(2500);
ok(existsSync(`${SMB}/Akquise/Anbau Müller/Anfrage.txt`) && await a.getByRole('row', { name: /Anfrage\.txt/ }).count() === 1, 'Akquise: hineingezogen und gleich in der Liste');
ok((await ruf('/api/schnappschuss')).d.objekte.akquise.find((x) => x.werte.name === 'Anbau Müller')?.werte.ordner === 'Anbau Müller', 'Ordner an der Akquise festgehalten');
// nach dem Umwandeln: „Dateien ins Projekt verschieben …“ – Verschieben nach mit dem Projekt vorgewählt
{ const ob = `akq-${Date.now()}`; mkdirSync(`${SMB}/${ob}`, { recursive: true });
  const pr = (await ruf('/api/schnappschuss')).d.objekte.projekt[0].id, aq = (await ruf('/api/schnappschuss')).d.objekte.akquise.find((x) => x.werte.name === 'Anbau Müller').id;
  await bef({ objekt: 'projekt', art: 'aendern', objektId: pr, werte: { ordner: ob } }); await bef({ objekt: 'akquise', art: 'aendern', objektId: aq, werte: { projekt: pr, stand: 'zusage' } });
  await a.goto(B + '/?app=akquise&ansicht=akquisen'); await a.waitForTimeout(1500);
  await a.locator('.platz-mitte tbody tr:not([aria-hidden])', { hasText: 'Anbau Müller' }).click(); await a.waitForTimeout(600);
  await a.getByRole('button', { name: 'Dateien ins Projekt verschieben …' }).click(); await a.waitForTimeout(1200);
  const d = a.getByRole('dialog', { name: /Verschieben nach/ }); ok(await d.count() === 1, '„Verschieben nach“ mit dem Projekt');
  await d.getByRole('button', { name: 'Verschieben' }).click(); await a.waitForTimeout(2500);
  ok(existsSync(`${SMB}/${ob}/Anfrage.txt`) && !existsSync(`${SMB}/Akquise/Anbau Müller/Anfrage.txt`), 'Dateien der Akquise im Projektordner'); }
// Archivieren (wie bisher): Haken und Ordner in einem Schritt – „Akquise/_Archiv/<Ordner>“; Rückgängig holt beides zurück
{ rmSync(`${SMB}/Akquise/_Archiv/Archivtest`, { recursive: true, force: true }); mkdirSync(`${SMB}/Akquise/Archivtest`, { recursive: true }); writeFileSync(`${SMB}/Akquise/Archivtest/a.txt`, 'x');
  await bef({ objekt: 'akquise', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Archivtest', ordner: 'Archivtest', stand: 'anfrage', archiviert: false } });
  await a.goto(B + '/?app=akquise&ansicht=akquisen'); await a.waitForTimeout(1500);
  await a.locator('.platz-mitte tbody tr:not([aria-hidden])', { hasText: 'Archivtest' }).click(); await a.waitForTimeout(600);
  await a.getByRole('button', { name: 'Archivieren', exact: true }).click(); await a.waitForTimeout(2500);
  const aq = () => ruf('/api/schnappschuss').then((r) => r.d.objekte.akquise.find((x) => x.werte.name === 'Archivtest').werte.archiviert);
  ok(await aq() === true && existsSync(`${SMB}/Akquise/_Archiv/Archivtest/a.txt`) && !existsSync(`${SMB}/Akquise/Archivtest`), 'Archivieren: Haken und Ordner nach „Akquise/_Archiv“');
  await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(2500);
  ok(await aq() === false && existsSync(`${SMB}/Akquise/Archivtest/a.txt`), 'Rückgängig: wieder unter Akquisen, Ordner zurück'); }
// Einstellungen Akquise (wie bisher): eigener Ordner der Akquisen in der Ablage
{ rmSync(`${SMB}/Akquisen GK3`, { recursive: true, force: true });
  await bef({ objekt: 'akquise_einstellung', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000a7015', werte: { ordner: 'Akquisen GK3' } });
  const id = randomUUID(); await bef({ objekt: 'akquise', art: 'anlegen', objektId: id, werte: { name: 'Carport Weber', ordner: 'Carport Weber', stand: 'anfrage', archiviert: false } });
  ok((await ruf(`/api/ablage/alle?projekt=akquise:${id}`)).status === 200 && existsSync(`${SMB}/Akquisen GK3/Carport Weber`), 'Ordner der Akquisen aus den Einstellungen: „Akquisen GK3/Carport Weber“');
  rmSync(`${SMB}/Akquisen GK3`, { recursive: true, force: true }); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
