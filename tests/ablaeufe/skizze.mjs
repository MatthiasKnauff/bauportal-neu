// Eine PDF-Ansicht (E1–E4, seit 29.11.2026 ohne eigene Art „Bearbeiten“): Ansehen (darin bearbeiten) · Skizzieren im Druckfenster – Striche als eigene Ebene, „mit Skizze?“ beim PDF,
// ein Eintrag im Ausdruck öffnet seine Detailkarte – läuft nach btdruck.mjs (Bautagebuch im Musterprojekt)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
const blatt = () => a.evaluate(() => document.querySelector('.druck-blatt-wurzel').shadowRoot.innerHTML);
// die Skizze liegt auf einer eigenen Ebene über dem Blatt (das Blatt wird beim Zeichnen nie neu aufgebaut)
const ebene = () => a.evaluate(() => document.querySelector('.druck-blatt-kasten .skizzenebene')?.innerHTML ?? '');
const striche = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.skizzenstrich?.filter((x) => !x.geloescht) ?? [];
ok((await d.getByRole('radio', { name: 'Ansehen' }).getAttribute('aria-checked')) === 'true' && await d.getByRole('radio', { name: 'Bearbeiten' }).count() === 0, 'ab Werk: Ansehen – bearbeitet wird darin, keine eigene Art „Bearbeiten“');
ok(await d.getByRole('radio', { name: 'Ansehen' }).count() === 1 && await d.getByRole('radio', { name: 'Skizzieren' }).count() === 1, 'Arten: Ansehen · Skizzieren');
const vorher = (await striche()).length;

// Skizzieren: ein Zug mit der Maus über dem Blatt
await d.getByRole('radio', { name: 'Skizzieren' }).click();
ok(await d.getByRole('radio', { name: 'Rot' }).count() === 1, 'Werkzeug: Farben');
const r = await a.locator('.druck-blatt').boundingBox();
const x = r.x + r.width / 2, y = r.y + 160;
await a.mouse.move(x, y); await a.mouse.down();
for (let i = 1; i <= 8; i++) await a.mouse.move(x + i * 12, y + (i % 2) * 10);
await a.mouse.up(); await a.waitForTimeout(800);
const nach = await striche();
ok(nach.length === vorher + 1, 'ein Zug = ein Strich');
const s = nach.at(-1);
ok(/^druck:.+:.+/.test(s?.werte.ziel ?? '') && /^(ziel|stelle):/.test(s?.werte.anker ?? ''), 'Strich hängt am Ausdruck und an einer Stelle darin: ' + s?.werte.anker);
ok(JSON.parse(s?.werte.punkte ?? '[]').length >= 4, 'Punkte in mm gespeichert');
ok(/data-strich=/.test(await ebene()) && !/data-strich=/.test(await blatt()), 'die Vorschau zeigt den Strich – auf der eigenen Ebene, nicht im Blatt');

