// Briefbogen (wie bisher, Bürodatei wie das Logo): Verwaltung → Büro & Standort → Briefbogen als PDF hochladen – Vorschau,
// Word-Vorlage „Briefpapier.docx“ (in Office unter Neu ▸ aus Vorlage: office.mjs), austauschen und entfernen jederzeit. Logo geht weiter.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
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
ok(await feld.getByRole('link', { name: 'Word-Vorlage laden' }).count() === 1 && await feld.getByRole('button', { name: 'Anderen Briefbogen …' }).count() === 1, 'austauschen und laden');
// falsche Datei: bleibt beim Alten
fc = a.waitForEvent('filechooser'); await feld.getByRole('button', { name: 'Anderen Briefbogen …' }).click();
await (await fc).setFiles({ name: 'kein.pdf', mimeType: 'application/pdf', buffer: Buffer.from('kein PDF '.repeat(30)) });
await a.getByText(/Briefbogen nicht übernommen/).waitFor();
ok(await feld.locator('img').count() === 1, 'kein PDF: Hinweis, der Briefbogen bleibt');
await feld.getByRole('button', { name: 'Entfernen' }).click(); await a.waitForTimeout(800);
ok(/Noch kein Briefbogen/.test(await feld.innerText()) && (await a.request.get(B + '/api/buero/datei/briefbogen.docx')).status() === 404, 'entfernt – auch die Word-Vorlage (Office-Vorlagen: office.mjs)');
// Logo: derselbe Baustein
const png = await a.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 300, height: 120 } });
fc = a.waitForEvent('filechooser'); await a.getByRole('button', { name: 'Logo hochladen …' }).click();
await (await fc).setFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
await a.locator('.buero-logo img').waitFor();
ok((await a.request.get(B + '/api/buero/datei/logo')).ok(), 'Logo hochgeladen und abrufbar');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
