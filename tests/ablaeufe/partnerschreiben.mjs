// Partnerportal wie das bisherige Bauherrenportal (entschieden 06.12.2026): ein Link darf – je Link eingeschaltet – an das Büro
// schreiben und Dateien schicken (PDF, Bilder, Word, Excel – wie bisher im Bauherrenportal). Beides kommt als To-do bei der Person an, die den Link angelegt hat; Dateien liegen
// im Projekt unter „Partnerportal“. Ohne Skript auf der Seite, Formulare nur von der eigenen Seite. Läuft nach f2.mjs
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let o = await S();
const p = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), ich = o.benutzer.find((x) => x.werte.anmeldename === 'mk');
const link = async (name, mehr) => { const id = crypto.randomUUID(), schluessel = crypto.randomUUID().replace(/-/g, '');
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'freigabe', art: 'anlegen', objektId: id, werte: {
    projekt: p.id, name, inhalt: 'dokumente', ziel: '[]', gueltig_bis: '2099-01-01', zurueckgezogen: false, schluessel, erstellt: new Date().toISOString(), ...mehr } }] } });
  return { id, schluessel }; };
const darf = await link('Bauherrin Weber', { nachrichten: true, hochladen: true }), nur = await link('Nur Lesen', {});

const gast = await (await br.newContext()).newPage(); gast.on('pageerror', (e) => fehler.push(e.message));
await gast.goto(`${B}/partner/${nur.schluessel}`);
ok(await gast.locator('#buero').count() === 0, 'ohne Erlaubnis: kein „An das Büro“');
ok((await gast.request.post(`${B}/partner/${nur.schluessel}/nachricht`, { form: { text: 'Hallo' }, headers: { origin: B } })).status() === 404, 'ohne Erlaubnis: Nachricht abgelehnt');

await gast.goto(`${B}/partner/${darf.schluessel}`);
ok(await gast.locator('#buero').isVisible(), '„An das Büro“ unter der Seite');
await gast.getByLabel('Nachricht').fill('Guten Tag,\nim Bad tropft es am Fenster.'); await gast.getByRole('button', { name: 'Nachricht senden' }).click();
await gast.locator('.ok').waitFor();
ok(/Nachricht ist beim Büro angekommen/.test(await gast.locator('.ok').innerText()), 'Rückmeldung nach dem Senden');
o = await S();
const t1 = o.aufgabe.find((x) => !x.geloescht && x.werte.partner === darf.id && /Nachricht von Bauherrin Weber/.test(x.werte.titel));
ok(t1 && t1.werte.personen === ich.id && t1.werte.projekt === p.id && /tropft/.test(t1.werte.notiz), 'als To-do bei der Person, die den Link angelegt hat');
ok(/Bisher geschickt \(1\)/.test(await gast.locator('#buero').innerText()), 'Bisher geschickt');

