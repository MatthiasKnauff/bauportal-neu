// Eigenschaften einer Position wie bisher (Reiter Weiteres · Menge): Rechenweg „= übernehmen“, Bedarf mit GP, entfällt, Schwerpunkt [S],
// Bezug nur auf Positionen desselben LV, neue Seite – läuft nach ava.mjs
import { datei } from './_datei.mjs';
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
// Regel 10.12.2026: vor dem Speichern wird der Ordner gezeigt – bestätigen
const ablegenBestaetigen = async (wo) => { const f = a.getByRole('dialog', { name: /^Ablegen – / });
  ok(await f.getByLabel('Ordner im Projektordner').waitFor({ timeout: 30000 }).then(() => true, () => false), `${wo}: Ordner wird vor dem Speichern gezeigt`);
  await f.getByRole('button', { name: 'Ablegen', exact: true }).click(); };
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name)), pr = lv.werte.projekt;
const lv2 = crypto.randomUUID(), id = () => crypto.randomUUID();
const B1 = [{ objekt: 'lv', art: 'anlegen', objektId: lv2, werte: { projekt: pr, nummer: '091', name: 'Prüf-LV Eigenschaften' } },
  ...[['01', 'titel', 'Mauerwerk', null], ['01.0010', 'normal', 'Wand 24', 10], ['01.0020', 'bedarf', 'Sturz', 2], ['01.0030', 'normal', 'Wand 11,5', 5]].map(([oz, art, k, ep]) => ({ objekt: 'lv_position', art: 'anlegen', objektId: id(), werte: { projekt: pr, lv: lv2, oz, art, kurztext: k, menge: art === 'titel' ? null : 1, einheit: art === 'titel' ? '' : 'm2', ep } }))];
