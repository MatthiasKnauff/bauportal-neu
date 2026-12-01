// Adressen (Bildvergleich 28.11.2026): Reiter Schriftverkehr, Einlesen unter Datei, „🔎 Im Netz“ ergänzt Leeres (Attrappe 8096),
// Rückgängig ▾ mit den letzten Schritten – läuft nach f2.mjs
import { chromium } from 'playwright';
import http from 'node:http';
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'application/json');
  r.end(JSON.stringify([{ name: 'Dachdeckerei Beispiel', display_name: 'Dachdeckerei Beispiel, Ringstr. 5, Bochum', address: { road: 'Ringstraße', house_number: '5', postcode: '44787', city: 'Bochum' }, extratags: { phone: '0234 999', website: 'https://dach.example' } }])); }).listen(8096);
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.waitForTimeout(1200);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
ok(await leiste.getByRole('group', { name: 'Datei' }).getByRole('button', { name: 'Einlesen …' }).count() === 1, 'Einlesen unter Datei (wie bisher)');
const tab = a.getByRole('button', { name: 'Tabelle', exact: true }); if (await tab.count()) await tab.click();
await a.locator('tbody tr:not([aria-hidden])', { hasText: 'Dachdeckerei Beispiel' }).click(); await a.waitForTimeout(500);
const k = a.locator('.platz-rechts');
ok(await k.getByRole('tab', { name: 'Schriftverkehr' }).count() === 1, 'Reiter Schriftverkehr');
await k.getByRole('button', { name: '🔎 Im Netz' }).click();
const d = a.getByRole('dialog', { name: /Vorschläge aus dem Netz/ }); await d.waitFor();
await d.getByRole('button', { name: /Dachdeckerei Beispiel/ }).click(); await a.waitForTimeout(600);
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const dk = S.kontakt.find((x) => x.werte.name === 'Dachdeckerei Beispiel');
ok(dk.werte.strasse === 'Ringstraße 5' && dk.werte.plz === '44787' && dk.werte.web === 'https://dach.example' && dk.werte.telefon === '0234 000002' && dk.werte.ort === 'Bochum', 'ergänzt nur Leeres: ' + JSON.stringify([dk.werte.strasse, dk.werte.plz, dk.werte.telefon, dk.werte.web]));
ok(dk.herkunft?.strasse === 'netz', 'Herkunft „aus dem Netz“');
// Rückgängig ▾: der letzte Schritt steht oben, ein Klick nimmt ihn zurück
await leiste.getByRole('button', { name: 'Letzte Schritte' }).click();
const m = a.locator('[role=menu]'); ok(/aus dem Netz ergänzt/.test(await m.innerText()), 'Rückgängig ▾ zeigt die letzten Schritte');
await m.getByText(/aus dem Netz ergänzt/).first().click(); await a.waitForTimeout(600);
const S2 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(S2.kontakt.find((x) => x.werte.name === 'Dachdeckerei Beispiel').werte.strasse === '', 'bis dorthin zurückgenommen');
// „Ältere Stände …“: Verlauf aller Kontakte, mit Namen
await leiste.getByRole('button', { name: 'Letzte Schritte' }).click();
await a.locator('[role=menu]').getByText('Ältere Stände …').click();
const v = a.getByRole('dialog', { name: /Ältere Stände – Kontakte/ }); await v.waitFor(); await a.waitForTimeout(600);
ok(/Dachdeckerei Beispiel/.test(await v.innerText()), 'Ältere Stände: alle Kontakte mit Namen');
await v.getByRole('button', { name: 'Schließen' }).click();
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close(); srv.close();
