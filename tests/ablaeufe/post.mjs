// Post & Vorgänge: „Neu …“ wie bisher – Vorgang festhalten (Datum, „von mir“), Anordnung mit dem Satz der VOB/B (Projekt eingesetzt), als Schreiben drucken;
// Mängelrüge vor Abnahme mit Frist, Kündigungsandrohung und den offenen Mängeln der Firma aus dem Bautagebuch – läuft nach f2.mjs und bautagebuch.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).count() === 1, 'Kachel Post & Vorgänge');
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(800);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
const neu = async (titel) => { await leiste.getByRole('button', { name: 'Neu …' }).click(); const d = a.getByRole('dialog', { name: 'Neu anlegen' }); await d.waitFor();
  await d.getByRole('radio', { name: new RegExp(titel) }).click(); await d.waitFor({ state: 'detached' }); await a.waitForTimeout(800); };
ok(await leiste.getByRole('button', { name: 'Vorgang', exact: true }).count() === 0, 'statt „+ Vorgang“ wie bisher „Neu …“');
await neu('Vorgang festhalten');
let v = (await S()).postvorgang.find((x) => !x.geloescht);
const k = a.locator('.platz-rechts');
ok(await k.getByLabel('Betreff').count() === 1, 'der neue Vorgang steht gleich in seiner Karte');
await k.getByLabel('Betreff').fill('Schalung Decke über EG nachbessern'); await k.getByLabel('Betreff').blur(); await a.waitForTimeout(400);
v = (await S()).postvorgang.find((x) => x.id === v.id);
ok(v && v.werte.art === 'gespraech' && /^\d{4}-\d{2}-\d{2}$/.test(v.werte.datum ?? '') && v.werte.von, 'neu: Gesprächsnotiz von heute, von mir');
// Art Anordnung: der Satz der VOB/B lässt sich einsetzen
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'postvorgang', art: 'aendern', objektId: v.id, werte: { art: 'anordnung', text: 'Die Schalung ist bis Freitag nachzubessern.' } }] } });
await a.waitForTimeout(800);
await k.getByRole('button', { name: /Satz zur Art einsetzen/ }).click(); await a.waitForTimeout(500);
v = (await S()).postvorgang.find((x) => x.id === v.id);
ok(/§ 4 Abs\. 1 Nr\. 3 VOB\/B/.test(v.werte.einleitung ?? '') && /Musterprojekt/.test(v.werte.einleitung) && !/\{projekt\}/.test(v.werte.einleitung) && /^Sehr geehrte/.test(v.werte.einleitung), 'Satz der Anordnung mit Anrede und Projekt eingesetzt');
await k.getByRole('button', { name: /Drucken \/ PDF/ }).click();
const p = a.getByRole('dialog', { name: /Druckvorschau/ }); await p.waitFor();
const html = await a.evaluate(() => document.querySelector('.druck-blatt-wurzel')?.shadowRoot?.innerHTML ?? '');
ok(/Anordnung/.test(html) && /§ 4 Abs\. 1 Nr\. 3/.test(html) && /bis Freitag/.test(html), 'Schreiben an die Firma: Art, Satz der VOB/B, Text');
await p.getByRole('button', { name: 'Schließen' }).click();
// Mängelrüge vor Abnahme
await neu('Mängelrüge vor Abnahme');
const r4 = (await S()).postvorgang.find((x) => !x.geloescht && x.werte.art === 'ruege4');
const in14 = new Date(Date.now() + 14 * 864e5).toLocaleDateString('sv');
ok(r4 && r4.werte.frist === in14 && /§ 4 Abs\. 7/.test(r4.werte.einleitung) && /Kündigung|entziehen/.test(r4.werte.einleitung), 'Rüge: Frist in zwei Wochen, Satz mit Kündigungsandrohung');
const firma = (await S()).bericht_eintrag.find((e) => !e.geloescht && e.werte.art === 'mangel' && e.werte.firma && !e.werte.erledigt);
ok(!!firma, 'im Bautagebuch ein offener Mangel mit Firma');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'postvorgang', art: 'aendern', objektId: r4.id, werte: { firma: firma.werte.firma } }] } });
await a.waitForTimeout(800);
await k.getByRole('button', { name: /Offene Mängel der Firma aus dem Bautagebuch übernehmen/ }).click(); await a.waitForTimeout(500);
ok(((await S()).postvorgang.find((x) => x.id === r4.id).werte.text ?? '').includes(firma.werte.text), 'offene Mängel der Firma in den Sachverhalt übernommen');
// wie bisher: die Rüge merkt sich die Mängel (Fotos als Anlage) und trägt ihre Frist auf Knopfdruck bei den Mängeln ein
{ const r = (await S()).postvorgang.find((x) => x.id === r4.id);
  ok(String(r.werte.maengel ?? '').split(',').includes(firma.id), 'Rüge merkt sich die übernommenen Mängel');
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'postvorgang', art: 'aendern', objektId: r4.id, werte: { frist: '2027-01-15' } }] } }); await a.waitForTimeout(800);
  await k.getByRole('button', { name: /Frist bei .* im Bautagebuch eintragen/ }).click(); await a.waitForTimeout(500);
  ok(((await S()).bericht_eintrag ?? []).find((x) => x.id === firma.id)?.werte.frist === '2027-01-15' && await k.getByRole('button', { name: /Frist bei .* im Bautagebuch eintragen/ }).count() === 0, 'Frist der Rüge bei den Mängeln eingetragen'); }
