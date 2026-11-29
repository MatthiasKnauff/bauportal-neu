// Post & Vorgänge (Teil 1): Vorgang festhalten – neu mit Datum und „von mir“, Art Anordnung, Satz der VOB/B einsetzen, als Schreiben drucken
// – läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kacheln').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).count() === 1, 'Kachel Post & Vorgänge');
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(800);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
await leiste.getByRole('button', { name: 'Vorgang', exact: true }).click();
const d = a.getByRole('dialog'); await d.waitFor();
await d.getByLabel('Betreff').fill('Schalung Decke über EG nachbessern');
await d.getByRole('button', { name: 'Anlegen' }).click(); await d.waitFor({ state: 'detached' }); await a.waitForTimeout(500);
let v = (await S()).postvorgang.find((x) => !x.geloescht && x.werte.betreff === 'Schalung Decke über EG nachbessern');
ok(v && v.werte.art === 'gespraech' && /^\d{4}-\d{2}-\d{2}$/.test(v.werte.datum ?? '') && v.werte.von, 'neu: Gesprächsnotiz von heute, von mir');
// Art Anordnung: der Satz der VOB/B lässt sich einsetzen
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'postvorgang', art: 'aendern', objektId: v.id, werte: { art: 'anordnung', text: 'Die Schalung ist bis Freitag nachzubessern.' } }] } });
await a.waitForTimeout(800);
const k = a.locator('.platz-rechts');
await k.getByRole('button', { name: /Satz zur Art einsetzen/ }).click(); await a.waitForTimeout(500);
v = (await S()).postvorgang.find((x) => x.id === v.id);
ok(/§ 4 Abs\. 1 Nr\. 3 VOB\/B/.test(v.werte.einleitung ?? ''), 'Satz der Anordnung eingesetzt');
await k.getByRole('button', { name: /Drucken \/ PDF/ }).click();
const p = a.getByRole('dialog', { name: /Druckvorschau/ }); await p.waitFor();
const html = await a.evaluate(() => document.querySelector('.druck-blatt div')?.shadowRoot?.innerHTML ?? '');
ok(/Anordnung/.test(html) && /§ 4 Abs\. 1 Nr\. 3/.test(html) && /bis Freitag/.test(html), 'Schreiben an die Firma: Art, Satz der VOB/B, Text');
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
