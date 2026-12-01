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
await fc.setFiles('/tmp/pruef/btb-handy.png'); await a.waitForTimeout(1500);
ok(await zeile.locator('.bt-mini img').count() === 1, 'Foto klein in der Zeile des Mangels');
ok(await a.locator('#abschnitt-fotos img').count() === vorher + 1, 'und unter „Bilder“');
const s = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(s.foto.some((f) => !f.geloescht && f.werte.eintrag), 'Foto gespeichert mit Bezug zum Eintrag');
await zeile.locator('.bt-mini').click(); await a.waitForTimeout(300);
ok(await a.locator('.platz-rechts img').count() >= 1, 'Klick zeigt es rechts groß');
// Foto auf eine Zeile ziehen: hängt dann an diesem Eintrag
{ const b64 = (await import('node:fs')).readFileSync('/tmp/pruef/btb-handy.png').toString('base64');
  const z2 = a.locator('#abschnitt-mangel li').nth(1);
  const dt = await a.evaluateHandle((d) => { const t = new DataTransfer(); const bin = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)); t.items.add(new File([bin], 'gezogen.png', { type: 'image/png' })); return t; }, b64);
  await z2.dispatchEvent('dragover', { dataTransfer: dt }); await z2.dispatchEvent('drop', { dataTransfer: dt }); await a.waitForTimeout(1500);
  ok(await z2.locator('.bt-mini img').count() === 1, 'Foto auf den zweiten Mangel gezogen: hängt dort'); }
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Standort' }).count() === 1, 'Menüleiste: Standort (Projekt nach Standort)');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
