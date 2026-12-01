// Rüge aus dem Suchfeld (wie bisher): Strg+K „mängelrüge Riss <Firma>“ → unter „Erledigen“ der Vorschlag; Enter legt die Rüge als
// Entwurf an (Firma, passender Mangel im Sachverhalt), verschickt nichts. Läuft nach f2.mjs
import { chromium } from 'playwright';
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
await a.keyboard.press('Control+k'); await d.waitFor();
await d.getByLabel('Suchen in allen Apps').fill(`${wort}`); await a.waitForTimeout(300);
ok(!(await d.locator('li[role=option]').first().innerText()).includes('Erledigen'), 'ohne Befehlswort kein Vorschlag');
console.log(`     Enter bis Karte: ${Date.now() - t0} ms`);
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
