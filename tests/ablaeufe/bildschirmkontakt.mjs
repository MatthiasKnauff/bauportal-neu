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
// beim Loslassen liest das Bauportal gleich (Wunsch 07.12.2026) – kein zweiter Klick
ok(await d.locator('.bk-rahmen').count() === 1, 'Rahmen gezogen – gelesen wird gleich');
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
// in der gewählten Karte eingefügter Text ergänzt diesen Kontakt (Entscheidung 18.12.2026): rot neu, Anschrift ersetzt (alt durchgestrichen),
// weitere E-Mail dazu, Unbekanntes als Kärtchen – per Drag & Drop in ein Feld
await a.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Mit freundlichen Grüßen\nPeter Kunz\nMalermeister\nMalerbetrieb Kunz GmbH\nNeue Gasse 7\n45127 Essen\nkunz@maler-kunz.de\nwww.maler-kunz.de\nUSt-IdNr. DE123456789');
  document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); });
{ const d = a.getByRole('dialog', { name: /Kunz GmbH“ ergänzen/ }); await d.waitFor({ timeout: 10000 });
  ok(/Hauptstraße 12/.test(await d.locator('.ke-alt').allInnerTexts().then((x) => x.join(' '))) && /Neue Gasse 7/.test(await d.innerText()), 'ergänzen: Anschrift ersetzt, alt durchgestrichen');
  ok(await d.locator('.ke-karte', { hasText: 'kunz@maler-kunz.de' }).count() === 1, 'weitere E-Mail als Kärtchen');
  const rest = d.locator('.ke-rest .ke-karte', { hasText: 'USt-IdNr' });
  ok(await rest.count() === 1, 'Unbekanntes: Kärtchen unten');
  await rest.dragTo(d.locator('.ke-feld', { hasText: 'Notizen' })); await a.waitForTimeout(200);
  ok(await d.locator('.ke-feld', { hasText: 'Notizen' }).locator('.ke-karte', { hasText: 'USt-IdNr' }).count() === 1, 'per Drag & Drop in die Notiz gezogen');
  await d.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(800);
  const o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte, kk = o.kontakt.find((x) => x.id === k.id);
  ok(kk.werte.strasse === 'Neue Gasse 7' && /USt-IdNr/.test(kk.werte.notiz ?? '') && o.kontaktweg.some((x) => x.werte.kontakt === k.id && x.werte.wert === 'kunz@maler-kunz.de'), 'übernommen: Anschrift, Notiz, weitere E-Mail'); }
await a.goto(B + '/?app=adressen'); await a.locator('.kopf').waitFor(); await a.waitForTimeout(1200);   // ohne gewählten Kontakt: Einfügen legt neu an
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
