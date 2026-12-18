// Bauportal Office (wie bisher) mit einer Attrappe des Editors (statt Collabora, Port 9980): ＋ Neu legt ein Dokument an und öffnet
// es; der Editor holt die Datei über WOPI (Schlüssel), speichert über WOPI – die vorige Fassung landet unter „_Fassungen“ und lässt
// sich in der Karte zurückholen; /office (Seiten und WebSocket) läuft durch die App. Braucht frisch.sh mit OFFICE_INTERN_URL.
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import { createHash } from 'node:crypto';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };

// ---- Attrappe des Editors: Discovery, „Editor“-Seite (holt die Datei per WOPI), Speichern, WebSocket ----
const wopi = new Map();   // Sitzung → { src, token, stand }
const attrappe = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/office/hosting/discovery') {
    res.end('<wopi-discovery><net-zone><app name="writer"><action ext="docx" name="edit" urlsrc="http://office:9980/office/browser/test/cool.html?"/>'
      + '<action ext="docx" name="view" urlsrc="http://office:9980/office/browser/test/cool.html?"/></app></net-zone></wopi-discovery>');
    return;
  }
  if (u.pathname === '/office/browser/test/cool.html' && req.method === 'POST') {
    let body = ''; for await (const t of req) body += t;
    const token = new URLSearchParams(body).get('access_token'), src = u.searchParams.get('WOPISrc');
    const info = await (await fetch(`${src}?access_token=${encodeURIComponent(token)}`)).json();
    const inhalt = await (await fetch(`${src}/contents?access_token=${encodeURIComponent(token)}`)).arrayBuffer();
    const id = String(wopi.size + 1); wopi.set(id, { src, token, stand: info.LastModifiedTime });
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<p id="name">${info.BaseFileName}</p><p id="groesse">${inhalt.byteLength}</p><p id="schreiben">${info.UserCanWrite}</p><p id="herkunft">${info.PostMessageOrigin}</p>
      <script>parent.postMessage(JSON.stringify({ MessageId: 'App_LoadingStatus', Values: { Status: 'Frame_Ready' } }), '${info.PostMessageOrigin}');
        addEventListener('message', (e) => { const m = JSON.parse(e.data); document.getElementById('host').textContent += m.MessageId + ' ';
          if (m.MessageId === 'Action_Save') parent.postMessage(JSON.stringify({ MessageId: 'Action_Save_Resp', Values: { success: true } }), '${info.PostMessageOrigin}'); });</script><p id="host"></p>
      <button id="speichern" onclick="fetch('/office/speichern?id=${id}').then(r=>r.text()).then(t=>document.getElementById('ergebnis').textContent=t)">speichern</button><p id="ergebnis"></p>`);
    return;
  }
  if (u.pathname === '/office/speichern') {
    const w = wopi.get(u.searchParams.get('id'));
    const r = await fetch(`${w.src}/contents?access_token=${encodeURIComponent(w.token)}`, { method: 'POST', headers: { 'x-wopi-override': 'PUT', 'x-cool-wopi-timestamp': w.stand }, body: 'geaendert im Editor' });
    if (r.ok) w.stand = (await r.clone().json()).LastModifiedTime;
    res.end(`gespeichert ${r.status}${r.ok ? "" : " " + await r.text()}`);
    return;
  }
  res.statusCode = 404; res.end();
});
attrappe.on('upgrade', (req, sock) => {   // WebSocket: Handschlag, dann eine Nachricht „hallo“
  const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sock.write(Buffer.from([0x81, 5, ...Buffer.from('hallo')]));
});
await new Promise((r) => attrappe.listen(9980, '127.0.0.1', r));

const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
fs.rmSync(`${SMB}/2026-01 Office`, { recursive: true, force: true }); fs.mkdirSync(`${SMB}/2026-01 Office/Schriftverkehr`, { recursive: true });
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } },
  { objekt: 'projekt', art: 'aendern', objektId: p, werte: { ordner: '2026-01 Office' } }]);
await a.request.post(B + '/api/ablage/kennwort', { data: { kennwort: 'geheim-geheim' } });
await a.waitForTimeout(600);
// Briefbogen des Büros (Verwaltung → Büro): „Kopfbogen“ und „Geschäftsbrief“ (DIN 5008) zum Laden in der Verwaltung – unter „Neue Datei“
// nicht noch einmal als Vorlage (08.12.2026: dort stehen Brief, Protokoll … mit Briefpapier bzw. für vorgedrucktes Papier)
const bogen = (() => {   // kleiner Briefbogen als PDF
  const strom = 'BT /F1 20 Tf 1 0 0 1 430 790 Tm (Pruefbuero) Tj ET', t = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let x = '%PDF-1.4\n'; const st = []; t.forEach((y, i) => { st.push(x.length); x += `${i + 1} 0 obj\n${y}\nendobj\n`; });
  const xr = x.length; x += `xref\n0 ${t.length + 1}\n0000000000 65535 f \n` + st.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(x + `trailer\n<< /Size ${t.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`, 'latin1');
})();
await a.request.post(B + '/api/buero/datei/briefbogen', { headers: { 'content-type': 'application/pdf' }, data: bogen });
const vl = await (await a.request.get(B + '/api/office/vorlagen')).json();
ok(Array.isArray(vl.vorlagen) && !vl.vorlagen.some((x) => /Kopfbogen|Geschäftsbrief/.test(x.name)), 'Kopfbogen und Geschäftsbrief nicht doppelt unter den Vorlagen: ' + JSON.stringify(vl.vorlagen?.map((x) => x.name)));
const brief = Buffer.from(await (await a.request.get(B + '/api/buero/datei/geschaeftsbrief.docx')).body());
{ const { execFileSync } = await import('node:child_process'); fs.writeFileSync('/tmp/pruef/brief.docx', brief); const x = execFileSync('unzip', ['-p', '/tmp/pruef/brief.docx', 'word/document.xml']).toString();
  ok(/w:framePr[^>]*w:y="2552"/.test(x) && /\[Betreff\]/.test(x) && /Mit freundlichen Grüßen/.test(x) && /Datum:/.test(x), 'Geschäftsbrief nach DIN 5008: Anschriftfeld ab 45 mm, Informationsblock, Betreff, Gruß'); }

// Vorlagen im Stil des Büros (Wunsch 07.12.2026): Protokoll auf dem Briefbogen bzw. nur mit seinen Rändern, Tabelle und Präsentation
{ const { execFileSync } = await import('node:child_process');
  const neu = async (buero, papier, name) => (await (await a.request.post(B + '/api/office/neu', { data: { projekt: p, ordner: 'Schriftverkehr', buero, papier, name } })).json()).pfad;
  const xml = (pfad, teil) => { fs.writeFileSync('/tmp/pruef/bd.zip', fs.readFileSync(`${SMB}/2026-01 Office/${pfad}`)); return execFileSync('unzip', ['-p', '/tmp/pruef/bd.zip', teil]).toString(); };
  const p1 = await neu('protokoll', 'briefbogen', 'Protokoll 1'), p2 = await neu('protokoll', 'raender', 'Protokoll 2');
  const d1 = xml(p1, 'word/document.xml'), d2 = xml(p2, 'word/document.xml');
  ok(/Protokoll/.test(d1) && /Musterprojekt/.test(d1) && !/\{projekt\.name\}/.test(d1) && /headerReference/.test(d1), 'Protokoll auf dem Briefbogen, Projekt eingesetzt');
  ok(!/headerReference/.test(d2) && /w:pgMar w:top="2552"/.test(d2), 'Protokoll für Druck auf Briefpapier: ohne Bild, mit den Rändern des Briefbogens');
  ok(/Aktenvermerk/.test(xml(await neu('aktennotiz', 'briefbogen', 'Notiz'), 'word/document.xml')), 'Aktenvermerk');
  // vervollständigt 19.12.2026 (Entscheidung 07.12.): Bürokopf ohne Briefbogen, Brief Form A, Gutachten, Kurzmitteilung, Telefonnotiz, Excel-Vorlagen
  const k = await neu('brief_a', 'kopf', 'Brief A'), dk = xml(k, 'word/document.xml'), kk = xml(k, 'word/bkopf2.xml');
  ok(/footerReference/.test(dk) && /w:pgMar w:top="1531"/.test(dk) && /NUMPAGES/.test(kk) && !/behindDoc/.test(dk), 'Bürokopf: Kopf und Fuß aus den Bürodaten, Folgeseiten „Seite x von y“, Form A oben 27 mm');
  const pn = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt.find((x) => x.id === p).werte.name;
  ok(dk.includes(`Bauvorhaben ${pn}`), 'Brief im Projekt: Betreff mit dem Bauvorhaben');
  for (const [id, t, teil] of [['gutachten', 'Ergebnis und Empfehlung', 'word/document.xml'], ['kurzmitteilung', 'zur Stellungnahme', 'word/document.xml'], ['telefonnotiz', 'bittet um Rückruf', 'word/document.xml'],
    ['flaechen', 'Nutzung (DIN 277)', 'xl/*.xml'], ['aufmass', 'Regiebericht', 'xl/*.xml'], ['kosten', 'Kostenberechnung', 'xl/*.xml']])
    ok(xml(await neu(id, 'kopf', `Probe ${id}`), teil).includes(t), `Vorlage ${id}`);
  const kopfzeile = xml(await neu('tabelle', 'briefbogen', 'Kosten'), 'xl/*.xml');
  ok(/Bezeichnung/.test(kopfzeile) && kopfzeile.includes(pn) && !/\{heute\}/.test(kopfzeile) && !/\{projekt\.name\}/.test(kopfzeile), 'Tabelle im Bürostil – Platzhalter auch in Kopf- und Fußzeile eingesetzt');
  ok(/Titel der Präsentation/.test(xml(await neu('praesentation', 'briefbogen', 'Vortrag'), 'ppt/slides/slide1.xml')), 'Präsentation im Bürostil'); }

// Platzhalter in Vorlagen (Wunsch 01.12.2026): {projekt.name}, {heute}, {ich} – auch über mehrere Läufe verteilt („{pro“ „jekt.name}“)
{ const { execFileSync } = await import('node:child_process');
  fs.mkdirSync(`${SMB}/Büro/Vorlagen`, { recursive: true });
  execFileSync('python3', ['-I', '-c', `
import sys, docx
d = docx.Document(); p = d.add_paragraph(); p.add_run('Projekt: {pro'); p.add_run('jekt.name}').bold = True; p.add_run(' · {ich} · {heute}')
d.save(sys.argv[1])`, `${SMB}/Büro/Vorlagen/Mit Platzhaltern.docx`]);
  const nv = await (await a.request.post(B + '/api/office/neu', { data: { projekt: p, ordner: 'Schriftverkehr', vorlage: 'Mit Platzhaltern.docx', name: 'Aus Vorlage' } })).json();
  fs.copyFileSync(`${SMB}/2026-01 Office/Schriftverkehr/Aus Vorlage.docx`, '/tmp/pruef/ph.docx');
  const t = execFileSync('python3', ['-I', '-c', 'import sys, docx; print(docx.Document(sys.argv[1]).paragraphs[0].text)', '/tmp/pruef/ph.docx']).toString().trim();
  const pn = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt.find((x) => x.id === p).werte.name;
  ok(nv.pfad && t.startsWith(`Projekt: ${pn} · Matthias · `) && /\d\d\.\d\d\.\d{4}$/.test(t), 'Platzhalter eingesetzt: ' + t);
  const ph = await (await a.request.get(B + '/api/office/platzhalter')).json();
  ok(ph.projekt.some((x) => x.name === 'projekt.name') && ph.allgemein.some((x) => x.name === 'heute'), 'Verwaltung → Apps → Office: Liste der Platzhalter'); }

// PDF-Vorlagen (Entscheidung 09.12.2026): Formularfelder mit Platzhalter-Namen werden gefüllt, andere bleiben leer
{ const { execFileSync } = await import('node:child_process');
  execFileSync('python3', ['-I', '-c', `
import sys
from reportlab.pdfgen import canvas
c = canvas.Canvas(sys.argv[1]); c.drawString(50, 800, 'Formular')
for i, n in enumerate(['projekt.name', '{ich}', 'frei']): c.acroForm.textfield(name=n, x=50, y=700 - i * 40, width=300, height=20)
c.save()`, `${SMB}/Büro/Vorlagen/Formular.pdf`]);
  const vl2 = await (await a.request.get(B + '/api/office/vorlagen')).json();
  ok(vl2.vorlagen.some((x) => x.name === 'Formular.pdf' && x.art === 'PDF-Formular'), 'PDF-Formular unter den Vorlagen');
  const nv = await (await a.request.post(B + '/api/office/neu', { data: { projekt: p, ordner: 'Schriftverkehr', vorlage: 'Formular.pdf', name: 'Aus Formular' } })).json();
  const werte = JSON.parse(execFileSync('python3', ['-I', '-c', 'import sys, json; from pypdf import PdfReader; print(json.dumps({k: str(v.get("/V") or "") for k, v in (PdfReader(sys.argv[1]).get_fields() or {}).items()}))', `${SMB}/2026-01 Office/Schriftverkehr/Aus Formular.pdf`]).toString());
  const pn = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt.find((x) => x.id === p).werte.name;
  ok(/\.pdf$/.test(nv.pfad ?? '') && werte['projekt.name'] === pn && werte['{ich}'] === 'Matthias' && werte.frei === '', 'PDF-Formular gefüllt: ' + JSON.stringify(werte)); }

// WebSocket durch die App
const ws = await a.evaluate(() => new Promise((fertig) => { const s = new WebSocket(`ws://${location.host}/office/cool/ws`); s.onmessage = (e) => fertig(e.data); s.onerror = () => fertig('Fehler'); setTimeout(() => fertig('keine Antwort'), 5000); }));
ok(ws === 'hallo', `WebSocket /office geht durch die App zum Editor (${ws})`);

await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Pläne und Dateien$/ }) }).click();
// „Dateien“ (Ordner und Alle Dateien zusammengelegt, 18.12.2026): Ordner links wählen, „Neu → Datei“ legt dort an
await a.locator('.alle-baum').getByText('Schriftverkehr').first().click(); await a.waitForTimeout(400);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Datei', exact: true }).click();
const d = a.getByRole('dialog', { name: 'Neue Datei' });
ok(await d.getByRole('button', { name: 'Protokoll' }).count() === 3 && await d.getByRole('button', { name: 'Präsentation im Bürostil' }).count() === 1 && await d.getByRole('button', { name: 'Kosten DIN 276' }).count() === 1, 'Neue Datei: Word-Vorlagen mit Briefbogen, für vorgedrucktes Papier und mit Bürokopf, dazu die Excel-Vorlagen und die Präsentation');
await d.locator('details.office-spick summary').click(); await a.waitForTimeout(800);
{ const t = await d.locator('.office-platzhalter').innerText(); ok(/\{[a-z]+[.a-z]*\}/.test(t), 'Spickzettel der Platzhalter im Neu-Dialog: ' + t.replace(/\s+/g, ' ').slice(0, 120)); }
await d.locator('details.office-spick summary').click();
await d.getByRole('button', { name: 'Protokoll' }).nth(1).click();
ok(await d.getByRole('button', { name: 'Protokoll' }).nth(1).evaluate((e) => e.classList.contains('an')) && !(await d.getByRole('button', { name: 'Protokoll' }).first().evaluate((e) => e.classList.contains('an'))) && await d.getByLabel('Briefpapier hinterlegen').count() === 0, 'eine Wahl, kein zweiter Schalter');
await d.getByRole('button', { name: 'Dokument', exact: true }).click();
await d.getByLabel(/^Name/).fill('Brief an Bauherrn');
await d.getByRole('button', { name: 'Anlegen' }).click();
const ed = a.locator('.office-fenster');
await ed.waitFor();
const rahmen = a.frameLocator('.office-fenster iframe');
// Klick an die sichtbare Stelle im Office (ab Werk auf 90 % verkleinert): Playwright rechnet die Lage im verkleinerten Rahmen falsch, der Browser nicht
const klickImOffice = async (sel) => { const f = await a.locator('.office-fenster iframe').boundingBox(), z = Number(await a.locator('.office-fenster iframe').evaluate((x) => getComputedStyle(x).zoom));
  const r = await rahmen.locator(sel).evaluate((e) => { const q = e.getBoundingClientRect(); return { x: q.x + q.width / 2, y: q.y + q.height / 2 }; }); await a.mouse.click(f.x + r.x * z, f.y + r.y * z); };
