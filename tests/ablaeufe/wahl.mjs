// Mehrfachauswahl in den Adressen: Haken, Strg/Umschalt, alle gefilterten, Leiste, Ändern, Projekt, Ausgeben, Papierkorb, Kontextmenü
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const id = () => crypto.randomUUID();
const pa = id();
const k = (name, w = {}) => ({ id: id(), art: 'anlegen', gesehen: 0, objekt: 'kontakt', objektId: id(), werte: { name, art: 'firma', ...w } });
const bef = [{ id: id(), art: 'anlegen', gesehen: 0, objekt: 'projekt', objektId: pa, werte: { name: 'Haus Abel' } },
  k('W1 Maler', { gewerk: 'Maler' }), k('W2 Maler', { gewerk: 'Maler, Lackierer' }), k('W3 Elektro', { gewerk: 'Elektro' }), k('W4 Elektro', { gewerk: 'Elektro' }), k('W5 Rohbau', { gewerk: 'Rohbau' })];
const a0 = await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: bef }) }); if (!a0.ok) throw new Error(await a0.text());
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 }, acceptDownloads: true }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click();
const zeile = (t) => a.locator('.platz-mitte tbody tr', { hasText: t });
const leiste = a.getByRole('toolbar', { name: 'Auswahl' });
await zeile('W1 Maler').getByRole('checkbox').check();
ok(/^1 von \d+ gewählt/.test(await leiste.locator('b').innerText()), 'Haken: Leiste „1 von … gewählt“');
await zeile('W3 Elektro').click({ modifiers: ['Shift'] });
ok(/^3 von/.test(await leiste.locator('b').innerText()), 'Umschalt+Klick: von … bis (W1–W3): ' + await leiste.locator('b').innerText());
await zeile('W2 Maler').click({ modifiers: ['Control'] });
ok(/^2 von/.test(await leiste.locator('b').innerText()), 'Strg+Klick nimmt heraus');
// Filter ändern: Auswahl bleibt
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByLabel('Suchen und filtern').fill('Elektro'); await a.waitForTimeout(300);
ok(/dazu 1, die der Filter ausblendet/.test(await leiste.innerText()), 'Auswahl bleibt beim Filtern, Hinweis auf Ausgeblendete');
await a.getByRole('checkbox', { name: 'Alle gefilterten auswählen' }).click();
ok(/^2 von 2 gewählt/.test(await leiste.locator('b').innerText()), 'Kopfhaken: alle gefilterten');
await leiste.getByRole('button', { name: 'nur sichtbare' }).click();
ok(!/ausblendet/.test(await leiste.innerText()), '„nur sichtbare“');
// Ändern: Gewerk dazu
await leiste.getByRole('button', { name: /^Ändern/ }).click();
await a.getByRole('menuitem', { name: 'Gewerk …' }).click();
let d = a.getByRole('dialog'); await d.getByLabel('Gewerk', { exact: true }).fill('Blitzschutz'); await d.getByRole('button', { name: 'OK' }).click();
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByLabel('Suchen und filtern').fill(''); await a.waitForTimeout(300);
const marken = async (t) => (await zeile(t).locator('.marke-klein').allInnerTexts()).join(', ');
ok(await marken('W3 Elektro') === 'Elektro, Blitzschutz' && (await marken('W4 Elektro')).includes('Blitzschutz'), 'Gewerk „Blitzschutz“ bei beiden dazu (je eine Marke)');
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Zurück' }).click(); await a.waitForTimeout(300);
ok(!(await zeile('W4 Elektro').innerText()).includes('Blitzschutz'), 'ein „Zurück“ nimmt es für alle zurück');
// Projekt
await leiste.getByRole('button', { name: '＋ Projekt' }).click();
d = a.getByRole('dialog'); await d.getByRole('radio', { name: 'Haus Abel' }).click(); await d.getByRole('button', { name: 'OK' }).click();
const links = a.getByRole('navigation', { name: 'Filter' });
const oeffne = async (t) => { const k = links.locator('.abschnitt-kopf', { hasText: t }); if (await k.count() && await k.getAttribute('aria-expanded') === 'false') await k.click(); };
ok(await links.getByRole('button', { name: /^Haus Abel\s*2/ }).count() === 1, 'zwei am Projekt beteiligt');
// Kontextmenü
await zeile('W3 Elektro').click({ button: 'right' });
const punkte = await a.getByRole('menuitem').allInnerTexts(); console.log('     Kontextmenü:', punkte.join(' | '));
ok(punkte.length <= 9 && punkte.includes('Auswahl aufheben'), 'Kontextmenü auf der Auswahl, höchstens 9 Punkte (Regel 27.11.)');
await a.keyboard.press('Escape');
// Ausgeben: vCard
await leiste.getByRole('button', { name: /^Ausgeben/ }).click();
const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('menuitem', { name: /Visitenkarten/ }).click()]);
const txt = (await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8'));
ok((txt.match(/BEGIN:VCARD/g) ?? []).length === 2 && /Kontakte \(2\)\.vcf/.test(dl.suggestedFilename()), 'Visitenkarten der Auswahl: ' + dl.suggestedFilename());
// Drucken: Auswahl als Adressverzeichnis
await leiste.getByRole('button', { name: /^Ausgeben/ }).click(); await a.getByRole('menuitem', { name: /Drucken/ }).click();
const df = a.getByRole('dialog', { name: /Adressverzeichnis/ }); await df.waitFor(); await a.waitForTimeout(400);
const bogen = await df.locator('.druck-blatt-wurzel').evaluate((el) => el.shadowRoot?.textContent ?? '');
ok(/Adressverzeichnis/.test(bogen) && /2 Kontakte · Auswahl \(2\)/.test(bogen) && /W3 Elektro/.test(bogen) && !/W1 Maler/.test(bogen), 'Drucken der Auswahl: Vorschau mit genau den gewählten');
const [pdf] = await Promise.all([a.waitForEvent('download'), df.getByRole('button', { name: 'PDF herunterladen' }).click()]);
ok(/^Adressverzeichnis .*\.pdf$/.test(pdf.suggestedFilename()), 'PDF: ' + pdf.suggestedFilename());
await df.getByRole('button', { name: 'Schließen' }).click();
// Papierkorb: beteiligte bleiben
await leiste.getByRole('button', { name: 'In den Papierkorb' }).click();
ok(await a.getByText(/werden verwendet – nichts gelöscht/).count() > 0, 'verwendete (im Projekt) bleiben');
await zeile('W3 Elektro').getByRole('checkbox').uncheck(); await zeile('W4 Elektro').getByRole('checkbox').uncheck();
await zeile('W5 Rohbau').getByRole('checkbox').check();
await leiste.getByRole('button', { name: 'In den Papierkorb' }).click();
await a.getByRole('dialog').getByRole('button', { name: 'In den Papierkorb' }).click();
ok(await zeile('W5 Rohbau').count() === 0 && !(await leiste.isVisible()), 'unbenutzter im Papierkorb, Auswahl leer');
// Strg+A, Esc
await zeile('W1 Maler').click(); await a.keyboard.press('Control+a');
ok(/gewählt/.test(await leiste.innerText().catch(() => '')), 'Strg+A wählt alle gefilterten');
await a.keyboard.press('Escape');
ok(!(await leiste.isVisible()), 'Esc hebt auf');
// lange Inhalte bei den Maler-Kontakten, damit die Tabelle eng wird (wie ein echtes Verzeichnis)
{ const K = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.kontakt.filter((x) => !x.geloescht && /Maler/.test(x.werte.name ?? ''));
  await a.request.post(B + '/api/befehle', { data: { befehle: K.map((k) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: k.id, werte: { plz: '45329', email: 'eine-sehr-lange-adresse.fuer.angebote@beispiel-malerbetrieb-essen.de', strasse: 'Hauptstraße mit langem Namen 123a', telefon: '0201 / 48644-70 / -71', ansprechpartner: 'Maximilian Mustermann-Langname' } })) } }); await a.waitForTimeout(500); }
