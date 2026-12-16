// Briefbogen (wie bisher, Bürodatei wie das Logo): Verwaltung → Büro & Standort → Briefbogen als PDF hochladen – Vorschau,
// Word-Vorlagen „Kopfbogen“ und „Geschäftsbrief“ (in Office unter Neu ▸ aus Vorlage: office.mjs), austauschen und entfernen jederzeit. Logo geht weiter.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const lvDrucken = async (s, prName, lvName) => {   // LV-Druckvorschau wie im Bauportal: Projekt, App, LV wählen, Drucken → LV drucken
  await s.goto(B); await s.locator('.projektwahl-knopf').waitFor();
  await s.locator('.projektwahl-knopf').click(); await s.getByRole('option', { name: prName }).first().click();
  await s.goto(B + '/?app=ava'); await s.locator('.ansicht-kopf .kopf-lv .auswahlliste-knopf').waitFor();
  await s.locator('.ansicht-kopf .kopf-lv .auswahlliste-knopf').click(); await s.getByRole('listbox', { name: 'Leistungsverzeichnis' }).getByRole('option', { name: lvName }).click(); await s.waitForTimeout(400);
  await s.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await s.locator('.kontextmenue button', { hasText: 'LV drucken' }).click();
};
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
// ein kleiner Briefbogen: Kopf oben rechts, Fuß unten
const pdf = (() => {
  const strom = 'BT /F1 20 Tf 1 0 0 1 430 790 Tm (GK3 Pruefbuero) Tj /F1 7 Tf 1 0 0 1 60 50 Tm (Frankenstr. 233 - 45134 Essen) Tj ET';
  const teile = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${strom.length} >>\nstream\n${strom}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let aus = '%PDF-1.4\n'; const st = [];
  teile.forEach((t, i) => { st.push(aus.length); aus += `${i + 1} 0 obj\n${t}\nendobj\n`; });
  const x = aus.length;
  aus += `xref\n0 ${teile.length + 1}\n0000000000 65535 f \n` + st.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('');
  return Buffer.from(aus + `trailer\n<< /Size ${teile.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`, 'latin1');
})();
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByText('Büro & Standort', { exact: true }).first().click(); await a.waitForTimeout(800);
const feld = a.locator('.buero-briefbogen');
ok(/Noch kein Briefbogen/.test(await feld.innerText()), 'ohne Briefbogen: Hinweis');
let fc = a.waitForEvent('filechooser'); await a.getByRole('button', { name: 'Briefbogen hochladen …' }).click();
await (await fc).setFiles({ name: 'Briefbogen.pdf', mimeType: 'application/pdf', buffer: pdf });
await feld.locator('img').waitFor({ timeout: 60000 });
ok(await feld.locator('img').evaluate((i) => i.complete && i.naturalWidth > 100), 'Vorschau des Briefbogens');
const docx = await (await a.request.get(B + '/api/buero/datei/briefbogen.docx')).body();
ok(docx.subarray(0, 2).toString() === 'PK' && docx.includes(Buffer.from('word/media/briefbogen1.png')), 'Word-Vorlage mit dem Briefbogen als Bild');
ok(await feld.getByRole('link', { name: 'Kopfbogen laden' }).count() === 1 && await feld.getByRole('link', { name: 'Geschäftsbrief laden' }).count() === 1 && await feld.getByRole('button', { name: 'Anderen Briefbogen …' }).count() === 1, 'austauschen und laden');
// falsche Datei: bleibt beim Alten
fc = a.waitForEvent('filechooser'); await feld.getByRole('button', { name: 'Anderen Briefbogen …' }).click();
await (await fc).setFiles({ name: 'kein.pdf', mimeType: 'application/pdf', buffer: Buffer.from('kein PDF '.repeat(30)) });
await a.getByText(/Briefbogen nicht übernommen/).waitFor();
ok(await feld.locator('img').count() === 1, 'kein PDF: Hinweis, der Briefbogen bleibt');
// LV-Ausdruck wie bisher: das Deckblatt auf dem Briefbogen, die Folgeseiten ohne
{ const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
  const pr = S.projekt.find((x) => !x.geloescht).id, lv = crypto.randomUUID();
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: pr, nummer: '07', name: 'Briefbogen-Probe' } },
    ...Array.from({ length: 70 }, (_x, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv_position', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr, lv, oz: `01.${String(10 * (i + 1)).padStart(4, '0')}`, art: 'normal', kurztext: 'Probeposition', menge: 1, einheit: 'Stk' } }))] } });
  const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: lv } });
  const { writeFileSync } = await import('node:fs'); const { execFileSync } = await import('node:child_process');
  writeFileSync('/tmp/pruef/lv-briefbogen.pdf', await r.body());
  const seiten = execFileSync('pdftotext', ['/tmp/pruef/lv-briefbogen.pdf', '-']).toString().split('\f');
  ok(r.ok() && /GK3 Pruefbuero/.test(seiten[0]) && /Leistungsverzeichnis/.test(seiten[0]) && !/GK3 Pruefbuero/.test(seiten.slice(1).join('')), 'LV-Ausdruck: Deckblatt auf dem Briefbogen, Folgeseiten ohne');
  // die Druckvorschau zeigt ihn wie das PDF: Bild unter der ersten Seite, Ränder aus dem Briefbogen, kein eigener Briefkopf; „ohne“ nimmt ihn weg
  const v = await a.context().newPage(); await lvDrucken(v, S.projekt.find((x) => x.id === pr).werte.name, /Briefbogen-Probe/);
  const d = v.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor({ timeout: 15000 }); await v.waitForTimeout(1500);
  const blatt = () => d.locator('.bogen').evaluate((b) => ({ bild: getComputedStyle(b).backgroundImage, oben: parseFloat(getComputedStyle(b).paddingTop) / 96 * 25.4, kopf: b.querySelector('.briefkopf') ? getComputedStyle(b.querySelector('.briefkopf')).display : 'keiner' }));
  let x = await blatt();
  ok(/briefbogen\.png/.test(x.bild) && x.oben >= 44 && x.kopf !== 'block' && x.kopf !== 'flex', 'Vorschau: Briefbogen unter der ersten Seite, Ränder wie im PDF ' + JSON.stringify(x));
  // Seiten wie im PDF: keine Zeile im Fuß des Briefbogens oder über eine Seitengrenze
  const blattSeiten = await d.locator('.bogen').evaluate((b) => {
    const r = b.getBoundingClientRect(), px = r.width / (210 * 96 / 25.4), H = 297 * 96 / 25.4 * px;
    const pad = parseFloat(getComputedStyle(b).paddingTop) * px, schlecht = [];
    for (const z of b.querySelectorAll('tbody tr:not(.seitenwechsel)')) { const q = z.getBoundingClientRect(), t = q.top - r.top, u = q.bottom - r.top, n = Math.floor(t / H);
      if (u > (n + 1) * H - (n === 0 ? 20 : 15) * 96 / 25.4 * px || (n === 0 && t < pad - 1)) schlecht.push(z.innerText.slice(0, 30)); }
    return { wechsel: b.querySelectorAll('.seitenwechsel').length, schlecht, hoehe: Math.round(r.height / H * 10) / 10 };
  });
  ok(blattSeiten.wechsel >= 1 && !blattSeiten.schlecht.length && Number.isInteger(blattSeiten.hoehe), 'Vorschau in Seiten wie im PDF ' + JSON.stringify(blattSeiten));
  await d.locator('[data-stelle="seite"]').first().click(); await v.waitForTimeout(400);
  // Briefbogen ohne · unterlegen · auf Briefpapier, je erste oder alle Seiten – fünf Möglichkeiten: eine Auswahlliste
  const wahl = async (n) => { await d.getByLabel(/^Briefbogen des Büros/).click(); await v.getByRole('option', { name: n, exact: true }).click(); };
  await wahl('ohne'); await v.waitForTimeout(800);
  x = await blatt();
  ok(!/briefbogen\.png/.test(x.bild) && x.oben < 44, 'Vorschau: „ohne“ – kein Briefbogen ' + JSON.stringify(x));
  await wahl('auf Briefpapier – erste Seite'); await v.waitForTimeout(800);
  x = await blatt();
  ok(/briefbogen\.png/.test(x.bild) && /svg/.test(x.bild) && /gradient/.test(x.bild), 'Vorschau „auf Briefpapier“: Briefbogen blass mit Hinweis „Briefpapier einlegen“ (16.12.2026)');
  await wahl('unterlegen – erste Seite'); await v.waitForTimeout(500);
  await v.close(); }
