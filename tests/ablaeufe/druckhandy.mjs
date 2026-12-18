// Druckvorschau am Handy (02.12.2026): Einstellungen zugeklappt – unten nur Ansehen · Skizzieren · Layout, das Blatt bleibt frei;
// „Einstellungen ▴“ klappt auf. Skizzieren geht auch am Handy (gemeinsam: die Striche gleichen sich ab). Läuft nach bautagebuch.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.waitForTimeout(2500);
await a.locator('.projektwahl-knopf').first().click().catch(() => {}); await a.getByRole('option', { name: /Musterprojekt/ }).click().catch(() => {});
await a.goto(B + '/?app=bautagebuch'); await a.waitForTimeout(2500);
await a.getByRole('button', { name: 'PDF', exact: true }).first().click();
const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor(); await a.waitForTimeout(800);
ok(!(await d.getByText('Was drucken?').isVisible()) && await d.getByRole('radio', { name: 'Skizzieren' }).isVisible(), 'zu: nur die Leiste Ansehen · Skizzieren · Layout');
await d.getByRole('button', { name: /^Einstellungen/ }).click(); await a.waitForTimeout(300);
ok(await d.getByText('Was drucken?').isVisible(), '„Einstellungen ▴“ klappt auf');
await d.getByRole('button', { name: /^Einstellungen/ }).click(); await a.waitForTimeout(300);
await d.getByRole('radio', { name: 'Skizzieren' }).click(); await a.waitForTimeout(500);
ok(await d.locator('.skizze-werkzeug').isVisible(), 'Skizzieren: die Werkzeuge stehen da');
// Werkzeuge ausblenden (18.12.2026): auf Touch klappt die Leiste nach der Wahl eines Werkzeugs von selbst zu, „Werkzeuge ▴“ holt sie zurück
await d.getByRole('radio', { name: /Marker/ }).click(); await a.waitForTimeout(300);
ok(await d.locator('.skizze-werkzeug.zu .skizze-kompakt').isVisible() && !(await d.getByRole('radio', { name: /Kreis/ }).count()), 'Werkzeug gewählt: Leiste zugeklappt (Touch)');
await d.getByRole('button', { name: /Werkzeuge ▴/ }).click(); await a.waitForTimeout(200);
ok(await d.getByRole('radio', { name: /Kreis/ }).isVisible(), '„Werkzeuge ▴“ klappt wieder auf');
await d.getByRole('button', { name: /ausblenden/ }).click(); await a.waitForTimeout(200);
ok(await d.locator('.skizze-werkzeug.zu').count() === 1, '„▾ ausblenden“ von Hand');
await d.locator('.fenster-inhalt').first().evaluate((e) => { e.scrollTop = 0; }); await a.waitForTimeout(200);   // nach dem Klicken in den Werkzeugen wieder zum Blatt
const box = await d.locator('.druck-blatt-kasten').boundingBox();
const S0 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.skizzenstrich?.length ?? 0;
await a.mouse.move(box.x + 80, box.y + 120); await a.mouse.down(); await a.mouse.move(box.x + 160, box.y + 160, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(1500);
const S1 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.skizzenstrich?.length ?? 0;
ok(S1 === S0 + 1, `am Handy gezeichnet: ein Strich gespeichert (${S0} → ${S1})`);
await a.screenshot({ path: '/tmp/pruef/druckhandy.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
