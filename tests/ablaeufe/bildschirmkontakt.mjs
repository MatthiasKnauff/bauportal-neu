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
const v = a.getByRole('dialog', { name: /Vorschau/ }); await v.waitFor({ timeout: 60000 });
const wert = (t) => v.locator('label.feld', { hasText: t }).locator('input').inputValue();
ok(/Kunz GmbH/.test(await wert('Firma / Name')) && await wert('PLZ') === '45127' && /Essen/.test(await wert('Ort')) && /info@maler-kunz\.de/.test(await wert('E-Mail')),
  `Vorschau: Firma, PLZ, Ort, E-Mail erkannt (${await wert('Firma / Name')} · ${await wert('Straße, Nr.')} · ${await wert('PLZ')} ${await wert('Ort')} · ${await wert('Telefon')} · ${await wert('E-Mail')})`);
ok(!/Leistungen|Fassaden/.test(await wert('Firma / Name')), 'nur der Ausschnitt im Rahmen');
await v.locator('label.feld', { hasText: 'Telefon' }).locator('input').fill('0201 123456');
await v.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(800);
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const k = S.kontakt.find((x) => /Kunz GmbH/.test(x.werte.name));
ok(!!k && k.werte.plz === '45127' && k.werte.telefon === '0201 123456' && k.werte.art === 'firma', 'Anlegen: neuer Kontakt mit den Werten der Vorschau');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
