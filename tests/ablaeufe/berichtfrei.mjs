// Tagesbericht für die Bauherr:in (wie bisher „Für Bauherr:in“ mit Teilen, jetzt ein Link im Partnerportal): Teile wählen, Link anlegen,
// die Partnerseite zeigt nur diese Teile im festen Stand. Läuft nach f2.mjs und bautagebuch.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push(e.message));
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.getByRole('button', { name: 'Für Bauherr:in …' }).click();
const d = a.getByRole('dialog', { name: 'Tagesbericht freigeben' }); await d.waitFor();
const teile = await d.locator('.freigabe-teile label').allInnerTexts();
ok(teile.length >= 1 && teile.some((t) => /Notizen|Mängel|Anwesende/.test(t)), 'Teile zur Wahl: ' + teile.join(', '));
const weg = teile.find((t) => /Mängel/.test(t));
if (weg) await d.locator('.freigabe-teile label', { hasText: 'Mängel' }).locator('input').uncheck();
await d.getByLabel('oder Name').fill('Familie Muster'); await d.getByRole('button', { name: 'Link anlegen' }).click(); await a.waitForTimeout(800);
const f = (await S()).freigabe.find((x) => x.werte.inhalt === 'tagesbericht' && !x.geloescht);
ok(!!f && f.werte.art === 'fest' && /Tagesbericht Nr\./.test(f.werte.stand) && !/"Mängel"/.test(f.werte.stand), 'Freigabe: fester Stand, ohne die abgewählten Mängel');
const p = await br.newPage(); await p.goto(`${B}/partner/${f.werte.schluessel}`);
const t = await p.locator('main').innerText();
ok(/Tagesbericht Nr\./.test(t) && !/Mängel/.test(t), 'Partnerseite: der Bericht, nur die gewählten Teile');
await p.screenshot({ path: '/tmp/pruef/berichtfrei.png', fullPage: true });
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
