// Rüge elektronisch unterschreiben (sign-me, wie bisher): nur mit sign-me in Verwaltung → Büro; in der Druckvorschau „✍ Unterschreiben …“ –
// PDF/A laden, das unterschriebene PDF zurückgeben (geprüft: Unterschrift und Text des Schreibens), danach per Mail genau dieses PDF. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const befehl = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const repo = fs.existsSync(new URL('../../dienste/dateidienst', import.meta.url)) ? new URL('../..', import.meta.url).pathname : fs.readFileSync('/tmp/pruef/bp_repo.txt', 'utf8').trim();
/** ein „bei sign-me unterschriebenes“ PDF mit dem Text des gegebenen PDFs (Testzertifikat, qualifiziert) */
const signiere = (pdf, aendern = (t) => t) => { fs.writeFileSync('/tmp/rs_ein.pdf', pdf);
  const text = execFileSync('python3', ['-c', 'import sys;from pypdf import PdfReader;print(" ".join((p.extract_text() or "") for p in PdfReader(sys.argv[1]).pages))', '/tmp/rs_ein.pdf'], { encoding: 'utf8' });
  return execFileSync('python3', ['-c', 'import sys;sys.path.insert(0,sys.argv[1]);import test_dienst;sys.stdout.buffer.write(test_dienst.signiertes_pdf(sys.argv[2]))', repo + '/dienste/dateidienst', aendern(text)]); };

await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(800);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
await leiste.getByRole('button', { name: 'Neu …' }).click(); { const d = a.getByRole('dialog', { name: 'Neu anlegen' }); await d.waitFor(); await d.getByRole('radio', { name: /Mängelrüge vor Abnahme/ }).click(); await d.waitFor({ state: 'detached' }); }
await a.waitForTimeout(800);
const r = (await S()).postvorgang.find((x) => !x.geloescht && x.werte.art === 'ruege4');
const gb = await befehl('postvorgang', 'aendern', r.id, { text: '1. Putz im Flur fehlt\n2. Fensterbank lose' }); ok(gb.ok(), 'Sachverhalt der Rüge eingetragen'); await a.waitForTimeout(800);
const k = a.locator('.platz-rechts');
const vorschau = async () => { await k.getByRole('button', { name: /Drucken \/ PDF/ }).click(); const p = a.getByRole('dialog', { name: /Druckvorschau/ }); await p.waitFor(); await a.waitForTimeout(600); return p; };
let p = await vorschau();
ok(await p.getByRole('button', { name: /Unterschreiben/ }).count() === 0, 'sign-me in Verwaltung → Büro aus: kein „Unterschreiben“');
await p.getByRole('button', { name: 'Schließen' }).click();
await befehl('buero', 'aendern', '00000000-0000-4000-8000-0000000b0e01', { signme: true }); await a.waitForTimeout(800);
p = await vorschau();
await p.getByRole('button', { name: '✍ Unterschreiben …' }).click();
const sd = a.getByRole('dialog', { name: /elektronisch unterschreiben/ }); await sd.waitFor();
const [dl] = await Promise.all([a.waitForEvent('download'), sd.getByRole('button', { name: '1. Als PDF/A laden' }).click()]);
const pa = fs.readFileSync(await dl.path());
ok(pa.includes('pdfaid:part') && pa.includes('/OutputIntents'), 'PDF/A des Schreibens');   // der Dateiname mit Umlauten kommt im kopflosen Chromium als „download“ an
// abgelehnt: ohne Unterschrift, mit anderem Text
{ const ohne = await a.request.post(B + '/api/druck/unterschrieben', { data: { ausdruck: 'post.vorgang', objekt: r.id, inhalt: pa.toString('base64') } });
  ok(ohne.status() === 409 && /keine elektronische Unterschrift/.test(await ohne.text()), 'ohne Unterschrift: abgelehnt');
  const anders = await a.request.post(B + '/api/druck/unterschrieben', { data: { ausdruck: 'post.vorgang', objekt: r.id, inhalt: signiere(pa, (t) => t.replace('Fensterbank', 'Türzarge')).toString('base64') } });
  ok(anders.status() === 409 && /zuletzt gespeicherte Fassung/.test(await anders.text()), 'anderer Text als das Schreiben: abgelehnt – ' + (await anders.text()).slice(0, 120)); }
fs.writeFileSync('/tmp/Maengelruege unterschrieben.pdf', signiere(pa));
const [wahl] = await Promise.all([a.waitForEvent('filechooser'), sd.getByRole('button', { name: '3. Unterschrieben zurückgeben …' }).click()]);
await wahl.setFiles('/tmp/Maengelruege unterschrieben.pdf');   // ohne Umlaut: Playwright reicht solche Pfade nicht weiter
 await sd.locator('.signiert li').first().waitFor({ timeout: 30000 }).catch(() => {});   // nachgerechnet, abgelegt, Unterschriften gelesen
{ const t = await sd.locator('.signiert').first().innerText().catch(() => '');
  ok(/\(signiert\)\.pdf/.test(t) && /qualifiziert unterschrieben von Max Muster/.test(t), 'zurück und geprüft: ' + t.replace(/\n/g, ' | ').slice(0, 200)); }
const s = await S(), d = (s.dokument ?? []).find((x) => !x.geloescht && x.werte.bezug === r.id && x.werte.art === 'Vorgang (elektronisch unterschrieben)');
ok(!!d && /\(signiert\)\.pdf$/.test(d.werte.name), 'abgelegt und am Vorgang: ' + (d?.werte.name ?? '–'));
ok(/elektronisch unterschrieben/.test(s.postvorgang.find((x) => x.id === r.id).werte.pdf ?? ''), 'Vermerk am Vorgang: elektronisch unterschrieben');
await sd.getByRole('button', { name: 'Per Mail senden …' }).click();
const md = a.getByRole('dialog', { name: /per Mail senden/ }); await md.waitFor();
ok(/\(signiert\)\.pdf/.test(await md.innerText()), 'Mail: genau das unterschriebene PDF als Anhang');
ok(/qualifiziert elektronisch unterschrieben/.test(await md.locator('textarea').first().inputValue().catch(() => '')), 'Mail-Text: qualifiziert elektronisch unterschrieben');
ok(!fehler.length, 'keine Fehler in der Seite ' + fehler.join(' | '));
await br.close();
