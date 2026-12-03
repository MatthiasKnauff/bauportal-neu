// Abhängigkeiten (Leistungskatalog): jede Spalte rollt für sich – die Mitte bleibt stehen, nur die lange Liste rollt (02.12.2026). Läuft nach f2.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 700 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// ein Katalog: „kern“ mit 15 Nachfolgern
const bef = [{ k: 'kern', n: 'Rohbau', v: '' }, ...Array.from({ length: 15 }, (_, i) => ({ k: 'n' + i, n: 'Folgeleistung ' + (i + 1), v: 'kern' }))]
  .map((x) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'leistungsvorlage', art: 'anlegen', objektId: crypto.randomUUID(), werte: { name: x.n, kennung: x.k, vorgaenger: x.v, dauer: 2, abschnitt: 'Rohbau' } }));
const r = await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: bef } }); ok(r.ok(), 'Katalog angelegt');
await a.goto('http://localhost:8000/?app=bauzeitenplan&ansicht=abhaengigkeiten'); await a.locator('.kn-spalten').waitFor({ timeout: 15000 }); await a.waitForTimeout(500);
// die Leistung mit den meisten Nachfolgern wählen
const eintraege = a.locator('.kn-liste .kn-eintrag'); let best = 0;
await a.locator('.kn-liste details').evaluateAll((d) => d.forEach((x) => { x.open = true; }));
for (let i = 0; i < Math.min(await eintraege.count(), 40); i++) {
  await eintraege.nth(i).click(); await a.waitForTimeout(60);
  const n = await a.locator('.kn-seite[aria-label="Nachfolger"] .kn-kiste').count(); if (n > best) best = n;
  if (n >= 8) break;
}
// Variante A (02.12.2026): der Katalog ist die erste Spalte der Mitte, das eine Suchfeld oben filtert ihn
ok(await a.locator('.kn-spalten > .kn-liste').count() === 1 && await a.getByLabel('Leistung suchen').count() === 0, 'Katalog als erste Spalte in der Mitte, keine zweite Suche');
ok(await a.locator('.kn-liste .kn-suche input').count() === 1 && await a.locator('.menueleiste input[type=search], [role=toolbar] input[type=search]').count() === 0, 'Suche steht über dem Leistungskatalog, nicht in der Menüleiste (03.12.)');
{ const such = a.locator('.kn-liste').getByPlaceholder(/durchsuchen/); await such.fill('Folgeleistung 1'); await a.waitForTimeout(400);
  const n = await a.locator('.kn-liste .kn-eintrag').count();
  ok(n >= 1 && n < 16, `Suchfeld über dem Katalog filtert ihn (${n} statt 16)`);
  await such.fill(''); await a.waitForTimeout(300); }
const m = await a.evaluate(() => { const g = (s) => document.querySelector(s); const kn = g('.kn'), nach = g('.kn-seite[aria-label="Nachfolger"]'), mitte = g('.kn-mittelspalte');
  return { kn: kn.scrollHeight - kn.clientHeight, nach: nach.scrollHeight - nach.clientHeight, nachRollt: getComputedStyle(nach).overflowY, mitteOben: mitte.getBoundingClientRect().top }; });
ok(m.kn <= 1, 'die Fläche als Ganzes rollt nicht (' + m.kn + ')');
ok(m.nachRollt === 'auto' && (best < 8 || m.nach > 0), `Nachfolger rollen für sich (${best} Nachfolger, ${m.nach} px mehr)`);
const oben = m.mitteOben;
await a.locator('.kn-seite[aria-label="Nachfolger"]').evaluate((e) => { e.scrollTop = 400; }); await a.waitForTimeout(100);
ok(Math.abs((await a.locator('.kn-mittelspalte').boundingBox()).y - oben) < 1, 'die Mitte bleibt beim Rollen stehen');
await a.screenshot({ path: '/tmp/pruef/knrollen.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
