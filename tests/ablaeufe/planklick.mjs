// Planansicht als Mitarbeiter:in (Meldung 09.12.2026, Edge): Klick auf die Zeile öffnet rechts die Karte, Klick auf den Dateinamen
// öffnet den Plan, der Haken wählt jedes Mal. Läuft nach planversand.mjs (Projektordner mit Plänen am Musterprojekt)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
{ const ctx = await br.newContext(); const m = await ctx.newPage(); await m.goto(B); await m.getByLabel('Anmeldename').fill('mk'); await m.getByLabel('Kennwort').fill('ein-langes-kennwort'); await m.getByRole('button', { name: 'Anmelden' }).click(); await m.locator('.st-raster').waitFor();
  const o = (await (await m.request.get(B + '/api/schnappschuss')).json()).objekte; const pr = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), anna = o.benutzer.find((x) => x.werte.name === 'Anna');
  if (!o.projekt_mitglied?.some((x) => x.werte.projekt === pr.id && x.werte.benutzer === anna.id))
    await m.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt_mitglied', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: pr.id, benutzer: anna.id } }] } });
  await ctx.close(); }
await a.goto(B); await a.getByLabel('Anmeldename').fill('anna'); await a.getByLabel('Kennwort').fill('anna-kennwort-1'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.goto(B + '/?app=dateien&ansicht=plaene'); await a.waitForTimeout(1500);
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(500);
const mitte = a.locator('.platz-mitte');
await mitte.locator('tbody tr:not([aria-hidden])').first().waitFor({ timeout: 20000 }).catch(async () => { console.log((await mitte.innerText()).slice(0, 400)); });
const zeile = mitte.locator('tbody tr:not([aria-hidden])', { hasText: 'Schnitt' });
await zeile.locator('td').nth(3).click(); await a.waitForTimeout(500);
ok(await a.locator('.platz-rechts .pl-details').count() === 1, 'Klick auf die Zeile: rechts die Karte des Plans');
ok(await zeile.evaluate((tr) => tr.classList.contains('gewaehlt')), 'Zeile gewählt');
// Dateiname öffnet den Plan
await zeile.locator('a').first().click(); await a.waitForTimeout(800);
ok(await a.locator('.dateizeiger, .datei-zeigen, [role=dialog]').count() > 0, 'Klick auf den Dateinamen: Plan geht auf');
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
// Haken: jedes Mal
for (const n of [1, 2, 3]) { await zeile.locator('.auswahl-haken').click(); await a.waitForTimeout(150);
  ok(await zeile.locator('.auswahl-haken').isChecked() === (n % 2 === 1), `Haken Klick ${n}`); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
