// Foto an einem Eintrag (läuft nach bautagebuch.mjs auf dessen Daten): Kamera in der Zeile → Foto hängt am Eintrag, klein in der Zeile und unter „Bilder“
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click(); await a.locator('#abschnitt-mangel').waitFor();
const vorher = await a.locator('#abschnitt-fotos img').count();
const zeile = a.locator('#abschnitt-mangel li').first();
const [fc] = await Promise.all([a.waitForEvent('filechooser'), zeile.getByRole('button', { name: 'Foto zu diesem Eintrag' }).click()]);
await fc.setFiles('/tmp/pruef/foto-quelle.png'); await a.waitForTimeout(1500);
ok(await zeile.locator('.bt-mini img').count() === 1, 'Foto klein in der Zeile des Mangels');
ok(await a.locator('#abschnitt-fotos img').count() === vorher + 1, 'und unter „Bilder“');
const s = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(s.foto.some((f) => !f.geloescht && f.werte.eintrag), 'Foto gespeichert mit Bezug zum Eintrag');
await zeile.locator('.bt-mini').click(); await a.waitForTimeout(300);
ok(await a.locator('.platz-rechts img').count() >= 1, 'Klick zeigt es rechts groß');
// Foto auf eine Zeile ziehen: hängt dann an diesem Eintrag
{ const b64 = (await import('node:fs')).readFileSync('/tmp/pruef/foto-quelle.png').toString('base64');
  const z2 = a.locator('#abschnitt-mangel li').nth(1);
  const dt = await a.evaluateHandle((d) => { const t = new DataTransfer(); const bin = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); t.items.add(new File([bin], 'gezogen.png', { type: 'image/png' })); return t; }, b64);
  await z2.dispatchEvent('dragover', { dataTransfer: dt }); await z2.dispatchEvent('drop', { dataTransfer: dt }); await a.waitForTimeout(1500);
  ok(await z2.locator('.bt-mini img').count() === 1, 'Foto auf den zweiten Mangel gezogen: hängt dort'); }
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Standort' }).count() === 1, 'Menüleiste: Standort (Projekt nach Standort)');
// am Handy (Fehler 15.12.2026): Bilder → Foto groß → zurück zu den Bildern und von dort zum Bericht
{ const h = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage(); h.on('pageerror', (e) => fehler.push(e.message));
  await h.goto(B); await h.getByLabel('Anmeldename').fill('mk'); await h.getByLabel('Kennwort').fill('ein-langes-kennwort'); await h.getByRole('button', { name: 'Anmelden' }).click(); await h.locator('.st-raster').waitFor();
  await h.locator('.projektwahl-knopf').click(); await h.getByRole('option', { name: /Musterprojekt/ }).first().click(); await h.waitForTimeout(500);
  await h.locator('.kopf .marke').click(); await h.locator('.kachel').filter({ has: h.locator('strong', { hasText: /^Bautagebuch$/ }) }).click(); await h.waitForTimeout(1000);
  await h.locator('.bt-kachel.bt-fotos').click(); await h.waitForTimeout(500);
  await h.locator('main img, .platz-mitte img').first().click(); await h.waitForTimeout(600);
  ok(await h.locator('.foto-ansicht').count() === 1, 'Handy: Foto groß');
  const zurueck = h.locator('.bt-zurueck:visible').first();
  ok(await zurueck.isVisible(), `Handy: Zurück-Knopf in der Großansicht („${(await zurueck.innerText()).trim()}“)`);
  await zurueck.click(); await h.waitForTimeout(500);
  ok(await h.locator('.foto-ansicht').count() === 0 && await h.locator('.bt-zurueck:visible', { hasText: 'Bericht' }).count() >= 1, 'Handy: zurück bei den Bildern, von dort „Bericht“');
  await h.locator('.bt-zurueck:visible', { hasText: 'Bericht' }).first().click(); await h.waitForTimeout(500);
  ok(await h.locator('.bt-kacheln').count() === 1, 'Handy: zurück im Bericht'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