await a.request.post(B + '/api/befehle', { data: { befehle: B1.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-lv', { hasText: 'Prüf-LV Eigenschaften' }).first().click(); await a.waitForTimeout(600);
const zeile = (t) => a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: t }).first();
const p = (k) => S.lv_position.find((x) => x.werte.lv === lv2 && x.werte.kurztext === k && !x.geloescht);
const fenster = a.locator('.schwebefenster').filter({ hasText: 'Eigenschaften' });
const karte = fenster.locator('.karte').first();
// wie bisher: „Eigenschaften“ öffnet ein Fenster mit allen Angaben (Wunsch 01.12.2026) – OK übernimmt
const eig = async (t) => { await zeile(t).hover(); await zeile(t).getByRole('button', { name: 'Eigenschaften' }).click(); await fenster.waitFor(); await a.waitForTimeout(300); };
const okKlick = async () => { await fenster.getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(400); };
const feld = (t) => karte.locator('.feld', { has: a.locator('label', { hasText: t }) }).first();
const reiter = async (t) => { await fenster.getByRole('tab', { name: t }).click(); await a.waitForTimeout(200); };

await eig('Wand 24'); await reiter('Allgemein');
// wie bisher: Rückgängig nimmt die Änderungen an diesem Eintrag zurück; ↓ blättert (nicht in Feldern); die Liste bleibt bedienbar
{ const t0 = await fenster.locator('.schwebefenster-kopf strong').innerText();
  await feld('Kurztext').locator('input').fill('Probe'); await feld('Kurztext').locator('input').press('Tab'); await a.waitForTimeout(300);
  await fenster.getByRole('button', { name: 'Rückgängig' }).click(); await a.waitForTimeout(300);
  ok(await feld('Kurztext').locator('input').inputValue() !== 'Probe', 'Rückgängig im Fenster: Kurztext wieder wie vorher');
  await fenster.getByRole('tab', { name: 'Allgemein' }).focus(); await a.keyboard.press('ArrowDown'); await a.waitForTimeout(300);
  ok(await fenster.locator('.schwebefenster-kopf strong').innerText() !== t0, 'Taste ↓ (nicht im Feld) blättert zur nächsten Position');
  await zeile('Wand 24').click({ position: { x: 150, y: 8 } }); await a.waitForTimeout(200);
  ok(await zeile('Wand 24').evaluate((e) => e.classList.contains('gewaehlt')) && await fenster.isVisible(), 'Liste bleibt bedienbar, das Fenster bleibt offen'); }
await okKlick();
// wie bisher: Reiter Allgemein · Weiteres · Menge · Grafik, feste Größe; Felder wie in jeder Karte
await eig('Wand 24');
ok((await fenster.getByRole('tab').allInnerTexts()).join('|') === 'Allgemein|Weiteres|Fenster & Türen|Fotos & Dokumente', 'Fenster: Reiter Allgemein · Weiteres · Fenster & Türen · Fotos & Dokumente (09.12.2026: Menge und Rechenweg stehen auf „Allgemein“)');
{ const b = await fenster.boundingBox(); const l = await feld('Kurztext').locator('label').boundingBox(), i = await feld('Kurztext').locator('input').boundingBox();
  ok(Math.abs(b.width - 760) < 4 && Math.abs(b.height - 640) < 4, `Fenster wie bisher frei beweglich, 760 × 640 (${Math.round(b.width)} × ${Math.round(b.height)})`);
  ok(l.x + l.width <= i.x && Math.abs((l.y + l.height / 2) - (i.y + i.height / 2)) < 14, 'Beschriftung links neben dem Feld (wie bisher, entschieden)'); }
await fenster.screenshot({ path: '/tmp/pruef/eig_allgemein.png' });
await reiter('Allgemein');
await feld('Rechenweg').locator('input').fill('2 × 12,40 × 2,75 – 3 × 1,01 × 2,13'); await feld('Rechenweg').locator('input').press('Enter'); await a.waitForTimeout(400);
ok(/= 61,746 m(2|²)/.test(await karte.innerText()), 'Rechenweg: Ergebnis unter dem Feld');
await karte.getByRole('button', { name: '= übernehmen' }).click(); await a.waitForTimeout(400);
S = await snap();
ok(p('Wand 24').werte.menge === 61.746, `= übernehmen: Menge ${p('Wand 24').werte.menge}`);
ok(!(await karte.getByRole('button', { name: '= übernehmen' }).count()), 'danach kein Knopf mehr (Menge stimmt)');
// Schwerpunkt, entfällt
await reiter('Weiteres'); await fenster.screenshot({ path: '/tmp/pruef/eig_weiteres.png' });
ok((await karte.locator('.karten-tabelle tbody tr').allInnerTexts()).map((t) => t.split('\t')[0].trim()).join('|').startsWith('DIN 276 (2018-12)|DIN 276-1 (2008-12) für die HOAI|Leistungsbereiche'), 'Weiteres: Kostengruppen als Tabelle – 2018, 2008 für die HOAI (1981 nur, wo gesetzt), Leistungsbereiche');
await karte.locator('.pos-schalter', { hasText: 'Schwerpunktposition' }).getByRole('switch').click(); await a.waitForTimeout(300);
// ‹ › blättert im Fenster zur nächsten Position (wie bisher ↑ ↓)
const t1 = await fenster.locator('.schwebefenster-kopf strong').first().innerText();
await fenster.getByRole('button', { name: 'Nächster Eintrag' }).click(); await a.waitForTimeout(300);
ok(/Sturz/.test(await fenster.locator('.schwebefenster-kopf strong').first().innerText()) && t1 !== await fenster.locator('.schwebefenster-kopf strong').first().innerText(), 'Fenster: › blättert zur nächsten Position');
await okKlick();
ok(await zeile('Wand 24').locator('.lvt-marke').count() === 1, 'Schwerpunkt: „S“ in der Zeile');
// Doppelklick wie bisher: Position → ihre Eigenschaften, Gliederungspunkt → seine; ein Feld ändern bleibt Anklicken + Tippen/F2
await zeile('Wand 11,5').locator('[data-spalte="kurztext"] .lvt-text').dblclick(); await fenster.waitFor(); await a.waitForTimeout(300);
ok(/Position[\s\S]*Wand 11,5/.test(await fenster.locator('.schwebefenster-kopf strong').first().innerText()) && !(await a.locator('.lvt-edit').count()), 'Doppelklick auf eine Position: Eigenschaften-Fenster, kein Feld im Bearbeiten');
await fenster.getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(300);
await zeile('Mauerwerk').locator('[data-spalte="kurztext"] .lvt-text').dblclick(); await fenster.waitFor(); await a.waitForTimeout(300);
ok(/Gliederungspunkt/.test(await fenster.locator('.schwebefenster-kopf strong').first().innerText()) && await fenster.getByRole('tab').count() === 0
  && /Dieser Gliederungspunkt ist ein Nachtrag/.test(await fenster.innerText()), 'Doppelklick auf einen Gliederungspunkt: Fenster wie bisher (Bezeichnung, Nachtrag, Nummer, Stand, Grund)');
await fenster.getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(300);
await eig('Wand 11,5');
ok(await fenster.getByRole('tab', { name: 'Weiteres' }).getAttribute('aria-selected') === 'true', 'Fenster merkt den Reiter (wieder „Weiteres“)');
await karte.locator('.pos-schalter', { hasText: 'Position entfällt' }).getByRole('switch').click(); await a.waitForTimeout(300);
await okKlick();
ok(await zeile('Wand 11,5').evaluate((e) => e.classList.contains('lvt-entfaellt')), 'entfällt: Zeile durchgestrichen');
ok(/entfällt/.test(await zeile('Wand 11,5').locator('[data-spalte="gp"]').innerText()), 'entfällt: GP „entfällt“');
// Bedarf mit GP: zählt dann in die Summe
const summe = async () => (await a.locator('.lvt-fuss [data-spalte="gp"], .lvt-summe [data-spalte="gp"]').first().innerText().catch(() => ''));
const vorher = await summe();
await eig('Sturz');
await karte.locator('.pos-schalter', { hasText: 'Mit Gesamtpreis' }).getByRole('switch').click(); await a.waitForTimeout(400);
S = await snap();
ok(p('Sturz').werte.mit_gp === true, 'Bedarf: „Mit Gesamtpreis“ gesetzt');
console.log('Summe', vorher, '→', await summe());
// Bezug: nur Positionen desselben LV
await feld('Bezug auf Position').locator('button, input').first().click(); await a.waitForTimeout(300);
const opts = await a.locator('[role="option"]').allInnerTexts();
ok(opts.some((t) => /Wand 24/.test(t)) && !opts.some((t) => /Malerarbeiten|Anstrich|Spachtel/i.test(t)), `Bezug: nur dieses LV (${opts.length} zur Wahl)`);
await a.keyboard.press('Escape'); await a.waitForTimeout(200);
ok(await fenster.isVisible(), 'Esc schließt nur die offene Auswahl, nicht das Fenster');
// Bezug wie GAEB (08.12.2026): Wiederholungsbeschreibung – die Karte sagt, was Ausdruck und GAEB daraus machen
await feld('Bezug auf Position').locator('button, input').first().click(); await a.waitForTimeout(300);
await a.locator('[role="option"]', { hasText: 'Wand 24' }).first().click(); await a.waitForTimeout(500);
ok(await karte.getByText('Wiederholungsbeschreibung zu 01.0010, jedoch').count() === 1, 'Bezug gewählt: Hinweis „Wiederholungsbeschreibung zu 01.0010, jedoch“');
await reiter('Allgemein');
await karte.locator('textarea').first().click({ button: 'right' }); await a.waitForTimeout(200);
ok(await a.getByRole('menuitem', { name: 'Bietertextergänzung einfügen …' }).count() === 1, 'Fenster: Kontextmenü am Langtext bietet die Bietertextergänzung (wie in der Zeile)');
await a.keyboard.press('Escape'); await a.waitForTimeout(200);
// Drag & Drop: ein Foto ins Fenster gezogen gehört zur Position im Fenster
{ const vor = await fenster.locator('.schwebefenster-kopf strong').innerText();
  await fenster.evaluate((el) => { const dt = new DataTransfer(); const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
    dt.items.add(new File([png], 'foto.png', { type: 'image/png' })); for (const t of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt })); });
  // hängt an der Position im Fenster; der Ordner wird vor dem Speichern gezeigt (Regel 10.12.2026)
  await ablegenBestaetigen('Drag & Drop');
  let dok = null; for (let n = 0; n < 40 && !dok; n++) { await a.waitForTimeout(500); dok = (await snap()).dokument?.find((x) => !x.geloescht && x.werte.bezug && x.werte.name && /foto/i.test(String(x.werte.name))); }
  const pos = (await snap()).lv_position.find((x) => x.id === dok?.werte.bezug);
  ok(!!dok && vor.includes(String(pos?.werte.kurztext ?? '§')), 'Drag & Drop: Foto ins Fenster gezogen – hängt an dieser Position');
  // Ordner nach der Ablageregel „Fotos an LV-Positionen“ (Entscheidung 07.12.2026): neben das LV des Gewerks, Unterordner Fotos – nie „Positionen/Fotos“
  ok(dok?.werte.ort !== 'ablage' || /Leistungsverzeichnisse\/LV [^/]*\/Fotos\//.test(String(dok?.werte.pfad)), 'LV-Foto im Ordner des LV: ' + dok?.werte.ort + ' ' + dok?.werte.pfad); }
await reiter('Fotos & Dokumente');
ok(await karte.getByText(/Foto/).count() > 0, 'Reiter Foto: Fotos und Skizzen');
// „Neu“ im Fenster: neue Position darunter, das Fenster zeigt sie
const vorNeu = (await snap()).lv_position.filter((x) => x.werte.lv === lv2 && !x.geloescht).length;
await fenster.getByRole('button', { name: 'Neu', exact: true }).click(); await a.waitForTimeout(500);
ok((await snap()).lv_position.filter((x) => x.werte.lv === lv2 && !x.geloescht).length === vorNeu + 1 && /Neue Position/.test(await fenster.locator('.schwebefenster-kopf strong').first().innerText()), 'Fenster: „Neu“ legt eine Position darunter an und zeigt sie');
await a.screenshot({ path: '/tmp/pruef/posweiteres.png' });
await okKlick();
// Foto / Skizze zur Position: über die Karte, gehört zur Position, steht im Ausdruck unter dem Langtext
await eig('Wand 24');
await reiter('Fotos & Dokumente');
ok(!(await karte.locator('.pos-bilder > summary').count()) && await karte.locator('.pos-bilder').getByRole('button', { name: 'Foto oder Dokument' }).count() === 1, 'Reiter Foto: ohne Aufklappen');
await datei(a, karte.locator('.pos-bilder').getByRole('button', { name: 'Foto oder Dokument' }), '/tmp/pruef/skizze.png');
await ablegenBestaetigen('im Fenster');
for (let n = 0; n < 40 && !(await karte.locator('.pos-bilder .dok-kachel').count()); n++) await a.waitForTimeout(500);
S = await snap();
const dk = (S.dokument ?? []).find((d) => d.werte.bezug === p('Wand 24').id && !d.geloescht);
ok(dk && dk.werte.bezug_objekt === 'lv_position', 'Dokument gehört zur Position');
ok(await karte.locator('.pos-bilder .dok-kachel').count() === 1, 'Fenster: Foto mit Vorschaubild');
await okKlick();
// rechts steht wie bisher die kurze Karte (ohne Fotos) – die Fotos stehen im Fenster „Eigenschaften“ (Details bearbeiten …)
// Ausdruck: [S] und Merktext
const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: lv2 } });
const fs = await import('node:fs'), { execFileSync } = await import('node:child_process');
fs.writeFileSync('/tmp/pruef/posweiteres.pdf', await r.body());
const h = execFileSync('pdftotext', ['-layout', '/tmp/pruef/posweiteres.pdf', '-']).toString();
execFileSync('pdfimages', ['-list', '/tmp/pruef/posweiteres.pdf']).toString().split('\n').length > 3 ? ok(true, 'Ausdruck: Bild der Position im PDF') : ok(false, 'Ausdruck: Bild der Position im PDF');
ok(/Wand 24 \[S\]/.test(h) && /Position entfällt/.test(h) && /mit Gesamtpreis/.test(h), 'Ausdruck: [S], entfällt, mit Gesamtpreis');
ok(/Bezugsbeschreibung/.test(h) && /Wiederholungsbeschreibung zu 01\.0010, jedoch/.test(h), 'Ausdruck: Bezugsbeschreibung und Wiederholungsbeschreibung gekennzeichnet');
// Löschen an der Position (Wunsch 07.12.2026): × an der Kachel – liegt das Original im Projektordner, geht es dort in den Papierkorb
await eig('Wand 24'); await reiter('Fotos & Dokumente');
{ const n0 = await karte.locator('.pos-bilder .dok-kachel').count();
  await karte.locator('.pos-bilder .dok-weg').first().click();
  // liegt das Original im Projektordner: Rückfrage (08.12.2026) – Hauptknopf „Auch im Verzeichnis löschen“
  { const f = a.getByRole('button', { name: 'Auch im Verzeichnis löschen' }); await a.waitForTimeout(400);
    if (await f.count()) { ok(await a.getByRole('button', { name: 'Nur von der Position lösen' }).count() === 1 && await f.evaluate((b) => b.classList.contains('haupt')), 'Rückfrage: auch im Verzeichnis löschen (Vorgabe) oder nur lösen'); await f.click(); } }
  for (let n = 0; n < 20 && (await karte.locator('.pos-bilder .dok-kachel').count()) === n0; n++) await a.waitForTimeout(500);
  ok(await karte.locator('.pos-bilder .dok-kachel').count() === n0 - 1, 'Foto an der Position gelöscht');
  const d2 = (await snap()).dokument.find((d) => d.id === dk.id);
  ok(d2 && (d2.geloescht || String(d2.werte.pfad ?? '').startsWith('_Papierkorb/')), 'Dokument gelöscht bzw. Original im Papierkorb: ' + (d2?.geloescht ? 'gelöscht' : d2?.werte.pfad));
  await okKlick(); }
