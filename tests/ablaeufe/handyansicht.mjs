// Handyansicht wie im bisherigen Bauportal: jede App am Handy (390 px) – nichts ragt seitlich heraus, die Leiste unten ist da;
// Apps zum Ansehen zeigen den Hinweis „bearbeiten am Rechner“ mit „Link an mich senden“ (legt eine Mitteilung in den Postausgang).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster, .kachelliste').first().waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
// was rechts über den Bildschirm ragt (abgeschnitten oder quer zu rollen) – außer in Tabellen, die am Handy quer rollen dürfen
const breit = () => a.evaluate(() => {
  const rollt = (e) => !!e.closest('.tabelle-rollen');
  const raus = [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && r.right > innerWidth + 1 && getComputedStyle(e).visibility !== 'hidden' && !rollt(e); });
  return raus.filter((e) => !raus.includes(e.parentElement)).slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} (${Math.round(e.getBoundingClientRect().right - innerWidth)} px)`);
});
const start = async () => { await a.locator('.handyleiste').getByText('Start', { exact: true }).click(); await a.locator('.kachel').first().waitFor(); };
await start();
const apps = await a.locator('.kachel strong').allInnerTexts();
ok(apps.length >= 8, `Startseite am Handy: ${apps.length} Apps`);
for (const name of apps) {
  await start();
  await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: new RegExp(`^${name}$`) }) }).first().click();
  await a.waitForTimeout(700);
  const ueber = await breit();
  ok(!ueber.length, `${name}: nichts ragt seitlich heraus ${ueber.join(', ')}`);
  ok(await a.locator('.handyleiste').isVisible(), `${name}: Leiste unten`);
  await a.screenshot({ path: `/tmp/pruef/handy-${name.replace(/[^\wäöüß]+/gi, '_')}.png` });
  // mit Einträgen: den ersten öffnen (Karte oder Zeile) – auch die Detailkarte ragt nicht heraus
  const erster = a.locator('.platz-mitte .standardkarte, .platz-mitte .kachelliste-eintrag, .platz-mitte tbody tr:not([aria-hidden])').first();
  if (await erster.count()) {
    await erster.click().catch(() => undefined); await a.waitForTimeout(600);
    const u = await breit();
    ok(!u.length, `${name}, geöffneter Eintrag: nichts ragt seitlich heraus ${u.join(', ')}`);
    await a.screenshot({ path: `/tmp/pruef/handy-${name.replace(/[^\wäöüß]+/gi, '_')}-karte.png` });
  }
}
// Ausschreibung mit LV (nach ava.mjs): LV öffnen – Positionen am Handy ohne seitliches Herausragen
await start();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
if (await a.getByText('034 · Malerarbeiten').count()) {
  await a.getByText('034 · Malerarbeiten').first().click(); await a.waitForTimeout(1000);
  // am Handy ist das LV schon offen – der Name oben öffnet die LV-Auswahl; dort dasselbe LV wählen (20.12.2026)
  const fertig = a.getByRole('button', { name: 'Fertig', exact: true });
  if (await fertig.count()) { await a.getByRole('dialog').getByText('034 · Malerarbeiten').first().click().catch(() => fertig.click()); await a.waitForTimeout(600); if (await fertig.count()) await fertig.click(); }
  const u = await breit(); ok(!u.length, 'Ausschreibung, LV geöffnet: nichts ragt seitlich heraus ' + u.join(', '));
  await a.screenshot({ path: '/tmp/pruef/handy-lv.png' });
}
// Mein Konto (über das Benutzermenü): Text mit Rand, die Zu-tun-Regeln ragen nicht heraus
await a.locator('.kopf').getByRole('button', { name: /^M$|Matthias/ }).first().click();
await a.getByText('Mein Konto · Kennwort …').click();
await a.getByText('Kennwort ändern').first().waitFor();
{ const u = await breit(); ok(!u.length, 'Mein Konto: nichts ragt seitlich heraus ' + u.join(', '));
  ok(!(await a.locator('.handy-hinweis').count()), 'Mein Konto am Handy: für jede:n voll (kein Hinweis „am Rechner“, auch in der Verwaltung)');
  const l = await a.locator('.blatt.frei h2').first().evaluate((e) => e.getBoundingClientRect().left); ok(l >= 8, `Mein Konto: Text mit Rand (${Math.round(l)} px)`); }
await a.screenshot({ path: '/tmp/pruef/handy-konto.png', fullPage: true });
// nur ansehen: Gebäudemodell
await start();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
const h = a.locator('.handy-hinweis');
await h.waitFor();
ok(/bearbeiten am Rechner/.test(await h.innerText()), 'Gebäudemodell am Handy: Hinweis „bearbeiten am Rechner“');
await h.getByRole('button', { name: 'Link an mich senden' }).click();
await a.getByText(/Nicht gesendet: .*keine E-Mail-Adresse/).waitFor();
ok(true, 'ohne eigene E-Mail-Adresse: verständliche Meldung, nichts verschickt');
// eigene Adresse eintragen (als Befehl, wie in Mein Konto), dann klappt es
await a.evaluate(async () => {
  const ich = (await (await fetch('/api/zustand', { credentials: 'same-origin' })).json()).benutzer.id;
  await fetch('/api/befehle', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ befehle: [{ id: crypto.randomUUID(), objekt: 'benutzer', art: 'aendern', objektId: ich, werte: { email: 'mk@buero.example' }, gesehen: Number.MAX_SAFE_INTEGER }] }) });
});
await h.getByRole('button', { name: 'Link an mich senden' }).click();
await h.getByText(/✓ gesendet an mk@buero\.example/).waitFor();
ok(true, 'Link an mich senden: ' + (await h.getByRole('button').innerText()));
{ const { execFileSync } = await import('node:child_process');
  const z = execFileSync('psql', ['-h', '/tmp/pg', '-p', '5433', '-U', 'postgres', '-d', 'bp_dev', '-At', '-c', "select betreff || ' | ' || stand from o_nachricht where quelle = 'handy|link'"], { encoding: 'utf8' }).trim();
  ok(/^Am Rechner öffnen: .+ \| (wartet|zurueckgehalten|verschickt)$/.test(z), 'Mitteilung im Postausgang (zentrale Versandstelle): ' + z); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
