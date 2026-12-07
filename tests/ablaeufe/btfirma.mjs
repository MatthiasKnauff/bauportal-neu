// Bautagebuch: Firma beim Tippen – Firmen des Projekts zuerst, Unbekanntes wie bisher als neuen Kontakt anlegen – läuft nach bautagebuch.mjs
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
const knopf = a.getByRole('button', { name: /Firma hinzufügen/ }).first();
await knopf.click();
const liste = a.getByRole('listbox').last();
const erste = await liste.getByRole('option').first().innerText();
const s0 = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
const p = s0.projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const imProjekt = new Set([...(s0.projekt_kontakt ?? []).filter((x) => !x.geloescht && x.werte.projekt === p).map((x) => x.werte.kontakt), ...s0.bericht_eintrag.filter((x) => !x.geloescht && x.werte.projekt === p).map((x) => x.werte.firma)]);
const ersterName = erste.split(' – ')[0];
ok([...imProjekt].some((id) => s0.kontakt.find((k) => k.id === id)?.werte.name === ersterName), 'oben eine Firma des Projekts: ' + erste);
const namen = (await liste.getByRole('option').allInnerTexts()).map((t) => t.split(' – ')[0]);
const imP = new Set([...imProjekt].map((id) => s0.kontakt.find((k) => k.id === id)?.werte.name));
ok(namen.length > 0 && namen.every((n) => imP.has(n)), 'ohne Suche nur die Firmen des Projekts: ' + namen.join(', '));
const aussen = s0.kontakt.find((k) => !k.geloescht && k.werte.art === 'firma' && !imProjekt.has(k.id));
const fenster = a.locator('.auswahlliste-fenster');
ok(await fenster.locator('[role=listbox] + input').count() === 1, 'Suche unten in der Liste');
if (aussen) { await a.getByLabel('Firma hinzufügen suchen').fill(aussen.werte.name.slice(0, 6));
  ok(/Weitere Kontakte/.test(await fenster.innerText()) && /./.test(aussen.werte.name) && (await fenster.innerText()).includes(aussen.werte.name), 'beim Suchen auch die übrigen Firmen: ' + aussen.werte.name); }
await a.getByLabel('Firma hinzufügen suchen').fill('Gerüstbau Neumann');
const neu = a.locator('.auswahlliste-neu');
ok(/＋ „Gerüstbau Neumann“ als Kontakt anlegen/.test(await neu.innerText()), 'unbekannt: „＋ … als Kontakt anlegen“');
await neu.click();
// 07.12.2026: erst das Fenster zum Anlegen (mit Prüfung auf Vorhandenes), vorbelegt mit dem Getippten
{ const d = a.getByRole('dialog', { name: 'Kontakt anlegen' }); await d.waitFor();
  ok(await d.getByLabel(/^Firma \/ Name/).first().inputValue() === 'Gerüstbau Neumann', 'Fenster „Kontakt anlegen“ mit dem Namen vorbelegt');
  await d.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(600); }
const s = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
const k = s.kontakt.find((x) => !x.geloescht && x.werte.name === 'Gerüstbau Neumann');
ok(k && k.werte.art === 'firma', 'Kontakt angelegt (Firma)');
ok(s.bericht_eintrag.some((e) => !e.geloescht && e.werte.firma === k?.id && e.werte.art === 'anwesend'), 'und gleich als anwesend eingetragen');
ok(await a.locator('.aw-name', { hasText: 'Gerüstbau Neumann' }).count() >= 1, 'steht bei den Anwesenden');
await a.screenshot({ path: '/tmp/pruef/btfirma.png' });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
