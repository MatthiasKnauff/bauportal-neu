// Gebäudemodell: Eingabe von Hand wird eine Aussage mit Beleg (Entscheidungen 23.12.2026). Erste Eingabe: „Woher weißt du das?“ geht auf;
// der Wert steht danach mit der Belegstufe in der Liste. Korrektur mit demselben Beleg ändert dieselbe Aussage, Leeren entfernt sie,
// Rückgängig holt sie zurück. Läuft nach f2.mjs.
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { alsGesagt, pruefbeleg } from './_sagen.mjs';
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
await bef([{ objekt: 'bauteil', art: 'anlegen', objektId: wand, werte: { projekt: p.id, version: v.id, name: 'Prüfwand Flur' } }]);
// die Bauteilart ist ein Wert von früher ohne Beleg – über den Server lässt sich so einer nicht mehr schreiben, hier steht er wie vor der Umstellung in der Datenbank
execFileSync('psql', ['-h', '/tmp/pg', '-p', '5433', '-U', 'postgres', '-d', 'bp_dev', '-qc', `set session_replication_role = replica; update o_bauteil set art = 'innenwand' where id = '${wand}'`]);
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
ok(await zeile.locator('.belegstufe[title*="Ortstermin"]').first().textContent() === 'A', 'in der Liste steht die Belegstufe neben dem Wert');

// 2) Korrektur mit demselben Beleg: dieselbe Aussage – ohne neue Frage
await menge.fill('13'); await menge.press('Tab'); await a.waitForTimeout(900);
{ const an = await angaben(); ok(an.length === 1 && an[0].werte.zahl === 13 && (await teil()).werte.menge === 13 && !(await d.isVisible()), 'Korrektur: dieselbe Aussage geändert, keine zweite, keine Frage'); }

// 2a) „Grenzt an“ (24.12.2026): eine Beziehung mit demselben Beleg; die Auswahl nennt nur, was bei dieser Bauteilart geht
{ await a.locator('.platz-rechts').getByLabel('Grenzt an', { exact: true }).click();
  const wahl = await a.getByRole('option').allTextContents(); await a.getByRole('option', { name: 'unbeheizter Keller', exact: true }).click(); await a.waitForTimeout(900);
  const bz = (await snap()).beziehung.filter((x) => !x.geloescht && x.werte.von === wand && x.werte.art === 'grenzt_an'), t = await teil();
  ok(!wahl.some((w) => /Außenluft|Erdreich/.test(w)) && wahl.some((w) => /Nachbargebäude/.test(w)), `„Grenzt an“ an einer Innenwand: ${wahl.join(' · ')}`);
  ok(bz.length === 1 && bz[0].werte.gegen === 'keller' && !bz[0].werte.nach && t.werte.grenzt_an === 'keller' && t.beleg?.grenzt_an === bz[0].werte.beleg && t.beleg.grenzt_an === t.beleg.menge, '„Grenzt an“ steht als Beziehung mit dem gewählten Beleg, das Feld ist daraus errechnet');
  await a.screenshot({ path: '/tmp/pruef/grenzt.png' }); }

// 3) Leeren entfernt die eigene Aussage; Rückgängig holt sie zurück
await menge.fill(''); await menge.press('Tab'); await a.waitForTimeout(900);
ok((await angaben()).length === 0 && (await teil()).werte.menge == null, 'geleert: die Aussage ist weg, das Feld leer');
await a.locator('.platz-mitte, body').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
await a.keyboard.press('Control+z'); await a.waitForTimeout(900);
ok((await angaben()).length === 1 && (await teil()).werte.menge === 13, 'Rückgängig: die Aussage und der Wert sind wieder da');

