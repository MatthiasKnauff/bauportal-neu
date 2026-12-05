// Kontextmenü im LV wie bisher (ava-kontext.js): Eigenschaften, Neu darunter ▸ (Hinweistext), Ausschneiden/Einfügen, Art ▸ mit ✓,
// Gliederungspunkt umbenennen, vergeben: Auftrag ▸ Nachtrag aus dieser Position · In der Aufmaßprüfung zeigen – läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name) && x.werte.status === 'vergeben'), pr = lv.werte.projekt;
const lv2 = crypto.randomUUID(), id = () => crypto.randomUUID();
const B1 = [{ objekt: 'lv', art: 'anlegen', objektId: lv2, werte: { projekt: pr, nummer: '092', name: 'Prüf-LV Menü' } },
  ...[['01', 'titel', 'Mauerwerk'], ['01.0010', 'normal', 'Wand 24'], ['01.0020', 'normal', 'Wand 11,5'], ['02', 'titel', 'Putz'], ['02.0010', 'normal', 'Innenputz']].map(([oz, art, k]) => ({ objekt: 'lv_position', art: 'anlegen', objektId: id(), werte: { projekt: pr, lv: lv2, oz, art, kurztext: k, menge: art === 'titel' ? null : 1, einheit: art === 'titel' ? '' : 'm2' } }))];
