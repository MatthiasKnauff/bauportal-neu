// Projektdaten (01.12.2026): Beteiligte vor der Notiz, „Wer arbeitet mit“ danach, kein Knopf für den Ordner – den Projektordner
// ordnet die Verwaltung zu (Ablage & Server → Projektordner; leer: nach der Projektnummer).
// Läuft nach ava.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('button', { name: /Projektdaten/ }).first().click();
const d = a.getByRole('dialog', { name: 'Projektdaten' }); await d.waitFor();
const t = await d.innerText();
ok(!/Ordner auf dem Dateiserver/.test(t), 'kein Ordner in den Projektdaten');
// wie bisher (BPHead.projektDaten): eine Seite mit einklappbaren Abschnitten, der erste offen, rechts kurz, was drinsteht (Namen statt Kennungen)
ok(await d.locator('details.abschnitt').count() >= 4 && await d.locator('details.abschnitt').first().getAttribute('open') !== null, 'Projektdaten: Abschnitte, der erste offen');
ok(!/[0-9a-f]{8}-[0-9a-f]{4}-/.test(await d.locator('details.abschnitt summary').allInnerTexts().then((l) => l.join(' '))), 'Kopfzeilen zeigen Namen, keine Kennungen');
const i = (s) => t.toUpperCase().indexOf(s);
ok(i('BETEILIGTE') >= 0 && i('BETEILIGTE') < i('NOTIZ') && i('NOTIZ') < i('WER ARBEITET MIT'), 'Reihenfolge: Beteiligte · Notiz · Wer arbeitet mit');
// 07.12.2026: keine Druckknöpfe (Kostenkontrolle, Grundstückskarte) an der Projektkarte; Teams wählbar oder Hinweis, dazu der Weg zu den Projektteams
ok(!/Drucken \/ PDF/.test(t), 'keine Druckknöpfe an der Projektkarte');
ok(/Noch keine Projektteams angelegt|Teams/.test(t) && await d.getByRole('button', { name: 'Projektteams anlegen und ändern …' }).count() === 1, 'Teams: Auswahl bzw. Hinweis und „Projektteams anlegen und ändern …“');
await d.getByRole('button', { name: 'Abbrechen' }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByText('Ablage & Server', { exact: true }).first().click(); await a.waitForTimeout(800);
const f = a.locator('aside.karte[aria-label="Projektordner"]');
ok(await f.locator('tr', { hasText: 'Musterprojekt' }).count() === 1 && /nach Projektnummer/.test(await f.locator('tr', { hasText: 'Musterprojekt' }).innerText()), 'Verwaltung: Projektordner je Projekt (leer: nach Projektnummer)');
ok(await f.getByRole('button', { name: /Ordner für .*Musterprojekt.* wählen/ }).count() === 1, 'Ordner dort wählbar');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