// Kreis und Haken
await d.getByRole('radio', { name: /Kreis/ }).click();
await a.mouse.move(x - 60, y + 40); await a.mouse.down(); await a.mouse.move(x - 20, y + 70); await a.mouse.up(); await a.waitForTimeout(500);
ok(/<ellipse/.test(await ebene()), 'Kreis');
await d.getByRole('radio', { name: /Haken/ }).click();
await a.mouse.click(x - 100, y + 20); await a.waitForTimeout(500);
ok((await striche()).length === vorher + 3, 'Haken als dritter Strich');
ok(await d.getByRole('radio').filter({ hasText: /Marker|Pfeil|Rechteck|Kreuz|Text/ }).count() === 5, 'Werkzeuge wie bisher: auch Marker, Pfeil, Rechteck, Kreuz, Text');
// Pfeil wie im PDF-Editor (Wunsch 04.12.2026): die Spitze dort, wo man zu ziehen beginnt
{ const n0 = (await striche()).length; await d.getByRole('radio', { name: /Pfeil/ }).click();
  await a.mouse.move(x - 160, y + 130); await a.mouse.down(); await a.mouse.move(x - 60, y + 130, { steps: 5 }); await a.mouse.up(); await a.waitForTimeout(500);
  const m = [...(await ebene()).matchAll(/<path d="M([\d.-]+),([\d.-]+) L([\d.-]+),([\d.-]+) M/g)].at(-1);
  ok((await striche()).length === n0 + 1 && m && Number(m[3]) < Number(m[1]), 'Pfeil: Spitze am Anfang des Zugs (links), Ende rechts');
  await d.getByRole('button', { name: 'Meinen letzten Strich löschen' }).click(); await a.waitForTimeout(600); }
await d.getByRole('radio', { name: /Rechteck/ }).click();
await a.mouse.move(x - 160, y + 60); await a.mouse.down(); await a.mouse.move(x - 120, y + 90); await a.mouse.up(); await a.waitForTimeout(500);
ok(/<rect /.test(await ebene()), 'Rechteck');
// Wolke und mehr Farben (Wunsch 03.12.2026); Vermerk, wer skizziert hat
ok(await d.locator('.auswahl-farbe').count() === 8, 'acht Farben als Farbfelder');
await d.getByRole('radio', { name: 'Grün' }).click(); await d.getByRole('radio', { name: /Wolke/ }).click();
await a.mouse.move(x - 220, y + 60); await a.mouse.down(); await a.mouse.move(x - 170, y + 100); await a.mouse.up(); await a.waitForTimeout(500);
ok(/<path d="M[^"]+A[\d.]+,[\d.]+ 0 1 1 [^"]+" fill="none" stroke="#1f9d55"/.test(await ebene()), 'Wolke aus Bauschen (große Bögen), grün');
ok(/Skizziert von: .+ \(\d+\)/.test(await d.locator('.skizze-von').innerText()), 'Vermerk: ' + await d.locator('.skizze-von').innerText());
await d.getByRole('button', { name: 'Meinen letzten Strich löschen' }).click(); await a.waitForTimeout(600);
await d.getByRole('radio', { name: 'Rot' }).click();

// meinen letzten Strich löschen – Rückgängig bringt ihn wieder
await d.getByRole('button', { name: 'Meinen letzten Strich löschen' }).click(); await a.waitForTimeout(600);
ok((await striche()).length === vorher + 3, 'letzter eigener Strich gelöscht');

// PDF: „mit Skizze?“
const [q] = await Promise.all([a.waitForRequest((z) => z.url().endsWith('/api/druck/pdf')), (async () => {
  await d.getByRole('button', { name: 'PDF herunterladen' }).click();
  const f = a.getByRole('dialog', { name: 'Mit Skizze?' }); await f.waitFor();
  ok(/3 Striche/.test(await f.innerText()), 'Rückfrage nennt die Striche');
  await f.getByRole('button', { name: 'Mit Skizze' }).click();
})()]);
ok(q.postDataJSON().skizze === true, 'PDF-Anfrage mit Skizze');
const tb = q.postDataJSON();
const pdf = await a.request.post(B + '/api/druck/pdf', { data: tb });
ok(pdf.ok() && (pdf.headers()['content-type'] ?? '').includes('pdf'), 'der Server macht das PDF mit Skizze');
await a.waitForTimeout(1000);

// in „Ansehen“: im Ausdruck selbst wird nichts bearbeitet – ein Eintrag öffnet seine Eigenschaften als Fenster (wie bisher, druckbearb.mjs), eine Überschrift die Druckeinstellungen
await d.getByRole('radio', { name: 'Ansehen' }).click(); await a.waitForTimeout(300);
await a.evaluate(() => { const w = document.querySelector('.druck-blatt-wurzel').shadowRoot; (w.querySelector('[data-ziel]:not([data-ziel="blatt"])') ?? w.querySelector('.seite')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true })); });   // nur der Doppelklick öffnet (21.12.2026)
await a.waitForTimeout(400);
ok(await d.locator('.detailkarte, [contenteditable]').count() === 0 && await a.evaluate(() => !document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('[data-feld], [contenteditable]')), 'nichts zum Bearbeiten im Ausdruck');
{ const f = a.locator('.fenster', { hasText: /^Eigenschaften · Eintrag/ }); ok(await f.count() === 1, 'ein Eintrag öffnet seine Eigenschaften'); await f.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300); }
await a.evaluate(() => { const w = document.querySelector('.druck-blatt-wurzel').shadowRoot; w.querySelector('[data-stelle] h2, h2[data-stelle], .formtitel').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); });
await a.waitForTimeout(300);
ok(await d.locator('[title*="Einstellungen gelten für alle"]').count() > 0, 'Überschrift: die Druckeinstellungen');   // der Hinweis steht seit 14.12.2026 am ⓘ

