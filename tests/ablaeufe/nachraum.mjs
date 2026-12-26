// Gebäudemodell, Ansicht „Nach Raum“ (Entwurf „Bad“, 23.12.2026): Ein Raum zeigt Boden, Wand, Decke mit Aufbau und was zu ihm gehört.
// Im Bestand liegt ein alter Boden, geplant ist ein neuer: „neu“ und „bisher – entfällt“; ein Stückteil von Hand gehört als Beziehung zum Raum.
// Läuft nach f2.mjs und positionen.mjs (Positionsdatenbank).
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
import { alsGesagt } from './_sagen.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle, vorgang) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: alsGesagt(befehle, beleg, 'bestand').map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b, ...(vorgang ? { vorgang } : {}) })) } })).json()).ergebnis;
await belegVorgeben(a, B);
let S = await snap();
const p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const beleg = S.beleg.find((x) => !x.geloescht && x.werte.projekt === p.id && x.werte.quelle === 'Prüfablauf').id;
const v = crypto.randomUUID(), z = { projekt: p.id, version: v };
const haus = crypto.randomUUID(), og = crypto.randomUUID(), bad = crypto.randomUUID(), alt = crypto.randomUUID(), neu = crypto.randomUUID(), putz = crypto.randomUUID();
const bez = (von, von_art, art, nach, nach_art, zustand, rolle) => ({ objekt: 'beziehung', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...z, von, von_art, art, nach, nach_art, zustand, beleg, ...(rolle ? { rolle } : {}) } });
const gibt = (traeger) => ({ objekt: 'angabe', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...z, traeger, traeger_art: 'raum', eigenschaft: 'gibt_es', wort: 'ja', zustand: 'bestand', beleg } });   // den Raum gibt es im Bestand heute
const sag = (traeger, eigenschaft, zahl) => ({ objekt: 'angabe', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...z, traeger, traeger_art: 'raum', eigenschaft, zahl, zustand: 'bestand', beleg } });
let r = await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Nach Raum', gueltig: false } }]);
r = r.concat(await bef([{ objekt: 'gebaeude', art: 'anlegen', objektId: haus, werte: { ...z, name: 'Prüfhaus' } }]));
r = r.concat(await bef([{ objekt: 'geschoss', art: 'anlegen', objektId: og, werte: { ...z, name: '2. OG', ebene: 2 } }, bez(og, 'geschoss', 'gehoert_zu', haus, 'gebaeude', 'bestand')], crypto.randomUUID()));
r = r.concat(await bef([
  { objekt: 'aufbau', art: 'anlegen', objektId: alt, werte: { ...z, name: 'Fliese im Mörtelbett', art: 'bodenbelag', einheit: 'm2' } },
  { objekt: 'aufbau', art: 'anlegen', objektId: neu, werte: { ...z, name: 'Fliese auf Abdichtung, Zementestrich', art: 'bodenbelag', einheit: 'm2' } },
  { objekt: 'aufbau', art: 'anlegen', objektId: putz, werte: { ...z, name: 'Putz, Anstrich', art: 'deckenbekleidung', einheit: 'm2' } }]));
r = r.concat(await bef([{ objekt: 'raum', art: 'anlegen', objektId: bad, werte: { ...z, name: 'Bad' } }, bez(bad, 'raum', 'gehoert_zu', og, 'geschoss', 'bestand'), gibt(bad),
  sag(bad, 'flaeche', 4.8), sag(bad, 'hoehe', 2.6),
  bez(bad, 'raum', 'hat_aufbau', alt, 'aufbau', 'bestand', 'boden'), bez(bad, 'raum', 'hat_aufbau', neu, 'aufbau', 'ziel', 'boden'), bez(bad, 'raum', 'hat_aufbau', putz, 'aufbau', 'bestand', 'decke')], crypto.randomUUID()));
ok(r.every((e) => !e.fehler), 'Prüfhaus mit Bad angelegt: Boden im Bestand und geplant, Decke im Bestand' + (r.find((e) => e.fehler)?.fehler ?? ''));

