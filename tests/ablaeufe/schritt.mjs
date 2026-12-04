import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Bautagebuch');
await a.getByRole('button', { name: 'Tagesbericht', exact: true }).click();
let d = a.getByRole('dialog');
await d.getByRole('button', { name: 'Anlegen' }).click();
await a.getByRole('button', { name: 'Schritt für Schritt' }).click();
d = a.getByRole('dialog', { name: /Tagesbericht – Wetter/ });
await d.waitFor();
await d.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: 'Regen' }).click();
await d.getByLabel('Temperatur in °C').fill('7'); await d.getByLabel('Temperatur in °C').blur();
await a.screenshot({ path: '/tmp/pruef/schritt-1.png' });
{ // Handy: Fenster über Kopf und Leiste, kompakt in der Mitte, Knöpfe sichtbar
  const f = await d.boundingBox(), w = await d.getByRole('button', { name: 'Weiter ›' }).boundingBox(), leiste = await a.locator('.handyleiste').boundingBox();
  ok(f.y > 20 && f.y + f.height < 844 - 20, `Fenster kompakt in der Mitte (oben ${Math.round(f.y)}, Höhe ${Math.round(f.height)})`);
  ok(Math.abs((f.y + f.height / 2) - 844 / 2) < 30, 'Fenster mittig');
  ok(w.y + w.height <= f.y + f.height && (!leiste || await a.locator('.fenster-hinter').evaluate((el) => getComputedStyle(el).zIndex) > 60), 'Weiter-Knopf im Fenster und über der Leiste unten');
}
// Schließen jederzeit (Wunsch 04.12.2026: „Kann man nicht abbrechen“) – die Eingabe gilt schon; wieder öffnen beginnt vorn
{ const s = await d.getByRole('button', { name: 'Schließen' }).boundingBox(), f = await d.boundingBox(), w = await d.getByRole('button', { name: 'Weiter ›' }).boundingBox();
  ok(s.x < f.x + f.width / 2 && w.x > s.x && s.y + s.height <= f.y + f.height, 'links „Schließen“, rechts „Weiter ›“, beide im Fenster'); }
await d.getByRole('button', { name: 'Schließen' }).click(); await d.waitFor({ state: 'detached' });
await a.getByRole('button', { name: 'Schritt für Schritt' }).click();
d = a.getByRole('dialog', { name: /Tagesbericht – Wetter/ }); await d.waitFor();
ok(await d.getByLabel('Temperatur in °C').inputValue() === '7', 'geschlossen: die Temperatur ist gespeichert');
await d.getByRole('button', { name: 'Weiter ›' }).click();
d = a.getByRole('dialog', { name: /Tagesbericht – Anwesende/ }); await d.waitFor();
await d.getByRole('button', { name: 'Weiter ›' }).click();
d = a.getByRole('dialog', { name: /Tagesbericht – Notizen/ });
await d.getByLabel('Notizen: neuer Eintrag').fill('Dachdecker fertig'); await d.getByLabel('Notizen: neuer Eintrag').press('Control+Enter');
await a.screenshot({ path: '/tmp/pruef/schritt-2.png' });
await d.getByRole('button', { name: '8. Kontrollen' }).click();
d = a.getByRole('dialog', { name: /Tagesbericht – Kontrollen/ });
await d.getByRole('switch', { name: 'Baustelle aufgeräumt' }).click();
await d.getByRole('button', { name: 'Fertig' }).click();
await d.waitFor({ state: 'detached' });
const k = a.locator('.bt-seite');
ok(/7 °C/.test(await k.locator('.bt-wetter').innerText()), 'Temperatur steht im Kopf des Berichts');
ok(await k.getByRole('switch', { name: 'aufgeräumt' }).getAttribute('aria-checked') === 'true', 'Kontrolle steht im Kopf');
// am Handy zeigt der Bericht Kacheln mit Anzahl (Handyansicht); ein Tipp öffnet den Abschnitt
ok((await k.locator('.bt-kachel', { hasText: 'Notizen' }).locator('.anzahl').innerText()) === '1', 'Notiz steht im Bericht (Kachel Notizen: 1)');
await k.locator('.bt-kachel', { hasText: 'Notizen' }).click();
ok(await a.locator('fieldset.unterliste[aria-label="Notizen"] li').count() === 1, 'Kachel öffnet die Notizen mit dem Eintrag');
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