// Papier wie bisher: A4/A3, hoch/quer – gilt für den Ausdruck, Rückgängig wie überall
await d.getByRole('button', { name: 'Einstellungen der Seite' }).click();
// seit 14.12.2026 Größe und Ausrichtung als zwei Knopfreihen
await d.getByRole('radio', { name: 'A3', exact: true }).click(); await d.getByRole('radio', { name: 'quer', exact: true }).click(); await a.waitForTimeout(400);
const breiteMm = () => a.evaluate(() => getComputedStyle(document.querySelector('.druck-blatt-wurzel').shadowRoot.querySelector('.bogen')).width);
ok(Math.abs(parseFloat(await breiteMm()) - 420 / 25.4 * 96) < 2, 'A3 quer: das Blatt ist 420 mm breit');
await d.getByRole('radio', { name: 'A4', exact: true }).click(); await d.getByRole('radio', { name: 'hoch', exact: true }).click(); await a.waitForTimeout(300);
ok(Math.abs(parseFloat(await breiteMm()) - 210 / 25.4 * 96) < 2, 'zurück auf A4 hoch');

// Ansehen: Klicks ändern nichts
await d.getByRole('radio', { name: 'Ansehen' }).click();
ok(!/Klick in der Vorschau an/.test(await d.innerText()), 'Ansehen ohne Einstellen');

// gemeinsam (E5): Bernd zeigt auf denselben Ausdruck – sein Zeiger mit Namen erscheint, solange skizziert wird
await d.getByRole('radio', { name: 'Skizzieren' }).click();
const bernd = await (await br.newContext()).request;
ok((await bernd.post(B + '/api/anmelden', { data: { anmeldename: 'bernd', kennwort: 'bernd-kennwort-1' } })).ok(), 'Bernd angemeldet');
const zeig = () => bernd.post(B + '/api/skizze/zeiger', { data: { ziel: s.werte.ziel, anker: s.werte.anker, x: 20, y: 5 } });
const zr = await (await zeig()).json();
ok(Array.isArray(zr.zeiger), 'Zeiger-Schnittstelle antwortet');
await a.mouse.move(x + 30, y + 30); await a.mouse.move(x + 40, y + 35);
let gesehen = false;
for (let i = 0; i < 10 && !gesehen; i++) { await zeig(); await a.waitForTimeout(400); gesehen = />Bernd</.test(await ebene()); }
ok(gesehen, 'Bernds Zeiger mit Namen in der Vorschau');
await a.mouse.move(x + 50, y + 40); await a.mouse.move(x + 60, y + 42); await a.waitForTimeout(700);
ok(((await (await zeig()).json()).zeiger ?? []).length === 1, 'Bernd sieht den Zeiger von mk');

