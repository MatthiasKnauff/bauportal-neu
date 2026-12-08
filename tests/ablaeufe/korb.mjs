// Korb (wie bisher): in den Katalogen Positionen sammeln – an der Karte „＋ In den Korb“, rechte Maustaste, Reiter „Korb“ rechts (✕, leeren);
// in der Ausschreibung Kopierquelle „Katalog-Korb“: übernehmen, danach „Korb leeren?“. Läuft nach f2.mjs, ava.mjs und positionen.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const zu = async (n) => { await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const imKorb = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.korb_position?.filter((x) => !x.geloescht) ?? [];
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu('Kataloge'); await a.getByRole('tab', { name: 'Positionen', exact: true }).click();
await a.getByRole('searchbox', { name: 'Suchen' }).fill('kalksandstein 17,5'); await a.waitForTimeout(1500);
const Z = a.locator('tbody tr:not([aria-hidden])');
// an der Karte
await Z.first().click(); await a.waitForTimeout(300);
const rechts = a.locator('.platz-rechts');
await rechts.getByRole('button', { name: '＋ In den Korb' }).click(); await a.waitForTimeout(400);
ok(await rechts.getByRole('button', { name: '✓ Im Korb' }).count() === 1 && (await imKorb()).length === 1, 'Karte: „＋ In den Korb“ – danach „✓ Im Korb“');
ok(await Z.first().evaluate((r) => r.classList.contains('im-korb')), 'die Zeile ist als „im Korb“ gekennzeichnet');
// rechte Maustaste
await Z.nth(1).click({ button: 'right' }); await a.getByRole('menuitem', { name: 'In den Korb' }).click(); await a.waitForTimeout(400);
ok((await imKorb()).length === 2, 'rechte Maustaste: „In den Korb“');
ok(await rechts.getByRole('tab', { name: 'Korb' }).getAttribute('aria-selected') === 'true' && await rechts.locator('.korb-zeile').count() === 2, 'rechts der Reiter „Korb“ mit beiden');
await rechts.locator('.korb-zeile').first().getByRole('button', { name: /aus dem Korb nehmen/ }).click(); await a.waitForTimeout(400);
// Doppelklick: die Position als Fenster (08.12.2026 – vorher nur der Reiter „Position“ nach vorn), kein Wort markiert
await rechts.getByRole('tab', { name: 'Korb' }).click(); await Z.nth(3).dblclick(); await a.waitForTimeout(400);
ok(await rechts.getByRole('tab', { name: 'Position' }).getAttribute('aria-selected') === 'true' && await a.locator('.schwebefenster').count() === 1 && await a.evaluate(() => String(getSelection())) === '', 'Doppelklick: Position als Fenster, Reiter „Position“ vorn');
await a.locator('.schwebefenster').getByRole('button', { name: /schließen/i }).first().click();
await rechts.getByRole('tab', { name: 'Korb' }).click();
ok((await imKorb()).length === 1, '✕ nimmt eine heraus');
await a.getByRole('button', { name: 'Rückgängig' }).first().click(); await a.waitForTimeout(500);
ok((await imKorb()).length === 2, 'Rückgängig legt sie zurück');
// Ausschreibung: Kopierquelle „Katalog-Korb“
await zu('Ausschreibung & Abrechnung'); await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(300);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
await a.locator('.lvt-zeile', { hasText: 'Wände streichen' }).first().click(); await a.waitForTimeout(200);
const posZahl = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.lv_position.filter((x) => !x.geloescht).length;
const vorher = await posZahl();
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Kataloge' }).click();
const kq = a.locator('.kopierquelle'); await kq.waitFor();
await kq.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: /^Katalog-Korb\D*2/ }).click(); await a.waitForTimeout(300);
ok(await kq.locator('.kq-zeile').count() === 2, 'Kopierquelle: der Korb mit beiden Positionen');
await kq.locator('.kq-zeile').first().locator('input').check();
await kq.getByRole('button', { name: '← Übernehmen' }).click(); await a.waitForTimeout(600);
ok(await posZahl() === vorher + 1, 'eine übernommen');
const f = a.getByRole('dialog', { name: 'Korb' });
ok(/1 von 2 Positionen/.test(await f.innerText()), 'Frage: die übernommenen herausnehmen?');
await f.getByRole('button', { name: 'Übernommene herausnehmen' }).click(); await a.waitForTimeout(400);
ok((await imKorb()).length === 1 && await kq.locator('.kq-zeile').count() === 1, 'die übernommene ist aus dem Korb');
await kq.locator('.kq-zeile').first().locator('input').check();
await kq.getByRole('button', { name: '← Übernehmen' }).click(); await a.waitForTimeout(600);
await a.getByRole('dialog', { name: 'Korb' }).getByRole('button', { name: 'Korb leeren' }).click(); await a.waitForTimeout(400);
ok((await imKorb()).length === 0 && /Der Korb ist leer/.test(await kq.innerText()), 'alles übernommen: Korb leeren');
ok(await a.locator('.kopierquelle').count() === 1 && await a.getByRole('dialog').count() === 0, 'eine Kopierquelle, keine Frage mehr offen');
await zu('Kataloge'); await a.getByRole('tab', { name: 'Positionen', exact: true }).click(); await a.getByRole('searchbox', { name: 'Suchen' }).fill('kalksandstein 17,5'); await a.waitForTimeout(1500);
// Drag & Drop (08.12.2026): eine Zeile irgendwo in den Reiter „Korb“ ziehen – auch weit unter den Text des Korbs
{ const vor = (await imKorb()).length, z = await Z.nth(3).boundingBox(), r = await rechts.boundingBox();
  await a.mouse.move(z.x + 120, z.y + z.height / 2); await a.mouse.down(); await a.mouse.move(z.x + 160, z.y + z.height / 2 + 8, { steps: 4 });
  await a.mouse.move(r.x + r.width / 2, r.y + r.height * 0.6, { steps: 12 }); await a.waitForTimeout(200); await a.mouse.up(); await a.waitForTimeout(500);
  ok((await imKorb()).length === vor + 1, 'Drag & Drop in den Korb – auch in die leere Fläche darunter'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
