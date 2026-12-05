// Widgets für den Desktop (05.12.2026): Windows-Widgets „Zu tun“ / „Meine To-dos“ (manifest.json, /api/widget/…, abhaken) und das kleine
// Fenster (?mini=…). Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const o = await S(), ich = o.benutzer.find((b) => b.werte.name === 'Matthias'), pr = o.projekt[0];
const id = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'aufgabe', art: 'anlegen', objektId: id, werte: { titel: 'Widget-Aufgabe', projekt: pr.id, personen: ich.id, von: ich.id } }] } });
const m = await (await a.request.get(B + '/manifest.json')).json();
ok(m.widgets?.length === 2 && m.widgets.every((w) => w.ms_ac_template && w.data.startsWith('/api/widget/')), 'manifest.json: zwei Widgets mit Vorlage und Daten');
ok((await a.request.get(B + '/widget/vorlage.json')).ok() && (await a.request.get(B + '/icon.svg')).ok(), 'Vorlage (Adaptive Card) und Symbol werden ausgeliefert');
const t = await (await a.request.get(B + '/api/widget/todos')).json();
ok(t.titel === 'Meine To-dos' && t.punkte.some((x) => x.titel === 'Widget-Aufgabe' && x.haken), '/api/widget/todos: die eigene To-do mit Haken');
ok((await (await a.request.get(B + '/api/widget/zutun')).json()).titel === 'Zu tun', '/api/widget/zutun');
const k = t.punkte.find((x) => x.titel === 'Widget-Aufgabe').key;
ok((await a.request.post(B + '/api/widget/haken', { data: { key: k } })).ok() && (await S()).aufgabe.find((x) => x.id === id)?.werte.erledigt === true, '✓ im Widget hakt die To-do ab (Befehl im Protokoll)');
ok(!(await (await a.request.get(B + '/api/widget/todos')).json()).punkte.some((x) => x.key === k), '… und sie ist aus dem Widget verschwunden');
// kleines Fenster
const w = await (await br.newContext({ viewport: { width: 380, height: 620 }, storageState: await a.context().storageState() })).newPage();
await w.goto(B + '/?mini=todos'); await w.locator('.mini-liste').waitFor();
ok(/Meine To-dos/.test(await w.locator('.mini-liste h2').innerText()) && await w.locator('.kopf').count() === 0, 'kleines Fenster ?mini=todos: nur „Meine To-dos“, ohne Kopfleiste');
ok(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'kleines Fenster: nichts rutscht seitlich');
// Startseite: ⧉ am Widget „Zu tun“ bietet das kleine Fenster an
await a.locator('.st-teil[data-id="w:zutun"]').getByRole('button', { name: 'Als kleines Fenster' }).click();
ok(await a.getByRole('menuitem', { name: /Meine To-dos“ als kleines Fenster/ }).count() === 1, 'Startseite: ⧉ an „Zu tun“ – „Zu tun“ / „Meine To-dos“ als kleines Fenster');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
