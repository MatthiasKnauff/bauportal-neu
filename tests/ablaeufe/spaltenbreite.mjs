// Spaltenbreite wie in Excel in jeder Tabelle: Trennlinie im Kopf ziehen ändert die Breite dieser Spalte, Doppelklick macht alle
// Spalten passend zum Inhalt. Geprüft: Adressen (Baustein Tabelle), Preisspiegel (LV-Spalte und Spalte je Bieter:in),
// Versand & Rücklauf (einfache Tabelle). Läuft nach ava.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 2400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const lv = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name)), firma = S.kontakt.find((x) => !x.geloescht && x.werte.art === 'firma');
if (!S.angebot.some((x) => !x.geloescht && x.werte.lv === lv.id)) await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: lv.werte.projekt, lv: lv.id, bieter: firma.id } }] } });
const breite = async (kopf) => (await kopf.boundingBox()).width;
const pruefen = async (name, kopf, alle) => {
  const w0 = await breite(kopf), g = await kopf.locator('.griff').boundingBox();
  await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await a.mouse.down();
  for (let i = 1; i <= 6; i++) await a.mouse.move(g.x + g.width / 2 + i * 10, g.y + g.height / 2);
  await a.mouse.up(); await a.waitForTimeout(300);
  const w1 = await breite(kopf);
  ok(Math.abs(w1 - w0 - 60) < 8, `${name}: Trennlinie ziehen – ${Math.round(w0)} → ${Math.round(w1)} px`);
  // wie in Excel: knapp rechts der Linie gegriffen zieht dieselbe Spalte; die anderen Spalten bleiben, wie sie sind; nichts wird verschoben
  const reihe0 = await alle.evaluateAll((l) => l.map((x) => x.dataset.spalte)), andere0 = await Promise.all((await alle.all()).map(breite));
  const linie = (await kopf.boundingBox()); const x = linie.x + linie.width + 3, y = linie.y + linie.height / 2;
  await a.mouse.move(x, y); await a.mouse.down(); for (let i = 1; i <= 4; i++) await a.mouse.move(x - i * 10, y); await a.mouse.up(); await a.waitForTimeout(300);
  const w2 = await breite(kopf), andere1 = await Promise.all((await alle.all()).map(breite)), reihe1 = await alle.evaluateAll((l) => l.map((x) => x.dataset.spalte));
  const i0 = reihe0.indexOf(await kopf.getAttribute('data-spalte'));
  ok(Math.abs(w1 - w2 - 40) < 8, `${name}: rechts der Linie gegriffen – dieselbe Spalte ${Math.round(w1)} → ${Math.round(w2)} px`);
  ok(reihe1.join() === reihe0.join() && andere1.every((w, i) => i === i0 || Math.abs(w - andere0[i]) < 2), `${name}: übrige Spalten unverändert, nichts verschoben`);
  const vorher = await Promise.all((await alle.all()).map(breite));
  await kopf.locator('.griff').dblclick(); await a.waitForTimeout(400);
  const nachher = await Promise.all((await alle.all()).map(breite));
  ok(nachher.some((w, i) => Math.abs(w - vorher[i]) > 2), `${name}: Doppelklick – alle Spalten passend (${nachher.map(Math.round).join(', ')})`);
};
// Adressen (Baustein Tabelle)
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.locator('.tabelle th[data-spalte]').first().waitFor();
await pruefen('Adressen', a.locator('.tabelle th[data-spalte]').nth(1), a.locator('.tabelle th[data-spalte]'));
// Preisspiegel: LV-Spalte und Spalte je Bieter:in
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.waitForTimeout(500);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: lv.werte.name }); if (await r.count()) await r.first().click(); await a.waitForTimeout(500); }
const lvKopf = a.locator('.lvt-kopf [role=columnheader][data-spalte]');
await pruefen('Preisspiegel, LV-Spalte', a.locator('.lvt-kopf [role=columnheader][data-spalte="menge"]'), lvKopf);
const b = a.locator('.lvt-kopf [role=columnheader][data-spalte^="a:"]').first();
const wb = await breite(b), gb = await b.locator('.griff').boundingBox();
await a.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2); await a.mouse.down(); for (let i = 1; i <= 6; i++) await a.mouse.move(gb.x + gb.width / 2 + i * 10, gb.y + gb.height / 2); await a.mouse.up(); await a.waitForTimeout(300);
ok(Math.abs(await breite(b) - wb - 60) < 8, `Preisspiegel, Spalte je Bieter:in ziehen – ${Math.round(wb)} → ${Math.round(await breite(b))} px`);
// Versand & Rücklauf (einfache Tabelle)
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.locator('table.versand th[data-spalte]').first().waitFor();
await pruefen('Versand & Rücklauf', a.locator('table.versand th[data-spalte]').nth(1), a.locator('table.versand th[data-spalte]'));
await a.reload(); await a.waitForTimeout(1500);
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
