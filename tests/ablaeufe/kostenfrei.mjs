// Kostenermittlung für die Bauherr:in freigeben (Entscheidung 04.12.2026: je Stand, im Partnerportal): „Für Bauherr:in …“ in der
// Menüleiste, Link anlegen, die Partnerseite zeigt den festen Stand (Zusammenfassung, DIN 276). Läuft nach f2.mjs, baukasten.mjs und kosten.mjs.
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
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Baukosten$/ }) }).click();
await a.getByRole('button', { name: 'Für Bauherr:in …' }).click();
const d = a.getByRole('dialog', { name: 'Kostenermittlung freigeben' }); await d.waitFor();
ok(/Fester Stand/.test(await d.innerText()) && await d.getByRole('button', { name: /Weitere aus dem Projektordner/ }).count() === 0, 'Freigeben: fester Stand, keine Dateiwahl');
await d.getByLabel('oder Name').fill('Familie Muster'); await d.getByRole('button', { name: 'Link anlegen' }).click(); await a.waitForTimeout(800);
const f = (await S()).freigabe.find((x) => x.werte.inhalt === 'kosten' && !x.geloescht);
ok(!!f && f.werte.art === 'fest' && !!f.werte.ziel && /Kosten nach DIN 276/.test(f.werte.stand), 'Freigabe: Kostenermittlung, fester Stand mit Tabellen');
ok(/Stand \d\d\.\d\d\.\d{4}/.test(await d.locator('.freigabe-link').first().innerText()), 'in der Liste: Stand mit Datum');
const p = await br.newPage(); await p.goto(`${B}/partner/${f.werte.schluessel}`);
const t = await p.locator('main').innerText();
ok(/Kosten nach DIN 276/.test(t) && /Summe netto/.test(t) && /300/.test(t) && /Stand vom/.test(t), 'Partnerseite: Zusammenfassung und DIN 276 im festen Stand');
await p.screenshot({ path: '/tmp/pruef/kostenfrei.png', fullPage: true });
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