await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Nach Raum/ }).click();
await a.getByRole('tab', { name: 'Nach Raum', exact: true }).click();
const raum = a.getByRole('region', { name: 'Raum Bad' });
await raum.waitFor();
const zeilen = async () => (await raum.locator('tr.nr-zeile').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').replace(' Schichten …', '').trim());
// 1) geplant: neuer Boden, der bisherige entfällt, die Decke bleibt
await a.getByRole('radio', { name: 'Geplant' }).click(); await a.waitForTimeout(300);
{ const t = await zeilen();
  ok(/2\. OG · 4,8 m² · Höhe 2,6 m/.test(await raum.locator('.nr-kopf').innerText()), 'Kopf des Raums: Geschoss, Fläche, Höhe – ' + (await raum.locator('.nr-kopf').innerText()).replace(/\s+/g, ' '));
  ok(t.length === 5 && /^Boden Herstellen 4,8 m² ?A Fliese auf Abdichtung, Zementestrich$/.test(t[3]) && /^Boden Zurückbauen 4,8 m² ?A Fliese im Mörtelbett$/.test(t[4]) && /^Boden neu 4,8 m² ?A Fliese auf Abdichtung, Zementestrich ?A$/.test(t[0]) && /^Boden, bisher entfällt 4,8 m² ?A Fliese im Mörtelbett ?A$/.test(t[1]) && /^Decke bleibt 4,8 m² ?A Putz, Anstrich ?A$/.test(t[2]), 'Geplant: Boden neu, Boden bisher entfällt, Decke bleibt – mit Menge und Belegstufe; darunter Herstellen und Zurückbauen · ' + t.join(' | ')); }
// 1b) die Sammelzeilen des Raumbuchs kennen den Zustand (Entscheidung 23.12.2026): alter Boden = Abbruch, neuer Boden = neu, Decke = Bestand
{ const rb = (await snap()).bauteil.filter((x) => !x.geloescht && x.werte.version === v && String(x.werte.kennung ?? '').startsWith('raumbuch:')).map((x) => [x.werte.kennung, x.werte.zustand, x.werte.menge]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  ok(JSON.stringify(rb) === JSON.stringify([[`raumbuch:boden:${alt}:abbruch`, 'abbruch', 4.8], [`raumbuch:boden:${neu}`, '', 4.8], [`raumbuch:decke:${putz}:bestand`, 'bestand', 4.8]].sort((a, b) => String(a[0]).localeCompare(String(b[0])))),
    'Raumbuch je Zustand: Boden alt = Abbruch, Boden neu = neu, Decke = Bestand – ' + JSON.stringify(rb.map((x) => [String(x[0]).split(':').filter((y) => y.length < 12).join(':'), x[1], x[2]]))); }
// 1c) Menge und Aufbau der Sammelzeilen tragen den schwächsten Beleg ihrer Räume (Entscheidung 23.12.2026) – bekommt er eine andere Stufe, folgt die Zeile
{ const zeileBoden = async () => (await snap()).bauteil.find((x) => !x.geloescht && x.werte.version === v && x.werte.kennung === `raumbuch:boden:${neu}`);
  const b1 = await zeileBoden(); ok(b1?.beleg?.menge === beleg && b1?.beleg?.aufbau === beleg && !b1?.beleg?.name, 'Raumbuch-Zeile „Boden neu“: Menge und Aufbau zeigen auf den Beleg des Raums');
  const auskunft = crypto.randomUUID(), an = crypto.randomUUID();
  const r3 = await bef([{ objekt: 'beleg', art: 'anlegen', objektId: auskunft, werte: { projekt: p.id, quelle: 'Schätzung am Telefon', methode: 'annahme', stufe: 'D' } },
    { objekt: 'raum', art: 'anlegen', objektId: an, werte: { ...z, name: 'Abstellraum' } }, bez(an, 'raum', 'gehoert_zu', og, 'geschoss', 'bestand')], crypto.randomUUID());
  const r4 = await bef([{ ...gibt(an) }, { objekt: 'angabe', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...z, traeger: an, traeger_art: 'raum', eigenschaft: 'flaeche', zahl: 2, zustand: 'bestand', beleg: auskunft } }, bez(an, 'raum', 'hat_aufbau', neu, 'aufbau', 'ziel', 'boden')], crypto.randomUUID());
  const b2 = await zeileBoden(); ok(![...r3, ...r4].some((e) => e.fehler) && b2?.werte.menge === 6.8 && b2?.beleg?.menge === auskunft && b2?.beleg?.aufbau === beleg, 'ein Raum mit geschätzter Fläche kommt dazu: Die Menge zeigt jetzt D, der Aufbau bleibt ' + ([...r3, ...r4].find((e) => e.fehler)?.fehler ?? ''));
  await bef([{ objekt: 'raum', art: 'loeschen', objektId: an }]);
  const b3 = await zeileBoden(); ok(b3?.werte.menge === 4.8 && b3?.beleg?.menge === beleg, 'der Raum ist wieder weg: Menge und Beleg wie vorher'); }
// 2) Bestand heute: nur was da ist
await a.getByRole('radio', { name: 'Bestand heute' }).click(); await a.waitForTimeout(300);
{ const t = await zeilen(); ok(t.length === 2 && /^Boden .*Fliese im Mörtelbett/.test(t[0]) && !/neu|entfällt/.test(t.join(' ')), 'Bestand heute: der alte Boden und die Decke · ' + t.join(' | ')); }
await a.getByRole('radio', { name: 'Geplant' }).click(); await a.waitForTimeout(300);
// 3) Klick auf eine Flächenzeile: rechts die Karte des Raums mit der Eigenschaftskarte des Bodens
await raum.getByRole('button', { name: 'Boden', exact: true }).click(); await a.waitForTimeout(400);
{ const ek = a.locator('.platz-rechts .eigenschaftskarte'); ok(await ek.count() === 1 && /Boden/.test(await ek.textContent()) && /Prüfablauf/.test(await ek.textContent()), 'Klick auf „Boden“: Eigenschaftskarte mit Quelle rechts'); }
// 4) „Hinzufügen“: ein Suchfeld für alles – ein Waschtisch aus den Positionen ist Technik am Raum (Kostengruppe 412), gehört als Beziehung
//    mit Beleg zum Raum und bringt seine Position als Aufbau mit
await a.locator('.menueleiste').getByRole('button', { name: 'Hinzufügen', exact: true }).click();
{ const f = a.getByRole('dialog', { name: 'Hinzufügen · Bad' });
  await f.getByLabel('Was kommt dazu?').fill('Waschtisch');
  await f.getByRole('button', { name: /Waschtisch komplett, Vorwand, WT 60, Spiegel 60/ }).first().click();
  ok(/Technik am Raum/.test(await f.innerText()) && await f.getByRole('radio', { name: 'Geplant · neu' }).getAttribute('aria-checked') === 'true', 'Treffer aus den Positionen: Gruppe „Technik am Raum“, Zustand „Geplant · neu“');
  await f.getByLabel('Menge').fill('1');
  await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(1500);
  const o = await snap(), b = o.bauteil.find((x) => /^Waschtisch komplett/.test(x.werte.name)), bz = o.beziehung.filter((x) => !x.geloescht && x.werte.von === b?.id && x.werte.nach === bad);
  const auf = o.aufbau.find((x) => x.id === b?.werte.aufbau);
  ok(b && b.werte.raum === bad && b.herkunft?.raum === 'aussage' && bz.length === 1 && bz[0].werte.art === 'gehoert_zu', 'Waschtisch angelegt: „gehört zum Raum“ steht als Beziehung mit Beleg, das Feld ist daraus errechnet');
  ok(auf && /412\.07\.001/.test(String(auf.werte.teile)) && b.werte.menge === 1 && b.werte.einheit === 'stk', 'sein Aufbau trägt die Position aus der Positionsdatenbank; Menge 1 Stück');
  const t = await zeilen();
  ok(t.some((x) => /^Waschtisch komplett.* neu 1 St ?A/.test(x)) && /Technik am Raum/i.test(await raum.innerText()) && b.werte.art === 'sanitaer', 'der Waschtisch steht im Raum unter „Technik am Raum“ (Bauteilart Sanitär): neu, 1 St, Belegstufe · ' + t.join(' | '));
  ok(/Waschtisch komplett/.test(await a.locator('.platz-rechts').innerText()), 'rechts steht die Karte des Bauteils'); }
// 4a) dieselbe Position als Leistung ohne Bauteil (Entscheidung 23.12.2026): hängt an einer Maßnahme, der Raum ist dabei
{ const mass = crypto.randomUUID(); const rm = await bef([{ objekt: 'massnahme', art: 'anlegen', objektId: mass, werte: { ...z, name: 'Badsanierung', raeume: bad } }]); await a.waitForTimeout(600);
  await a.locator('.menueleiste').getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  const f = a.getByRole('dialog', { name: 'Hinzufügen · Bad' });
  await f.getByLabel('Was kommt dazu?').fill('Waschtisch');
  await f.getByRole('button', { name: /Waschtisch komplett, Vorwand, WT 60, Spiegel 60/ }).first().click();
  await f.getByRole('radio', { name: 'Leistung (ohne Bauteil)' }).click();
  await f.getByRole('button', { name: /^Maßnahme: / }).click(); await a.getByRole('option', { name: 'Badsanierung' }).click();
  await f.getByLabel('Menge').fill('2');
  await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(1500);
  const o = await snap(), l = o.leistung?.find((x) => !x.geloescht && x.werte.massnahme === mass), auf = o.aufbau.find((x) => x.id === l?.werte.aufbau);
  ok(!rm[0].fehler && l && l.werte.raum === bad && l.werte.menge === 2 && l.herkunft?.massnahme === 'aussage' && auf && /412\.07\.001/.test(String(auf.werte.teile)),
    '„Hinzufügen“ als Leistung: hängt an der Maßnahme, kennt den Raum, Menge 2, ihre Position als Aufbau – alles aus Aussagen errechnet');
  ok(!o.bauteil.some((x) => !x.geloescht && x.werte.aufbau === auf?.id), 'dabei entsteht kein Bauteil');
  // … und aus „Maßnahmen“ (24.12.2026): dasselbe Suchfenster, die Maßnahme steht fest, der Raum ist wählbar
  await a.getByRole('tab', { name: 'Maßnahmen', exact: true }).click(); const bereich = a.getByRole('region', { name: /Badsanierung/ }); await bereich.waitFor();
  await bereich.getByRole('button', { name: 'Badsanierung', exact: true }).click(); await a.locator('.menueleiste').getByRole('button', { name: 'Leistung', exact: true }).click();
  const f2 = a.getByRole('dialog', { name: 'Leistung · Badsanierung' }); await f2.waitFor();
  await f2.getByLabel('Was ist zu tun?').fill('Schlitz'); const erste = f2.locator('.bk-vorlage').filter({ hasText: '349.02.001' }).first(); await erste.waitFor(); const was = (await erste.innerText()).replace(/\s+/g, ' ');
  await a.screenshot({ path: '/tmp/pruef/leistung-suche.png' });
  await erste.click(); await f2.getByLabel(/^Menge/).fill('5'); await f2.getByRole('button', { name: /^Raum: / }).click(); await a.getByRole('option', { name: 'Bad', exact: true }).click();
  ok(await f2.getByText('Eintragen als').count() === 0, 'aus der Maßnahme: keine Frage, ob es eine Leistung ist');
  await f2.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(1500);
  const o2 = await snap(), l2 = o2.leistung?.filter((x) => !x.geloescht && x.werte.massnahme === mass && x.id !== l?.id) ?? [], auf2 = o2.aufbau.find((x) => x.id === l2[0]?.werte.aufbau);
  ok(l2.length === 1 && l2[0].werte.menge === 5 && l2[0].werte.raum === bad && /\[\["\d/.test(String(auf2?.werte.teile)) && /Schlitz/i.test(await bereich.innerText()), 'Leistung aus der Suche: mit Position, Menge 5 und Raum an der Maßnahme · ' + was);
  await a.getByRole('tab', { name: 'Nach Raum', exact: true }).click(); await raum.waitFor(); }
// 4b) „Wie ein anderer Raum …“: ein zweites Bad bekommt Boden, Decke und den Waschtisch des ersten – als eigene Aussagen
{ const bad2 = crypto.randomUUID();
  const r2 = await bef([{ objekt: 'raum', art: 'anlegen', objektId: bad2, werte: { ...z, name: 'Bad 2' } }, bez(bad2, 'raum', 'gehoert_zu', og, 'geschoss', 'bestand'), sag(bad2, 'flaeche', 3.9)], crypto.randomUUID());
  ok(r2.every((e) => !e.fehler), 'zweites Bad angelegt');
  const zwei = a.getByRole('region', { name: 'Raum Bad 2' }); await zwei.waitFor();
  await zwei.getByRole('button', { name: 'Bad 2', exact: true }).click();
  await a.locator('.menueleiste').getByRole('button', { name: 'Wie ein anderer Raum …' }).click();
  const f = a.getByRole('dialog', { name: /wie ein anderer Raum/ });
  await f.locator('button', { hasText: 'Raum wählen …' }).click(); await a.getByRole('option', { name: /^Bad – / }).click();
  ok(/Böden, Decken, 1 Stückteil/.test(await f.innerText()), 'Vorschau: Böden, Decken, 1 Stückteil – ' + (await f.innerText()).replace(/\s+/g, ' ').slice(0, 200));
  await f.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(1500);
  const t = (await zwei.locator('tr.nr-zeile').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
  ok(t.length === 4 && /^Boden Herstellen 3,9 m²/.test(t[3]) && /^Boden neu 3,9 m² ?A Fliese auf Abdichtung, Zementestrich ?A$/.test(t[0]) && /^Decke /.test(t[1]) && /^Waschtisch komplett.* neu 1 St/.test(t[2]), 'Bad 2 wie Bad: neuer Boden, Decke, Waschtisch · ' + t.join(' | '));
  const o = await snap(); ok(o.bauteil.filter((x) => !x.geloescht && /^Waschtisch komplett/.test(x.werte.name)).length === 2, 'der Waschtisch ist ein eigenes Bauteil im zweiten Bad'); }
// 5) im Bestand gibt es den neuen Waschtisch nicht
await a.getByRole('radio', { name: 'Bestand heute' }).click(); await a.waitForTimeout(300);
ok(!(await zeilen()).some((x) => /Waschtisch/.test(x)), 'Bestand heute: ohne den neuen Waschtisch');
await a.getByRole('radio', { name: 'Geplant' }).click();
await a.screenshot({ path: 'nachraum.png' });
// 6) Ansicht „Vergleich“: was sich von „Bestand heute“ zu „Geplant“ ändert – der alte Boden entfällt; neu sind Böden, Decke und die Waschtische
await a.getByRole('tab', { name: 'Vergleich', exact: true }).click(); await a.waitForTimeout(600);
{ const t = (await a.locator('.nachraum tr.nr-zeile').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()), kopf = await a.locator('.vg-kopf').innerText();
  ok(/Bestand heute/.test(kopf) && /Geplanter Zustand/.test(kopf) && await a.getByRole('radio', { name: 'Geplant' }).getAttribute('aria-checked') === 'true', 'Vergleich: von „Bestand heute“ zu „Geplant“, die Zustandswahl steht darüber');
  ok(t.length === 6 && /^Boden 2\. OG · Bad 4,8 m² ?A Fliese im Mörtelbett ?A$/.test(t[0]) && t.filter((x) => /^Waschtisch komplett/.test(x)).length === 2 && t.filter((x) => /^Boden .*Fliese auf Abdichtung/.test(x)).length === 2 && t.some((x) => /^Decke 2\. OG · Bad 2 3,9 m²/.test(x)),
    'entfällt: der alte Boden im Bad; neu: zwei Böden, die Decke im Bad 2, zwei Waschtische · ' + t.join(' | '));
  await a.locator('.nachraum').getByRole('button', { name: 'Boden', exact: true }).first().click(); await a.waitForTimeout(400);
  ok(/Bad/.test(await a.locator('.platz-rechts .karte-kopf, .platz-rechts h2, .platz-rechts h3').first().innerText()), 'Klick auf den Boden: rechts die Karte des Raums');
  await a.locator('.nachraum').getByRole('button', { name: /^Waschtisch komplett/ }).first().click(); await a.waitForTimeout(400);
  ok(/Waschtisch komplett/.test(await a.locator('.platz-rechts').innerText()), 'Klick auf den Waschtisch: rechts die Karte des Bauteils');
  await a.getByRole('radio', { name: 'Wie gebaut' }).click(); await a.waitForTimeout(300);
  ok(/davor gibt es nichts zu vergleichen/.test(await a.locator('.nachraum').innerText()), '„Wie gebaut“: nichts zu vergleichen');
  await a.getByRole('radio', { name: 'Geplant' }).click();
  await a.screenshot({ path: 'vergleich.png' }); }
// 7) „Schichten …“ (Entscheidung 24.12.2026): Im Bad 2 liegt schon heute, was geplant ist – alles bleibt; „erneuern“ an einer Schicht nimmt mit, was davor liegt
await a.getByRole('tab', { name: 'Nach Raum', exact: true }).click(); await a.waitForTimeout(500);
{ const o = await snap(), r = o.raum.find((x) => !x.geloescht && x.werte.name === 'Bad 2'), z = o.beziehung.find((x) => !x.geloescht && x.werte.von === r.id && x.werte.rolle === 'boden' && x.werte.zustand === 'ziel');
  const { id: _i, ...w } = z.werte;
  // sein Aufbau bekommt Schichten: Abdichtung, Estrich, Fliesen
  await a.request.post(B + '/api/befehle', { data: { befehle: alsGesagt([['Abdichtung: Bitumenbahn', 0.4], ['Estrich: Zementestrich 50 mm', 5], ['Belag: Bodenfliese 60/60', 1]].map(([material, dicke], i) => ({ gesehen: 0, objekt: 'aufbau_schicht', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: w.projekt, version: w.version, aufbau: w.nach, reihe: i + 1, material, dicke, teile: JSON.stringify([['012.01.001.01001', 1]]) } })), beleg, 'bestand').map((x) => ({ id: crypto.randomUUID(), ...x })) } });
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'beziehung', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...w, zustand: 'bestand' } },
    { id: crypto.randomUUID(), gesehen: 0, objekt: 'angabe', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: w.projekt, version: w.version, traeger: r.id, traeger_art: 'raum', eigenschaft: 'gibt_es', wort: 'ja', zustand: 'bestand', beleg: w.beleg } }] } }); await a.waitForTimeout(900);
  const bad2 = a.getByRole('region', { name: 'Raum Bad 2' }); await bad2.getByRole('button', { name: 'Schichten: Boden' }).click();
  const d = a.getByRole('dialog', { name: /Boden, Schicht für Schicht/ }), zeilen2 = async () => (await d.locator('tbody tr').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()), gewaehlt = () => d.locator('[role=radio][aria-checked=true]').allInnerTexts();
  await d.locator('tbody tr').first().waitFor(); const vorher = await gewaehlt();
  ok(vorher.length > 1 && vorher.every((x) => x === 'bleibt'), 'Schicht für Schicht: gleich geplant, alles bleibt · ' + (await zeilen2()).join(' | '));
  await a.screenshot({ path: 'schichten.png' });
  await d.getByRole('radio', { name: 'erneuern' }).first().click(); const nachher = await gewaehlt();
  ok(nachher.filter((x) => x === 'erneuern').length >= 1 && (await d.innerText()).includes('erneuern'), 'erneuern: die Schicht und was davor liegt · ' + nachher.join(', '));
  await a.screenshot({ path: 'schichten2.png' });
  await d.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(1200);
  const t = (await bad2.innerText()).replace(/\s+/g, ' '), g = (await snap()).angabe.filter((x) => !x.geloescht && x.werte.traeger === r.id && String(x.werte.eigenschaft).startsWith('schicht_boden:'));
  ok(g.length === 1 && g[0].werte.wort === 'erneuern' && g[0].werte.zustand === 'ziel' && /Zurückbauen 3,9 m²/.test(t) && /Herstellen 3,9 m²/.test(t), 'gesagt als Aussage am Raum, Rückbau und Herstellen folgen · ' + t.slice(-220)); }
ok(!(await a.getByText(/Nicht gespeichert/).count()) && fehler.length === 0, 'nichts abgelehnt, keine Fehler in der Seite' + (fehler.length ? ': ' + fehler[0] : ''));
await br.close();
