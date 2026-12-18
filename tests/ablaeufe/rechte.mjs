// Verwaltung → Rollen & Rechte (28.11.2026): Rolle anlegen (Kopie), App an/nur lesen/aus, aufklappen, Ausnahme je Person,
// Bereiche der Verwaltung, „Wer darf hier hinein?“ – Anna (Mitarbeiterin) sieht danach, was freigegeben ist. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const neu = async (name, kw) => { const p = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); p.on('pageerror', (e) => fehler.push(e.message));
  await p.goto(B); await p.getByLabel('Anmeldename').fill(name); await p.getByLabel('Kennwort').fill(kw); await p.getByRole('button', { name: 'Anmelden' }).click(); await p.locator('.st-raster').waitFor(); return p; };
const a = await neu('mk', 'ein-langes-kennwort');
const verwaltung = async (p, reiter) => { await p.locator('.kopf .marke').click(); await p.locator('.kachel', { has: p.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); if (reiter) await p.getByRole('tab', { name: reiter }).click(); };
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
await verwaltung(a, 'Rollen & Rechte');
const t = a.locator('table.rechte');
await t.waitFor();
ok(await t.locator('thead th').count() >= 5, 'Spalten je Rolle (ohne Administrator:in)');
{ const sc = a.locator('.rechte-rollen'); await sc.evaluate((e) => { e.scrollTop = 600; }); await a.waitForTimeout(300);
  const k = await t.locator('thead th').nth(1).boundingBox(), r = await sc.boundingBox();
  ok(Math.abs(k.y - r.y) < 3, `Rollen bleiben beim Rollen oben stehen (${Math.round(k.y)} / ${Math.round(r.y)})`); await a.screenshot({ path: '/tmp/pruef/re.png' }); await sc.evaluate((e) => { e.scrollTop = 0; }); }
// neue Rolle als Kopie
await a.locator('.menueleiste').getByRole('button', { name: /^Rolle$/ }).click();
const d = a.getByRole('dialog', { name: 'Neue Rolle' });
await d.getByLabel('Name der Rolle').fill('Praktikum');
await d.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(600);
let S = await snap(); const pr = S.rolle.find((r) => !r.geloescht && r.werte.titel === 'Praktikum');
ok(!!pr && S.recht.filter((r) => !r.geloescht && r.werte.rolle === pr.id).length > 20, 'Rolle „Praktikum“ mit den Rechten der Mitarbeiter:in');
await a.screenshot({ path: '/tmp/pruef/rechte-1.png' });
// App aus für Praktikum
await t.getByRole('radiogroup', { name: 'Praktikum: Bautagebuch' }).getByRole('radio', { name: 'aus' }).click(); await a.waitForTimeout(400);
S = await snap(); ok(S.recht.some((r) => !r.geloescht && r.werte.rolle === pr.id && r.werte.objekt === 'app:bautagebuch' && r.werte.lesen === false), 'Bautagebuch aus: Kachel weg');
// Rückgängig nimmt alles zurück
await a.getByRole('button', { name: 'Zurück', exact: true }).click(); await a.waitForTimeout(400);
S = await snap(); ok(S.recht.some((r) => !r.geloescht && r.werte.rolle === pr.id && r.werte.objekt === 'app:bautagebuch' && r.werte.lesen === true), 'Rückgängig: wieder an');
// aufklappen: Arten mit sehen/ändern/löschen
await t.getByRole('button', { name: '▸' }).first().click();
ok(await a.locator('.tabelle-rollen').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'Rollen × Rechte: acht Rollen ohne waagerechten Rollbalken');
ok(await t.locator('tr.art').count() > 0, 'aufgeklappt: Arten von Einträgen');
// ein Klick weiter unten: die Tabelle bleibt stehen (05.12.2026: sprang nach jedem Klick nach oben und zurück)
{ const bl = a.locator('section.blatt').first();
  await bl.evaluate((e) => { e.scrollTop = e.scrollHeight; }); await a.waitForTimeout(200);
  const vor = await bl.evaluate((e) => e.scrollTop);
  const sprung = await bl.evaluate((e) => new Promise((fertig) => { let min = e.scrollTop; const f = () => { min = Math.min(min, e.scrollTop); }; e.addEventListener('scroll', f); setTimeout(() => fertig(min), 1500); }).then((m) => m), null);
  void sprung;
  const g = t.getByRole('radiogroup', { name: /^Bauleitung: Wiki/ }); await g.getByRole('radio', { name: 'nur lesen' }).click();
  await a.waitForTimeout(1500);
  ok(Math.abs(await bl.evaluate((e) => e.scrollTop) - vor) < 5 && await t.locator('tbody tr').first().evaluate((r) => r.isConnected), 'Klick unten in der Tabelle: sie bleibt stehen');
  await g.getByRole('radio', { name: 'an' }).click(); await a.waitForTimeout(500); }
// Bereiche der Verwaltung: Mitarbeiter:in darf Ablage sehen
await a.getByRole('radio', { name: 'Verwaltung' }).click();
await t.getByRole('radiogroup', { name: 'Mitarbeiter:in: Ablage & Server' }).getByRole('radio', { name: 'sehen' }).click(); await a.waitForTimeout(400);
// Ausnahme für Anna: Kontakte nicht ändern
// klein unter den Reitern (kein eigener Reiter mehr, 05.12.2026): eine Person wählen
await a.getByRole('radio', { name: 'Rollen × Rechte' }).click();
ok(await a.getByRole('radio', { name: 'Wer darf was?' }).count() === 0, 'kein eigener Reiter für Ausnahmen');
await a.getByRole('button', { name: /^Ausnahme für/ }).click(); await a.getByRole('option', { name: /^Anna/ }).click(); await a.waitForTimeout(300);
ok(await t.locator('thead th').count() === 2, 'Ausnahme: nur die eine Person als Spalte');
// Adressen ist noch aufgeklappt (bleibt beim Wechsel der Ansicht)
await t.getByRole('checkbox', { name: 'Anna: Kontakte ändern' }).click(); await a.waitForTimeout(400);
ok(await t.locator('.ausnahme').count() >= 1, 'Ausnahme für Anna markiert');
// „Wer darf hier hinein?“ auf der Seite Ablage & Server
await a.getByRole('tab', { name: 'Ablage & Server' }).click();
ok(await a.locator('details.wer-darf').count() === 1, '„Wer darf hier hinein?“ oben auf der Seite');
// Klick auf den Namen einer Rolle (Wunsch 07.12.2026): Popup über der Seite, kein eigenes Browserfenster
{ await verwaltung(a, 'Rollen & Rechte'); await a.waitForTimeout(600); const seiten = a.context().pages().length; await a.getByRole('button', { name: 'Gast (extern)' }).first().click(); const d = a.getByRole('dialog', { name: /Rolle: Gast/ }); await d.waitFor();
  ok(a.context().pages().length === seiten && await d.getByLabel(/Name der Rolle/).count() === 1, 'Rolle bearbeiten als Popup');
  await d.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300); }
// Anna sieht jetzt Ablage & Server (nur sehen), aber nicht Rollen & Rechte, und kann Kontakte nicht ändern
const an = await neu('anna', 'anna-kennwort-1');
await verwaltung(an);
ok(await an.getByRole('tab', { name: 'Ablage & Server' }).count() === 1 && await an.getByRole('tab', { name: 'Rollen & Rechte' }).count() === 0, 'Anna: Ablage & Server ja, Rollen & Rechte nein');
const r = await an.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'anlegen', objektId: crypto.randomUUID(), werte: { name: 'Test' } }] } });
ok(/Recht/.test(JSON.stringify(await r.json())), 'Anna: Kontakt anlegen abgelehnt (Ausnahme)');
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
