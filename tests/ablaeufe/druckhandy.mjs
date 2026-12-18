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
// am Handy (Entscheidung 18.12.2026, Variante A): Vollbild, oben „Fertig“, unten eine Zeile Werkzeug ▾ · Farbe ▾ · ↶ · ⋯ – quer eine Spalte rechts
const v = a.getByRole('dialog', { name: /Skizzieren/ }); await v.waitFor();
const leiste = v.locator('.skizze-leiste');
ok(await leiste.isVisible() && await v.locator('.fenster-knoepfe').count() === 0 && await v.getByRole('button', { name: 'Fertig' }).isVisible(), 'Vollbild: Leiste unten, oben „Fertig“, keine Knöpfe unten');
{ const b = await leiste.boundingBox(); ok(b.height <= 80 && Math.round(b.y + b.height) === 844, `hoch: eine Zeile unten (${Math.round(b.height)} px)`); }
await leiste.getByRole('button', { name: /Werkzeug wählen|Stift/ }).first().click(); await a.waitForTimeout(200);
ok(await v.locator('.skizze-wahl').getByRole('radio').count() === 11, 'Werkzeug ▾: alle elf Werkzeuge');
await v.locator('.skizze-wahl').getByRole('radio', { name: /Marker/ }).click(); await a.waitForTimeout(200);
ok(await v.locator('.skizze-wahl').count() === 0 && /Marker/.test(await leiste.innerText()), 'nach der Wahl zu, Marker steht in der Leiste');
await leiste.getByRole('button', { name: 'Weitere Befehle' }).click(); await a.waitForTimeout(200);
{ const m = await a.locator('.kontextmenue').innerText(); ok(/Unterschreiben/.test(m) && /Alle meine Striche löschen/.test(m) && /Ansehen/.test(m), '⋯: Unterschreiben, Alle meine Striche löschen, Ansehen'); }
await a.keyboard.press('Escape'); await a.waitForTimeout(200);
const box = await v.locator('.druck-blatt-kasten').boundingBox();
const S0 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.skizzenstrich?.length ?? 0;
await a.mouse.move(box.x + 80, box.y + 120); await a.mouse.down(); await a.mouse.move(box.x + 160, box.y + 160, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(1500);
const S1 = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.skizzenstrich?.length ?? 0;
ok(S1 === S0 + 1, `am Handy gezeichnet: ein Strich gespeichert (${S0} → ${S1})`);
await a.screenshot({ path: '/tmp/pruef/druckhandy.png' });
// quer: die Leiste als Spalte rechts, nichts zu rollen
await a.setViewportSize({ width: 844, height: 390 }); await a.waitForTimeout(500);
{ const b = await leiste.boundingBox(); ok(b.width <= 80 && b.x + b.width >= 820 && b.y + b.height >= 370 && b.height >= 280, `quer: Spalte rechts unter dem Titel (${Math.round(b.width)} × ${Math.round(b.height)} px, rechts ${Math.round(b.x + b.width)}, unten ${Math.round(b.y + b.height)})`);
  const k = await leiste.locator('.skizze-leiste-knoepfe .knopf').evaluateAll((l) => l.every((e) => { const r = e.getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0; }));
  ok(k, 'quer: alle Knöpfe ohne Rollen erreichbar'); }
await a.screenshot({ path: '/tmp/pruef/druckhandy-quer.png' });
await v.getByRole('button', { name: 'Fertig' }).click(); await a.waitForTimeout(400);
ok(await a.getByRole('dialog', { name: /Druckvorschau/ }).count() === 1, '„Fertig“: zurück zur Druckvorschau');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
