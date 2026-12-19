import { chromium } from 'playwright';
import { regelnFertig } from './regelnfertig.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch();
const fehler = [];
const neu = async (opt = {}) => { const c = await br.newContext({ viewport: { width: 1360, height: 850 }, ...opt }); const p = await c.newPage();
  p.on('pageerror', (e) => fehler.push('JS: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); }); return { c, p }; };
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const modul = (p, n) => ({ click: async () => { await p.locator('.kopf .marke').click(); await p.locator('.kachel').filter({ has: p.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await p.getByRole('tab', { name: 'Projekte', exact: true }).click(); } });
const unter = (p, n) => p.getByRole('tab', { name: n, exact: true });

// Einrichtungsassistent
const { c: c1, p: a } = await neu();
await a.goto(B);
await a.getByText('Bauportal einrichten').waitFor();
await a.getByLabel('Name des Büros').fill('GK3 Architektur');
await a.locator('#e-land').click();
await a.getByLabel('Bundesland suchen').fill('nord');
await a.getByRole('option', { name: 'Nordrhein-Westfalen' }).click();
await a.screenshot({ path: '/tmp/pruef/f2-1-assistent.png' });
await a.getByRole('button', { name: 'Weiter' }).click();
await a.getByRole('button', { name: 'Weiter' }).click();
ok(await a.getByText('Bitte deinen Namen eintragen').isVisible(), 'Assistent: Schritt 2 prüft die Eingaben');
await a.getByLabel('Dein Name').fill('Matthias');
await a.getByLabel(/Anmeldename/).fill('mk');
await a.getByLabel(/Kennwort/).fill('ein-langes-kennwort');
await a.getByRole('button', { name: 'Weiter' }).click();
await a.getByText('Musterprojekt anlegen').waitFor();
await a.getByRole('button', { name: 'Einrichten und anmelden' }).click();
// „Was ist neu“ kommt nach dem Anmelden einmal von selbst (wie bisher) – gesehen
await a.getByRole('dialog', { name: 'Was ist neu' }).waitFor(); ok(true, 'Was ist neu: nach dem Anmelden von selbst');
await a.getByRole('dialog', { name: 'Was ist neu' }).getByRole('button', { name: 'Gesehen' }).click();
await modul(a, 'Adressen').click();
await a.locator('tbody tr', { hasText: 'Muster Rohbau GmbH' }).waitFor();
ok(await a.locator('tbody tr:not([aria-hidden])').count() === 4, 'Assistent: 4 Musterkontakte (mit der Bauherrschaft)');
await modul(a, 'Projekte').click();
await a.locator('tbody tr', { hasText: 'Musterprojekt Wohnhaus' }).waitFor();
ok(true, 'Musterprojekt da');
await modul(a, 'Verwaltung').click();
await unter(a, 'Büro & Standort').click();
ok(await a.getByLabel('Name des Büros').inputValue() === 'GK3 Architektur', 'Bürodaten aus dem Assistenten');
ok((await a.locator('.platz-mitte .feld', { hasText: 'Bundesland' }).locator('.auswahlliste-knopf').innerText()).includes('Nordrhein-Westfalen'), 'Bundesland gesetzt');

// Benutzer anlegen + Kennwort
await unter(a, 'Benutzer').click();
const benutzer = async (name, an, rolle) => {
  await a.getByRole('button', { name: 'Benutzer', exact: true }).click();
  const d = a.getByRole('dialog');
  await d.getByLabel('Name *', { exact: true }).fill(name);
  await d.getByLabel('Anmeldename *').fill(an);
  await d.locator('.feld', { hasText: 'Rolle' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: rolle }).click();
  await d.getByRole('button', { name: 'Anlegen' }).click();
  // Startkennwort (wie bisher): erzeugt, einmal gezeigt – beim ersten Anmelden ein eigenes vergeben
  await a.locator('.karte').getByRole('button', { name: 'Startkennwort erzeugen …' }).click();
  const sd = a.getByRole('dialog', { name: `Startkennwort für ${name}` }); await sd.waitFor();
  const start = (await sd.getByLabel('Startkennwort').innerText()).trim();
  await sd.getByRole('button', { name: 'Fertig' }).click();
  const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: an, kennwort: start }) });
  const ck = r.headers.get('set-cookie').split(';')[0];
  const gesperrt = await fetch(B + '/api/schnappschuss', { headers: { cookie: ck } });
  const neu = await fetch(B + '/api/kennwort', { method: 'POST', headers: { 'content-type': 'application/json', cookie: ck }, body: JSON.stringify({ altesKennwort: start, kennwort: an + '-kennwort-1' }) });
  ok(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/.test(start) && gesperrt.status === 403 && neu.status === 200, `${name}: Startkennwort, vorher gesperrt, eigenes Kennwort vergeben`);
};
await benutzer('Anna', 'anna', 'Mitarbeiter:in');
await benutzer('Bernd', 'bernd', 'Bauleitung');
ok(await a.locator('tbody tr:not([aria-hidden])').count() === 3, '3 Benutzer');
await a.getByRole('button', { name: 'Benutzer', exact: true }).click();
await a.getByRole('dialog').getByLabel('Name *', { exact: true }).fill('Doppelt');
await a.getByRole('dialog').getByLabel('Anmeldename *').fill('ANNA');
await a.getByRole('dialog').locator('.feld', { hasText: 'Rolle' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Gast (extern)' }).click();
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.getByText('Nicht gespeichert: „Anmeldename“ gibt es schon').waitFor();
ok(await a.locator('tbody tr:not([aria-hidden])').count() === 3, 'doppelter Anmeldename wird abgelehnt und verschwindet wieder');
await a.screenshot({ path: '/tmp/pruef/f2-2-benutzer.png' });

// Anna meldet sich an
const anmelden = async (name) => { const { c, p } = await neu(); await p.goto(B); await p.getByLabel('Anmeldename').fill(name); await p.getByLabel('Kennwort').fill(name + '-kennwort-1'); await p.getByRole('button', { name: 'Anmelden' }).click(); await p.locator('.kopf nav').waitFor(); await p.getByRole('dialog', { name: 'Was ist neu' }).getByRole('button', { name: 'Gesehen' }).click(); return { c, p }; };
const { p: an } = await anmelden('anna');
await modul(an, 'Adressen').click();
await an.locator('tbody tr', { hasText: 'Muster Rohbau GmbH' }).waitFor();
await an.locator('tbody tr', { hasText: 'Muster Rohbau GmbH' }).getByText('Muster Rohbau GmbH').click();
ok(await an.locator('.karte').getByRole('button', { name: /^(Kontakt|Firma) löschen$/ }).count() === 0, 'Anna (Mitarbeiterin): kein Löschen-Knopf');
await modul(an, 'Projekte').click();
await an.getByText('Noch keine Projekte.').waitFor();
ok(await an.getByRole('button', { name: 'Projekt', exact: true }).count() === 0, 'Anna sieht kein Projekt und kann keins anlegen');
await modul(an, 'Verwaltung').click();
ok(await an.getByRole('tab', { name: 'Rechte' }).count() === 0, 'Anna: keine Rechte-Ansicht');
ok(await an.getByRole('tab', { name: 'Benutzer', exact: true }).count() === 0, 'Anna: Benutzer nur mit Freigabe des Bereichs (wie bisher)');

// Admin macht Anna zum Mitglied -> Projekt erscheint live
await modul(a, 'Projekte').click();
await a.locator('tbody tr', { hasText: 'Musterprojekt' }).click();
await a.getByRole('switch', { name: 'Anna ist Mitglied' }).click();
await a.screenshot({ path: '/tmp/pruef/f2-3-projekt.png' });
// 13.12.2026: auch wer alle Projekte sieht (hier die Admin), hat einen Schalter – für „Meine Projekte“ und die Meldungen
ok(await a.locator('.schaltliste li', { hasText: 'sieht alle Projekte' }).getByRole('switch').count() > 0, 'Mitglied-Schalter auch für alle, die alle Projekte sehen');
await modul(an, 'Projekte').click();
await an.locator('tbody tr', { hasText: 'Musterprojekt Wohnhaus' }).waitFor({ timeout: 5000 });
ok(true, 'Mitgliedschaft: Projekt erscheint bei Anna ohne Neuladen');
await an.locator('tbody tr', { hasText: 'Musterprojekt' }).click();
ok(await an.locator('.karte').getByLabel('Projektname *').getAttribute('readonly') !== null, 'Anna: Projekt nur ansehen');
await a.getByRole('switch', { name: 'Anna ist Mitglied' }).click();
await an.getByText('Noch keine Projekte.').waitFor({ timeout: 5000 });
ok(true, 'Mitgliedschaft entfernt: Projekt verschwindet bei Anna');
await a.getByRole('button', { name: 'Zurück', exact: true }).click();
await an.locator('tbody tr', { hasText: 'Musterprojekt Wohnhaus' }).waitFor({ timeout: 5000 });
ok(true, 'Rückgängig stellt die Mitgliedschaft wieder her');
await regelnFertig(a.request, B);   // Regeln für „Alles offen“ eingerichtet (17.12.2026) – die Abläufe danach rechnen mit Vorschlägen

// Rollen & Rechte (neu seit 28.11.2026): Mitarbeiter:in darf Kontakte löschen -> Knopf erscheint bei Anna ohne Neuladen
await modul(a, 'Verwaltung').click();
await unter(a, 'Rollen & Rechte').click();
const rt = a.locator('table.rechte'); await rt.waitFor();
await a.screenshot({ path: '/tmp/pruef/f2-4-rechte.png' });
await rt.locator('tr', { hasText: 'Adressen' }).first().getByRole('button', { name: '▸' }).click().catch(() => {});
await rt.getByRole('checkbox', { name: 'Mitarbeiter:in: Kontakte löschen' }).click();
await modul(an, 'Adressen').click();
await an.locator('tbody tr', { hasText: 'Muster Rohbau GmbH' }).getByText('Muster Rohbau GmbH').click();
await an.locator('.karte').getByRole('button', { name: /^(Kontakt|Firma) löschen$/ }).waitFor({ timeout: 12000 });
ok(true, 'Recht geändert: Löschen-Knopf erscheint bei Anna ohne Neuladen');
await rt.getByRole('radiogroup', { name: 'Mitarbeiter:in: Adressen' }).getByRole('radio', { name: 'aus' }).click();
await an.locator('.st-raster').waitFor({ timeout: 5000 }); await an.locator('.kachel', { hasText: 'Adressen' }).waitFor({ state: 'detached', timeout: 5000 });
ok(true, 'App aus: Adressen verschwindet bei Anna');
await a.getByRole('button', { name: 'Zurück', exact: true }).click();
await an.locator('.kachel:has-text("Adressen"), .kopf .modulname:has-text("Adressen")').first().waitFor({ timeout: 5000 });   // die App ist wieder da (Anna kommt gleich wieder hinein)
ok(true, 'Rückgängig holt das Recht zurück');
if (!(await rt.getByRole('checkbox', { name: 'Mitarbeiter:in: Kontakte löschen' }).isVisible())) await rt.locator('tr', { hasText: 'Adressen' }).first().getByRole('button', { name: '▸' }).click().catch(() => {});
await rt.getByRole('checkbox', { name: 'Mitarbeiter:in: Kontakte löschen' }).click(); await a.waitForTimeout(400);   // wieder wie ab Werk: die Abläufe danach rechnen damit

console.log(fehler.length ? 'Fehler:\n' + fehler.join('\n') : 'keine JavaScript-Fehler');
if (fehler.length) process.exitCode = 1;
await br.close();
