// Gebäudemodell: mehrere Bauteile wählen und gemeinsam ändern (ein Feld für alle) – nach ifc.mjs
import { chromium } from 'playwright';
import { belegBeantworten } from './_beleg.mjs';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.getByRole('tab', { name: 'Vorentwurf' }).click().catch(() => {});
await belegBeantworten(a);   // die erste Eingabe von Hand fragt nach dem Beleg (23.12.2026)
const Z = a.locator('.platz-mitte tbody tr:not([aria-hidden])'); await Z.first().waitFor();
console.log('     Bauteile:', await Z.count());
await Z.nth(0).getByRole('checkbox').check(); await Z.nth(1).getByRole('checkbox').check();
const leiste = a.getByRole('toolbar', { name: 'Auswahl' });
ok(/^2 von/.test(await leiste.locator('b').innerText()), 'Haken auch im Gebäudemodell: 2 gewählt');
await leiste.getByRole('button', { name: 'Gemeinsam bearbeiten …' }).click();
const d = a.getByRole('dialog');
ok((await d.innerText()).includes('2 Bauteile (gewählt)'), 'Maske: 2 Bauteile (gewählt)');
await d.getByLabel('Gewerk', { exact: true }).fill('Rohbau'); await d.getByRole('button', { name: 'Bei allen 2 übernehmen' }).click(); await a.waitForTimeout(400);
await a.getByLabel('Suchen und filtern').fill('Rohbau'); await a.waitForTimeout(300);
ok(/^2 von/.test(await a.locator('.zaehler').innerText()), 'Gewerk „Rohbau“ bei beiden gesetzt: ' + await a.locator('.zaehler').innerText());
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Zurück' }).click(); await a.waitForTimeout(300);
ok(/^0 von|Kein Treffer/.test(await a.locator('.zaehler').innerText()), 'ein „Zurück“ nimmt es für beide zurück: ' + await a.locator('.zaehler').innerText());
// Auswahlfeld im Fenster: die Liste wird nicht vom Fenster abgeschnitten
await a.getByLabel('Suchen und filtern').fill(''); await a.waitForTimeout(300);
await Z.nth(0).getByRole('checkbox').check(); await Z.nth(1).getByRole('checkbox').check();
await a.getByRole('toolbar', { name: 'Auswahl' }).getByRole('button', { name: 'Gemeinsam bearbeiten …' }).click();
const d2 = a.getByRole('dialog');
await d2.locator('.auswahlliste-knopf').first().click();
const lb = a.locator('.auswahlliste-fenster.schwebt [role=listbox]'); await lb.waitFor();
const sicht = await lb.evaluate((l) => { const r = l.getBoundingClientRect(); return [...l.querySelectorAll('[role=option]')].filter((o) => { const q = o.getBoundingClientRect(); const e = document.elementFromPoint(q.left + 5, q.top + q.height / 2); return q.top >= r.top - 1 && q.bottom <= r.bottom + 1 && e && o.contains(e); }).length; });
ok(sicht >= 6, `Liste im Fenster: ${sicht} Einträge sichtbar, nichts abgeschnitten`);
await a.screenshot({ path: '/tmp/pruef/gmwahl.png' });
await a.keyboard.press('Escape');
ok(!fehler.length, fehler.join(' | ') || 'keine JavaScript-Fehler'); await br.close();
