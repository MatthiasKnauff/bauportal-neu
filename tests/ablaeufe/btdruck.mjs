// Bautagebuch-Ausdruck: „mit Fotos“ abwählbar (nur für diesen Ausdruck), „Per Mail senden …“ aus der Druckvorschau – läuft nach btheute.mjs
import { datei } from './_datei.mjs';
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'PDF', exact: true }).click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor();
const blatt = () => a.evaluate(() => document.querySelector('.druck-blatt-wurzel').shadowRoot.innerHTML);
const mitFoto = d.getByRole('checkbox', { name: 'Fotos' });   // seit der kompakten Druckvorschau Häkchen statt Schalter (6a32d9a6)
ok(await mitFoto.count() === 1 && await mitFoto.isChecked(), '„Fotos“ ab Werk an');
const fotoTeil = async () => /data-stelle="(a_|c_)?fotos"/.test(await blatt());
ok(await fotoTeil(), 'Vorschau mit Fotos-Teil');
await mitFoto.click(); await a.waitForTimeout(300);
ok(!(await fotoTeil()), 'ohne Fotos: Fotos-Teil fehlt in der Vorschau');
const [r] = await Promise.all([a.waitForRequest((q) => q.url().endsWith('/api/druck/pdf')), d.getByRole('button', { name: 'PDF herunterladen' }).click()]);
ok(JSON.stringify(r.postDataJSON().ohne) === '["Fotos"]', 'PDF-Anfrage ohne Fotos');
await a.waitForTimeout(1500);
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(!S.druckeinstellung.some((x) => !x.geloescht && /fotos\.aus/.test(x.werte.stelle) && x.werte.wert === 'ja'), 'die Einstellungen des Büros bleiben unberührt');
await d.getByRole('button', { name: 'Per Mail senden …' }).click();
const m = a.getByRole('dialog', { name: /per Mail senden/ }); await m.waitFor();
const t = await m.innerText();
ok(/Tagesbericht.*\.pdf/.test(t), 'Mail mit dem Bericht als Anhang');
ok(await m.locator('input[type=checkbox]:checked').count() <= 1, 'niemand vorab angehakt');
// An: immer da – Kontakt aus den Adressen dazunehmen, Adresse von Hand
await m.screenshot({ path: '/tmp/pruef/maildialog.png' });
{ const an = m.locator('.mail-an'); ok(await an.count() === 1, 'An: immer sichtbar');
  const vorher = await m.getByRole('button', { name: /In den Postausgang/ }).innerText();
  await an.getByRole('button', { name: /Kontakt aus den Adressen/ }).click(); await a.getByRole('option').first().click(); await a.waitForTimeout(200);
  const nachher = await m.getByRole('button', { name: /In den Postausgang/ }).innerText();
  ok(nachher !== vorher && await m.getByRole('button', { name: /In den Postausgang/ }).isEnabled(), `Kontakt aus den Adressen dazu: ${vorher} → ${nachher}`);
  await an.getByLabel('Weitere Adresse').fill('bauherr@example.org'); await an.getByRole('button', { name: 'Dazu' }).click();
  ok(/bauherr@example\.org/.test(await an.innerText()), 'Adresse von Hand dazu'); }
await m.getByRole('button', { name: 'Abbrechen' }).click();
const q = a.getByRole('dialog', { name: /verwerfen|Abbrechen/i }); if (await q.count()) await q.getByRole('button', { name: /Verwerfen|Ja/ }).first().click();
// Menüleiste Teilen → Senden: derselbe Mail-Dialog
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Senden', exact: true }).click();
const m2 = a.getByRole('dialog', { name: /per Mail senden/ }); await m2.waitFor();
ok(/Tagesbericht.*\.pdf/.test(await m2.innerText()), 'Senden: Mail mit dem Bericht als PDF');
await m2.getByRole('button', { name: 'Abbrechen' }).click();
{ const q2 = a.getByRole('dialog', { name: /verwerfen|Abbrechen/i }); if (await q2.count()) await q2.getByRole('button', { name: /Verwerfen|Ja/ }).first().click(); }
// Eingabe verwerfen (wie bisher): Text und gewählte Fotos weg, Rückgängig bringt beides zurück
const mg = a.locator('#abschnitt-mangel'), feld = mg.getByRole('textbox', { name: 'Mängel: neuer Eintrag' });
await feld.fill('Wird verworfen'); await feld.dispatchEvent('input');
await datei(a, mg.getByRole('button', { name: 'Mängel: Foto zum neuen Eintrag' }), '/tmp/pruef/skizze.png');
await mg.getByRole('button', { name: 'Mängel: Eingabe verwerfen' }).click();
ok(await feld.inputValue() === '' && !/1 Foto/.test(await mg.innerText()), 'verworfen: Text und Foto weg');
await a.locator('.meldung, [role=status]').getByRole('button', { name: 'Rückgängig' }).first().click(); await a.waitForTimeout(200);
ok(await feld.inputValue() === 'Wird verworfen' && /1 Foto dabei/.test(await mg.innerText()), 'Rückgängig: Text und Foto wieder da');
await feld.press('Escape');
ok(await feld.inputValue() === '', 'Esc verwirft ebenso');
// Kopf bearbeiten: Enter übernimmt und schließt
await a.getByRole('button', { name: 'Kopfdaten bearbeiten' }).click();
const tf = a.getByLabel(/Temperatur/).first(); await tf.fill('17'); await tf.press('Enter'); await a.waitForTimeout(500);
ok(await a.getByLabel(/Temperatur/).count() === 0, 'Enter schließt die Felder im Kopf');
ok(/17 °C/.test(await a.locator('.bt-wetter').innerText()), 'und der Wert ist übernommen');
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
