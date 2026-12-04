// Adressen → „Vom Bildschirm …“ (Wunsch 04.12.2026): Bildschirm aufnehmen (hier ein Bild mit einem Impressum statt der echten Aufnahme),
// Rahmen ziehen, Texterkennung, Vorschau, Anlegen. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
// statt der Bildschirmwahl des Browsers: ein Bild mit einem Impressum, links daneben anderer Text (der Rahmen schneidet ihn weg)
await a.addInitScript(() => {
  navigator.mediaDevices.getDisplayMedia = async () => {
    const c = document.createElement('canvas'); c.width = 1400; c.height = 700; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 1400, 700); g.fillStyle = '#000'; g.font = '34px Arial';
    ['Unsere Leistungen', 'Malerarbeiten', 'Fassaden', 'Bodenbeläge'].forEach((t, i) => g.fillText(t, 40, 120 + i * 60));
    ['Impressum', 'Malerbetrieb Kunz GmbH', 'Herr Peter Kunz', 'Hauptstraße 12', '45127 Essen', 'Tel.: 0201 123456', 'E-Mail: info@maler-kunz.de'].forEach((t, i) => g.fillText(t, 700, 80 + i * 60));
    const s = c.captureStream(5); const zeichnen = () => { g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); }; setInterval(zeichnen, 100); return s;
  };
});
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.waitForTimeout(800);
await a.getByRole('button', { name: 'Vom Bildschirm …' }).click();
const d = a.getByRole('dialog'); await d.locator('.bk-bild img').waitFor();
ok(await d.getByRole('button', { name: 'Alles lesen' }).count() === 1, 'Aufnahme da: Rahmen ziehen oder alles lesen');
// Rahmen um das Impressum (rechte Hälfte)
const box = await d.locator('.bk-bild').boundingBox();
await a.mouse.move(box.x + box.width * 0.48, box.y + box.height * 0.03); await a.mouse.down(); await a.mouse.move(box.x + box.width * 0.98, box.y + box.height * 0.97, { steps: 6 }); await a.mouse.up();
ok(await d.locator('.bk-rahmen').count() === 1 && await d.getByRole('button', { name: 'Ausschnitt lesen' }).count() === 1, 'Rahmen gezogen');
await d.getByRole('button', { name: 'Ausschnitt lesen' }).click();
const v = a.getByRole('dialog', { name: /Kontakt anlegen/ }); await v.waitFor({ timeout: 60000 });
const wert = (t) => v.getByLabel(t).first().inputValue();
ok(/Kunz GmbH/.test(await wert('Firma / Name')) && await wert('PLZ') === '45127' && /Essen/.test(await wert('Ort')) && /info@maler-kunz\.de/.test(await wert('E-Mail')),
  `Vorschau: Firma, PLZ, Ort, E-Mail erkannt (${await wert('Firma / Name')} · ${await wert('Straße, Nr.')} · ${await wert('PLZ')} ${await wert('Ort')} · ${await wert('Telefon')} · ${await wert('E-Mail')})`);
ok(!/Leistungen|Fassaden/.test(await wert('Firma / Name')), 'nur der Ausschnitt im Rahmen');
ok(/Erkannt aus dem Bildschirm/.test(await v.innerText()) && await v.getByRole('button', { name: 'Anderer Ausschnitt' }).count() === 1, 'Vorschau im üblichen Anlegen-Fenster mit „Anderer Ausschnitt“');
await v.getByLabel('Telefon').first().fill('0201 123456');
await v.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(800);
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const k = S.kontakt.find((x) => /Kunz GmbH/.test(x.werte.name));
ok(!!k && k.werte.plz === '45127' && k.werte.telefon === '0201 123456' && k.werte.art === 'firma', 'Anlegen: neuer Kontakt mit den Werten der Vorschau');
// Strg+V mit einem ausgeschnittenen Bild (Windows-Ausschneidewerkzeug): ohne Fensterauswahl und ohne Rahmen gleich in die Vorschau
await a.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 700; c.height = 420; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 700, 420); g.fillStyle = '#000'; g.font = '34px Arial';
  ['Elektro Berg GmbH', 'Ringstraße 5', '44787 Bochum', 'Tel.: 0234 556677'].forEach((t, i) => g.fillText(t, 30, 70 + i * 70));
  const b = await new Promise((r) => c.toBlob(r, 'image/png')), dt = new DataTransfer(); dt.items.add(new File([b], 'ausschnitt.png', { type: 'image/png' }));
  document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
});
const v2 = a.getByRole('dialog', { name: /Kontakt anlegen/ }); await v2.waitFor({ timeout: 60000 });
const wert2 = (t) => v2.getByLabel(t).first().inputValue();
ok(/Berg GmbH/.test(await wert2('Firma / Name')) && await wert2('PLZ') === '44787', `Einfügen: Vorschau direkt (${await wert2('Firma / Name')} · ${await wert2('PLZ')} ${await wert2('Ort')})`);
await v2.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(800);
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
