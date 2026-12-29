// Bauzeitenplan → Doppelklick auf eine Leistung: „Leistungsinformationen“ wie bisher – Reiter Allgemein · Vorgänger · Abschnitte · Notizen,
// „Zeit und Stand“, Berechnet, Gesamtpuffer; ↑ ↓; unten Rückgängig · OK · Abbrechen (mit Rückfrage). Gruppe: Dauer und % nur angezeigt.
// Läuft nach bzp.mjs (Musterplan)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click(); await a.waitForTimeout(1500);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const V = (await S()).vorgang.filter((v) => !v.geloescht).sort((x, y) => x.werte.reihe - y.werte.reihe);
ok(V.length >= 3, 'Musterplan mit Leistungen: ' + V.length);
const blatt = V.find((v, i) => Number(V[i + 1]?.werte.ebene ?? 0) <= Number(v.werte.ebene ?? 0) && Number(v.werte.dauer) > 1);
await a.locator('.bzp-zeile', { hasText: blatt.werte.name }).first().locator('.bzp-zelle').first().dblclick(); await a.waitForTimeout(800);
const f = a.locator('.schwebefenster', { hasText: 'Leistungsinformationen' });
ok(await f.count() === 1 && new RegExp(`Leistungsinformationen – ${blatt.werte.name}`).test(await f.innerText()), 'Doppelklick öffnet „Leistungsinformationen – …“');
// Bedienregeln: geschlossen wird nur über die Knöpfe (kein ×), Abbrechen links vom Hauptknopf
ok(await f.getByRole('button', { name: 'Fenster schließen' }).count() === 0, 'kein × im Fenster');
{ const k = await f.locator('.schwebefenster-fuss button').allInnerTexts(); ok(k.indexOf('Abbrechen') >= 0 && k.indexOf('Abbrechen') < k.indexOf('OK'), 'Abbrechen links, OK rechts: ' + k.join(' · ')); }
const reiter = await f.getByRole('tab').allInnerTexts();
ok(reiter[0] === 'Allgemein' && /^Vorgänger/.test(reiter[1]) && reiter.includes('Abschnitte') && reiter.some((r) => /^Notizen/.test(r)), 'Reiter: ' + reiter.join(' · '));
const t = await f.innerText(); await a.screenshot({ path: '/tmp/pruef/leistungsfenster.png' });
ok(/Zeit und Stand/i.test(t) && /Fortschritt/.test(t) && /Später fertig um/.test(t) && /Berechnet/.test(t) && /Gesamtpuffer/.test(t) && /Unternehmer:in/.test(t), 'Allgemein wie bisher – ' + t.replace(/\s+/g, ' ').slice(0, 200));
ok(await f.getByRole('button', { name: 'OK' }).count() === 1 && await f.getByRole('button', { name: 'Abbrechen' }).count() === 1 && await f.getByRole('button', { name: 'Rückgängig' }).count() === 1, 'unten Rückgängig · OK · Abbrechen');
// Fortschritt setzen, Abbrechen fragt und nimmt zurück
await f.getByRole('radio', { name: /50/ }).first().click(); await a.waitForTimeout(400);
ok(Number((await S()).vorgang.find((v) => v.id === blatt.id).werte.fortschritt) === 50, 'Fortschritt 50 gesetzt');
await f.getByRole('button', { name: 'Abbrechen' }).click(); await f.getByRole('button', { name: 'Verwerfen' }).click(); await a.waitForTimeout(600);
ok(Number((await S()).vorgang.find((v) => v.id === blatt.id).werte.fortschritt ?? 0) !== 50 && await a.locator('.schwebefenster', { hasText: 'Leistungsinformationen' }).count() === 0, 'Abbrechen: mit Rückfrage zurückgenommen');
// Vorgänger als Tabelle
await a.locator('.bzp-zeile', { hasText: blatt.werte.name }).first().locator('.bzp-zelle').first().dblclick(); await a.waitForTimeout(800);
await f.getByRole('tab', { name: /^Vorgänger/ }).click(); await a.waitForTimeout(300);
ok(await f.locator('.lf-tab').count() === 1 && /Leistung\s*Art\s*Zeitabstand/.test(await f.locator('.lf-tab thead').innerText()), 'Vorgänger als Tabelle: Leistung · Art · Zeitabstand');
await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
// Gruppe: Dauer und % nur angezeigt
const gruppe = V.find((v, i) => Number(V[i + 1]?.werte.ebene ?? 0) > Number(v.werte.ebene ?? 0));
if (gruppe) { await a.locator('.bzp-zeile', { hasText: gruppe.werte.name }).first().locator('.bzp-zelle').first().dblclick(); await a.waitForTimeout(800);
  const g = await f.innerText(); ok(/% Abgeschlossen/.test(g) && !/Zeit und Stand/i.test(g) && !(await f.getByRole('tab').allInnerTexts()).includes('Abschnitte'), 'Leistungsgruppe: Dauer und % angezeigt, ohne Abschnitte');
  await a.screenshot({ path: '/tmp/pruef/leistungsgruppe.png' }); await f.getByRole('button', { name: 'OK' }).click(); }
await a.locator('.bzp-zeile', { hasText: blatt.werte.name }).first().locator('.bzp-zelle').first().dblclick(); await a.waitForTimeout(800);
// eigene Balkenfarbe: Baustein Farbwahl statt Systemdialog (09.12.2026) – das Feld bleibt im Bild und wird vom Fenster nicht abgeschnitten
{ const f = a.locator('.schwebefenster', { hasText: 'Leistungsinformationen' });
  await f.getByRole('tab', { name: 'Allgemein' }).click(); await a.waitForTimeout(200);
  await f.locator('.lf-farbe button').first().click(); await a.getByRole('option', { name: 'eigene Farbe' }).click(); await a.waitForTimeout(400);
  ok(await f.locator('input[type=color]').count() === 0, 'keine Farbwahl des Systems');
  await f.getByRole('button', { name: 'eigene Balkenfarbe' }).click(); await a.waitForTimeout(300);
  const w = a.locator('.farbwahl-feld'), r = await w.boundingBox();
  ok(!!r && r.x >= 0 && r.x + r.width <= 1500 && r.y + r.height <= 950, 'Farbfeld ganz im Bild');
  ok(await f.locator('.schwebefenster-inhalt').evaluate((x) => [x, ...x.querySelectorAll('*')].every((e) => e.scrollLeft === 0)), 'Fenster nicht zur Seite gerollt');
  await w.locator('input').fill('#ff8800'); await w.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(400);
  ok((await S()).vorgang.find((v) => v.id === blatt.id).werte.farbe === '#ff8800', 'eigene Farbe gesetzt'); }
await a.screenshot({ path: '/tmp/pruef/leistungsfenster.png' });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
