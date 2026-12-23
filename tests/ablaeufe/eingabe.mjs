// Gebäudemodell: Eingabe von Hand wird eine Aussage mit Beleg (Entscheidungen 23.12.2026). Erste Eingabe: „Woher weißt du das?“ geht auf;
// der Wert steht danach mit der Belegstufe in der Liste. Korrektur mit demselben Beleg ändert dieselbe Aussage, Leeren entfernt sie,
// Rückgängig holt sie zurück. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (befehle) => a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } });
let S = await snap();
const p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
let v = S.version.find((x) => !x.geloescht && x.werte.projekt === p.id && x.werte.bereich === 'gebaeudemodell');
if (!v) { v = { id: crypto.randomUUID() }; await bef([{ objekt: 'version', art: 'anlegen', objektId: v.id, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Start', gueltig: true } }]); }
const wand = crypto.randomUUID();
await bef([{ objekt: 'bauteil', art: 'anlegen', objektId: wand, werte: { projekt: p.id, version: v.id, name: 'Prüfwand Flur', art: 'innenwand' } }]);
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.getByRole('tab', { name: 'Bauteile', exact: true }).click();
const zeile = a.getByRole('row').filter({ hasText: 'Prüfwand Flur' }).last();
await zeile.click();
const menge = a.locator('.platz-rechts').getByLabel(/^Menge/);
const angaben = async () => (await snap()).angabe.filter((x) => !x.geloescht && x.werte.traeger === wand);
const teil = async () => (await snap()).bauteil.find((x) => x.id === wand);

// 1) erste Eingabe: die Frage nach dem Beleg – noch ist nichts gespeichert
await menge.fill('12,5'); await menge.press('Tab');
const d = a.getByRole('dialog', { name: 'Woher weißt du das?' });
await d.waitFor();
ok((await angaben()).length === 0 && (await teil()).werte.menge == null, 'erste Eingabe: „Woher weißt du das?“ – vorher wird nichts gespeichert');
await d.getByRole('radio', { name: 'Neuer Beleg' }).click();
await d.getByLabel('Quelle').fill('Ortstermin 14.12.');
await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(900);
{ const an = await angaben(), t = await teil(), beleg = (await snap()).beleg.find((x) => x.werte.quelle === 'Ortstermin 14.12.');
  ok(an.length === 1 && an[0].werte.eigenschaft === 'menge' && an[0].werte.zahl === 12.5 && an[0].werte.beleg === beleg?.id && beleg.werte.stufe === 'A', 'die Eingabe steht als Aussage mit dem neuen Beleg (A)');
  ok(t.werte.menge === 12.5 && t.herkunft?.menge === 'aussage' && t.beleg?.menge === beleg.id, 'das Feld ist daraus errechnet und zeigt auf den Beleg'); }
ok(await zeile.locator('.belegstufe').first().textContent() === 'A', 'in der Liste steht die Belegstufe neben dem Wert');

// 2) Korrektur mit demselben Beleg: dieselbe Aussage – ohne neue Frage
await menge.fill('13'); await menge.press('Tab'); await a.waitForTimeout(900);
{ const an = await angaben(); ok(an.length === 1 && an[0].werte.zahl === 13 && (await teil()).werte.menge === 13 && !(await d.isVisible()), 'Korrektur: dieselbe Aussage geändert, keine zweite, keine Frage'); }

// 3) Leeren entfernt die eigene Aussage; Rückgängig holt sie zurück
await menge.fill(''); await menge.press('Tab'); await a.waitForTimeout(900);
ok((await angaben()).length === 0 && (await teil()).werte.menge == null, 'geleert: die Aussage ist weg, das Feld leer');
await a.locator('.platz-mitte, body').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
await a.keyboard.press('Control+z'); await a.waitForTimeout(900);
ok((await angaben()).length === 1 && (await teil()).werte.menge === 13, 'Rückgängig: die Aussage und der Wert sind wieder da');

// 4) nach dem Neuladen steht alles noch da, der gewählte Beleg gilt weiter
await a.reload();   // die Seite öffnet wieder im Gebäudemodell
await a.getByRole('tab', { name: 'Bauteile', exact: true }).click();
ok(await a.getByRole('row').filter({ hasText: 'Prüfwand Flur' }).last().locator('.belegstufe').first().textContent() === 'A', 'nach dem Neuladen: Wert mit Belegstufe');
ok(/A\s*Ortstermin 14\.12\./.test(await a.locator('.beleg-vorgabe').textContent()), '„Eingaben gelten als“ zeigt den gewählten Beleg');
// 5) Eigenschaftskarte: Klick auf die Belegstufe zeigt, was zu dem Wert gesagt ist; „Ändern …“ fragt Wert und Beleg in einem Fenster
{ const z2 = a.getByRole('row').filter({ hasText: 'Prüfwand Flur' }).last();
  await z2.locator('.belegstufe').first().click();
  const ek = a.locator('.platz-rechts .eigenschaftskarte');
  await ek.waitFor();
  const t = await ek.textContent();
  ok(/Menge/.test(t) && /13/.test(t) && /bestätigt/.test(t) && /Ortstermin 14\.12\./.test(t) && /hohe Verlässlichkeit/.test(t), 'Eigenschaftskarte: Wert, Status, Belegstufe, Vertrauen, Quelle');
  await ek.getByRole('button', { name: 'Ändern …' }).click();
  const f = a.getByRole('dialog', { name: 'Menge ändern' });
  await f.getByLabel(/^Menge/).fill('14');
  await f.getByRole('radio', { name: 'Neuer Beleg' }).click();
  await f.getByLabel('Quelle').fill('Grundriss EG, Index C');
  await f.getByRole('radio', { name: /aus Plan oder Dokument/ }).click();
  await f.getByRole('radio', { name: /^B –/ }).click();
  await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(900);
  const an = await angaben();
  ok(an.length === 2 && (await teil()).werte.menge === 13, 'der Plan (B) sagt 14, gemessen (A) bleibt 13: zwei Aussagen, es gilt die bessere');
  ok(/14.*Grundriss EG, Index C/.test(await ek.textContent()) && /widerlegt/.test(await ek.textContent()), '„Was sonst gesagt ist“: der Plan steht als widerlegt daneben');
  ok(/B\s*Grundriss EG, Index C/.test(await a.locator('.beleg-vorgabe').textContent()), 'der im Fenster gewählte Beleg gilt für die nächsten Eingaben'); }
// 6) Zustandswahl über der Liste: Die Prüfwand ist neu – im Bestand gibt es sie nicht, geplant steht sie als „neu“; die Wahl bleibt beim Neuladen
{ const reihe = () => a.getByRole('row').filter({ hasText: 'Prüfwand Flur' });
  ok(await reihe().last().locator('.im-zustand').textContent() === 'neu', 'Geplant: Spalte „Im Zustand“ sagt „neu“');
  await a.getByRole('radio', { name: 'Bestand heute' }).click(); await a.waitForTimeout(500);
  ok(await reihe().count() === 0, 'Bestand heute: Das neue Bauteil gibt es dort nicht');
  await a.reload(); await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.waitForTimeout(800);
  ok(await a.getByRole('radio', { name: 'Bestand heute' }).getAttribute('aria-checked') === 'true' && await reihe().count() === 0, 'nach dem Neuladen: der zuletzt gewählte Zustand');
  await a.getByRole('radio', { name: 'Geplant' }).click(); await a.waitForTimeout(500);
  ok(await reihe().count() >= 1, 'Geplant: wieder da'); }
ok(fehler.length === 0, 'keine Fehler in der Seite' + (fehler.length ? ': ' + fehler[0] : ''));
await br.close();
