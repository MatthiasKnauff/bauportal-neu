// Rüge aus dem Suchfeld (wie bisher): Strg+K „mängelrüge Riss <Firma>“ → unter „Erledigen“ der Vorschlag; Enter legt die Rüge als
// Entwurf an (Firma, passender Mangel im Sachverhalt), verschickt nichts. Läuft nach f2.mjs
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const o = await S(), pr = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const firma = o.kontakt.find((x) => !x.geloescht && String(x.werte.name ?? '').split(/\s+/)[0].length >= 4);
const wort = String(firma.werte.name).split(/\s+/)[0];
const b = crypto.randomUUID(), befehl = (objekt, art, objektId, werte) => ({ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte });
await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('tagesbericht', 'anlegen', b, { projekt: pr.id, datum: new Date().toLocaleDateString('sv') }),
  befehl('bericht_eintrag', 'anlegen', crypto.randomUUID(), { projekt: pr.id, bericht: b, art: 'mangel', text: 'Riss im Sockelputz Nordseite', firma: firma.id })] } });
await a.reload(); await a.locator('.st-raster').waitFor();
await a.keyboard.press('Control+k');
const d = a.getByRole('dialog', { name: 'Suche über alles' }); await d.waitFor();
await d.getByLabel('Suchen in allen Apps').fill(`mängelrüge riss ${wort}`); await a.waitForTimeout(500);
const erste = d.locator('li[role=option]').first();
ok((await erste.innerText()).includes('Erledigen') && /Mängelrüge an/.test(await erste.innerText()) && /Riss im Sockelputz/.test(await erste.innerText()) && /§ 4 Abs\. 7/.test(await erste.innerText()), 'oben unter „Erledigen“: Mängelrüge an die Firma mit dem passenden Mangel');
const t0 = Date.now(); await d.getByLabel('Suchen in allen Apps').press('Enter'); await a.waitForTimeout(900);
const r = (await S()).postvorgang.filter((x) => !x.geloescht && x.werte.art === 'ruege4');
ok(r.length === 1 && r[0].werte.firma === firma.id && r[0].werte.projekt === pr.id && /1\. Riss im Sockelputz Nordseite/.test(r[0].werte.text) && r[0].werte.frist, 'Enter: Rüge als Entwurf angelegt – Firma, Projekt, Mangel, Frist');
ok(((await S()).nachricht ?? []).filter((x) => !x.geloescht).length === 0, 'nichts verschickt');
ok(await a.locator('.platz-rechts').getByLabel('Betreff').count() === 1, 'die Rüge steht in ihrer Karte');
// wie bisher: ohne Mangel aus dem Schriftverkehr – Satz „bereits hingewiesen“ in der Einleitung, die PDFs des Vorgangs als Anlage
const vg = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [befehl('postvorgang', 'anlegen', vg, { projekt: pr.id, art: 'gespraech', firma: firma.id, datum: '2026-11-20', betreff: 'Fenster im Bad undicht', text: 'Am Fenster im Bad läuft Wasser herein.' })] } });
const pdf = await PDFDocument.create(); pdf.addPage(); pdf.addPage();
const JPG = await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 30; c.getContext('2d').fillRect(5, 5, 20, 10); return c.toDataURL('image/jpeg').split(',')[1]; });
for (const [name, inhalt] of [['Aktennotiz Fenster.pdf', Buffer.from(await pdf.save()).toString('base64')], ['Foto Fenster.jpg', JPG]]) {
  const x = await a.request.post(B + '/api/dokument/ablegen', { data: { id: crypto.randomUUID(), projekt: pr.id, art: 'Schriftverkehr', name, inhalt, vorschau: JPG, bezug_objekt: 'postvorgang', bezug: vg } });
  if (!x.ok()) console.log('ablegen:', x.status(), await x.text()); }
await a.waitForTimeout(600);
await a.keyboard.press('Control+k'); await d.waitFor();
await d.getByLabel('Suchen in allen Apps').fill(`mängelrüge fenster ${wort}`); await a.waitForTimeout(500);
ok(/aus dem Schriftverkehr/.test(await d.locator('li[role=option]').first().innerText()), 'Vorschlag aus dem Schriftverkehr');
await d.getByLabel('Suchen in allen Apps').press('Enter'); await a.waitForTimeout(900);
const r2 = (await S()).postvorgang.find((x) => !x.geloescht && x.werte.art === 'ruege4' && x.werte.bezug_auf === vg);
ok(r2 && /festgestellt\. Auf die Mängel hatten wir Sie bereits am 20\.11\.2026 hingewiesen\. Gemäß/.test(r2.werte.einleitung ?? ''), 'Rüge bezieht sich auf den Vorgang: Satz hinter dem ersten Satz');
const k2 = a.locator('.platz-rechts');
ok(await k2.getByRole('button', { name: /Satz zur Art einsetzen/ }).count() === 0, 'die Einleitung passt zur Art (mit Bezug)');
await k2.getByRole('button', { name: /Drucken \/ PDF/ }).click();
const pv = a.getByRole('dialog', { name: /Druckvorschau/ }); await pv.waitFor(); await a.waitForTimeout(400);
const html = await a.evaluate(() => document.querySelector('.druck-blatt-wurzel')?.shadowRoot?.innerHTML ?? '');
ok(/Anlage: Schriftverkehr, auf den wir uns beziehen – Aktennotiz Fenster\.pdf, Foto Fenster\.jpg/.test(html), 'Druck: PDF und Foto am Vorgang als Anlage');
await pv.getByRole('button', { name: 'Schließen' }).click();
{ const ohne = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'post.vorgang', objekt: r2.id, ohne: ['Schriftverkehr, auf den wir uns beziehen'] } });
  const mit = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'post.vorgang', objekt: r2.id } });
  const n = async (x) => (x.ok() ? (await PDFDocument.load(await x.body())).getPageCount() : -1);
  const [o2, m2] = [await n(ohne), await n(mit)];
  ok(o2 > 0 && m2 === o2 + 3, `PDF der Rüge: hinten die zwei Seiten des Schreibens und eine Seite fürs Foto (${o2} → ${m2})`); }
await a.keyboard.press('Control+k'); await d.waitFor();
await d.getByLabel('Suchen in allen Apps').fill(`${wort}`); await a.waitForTimeout(300);
ok(!(await d.locator('li[role=option]').first().innerText()).includes('Erledigen'), 'ohne Befehlswort kein Vorschlag');
console.log(`     Enter bis Karte: ${Date.now() - t0} ms`);
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