// Rückfrage beim Löschen (08.12.2026): liegt das Original im Projektordner, fragt das Bauportal – „Auch im Verzeichnis löschen“ ist die Vorgabe,
// „Nur von der Position lösen“ lässt die Datei, wo sie ist
{ await eig('Wand 24'); await reiter('Fotos & Dokumente');
  const kacheln = karte.locator('.pos-bilder .dok-kachel');
  await datei(a, karte.locator('.pos-bilder').getByRole('button', { name: 'Foto oder Dokument' }), '/tmp/pruef/skizze.png'); await ablegenBestaetigen('Rückfrage beim Löschen');
  for (let n = 0; n < 40 && !(await kacheln.count()); n++) await a.waitForTimeout(500);
  const d = (await snap()).dokument.filter((x) => !x.geloescht && x.werte.bezug === p('Wand 24').id).at(-1);
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'dokument', art: 'aendern', objektId: d.id, werte: { ort: 'ablage', pfad: 'Fotos/skizze.png' } }] } });
  await a.waitForTimeout(1200);
  await karte.locator('.pos-bilder .dok-weg').first().click();
  const auch = a.getByRole('button', { name: 'Auch im Verzeichnis löschen' }), nur = a.getByRole('button', { name: 'Nur von der Position lösen' }); await auch.waitFor();
  ok(await auch.evaluate((b) => b.classList.contains('haupt')) && await nur.count() === 1, 'Rückfrage: „Auch im Verzeichnis löschen“ ist die Vorgabe');
  await nur.click(); await a.waitForTimeout(1000);
  const d2 = (await snap()).dokument.find((x) => x.id === d.id);
  ok(await kacheln.count() === 0 && !d2.geloescht && !d2.werte.bezug && !d2.werte.bezug_objekt && d2.werte.pfad === 'Fotos/skizze.png', 'nur gelöst: nicht mehr an der Position, das Dokument bleibt im Ordner – ' + JSON.stringify([await kacheln.count(), d2.geloescht, d2.werte.bezug, d2.werte.bezug_objekt, d2.werte.pfad]));
  await okKlick(); }
