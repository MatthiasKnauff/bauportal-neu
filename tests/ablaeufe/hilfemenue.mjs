// „?“ wie bisher als Menü: Hilfe · Was ist neu · Frage stellen · Erkenntnis fürs Wiki · Fehler melden; Fehler melden und Frage
// stellen kommen in Verwaltung → Fehler & Fragen an; die Antwort sieht, wer gefragt hat – läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const seite = async (name, kw) => { const p = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); p.on('pageerror', (e) => fehler.push(e.message));
  await p.goto(B); await p.getByLabel('Anmeldename').fill(name); await p.getByLabel('Kennwort').fill(kw); await p.getByRole('button', { name: 'Anmelden' }).click(); await p.locator('.st-raster').waitFor(); await p.waitForTimeout(800);
  const wn = p.getByRole('dialog', { name: 'Was ist neu' }); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click(); return p; };
const an = await seite('anna', 'anna-kennwort-1');
await an.getByRole('button', { name: 'Hilfe und Änderungen' }).click();
const punkte = await an.locator('.kontextmenue [role=menuitem]').allInnerTexts();
console.log('     ' + punkte.map((x) => x.replace(/\s+/g, ' ').trim()).join(' | '));
ok(punkte.length === 7 && /Hilfe zu dieser App/.test(punkte[0]) && /Was ist neu/.test(punkte[1]) && /Frage stellen/.test(punkte[2]) && /Wiki/.test(punkte[3]) && /Live-Hilfe/.test(punkte[4]) && /Vorführen/.test(punkte[5]) && /Fehler melden/.test(punkte[6]), 'Menü am „?“ wie bisher, dazu Vorführen (19.12.2026) – 7 Punkte');
await an.screenshot({ path: '/tmp/vergleich/neu-hilfemenue.png' });
await an.getByRole('menuitem', { name: /Fehler melden/ }).click();
let d = an.getByRole('dialog', { name: 'Fehler melden' }); await d.waitFor();
await d.locator('textarea').fill('Testfehler: Knopf tut nichts');
await d.locator('details summary').click();
ok(/Adresse: .*\nApp: /.test(await d.locator('pre').innerText()), 'automatisch mitgeschickt: Adresse, App …');
await d.getByRole('button', { name: 'Melden' }).click(); await d.waitFor({ state: 'detached' });
await an.getByRole('button', { name: 'Hilfe und Änderungen' }).click(); await an.getByRole('menuitem', { name: /Frage stellen/ }).click();
d = an.getByRole('dialog', { name: 'Frage stellen' }); await d.waitFor();
await d.locator('textarea').fill('Wie lege ich eine Bedarfsposition an?');
await d.getByRole('button', { name: 'Frage senden' }).click(); await d.waitFor({ state: 'detached' });
// Matthias antwortet in der Verwaltung
const a = await seite('mk', 'ein-langes-kennwort');
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click();
await a.getByRole('tab', { name: 'Fehler & Fragen' }).click();
await a.locator('tbody tr', { hasText: 'Testfehler' }).first().waitFor();
ok(await a.locator('tbody tr', { hasText: 'Bedarfsposition' }).count() === 1, 'beide Meldungen in Verwaltung → Fehler & Fragen');
await a.locator('tbody tr', { hasText: 'Bedarfsposition' }).first().click();
const k = a.locator('.karte'); await k.getByLabel('Antwort (sieht, wer gefragt hat)').fill('Im LV: Position → Art → Bedarfsposition.'); await k.getByLabel('Antwort (sieht, wer gefragt hat)').blur(); await a.waitForTimeout(1500);
await a.screenshot({ path: '/tmp/vergleich/neu-meldungen.png' });
// Anna sieht die Antwort
await an.reload(); await an.locator('.st-raster').waitFor(); await an.waitForTimeout(1500);
await an.getByRole('button', { name: 'Hilfe und Änderungen' }).click();
ok(/1 Antwort/.test(await an.getByRole('menuitem', { name: /Frage stellen/ }).innerText()), '„1 Antwort“ am Menüpunkt');
await an.getByRole('menuitem', { name: /Frage stellen/ }).click();
d = an.getByRole('dialog', { name: 'Frage stellen' }); await d.waitFor(); await d.locator('.melden-antwort').waitFor();
ok(/Bedarfsposition/.test(await d.locator('.melden-antwort').innerText()), 'Antwort steht unter „Deine Fragen“');
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
