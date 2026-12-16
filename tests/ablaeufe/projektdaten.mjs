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
// 07.12.2026: nicht gefundener Kontakt → „＋ … als Kontakt anlegen …“ öffnet das Fenster mit Prüfung auf Vorhandenes; „Nehmen“ wählt den vorhandenen
{ const ab = d.locator('details.abschnitt', { has: a.locator('summary', { hasText: /Bauherr:in/ }) }).first();
  if (await ab.getAttribute('open') === null) await ab.locator('summary').click();
  const bh = d.locator('.feld', { has: a.locator('label', { hasText: /^Bauherr:in$/ }) }).locator('.auswahlliste-knopf');
  await bh.click(); const f = a.locator('.auswahlliste-fenster'); await f.locator('input').last().fill('Dachdeckerei Beispiel Essen');
  ok(/als Kontakt anlegen/.test(await a.locator('.auswahlliste-neu').innerText()), 'Bauherr:in: „＋ … als Kontakt anlegen …“');
  await a.locator('.auswahlliste-neu').click();
  const n = a.getByRole('dialog', { name: 'Kontakt anlegen' }); await n.waitFor();
  ok(/Schon vorhanden/.test(await n.innerText()) && await n.getByRole('button', { name: 'Nehmen' }).count() >= 1, 'Fenster „Kontakt anlegen“: schon vorhanden – „Nehmen“');
  await n.getByRole('button', { name: 'Nehmen' }).first().click(); await a.waitForTimeout(400);
  ok(/Dachdeckerei Beispiel/.test(await bh.innerText()), 'der vorhandene ist gewählt, kein neuer Kontakt: ' + await bh.innerText()); }
await d.getByRole('button', { name: 'Abbrechen' }).click();
if (await a.getByRole('alertdialog').count()) { await a.getByRole('alertdialog').getByRole('button', { name: 'Verwerfen' }).click(); await a.waitForTimeout(300); }   // die gewählte Bauherr:in von oben
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.waitForTimeout(600);
// eine Projektkarte (Entscheidung 15.12.2026): der Ordner steht in der Karte, die Liste unter „Ablage & Server“ entfällt
await a.getByText('Ablage & Server', { exact: true }).first().click(); await a.waitForTimeout(800);
ok(await a.locator('aside.karte[aria-label="Projektordner"]').count() === 0, 'Ablage & Server: keine eigene Projektordner-Liste mehr');
await a.getByText('Projekte', { exact: true }).first().click(); await a.waitForTimeout(800);
await a.locator('tr', { hasText: 'Musterprojekt' }).first().click(); await a.waitForTimeout(600);
{ const o = a.locator('.platz-rechts fieldset.projekt-ordner');
  ok(await o.count() === 1 && /nach Projektnummer/.test(await o.innerText()) && await o.getByRole('button', { name: /Ordner für .*Musterprojekt.* wählen/ }).count() === 1, 'Verwaltung → Projekte: Ordner in der Projektkarte (leer: nach Projektnummer), wählbar');
  ok(await a.locator('.platz-rechts .projekt-aktionen').getByRole('button', { name: 'Archivieren' }).count() === 1 && await a.locator('.platz-rechts .projekt-aktionen').getByRole('button', { name: 'Löschen …' }).count() === 1, 'unten in der Karte: Archivieren und Löschen …'); }
// aus der Kopfleiste: ✎ öffnet dieselbe Karte als Fenster
await a.locator('.projektwahl-knopf').click(); await a.waitForTimeout(400);
await a.locator('.pw-zeile', { hasText: 'Musterprojekt' }).first().getByRole('button', { name: 'Bearbeiten' }).click(); await a.waitForTimeout(600);
ok(await a.locator('.fenster, .schwebefenster').locator('fieldset.projekt-ordner').count() === 1 && await a.getByRole('dialog', { name: 'Projekt wählen' }).count() === 0, 'Kopfleiste ✎: dieselbe Projektkarte als Fenster (mit Ordner)');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
