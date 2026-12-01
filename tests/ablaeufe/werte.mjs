// Adressen aufräumen: Gewerke und Stichwörter zusammenführen und umbenennen, mit einem Rückgängig
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const an = (werte) => ({ id: crypto.randomUUID(), art: 'anlegen', gesehen: 0, objekt: 'kontakt', objektId: crypto.randomUUID(), werte: { art: 'firma', ...werte } });
await fetch(B + '/api/befehle', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ befehle: [
  an({ name: 'Strom A', gewerk: 'Elektro', stichworte: 'Fliesen, Bad' }), an({ name: 'Strom B', gewerk: 'elektro' }), an({ name: 'Strom C', gewerk: 'Elektroinstallation', stichworte: 'fliesen' }), an({ name: 'Pinsel X', gewerk: 'Maler' }), an({ name: 'Pinsel Y', gewerk: 'Gerüstbau, Maler' })] }) });
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click();
await a.locator('tr', { hasText: 'Pinsel Y' }).first().waitFor();
ok(await a.locator('tr', { hasText: 'Pinsel Y' }).locator('.marke-klein').count() === 2, 'Tabelle: zwei Gewerke als kleine Marken (wie bisher)');
await a.getByRole('button', { name: 'Aufräumen' }).click();
const d = a.getByRole('dialog', { name: 'Adressen aufräumen' });
await d.getByRole('radio', { name: 'Gewerke' }).click();
await d.locator('.doppelt-gruppe').first().waitFor();
ok(await d.locator('.doppelt-gruppe').count() === 1 && (await d.locator('.doppelt-gruppe legend').innerText()).includes('Elektroinstallation'), 'eine Gruppe: Elektro · elektro · Elektroinstallation');
ok(!(await d.locator('.doppelt-gruppe legend').allInnerTexts()).some((t) => t.includes('Gerüstbau')), 'mehrere Gewerke je Kontakt werden einzeln gezählt, nicht als „Gerüstbau, Maler“ vorgeschlagen');
await a.screenshot({ path: '/tmp/pruef/werte.png' });
// „Nicht ähnlich“: die Gruppe kommt nicht wieder (fürs Büro gemerkt); Rückgängig holt sie zurück
await d.getByRole('button', { name: 'Nicht ähnlich' }).click(); await a.waitForTimeout(300);
await d.getByRole('radio', { name: 'Stichwörter' }).click(); await d.getByRole('radio', { name: 'Gewerke' }).click(); await a.waitForTimeout(300);
ok(await d.locator('.doppelt-gruppe').count() === 0, 'Nicht ähnlich: die Gruppe ist weg, auch nach dem Wechsel');
await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok(await d.locator('.doppelt-gruppe').count() === 1, 'Rückgängig: die Gruppe ist wieder da');
await d.getByRole('button', { name: /Zusammenführen zu „Elektro“/ }).click();
await a.waitForTimeout(300);
ok(await d.locator('.doppelt-gruppe').count() === 0, 'danach keine ähnlichen Gewerke mehr');
await d.getByRole('radio', { name: 'Stichwörter' }).click();
await d.locator('.doppelt-gruppe').first().waitFor();
await d.getByRole('button', { name: /Zusammenführen zu/ }).click();
await d.locator('.doppelt-gruppe').first().waitFor({ state: 'detached' }); await a.waitForTimeout(200);   // die Liste baut sich nach dem Zusammenführen neu auf
await d.getByLabel('Bad umbenennen').fill('Badsanierung'); await d.getByLabel('Bad umbenennen').press('Enter');
await a.waitForTimeout(300);
await d.getByRole('button', { name: 'Fertig' }).click();
const snap = async () => (await (await fetch(B + '/api/schnappschuss', { headers: { cookie } })).json()).objekte.kontakt.filter((k) => /^Strom/.test(k.werte.name)).map((k) => `${k.werte.name}:${k.werte.gewerk}:${k.werte.stichworte ?? ''}`).sort().join(' | ');
// warten, bis der Server den Stand hat (nicht feste Zeit – unter Last dauert das Senden länger)
await a.getByText('Alles gespeichert').waitFor();
let s = await snap(); for (let i = 0; i < 25 && !s.includes('Badsanierung'); i++) { await a.waitForTimeout(200); s = await snap(); }   // der Server hat es spätestens nach ein paar Sekunden
ok(s === 'Strom A:Elektro:Fliesen, Badsanierung | Strom B:Elektro: | Strom C:Elektro:Fliesen', 'gespeichert: ' + s);
await a.keyboard.press('Control+z'); await a.waitForTimeout(800);
ok((await snap()).includes('Strom A:Elektro:Fliesen, Bad |'), 'Rückgängig nimmt das Umbenennen zurück');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
