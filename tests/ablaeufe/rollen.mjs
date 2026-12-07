// Handy: rollt die ganze Seite (wie im bisherigen Bauportal) oder ein Kasten darin? – je App
import { chromium } from 'playwright';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const h = await br.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const m = await h.newPage();
m.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await m.goto('http://localhost:8000'); await m.getByLabel('Anmeldename').fill('mk'); await m.getByLabel('Kennwort').fill('ein-langes-kennwort'); await m.getByRole('button', { name: 'Anmelden' }).click();
await m.locator('.handyleiste').waitFor();
{ const bef = Array.from({ length: 60 }, (_, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'anlegen', objektId: crypto.randomUUID(), werte: { name: `Testfirma ${String(i).padStart(2, '0')}`, art: 'firma', ort: 'Essen' } }));
  const r = await m.request.post('http://localhost:8000/api/befehle', { data: { befehle: bef } }); if (!r.ok()) console.log('Anlegen:', r.status(), await r.text()); await m.reload(); await m.locator('.handyleiste').waitFor(); }
await m.locator('.projektwahl-knopf').click(); await m.getByRole('option', { name: /Musterprojekt/ }).click();
const app = async (n) => { await m.locator('.handyleiste button', { hasText: 'Start' }).click(); await m.locator('.kachel').filter({ has: m.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); await m.waitForTimeout(800); };
const kaesten = () => m.evaluate(() => [...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 4 && e.clientHeight > 100; }).map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} (${e.clientHeight}/${e.scrollHeight})`));
const seite = () => m.evaluate(() => document.scrollingElement.scrollHeight > innerHeight + 4);
for (const n of (process.argv[2] ?? 'Bautagebuch,Bauzeitenplan,Adressen,Ausschreibung & Abrechnung,Pläne und Dateien').split(',')) {
  await app(n);
  const k = await kaesten();
  ok(!k.length, `${n}: ${await seite() ? 'Seite rollt' : 'Seite rollt nicht'}${k.length ? ' · rollende Kästen: ' + k.join(', ') : ''}`);
  await m.screenshot({ path: `/tmp/pruef/rollen-${n.replace(/\W+/g, '_')}.png` });
}
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