// dieselbe Rückfrage, wenn die ganze Position gelöscht wird (08.12.2026) – die Knöpfe stehen in einer Zeile
{ await eig('Wand 11,5'); await reiter('Fotos & Dokumente');
  const kacheln = karte.locator('.pos-bilder .dok-kachel');
  await datei(a, karte.locator('.pos-bilder').getByRole('button', { name: 'Foto oder Dokument' }), '/tmp/pruef/skizze.png'); await ablegenBestaetigen('Rückfrage beim Löschen');
  for (let n = 0; n < 40 && !(await kacheln.count()); n++) await a.waitForTimeout(500);
  const pos = p('Wand 11,5'), d = (await snap()).dokument.filter((x) => !x.geloescht && x.werte.bezug === pos.id).at(-1);
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'dokument', art: 'aendern', objektId: d.id, werte: { ort: 'ablage', pfad: 'Fotos/wand.png' } }] } });
  await okKlick(); await a.waitForTimeout(800);
  await zeile('Wand 11,5').click(); await a.keyboard.press('Delete');
  const auch = a.getByRole('button', { name: 'Auch im Verzeichnis löschen' }), behalten = a.getByRole('button', { name: 'Dateien behalten' }); await auch.waitFor();
  const y = await Promise.all([a.getByRole('dialog').last().getByRole('button', { name: 'Abbrechen' }), behalten, auch].map(async (b) => Math.round((await b.boundingBox()).y)));
  ok(y[0] === y[1] && y[1] === y[2], 'Position löschen: Rückfrage, drei Knöpfe in einer Zeile ' + y.join('/'));
  await behalten.click(); await a.waitForTimeout(1000);
  const S2 = await snap(), d2 = S2.dokument.find((x) => x.id === d.id);
  ok(S2.lv_position.find((x) => x.id === pos.id).geloescht && !d2.geloescht && !d2.werte.bezug && d2.werte.pfad === 'Fotos/wand.png', 'Dateien behalten: Position gelöscht, die Datei bleibt im Ordner'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
