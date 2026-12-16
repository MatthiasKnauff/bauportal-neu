// LV aus einer Datei (PDF): Vorschlag links, Dokument rechts (Zeile anklicken übernimmt sie), weiter wie beim Excel-Einlesen,
// Datei beim LV abgelegt; Angebot auf Papier: Preise über die OZ – läuft nach ava.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
// kleine PDF mit Textebene: Spalten über Leerraum (Td je Wort)
const pdf = (zeilen) => {
  const strom = 'BT /F1 10 Tf ' + zeilen.map((z, k) => z.map(([x, t]) => `1 0 0 1 ${x} ${790 - k * 16} Tm (${t}) Tj`).join(' ')).join(' ') + ' ET';
  const teile = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let aus = '%PDF-1.4\n'; const st = [];
  teile.forEach((t, i) => { st.push(aus.length); aus += `${i + 1} 0 obj\n${t}\nendobj\n`; });
  const x = aus.length;
  aus += `xref\n0 ${teile.length + 1}\n0000000000 65535 f \n` + st.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(aus + `trailer\n<< /Size ${teile.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`, 'latin1');
};
fs.writeFileSync('/tmp/pruef/lv-dokument.pdf', pdf([
  [[50, '01'], [110, 'Erdarbeiten']],
  [[50, '01.0010'], [110, 'Oberboden abtragen'], [330, '120,00'], [380, 'm2']],
  [[110, 'Dicke 20 cm, seitlich lagern']],
  [[50, '01.0020'], [110, 'Baugrube ausheben'], [330, '45,50'], [380, 'm3']],
  [[50, '02'], [110, 'Mauerarbeiten']],
  [[50, '02.0010'], [110, 'Wand 24 cm'], [330, '80'], [380, 'm2']],
  [[110, 'Zusatz: Sockel abdichten']]]));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv0 = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name)), pr = lv0.werte.projekt;
const lv2 = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: lv2, werte: { projekt: pr, nummer: '094', name: 'Prüf-LV Datei' } }] } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.locator('.lvt-lv', { hasText: 'Prüf-LV Datei' }).first().click(); await a.waitForTimeout(500);
const [wahl] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Import' }).click()]);
ok(await a.locator('.kontextmenue').count() === 0, 'Import: ein Knopf, gleich die Dateiwahl (Art nach der Endung)');
await wahl.setFiles('/tmp/pruef/lv-dokument.pdf');
const d = a.getByRole('dialog').filter({ hasText: 'LV aus dem Dokument' }); await d.waitFor({ timeout: 60000 });
const liste = d.locator('.lvd-vorschlag li');
ok(await liste.count() === 5 && /Erkannt: 3 Positionen, 2 Titel/.test(await d.innerText()), `Vorschlag: 3 Positionen, 2 Titel (${await liste.count()})`);
ok(await d.locator('.lvd-seite img').count() === 1 && await d.locator('.lvd-zeile').count() >= 7, 'rechts das Dokument mit anklickbaren Zeilen');
// „Zusatz: Sockel abdichten“ als eigene Position unter „Wand 24 cm“
await liste.nth(4).click();
await d.locator('.lvd-zeile[title="Zusatz: Sockel abdichten"]').click();
ok(await liste.count() === 6 && (await liste.nth(5).locator('.lvd-kurz').inputValue()) === 'Zusatz: Sockel abdichten', 'Zeile angeklickt: neue Position unter der markierten');
await liste.nth(2).locator('input[type=checkbox]').uncheck();   // „Baugrube“ nicht übernehmen
await d.getByRole('button', { name: /^Weiter/ }).click();
const e = a.getByRole('dialog').filter({ hasText: 'Excel einlesen' }); await e.waitFor();
ok(/2 Titel, 3 Positionen/.test(await e.innerText()), 'weiter wie beim Excel-Einlesen: Vorschau');
await a.screenshot({ path: '/tmp/pruef/lvdatei.png' }); await e.getByRole('button', { name: /Übernehmen/ }).click(); await a.waitForTimeout(600);
// danach: Datei beim LV ablegen (der Ablage-Dialog)
const ab = a.getByRole('dialog').filter({ hasText: 'Ablegen' }); await ab.waitFor({ timeout: 20000 });
ok(/gehört zu: LV 094 Prüf-LV Datei/.test(await ab.innerText()), 'Datei beim LV ablegen');
await ab.getByRole('button', { name: 'Ablegen', exact: true }).click(); await a.waitForTimeout(1200);
S = await snap();
const P = S.lv_position.filter((x) => x.werte.lv === lv2 && !x.geloescht);
const ob = P.find((x) => x.werte.kurztext === 'Oberboden abtragen');
ok(P.length === 5 && ob?.werte.menge === 120 && ob?.werte.einheit === 'm²' && /Dicke 20 cm/.test(ob?.werte.langtext ?? '') && !P.some((x) => /Baugrube/.test(x.werte.kurztext)), `LV angelegt (${P.length} Zeilen, Menge, Langtext)`);
ok(S.dokument.some((x) => !x.geloescht && x.werte.bezug === lv2), 'Dokument liegt beim LV');
// wie bisher: rechts der Reiter „Dokument“ – das Dokument selbst, „Erkannte übernehmen …“ liest es im selben Fenster (ohne es noch einmal abzulegen)
{ const r = a.locator('.platz-rechts');
  await r.getByRole('tab', { name: 'Dokument' }).click(); await r.locator('.pdf-ansicht canvas').first().waitFor({ timeout: 15000 });
  ok(JSON.stringify(await r.getByRole('tab').allInnerTexts()).startsWith('["Details","Dokument","Kataloge"'), 'Reiter rechts: ' + (await r.getByRole('tab').allInnerTexts()).join(' · '));
  await r.getByRole('button', { name: 'Erkannte übernehmen …' }).click();
  const f = a.getByRole('dialog', { name: /^LV aus dem Dokument/ }); await f.waitFor({ timeout: 20000 });
  ok(await f.getByText('Datei beim LV ablegen').count() === 0, 'Erkannte übernehmen: Vorschlag aus dem Dokument, ohne erneutes Ablegen');
  await f.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
  const v = a.getByRole('dialog').filter({ hasText: 'verwerfen' }); if (await v.count()) await v.getByRole('button', { name: /Verwerfen/ }).click();
  await r.getByRole('tab', { name: 'Details' }).click(); }
