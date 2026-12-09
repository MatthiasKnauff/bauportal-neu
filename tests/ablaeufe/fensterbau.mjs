// Fensterbau in der Fenster- & Türliste (Entscheidung 06.12.2026, wie Schüco Polyplan): Teilung wählen, Feld anklicken, Öffnungsart,
// Feld teilen, Pfosten ziehen, Sprossen/Paneel – und die Ansicht in der LV-Position. Läuft nach tueren.mjs (Liste mit F01).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Fensterliste', exact: true }).click(); await a.waitForTimeout(400);
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const f01 = () => snap().then((S) => S.tuer.find((x) => !x.geloescht && x.werte.nr === 'F01'));
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'tuer', art: 'aendern', objektId: (await f01()).id, werte: { b: 1230, h: 1480 } }] } });
await a.locator('.platz-mitte tbody tr', { hasText: 'F01' }).first().locator('td').nth(2).click(); await a.waitForTimeout(500);
const fb = a.locator('.platz-rechts .fensterbau'); const ans = a.locator('.platz-rechts .fb-ergebnis');   // Ansicht neben den Angaben (Entscheidung 07.12.2026)
ok(await fb.count() === 1, 'Karte des Fensters: Abschnitt „Ansicht und Teilung“');
// Wunsch 07.12.2026: nur die zur Art passenden Angaben – beim Fenster keine Zarge, kein Türblatt, kein Schloss; Bauart nur Fenster-Bauarten
{ const k = a.locator('.platz-rechts'), lab = async (t) => k.locator('label', { hasText: new RegExp(`^${t}`) }).count();
  ok(await lab('Zarge') === 0 && await lab('Türblatt') === 0 && await lab('Schloss') === 0 && await lab('Flügel') === 0 && await lab('Brüstungshöhe') === 1, 'Fenster: keine Tür-Angaben, aber Brüstungshöhe');
  ok((await fb.getByRole('radiogroup', { name: 'Bauart' }).getByRole('radio').allInnerTexts()).join('|') === 'Fenster / Fenstertür|Schiebefenster', 'Bauart: nur die zum Fenster passenden');
  await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(400);   // Türen stehen in der Türliste (getrennt, 07.12.2026)
  await a.locator('.platz-mitte tbody tr', { hasText: 'T01' }).first().locator('td').nth(2).click(); await a.waitForTimeout(500);
  ok(await lab('Zarge') === 0 && await k.locator('.tuerbau').getByRole('radiogroup', { name: 'Zarge' }).count() === 1 && await lab('Brüstungshöhe') === 0 && await k.locator('.fb-zubehoer').count() === 0 && await fb.getByRole('radiogroup', { name: 'Bauart' }).count() === 0, 'Innentür: Zarge im Türbauer (nicht noch einmal als Feld), Brüstung, Zubehör und Bauart nein');
  await a.getByRole('tab', { name: 'Fensterliste', exact: true }).click(); await a.waitForTimeout(400);
  await a.locator('.platz-mitte tbody tr', { hasText: 'F01' }).first().locator('td').nth(2).click(); await a.waitForTimeout(500); }