await rahmen.locator('#name').waitFor();
ok(await rahmen.locator('#name').innerText() === 'Brief an Bauherrn.docx' && Number(await rahmen.locator('#groesse').innerText()) > 500, 'neues Dokument angelegt und im Editor geöffnet (WOPI: Angaben und Inhalt)');
ok(await rahmen.locator('#schreiben').innerText() === 'true' && /speichert von selbst/.test(await ed.innerText()), 'darf schreiben');
ok(fs.existsSync(`${SMB}/2026-01 Office/Schriftverkehr/Brief an Bauherrn.docx`), 'Datei liegt im Ordner auf dem Dateiserver');
{ const z = () => a.locator('.office-fenster iframe').evaluate((f) => getComputedStyle(f).zoom);
  ok(await z() === '0.9' && await ed.getByRole('button', { name: 'Größe 90 %' }).count() === 1, 'Office-Oberfläche ab Werk 90 % (wie Browser-Zoom)');
  await ed.getByRole('button', { name: 'Größe 90 %' }).click(); ok(await z() === '1', 'umschaltbar auf 100 %');
  await ed.getByRole('button', { name: 'Größe 100 %' }).click(); }
await klickImOffice('#speichern');
await rahmen.getByText('gespeichert 200').waitFor();
ok(fs.readFileSync(`${SMB}/2026-01 Office/Schriftverkehr/Brief an Bauherrn.docx`, 'utf8') === 'geaendert im Editor', 'Speichern aus dem Editor schreibt die Datei');
const fass = fs.readdirSync(`${SMB}/2026-01 Office/Schriftverkehr/_Fassungen/Brief an Bauherrn`);
ok(fass.length === 1 && / Matthias\.docx$/.test(fass[0]), 'vorige Fassung unter _Fassungen: ' + fass.join(', '));
await klickImOffice('#speichern');
await rahmen.getByText('gespeichert 200').waitFor();
ok(fs.readdirSync(`${SMB}/2026-01 Office/Schriftverkehr/_Fassungen/Brief an Bauherrn`).length === 1, 'zweites Speichern derselben Sitzung: keine weitere Fassung');
// falscher Schlüssel: abgelehnt
const fremd = await a.request.get(`${B}/wopi/files/${Buffer.from(`${p}\nSchriftverkehr/Brief an Bauherrn.docx`).toString('base64url')}?access_token=abc.def`);
ok(fremd.status() === 401, 'WOPI ohne gültigen Schlüssel: abgelehnt');
ok(await rahmen.locator('#herkunft').innerText() === B, 'der Editor erfährt die Adresse der Seite (PostMessageOrigin) – nur dorthin meldet er sich');
await rahmen.getByText('Host_PostmessageReady').waitFor();
await ed.getByRole('button', { name: '✕ Schließen' }).click();
await ed.waitFor({ state: 'detached' });
ok(true, 'Schließen: der Editor speichert, antwortet – das Fenster geht zu (ohne Wartezeit)');
// Karte: Bearbeiten und Fassung zurückholen
await a.getByText('Brief an Bauherrn.docx').first().click();
const karte = a.locator('.platz-rechts');
await karte.getByRole('button', { name: 'Bearbeiten' }).waitFor();
await karte.getByText('Frühere Fassungen').waitFor();
await karte.getByRole('button', { name: 'zurückholen' }).first().click();
await a.getByText(/zurückgeholt/).waitFor();
ok(fs.readFileSync(`${SMB}/2026-01 Office/Schriftverkehr/Brief an Bauherrn.docx`).length > 500, 'Fassung zurückgeholt (wieder das leere Dokument)');
ok(fs.readdirSync(`${SMB}/2026-01 Office/Schriftverkehr/_Fassungen/Brief an Bauherrn`).some((n) => /vor Zurückholen/.test(n)), 'der Stand davor ist selbst eine Fassung');
// „Neue Datei …“ unter Abgelegte Dokumente (16.12.2026): Ordner im Fenster wählen, danach als Dokument in der Liste und im Office geöffnet
await a.goto(B + '/?app=dateien&ansicht=dokumente'); await a.waitForTimeout(1500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neue Datei …' }).click();
{ const d2 = a.getByRole('dialog', { name: 'Neue Datei' }); await d2.waitFor();
  await d2.getByLabel('Ordner im Projektordner').fill('Schriftverkehr');
  await d2.getByRole('button', { name: 'Dokument', exact: true }).click(); await d2.getByLabel(/^Name/).fill('Aktennotiz Test');
  await d2.getByRole('button', { name: 'Anlegen' }).click(); await a.locator('.office-fenster').waitFor(); await a.waitForTimeout(800);
  const dk = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.dokument.find((x) => !x.geloescht && x.werte.pfad === 'Schriftverkehr/Aktennotiz Test.docx');
  ok(!!dk && dk.werte.ort === 'ablage' && fs.existsSync(`${SMB}/2026-01 Office/Schriftverkehr/Aktennotiz Test.docx`), 'Abgelegte Dokumente: „Neue Datei …“ im gewählten Ordner, als Dokument in der Liste, im Office geöffnet'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close(); attrappe.close();
