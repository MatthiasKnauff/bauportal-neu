// Nach f2.mjs: Anna ändert ihr Kennwort, wird gesperrt; letzter Admin bleibt Admin (verändert die Benutzer – darum eigenes Skript)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = []; const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const neu = async (name, kw) => { const p = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); p.on('pageerror', (e) => fehler.push(e.message));
  await p.goto(B); await p.getByLabel('Anmeldename').fill(name); await p.getByLabel('Kennwort').fill(kw); await p.getByRole('button', { name: 'Anmelden' }).click(); await p.locator('.st-raster').waitFor(); await p.waitForTimeout(800);
  const wn = p.getByRole('dialog', { name: 'Was ist neu' }); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click(); return p; };
const a = await neu('mk', 'ein-langes-kennwort'), an = await neu('anna', 'anna-kennwort-1');
const unter = (p, t) => p.getByRole('tab', { name: t, exact: true });
await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click();
// Kennwort selbst ändern
await an.getByRole('button', { name: /Anna/ }).click();
await an.getByRole('menuitem', { name: 'Mein Konto · Kennwort …' }).click();
ok(!(await an.locator('.platz-mitte').getByLabel('Bisheriges Kennwort').count()), 'Kennwort-Felder nicht offen oben auf der Seite – erst über den Knopf');
await an.locator('.platz-mitte').getByRole('button', { name: 'Kennwort ändern …' }).click();
const kw = an.getByRole('dialog', { name: 'Kennwort ändern' });
await kw.getByLabel('Bisheriges Kennwort').fill('falsch');
await kw.getByLabel(/Neues Kennwort/).fill('annas-neues-kennwort');
await kw.getByRole('button', { name: 'Kennwort ändern' }).click();
await an.getByText('Das bisherige Kennwort stimmt nicht').waitFor();
await kw.getByLabel('Bisheriges Kennwort').fill('anna-kennwort-1');
await kw.getByRole('button', { name: 'Kennwort ändern' }).click();
await an.getByText('Kennwort geändert.').waitFor();
ok(!(await kw.count()), 'Fenster nach dem Ändern zu');
ok(true, 'eigenes Kennwort ändern');

// Sperren: Anna fliegt raus
await unter(a, 'Benutzer').click();
await a.locator('tbody tr', { hasText: 'Anna' }).click();
await a.locator('.karte').getByRole('switch', { name: /Gesperrt/ }).click();
await an.getByRole('button', { name: 'Anmelden' }).waitFor({ timeout: 10000 });
ok(true, 'Gesperrt: Anna landet bei der Anmeldung');
// letzter Admin
await a.locator('tbody tr', { hasText: 'Matthias' }).click();
await a.locator('.karte .feld', { hasText: 'Rolle' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Büroleitung' }).click();
await a.getByText(/mindestens eine Administratorin/).waitFor();
await a.waitForTimeout(800); ok((await a.locator('.karte .feld', { hasText: 'Rolle' }).locator('.auswahlliste-knopf').innerText()).includes('Administrator:in'), 'letzter Admin bleibt Admin');

console.log(fehler.length ? 'Fehler:\n' + fehler.join('\n') : 'keine JavaScript-Fehler');
if (fehler.length) process.exitCode = 1;
await br.close();