await fb.getByRole('button', { name: 'Teilung mit Oberlicht' }).click(); await a.waitForTimeout(400);
let au = JSON.parse((await f01()).werte.aufbau);
ok(au.feld.t === 'h' && au.feld.teile[0].k.art === 'k', 'Vorlage „mit Oberlicht“: Kipp oben, darunter Dreh-Kipp');
ok(await ans.locator('.fb-ansicht .fb-feld').count() === 2 && await ans.locator('.fb-ansicht .fb-pfosten').count() === 1, 'Ansicht: zwei Felder, ein Kämpfer');
// unteres Feld anklicken → Öffnungsart, dann senkrecht teilen
await ans.locator('.fb-ansicht .fb-feld').nth(1).click(); await a.waitForTimeout(200);
ok(/Feld 2/.test(await fb.locator('.fb-feldkarte').innerText()), 'Feld 2 gewählt');
await fb.getByRole('radio', { name: 'Dreh, Band rechts' }).click(); await a.waitForTimeout(300);
await fb.getByRole('button', { name: 'Senkrecht teilen' }).click(); await a.waitForTimeout(300);
au = JSON.parse((await f01()).werte.aufbau);
ok(au.feld.teile[1].k.t === 'v' && au.feld.teile[1].k.teile[0].k.art === 'd_r', 'Feld 2: Dreh rechts, senkrecht geteilt');
await fb.getByRole('button', { name: 'Stulp (ohne Pfosten)' }).count().then(async (n) => { ok(n === 0, 'neben Festverglasung kein Stulp'); });
// Sprossen ins gewählte Feld, Paneel ins neue Feld
await fb.getByRole('radio', { name: 'Kreuz' }).click(); await a.waitForTimeout(300);
await ans.locator('.fb-ansicht .fb-feld').nth(2).click(); await a.waitForTimeout(200); await fb.getByRole('radio', { name: 'Paneel' }).click(); await a.waitForTimeout(300);
au = JSON.parse((await f01()).werte.aufbau);
ok(au.feld.teile[1].k.teile[0].k.sprossen === '1x1' && au.feld.teile[1].k.teile[1].k.fuell === 'paneel', 'Sprossen und Paneel je Feld');
// Kämpfer ziehen: Oberlicht wird höher
const vorher = au.feld.teile[0].g;
await ans.locator('.fb-ansicht .fb-pfosten').first().evaluate((e) => e.scrollIntoView({ block: 'center' })); await a.waitForTimeout(200);
const k = await ans.locator('.fb-ansicht .fb-pfosten').first().boundingBox();
await a.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await a.mouse.down(); await a.mouse.move(k.x + k.width / 2, k.y + k.height / 2 + 30, { steps: 5 }); await a.mouse.up(); await a.waitForTimeout(400);
au = JSON.parse((await f01()).werte.aufbau);
ok(au.feld.teile[0].g > vorher + 50, `Kämpfer gezogen: Oberlicht ${Math.round(vorher)} → ${Math.round(au.feld.teile[0].g)} mm`);
// Zubehör: Zeile der Vorbemerkung dazu (Liste → Zubehör), beim Element wählen
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Fenster- & Türliste', exact: true }).click(); await a.getByRole('menuitem', { name: /Zubehör/ }).click();
{ const z = a.getByRole('dialog', { name: /Zubehör der Liste/ }); await z.waitFor();
  ok(await z.locator('.zb-art').count() === 4, 'Zubehör ab Werk: vier Zeilen');
  await z.getByRole('button', { name: '＋ Insektenschutz' }).click();
  await z.getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(400); }
ok(JSON.parse((await snap()).tuerliste.find((x) => !x.geloescht).werte.zubehoer).some((x) => x.k === 'insekt'), 'Vorbemerkung der Liste gespeichert');
await fb.locator('.fb-zub-zeile', { hasText: 'Fensterbank innen' }).getByRole('radio', { name: 'ja' }).click(); await a.waitForTimeout(300);
await fb.locator('.fb-zub-zeile', { hasText: 'Insektenschutz' }).getByRole('radio', { name: 'ja' }).click(); await a.waitForTimeout(300);
ok(JSON.stringify(JSON.parse((await f01()).werte.zubehoer)) === JSON.stringify({ fbi: 0, insekt: 0 }), 'beim Element gewählt: Fensterbank innen, Insektenschutz');
// ins LV: die Ansicht steht in der Position
await a.locator('.platz-mitte thead th.haken-zelle input').first().check(); await a.waitForTimeout(200);   // nur Angehakte gehen ins LV (09.12.2026)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'In LV übernehmen …' }).click();
const d = a.getByRole('dialog', { name: 'Ins LV übernehmen' }); await d.waitFor();
await d.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(1000);
const S = await snap();
const pos = S.lv_position.filter((x) => !x.geloescht && String(x.werte.skizze ?? '').startsWith('<svg'));
ok(pos.length >= 1 && /Ausführung nach Ansicht/.test(pos[0].werte.langtext), 'LV-Position mit Ansicht und „Ausführung nach Ansicht“');
ok(S.lv_position.some((x) => !x.geloescht && /Fensterbank innen gemäß Vorbemerkung/.test(String(x.werte.kurztext)) && Number(x.werte.menge) === 1.28 && x.werte.einheit === 'm'), 'LV: Fensterbank innen 1,28 m (1230 + 50 mm)');
ok(S.lv_position.some((x) => !x.geloescht && /Rohbaumaße \(Maueröffnung\)/.test(String(x.werte.langtext ?? ''))), 'Rohbaumaße einmal in der Systembeschreibung');
// eigenes Fenster (Entscheidung 07.12.2026): ab 900 px Ansicht links stehend, alle Angaben rechts; Maße der Kette direkt eintippen
{ const id = (await f01()).id; const w = await a.context().newPage(); w.on('pageerror', (e) => fehler.push(e.message)); await w.setViewportSize({ width: 1400, height: 1000 });
  await w.goto(`${B}/?karte=tuer:${id}`); const fb2 = w.locator('.fensterbau'), an2 = w.locator('.fb-ergebnis'); await fb2.waitFor(); await w.waitForTimeout(500);
  ok(await w.locator('.karte-mit-seite').evaluate((e) => getComputedStyle(e).display) === 'grid' && await w.locator('.karte-seite').evaluate((e) => getComputedStyle(e).position) === 'sticky', 'eigenes Fenster: Ansicht links (stehend), Angaben rechts');
  ok(await w.locator('details.feldgruppe[data-gruppe="Ausführung"]').evaluate((e) => !e.open), 'Ausführung anfangs zugeklappt');
  const zahl = an2.locator('text.fb-masszahl', { hasText: /^1\.230/ }); ok(await zahl.count() === 1, 'Breite 1.230 in der Kette anklickbar');
  await zahl.click(); const ein = an2.locator('.fb-masseingabe'); await ein.waitFor(); await ein.fill('1250'); await ein.press('Enter'); await w.waitForTimeout(500);
  ok(Number((await f01()).werte.b) === 1250 && await an2.locator('text.fb-masszahl', { hasText: /^1\.250/ }).count() === 1, 'Breite in der Kette geändert: 1.250');
  // Rückgängig im eigenen Fenster (Wunsch 07.12.2026): Knopf „Zurück“ und Strg+Z
  await w.getByRole('button', { name: 'Zurück', exact: true }).click();   // im Kopf der Karte (08.12.2026: keine eigene Menüleiste mehr) await w.waitForTimeout(500);
  ok(Number((await f01()).werte.b) === 1230, 'eigenes Fenster: „Zurück“ nimmt die Breite zurück');
  await w.locator('.fb-ansicht .fb-feld').first().click(); const vorher = (await f01()).werte.aufbau;
  await fb2.getByRole('radiogroup', { name: 'Öffnungsart' }).locator('[role=radio][aria-checked=false]').first().click(); await w.waitForTimeout(400);
  ok((await f01()).werte.aufbau !== vorher, 'Öffnungsart geändert'); await w.locator('.karte-kopf').first().click(); await w.keyboard.press('Control+z'); await w.waitForTimeout(500);
  ok((await f01()).werte.aufbau === vorher, 'eigenes Fenster: Strg+Z nimmt die Öffnungsart zurück');
  await w.screenshot({ path: '/tmp/pruef/fensterbau-fenster.png' }); await w.close(); }
