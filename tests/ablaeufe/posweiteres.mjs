// Eigenschaften einer Position wie bisher (Reiter Weiteres · Menge): Rechenweg „= übernehmen“, Bedarf mit GP, entfällt, Schwerpunkt [S],
// Bezug nur auf Positionen desselben LV, neue Seite – läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name)), pr = lv.werte.projekt;
const lv2 = crypto.randomUUID(), id = () => crypto.randomUUID();
const B1 = [{ objekt: 'lv', art: 'anlegen', objektId: lv2, werte: { projekt: pr, nummer: '091', name: 'Prüf-LV Eigenschaften' } },
  ...[['01', 'titel', 'Mauerwerk', null], ['01.0010', 'normal', 'Wand 24', 10], ['01.0020', 'bedarf', 'Sturz', 2], ['01.0030', 'normal', 'Wand 11,5', 5]].map(([oz, art, k, ep]) => ({ objekt: 'lv_position', art: 'anlegen', objektId: id(), werte: { projekt: pr, lv: lv2, oz, art, kurztext: k, menge: art === 'titel' ? null : 1, einheit: art === 'titel' ? '' : 'm2', ep } }))];
await a.request.post(B + '/api/befehle', { data: { befehle: B1.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-lv', { hasText: 'Prüf-LV Eigenschaften' }).first().click(); await a.waitForTimeout(600);
const zeile = (t) => a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: t }).first();
const p = (k) => S.lv_position.find((x) => x.werte.lv === lv2 && x.werte.kurztext === k && !x.geloescht);
const karte = a.locator('.karte').first();
const feld = (t) => karte.locator('.feld', { has: a.locator('label', { hasText: t }) }).first();

// Rechenweg → = übernehmen
await zeile('Wand 24').hover(); await zeile('Wand 24').getByRole('button', { name: 'Eigenschaften' }).click(); await a.waitForTimeout(400);
await feld('Rechenweg der Menge').locator('input').fill('2 × 12,40 × 2,75 – 3 × 1,01 × 2,13'); await feld('Rechenweg der Menge').locator('input').press('Enter'); await a.waitForTimeout(400);
ok(/= 61,746 m2/.test(await karte.innerText()), 'Rechenweg: Ergebnis unter dem Feld');
await karte.getByRole('button', { name: '= übernehmen' }).click(); await a.waitForTimeout(400);
S = await snap();
ok(p('Wand 24').werte.menge === 61.746, `= übernehmen: Menge ${p('Wand 24').werte.menge}`);
ok(!(await karte.getByRole('button', { name: '= übernehmen' }).count()), 'danach kein Knopf mehr (Menge stimmt)');
// Schwerpunkt, entfällt
await feld('Schwerpunktposition').getByRole('switch').click(); await a.waitForTimeout(300);
ok(await zeile('Wand 24').locator('.lvt-marke').count() === 1, 'Schwerpunkt: „S“ in der Zeile');
await zeile('Wand 11,5').hover(); await zeile('Wand 11,5').getByRole('button', { name: 'Eigenschaften' }).click(); await a.waitForTimeout(400);
await feld('Position entfällt').getByRole('switch').click(); await a.waitForTimeout(300);
ok(await zeile('Wand 11,5').evaluate((e) => e.classList.contains('lvt-entfaellt')), 'entfällt: Zeile durchgestrichen');
ok(/entfällt/.test(await zeile('Wand 11,5').locator('[data-spalte="gp"]').innerText()), 'entfällt: GP „entfällt“');
// Bedarf mit GP: zählt dann in die Summe
const summe = async () => (await a.locator('.lvt-fuss [data-spalte="gp"], .lvt-summe [data-spalte="gp"]').first().innerText().catch(() => ''));
const vorher = await summe();
await zeile('Sturz').hover(); await zeile('Sturz').getByRole('button', { name: 'Eigenschaften' }).click(); await a.waitForTimeout(400);
await feld('Mit Gesamtpreis').getByRole('switch').click(); await a.waitForTimeout(400);
S = await snap();
ok(p('Sturz').werte.mit_gp === true, 'Bedarf: „Mit Gesamtpreis“ gesetzt');
console.log('Summe', vorher, '→', await summe());
// Bezug: nur Positionen desselben LV
await feld('Bezug auf Position').locator('button, input').first().click(); await a.waitForTimeout(300);
const opts = await a.locator('[role="option"]').allInnerTexts();
ok(opts.some((t) => /Wand 24/.test(t)) && !opts.some((t) => /Malerarbeiten|Anstrich|Spachtel/i.test(t)), `Bezug: nur dieses LV (${opts.length} zur Wahl)`);
await a.keyboard.press('Escape');
await a.screenshot({ path: '/tmp/pruef/posweiteres.png' });
// Foto / Skizze zur Position: über die Karte, gehört zur Position, steht im Ausdruck unter dem Langtext
await zeile('Wand 24').hover(); await zeile('Wand 24').getByRole('button', { name: 'Eigenschaften' }).click(); await a.waitForTimeout(400);
await karte.locator('.pos-bilder input[type=file]').setInputFiles('/tmp/pruef/skizze.png');
const dlg = a.locator('.dialog, [role=dialog]').filter({ hasText: 'Ablegen' }).last();
await dlg.getByText('gehört zu: Position 01.0010 Wand 24').waitFor({ timeout: 20000 });
ok(/Foto \/ Skizze zur Position/.test(await dlg.innerText()), 'Ablegen: Art „Foto / Skizze zur Position“ vorgegeben');
await dlg.getByRole('button', { name: 'Ablegen', exact: true }).click(); await a.waitForTimeout(1500);
S = await snap();
const dk = (S.dokument ?? []).find((d) => d.werte.bezug === p('Wand 24').id && !d.geloescht);
ok(dk && dk.werte.bezug_objekt === 'lv_position', 'Dokument gehört zur Position');
ok(await karte.locator('.pos-bilder .dok-kachel').count() === 1, 'Karte: Vorschaubild unter dem Langtext');
// Ausdruck: [S] und Merktext
const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: lv2 } });
const fs = await import('node:fs'), { execFileSync } = await import('node:child_process');
fs.writeFileSync('/tmp/pruef/posweiteres.pdf', await r.body());
const h = execFileSync('pdftotext', ['-layout', '/tmp/pruef/posweiteres.pdf', '-']).toString();
execFileSync('pdfimages', ['-list', '/tmp/pruef/posweiteres.pdf']).toString().split('\n').length > 3 ? ok(true, 'Ausdruck: Bild der Position im PDF') : ok(false, 'Ausdruck: Bild der Position im PDF');
ok(/Wand 24 \[S\]/.test(h) && /Position entfällt/.test(h) && /mit Gesamtpreis/.test(h), 'Ausdruck: [S], entfällt, mit Gesamtpreis');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