// wie bisher „Mängel (Liste ergänzbar)“: eine neue nummerierte Zeile im Sachverhalt → auf Knopfdruck ins heutige Bautagebuch
{ const r = (await S()).postvorgang.find((x) => x.id === r4.id);
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'postvorgang', art: 'aendern', objektId: r4.id, werte: { text: `${r.werte.text}\n9. Fliesen im Bad gesprungen` } }] } }); await a.waitForTimeout(800);
  await k.getByRole('button', { name: /Neuen Mangel ins heutige Bautagebuch/ }).click(); await a.waitForTimeout(600);
  const s2 = await S(), neu = (s2.bericht_eintrag ?? []).find((x) => !x.geloescht && x.werte.text === 'Fliesen im Bad gesprungen');
  ok(!!neu && neu.werte.firma === r.werte.firma && neu.werte.frist === '2027-01-15' && String(s2.postvorgang.find((x) => x.id === r4.id).werte.maengel).includes(neu.id)
    && (s2.tagesbericht ?? []).find((b) => b.id === neu.werte.bericht)?.werte.datum === new Date().toLocaleDateString('sv'), 'neuer Mangel der Rüge im heutigen Bautagebuch, mit Firma und Frist, von der Rüge gemerkt'); }
await k.getByRole('checkbox', { name: /Kündigungsandrohung/ }).uncheck().catch(async () => { await k.getByLabel(/Kündigungsandrohung/).click(); }); await a.waitForTimeout(400);
ok(await k.getByRole('button', { name: /Satz zur Art einsetzen/ }).count() === 1, 'ohne Kündigungsandrohung: neuer Satz zum Einsetzen');
// Verlauf: Vorgänge und Rügen (und gesendete Nachrichten) in einer Liste, nach Art, als CSV
await a.locator('.platz-links').getByText('Verlauf', { exact: true }).click(); await a.waitForTimeout(800);
const vl = a.locator('.post-verlauf');
ok(await vl.locator('tbody tr:not([aria-hidden])').count() >= 2, `Verlauf: ${await vl.locator('tbody tr:not([aria-hidden])').count()} Einträge`);
await vl.getByRole('radio', { name: /^Rügen/ }).click(); await a.waitForTimeout(300);
ok(await vl.locator('tbody tr:not([aria-hidden])').count() === 1 && /Mängelrüge/.test(await vl.locator('tbody').innerText()), 'nur Rügen: die Mängelrüge');
// Entwürfe (wie bisher „Briefe“): Schreiben an die Firma, die noch nicht rausgingen – Anordnung und Rüge; per Mail im Postausgang: kein Entwurf mehr
await vl.getByRole('radio', { name: /^Entwürfe/ }).click(); await a.waitForTimeout(300);
ok(await vl.locator('tbody tr:not([aria-hidden])').count() === 2 && /Entwurf/.test(await vl.locator('tbody').innerText()), 'Entwürfe: Anordnung und Rüge, noch nicht verschickt');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'nachricht', art: 'anlegen', objektId: crypto.randomUUID(), werte: { an: 'firma@example.org', betreff: 'Mängelrüge', text: 'siehe Anhang', art: 'mitteilung', stand: 'wartet', projekt: r4.werte.projekt, quelle: `postvorgang|${r4.id}` } }] } });
await a.waitForTimeout(800);
ok(await vl.locator('tbody tr:not([aria-hidden])').count() === 1, 'per Mail im Postausgang: die Rüge ist kein Entwurf mehr');
await vl.getByRole('radio', { name: /^Rügen/ }).click(); await a.waitForTimeout(300);
ok(/im Postausgang/.test(await vl.locator('tbody').innerText()), 'Stand der Rüge: im Postausgang');
const [dl] = await Promise.all([a.waitForEvent('download'), leiste.getByRole('button', { name: 'Export CSV' }).click()]);
ok(/Verlauf .*\.csv$/.test(dl.suggestedFilename()), 'Export als CSV: ' + dl.suggestedFilename());
await vl.locator('tbody tr:not([aria-hidden])').first().click(); await a.waitForTimeout(400);
ok(await a.locator('.platz-rechts').getByLabel('Betreff').count() === 1, 'Klick auf einen Vorgang zeigt seine Karte');
// Schriftverkehr (Wunsch 05.12.2026): die Mail zum Vorgang mit Stand, Klick öffnet sie im Fenster
{ const sv = a.locator('.platz-rechts .vg-schrift');
  ok(await sv.count() === 1 && /Mängelrüge/.test(await sv.innerText()) && /firma@example\.org/.test(await sv.innerText()), 'Karte des Vorgangs: Schriftverkehr mit der Mail');
  await sv.getByRole('button', { name: /Mängelrüge/ }).click(); await a.waitForTimeout(400);
  ok(await a.getByRole('dialog', { name: /^Mail · Mängelrüge/ }).count() === 1, 'Klick öffnet die Mail im Fenster');
  await a.getByRole('dialog').getByRole('button', { name: 'OK' }).click(); await a.waitForTimeout(300);
  // wie bisher: das verschickte Schreiben „Erneut bearbeiten …“ – derselbe Brief als neuer Entwurf, das verschickte bleibt
  const vor = ((await S()).postvorgang ?? []).filter((x) => !x.geloescht);
  await sv.getByRole('button', { name: /Erneut bearbeiten/ }).click(); await a.waitForTimeout(700);
  const nach = ((await S()).postvorgang ?? []).filter((x) => !x.geloescht), neu = nach.find((x) => !vor.some((y) => y.id === x.id));
  const alt = vor.find((x) => /Mängelrüge/.test(String(x.werte.art ?? '') + String(x.werte.betreff ?? '')) || x.werte.art === neu?.werte.art);
  ok(!!neu && neu.werte.betreff === alt?.werte.betreff && neu.werte.art === alt?.werte.art && !neu.werte.pdf && neu.werte.datum === new Date().toLocaleDateString('sv'), 'Erneut bearbeiten: neuer Entwurf mit Art und Betreff, heutiges Datum, ohne PDF');
  if (neu) { await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'postvorgang', art: 'loeschen', objektId: neu.id }] } }); await a.waitForTimeout(400); }
  await a.locator('.platz-links').getByText('Verlauf', { exact: true }).click(); await a.waitForTimeout(600);
  await vl.locator('tbody tr:not([aria-hidden])').first().click(); await a.waitForTimeout(400); }
// nicht angeheftete Details (Fehler 05.12.2026): eine Firma aus der aufgeklappten Auswahl mit der Maus wählen – die Seite bleibt offen
await a.locator('.platz-rechts').getByRole('button', { name: /^Lösen/ }).first().click(); await a.waitForTimeout(400);
{ const r = await a.locator('.schiene.rechts .schiene-senk').boundingBox(); await a.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 3 }); await a.waitForTimeout(400);
  const sw = a.locator('.platz-rechts.schwebend');
  await sw.locator('.feld', { hasText: 'Firma' }).locator('.auswahlliste-knopf').first().click(); await a.waitForTimeout(300);
  const opt = a.locator('.auswahlliste-fenster [role="option"]').nth(1); const ob = await opt.boundingBox();
  await a.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2, { steps: 8 }); await a.waitForTimeout(300);
  const offenNoch = await sw.count(); await opt.click(); await a.waitForTimeout(400);
  ok(offenNoch === 1 && await sw.count() === 1, 'Details nicht angeheftet: Auswahl mit der Maus – die Seite bleibt offen'); }
ok(fehler.length === 0, 'keine Fehler auf der Seite: ' + fehler.join(' | '));
await br.close();