// Drag & Drop: einen Scan ins LV ziehen = Import (nach der Endung) – mit „Datei beim LV ablegen“ und „Preise als Schätzpreis“
{ const b64 = fs.readFileSync('/tmp/pruef/lv-dokument.pdf').toString('base64');
  await a.locator('.lvt-tabelle').evaluate((el, b64) => {
    const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'scan.pdf', { type: 'application/pdf' }));
    for (const t of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, b64);
  const f = a.getByRole('dialog', { name: /^LV aus dem Dokument/ }); await f.waitFor({ timeout: 30000 });
  ok(await f.getByText('Datei beim LV ablegen').count() === 1 && await f.getByText('Preise als Schätzpreis').count() === 1, 'Drag & Drop ins LV: Fenster mit „Datei beim LV ablegen“ und „Preise als Schätzpreis“');
  await f.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
  const v = a.getByRole('dialog').filter({ hasText: 'verwerfen' }); if (await v.count()) await v.getByRole('button', { name: /Verwerfen/ }).click(); }
// Angebot auf Papier: Preise über die OZ
const k = S.kontakt.find((x) => !x.geloescht && x.werte.art === 'firma'), an = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'anlegen', objektId: an, werte: { projekt: pr, lv: lv2, bieter: k.id } }] } });
fs.writeFileSync('/tmp/pruef/angebot.pdf', pdf([[[50, '01.0010'], [110, 'Oberboden abtragen'], [300, '120,00'], [350, 'm2'], [420, '4,50'], [500, '540,00']],
  [[50, '02.0010'], [110, 'Wand 24 cm'], [300, '80,00'], [350, 'm2'], [420, '65,00'], [500, '5.200,00']]]));
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.locator('.lvt-tabelle').waitFor(); await a.waitForTimeout(400);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Import' }).click();
await a.locator('.kontextmenue').getByRole('menuitem', { name: /Angebot aus PDF, Scan/ }).click();
const f = a.getByRole('dialog').filter({ hasText: 'Angebot einlesen' }); await f.waitFor();
const [w2] = await Promise.all([a.waitForEvent('filechooser'), f.getByRole('button', { name: 'PDF, Scan, Foto oder Word …' }).click()]);
await w2.setFiles('/tmp/pruef/angebot.pdf');
await f.getByText(/Erkannt: 2 Positionen/).waitFor({ timeout: 60000 });
ok(/2 Positionen passen über die OZ/.test(await f.innerText()), 'Kette: LV gewählt, 2 Positionen passen');
const firma = f.locator('.kette-glied').nth(1).locator('.auswahlliste-knopf');
{ await firma.click(); await a.getByRole('option', { name: new RegExp(k.werte.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click(); }
await f.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(600);
S = await snap();
const pr2 = S.angebot_preis.filter((x) => x.werte.angebot === an && !x.geloescht).map((x) => x.werte.ep).sort((x, y) => x - y);
ok(JSON.stringify(pr2) === '[4.5,65]', `Angebot auf Papier: Preise ${JSON.stringify(pr2)}`);
// Angebot ohne LV: das LV entsteht aus dem Angebot (Kette LV → Angebot)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Angebot', exact: true }).click();
const g = a.getByRole('dialog').filter({ hasText: 'Angebot einlesen' }); await g.waitFor();
await g.locator('.kette-glied').first().locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Neues LV aus dem Angebot' }).click();
const [w4] = await Promise.all([a.waitForEvent('filechooser'), g.getByRole('button', { name: 'PDF, Scan, Foto oder Word …' }).click()]);
await w4.setFiles('/tmp/pruef/angebot.pdf');
await g.getByText(/Erkannt: 2 Positionen/).waitFor({ timeout: 60000 });
await g.getByLabel('Bezeichnung').fill('Aus Angebot');
const k2 = S.kontakt.filter((x) => !x.geloescht && x.werte.art === 'firma')[1] ?? k;
await g.locator('.kette-glied').nth(1).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: new RegExp(k2.werte.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click();
await a.screenshot({ path: '/tmp/pruef/angebotkette.png' });
await g.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(800);
S = await snap();
const nl = S.lv.find((x) => !x.geloescht && x.werte.name === 'Aus Angebot');
const np = nl ? S.lv_position.filter((x) => !x.geloescht && x.werte.lv === nl.id) : [];
const na = nl ? S.angebot.find((x) => !x.geloescht && x.werte.lv === nl.id) : null;
const npr = na ? S.angebot_preis.filter((x) => !x.geloescht && x.werte.angebot === na.id).map((x) => x.werte.ep).sort((x, y) => x - y) : [];
ok(nl && np.length === 2 && na?.werte.bieter === k2.id && JSON.stringify(npr) === '[4.5,65]', `Angebot ohne LV: LV „Aus Angebot“ mit ${np.length} Positionen, Angebot mit Preisen ${JSON.stringify(npr)}`);
// Angebot ohne Ausschreibung gleich vergeben (16.12.2026): Preise vorher prüfen und ändern
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Angebot', exact: true }).click();
{ const h = a.getByRole('dialog').filter({ hasText: 'Angebot einlesen' }); await h.waitFor();
  await h.locator('.kette-glied').first().locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Neues LV aus dem Angebot' }).click();
  const [w5] = await Promise.all([a.waitForEvent('filechooser'), h.getByRole('button', { name: 'PDF, Scan, Foto oder Word …' }).click()]);
  await w5.setFiles('/tmp/pruef/angebot.pdf'); await h.getByText(/Erkannt: 2 Positionen/).waitFor({ timeout: 60000 });
  await h.getByLabel('Bezeichnung').fill('Gleich vergeben');
  await h.locator('.kette-glied').nth(1).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: new RegExp(k2.werte.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click();
  await h.locator('.kette-glied').nth(2).getByRole('switch').click();
  const t = h.getByRole('table', { name: 'Preise prüfen' }); await t.waitFor();
  ok(await t.locator('tbody tr').count() === 2, 'gleich vergeben: zwei Positionen zum Prüfen');
  const ep1 = t.locator('tbody tr').first().locator('input'); await ep1.fill('60'); await ep1.press('Tab');
  await h.getByRole('button', { name: 'Übernehmen und vergeben' }).click(); await a.waitForTimeout(800);
  S = await snap();
  const gl = S.lv.find((x) => !x.geloescht && x.werte.name === 'Gleich vergeben'), ga = gl && S.angebot.find((x) => !x.geloescht && x.werte.lv === gl.id);
  const gp = ga ? S.angebot_preis.filter((x) => !x.geloescht && x.werte.angebot === ga.id).map((x) => x.werte.ep).sort((x, y) => x - y) : [];
  ok(gl?.werte.status === 'vergeben' && ga?.werte.beauftragt === true && gp.includes(60), `gleich vergeben: LV vergeben, Auftrag, geänderter Preis ${JSON.stringify(gp)}`); }
// Neues LV gleich aus der Datei (wie „Aus einer GAEB-Datei“): das LV heißt wie die Datei, danach dasselbe Fenster
await a.getByRole('tab', { name: 'Leistungsverzeichnis' }).first().click(); await a.waitForTimeout(400);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click();
const nd = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await nd.getByRole('radio', { name: /PDF, Scan/ }).check();
const [w3] = await Promise.all([a.waitForEvent('filechooser'), nd.getByRole('button', { name: 'Datei wählen …' }).click()]);
await w3.setFiles('/tmp/pruef/lv-dokument.pdf');
await d.waitFor({ timeout: 60000 });
S = await snap();
ok(S.lv.some((x) => !x.geloescht && x.werte.name === 'lv-dokument') && await liste.count() === 5, 'Neues LV aus PDF: LV „lv-dokument“ angelegt, Vorschlag offen');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
