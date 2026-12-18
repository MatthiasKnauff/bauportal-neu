// Pläne & Dateien → Alle Dateien wie bisher: Ordnerbaum mit Zahlen (mit Unterordnern), „mit Unterordnern / nur dieser Ordner“, Kacheln nach
// Zeit gruppiert (Diese Woche · Älter), Details mit den Angaben aus der Datei (Fotodaten, Ort, PDF-Format) und „Pfad kopieren“, „Stand“.
// Läuft auf frischem Stand mit SMB-Testserver (wie partnerdateien.mjs)
import { mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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
const ordner = `alle-${Date.now()}`;
await bef({ objekt: 'projekt', art: 'aendern', objektId: projekt, werte: { ordner } });
mkdirSync(`${SMB}/${ordner}/Fotos/Baustelle`, { recursive: true }); mkdirSync(`${SMB}/${ordner}/Pläne`, { recursive: true }); mkdirSync(`${SMB}/${ordner}/Leer`, { recursive: true });
execFileSync('python3', ['-I', '-c', `
import os, sys, time
from PIL import Image
import pypdfium2 as pdfium
o = sys.argv[1]
b = Image.new("RGB", (1200, 800), (30, 90, 200)); ex = b.getexif()
ex[271] = "Apple"; ex[272] = "iPhone 15"; ex[306] = "2026:11:30 10:15:00"
g = ex.get_ifd(0x8825); g[1] = "N"; g[2] = (51.0, 27.0, 0.0); g[3] = "E"; g[4] = (7.0, 0.0, 36.0)
b.save(o + "/Fotos/Baustelle/Riss.jpg", "JPEG", exif=ex)
Image.new("RGB", (800, 600), (200, 90, 30)).save(o + "/Fotos/Alt.jpg", "JPEG")
alt = time.time() - 90 * 86400; os.utime(o + "/Fotos/Alt.jpg", (alt, alt))
d = pdfium.PdfDocument.new(); d.new_page(1684, 1191); d.save(o + "/Pläne/Grundriss A2.pdf")
`, `${SMB}/${ordner}`]);

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 950 }, permissions: ['clipboard-read', 'clipboard-write'] });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden|Gesehen/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Pläne und Dateien$/ }) }).first().click(); await a.waitForTimeout(800);
await a.locator('.platz-links .ansichten-nav').getByRole('tab', { name: /^Dateien/ }).click(); await a.waitForTimeout(1500);
const baum = a.locator('.alle-baum');
ok(/Fotos\s*2/.test(await baum.innerText()) && /Leer\s*0/.test(await baum.innerText()), 'Ordnerbaum mit Zahlen (mit Unterordnern), auch leere Ordner – ' + (await baum.innerText()).replace(/\s+/g, ' ').slice(0, 120));
{ const nav = (await a.locator('.ansichten-nav').first().innerText()).replace(/\s+/g, ' '); ok(/Dateien 3\b/.test(nav) && !/Ordner Alle Dateien/.test(nav), 'links „Dateien 3“ – „Ordner“ und „Alle Dateien“ zusammengelegt (18.12.2026) – ' + nav.slice(0, 160)); }
{ const h = (await baum.locator('.baum-zeile').first().boundingBox()).height; ok(h < 60, `oberster Ordner ist eine Zeile, kein Vollbild-Rahmen (${Math.round(h)} px)`); }
ok(/Stand \d\d\.\d\d\., \d\d:\d\d/.test(await a.locator('.zaehler').first().innerText()), 'Stand der Liste');
// Leiste oben wie im bisherigen Bauportal (Wunsch 11.12.2026): Art mit Anzahl, Zeitraum, Liste/S/M/L
{ const l = a.locator('.al-leiste'); const t = (await l.innerText()).replace(/\s+/g, ' ');
  ok(/Alle 3/.test(t) && /Fotos \d/.test(t) && /jederzeit/.test(t) && /1 Jahr/.test(t) && /☰ Liste/.test(t), 'Leiste: Art mit Anzahl, Zeitraum, Größe – ' + t.slice(0, 200));
  await l.getByRole('button', { name: /Fotos/ }).click(); await a.waitForTimeout(200);
  ok(/^2 von 3 Dateien/.test(await a.locator('.zaehler').first().innerText()), 'Art „Fotos“: 2 von 3');
  await l.getByRole('button', { name: /^Alle/ }).click(); await l.getByRole('radio', { name: '7 Tage' }).click(); await a.waitForTimeout(200);
  ok(await l.getByRole('radio', { name: '7 Tage' }).getAttribute('aria-checked') === 'true' && /von 3 Dateien/.test(await a.locator('.zaehler').first().innerText()), 'Zeitraum 7 Tage: weniger Dateien');
  await l.getByRole('radio', { name: 'jederzeit' }).click(); await a.waitForTimeout(200);
  await l.getByRole('radio', { name: '☰ Liste' }).click(); await a.waitForTimeout(300);
  ok(await a.locator('.kachelliste').count() === 0, 'Liste statt Kacheln');
  // Spaltenfilter (14.12.2026: in jeder Tabelle, filtert der Baustein selbst)
  { const zeilen = () => a.locator('.platz-mitte tbody tr:not([aria-hidden])').count(), vorher = await zeilen();
    const f = a.locator('.platz-mitte thead .filterzeile th').first().locator('input'); await f.fill('Riss.j'); await a.waitForTimeout(400);
    { const n = await zeilen(), t = (await a.locator('.platz-mitte tbody').first().innerText()).replace(/\s+/g, ' ').slice(0, 200), k = await a.locator('.platz-mitte thead .filterzeile th').count(); ok(vorher > 1 && n === 1 && /Riss/.test(t), `Spaltenfilter: ${vorher} → ${n} Zeile („Riss“) – ${k} Filterfelder – ${t}`); }
    await f.fill(''); await a.waitForTimeout(300); }
  await l.getByRole('radio', { name: 'M' }).click(); await a.waitForTimeout(300); }