// gelöstes Detailfenster: unter 900 px stehen Ansicht und Angaben übereinander (Entscheidung 07.12.2026)
await a.getByRole('button', { name: 'Als bewegliches Fenster lösen' }).first().click(); await a.waitForTimeout(600);
{ const sf = a.locator('.schwebefenster .karte-mit-seite'); await sf.waitFor();
  ok(await sf.evaluate((e) => getComputedStyle(e).display) === 'flex', 'gelöstes Detailfenster (unter 900 px): Ansicht über den Angaben');
  const lab = await a.locator('.schwebefenster .karte label').allInnerTexts(); ok(lab.length > 3 && !lab.some((t) => /^(Projekt|Liste)\b/.test(t.trim())), 'keine Wahl von Projekt und Liste in der Karte (es gilt die offene Liste)');
  await a.getByRole('button', { name: 'Wieder rechts andocken' }).first().click(); await a.waitForTimeout(400); }
// abgedocktes eigenes Fenster folgt der Wahl in der Fensterliste (Wunsch 07.12.2026)
{ const f = await f01(), f02 = crypto.randomUUID();
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'tuer', art: 'anlegen', objektId: f02, werte: { projekt: f.werte.projekt, liste: f.werte.liste, nr: 'F02', art: f.werte.art, b: 885, h: 1010 } }] } });
  await a.locator('.platz-mitte tbody tr', { hasText: 'F01' }).first().locator('td').nth(2).click(); await a.waitForTimeout(400);
  const [w] = await Promise.all([a.context().waitForEvent('page'), a.locator('.platz-rechts .karte').getByRole('button', { name: 'In eigenem Fenster öffnen' }).first().click()]);
  w.on('pageerror', (e) => fehler.push('Fenster: ' + e.message)); await w.locator('.fensterbau').waitFor(); await w.waitForTimeout(600);
  ok(/F01/.test(await w.locator('.karte-kopf').innerText()), 'eigenes Fenster zeigt F01');
  await a.locator('.platz-mitte tbody tr', { hasText: 'F02' }).first().locator('td').nth(2).click(); await w.waitForTimeout(800);
  ok(/F02/.test(await w.locator('.karte-kopf').innerText()) && await w.locator('.fb-ergebnis text.fb-masszahl', { hasText: /^885/ }).count() === 1, 'F02 in der Liste gewählt: das eigene Fenster zeigt F02 mit seiner Ansicht');
  await w.close(); }
await a.screenshot({ path: '/tmp/pruef/fensterbau.png' });
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