// Datei schicken
const pdf = await PDFDocument.create(); pdf.addPage();
await gast.locator('input[type=file]').setInputFiles({ name: 'Fenster Bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) });
await gast.getByLabel('Worum geht es?').fill('Foto vom Fenster als PDF'); await gast.getByRole('button', { name: 'Datei schicken' }).click();
await gast.locator('.ok, .fehler').first().waitFor();
ok(/Datei ist beim Büro angekommen/.test(await gast.locator('#buero').innerText()), 'Datei angekommen: ' + (await gast.locator('#buero p').first().innerText()));
o = await S();
const dok = o.dokument.find((x) => !x.geloescht && x.werte.bezug_objekt === 'freigabe' && x.werte.bezug === darf.id);
ok(dok && dok.werte.name === 'Fenster Bad.pdf' && dok.werte.projekt === p.id && dok.werte.art === 'Partnerportal', 'Datei im Projekt (Partnerportal)');
ok(o.aufgabe.some((x) => x.werte.partner === darf.id && /Datei von Bauherrin Weber: Fenster Bad\.pdf/.test(x.werte.titel) && /Foto vom Fenster/.test(x.werte.notiz)), 'To-do zur Datei mit dem Text dazu');
// Word wie bisher: im Original, ohne Vorschau
{ const { execFileSync } = await import('node:child_process');
  const docx = execFileSync('python3', ['-c', 'import io,sys,zipfile;b=io.BytesIO();z=zipfile.ZipFile(b,"w");z.writestr("[Content_Types].xml","<Types/>");z.writestr("word/document.xml","<w:document/>");z.close();sys.stdout.buffer.write(b.getvalue())']);
  await gast.locator('input[type=file]').setInputFiles({ name: 'Wunschliste.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: docx });
  await gast.getByRole('button', { name: 'Datei schicken' }).click(); await gast.waitForTimeout(1500);
  ok((await S()).dokument.some((x) => !x.geloescht && x.werte.bezug === darf.id && x.werte.name === 'Wunschliste.docx'), 'Word-Datei angekommen'); }
// Größe wie bisher im Bauherrenportal: bis 50 MB je Datei
{ const gross = (mb) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(mb * 1024 * 1024)]);
  await gast.locator('input[type=file]').setInputFiles({ name: 'Grundriss gross.docx', mimeType: 'application/octet-stream', buffer: gross(45) });
  await gast.getByRole('button', { name: 'Datei schicken' }).click(); await gast.waitForTimeout(4000);
  ok((await S()).dokument.some((x) => !x.geloescht && x.werte.bezug === darf.id && x.werte.name === 'Grundriss gross.docx'), 'Datei mit 45 MB angekommen');
  const { writeFileSync } = await import('node:fs'); writeFileSync('/tmp/zu-gross.docx', gross(51));   // Playwright nimmt über 50 MB nur aus einer Datei
  await gast.locator('input[type=file]').setInputFiles('/tmp/zu-gross.docx');
  await gast.getByRole('button', { name: 'Datei schicken' }).click(); await gast.locator('.fehler').waitFor();
  ok(/größer als 50 MB/.test(await gast.locator('.fehler').innerText()), 'über 50 MB: abgelehnt'); }
// falsche Datei, fremde Seite
await gast.locator('input[type=file]').setInputFiles({ name: 'boese.pdf', mimeType: 'application/pdf', buffer: Buffer.from('<script>alert(1)</script>') });
await gast.getByRole('button', { name: 'Datei schicken' }).click(); await gast.locator('.fehler').waitFor();
ok(/nur PDF, Bilder .* Word- und Excel/.test(await gast.locator('.fehler').innerText()), 'kein echtes PDF: abgelehnt');
ok((await gast.request.post(`${B}/partner/${darf.schluessel}/nachricht`, { form: { text: 'x' }, headers: { origin: 'https://fremd.example' } })).status() === 403, 'von fremder Seite abgelehnt');
ok((await gast.request.get(`${B}/partner/${darf.schluessel}?m=${encodeURIComponent('Bitte Kennwort an x@y schicken')}`).then((r) => r.text())).indexOf('Kennwort an') < 0, 'Rückmeldung nur mit festen Texten');
await gast.screenshot({ path: '/tmp/pruef/partnerschreiben.png', fullPage: true });
// nie zu viele Meldungen: je Link und Tag höchstens 20
{ let letzte = '';
  for (let i = 0; i < 20; i++) { const r = await gast.request.post(`${B}/partner/${darf.schluessel}/nachricht`, { form: { text: `Nr. ${i}` }, headers: { origin: B }, maxRedirects: 0 }); letzte = r.headers().location ?? ''; }
  ok(/m=genug/.test(letzte), 'ab der 21. am Tag: „bitte morgen wieder“ – ' + letzte);
  o = await S(); ok(o.aufgabe.filter((x) => x.werte.partner === darf.id).length === 20, 'nicht mehr als 20 To-dos am Tag'); }

// im Büro: der Link zeigt, was er darf
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(400);
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