// Vorschaubilder wie bisher: was fehlt, zeigt „Vorschau folgt“ und wird nachgeladen, sobald es zu sehen ist
{ let n = 0; for (let i = 0; i < 20 && !n; i++) { await a.waitForTimeout(1000); n = await a.locator('.kachelliste-eintrag', { hasText: 'Riss.jpg' }).locator('img').count(); }
  ok(n === 1, 'Vorschaubild erscheint ohne Neuladen'); }
// auch in der Wurzel des Projekts (15.12.2026): „nur dieser Ordner“ zeigt die Dateien direkt in der Wurzel
{ const zahl = async () => Number((/^(\d+)/.exec(await a.locator('.zaehler').first().innerText()) ?? [])[1] ?? -1);
  const alle = await zahl(); await a.getByRole('button', { name: 'mit Unterordnern' }).click(); await a.waitForTimeout(300);
  const wurzel = await zahl(); ok(alle === 3 && wurzel >= 0 && wurzel < alle, `Wurzel: Schalter da, nur dieser Ordner ${wurzel} von ${alle}`);
  await a.getByRole('button', { name: 'nur dieser Ordner' }).click(); await a.waitForTimeout(300); }
await baum.getByText('Fotos', { exact: true }).click(); await a.waitForTimeout(400);
ok(/^2 von 3 Dateien/.test(await a.locator('.zaehler').first().innerText()), 'Ordner Fotos: 2 Dateien mit Unterordnern');
await a.getByRole('button', { name: 'mit Unterordnern' }).click(); await a.waitForTimeout(300);
ok(/^1 von 3 Dateien/.test(await a.locator('.zaehler').first().innerText()), 'nur dieser Ordner: 1 Datei');
await a.getByRole('button', { name: 'nur dieser Ordner' }).click(); await a.waitForTimeout(300);
// Kacheln: Gruppen nach Zeit
ok(await a.locator('.kachelliste').count() === 1, 'ab Werk Kacheln (wie bisher M)');
const gr = await a.locator('.kachelliste-gruppe').allInnerTexts();
ok(gr.includes('Diese Woche') && gr.includes('Älter'), 'Kacheln nach Zeit gruppiert: ' + gr.join(', '));
// Details: Fotodaten und Ort
await a.locator('.kachelliste-eintrag', { hasText: 'Riss.jpg' }).click(); await a.waitForTimeout(2500);
const d = await a.locator('.platz-rechts').innerText();
ok(/Aufgenommen\s*30\.11\.2026 10:15/.test(d) && /Kamera\s*Apple iPhone 15/.test(d) && /Koordinaten\s*51,45 · 7,01/.test(d), 'Details: Aufnahme, Kamera, Ort – ' + d.replace(/\s+/g, ' ').slice(0, 220));
ok(await a.getByRole('link', { name: /In der Karte zeigen/ }).count() === 1, 'In der Karte zeigen');
await a.getByRole('button', { name: 'Pfad kopieren' }).click(); await a.waitForTimeout(300);
{ const t = await a.evaluate(() => navigator.clipboard.readText()); ok(t.startsWith('\\\\127.0.0.1') && t.endsWith('Fotos\\Baustelle') && !t.includes('/'), 'Pfad kopiert: Server davor, Ordner ohne Dateiname, mit \\ – ' + t); }
// Ansehen wie bisher am Rechner: links die Reihe als kleine Bilder, Klick springt
await a.locator('.kachelliste-eintrag', { hasText: 'Riss.jpg' }).click(); await a.locator('.platz-rechts').getByRole('link', { name: 'Öffnen', exact: true }).click(); await a.waitForTimeout(1200);
{ const r = a.locator('.ansehen-reihe button'); ok(await r.count() === 2 && /Riss/.test(await a.locator('.ansehen-reihe button.aktiv').innerText()), 'Ansehen: Reihe links mit 2 Bildern, Riss aktiv');
  await r.filter({ hasText: 'Alt.jpg' }).click(); await a.waitForTimeout(400);
  ok(/Alt\.jpg/.test(await a.locator('.ansehen-name').innerText()), 'Klick in der Reihe zeigt Alt.jpg');
  await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
// wie bisher: Doppelklick auf eine Kachel öffnet sie
await a.locator('.kachelliste-eintrag', { hasText: 'Alt.jpg' }).dblclick(); await a.waitForTimeout(800);
ok(/Alt\.jpg/.test(await a.locator('.ansehen-name').innerText().catch(() => '')), 'Doppelklick auf die Kachel: Ansehen');
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
await baum.getByText(/^Pläne$/).click(); await a.waitForTimeout(400);
await a.locator('.kachelliste-eintrag', { hasText: 'Grundriss A2.pdf' }).click(); await a.waitForTimeout(2500);
{ const t = await a.locator('.platz-rechts').innerText(); ok(/Seiten\s*1/.test(t) && /Format\s*A2 quer/.test(t), 'PDF: Seiten und Format A2 quer – ' + t.replace(/\s+/g, ' ').slice(0, 200)); }
// Dateien ändern wie bisher: Umbenennen (Kontextmenü), Rückgängig, Strg+C / Strg+V in einen Ordner, Entf → Papierkorb, Wiederherstellen
const zahl = async () => (await a.locator('.zaehler').first().innerText()).match(/(\d+)( von \d+)? Dateien/)?.[0] ?? '';
await baum.getByText('Fotos', { exact: true }).click(); await a.waitForTimeout(400);
await a.locator('.kachelliste-eintrag', { hasText: 'Riss.jpg' }).click({ button: 'right' }); await a.getByRole('menuitem', { name: /Umbenennen/ }).click();
{ const d = a.getByRole('dialog', { name: 'Umbenennen' }); await d.getByLabel('Name').fill('Riss Wand.jpg'); await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(2500); }
ok(await a.locator('.kachelliste-eintrag', { hasText: 'Riss Wand.jpg' }).count() === 1, 'umbenannt in „Riss Wand.jpg“');
await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(2500);
ok(await a.locator('.kachelliste-eintrag', { hasText: 'Riss.jpg' }).count() === 1, 'Rückgängig: wieder „Riss.jpg“');
await a.locator('.kachelliste-eintrag', { hasText: 'Alt.jpg' }).click(); await a.keyboard.press('Control+c');
await baum.getByText('Leer', { exact: true }).click(); await a.waitForTimeout(300); await a.keyboard.press('Control+v'); await a.waitForTimeout(2500);
ok(/Leer\s*1/.test(await baum.innerText()) && await a.locator('.kachelliste-eintrag', { hasText: 'Alt.jpg' }).count() === 1, 'Strg+C, Strg+V: Alt.jpg in „Leer“ kopiert');
await a.locator('.kachelliste-eintrag', { hasText: 'Alt.jpg' }).click(); await a.keyboard.press('Delete'); await a.waitForTimeout(2500);
ok(/Leer\s*0/.test(await baum.innerText()) && /Papierkorb/.test(await baum.innerText()), 'Entf: in den Papierkorb (steht im Baum)');
await baum.getByText(/Papierkorb/).click(); await a.waitForTimeout(400);
await a.locator('.kachelliste-eintrag', { hasText: 'Alt.jpg' }).click({ button: 'right' }); await a.getByRole('menuitem', { name: 'Wiederherstellen' }).click(); await a.waitForTimeout(2500);
ok(/Leer\s*1/.test(await baum.innerText()), 'Wiederherstellen: wieder in „Leer“');
// Ziehen wie bisher: Kachel auf einen Ordner im Baum – verschieben; Rückgängig holt sie zurück
await baum.getByText('Leer', { exact: true }).click(); await a.waitForTimeout(400);
await a.locator('.kachelliste-eintrag', { hasText: 'Alt.jpg' }).dragTo(baum.locator('.baum-zeile', { hasText: 'Pläne' })); await a.waitForTimeout(2500);
ok(/Leer\s*0/.test(await baum.innerText()) && /Pläne\s*2/.test(await baum.innerText()), 'Kachel auf „Pläne“ gezogen: verschoben – ' + (await baum.innerText()).replace(/\s+/g, ' ').slice(0, 120));
await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(2500);
ok(/Leer\s*1/.test(await baum.innerText()), 'Rückgängig: wieder in „Leer“');
// Dokumente folgen ihrer Datei (Wunsch 07.12.2026): Datei in den Papierkorb → das Dokument (z. B. Foto an einer LV-Position) zeigt dorthin,
// Rückgängig (Gegenschritt) → wieder zurück
{ const did = randomUUID();
  await bef({ objekt: 'dokument', art: 'anlegen', objektId: did, werte: { projekt, name: 'Alt.jpg', ort: 'ablage', pfad: 'Fotos/Alt.jpg', art: 'Foto' } });
  const r = await ruf('/api/ablage/aktion', { art: 'loeschen', projekt, pfade: ['Fotos/Alt.jpg'] });
  const pf = async () => (await ruf('/api/schnappschuss')).d.objekte.dokument.find((d) => d.id === did)?.werte.pfad;
  ok(r.status === 200 && /^_Papierkorb\/Fotos\/Alt/.test(await pf()), 'Datei gelöscht: Dokument zeigt in den Papierkorb – ' + await pf());
  await ruf('/api/ablage/aktion', { schritte: r.d.zurueck });
  ok(await pf() === 'Fotos/Alt.jpg', 'Rückgängig: Dokument wieder am alten Ort – ' + await pf()); }
// Gespeicherte Mail (.eml) ansehen wie im Postfach (Wunsch 11.12.2026): Kopf und Text wie geschrieben
execFileSync('python3', ['-I', '-c', `
import sys
from email.message import EmailMessage
m = EmailMessage(); m["From"] = "Anna <anna@example.org>"; m["To"] = "buero@example.org"; m["Subject"] = "Mängel Bad"
m["Date"] = "Thu, 11 Dec 2026 10:15:00 +0100"; m.set_content("Hallo, anbei die Fotos.")
m.add_alternative("<p>Hallo, <b>anbei</b> die Fotos.</p>", subtype="html")
m.add_attachment(b"%PDF-1.4", maintype="application", subtype="pdf", filename="Mängel.pdf")
open(sys.argv[1] + "/Mail Bad.eml", "wb").write(m.as_bytes())
`, `${SMB}/${ordner}`]);
await a.locator('.al-stand').getByRole('button', { name: 'Neu einlesen' }).click(); await a.waitForTimeout(2500);
await baum.locator('.baum-zeile').first().click(); await a.locator('.al-such').fill('Mail Bad'); await a.waitForTimeout(400);
await a.locator('.kachelliste-eintrag', { hasText: 'Mail Bad.eml' }).click(); await a.waitForTimeout(1500);
ok(/Betreff\s*Mängel Bad/.test(await a.locator('.platz-rechts').innerText()), 'Details: Angaben aus der Mail');
await a.locator('.platz-rechts').getByRole('link', { name: 'Öffnen', exact: true }).click(); await a.waitForTimeout(2500);
{ const t = (await a.locator('.ansehen-mail').innerText()).replace(/\s+/g, ' ');
  ok(await a.getByRole('group', { name: 'Vergrößerung' }).count() === 0, 'Mail: kein Zoom');
  ok(/Mängel Bad/.test(t) && /Von Anna/.test(t) && /Anhänge Mängel\.pdf/.test(t) && await a.locator('.ansehen-mail iframe.ml-html').count() === 1, 'Mail angesehen: Kopf, Anhänge, Text wie geschrieben – ' + t.slice(0, 160)); }
await a.keyboard.press('Escape');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
