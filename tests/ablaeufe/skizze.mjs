// Eine PDF-Ansicht (E1–E4): Ansehen · Bearbeiten · Skizzieren im Druckfenster – Striche als eigene Ebene, „mit Skizze?“ beim PDF,
// ein Eintrag im Ausdruck öffnet seine Detailkarte – läuft nach btdruck.mjs (Bautagebuch im Musterprojekt)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kacheln').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
const blatt = () => a.evaluate(() => document.querySelector('.druck-blatt div').shadowRoot.innerHTML);
const striche = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.skizzenstrich?.filter((x) => !x.geloescht) ?? [];
ok((await d.getByRole('radio', { name: 'Bearbeiten' }).getAttribute('aria-checked')) === 'true', 'ab Werk: Bearbeiten');
ok(await d.getByRole('radio', { name: 'Ansehen' }).count() === 1 && await d.getByRole('radio', { name: 'Skizzieren' }).count() === 1, 'drei Arten: Ansehen · Bearbeiten · Skizzieren');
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
ok(/<svg class="skizze"/.test(await blatt()), 'die Vorschau zeigt den Strich');

// Kreis und Haken
await d.getByRole('radio', { name: /Kreis/ }).click();
await a.mouse.move(x - 60, y + 40); await a.mouse.down(); await a.mouse.move(x - 20, y + 70); await a.mouse.up(); await a.waitForTimeout(500);
ok(/<ellipse/.test(await blatt()), 'Kreis');
await d.getByRole('radio', { name: /Haken/ }).click();
await a.mouse.click(x - 100, y + 20); await a.waitForTimeout(500);
ok((await striche()).length === vorher + 3, 'Haken als dritter Strich');
ok(await d.getByRole('radio').filter({ hasText: /Marker|Pfeil|Rechteck|Kreuz|Text/ }).count() === 5, 'Werkzeuge wie bisher: auch Marker, Pfeil, Rechteck, Kreuz, Text');
await d.getByRole('radio', { name: /Rechteck/ }).click();
await a.mouse.move(x - 160, y + 60); await a.mouse.down(); await a.mouse.move(x - 120, y + 90); await a.mouse.up(); await a.waitForTimeout(500);
ok(/<rect /.test(await blatt()), 'Rechteck');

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

// Bearbeiten: ein Eintrag im Ausdruck öffnet seine Detailkarte, eine Überschrift die Druckeinstellungen
await d.getByRole('radio', { name: 'Bearbeiten' }).click(); await a.waitForTimeout(300);
await a.evaluate(() => { const w = document.querySelector('.druck-blatt div').shadowRoot; (w.querySelector('[data-ziel]:not([data-ziel="blatt"])') ?? w.querySelector('.seite .frei') ?? w.querySelector('.seite')).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); });
await a.waitForTimeout(400);
ok(await d.locator('.druck-karte .detailkarte, .druck-karte [class*=karte]').count() > 0, 'Detailkarte des Eintrags in der Seitenleiste');
await a.evaluate(() => { const w = document.querySelector('.druck-blatt div').shadowRoot; w.querySelector('[data-stelle] h2, h2[data-stelle], .formtitel').dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })); });
await a.waitForTimeout(300);
ok(await d.locator('.druck-karte').count() === 0 && /Klick in der Vorschau an/.test(await d.innerText()), 'Überschrift: die Druckeinstellungen');

// Papier wie bisher: A4/A3, hoch/quer – gilt für den Ausdruck, Rückgängig wie überall
await d.getByRole('button', { name: 'Einstellungen der Seite' }).click();
await d.getByRole('radio', { name: 'A3 quer' }).click(); await a.waitForTimeout(400);
const breiteMm = () => a.evaluate(() => getComputedStyle(document.querySelector('.druck-blatt div').shadowRoot.querySelector('.bogen')).width);
ok(Math.abs(parseFloat(await breiteMm()) - 420 / 25.4 * 96) < 2, 'A3 quer: das Blatt ist 420 mm breit');
await d.getByRole('radio', { name: 'A4 hoch' }).click(); await a.waitForTimeout(300);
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
for (let i = 0; i < 10 && !gesehen; i++) { await zeig(); await a.waitForTimeout(400); gesehen = />Bernd</.test(await blatt()); }
ok(gesehen, 'Bernds Zeiger mit Namen in der Vorschau');
await a.mouse.move(x + 50, y + 40); await a.mouse.move(x + 60, y + 42); await a.waitForTimeout(700);
ok(((await (await zeig()).json()).zeiger ?? []).length === 1, 'Bernd sieht den Zeiger von mk');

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