// Menüleiste: die gefilterte Liste drucken, Filter steht oben
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByLabel('Suchen und filtern').fill('Maler'); await a.waitForTimeout(300);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click();
const d2 = a.getByRole('dialog', { name: /Adressverzeichnis/ }); await d2.waitFor(); await a.waitForTimeout(400);
const b2 = await d2.locator('.druck-blatt-wurzel').evaluate((el) => el.shadowRoot?.textContent ?? '');
ok(/2 Kontakte · Text „Maler“/.test(b2), 'Drucken in der Menüleiste: gefilterte Liste mit Filterbeschreibung');
// alle Spalten an (wie in einem breiten Verzeichnis): die PLZ bleibt in einer Zeile, auch im Querformat
await d2.getByRole('button', { name: 'A4 quer' }).click().catch(() => {}); await a.waitForTimeout(400);
const plz = await d2.locator('.druck-blatt-wurzel').evaluate((el) => { const r = el.shadowRoot; const th = [...(r?.querySelectorAll('.liste th') ?? [])]; const i = th.findIndex((x) => x.textContent?.trim() === 'PLZ'); if (i < 0) return null;
  return [...r.querySelectorAll('.liste tbody tr')].map((tr) => { const td = tr.children[i]; if (!td?.textContent?.trim()) return 0; const g = document.createRange(); g.selectNodeContents(td); return new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size; }); });
