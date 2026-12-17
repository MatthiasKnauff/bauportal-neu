// Türbauer (Entscheidung 08.12.2026): Türen Schritt für Schritt zusammenstellen – Innentür und Außentür als zwei Bauer, Normmaß nach
// DIN 18101 aus dem Rohbaumaß, Zubehör als Häkchen (im LV eigene Positionen), Ansicht von der Bandseite. Läuft nach ava.mjs + tueren.mjs (Liste mit T01).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1700, height: 1100 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(400);
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const t01 = () => snap().then((S) => S.tuer.find((x) => !x.geloescht && x.werte.nr === 'T01'));
const bef = (werte) => t01().then((t) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'tuer', art: 'aendern', objektId: t.id, werte }] } }));
await bef({ art: 'Innentür', b: 885, h: 2130, flg: null, din: 'DIN L', tuerbau: null, ausstattung: null, beschlag: null });
await a.locator('.platz-mitte tbody tr', { hasText: 'T01' }).first().locator('td').nth(2).click(); await a.waitForTimeout(600);
const tb = a.locator('.platz-rechts .tuerbau'), erg = a.locator('.platz-rechts .tb-ergebnis');
ok(await tb.count() === 1 && /^Tür zusammenstellen/m.test(await tb.innerText()), 'Karte der Tür: Türbauer für die Innentür');
ok((await tb.locator('.tb-schritt .tb-nr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim().replace(/ – .*/, '')).join('|') === '1 Türart|2 Flügel und Anschlag|3 Türblatt|4 Lichtausschnitt|5 Zarge|6 Beschlag|7 Anforderungen|8 Zubehör', 'acht Schritte der Innentür – ' + (await tb.locator('.tb-nr').allInnerTexts()).join('|').replace(/\s+/g, ' '));
// nichts doppelt (Wunsch 08.12.2026): Art, Flügel, Zarge, Oberfläche, Verglasung, Schloss, Ausstattung stehen nur im Türbauer – nicht noch einmal als Felder der Karte
{ const k = a.locator('.platz-rechts'), lab = (t) => k.locator('label', { hasText: new RegExp(`^${t}`) }).count();
  const doppelt = []; for (const t of ['Art', 'Flügel', 'Zarge', 'Türblatt', 'Oberfläche', 'Verglasung', 'Brandschutz', 'Schloss', 'Beschlag', 'Ausstattung']) if (await lab(t)) doppelt.push(t);
  ok(!doppelt.length && await lab('Breite') === 1 && await lab('Bemerkung') === 1, 'keine Angabe doppelt: ' + (doppelt.join(', ') || '–') + '; Maße und Bemerkung bleiben Felder'); }
ok(await a.locator('.platz-rechts .fb-feldkarte').count() === 0 && await a.locator('.platz-rechts').getByRole('radiogroup', { name: 'Form' }).count() === 0, 'kein Fensterbau mehr an der Tür (keine Teilung, keine Form)');
// Normmaß aus dem Rohbaumaß
{ const k = (await erg.locator('.fb-kennzahlen').innerText()).replace(/\s+/g, ' ');
  ok(/Rohbaumaß 885 × 2\.130 mm/.test(k) && /Baurichtmaß \(DIN 18101\) 875 × 2\.125 mm/.test(k) && /Türblatt gefälzt 860 × 2\.110 mm/.test(k) && /Zargenfalzmaß 841 × 2\.108 mm/.test(k) && /lichter Durchgang ca\. 811 × 2\.093 mm/.test(k), 'Normmaß nach DIN 18101: ' + k);
  ok(await erg.locator('svg').count() === 1 && /DIN L/.test(await erg.locator('svg').innerHTML()), 'Ansicht von der Bandseite mit DIN L'); }
// Maß in der Maßkette anklicken und eintippen – wie im Fensterbau (Baustein Maßplatz, 17.12.2026); Zurück nimmt es wieder
{ const zahl = erg.locator('text[data-mass="h"]'); ok(await zahl.count() === 1, 'Höhe 2130 in der Kette anklickbar');
  await zahl.click(); const ein = erg.locator('.massplatz-eingabe'); await ein.waitFor(); await ein.fill('2200'); await ein.press('Enter'); await a.waitForTimeout(500);
  ok(Number((await t01()).werte.h) === 2200 && await erg.locator('text[data-mass="h"]').textContent() === '2200', 'Höhe in der Kette geändert: 2200');
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Zurück' }).click(); await a.waitForTimeout(500);
  ok(Number((await t01()).werte.h || 0) !== 2200, 'Zurück: Höhe wie vorher'); }
// Normbreite wählen setzt das Rohbaumaß auf die Wandöffnung
await tb.getByRole('radiogroup', { name: 'Normbreite (Baurichtmaß, mm)' }).getByRole('radio', { name: '1.000', exact: true }).click(); await a.waitForTimeout(400);
ok((await t01()).werte.b === 1010 && /Baurichtmaß \(DIN 18101\) 1\.000 × 2\.125/.test((await erg.locator('.fb-kennzahlen').innerText()).replace(/\s+/g, ' ')), 'Normbreite 1000 → Rohbaumaß 1010');
// Normbreite ist auch ohne Höhe gewählt zu sehen (Fehler 08.12.2026: erst mit Höhe wurde der Knopf aktiv)
await bef({ h: null }); await a.waitForTimeout(400);
ok(await tb.getByRole('radiogroup', { name: 'Normbreite (Baurichtmaß, mm)' }).getByRole('radio', { name: '1.000', exact: true }).getAttribute('aria-checked') === 'true', 'ohne Höhe: Normbreite 1.000 ist als gewählt markiert');
await bef({ h: 2130 }); await a.waitForTimeout(400);
// Abweichung vom Normmaß wird gesagt
await bef({ b: 950 }); await a.waitForTimeout(500);
ok(/weicht vom Normmaß ab: Breite \+65 mm/.test(await erg.innerText()), 'Öffnung 950: Hinweis auf die Abweichung');
await bef({ b: 885 }); await a.waitForTimeout(400);
// Schritte: Lichtausschnitt (Türbau + Häkchen), stumpf, Zarge, Zubehör
await tb.getByRole('radiogroup', { name: 'Lichtausschnitt', exact: true }).getByRole('radio', { name: 'DIN-Lichtausschnitt' }).click(); await a.waitForTimeout(400);
{ const w = (await t01()).werte; ok(w.tuerbau === '{"la":"din"}' && /licht/.test(w.ausstattung ?? ''), 'Lichtausschnitt: im Türbau gemerkt, Häkchen gesetzt – ' + w.tuerbau + ' / ' + w.ausstattung); }
await tb.getByRole('radiogroup', { name: 'Kante' }).getByRole('radio', { name: 'stumpf einschlagend' }).click(); await a.waitForTimeout(400);
ok(/Türblatt stumpf 834 × 2\.097 mm/.test((await erg.locator('.fb-kennzahlen').innerText()).replace(/\s+/g, ' ')), 'stumpf: Türblatt 834 × 2097');
await tb.getByRole('radiogroup', { name: 'Zarge' }).getByRole('radio', { name: 'Holz-Umfassungszarge' }).click(); await a.waitForTimeout(300);
await tb.getByRole('radiogroup', { name: 'Garnitur' }).getByRole('radio', { name: 'Drücker/Drücker Edelstahl' }).click(); await a.waitForTimeout(300);
// Seitenteil und Oberlicht an der Innentür: gewählt, gezeichnet, als Häkchen für die Liste
{ const glas = async () => ((await erg.locator('svg').innerHTML()).match(/fill="#cfe6f1"/g) ?? []).length, vor = await glas();
  await tb.getByRole('radiogroup', { name: 'Seitenteil' }).getByRole('radio', { name: 'links' }).click(); await a.waitForTimeout(300);
  await tb.getByRole('radiogroup', { name: 'Oberlicht' }).getByRole('radio', { name: 'mit Oberlicht' }).click(); await a.waitForTimeout(400);
  const w = (await t01()).werte; ok(await glas() === vor + 2 && /"oberlicht":true/.test(w.tuerbau) && /"seitenteil":"links"/.test(w.tuerbau) && ['oberlicht', 'seitenteil'].every((x) => w.ausstattung.split(',').includes(x)), `Innentür: Seitenteil und Oberlicht gezeichnet (${vor} → ${await glas()} Glasflächen) – ` + w.tuerbau);
  await tb.getByRole('radiogroup', { name: 'Seitenteil' }).getByRole('radio', { name: 'ohne' }).click(); await tb.getByRole('radiogroup', { name: 'Oberlicht' }).getByRole('radio', { name: 'ohne' }).click(); await a.waitForTimeout(400); }
// eigener Wert statt Kachel
await tb.getByLabel('Zarge: eigener Wert').fill('Stahl-Sonderzarge 2-schalig'); await tb.getByLabel('Zarge: eigener Wert').blur(); await a.waitForTimeout(400);
ok((await t01()).werte.zarge === 'Stahl-Sonderzarge 2-schalig' && await tb.getByRole('radiogroup', { name: 'Zarge' }).getByRole('radio', { name: 'Stahl-Sonderzarge 2-schalig' }).getAttribute('aria-checked') === 'true', 'eigener Wert der Zarge: gespeichert und als Kachel gezeigt');
await tb.getByRole('radiogroup', { name: 'Zarge' }).getByRole('radio', { name: 'Holz-Umfassungszarge' }).click(); await a.waitForTimeout(300);
await tb.getByRole('checkbox', { name: 'Obentürschließer' }).click(); await a.waitForTimeout(300);
await tb.getByRole('checkbox', { name: 'Türstopper' }).click(); await a.waitForTimeout(400);
{ const w = (await t01()).werte; ok(w.zarge === 'Holz-Umfassungszarge' && w.beschlag === 'Drücker/Drücker Edelstahl' && ['licht', 'otsch', 'stopper'].every((x) => w.ausstattung.split(',').includes(x)), 'Zarge, Garnitur und Zubehör gespeichert – ' + w.ausstattung); }
// noch einmal auf die gewählte Kachel nimmt die Wahl zurück
await tb.getByRole('radiogroup', { name: 'Garnitur' }).getByRole('radio', { name: 'Drücker/Drücker Edelstahl' }).click(); await a.waitForTimeout(400);
ok(!(await t01()).werte.beschlag, 'zweiter Klick: Garnitur wieder leer');
await a.screenshot({ path: '/tmp/pruef/tuerbau-innen.png' });
// Rückgängig holt die Garnitur zurück (jede Wahl ist ein Befehl)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Zurück' }).click(); await a.waitForTimeout(500);
ok((await t01()).werte.beschlag === 'Drücker/Drücker Edelstahl', 'Rückgängig: Garnitur wieder da');
// Außentür: der andere Bauer
await tb.getByRole('radiogroup', { name: 'Art' }).getByRole('radio', { name: 'Innentür', exact: true }).waitFor();
await bef({ art: 'Haustür', b: 1260, h: 2260, tuerbau: null, ausstattung: null }); await a.waitForTimeout(600);
// Haustür im Fensterbauer (Wunsch 09.12.2026): Teilung, Pfosten und Maßketten wie beim Fenster, Felder mit den Haustür-Optionen
const fb = a.locator('.platz-rechts .fensterbau:not(.tuerbau)');
ok(/Außentür zusammenstellen/.test(await tb.innerText()) && await fb.count() === 1 && await tb.getByRole('radiogroup', { name: 'Seitenteil', exact: true }).count() === 0 && await tb.getByRole('radiogroup', { name: 'Normbreite (Baurichtmaß, mm)' }).count() === 0, 'Haustür: Fensterbauer für Ansicht und Teilung, Türbauer ohne Element-Schritt');
await fb.getByRole('button', { name: 'Teilung Seitenteil rechts' }).click(); await a.waitForTimeout(400);
await tb.getByRole('radiogroup', { name: 'Modell' }).getByRole('radio', { name: 'Lisenen (waagerechte Nuten)' }).click(); await a.waitForTimeout(300);
{ const w = (await t01()).werte, au = JSON.parse(w.aufbau ?? '{}');
  ok(au.typ === 'haustuer' && au.feld?.t === 'v' && au.feld.teile.map((x) => x.k.art).join() === 'tuer_r,fest' && w.din === 'DIN R', 'Haustür: Seitenteil rechts als Feld, Anschlag aus dem Türflügel – ' + w.aufbau); }
// das Seitenteil anklicken: Briefkastenanlage mit 4 Fächern; Klingel im Türbauer
await a.locator('.platz-rechts .fb-ergebnis').locator('rect.fb-feld').nth(1).click(); await a.waitForTimeout(300);
await fb.getByRole('radiogroup', { name: 'Füllung' }).getByRole('radio', { name: 'Briefkastenanlage' }).click(); await a.waitForTimeout(400);
{ const f = fb.getByLabel('Anzahl Brieffächer'); await f.fill('4'); await f.press('Tab'); await a.waitForTimeout(400); }
await tb.getByRole('radiogroup', { name: 'Klingel' }).getByRole('radio', { name: 'mit Sprechanlage' }).click(); await a.waitForTimeout(400);
{ const w = (await t01()).werte, au = JSON.parse(w.aufbau), st = au.feld.teile[1].k;
  ok(st.fuell === 'brief' && st.bk === 4 && JSON.parse(w.tuerbau).klingel === 'sprech', 'Briefkastenanlage im Seitenteil mit 4 Fächern, Klingel im Türbau'); }
// den Türflügel anklicken: Lichtausschnitt
await a.locator('.platz-rechts .fb-ergebnis').locator('rect.fb-feld').nth(0).click(); await a.waitForTimeout(300);
await fb.getByRole('radiogroup', { name: 'Lichtausschnitt' }).getByRole('radio', { name: 'schmaler Lichtausschnitt, senkrecht' }).click(); await a.waitForTimeout(400);
ok(JSON.parse((await t01()).werte.aufbau).feld.teile[0].k.la === 'schmal', 'Türflügel: Lichtausschnitt');
await a.getByRole('radiogroup', { name: 'Elementart' }).getByRole('radio', { name: 'Tür (innen)' }).click(); await a.waitForTimeout(500);
ok((await t01()).werte.art === 'Innentür' && await tb.getByRole('radiogroup', { name: 'Kante' }).count() === 1 && await fb.count() === 0, 'Umschalter: aus der Haustür wird wieder eine Tür (Innentür-Bauer, ohne Fensterbauer)');
await a.getByRole('radiogroup', { name: 'Elementart' }).getByRole('radio', { name: 'Haustür / Außentür' }).click(); await a.waitForTimeout(500);
ok((await t01()).werte.art === 'Haustür' && await fb.count() === 1, '… und zurück zur Haustür – der Aufbau ist noch da');
// Elementart immer da (14.12.2026): auch bei der Haustür nach einer Änderung am Flügel, und aus der Tür wird ein Fenster
ok(await a.getByRole('radiogroup', { name: 'Elementart' }).count() === 1, 'Elementart bleibt bei der Haustür stehen');

await a.screenshot({ path: '/tmp/pruef/tuerbau-aussen.png' });
// zuletzt: aus der Tür wird ein Fenster – sie wandert in die Fensterliste
await a.getByRole('radiogroup', { name: 'Elementart' }).getByRole('radio', { name: 'Fenster', exact: true }).click(); await a.waitForTimeout(600);
ok((await t01()).werte.art === 'Fenster', 'Elementart: aus der Haustür wird ein Fenster');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