await a.request.post(B + '/api/befehle', { data: { befehle: B1.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-lv', { hasText: 'Prüf-LV Menü' }).first().click(); await a.waitForTimeout(600);
const zeile = (t) => a.locator('.lvt-zeilen .lvt-zeile[data-id]', { hasText: t }).first();
const menu = a.locator('.kontextmenue');
const punkte = async () => (await menu.locator('[role=menuitem]').evaluateAll((L) => L.map((b) => { const c = b.cloneNode(true); c.querySelectorAll('.km-kuerzel').forEach((k) => k.remove()); return c.textContent; }))).map((t) => t.trim());   // ohne die Tastenkürzel rechts
const p = (k, l = lv2) => S.lv_position.filter((x) => x.werte.lv === l && x.werte.kurztext === k && !x.geloescht);

await zeile('Wand 24').click({ button: 'right' }); await a.waitForTimeout(200);
let P = await punkte(); console.log('Position:', P.join(' | '));
ok(P.length <= 9 && P[0] === 'Eigenschaften …' && P.includes('Neu darunter ▸') && P.includes('Ausschneiden') && P.includes('Art ▸'), 'Position: Menü wie bisher, höchstens 9');
await menu.getByRole('menuitem', { name: 'Art ▸' }).click(); await a.waitForTimeout(150);
P = await punkte(); ok(P.some((t) => t.startsWith('✓ Normal')), `Art ▸: ✓ bei der aktuellen (${P[0]})`);
await menu.getByRole('menuitem', { name: /^Bedarf/ }).click(); await a.waitForTimeout(300);
S = await snap(); ok(p('Wand 24')[0]?.werte.art === 'bedarf', 'Art ▸ Bedarf gesetzt');
await zeile('Wand 24').click({ button: 'right' }); await menu.getByRole('menuitem', { name: 'Neu darunter ▸' }).click(); await a.waitForTimeout(150);
await menu.getByRole('menuitem', { name: 'Hinweistext' }).click(); await a.waitForTimeout(300); await a.keyboard.press('Escape'); await a.waitForTimeout(200);
S = await snap(); const h = S.lv_position.find((x) => x.werte.lv === lv2 && x.werte.art === 'hinweis' && !x.geloescht);
ok(h && h.werte.oz > '01.0010' && h.werte.oz < '02', `Neu darunter ▸ Hinweistext (${h?.werte.oz})`);
// Ausschneiden → unter „Innenputz“ einfügen
await zeile('Wand 11,5').click({ button: 'right' }); await menu.getByRole('menuitem', { name: 'Ausschneiden' }).click(); await a.waitForTimeout(300);
await zeile('Innenputz').click({ button: 'right' }); await menu.getByRole('menuitem', { name: 'Einfügen darunter' }).click(); await a.waitForTimeout(400);
S = await snap(); ok(p('Wand 11,5').length === 1 && p('Wand 11,5')[0].werte.oz.startsWith('02.'), `Ausschneiden + Einfügen: verschoben (${p('Wand 11,5')[0]?.werte.oz})`);
// Gliederungspunkt
await zeile('Putz').click({ button: 'right' }); await a.waitForTimeout(150);
P = await punkte(); console.log('Gliederungspunkt:', P.join(' | '));
ok(P.length <= 9 && P.includes('Umbenennen') && P.includes('Neu darin ▸') && P.includes('Kopieren (mit Inhalt)') && P.includes('Langtexte darin zeigen'), 'Gliederungspunkt: Menü wie bisher');
await menu.getByRole('menuitem', { name: 'Umbenennen' }).click(); await a.waitForTimeout(200);
await a.keyboard.type('Putzarbeiten'); await a.keyboard.press('Enter'); await a.waitForTimeout(300);
S = await snap(); ok(p('Putzarbeiten').length === 1, 'Umbenennen');
// Eigenschaften
await zeile('Innenputz').click({ button: 'right' }); await menu.getByRole('menuitem', { name: 'Eigenschaften …' }).click(); await a.waitForTimeout(300);
{ const f = a.locator('.schwebefenster').filter({ hasText: 'Eigenschaften' }); await f.waitFor();
  ok(/Innenputz/.test(await f.locator('.schwebefenster-kopf strong').innerText()), 'Eigenschaften: Fenster mit der Karte der Position (wie bisher)');
  await f.getByRole('button', { name: 'Schließen', exact: true }).click(); await a.waitForTimeout(300); }
// vergebenes LV: Auftrag ▸
await a.locator('.lvt-lv', { hasText: lv.werte.name }).first().click(); await a.waitForTimeout(600);
const erste = a.locator('.lvt-zeilen .lvt-zeile[data-id]:not(.titel)').first(); const k = (await erste.locator('.lvt-text').innerText()).trim();
await erste.click({ button: 'right' }); await a.waitForTimeout(150);
P = await punkte(); console.log('vergeben:', P.join(' | '));
ok(P.includes('Auftrag ▸') && !P.includes('Ausschneiden') && !P.some((t) => /löschen/.test(t)), 'vergeben: Auftrag ▸, nichts an der Gliederung');
await menu.getByRole('menuitem', { name: 'Auftrag ▸' }).click(); await menu.getByRole('menuitem', { name: 'Nachtrag aus dieser Position' }).click(); await a.waitForTimeout(500);
S = await snap();
const nt = S.lv_position.find((x) => x.werte.lv === lv.id && x.werte.nachtrag && x.werte.art === 'normal' && !x.geloescht && /^wie Pos\./.test(x.werte.kurztext));
ok(nt && nt.werte.bezug && nt.werte.ep != null, `Nachtrag aus Position: ${nt?.werte.kurztext} · EP ${nt?.werte.ep}`);
await erste.click({ button: 'right' }); await menu.getByRole('menuitem', { name: 'Auftrag ▸' }).click(); await menu.getByRole('menuitem', { name: 'In der Aufmaßprüfung zeigen' }).click(); await a.waitForTimeout(800);
ok(/Aufmaß/.test(await a.locator('.bereich-aktiv, [aria-current="page"], .ansicht-aktiv').first().innerText().catch(() => '')) || /Aufmaßprüfung/.test(await a.title()) || await a.locator('.am-einlesen, .rechnungsleiste').count() > 0, 'In der Aufmaßprüfung zeigen: Ansicht gewechselt');
const mark = a.locator('.lvt-zeile.gewaehlt', { hasText: k });
ok(await mark.count() >= 1, `… und die Position markiert (${k})`);
await a.screenshot({ path: '/tmp/pruef/lvmenue.png' });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
