// App Zeiten (wie bisher): Mein Tag – Zeiten anlegen und ändern (Takt, Überschneidung), Kommen/Gehen/Pause, Bestätigen und wieder
// öffnen; Woche; Monat – Urlaub eintragen, Zeitkonto; Arbeitszeitmodell der Büroleitung. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Zeiten$/ }) }).click();
const M = a.locator('.platz-mitte');
await M.locator('.zt-zahlen').waitFor();
const zahl = async (t) => (await M.locator('.zt-zahlen span', { hasText: t }).locator('b').innerText());
// einen Arbeitstag wählen (Mi 02.12.2026 – fest, damit der Test nicht vom Wochentag abhängt)
const iso = (t) => { const m = /(\d\d)\.(\d\d)\.(\d\d)/.exec(t); return `20${m[3]}-${m[2]}-${m[1]}`; };
for (let i = 0; i < 400; i++) { const t = iso(await M.locator('.zt-datum').innerText()); if (t === '2026-12-02') break; await M.getByRole('button', { name: t > '2026-12-02' ? 'Tag davor' : 'Tag danach' }).click(); }
ok(await zahl('Soll') === '8:00', 'Mittwoch: Soll 8:00');
await M.getByRole('button', { name: '＋ Zeit' }).click(); await a.waitForTimeout(300);
const zeilen = M.locator('.zt-zeiten tbody tr[data-id]:not(.zt-neu)');
ok(await zeilen.count() === 0 && await M.locator('.zt-neu').count() === 1, 'neue Zeile – gespeichert erst mit der ersten Angabe');
let von = M.locator('.zt-neu td').nth(0).locator('input');
await von.fill('807'); await von.press('Tab'); await a.waitForTimeout(300);
ok(await zeilen.count() === 1, 'Zeit angelegt');
const bis = zeilen.first().locator('td').nth(1).locator('input');
await bis.fill('12:02'); await bis.press('Tab'); await a.waitForTimeout(300);
ok(await zeilen.first().locator('td').nth(0).locator('input').inputValue() === '08:00' && await zeilen.first().locator('td').nth(1).locator('input').inputValue() === '12:00', 'auf den Takt gerundet: 08:00–12:00');
await M.getByRole('button', { name: '＋ Zeit' }).click(); await a.waitForTimeout(300);
await M.locator('.zt-neu td').nth(0).locator('input').fill('12:30'); await M.locator('.zt-neu td').nth(0).locator('input').press('Tab'); await a.waitForTimeout(300);
const z2 = zeilen.nth(1);
await z2.locator('td').nth(1).locator('input').fill('17'); await z2.locator('td').nth(1).locator('input').press('Tab'); await a.waitForTimeout(300);
await z2.locator('td').nth(3).getByRole('button').click(); await a.getByRole('option', { name: 'LPh 8 Objektüberwachung' }).click(); await a.waitForTimeout(300);
ok(await zahl('Projekte') === '8:30' && await zahl('Ist') === '8:30', `zwei Zeiten: Projekte ${await zahl('Projekte')}, Ist ${await zahl('Ist')} (Pause 30 aus der Lücke)`);
// Überschneidung: die geänderte behält ihre Zeit
await zeilen.nth(1).locator('td').nth(0).locator('input').fill('11'); await zeilen.nth(1).locator('td').nth(0).locator('input').press('Tab'); await a.waitForTimeout(300);
ok(await zeilen.first().locator('td').nth(1).locator('input').inputValue() === '11:00', 'Überschneidung: die erste endet jetzt um 11:00');
await a.getByRole('button', { name: /^Zurück/ }).first().click(); await a.waitForTimeout(300);
ok(await zeilen.first().locator('td').nth(1).locator('input').inputValue() === '12:00', 'Rückgängig: in einem Schritt wieder 12:00');
// Kommen fest → Ist danach
const kommen = M.locator('.zt-arbeitszeit label', { hasText: 'Kommen' }).locator('input');
await kommen.fill('7:45'); await kommen.press('Tab'); await a.waitForTimeout(300);
ok(await zahl('Ist') === '8:30', 'Kommen 07:45: die Viertelstunde bis zur ersten Zeit zählt wie bisher als Pause – Ist ' + await zahl('Ist'));
await M.getByRole('button', { name: 'Tag bestätigen' }).click(); await a.waitForTimeout(300);
ok(/Bestätigt am/.test(await M.innerText()) && await M.getByRole('button', { name: '＋ Zeit' }).count() === 0, 'bestätigt: fest, kein „＋ Zeit“');
ok(/\+0:30/.test(await zahl('Saldo')), 'Saldo nach dem Bestätigen +0:30: ' + await zahl('Saldo'));
await a.screenshot({ path: '/tmp/pruef/zeiten-tag.png' });
// Woche
await a.locator('.platz-links').getByText('Woche', { exact: true }).click(); await a.waitForTimeout(300);
ok(/✓ bestätigt/.test(await M.innerText()) && /Projektzeiten der Woche/.test(await M.innerText()), 'Woche: Tag bestätigt, Projektzeiten');
// Monat: Urlaub 21.–23.12.
await a.locator('.platz-links').getByText('Monat & Urlaub', { exact: true }).click(); await a.waitForTimeout(300);
const zelle = (n) => M.locator('.zt-zelle').filter({ has: a.locator('b', { hasText: new RegExp(`^${n}$`) }) }).first();
await zelle(21).click(); await zelle(23).click({ modifiers: ['Shift'] });
await M.getByRole('button', { name: /^Eintragen \(3\)/ }).click(); await a.waitForTimeout(300);
const konto = await M.locator('.kos-karte', { hasText: 'Zeitkonto' }).innerText();
ok(/geplant\s+3/.test(konto) && /übrig\s+27/.test(konto), 'Urlaub 21.–23.12. eingetragen: geplant 3, übrig 27');
ok(/Urlaub/.test(await zelle(22).innerText()), 'Kalender zeigt Urlaub: ' + (await zelle(22).innerText()).replace(/\s+/g, ' '));
await a.screenshot({ path: '/tmp/pruef/zeiten-monat.png' });
// Büroleitung: Arbeitszeitmodell
await a.locator('.platz-links').getByText('Arbeitszeitmodelle', { exact: true }).click(); await a.waitForTimeout(300);
ok(await M.locator('table').count() >= 1, 'Arbeitszeitmodelle: Tabelle');
await a.locator('.platz-links').getByText('Einstellungen', { exact: true }).click(); await a.waitForTimeout(400);
ok(/Arbeitszeit je Wochentag/.test(await a.locator('main').innerText()), 'Einstellungen: Arbeitszeit je Wochentag');
{ const fr = a.locator('.zt-az tr', { hasText: /^Fr/ }).locator('input').nth(1); ok(await fr.inputValue() === '14:00', 'Freitag bis 14:00 ab Werk');
  await fr.fill('15'); await fr.press('Tab'); await a.waitForTimeout(300);
  ok(await a.locator('.zt-az tr', { hasText: /^Fr/ }).locator('input').nth(1).inputValue() === '15:00', 'Freitag bis 15:00 geändert'); }
await a.screenshot({ path: '/tmp/pruef/zeiten-einst.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