// 4) nach dem Neuladen steht alles noch da, der gewählte Beleg gilt weiter
await a.reload();   // die Seite öffnet wieder im Gebäudemodell
await a.getByRole('tab', { name: 'Bauteile', exact: true }).click();
ok(await a.getByRole('row').filter({ hasText: 'Prüfwand Flur' }).last().locator('.belegstufe[title*="Ortstermin"]').first().textContent() === 'A', 'nach dem Neuladen: Wert mit Belegstufe');
ok(/A\s*Ortstermin 14\.12\./.test(await a.locator('.beleg-vorgabe').textContent()), '„Eingaben gelten als“ zeigt den gewählten Beleg');
// 5) Eigenschaftskarte: Klick auf die Belegstufe zeigt, was zu dem Wert gesagt ist; „Ändern …“ fragt Wert und Beleg in einem Fenster
{ const z2 = a.getByRole('row').filter({ hasText: 'Prüfwand Flur' }).last();
  await z2.locator('.belegstufe[title*="Ortstermin"]').first().click();
  const ek = a.locator('.platz-rechts .eigenschaftskarte');
  await ek.waitFor();
  const t = await ek.textContent();
  ok(/Menge/.test(t) && /13/.test(t) && /bestätigt/.test(t) && /Ortstermin 14\.12\./.test(t) && /hohe Verlässlichkeit/.test(t), 'Eigenschaftskarte: Wert, Status, Belegstufe, Vertrauen, Quelle');
  await a.waitForTimeout(600);
  ok(/Geändert\s*\S+.*\d{2}\.\d{2}\.\d{2}, \d{2}:\d{2}/.test((await ek.textContent()).replace(/\s+/g, ' ')), 'Eigenschaftskarte: „Geändert“ nennt wer und wann – ' + ((await ek.locator('.ek-geaendert').textContent()) ?? '').replace(/\s+/g, ' '));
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
// 7) ein Raum von Hand: Auch „liegt im Geschoss“ ist eine Beziehung mit Beleg (Punkt 42) – Raum und Beziehung gehen als ein Vorgang;
//    Rückgängig nimmt beide zusammen zurück, Wieder holt beide zurück
{ const haus = crypto.randomUUID(), keller = crypto.randomUUID(), beleg = await pruefbeleg(a, B, p.id, 'Vorbereitung');
  const r0 = await (await bef(alsGesagt([{ objekt: 'gebaeude', art: 'anlegen', objektId: haus, werte: { projekt: p.id, version: v.id, name: 'Prüfhaus' } },
    { objekt: 'geschoss', art: 'anlegen', objektId: keller, werte: { projekt: p.id, version: v.id, name: 'Keller', ebene: -1, gebaeude: haus } }], beleg))).json();
  ok(r0.ergebnis.every((e) => !e.fehler), 'Gebäude und Geschoss für den Prüfraum angelegt' + (r0.ergebnis.find((e) => e.fehler)?.fehler ?? ''));
  await a.getByRole('tab', { name: 'Räume', exact: true }).click(); await a.waitForTimeout(900);
  await a.locator('.menueleiste').getByRole('button', { name: 'Raum', exact: true }).click();
  const f = a.getByRole('dialog', { name: 'Raum anlegen' });
  await f.locator('button', { hasText: 'wählen …' }).first().click(); await a.getByRole('option', { name: /Keller/ }).first().click();
  await f.getByLabel(/^Bezeichnung/).fill('Prüfraum Vorgang'); await f.getByLabel(/^Fläche in m²/).fill('7,5');
  await f.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(1200);
  const lage = async () => { const o = await snap(), r = o.raum.find((x) => x.werte.name === 'Prüfraum Vorgang'), b = o.beziehung.filter((x) => x.werte.von === r?.id && x.werte.art === 'gehoert_zu'); return { r, b, g: o.geschoss.find((x) => x.id === r?.werte.geschoss) }; };
  let l = await lage();
  ok(l.r && !l.r.geloescht && l.g?.werte.name === 'Keller' && l.r.herkunft?.geschoss === 'aussage' && l.b.length === 1 && l.b[0].werte.beleg === l.r.beleg?.geschoss, 'Raum angelegt: „gehört zum Geschoss“ steht als Beziehung mit dem gewählten Beleg, das Feld ist daraus errechnet');
  ok(l.r.werte.flaeche === 7.5 && l.r.herkunft?.flaeche === 'aussage', 'die Fläche steht als Aussage');
  ok(await a.getByRole('row').filter({ hasText: 'Prüfraum Vorgang' }).count() >= 1 && !(await a.getByText(/Nicht gespeichert/).count()), 'der Raum steht in der Liste, nichts wurde abgelehnt');
  await a.getByRole('button', { name: 'Zurück', exact: true }).click(); await a.waitForTimeout(1200);
  l = await lage();
  ok(l.r.geloescht && l.b.every((x) => x.geloescht) && !(await a.getByText(/Nicht gespeichert/).count()), 'Rückgängig: Raum und Beziehung zusammen zurückgenommen');
  await a.getByRole('button', { name: 'Wieder', exact: true }).click(); await a.waitForTimeout(1200);
  l = await lage();
  ok(!l.r.geloescht && l.g?.werte.name === 'Keller' && l.r.werte.flaeche === 7.5 && !(await a.getByText(/Nicht gespeichert/).count()), 'Wieder: Raum mit Geschoss und Fläche ist zurück'); }
// 8) Werte von früher (Altbestand): Die Bauteilart der Prüfwand steht noch ohne Beleg im Feld – der Hinweis links nennt es; im Fenster
//    werden Beleg und Zustand gewählt, danach ist sie eine Aussage
{ const knopf = a.locator('.alt-hinweis'); await knopf.waitFor();
  ok(/\d+ Werte? von früher ohne Beleg/.test(await knopf.innerText()) && !(await teil()).herkunft?.art, 'Hinweis „Werte von früher ohne Beleg“; die Bauteilart der Prüfwand hat noch keinen Beleg – ' + await knopf.innerText());
  await knopf.click();
  const f = a.getByRole('dialog', { name: 'Werte von früher' });
  await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
  ok(await f.isVisible() && !(await teil()).herkunft?.art, 'ohne gewählten Zustand wird nichts vergeben');
  await f.getByRole('radio', { name: 'Bestand heute' }).click();
  await f.getByRole('radio', { name: 'Neuer Beleg' }).click(); await f.getByLabel('Quelle').fill('Bestandsaufnahme 2025');
  await f.getByRole('radio', { name: /^C –/ }).click();
  await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(2500);
  const o = await snap(), t = o.bauteil.find((x) => x.id === wand), b = o.beleg.find((x) => x.werte.quelle === 'Bestandsaufnahme 2025'), an = o.angabe.find((x) => !x.geloescht && x.werte.traeger === wand && x.werte.eigenschaft === 'art');
  ok(b?.werte.stufe === 'C' && an?.werte.beleg === b.id && an.werte.zustand === 'bestand' && an.werte.wort === 'innenwand' && t.herkunft?.art === 'aussage' && t.beleg?.art === b.id && t.werte.art === 'innenwand', 'die Bauteilart steht als Aussage (C, Bestand heute) – das Feld ist daraus errechnet');
  ok(await a.locator('.alt-hinweis').count() === 0 && !(await a.getByText(/Nicht gespeichert/).count()), 'der Hinweis ist weg, nichts wurde abgelehnt');
  ok(/C\s*Grundriss EG, Index C|Grundriss EG, Index C/.test(await a.locator('.beleg-vorgabe').textContent()), '„Eingaben gelten als“ bleibt, wie es war'); }
ok(fehler.length === 0, 'keine Fehler in der Seite' + (fehler.length ? ': ' + fehler[0] : ''));
await br.close();