// Unterschreiben (wie bisher ✍): zeichnen, als meine speichern, an eine Stelle tippen – Bild als Ebene, im PDF mit Name und Datum
await d.getByRole('button', { name: '✍ Unterschreiben …' }).click();
const u = a.getByRole('dialog', { name: 'Unterschreiben' }); await u.waitFor();
const cb = await u.locator('canvas').boundingBox();
await a.mouse.move(cb.x + 40, cb.y + cb.height * 0.6); await a.mouse.down();
for (let i = 1; i <= 12; i++) await a.mouse.move(cb.x + 40 + i * 25, cb.y + cb.height * (0.6 - (i % 3) * 0.12));
await a.mouse.up();
await u.getByRole('switch', { name: /Als meine Unterschrift speichern/ }).click();
await u.getByRole('button', { name: 'Weiter: Stelle antippen' }).click(); await u.waitFor({ state: 'detached' });
await d.getByText(/auf die Stelle tippen/).first().waitFor({ timeout: 8000 }).catch(() => {});   // das Bild der Unterschrift lädt erst – dann ist das Werkzeug bereit
ok(/auf die Stelle tippen/.test(await d.innerText()), 'Hinweis: Stelle antippen');
await a.mouse.click(x - 50, y + 120); await a.waitForTimeout(800);
const us = (await striche()).filter((z) => z.werte.form === 'bild');
ok(us.length === 1 && /^[0-9a-f-]{36}$/.test(us[0].werte.bild) && / · /.test(us[0].werte.text ?? ''), 'Unterschrift als Ebene mit Name und Datum: ' + us[0]?.werte.text);
ok(/<image href="\/api\/bild\//.test(await ebene()), 'die Vorschau zeigt die Unterschrift');
ok((await a.request.get(B + '/api/bild/' + us[0]?.werte.bild)).headers()['content-type'] === 'image/png', 'Bild abrufbar');
ok((await a.request.get(B + '/api/konto/unterschrift')).ok(), 'als meine Unterschrift gespeichert');
ok(/Unterschreiben …/.test(await d.innerText()), 'danach wieder der Stift');
// für eine andere Person (z. B. Bieter:in): immer selbst zeichnen, „meine“ steht dann nicht zur Wahl
await d.getByRole('button', { name: '✍ Unterschreiben …' }).click(); await u.waitFor();
ok(await u.getByRole('radio', { name: 'Meine gespeicherte' }).waitFor({ timeout: 5000 }).then(() => true, () => false), 'meine gespeicherte zur Wahl');
await u.getByRole('radio', { name: 'Jemand anderes hier am Gerät' }).click();
await u.getByLabel(/^Name/).fill('Bieter Kunz');
ok(await u.getByRole('radio', { name: 'Meine gespeicherte' }).count() === 0 && await u.locator('canvas').count() === 1, 'fremde Unterschrift: zeichnen, mit Namen');
await u.getByRole('button', { name: 'Abbrechen' }).click(); await a.getByRole('button', { name: 'Verwerfen' }).click();   // ein Name steht schon da: erst die Rückfrage (29.12.2026)
const [pq] = await Promise.all([a.waitForRequest((z) => z.url().endsWith('/api/druck/pdf')), (async () => {
  await d.getByRole('button', { name: 'PDF herunterladen' }).click();
  const f = a.getByRole('dialog', { name: 'Mit Skizze?' }); await f.waitFor(); await f.getByRole('button', { name: 'Mit Skizze' }).click(); })()]);
const pdfU = await a.request.post(B + '/api/druck/pdf', { data: pq.postDataJSON() });
ok(pdfU.ok() && (await pdfU.body()).length > 3000, 'PDF mit Unterschrift');
await a.request.post(B + '/api/konto/unterschrift/weg', { data: {} });
// Am Handy unterschreiben (Wunsch 09.12.2026): am PC der QR-Code, am Handy (ohne Anmeldung, nur mit dem Code) zeichnen – das Bild kommt an den PC
{ await d.getByRole('button', { name: '✍ Unterschreiben …' }).click(); await u.waitFor();
  await u.getByRole('button', { name: /Am Handy unterschreiben/ }).click(); await u.locator('.handy-qr').waitFor();
  const v = await a.evaluate(async () => (await fetch('/api/handy/unterschrift', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json()).catch(() => null);
  ok(!!v?.adresse, 'Vorgang mit QR-Code');
  const h = await (await br.newContext({ viewport: { width: 400, height: 800 }, hasTouch: true })).newPage();
  // die Adresse steht nur im QR-Bild – ein zweiter Vorgang führt zum selben Handy-Fenster
  await h.goto(v.adresse); await h.locator('.handy-unterschrift canvas').waitFor();
  const hb = await h.locator('.handy-unterschrift canvas').boundingBox();
  await h.mouse.move(hb.x + 30, hb.y + hb.height * 0.6); await h.mouse.down(); for (let i = 1; i <= 10; i++) await h.mouse.move(hb.x + 30 + i * 25, hb.y + hb.height * (0.6 - (i % 3) * 0.12)); await h.mouse.up();
  await h.getByRole('button', { name: 'Fertig – an den PC' }).click(); await h.getByText(/Angekommen/).waitFor();
  const r = await a.request.get(B + '/api/handy/unterschrift/' + v.vorgang); const j = await r.json();
  ok(j.fertig && /^[0-9a-f-]{36}$/.test(j.bild), 'am Handy unterschrieben: Bild beim Vorgang');
  ok((await (await br.newContext()).request.post(B + '/api/handy/unterschrift/' + v.vorgang, { data: Buffer.from('x'), headers: { 'content-type': 'image/png' } })).status() >= 400, 'ein zweites Mal geht nicht');
  await u.getByRole('button', { name: '← Zurück zur Auswahl' }).click(); await u.getByRole('button', { name: 'Abbrechen' }).click(); await h.close(); }

// Auswählen (nur Striche der Skizze): antippen → gestrichelter Rahmen, Entf löscht; Rahmen aufziehen nimmt mehrere, „Ausgewählte löschen“
const zahl0 = (await striche()).length;
await d.getByRole('radio', { name: /^Stift/ }).click();
for (const dy of [320, 360]) { await a.mouse.move(x + 60, y + dy); await a.mouse.down(); for (let i = 1; i <= 5; i++) await a.mouse.move(x + 60 + i * 15, y + dy + (i % 2) * 4); await a.mouse.up(); await a.waitForTimeout(400); }
ok((await striche()).length === zahl0 + 2, 'zwei Striche zum Auswählen');
await d.getByRole('radio', { name: 'Auswählen' }).click();
await a.mouse.click(x + 90, y + 322); await a.waitForTimeout(300);
ok((await ebene()).match(/class="skizze-wahl"/g)?.length === 1, 'antippen: ein Strich mit Rahmen');
await a.keyboard.press('Delete'); await a.waitForTimeout(500);
ok((await striche()).length === zahl0 + 1, 'Entf löscht ihn');
await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok((await striche()).length === zahl0 + 2, 'Rückgängig holt ihn zurück');
// Verschieben (Wunsch 09.12.2026): einen Strich greifen und ziehen – Rückgängig holt die alte Lage zurück
{ const vor = (await striche()).map((z) => z.werte.punkte).sort();
  await a.mouse.move(x + 90, y + 322); await a.mouse.down(); await a.mouse.move(x + 90, y + 262, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(500);
  const nach = (await striche()).map((z) => z.werte.punkte).sort();
  ok(JSON.stringify(vor) !== JSON.stringify(nach) && nach.length === vor.length, 'Strich greifen und ziehen: verschoben');
  await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
  ok(JSON.stringify((await striche()).map((z) => z.werte.punkte).sort()) === JSON.stringify(vor), 'Rückgängig: wieder an der alten Stelle'); }
// Größe ändern: die Unterschrift antippen, am Griff unten rechts ziehen
{ const u0 = (await striche()).find((z) => z.werte.form === 'bild'), b = await a.locator('.skizzenebene [data-strich="' + u0.id + '"]').boundingBox();
  await a.mouse.click(b.x + b.width / 2, b.y + b.height / 3); await a.waitForTimeout(300);
  const g = await a.locator('.skizzenebene [data-griff]').boundingBox();
  ok(!!g, 'Unterschrift gewählt: Griff unten rechts');
  await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await a.mouse.down(); await a.mouse.move(g.x + 60, g.y + 30, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(500);
  const p0 = JSON.parse(u0.werte.punkte), p1 = JSON.parse((await striche()).find((z) => z.id === u0.id).werte.punkte);
  ok(p1[1][0] - p1[0][0] > (p0[1][0] - p0[0][0]) * 1.1 && JSON.stringify(p1[0]) === JSON.stringify(p0[0]), 'Griff gezogen: Unterschrift größer, oben links fest');
  await a.mouse.click(x - 300, y + 30); await a.waitForTimeout(300); }
await a.mouse.move(x + 40, y + 305); await a.mouse.down(); await a.mouse.move(x + 160, y + 380, { steps: 5 }); await a.mouse.up(); await a.waitForTimeout(300);
ok((await ebene()).match(/class="skizze-wahl"/g)?.length === 2, 'Rahmen aufziehen: genau die beiden ausgewählt');
await d.getByRole('button', { name: /^Ausgewählte löschen/ }).click(); await a.waitForTimeout(500);
ok((await striche()).length === zahl0, 'Ausgewählte gelöscht');
await a.mouse.click(x - 300, y + 30); await a.waitForTimeout(300);
ok(!/class="skizze-wahl"/.test(await ebene()), 'ins Leere getippt: nichts ausgewählt, nichts vom PDF');
// Radiergummi (Wunsch 04.12.2026): über die Striche wischen – beim Loslassen weg, Rückgängig holt beide in einem Schritt
await d.getByRole('radio', { name: /^Stift/ }).click();
for (const dy of [320, 360]) { await a.mouse.move(x + 60, y + dy); await a.mouse.down(); for (let i = 1; i <= 5; i++) await a.mouse.move(x + 60 + i * 15, y + dy + (i % 2) * 4); await a.mouse.up(); await a.waitForTimeout(400); }
await d.getByRole('radio', { name: 'Radiergummi' }).click();
await a.mouse.move(x + 90, y + 300); await a.mouse.down(); await a.mouse.move(x + 90, y + 380, { steps: 12 }); await a.mouse.up(); await a.waitForTimeout(500);
ok((await striche()).length === zahl0, 'Radiergummi: beide Striche weggewischt');
await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok((await striche()).length === zahl0 + 2, 'Rückgängig holt beide in einem Schritt zurück');

// aufräumen: die Striche dieses Ablaufs weg
await d.getByRole('button', { name: 'Alle meine Striche löschen' }).click(); await a.waitForTimeout(600);
ok((await striche()).length === vorher, 'aufgeräumt');
// „In den Plan übernehmen“: nur PDFs; ohne eingerichtete Ablage oder Projektordner eine klare Meldung statt Ablegen
const pid = s.werte.projekt;
const k1 = await a.request.post(B + '/api/ablage/kommentiert', { data: { projekt: pid, pfad: 'Pläne/Grundriss.pdf', inhalt: Buffer.from('kein pdf').toString('base64') } });
ok(k1.status() === 400, 'Übernehmen: nur ein PDF');
const k2 = await a.request.post(B + '/api/ablage/kommentiert', { data: { projekt: pid, pfad: 'Pläne/Grundriss.pdf', inhalt: Buffer.from('%PDF-1.4 x').toString('base64') } });
ok(k2.status() === 409 && /Ablage|Ordner|Testserver/.test((await k2.json()).fehler ?? ''), 'Übernehmen ohne Ablage: ' + (await k2.json().catch(() => ({}))).fehler);
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
