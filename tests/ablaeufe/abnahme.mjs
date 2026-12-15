// Abnahme vor Ort (Post & Vorgänge, wie bisher): Neu … → Abnahme, Angaben, Mängel (auch aus dem Bautagebuch), Erklärung,
// Unterschreiben (zeichnen, „nicht anwesend“), Inhalt fest nach der Unterschrift der Auftragnehmer:in (Sperre in der Datenbank),
// Abschließen, Ausdruck mit Unterschriften, Nachtrag – läuft nach f2.mjs und bautagebuch.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const hol = async (o, id) => ((await S())[o] ?? []).find((x) => x.id === id);
const befehl = (objekt, id, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art: 'aendern', objektId: id, werte }] } });
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(800);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neu …' }).click();
const n = a.getByRole('dialog', { name: 'Neu anlegen' }); await n.getByRole('radio', { name: /^Abnahme Vor Ort/ }).click(); await n.waitFor({ state: 'detached' });
let d = a.getByRole('dialog', { name: /Abnahme – Angaben/ }); await d.waitFor();
let ab = ((await S()).abnahme ?? []).find((x) => !x.geloescht);
ok(!!ab && /^\d{4}-\d{2}-\d{2}$/.test(ab.werte.abnahme_am) && ab.werte.abgenommen === true && ab.werte.gw_jahre === '4', 'Neu → Abnahme: heute, abgenommen, 4 Jahre (VOB/B)');
// Firma wie aus der Auswahl (Muster Rohbau – hat offene Mängel im Bautagebuch), Arbeiten getippt
const firma = (await S()).kontakt.find((k) => /Muster Rohbau/.test(k.werte.name ?? k.werte.firma ?? ''));
await befehl('abnahme', ab.id, { firma: firma.id }); await a.waitForTimeout(500);
d = a.getByRole('dialog', { name: /Abnahme · Muster Rohbau.* – Angaben/ }); await d.waitFor();
await d.getByLabel('Arbeiten').fill('Rohbauarbeiten'); await d.getByLabel('Arbeiten').blur(); await a.waitForTimeout(400);
await d.getByRole('button', { name: /Weiter/ }).click();
d = a.getByRole('dialog', { name: /Abnahme · Muster Rohbau.* – Mängel/ }); await d.waitFor();
const neu = d.getByPlaceholder(/Mangel – Art und Ort/); await neu.fill('Putz im Treppenhaus gerissen'); await neu.press('Control+Enter'); await a.waitForTimeout(500);
const ueb = d.getByRole('button', { name: /Offene Mängel der Firma aus dem Bautagebuch übernehmen/ });
ok(await ueb.count() === 1, 'offene Mängel der Firma aus dem Bautagebuch angeboten');
await ueb.click(); await a.waitForTimeout(600);
let M = ((await S()).abnahme_mangel ?? []).filter((m) => !m.geloescht && m.werte.abnahme === ab.id);
ok(M.length >= 2 && M.some((m) => m.werte.eintrag), `Mängel: eingetippt und übernommen (${M.length})`);
await d.getByRole('button', { name: /Weiter/ }).click();
d = a.getByRole('dialog', { name: /– Erklärung/ }); await d.waitFor();
ok(/Gewährleistungsfrist – Beginn/.test(await d.innerText()) && /Mängelliste enthalten/.test(await d.innerText()), 'Erklärung: Gewährleistung, Mängelliste automatisch');
await d.getByRole('button', { name: /Weiter/ }).click();
d = a.getByRole('dialog', { name: /– Unterschreiben/ }); await d.waitFor();
const abschliessen = d.getByRole('button', { name: /Abschließen & ablegen/ });
ok(await abschliessen.isDisabled(), 'Abschließen erst, wenn alle unterschrieben haben oder nicht anwesend sind');
// Auftraggeber:in nicht anwesend, Auftragnehmer:in zeichnet am Gerät
await d.locator('.abnahme-unterschrift').nth(0).getByRole('checkbox', { name: /nicht anwesend/ }).check(); await a.waitForTimeout(400);
const zeichnen = async (i, name) => {
  await d.locator('.abnahme-unterschrift').nth(i).getByRole('button', { name: /hier unterschreiben/ }).click();
  const u = a.getByRole('dialog', { name: 'Unterschreiben', exact: true }); await u.waitFor();
  if (name) await u.getByLabel(/^Name/).fill(name);
  const c = await u.locator('canvas').boundingBox();
  await a.mouse.move(c.x + 30, c.y + c.height * 0.6); await a.mouse.down(); for (let k = 1; k <= 12; k++) await a.mouse.move(c.x + 30 + k * 18, c.y + c.height * (0.6 - 0.15 * Math.sin(k))); await a.mouse.up();
  await u.getByRole('button', { name: 'Unterschrift übernehmen' }).click(); await u.waitFor({ state: 'detached' }); await a.waitForTimeout(600);
};
await zeichnen(1, 'Max Maurer');
ab = await hol('abnahme', ab.id);
ok(/^[0-9a-f-]{36}$/.test(ab.werte.unterschrift_an ?? '') && ab.werte.name_an === 'Max Maurer' && ab.werte.inhalt_fest === true, 'Auftragnehmer:in unterschrieben – Inhalt ist fest');
// Sperre in der Datenbank: Inhalt und Mängel lassen sich nicht mehr ändern
const r1 = await befehl('abnahme', ab.id, { arbeiten: 'geändert' });
const r2 = await befehl('abnahme_mangel', M[0].id, { text: 'geändert' });
ok((await hol('abnahme', ab.id)).werte.arbeiten === 'Rohbauarbeiten' && (await hol('abnahme_mangel', M[0].id)).werte.text !== 'geändert' && /gesperrt|Nachtrag/i.test(`${await r1.text()} ${await r2.text()}`), 'gesperrt: Inhalt und Mängel bleiben (Datenbank lehnt ab)');
const nameAn = (await hol('abnahme', ab.id)).werte.name_an;
const r3 = await befehl('abnahme', ab.id, { name_an: 'Jemand anderes', unterschrift_an: null });
ok((await hol('abnahme', ab.id)).werte.name_an === nameAn && /gesperrt|Nachtrag/i.test(await r3.text()), 'gesperrt: eine gesetzte Unterschrift bleibt, wie sie ist');
await zeichnen(2, null);   // Architekt:in (ich)
ok(await abschliessen.isEnabled(), 'alle da → Abschließen geht');
await abschliessen.click(); await a.waitForTimeout(1200);
ab = await hol('abnahme', ab.id);
ok(!!ab.werte.abgeschlossen && /^[0-9a-f]{64}$/.test(ab.werte.pruefsumme ?? ''), `abgeschlossen am ${ab.werte.abgeschlossen}, mit Prüfsumme`);
// Folgen wie bisher: Mängel als To-do mit der Frist (wenn eine gesetzt ist), Erinnerung drei Monate vor Ende der Gewährleistung
{ const auf = ((await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.aufgabe ?? []).filter((x) => !x.geloescht && x.werte.projekt === ab.werte.projekt);
  ok(auf.some((x) => /^Gewährleistung .*endet am .* – Mängel vorher rügen$/.test(x.werte.titel) && x.werte.faellig > new Date().toLocaleDateString('sv')), 'Folgen: Erinnerung vor Ende der Gewährleistung als To-do');
  ok(!ab.werte.frist || auf.some((x) => /^Mängel aus der Abnahme beseitigen/.test(x.werte.titel) && x.werte.faellig === ab.werte.frist), 'Folgen: Mängel als To-do mit der Frist'); }
// Ausdruck: Niederschrift mit Erklärung, Mängeln und den Unterschriften
await d.getByRole('button', { name: 'Vorschau als PDF' }).click(); await a.waitForTimeout(1200);
const blatt = await a.evaluate(() => { const w = document.querySelector('.druck-blatt-wurzel').shadowRoot; return { text: w.querySelector('.seite').innerText, bilder: w.querySelectorAll('.unterschriften img').length }; });
ok(/Abnahmeniederschrift/.test(blatt.text) && /Die Leistungen werden abgenommen/.test(blatt.text) && /Putz im Treppenhaus/.test(blatt.text) && /nicht anwesend/.test(blatt.text) && blatt.bilder === 4,   // Niederschrift und Mängelliste je zweimal unterschrieben
  `Ausdruck: Erklärung, Mängel, zwei Unterschriften, „nicht anwesend“ (${blatt.bilder} Bilder)`);
const pdf = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'post.abnahme', objekt: ab.id } });
ok(pdf.ok() && (await pdf.body()).length > 3000, 'PDF am Server (mit den Unterschriften)');
await a.getByRole('dialog', { name: /Druckvorschau/ }).getByRole('button', { name: 'Schließen' }).click();
await d.getByRole('button', { name: /Fertig|Weiter/ }).last().click(); await a.waitForTimeout(400);
// Nachtrag aus der Karte
const karte = a.locator('.platz-rechts');
// in der Karte: die Mängel (wie im Ablauf, mit Fotos) und der Satz zur Mängelliste (15.12.2026)
ok(await karte.locator('.abnahme-maengel').count() === 1 && await karte.locator('.abnahme-maengel input, .abnahme-maengel textarea').count() >= 1, 'Karte: Mängel nach den Teilnehmer:innen');
await karte.getByRole('button', { name: 'Nachtrag …' }).click(); await a.waitForTimeout(800);
const nt = (await S()).abnahme.find((x) => x.werte.nachtrag_zu === ab.id);
ok(!!nt && nt.werte.firma === firma.id && nt.werte.vorbehalt === true && !nt.werte.inhalt_fest, 'Nachtrag: eigene Abnahme mit Bezug, Angaben übernommen');
// im Verlauf (wie bisher): die Abnahme und ihr Nachtrag, „Abnahmen“ als Auswahl (erst das Fenster des Nachtrags schließen)
while (await a.getByRole('dialog').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
await a.getByText('Verlauf', { exact: true }).first().click(); await a.waitForTimeout(800);
await a.getByRole('radio', { name: /^Abnahmen/ }).click(); await a.waitForTimeout(300);
const verlauf = await a.locator('.post-verlauf').innerText();
ok(/Abnahme \(Nachtrag\)/.test(verlauf) && /abgeschlossen/.test(verlauf), 'Verlauf: Abnahme und Nachtrag');
ok(!fehler.length, 'keine JavaScript-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
