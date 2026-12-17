import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
// Läuft nach bzp.mjs (braucht Leistungen im Bauzeitenplan)
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bauzeitenplan'); await a.locator('.bzp-zeile').first().waitFor();
await a.locator('.bzp-zeile').nth(2).click(); await a.locator('.karte').waitFor();
const b = async () => a.locator('.karte-blaettern span').innerText();
ok(/^3 von \d+$/.test(await b()), 'Karte: ' + await b());
await a.getByRole('button', { name: 'Nächster Eintrag' }).click();
ok((await b()).startsWith('4 von'), 'Blättern › springt zur nächsten Leistung');
ok(await a.locator('.karte').getByText(/^Nachfolger:/).count() === 1, 'Nachfolger in der Karte');
await a.screenshot({ path: '/tmp/pruef/st1-karte.png' });
await a.getByRole('tab', { name: 'Projektinformationen' }).click();
{ const d = a.getByRole('dialog', { name: 'Projektinformationen' }); await d.waitFor();
  ok(await d.getByLabel('Projektanfang').inputValue() === '16.11.2026', 'Projektinformationen zeigen den Projektanfang');
  await d.getByRole('button', { name: 'Arbeitszeit & Feiertage …' }).click(); }
{ const d = a.getByRole('dialog', { name: 'Arbeitszeit & Feiertage' }); await d.waitFor();
  ok(await d.getByRole('radio', { name: 'Nordrhein-Westfalen', exact: true }).getAttribute('aria-checked') === 'true', 'Feiertage: Nordrhein-Westfalen');
  ok(/Weihnachtstag/.test(await d.locator('.az-tage').innerText().catch(() => '')) || /Keine Feiertage/.test(await d.innerText()), 'Freie Tage im Projektzeitraum');
  await d.getByRole('button', { name: /Weihnachtsferien/ }).click();
  ok(await d.locator('.az-frei tbody tr').count() === 1 && await d.locator('.az-frei input[aria-label=Bezeichnung]').first().inputValue() === 'Weihnachtsferien', 'Vorlage Weihnachtsferien eingetragen');
  await a.screenshot({ path: '/tmp/pruef/st1-arbeitszeit.png' });
  await d.getByRole('button', { name: 'OK' }).click(); }
{ const s = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  ok(s.freier_tag?.some((f) => !f.geloescht && f.werte.name === 'Weihnachtsferien' && f.werte.jaehrlich === true), 'OK speichert die freien Tage'); }
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
{ const s = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  ok(!s.freier_tag?.some((f) => !f.geloescht && f.werte.name === 'Weihnachtsferien'), 'ein Rückgängig nimmt alles zurück'); }
const snap = await (await a.request.get('http://localhost:8000/api/schnappschuss')).json();
const pid = snap.objekte.projekt[0].id, kid = snap.objekte.kontakt.find((k) => k.werte.name === 'Muster Rohbau GmbH').id;
await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), objekt: 'projekt_kontakt', art: 'anlegen', objektId: crypto.randomUUID(), gesehen: 0, werte: { projekt: pid, kontakt: kid, aufgabe: 'Rohbau', vergabe: 'beauftragt' } }] } });
await zu(a, 'Adressen');
await a.locator('.kachelliste-eintrag, .platz-mitte tbody tr:not([aria-hidden])').first().waitFor();
await a.getByRole('button', { name: 'Tabelle', exact: true }).click().catch(() => {});
// Adressen beginnen mit den Beteiligten des Projekts (wie im alten Bauportal) – zum Blättern über alle den Projektfilter weg
await a.getByRole('button', { name: 'Filter Projekt entfernen' }).click();
await a.locator('.platz-mitte tbody tr', { hasText: 'Muster Rohbau' }).first().click();
ok((await b()) === '4 von 4', 'Blättern folgt der Sortierung der Tabelle: ' + await b());
await a.locator('.karte').getByRole('tab', { name: 'Projekte' }).click();
const pr = a.locator('.karte');
ok(await pr.locator('.kontakt-projekte .verweis', { hasText: 'Musterprojekt' }).count() === 1, 'Kontaktkarte: Projekte, an denen er beteiligt ist');
await a.screenshot({ path: '/tmp/pruef/st1-kontakt.png' });
await pr.locator('.kontakt-projekte .verweis', { hasText: 'Musterprojekt' }).click();
await a.locator('.karte h2', { hasText: 'Musterprojekt' }).waitFor();
ok(true, 'Klick springt zum Projekt');
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
