// Mehrere ORCA-Dateien (Wunsch 09.12.2026): jede gelesene Datei steht als eigene Quelle in der Liste, ✕ nimmt sie heraus; die Herkunft der
// übernommenen Position nennt die Datei. Die Antwort des Servers ist erfunden (echte ORCA-Dateien kommen nicht ins Repo) – nach ava.mjs.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const projekt = (name, kurz) => ({ name, gewerke: [{ id: 'g1', oz: '01', name: `Rohbau ${name}`, bieter: [{ nr: 1, name: 'Bau GmbH', datum: '2026-01-01', summe: 1000, guenstig: true }],
  zeilen: [{ id: `${name}-1`, oz: '01.0010', ozOrca: '1.10', art: 'normal', kurztext: kurz, langtext: '', menge: 3, einheit: 'St', preise: { 1: 12.5 } }] }] });
await a.route('**/api/ava/orca', async (r) => { const n = r.request().postDataBuffer()?.toString() ?? ''; await r.fulfill({ json: n.includes('zwei') ? projekt('Zwei', 'Kernbohrung zwei') : projekt('Eins', 'Kernbohrung eins') }); });
writeFileSync('/tmp/pruef/Eins.ava', 'eins'); writeFileSync('/tmp/pruef/Zwei.ava', 'zwei');
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(300);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
await a.locator('.lvt-zeile', { hasText: 'Wände streichen' }).first().click(); await a.waitForTimeout(200);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Kataloge' }).click();
const kq = a.locator('.kopierquelle'); await kq.waitFor();
const quelleKnopf = kq.locator('.auswahlliste-knopf').first();
// erste Datei
{ const w = a.waitForEvent('filechooser'); await quelleKnopf.click(); await a.getByRole('option', { name: /ORCA AVA/ }).click(); await (await w).setFiles('/tmp/pruef/Eins.ava'); }
await kq.locator('.kq-zeile', { hasText: 'Kernbohrung eins' }).waitFor();
ok(/ORCA: Eins\.ava/.test(await quelleKnopf.innerText()), 'erste Datei ist die Quelle');
// zweite Datei dazu – die erste bleibt in der Liste
{ const w = a.waitForEvent('filechooser'); await kq.getByRole('button', { name: 'Weitere Datei …' }).click(); await (await w).setFiles('/tmp/pruef/Zwei.ava'); }
await kq.locator('.kq-zeile', { hasText: 'Kernbohrung zwei' }).waitFor();
await quelleKnopf.click();
const opt = await a.getByRole('option').allInnerTexts();
ok(opt.some((t) => /ORCA: Eins\.ava/.test(t)) && opt.some((t) => /ORCA: Zwei\.ava/.test(t)) && opt.some((t) => /Weitere ORCA-Datei/.test(t)), 'beide Dateien in den Quellen, dazu „Weitere ORCA-Datei“');
// zurück zur ersten
await a.getByRole('option', { name: /ORCA: Eins\.ava/ }).click(); await kq.locator('.kq-zeile', { hasText: 'Kernbohrung eins' }).waitFor();
ok(true, 'Wechsel zurück zur ersten Datei');
// übernehmen: die Herkunft nennt die Datei
const n0 = await a.locator('.lvt-zeile[data-id]').count();
await kq.locator('.kq-zeile', { hasText: 'Kernbohrung eins' }).locator('input').check(); await kq.getByRole('button', { name: '← Übernehmen' }).click(); await a.waitForTimeout(600);
ok(await a.locator('.lvt-zeile[data-id]').count() === n0 + 1, 'Position übernommen');
const s = await (await a.request.get('http://localhost:8000/api/schnappschuss')).json();
const neu = s.objekte.lv_position.find((q) => !q.geloescht && q.werte.kurztext === 'Kernbohrung eins');
ok(/Eins\.ava/.test(String(neu?.werte.herkunft ?? '')) && /orca/.test(String(neu?.werte.herkunft ?? '')), 'Herkunft: ' + String(neu?.werte.herkunft ?? ''));
// ✕ nimmt die gewählte Datei heraus – die andere bleibt
await quelleKnopf.click(); await a.getByRole('option', { name: /ORCA: Eins\.ava/ }).getByRole('button', { name: /aus den Quellen nehmen/ }).click(); await a.waitForTimeout(200);
if (!(await a.getByRole('option').count())) await quelleKnopf.click();   // die Liste schließt nach dem ✕
const opt2 = await a.getByRole('option').allInnerTexts();
ok(!opt2.some((t) => /Eins\.ava/.test(t)) && opt2.some((t) => /Zwei\.ava/.test(t)), '✕: Eins.ava heraus, Zwei.ava bleibt – ' + opt2.join(' | '));
await a.keyboard.press('Escape');
ok(!/Eins\.ava/.test(await quelleKnopf.innerText()), 'die herausgenommene ist nicht mehr die Quelle: ' + (await quelleKnopf.innerText()).replace(/\s+/g, ' '));
// Neuladen (Wunsch 09.12.2026): die eingelesenen Dateien bleiben im Gerät, bis man sie herausnimmt
await a.reload(); await a.waitForTimeout(1500);
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Maler aus GAEB' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
await a.locator('.lvt-zeile', { hasText: 'Wände streichen' }).first().click(); await a.waitForTimeout(200);
if (!(await kq.count())) await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Kataloge' }).click();
await kq.waitFor(); await quelleKnopf.click();
const opt3 = await a.getByRole('option').allInnerTexts(); await a.keyboard.press('Escape');
ok(opt3.some((t) => /ORCA: Zwei\.ava/.test(t)) && !opt3.some((t) => /Eins\.ava/.test(t)), 'nach dem Neuladen: Zwei.ava noch da, Eins.ava weiter heraus – ' + opt3.join(' | '));
ok(!fehler.length, `ohne JS-Fehler ${fehler.join(' | ')}`);
await br.close();