ok(Array.isArray(plz) && plz.length > 0 && plz.every((n) => n <= 1), `PLZ in einer Zeile (Zeilen je PLZ: ${JSON.stringify(plz)})`);
const bb = await d2.locator('.druck-blatt-wurzel').evaluate((el) => { const b = el.shadowRoot.querySelector('.bogen'); return b.offsetWidth > b.offsetHeight; });
ok(bb, 'Adressverzeichnis im Querformat');
const umf = d2.getByRole('radiogroup', { name: 'Was drucken' });
ok(await umf.getByRole('radio').count() === 2, 'Was drucken: gefilterte Liste oder alle');
await umf.getByRole('radio', { name: /^Alle/ }).click(); await a.waitForTimeout(300);
const b3 = await d2.locator('.druck-blatt-wurzel').evaluate((el) => el.shadowRoot?.textContent ?? '');
ok(/W3 Elektro/.test(b3) && /W1 Maler/.test(b3), 'Alle: auch die nicht gefilterten im Verzeichnis');
// Spalten frei wählen: Überschrift des Verzeichnisses anklicken
await d2.locator('.druck-blatt-wurzel').evaluate((el) => el.shadowRoot.querySelector('[data-stelle="liste"] h2, .liste h2').click());
const sw = d2.locator('.spaltenwahl-druck'); await sw.waitFor();
await sw.getByRole('checkbox', { name: 'Mobil', exact: true }).uncheck(); await a.waitForTimeout(200);
await sw.getByRole('checkbox', { name: 'Art', exact: true }).check(); await a.waitForTimeout(300);
const kopf = await d2.locator('.druck-blatt-wurzel').evaluate((el) => [...el.shadowRoot.querySelectorAll('.liste th')].map((t) => t.textContent));
ok(!kopf.includes('Mobil') && kopf.at(-1) === 'Art', 'Spalten wählen: Mobil weg, Art hinten dran – ' + kopf.join('|'));
// wie in der Spaltenwahl der Tabellen: ⋮⋮ ziehen ordnet (keine ↑ ↓ mehr)
ok(!(await sw.getByRole('button', { name: /nach oben|nach unten/ }).count()), 'Spalten im Ausdruck: keine Pfeilknöpfe');
await sw.locator('li', { hasText: /^\W*Art$/ }).locator('.griff').dragTo(sw.locator('li').first()); await a.waitForTimeout(300);
{ const k = await d2.locator('.druck-blatt-wurzel').evaluate((el) => [...el.shadowRoot.querySelectorAll('.liste th')].map((t) => t.textContent));
  ok(k[0] === 'Art', 'Spalte Art nach vorn gezogen – ' + k.join('|'));
  await sw.screenshot({ path: '/tmp/pruef/druckspalten.png' }); }
// Fenster verschieben und Größe ändern
const f0 = await d2.boundingBox(); const t = await d2.locator('.fenster-titel').boundingBox();
await a.mouse.move(t.x + 40, t.y + 8); await a.mouse.down(); await a.mouse.move(t.x + 140, t.y + 58, { steps: 5 }); await a.mouse.up();
const f1 = await d2.boundingBox();
ok(Math.abs(f1.x - f0.x - 100) < 3 && Math.abs(f1.y - f0.y - 50) < 3, 'Druckvorschau am Titel verschoben');
ok(await d2.evaluate((e) => getComputedStyle(e).resize) === 'both', 'Druckvorschau: Größe an der Ecke änderbar');
await d2.getByRole('button', { name: 'Schließen' }).click();
await a.screenshot({ path: '/tmp/pruef/wahl.png' });
ok(!fehler.length, fehler.length ? fehler.join('; ') : 'keine JavaScript-Fehler');
await br.close();