await feld.getByRole('button', { name: 'Entfernen' }).click(); await a.waitForTimeout(800);
ok(/Noch kein Briefbogen/.test(await feld.innerText()) && (await a.request.get(B + '/api/buero/datei/briefbogen.docx')).status() === 404, 'entfernt – auch die Word-Vorlage (Office-Vorlagen: office.mjs)');
// Logo: derselbe Baustein
const png = await a.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 300, height: 120 } });
fc = a.waitForEvent('filechooser'); await a.getByRole('button', { name: 'Logo hochladen …' }).click();
await (await fc).setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
await a.locator('.buero-logo img').waitFor();
// das Logo steht von selbst in der Kopfleiste (08.12.2026): eingepasst in die Höhe der Leiste, vor „Bauportal“
{ const kl = a.locator('.kopf .marke .kopf-logo'); await kl.waitFor({ timeout: 8000 }).catch(() => {});
  const b = await kl.boundingBox().catch(() => null), k = await a.locator('.kopf').boundingBox();
  ok(!!b && b.height > 10 && b.height < k.height && b.width <= 170, 'Bürologo in der Kopfleiste, eingepasst: ' + JSON.stringify(b && [Math.round(b.width), Math.round(b.height)])); }
ok((await a.request.get(B + '/api/buero/datei/logo')).ok(), 'Logo hochgeladen und abrufbar');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
