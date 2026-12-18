// Schätzpreise aus den Baudaten (18.12.2026): eine gezogene Position bekommt ab 60 % Nähe den Preis der ähnlichsten Katalogposition (mit Marke
// und Herkunft am EP), darunter stehen die ähnlichsten zur Wahl; „Schätzpreise“ im Menü sucht für alle Positionen ohne Preis. Läuft nach ava.mjs und positionen.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
const zeilen = a.locator('.lvt-zeilen .lvt-zeile[data-id]'); await zeilen.first().waitFor();
await a.locator('.lvt-zeilen').getByText(/Maler aus G/).first().click(); await a.waitForTimeout(500);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const fallen = (ziel, text) => ziel.evaluate((el, t) => { const dt = new DataTransfer(); dt.setData('text/plain', t);
  el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, text);
await fallen(zeilen.last(), 'Innenputz Wand Gipsputz, 10 mm, Q2\n\nGipsputz einlagig auf Mauerwerk.');
await a.waitForTimeout(1500);
let p = (await S()).lv_position.find((x) => x.werte.kurztext === 'Innenputz Wand Gipsputz, 10 mm, Q2');
ok(!!p && Number(p.werte.ep) > 0 && p.werte.einheit === 'm²' && /Gipsputz/.test(p.werte.ep_herkunft ?? ''), `gezogen: Schätzpreis automatisch (${p?.werte.ep} € je ${p?.werte.einheit})`);
const zelle = a.locator(`.lvt-zeile[data-id="${p?.id}"] .lvt-zelle[data-spalte="ep"]`);
ok(/Schätzpreis von einer ähnlichen Position/.test(await zelle.getAttribute('title') ?? ''), 'Marke am EP mit Herkunft');
// Materialpreis im Netz nachsehen (18.12.2026): öffnet die Suche mit dem Kurztext – eingetragen wird nichts
{ await a.evaluate(() => { window.open = (u) => { window.__offen = u; return null; }; });
  await a.locator(`.lvt-zeile[data-id="${p?.id}"] .lvt-text`).first().dblclick(); const e = a.getByRole('dialog').last(); await e.waitFor();
  const knopf = e.getByRole('button', { name: /Materialpreis im Netz nachsehen/ });
  for (const tab of await e.getByRole('tab').all()) { if (await knopf.isVisible()) break; await tab.click(); await a.waitForTimeout(150); }
  await knopf.click();
  const u = await a.evaluate(() => window.__offen ?? '');
  ok(u.startsWith('https://www.google.com/search?q=') && decodeURIComponent(u).includes('Innenputz Wand Gipsputz'), 'Materialpreis: Suche mit dem Kurztext – ' + decodeURIComponent(u).slice(0, 90));
  await e.getByRole('button', { name: 'Schließen' }).last().click(); await a.waitForTimeout(300); }
// wenig ähnlich: Wahl im Fenster
await fallen(zeilen.last(), 'Wandflächen innen verputzen\n\nPutz nach Wahl des AG.');
const dlg = a.getByRole('dialog').filter({ hasText: 'Schätzpreise aus den Baudaten' }); await dlg.waitFor({ timeout: 8000 });
await dlg.getByRole('button', { name: /ohne Preis/ }).first().click(); await a.getByRole('option').nth(1).click();
await dlg.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(800);
p = (await S()).lv_position.find((x) => x.werte.kurztext === 'Wandflächen innen verputzen');
ok(!!p && Number(p.werte.ep) > 0 && !!p.werte.ep_herkunft, 'wenig ähnlich: Preis nach Wahl');
// „Schätzpreise“ im Menü: sucht für alle Positionen ohne Preis
const t0 = Date.now(); await a.locator('.menueleiste').getByRole('button', { name: 'Schätzpreise' }).click(); await a.waitForTimeout(2500);
ok(fehler.length === 0, 'Schätzpreise im Menü ohne Fehler (' + (Date.now() - t0) + ' ms)');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
