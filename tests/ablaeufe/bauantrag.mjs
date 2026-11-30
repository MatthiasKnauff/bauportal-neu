// Bauantrag Stufe 1: Antrag als Version anlegen, Abfolge mit fehlenden Pflichtangaben, Angaben mit Herkunft (Änderung landet in den
// Projektdaten), Bauvorlagen „wird nachgereicht“ mit Frist in „Alles offen“, Prüfen. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kacheln').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauantrag$/ }) }).click(); await a.waitForTimeout(500);
// 1. erster Antrag
await a.getByRole('button', { name: /anlegen …$/ }).click();
const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Hauptantrag'); await d.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(700);
const abf = a.locator('ol.abfolge');
ok(await abf.locator('li').count() === 6 && await abf.locator('li.rot').count() >= 3, 'Abfolge mit sechs Schritten, rot wo Pflichtangaben fehlen');
const z = async (t) => Number((await abf.locator('li', { hasText: t }).locator('.abfolge-offen').innerText().catch(() => '0')) || 0);
// 2. Verfahren: ab Werk „Antrag auf Baugenehmigung“
const m = a.locator('.ba-schritt');
ok(/Antrag auf Baugenehmigung/.test(await m.innerText()) && await m.locator('.herkunft-geerbt', { hasText: 'ab Werk' }).count() >= 1, 'Verfahren: Vorschlag ab Werk mit Herkunft');
// 3. Grundstück: Gemarkung eintragen → steht in den Projektdaten
await abf.getByRole('button', { name: /Grundstück/ }).click(); await a.waitForTimeout(400);
const vorher = await z('Grundstück');
await a.locator('.ba-schritt .feld', { hasText: 'Gemarkung' }).locator('input').fill('Altenessen'); await a.keyboard.press('Tab'); await a.waitForTimeout(500);
const pr = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
ok(pr.werte.gemarkung === 'Altenessen', 'Gemarkung landet in den Projektdaten');
ok(await z('Grundstück') === vorher - 1, `Zahl im Schritt sinkt (${vorher} → ${await z('Grundstück')})`);
// 4. Vorhaben: Bezeichnung aus den Projektdaten
await abf.getByRole('button', { name: /Vorhaben/ }).click(); await a.waitForTimeout(400);
ok(await a.locator('.ba-schritt .feld', { hasText: 'Genaue Bezeichnung' }).locator('.herkunft-geerbt').count() === 1, 'Bezeichnung: Vorschlag aus den Projektdaten');
await a.locator('.ba-schritt .feld', { hasText: 'Art des Vorhabens' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Errichtung' }).click(); await a.waitForTimeout(500);
ok(((await S()).bauantrag ?? []).filter((x) => !x.geloescht).length === 1, 'erste Angabe legt den Antrag an (einmal)');
// 5. Bauvorlagen: Statik wird nachgereicht bis …
await abf.getByRole('button', { name: /Bauvorlagen/ }).click(); await a.waitForTimeout(600);
const st = a.locator('.ba-vorlage', { hasText: 'Standsicherheitsnachweis' });
await st.getByRole('radio', { name: 'wird nachgereicht' }).click(); await a.waitForTimeout(400);
await st.locator('.feld', { hasText: 'Bis' }).locator('input').fill('15.01.2027'); await a.keyboard.press('Tab'); await a.waitForTimeout(500);
const bv = ((await S()).bauvorlage ?? []).find((x) => x.werte.schluessel === 'statik');
ok(bv?.werte.stand === 'nachgereicht' && bv.werte.bis === '2027-01-15' && /15\.01\.2027/.test(await st.innerText()), 'Statik: wird nachgereicht bis 15.01.2027');
// 6. Prüfen
await abf.getByRole('button', { name: /Prüfen/ }).click(); await a.waitForTimeout(400);
const pt = await a.locator('.ba-pruefen').innerText();
ok(/Bauvorlagen · \d+ fehlt/.test(pt) && !/Standsicherheitsnachweis/.test(pt) && /Gebäudeklasse/.test(pt), 'Prüfen: fehlende Angaben je Schritt, Nachgereichtes fehlt nicht');
await a.locator('.ba-pruefen').getByRole('button', { name: 'Zu „Grundstück“' }).click(); await a.waitForTimeout(400);
ok(await a.locator('.ba-schritt .feld', { hasText: 'Gemarkung' }).count() === 1, 'Sprung zum Schritt');
// 7. Alles offen: Nachreichen mit Frist
await a.getByTitle('Zur Startseite').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(700);
const n = a.locator('.ao-zeile', { hasText: 'Standsicherheitsnachweis' });
ok(await n.count() === 1 && /15\.01\./.test(await n.innerText()), 'Alles offen: Nachreichen mit Frist');
await n.locator('.ao-inhalt').click(); await a.waitForTimeout(300);
await a.locator('.platz-rechts').getByRole('button', { name: 'Öffnen' }).click(); await a.waitForTimeout(800);
ok(await a.locator('.ba-vorlage').count() === 14, 'Öffnen führt zu den Bauvorlagen');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
