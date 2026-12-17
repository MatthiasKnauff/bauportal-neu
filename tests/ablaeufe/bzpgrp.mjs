// Läuft nach bzp.mjs
// Bauzeitenplan: Leistungen eintippen, Dauer/Vorgänger, Gruppe, Balken ziehen, verknüpfen, Strg+Z
import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000';
// Knopf der Menüleiste – liegt er bei wenig Platz in „»“, erst aufklappen (wie im bisherigen Bauportal)
const leisteKnopf = async (n) => { const b = a.getByRole('button', { name: n, exact: true }); if (!(await b.count())) await a.locator('.band-mehr').click(); await b.click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1500, height: 950 } }); const a = await c.newPage();
a.on('response', (r) => { if (r.status() === 409) console.log('     409:', r.url(), r.request().postData()?.slice(0, 300)); });
a.on('pageerror', (e) => fehler.push('JS: ' + e.message)); a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bauzeitenplan');
await a.locator('.bzp-zeile').first().waitFor();
const zeilen = a.locator('.bzp-zeilen .bzp-zeile:not(.bzp-neu)');
// Plan wie vom Assistenten: zwei Wohnungen, je Rohbau und Ausbau
const s = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const vs = s.vorgang.filter((x) => !x.geloescht);
const ver = vs[0].werte.version, pr = vs[0].werte.projekt;
const bef = [];
for (const x of vs) bef.push({ id: crypto.randomUUID(), gesehen: 0, objekt: 'vorgang', art: 'loeschen', objektId: x.id });
let r = 0; const mk = (name, ebene, kennung = '', extra = {}) => { const id = crypto.randomUUID(); bef.push({ id: crypto.randomUUID(), gesehen: 0, objekt: 'vorgang', art: 'anlegen', objektId: id, werte: { projekt: pr, version: ver, name, ebene, reihe: ++r, dauer: kennung ? 0 : 3, fortschritt: 0, kennung, ...extra } }); return id; };
for (const w of ['Wohnung 1', 'Wohnung 2']) {
  mk(w, 0, `assistent:_unit@${w}`);
  mk('Rohbau', 1, `assistent:_grp:rohbau@${w}`); mk('Mauern', 2, '', { gewerk: 'Maurer' }); mk('Decke', 2, '', { gewerk: 'Maurer' });
  mk('Ausbau', 1, `assistent:_grp:ausbau@${w}`); mk('Elektro', 2, '', { gewerk: 'Elektro' }); mk('Putz', 2, '', { gewerk: 'Putzer' });
}
await a.request.post(B + '/api/befehle', { data: { befehle: bef } });
await a.reload(); await a.locator('.bzp-zeile').first().waitFor();
const namen = async () => (await zeilen.evaluateAll((l) => l.map((z) => z.querySelectorAll('.bzp-zelle')[1].textContent.trim().replace(/^[−+]/, ''))));
console.log('     vorher:', (await namen()).join(' | '));
await leisteKnopf('Gruppieren …');
const d = a.getByRole('dialog');
await d.getByRole('radio', { name: 'Bauphase › Gebäudeteil' }).click();
const vorschau = await d.locator('.grp-zeile').allInnerTexts();
ok(vorschau.slice(0, 4).join('|') === 'Rohbau|Wohnung 1|Mauern|Decke', 'Vorschau: Bauphase außen – ' + vorschau.join(' | '));
await a.screenshot({ path: '/tmp/pruef/bzpgrp.png' });
await d.getByRole('button', { name: 'Gruppieren', exact: true }).click(); await a.waitForTimeout(600);
const n = await namen();
ok(n.join('|') === 'Rohbau|Wohnung 1|Mauern|Decke|Wohnung 2|Mauern|Decke|Ausbau|Wohnung 1|Elektro|Putz|Wohnung 2|Elektro|Putz', 'Plan nach Bauphase › Gebäudeteil: ' + n.join(' | '));
// Detail grob: nur die Phasen
await leisteKnopf('Grob');
ok((await namen()).join('|') === 'Rohbau|Ausbau', 'Detail grob: oberste Gruppen zu');
{ const zu = a.locator('.bzp-gruppe-zu');
  const f = await zu.evaluateAll((l) => l.map((r) => getComputedStyle(r).fill));
  ok(f.length === 2 && f.every((x) => !/128, 128, 128|rgb\((\d+), \1, \1\)/.test(x)) && f[0] !== f[1], 'Detail grob: Gruppenbalken in der Farbe der Gewerke (Rohbau: Maurer, Ausbau anders) – ' + f.join(' / ')); }
await leisteKnopf('Fein');
ok((await namen()).length === 14, 'Detail fein: alles offen');
// wieder zurück: Gebäudeteil › Bauphase
await leisteKnopf('Gruppieren …');
await d.getByRole('button', { name: 'Gruppieren', exact: true }).click(); await a.waitForTimeout(600);
ok((await namen()).slice(0, 4).join('|') === 'Wohnung 1|Rohbau|Mauern|Decke', 'wieder Gebäudeteil außen: ' + (await namen()).slice(0, 5).join(' | '));
await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
ok((await namen())[0] === 'Rohbau', 'Strg+Z: ein Schritt');
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
