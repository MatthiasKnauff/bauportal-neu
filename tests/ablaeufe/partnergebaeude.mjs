// Partnerportal „Gebäude“ (wie im bisherigen Bauherrenportal): Freigeben im Gebäudemodell, die Seite zeigt Geschosse und Räume,
// „3D-Ansicht öffnen“ das Gebäude der Version – mitlaufend die gültige, fest die freigegebene. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
const B = 'http://localhost:8000', DATEN = '/tmp/bp-ablauf-daten';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
{ const wn = a.getByRole('dialog', { name: 'Was ist neu' }); await a.waitForTimeout(800); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click(); }
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const befehle = (l) => a.request.post(B + '/api/befehle', { data: { befehle: l.map(([objekt, art, objektId, werte]) => ({ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte })) } });
const p = (await S()).projekt.find((x) => !x.geloescht && /Muster/.test(x.werte.name));
const v = crypto.randomUUID(), geb = crypto.randomUUID(), eg = crypto.randomUUID();
const r = await befehle([['version', 'anlegen', v, { projekt: p.id, bereich: 'gebaeudemodell', name: 'Entwurf Januar', gueltig: true }],
  ['gebaeude', 'anlegen', geb, { projekt: p.id, version: v, name: 'Wohnhaus' }],
  ['geschoss', 'anlegen', eg, { projekt: p.id, version: v, gebaeude: geb, name: 'EG', ebene: 0, hoehe: 2.75, flaeche: 120 }],
  ['raum', 'anlegen', crypto.randomUUID(), { projekt: p.id, version: v, geschoss: eg, nummer: '0.01', name: 'Wohnen', flaeche: 32.5 }]]);
ok(r.ok(), 'Gebäudemodell mit Geschoss und Raum ' + (r.ok() ? '' : await r.text()));
const s = 'gebaeudeTest' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
const f = await befehle([['freigabe', 'anlegen', crypto.randomUUID(), { projekt: p.id, name: 'Familie Muster', inhalt: 'gebaeude', art: 'mitlaufend', schluessel: s, erstellt: new Date().toISOString(), zurueckgezogen: false }]]);
ok(f.ok(), 'Link „Gebäude“ angelegt ' + (f.ok() ? '' : await f.text()));
const gast = await (await br.newContext({ viewport: { width: 1200, height: 800 } })).newPage(); gast.on('pageerror', (e) => fehler.push('gast: ' + e.message));
await gast.goto(`${B}/partner/${s}`);
let t = await gast.locator('main').innerText();
ok(/Gebäude/.test(t) && /Entwurf Januar/.test(t) && /EG/.test(t) && /Wohnen/.test(t) && /32,5 m²/.test(t), 'Seite: Version, Geschosse, Räume');
ok(/noch nicht da/.test(t), 'ohne Netz: die 3D-Ansicht fehlt noch');
// Netz der Version (wie es der IFC-Dienst ablegt): ein Würfel
mkdirSync(`${DATEN}/netz`, { recursive: true });
const w = 400, P = [0, 0, 0, w, 0, 0, w, w, 0, 0, w, 0, 0, 0, w, w, 0, w, w, w, w, 0, w, w], I = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
writeFileSync(`${DATEN}/netz/${v}.json.gz`, gzipSync(JSON.stringify({ elemente: [{ k: 'w1', t: 'w', g: 'eg', v: P, i: I }], geschosse: [{ k: 'eg', name: 'EG', ebene: 0 }] })));
await gast.reload(); await gast.getByRole('link', { name: '3D-Ansicht öffnen' }).click();
await gast.locator('canvas').waitFor({ timeout: 15000 });
ok(await gast.locator('canvas').count() >= 1 && /Gebäude/.test(await gast.locator('.partner-kopf').innerText()), '3D-Ansicht des Gebäudes');
ok((await gast.request.get(`${B}/partner/${s}/netz`)).ok(), 'Netz über den Link');
ok((await gast.request.get(`${B}/partner/falsch${s}/netz`)).status() === 404, 'falscher Link: nichts');
// im Bauportal: Freigeben aus dem Gebäudemodell
await a.goto(B + '/?app=gebaeudemodell&ansicht=raeume'); await a.waitForTimeout(1500);
if (!(await a.locator('.projektwahl-knopf').innerText()).includes('Muster')) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(1000); }
const knopf = a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Freigeben' });
ok(await knopf.count() === 1, 'Gebäudemodell: Knopf „Freigeben“');
if (await knopf.count()) { await knopf.click(); const d = a.getByRole('dialog', { name: 'Gebäude freigeben' }); await d.waitFor();
  ok(/Familie Muster/.test(await d.innerText()) && /mitlaufend/.test(await d.innerText()), 'Fenster „Gebäude freigeben“ mit dem Link'); }
ok(!fehler.length, 'keine Fehler in den Seiten ' + fehler.join(' | '));
await br.close();
