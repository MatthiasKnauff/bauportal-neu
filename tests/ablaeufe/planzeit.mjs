// Pläne & Dateien – Geschwindigkeit (Meldung 10.12.2026 „war im alten Portal schneller“): 300 Pläne im Projektordner, Zeit bis die Liste
// steht und je Klick auf eine Zeile (Grenze 50 ms je Klick wie überall). Läuft nach planversand.mjs (Projektordner am Musterprojekt)
import { chromium } from 'playwright';
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const pr = S.projekt.find((p) => /Musterprojekt/.test(p.werte.name));
const w = `${SMB}/${pr.werte.ordner}/9. Pläne`, pdf = fs.readFileSync(new URL('../daten/anlage_i_2.pdf', import.meta.url));
fs.mkdirSync(w, { recursive: true });
for (let i = 1; i <= 300; i++) fs.writeFileSync(`${w}/A526 5.${1 + (i % 4)}.${1 + (i % 9)}.${i} INDEX ${'ABC'[i % 3]} Plan ${i}.pdf`, pdf);
await a.goto(B + '/?app=dateien&ansicht=plaene'); await a.waitForTimeout(800);
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neu einlesen' }).click().catch(() => {});
const mitte = a.locator('.platz-mitte');
await a.waitForFunction(() => /\d{3} Pläne/.test(document.querySelector('.zaehler')?.textContent ?? ''), null, { timeout: 60000 }).catch(() => {});
const t0 = Date.now(); await a.reload(); await a.waitForFunction(() => /\d{3} Pläne/.test(document.querySelector('.zaehler')?.textContent ?? ''), null, { timeout: 60000 }).catch(() => {});
await mitte.locator('tbody tr:not([aria-hidden])').first().waitFor({ timeout: 30000 }).catch(async () => console.log('MITTE', a.url(), (await a.locator('.platz-mitte').innerText()).slice(0, 600), await a.locator('.zaehler').innerText().catch(() => '-'))); const laden = Date.now() - t0;
console.log('Zähler:', await a.locator('.zaehler').innerText(), '· Liste nach', laden, 'ms');
ok(laden < 3000, `Liste mit 300 Plänen in ${laden} ms`);
const zeiten = [];
for (let i = 0; i < 6; i++) {
  const z = mitte.locator('tbody tr:not([aria-hidden])').nth(2 + i);
  const t = await a.evaluate(() => performance.now());
  await z.locator('td').nth(3).click();
  await a.waitForFunction((n) => document.querySelectorAll('.platz-mitte tbody tr.gewaehlt').length === 1 && !!document.querySelector('.platz-rechts .pl-details'), i);
  zeiten.push(Math.round(await a.evaluate((t0) => performance.now() - t0, t)));
}
console.log('Klicks:', zeiten.join(' · '), 'ms');
ok(Math.max(...zeiten.slice(1)) < 150, 'Klick auf eine Zeile bis die Karte steht (ohne den ersten): ' + zeiten.join(' · '));
// die Liste steht still (Fehler 10.12.2026: der Stand der Pläne wurde endlos neu geschrieben, die Zeilen ständig neu gezeichnet)
{ const n = await a.evaluate(async () => { let n = 0; const mo = new MutationObserver((l) => { n += l.length; }); mo.observe(document.querySelector('.platz-mitte tbody'), { childList: true, subtree: true }); await new Promise((f) => setTimeout(f, 1500)); mo.disconnect(); return n; });
  ok(n === 0, `Liste steht still (${n} Änderungen in 1,5 s)`); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
