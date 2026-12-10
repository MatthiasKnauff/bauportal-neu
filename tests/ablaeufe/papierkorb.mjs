// Papierkorb wie bisher: eine Seite für alle Apps (Kachel), je Schritt mit allem, was mitging; „Wiederherstellen“ holt es zurück.
// Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
// ein Kontakt und eine Aufgabe dazu in einem Schritt löschen
const k = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'anlegen', objektId: k, werte: { name: 'Papierkorb Test GmbH', art: 'firma' } }] } });
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'loeschen', objektId: k }] } });
ok(await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Papierkorb$/ }) }).count() === 1, 'Kachel „Papierkorb“ auf der Startseite');
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Papierkorb$/ }) }).click(); await a.waitForTimeout(1200);
const e = a.locator('.pk-eintrag', { hasText: 'Papierkorb Test GmbH' });
ok(await e.count() === 1 && /Kontakt/i.test(await e.innerText()) && /gelöscht \d\d\.\d\d\.\d{4}/.test(await e.innerText()), 'gelöschter Kontakt im Papierkorb: ' + (await e.innerText().catch(() => '')).replace(/\n/g, ' | '));
ok(await a.locator('.pk-chips button', { hasText: 'Adressen' }).count() === 1, 'Filter nach App');
await a.screenshot({ path: '/tmp/pruef/papierkorb.png' });
await e.getByRole('button', { name: 'Wiederherstellen' }).click(); await a.waitForTimeout(1200);
ok((await S()).kontakt.find((x) => x.id === k)?.geloescht === false && await a.locator('.pk-eintrag', { hasText: 'Papierkorb Test GmbH' }).count() === 0, 'wiederhergestellt – nicht mehr im Papierkorb');
// wie bisher „Papierkorb leeren …“ (Administration): vorher die Frage, danach endgültig weg
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'loeschen', objektId: k }] } }); await a.waitForTimeout(1200);
await a.locator('.pk-chips button', { hasText: 'Adressen' }).click(); await a.waitForTimeout(300);
await a.getByRole('button', { name: 'Papierkorb leeren …' }).click();
const d = a.getByRole('dialog', { name: 'Papierkorb leeren' }); ok(/endgültig gelöscht/.test(await d.innerText()), 'Frage vor dem Leeren');
await d.getByRole('button', { name: 'Endgültig löschen' }).click(); await a.waitForTimeout(1200);
ok(!(await S()).kontakt.some((x) => x.id === k) && await a.locator('.pk-eintrag', { hasText: 'Papierkorb Test GmbH' }).count() === 0, 'endgültig gelöscht');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
