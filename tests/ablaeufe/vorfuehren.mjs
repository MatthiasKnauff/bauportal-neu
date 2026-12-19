// Vorführen (Entscheidung 08.12.2026): mk teilt Bildschirm (Attrappe aus einer Leinwand) und Mikrofon (Testton des Browsers), bekommt einen
// Link; Zuschauer:innen ohne Anmeldung sehen das Bild und bekommen den Ton in Stücken; die Leiste zeigt, wer zusieht; der sechste ist zu viel;
// Beenden – der Link zeigt nichts mehr.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] }); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1400, height: 900 }, permissions: ['microphone'] }); const mk = await c.newPage();
mk.on('pageerror', (e) => fehler.push('mk JS: ' + e.message));
await mk.addInitScript(() => { navigator.mediaDevices.getDisplayMedia = async () => { const cv = document.createElement('canvas'); cv.width = 800; cv.height = 450; const g = cv.getContext('2d');
  let n = 0; setInterval(() => { g.fillStyle = n++ % 2 ? '#c33' : '#36c'; g.fillRect(0, 0, 800, 450); g.fillStyle = '#fff'; g.font = '40px sans-serif'; g.fillText('Vorführung ' + n, 40, 120); }, 400); return cv.captureStream(5); }; });
await mk.goto(B); await mk.getByLabel('Anmeldename').fill('mk'); await mk.getByLabel('Kennwort').fill('ein-langes-kennwort'); await mk.getByRole('button', { name: 'Anmelden' }).click();
await mk.locator('.st-raster').waitFor(); await mk.waitForTimeout(800);
{ const wn = mk.getByRole('dialog', { name: 'Was ist neu' }); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click(); }
await mk.getByRole('button', { name: 'Hilfe und Änderungen' }).click(); await mk.getByRole('menuitem', { name: /Vorführen/ }).first().click();
const d = mk.getByRole('dialog', { name: 'Vorführen' }); await d.getByLabel(/^Titel/).fill('Bauportal für Muster GmbH');
await d.getByRole('button', { name: /starten/ }).click();
const leiste = mk.locator('.vorfuehr-leiste'); await leiste.waitFor({ timeout: 10000 });
ok(/Du führst vor \(mit Ton\)/.test(await leiste.innerText()) && /noch niemand sieht zu/.test(await leiste.innerText()), 'Leiste: Du führst vor (mit Ton), noch niemand sieht zu');
const link = await leiste.locator('input.vorfuehr-link').inputValue();
ok(/\/partner\/vorfuehren\/[A-Za-z0-9_-]{32,}$/.test(link), 'Link für die Zuschauer:innen: ' + link.replace(/[A-Za-z0-9_-]{32,}$/, '…'));
await mk.waitForTimeout(3000);
// Zuschauerin ohne Anmeldung
const zc = await br.newContext({ viewport: { width: 1200, height: 800 } }), z = await zc.newPage(); z.on('pageerror', (e) => fehler.push('Zuschauer JS: ' + e.message));
let tonStuecke = 0; z.on('response', (r) => { if (/\/ton\?n=\d+/.test(r.url()) && r.status() === 200) tonStuecke++; });
await z.goto(link); await z.locator('#bild').waitFor();
await z.waitForFunction(() => document.getElementById('bild').naturalWidth > 0, null, { timeout: 10000 });
ok(/Bauportal für Muster GmbH/.test(await z.locator('.vf-leiste').innerText()), 'Zuschauerseite mit dem Titel, Bild kommt an');
const erstes = await z.locator('#bild').getAttribute('src'); await z.waitForTimeout(2500);
ok(await z.locator('#bild').getAttribute('src') !== erstes, 'das Bild erneuert sich (' + erstes + ' → ' + await z.locator('#bild').getAttribute('src') + ')');
await z.locator('#ton').waitFor({ state: 'visible', timeout: 8000 }); await z.locator('#ton').click(); await z.waitForTimeout(6000);
ok(tonStuecke >= 1, `Ton kommt in Stücken an (${tonStuecke})`);
await mk.waitForTimeout(1500); ok(/1 sieht zu/.test(await leiste.innerText()), 'Leiste bei mk: 1 sieht zu');
// höchstens fünf: vier weitere passen, der sechste ist zu viel
const weitere = [];
for (let i = 0; i < 4; i++) { const k = await br.newContext(); const s = await k.newPage(); await s.goto(link); weitere.push(k); }
const k6 = await br.newContext(), s6 = await k6.newPage(); await s6.goto(link);
ok(/Die Vorführung ist voll/.test(await s6.locator('main').innerText()), 'der sechste: „Die Vorführung ist voll“');
// ohne Kennung kein Bild
ok((await (await fetch(link + '/bild?n=1')).status) === 404, 'Bild nur für angemeldete Zuschauer:innen dieses Links');
// Beenden
await leiste.getByRole('button', { name: 'Beenden' }).click(); await mk.waitForTimeout(500);
ok(await leiste.count() === 0, 'Beenden: Leiste weg');
await z.waitForTimeout(1500); ok(/zu Ende/.test(await z.locator('#stand').innerText()), 'Zuschauerin: „Die Vorführung ist zu Ende.“');
await z.reload(); ok(/läuft gerade nicht/.test(await z.locator('main').innerText()), 'Link danach: läuft gerade nicht');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
