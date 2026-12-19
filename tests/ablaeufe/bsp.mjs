// Läuft nach ava.mjs (LV Malerarbeiten mit Angeboten)
import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); };
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const B = 'http://localhost:8000';
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const befehl = (objekt, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art: 'aendern', objektId, werte }] } });
await zu(a, 'Ausschreibung & Abrechnung'); await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click();
await a.locator('.ansicht-kopf .kopf-lv .auswahlliste-knopf').click(); await a.getByRole('listbox', { name: 'Leistungsverzeichnis' }).getByRole('option', { name: /Malerarbeiten/ }).click(); await a.waitForTimeout(300);   // oben das LV wählen: die Liste zeigt seine Angebote
// Klick auf den Namen wählt immer (auch ein zweites Mal) und zeigt die Angaben zum Angebot rechts – dort die Bieter:in änderbar
await a.locator('.lvt-kopf .ps-kopf-bieter', { hasText: 'Kunz' }).first().click(); await a.waitForTimeout(200);
await a.locator('.lvt-kopf .ps-kopf-bieter', { hasText: 'Kunz' }).first().click(); await a.waitForTimeout(300);
ok(await a.locator('.platz-rechts .karte').getByLabel('Bieter:in').count() > 0, 'Bietername zweimal angeklickt: Angebot bleibt rechts, Bieter:in änderbar');
await a.locator('.karte').getByRole('button', { name: 'Angebotsbesprechung anlegen' }).click();
const k = a.locator('.bv-rechts .karte');   // Mock „Protokoll“ (10.12.2026): das Protokoll steht groß neben den Bieter:innen
await k.getByLabel('Vertragsstrafe').waitFor();
ok(/Kunz/.test(await k.getByLabel('Bieter:in / AN').inputValue()), 'Protokoll angelegt, Bieter:in aus den Adressen');
{ const t = await a.locator('.bv').innerText(); ok(/AN: Maler Kunz/.test(t) && /Rang 1/.test(t) && /◐ Entwurf/.test(t) && /An Maler Kunz/.test(t), 'Besprechung & Vergabe: Bieter:innen mit Rang und Stand, Vergabe darunter – ' + t.replace(/\s+/g, ' ').slice(0, 200)); }
{ const kl = await k.getByLabel('Klärungen zum Angebot').inputValue(); ok(/Pos\. 01\.0030 Risse schließen: Bedarfsposition|Ohne Preis/.test(kl), 'Klärungspunkte aus dem Preisspiegel: ' + kl.replace(/\s+/g, ' ').slice(0, 160)); }
ok(await k.getByLabel('Vertragsstrafe').inputValue() === 'keine', 'Vertragsgrundlagen ab Werk');
{ const su = await k.getByLabel('Angebotssumme nach Prüfung').inputValue(); ok(/^€ [\d.]+,\d\d netto zuzüglich MwSt\. \(brutto € [\d.]+,\d\d\)$/.test(su), 'Angebotssumme nach Prüfung wie bisher: ' + su); }
ok(await k.locator('.herkunft-daten').count() >= 5, 'Felder tragen „aus den Daten“');
// eigener Satz im Auswahlfeld (12.12.2026, überall): tippen → beim nächsten Mal in der Auswahl, mit × wieder weg; seit 19.12.2026 auch die üblichen Angaben mit × (Liste erweiter- und löschbar)
{ const bz = k.getByLabel('Bauzeitenplan', { exact: true }), satz = 'liegt als Entwurf vor, endgültig zum Baubeginn';
  await bz.fill(satz); await bz.press('Tab'); await a.waitForTimeout(600);
  const S0 = await (await a.request.get(B + '/api/schnappschuss')).json();
  ok((S0.objekte.feld_eintrag ?? []).some((x) => !x.geloescht && x.werte.text === satz && x.werte.feld === 'besprechung.bauzeitenplan'), 'eigener Satz gemerkt (nur für mich)');
  await bz.fill(''); await bz.press('Tab'); await a.waitForTimeout(400); await bz.focus(); await a.waitForTimeout(300);
  const liste = a.getByRole('listbox', { name: 'Vorschläge für Bauzeitenplan' });
  ok(await liste.getByText(satz).count() === 1 && await liste.getByText('liegt vor', { exact: true }).count() === 1, 'beim nächsten Mal: mein Satz neben den üblichen Angaben');
  ok(await liste.getByRole('button', { name: `„${satz}“ nicht mehr vorschlagen` }).count() === 1 && await liste.getByRole('button', { name: '„liegt vor“ nicht mehr vorschlagen' }).count() === 1, '× am eigenen Satz und an den üblichen Angaben');
  await liste.getByRole('button', { name: `„${satz}“ nicht mehr vorschlagen` }).click(); await a.waitForTimeout(400);
  ok(await a.getByRole('listbox', { name: 'Vorschläge für Bauzeitenplan' }).getByText(satz).count() === 0, '× : der Satz ist weg');
  await bz.press('Escape'); await bz.blur(); }
// Menüleiste wie bisher: Protokoll (mit Drucken) · Papier · Vergabe; eine Bieter:in ohne Protokoll zeigt die drei Wege
{ const ml = a.getByRole('toolbar', { name: 'Menüleiste' }); const t = await ml.innerText();
  ok(['Protokoll', 'Papier', 'Vergabe'].every((g) => t.toUpperCase().includes(g.toUpperCase())) && /Abschließen/.test(t) && /Blanko drucken/.test(t) && /Vergeben|Vergabe aufheben/.test(t), 'Menüleiste: Protokoll (mit Drucken) · Papier · Vergabe – ' + t.replace(/\s+/g, ' ').slice(0, 220));
  const andere = a.locator('.bv-bieter li').filter({ hasNotText: 'Kunz' }).first();
  if (await andere.count()) { await andere.locator('.bv-zeile').click(); await a.waitForTimeout(300);
    ok(await a.locator('.bv-wege').count() === 1 && /Protokoll anlegen/.test(await a.locator('.bv-wege').innerText()), 'Bieter:in ohne Protokoll: drei Wege (Am Bildschirm · Auf Papier · Zurück)');
    ok(/Anlegen/.test(await ml.innerText()), 'Menüleiste: Protokoll anlegen');
    await a.locator('.bv-bieter li', { hasText: 'Kunz' }).locator('.bv-zeile').click(); await a.waitForTimeout(300);
    ok(await k.getByLabel('Vertragsstrafe').count() === 1, 'zurück zu Kunz: Protokoll wieder rechts');
    // die drei Wege auch mit Protokoll (17.12.2026), ohne es zu löschen
    await a.getByRole('button', { name: /Am Bildschirm · Auf Papier/ }).click(); await a.waitForTimeout(300);
    ok(await a.locator('.bv-wege').count() === 1 && /Protokoll öffnen/.test(await a.locator('.bv-wege').innerText()) && await k.getByLabel('Vertragsstrafe').count() === 0, 'mit Protokoll: die drei Wege erreichbar');
    await a.locator('.bv-wege').getByRole('button', { name: 'Protokoll öffnen' }).click(); await a.waitForTimeout(300);
    ok(await k.getByLabel('Vertragsstrafe').count() === 1, 'Protokoll öffnen: wieder das Protokoll'); }
  else ok(false, 'zweite Bieter:in fehlt im Ablauf'); }
await a.screenshot({ path: '/tmp/pruef/bsp-1.png' });
// von Hand: Nachlass; dann ändert sich das Angebot – Hinweis statt Überschreiben
// Wunsch 11.12.2026: übliche Angaben zur Auswahl – das Feld klappt sie beim Hineinklicken auf, tippen bleibt frei
await k.getByLabel('Skonto').click(); await a.waitForTimeout(300);
ok(await a.getByRole('option', { name: /kein Skonto/ }).count() >= 1 || await a.locator('.filter-vorschlaege li', { hasText: 'kein Skonto' }).count() >= 1, 'Skonto: übliche Angaben stehen zur Auswahl');
await a.locator('.filter-vorschlaege li', { hasText: '2 % bei Zahlung innerhalb von 14 Tagen' }).click(); await a.waitForTimeout(300);
ok(await k.getByLabel('Skonto').inputValue() === '2 % bei Zahlung innerhalb von 14 Tagen', 'Auswahl übernimmt die Angabe');
await k.getByLabel('Nachlass').fill('5 % (verhandelt)'); await k.getByLabel('Nachlass').press('Tab'); await a.waitForTimeout(300);
const s = await snap(); const ang = s.angebot.find((x) => !x.geloescht && x.id === s.besprechung[0].werte.angebot); const lv = s.lv.find((x) => x.id === ang.werte.lv);
await befehl('angebot', ang.id, { nachlass: 4 }); await befehl('lv', lv.id, { bindefrist: '2027-01-15' });
await a.locator('.bsp-hinweis').waitFor({ timeout: 10000 });
ok(/Nachlass.*4 %/.test(await a.locator('.bsp-hinweis').innerText()), 'Hinweis: Nachlass von Hand geändert, in den Daten jetzt 4 %');
ok(/Gültigkeit/.test(await a.locator('.bsp-zeile').first().innerText()), 'Gültigkeit folgt den Daten (Aktualisieren)');
await a.locator('.bsp-zeile').first().getByRole('button', { name: 'Aktualisieren' }).click(); await a.waitForTimeout(300);
ok(await k.getByLabel('Gültigkeit').inputValue() === 'ja, gebunden bis 15.01.2027', 'Gültigkeit aktualisiert');
await a.locator('.bsp-hinweis').getByRole('button', { name: 'Behalten' }).click(); await a.waitForTimeout(300);
ok(await a.locator('.bsp-hinweis').count() === 0 && await k.getByLabel('Nachlass').inputValue() === '5 % (verhandelt)', 'Behalten: eigene Angabe bleibt, kein Hinweis mehr');
ok(await a.getByRole('button', { name: /Drucken/ }).count() >= 1, 'Drucken / PDF an der Karte');
// Abschließen: Angaben aus dem Gespräch gehen (mit Haken) in Adressen und LV – ein Rückgängig für alles
await k.getByLabel('Rechtsform / Sitz').fill('GmbH, Sitz Essen, HRB 4711'); await k.getByLabel('Rechtsform / Sitz').press('Tab');
await k.getByLabel('Mitarbeiter:innen', { exact: true }).fill('14'); await k.getByLabel('Mitarbeiter:innen', { exact: true }).press('Tab'); await a.waitForTimeout(300);
// ohne Reiter (12.12.2026): Formular zuerst, Papier in der Menüleiste, Rückweg als Leiste über dem Formular (Variante B)
{ const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
  ok(await a.locator('.karte-reiter', { hasText: 'Auf Papier' }).count() === 0, 'Karte: keine Reiter Am Bildschirm/Auf Papier/Zurück');
  ok(await leiste.getByRole('button', { name: 'Einlesen …' }).count() === 1 && await leiste.getByRole('button', { name: 'Drucken', exact: true }).count() === 1
    && await leiste.getByRole('button', { name: 'Digital' }).count() === 0 && await leiste.getByRole('button', { name: 'PDF' }).count() === 0, 'Menüleiste: Drucken (statt Digital und PDF), Einlesen');
  ok(/\d+ Angaben aus dem Gespräch gehen beim Abschließen zurück/.test(await a.locator('.bsp-rueck').innerText()), 'Leiste: Angaben gehen zurück in die Plattform – ' + await a.locator('.bsp-rueck').innerText());
  await a.locator('.bsp-rueck').getByRole('button', { name: 'Ansehen …' }).click(); }
const da = a.getByRole('dialog', { name: 'Angebotsbesprechung abschließen' }); await da.waitFor();
const dt = await da.innerText();
ok(/Sitz \/ Registergericht/.test(dt) && /Handelsregister/.test(dt) && /HRB 4711/.test(dt) && /Mitarbeiter:innen/.test(dt), 'Abschließen: Firmenangaben fürs Adressbuch – ' + dt.replace(/\s+/g, ' ').slice(0, 200));
await da.getByRole('checkbox').nth(1).uncheck();
await da.getByRole('button', { name: 'Abschließen' }).click(); await a.waitForTimeout(400);
ok(/Abgeschlossen/.test(await a.locator('.bsp-abgleich').innerText()), 'abgeschlossen');
{ const s2 = await snap(); const an = s2.angebot.find((x) => x.id === s2.besprechung[0].werte.angebot); const kt = s2.kontakt.find((x) => x.id === an.werte.bieter);
  ok(kt.werte.hrb === 'HRB 4711' && kt.werte.mitarbeiter === 14 && kt.werte.rechtsform !== 'X', 'in den Adressen: HRB und Mitarbeiter:innen – ' + JSON.stringify([kt.werte.rechtsform, kt.werte.sitz, kt.werte.hrb, kt.werte.mitarbeiter])); }
// Bauvertrag: an der Karte des beauftragten Angebots, aus Auftrag und Protokoll
await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click();
if (!(await a.locator('.lvt-kopf .ps-kopf-bieter.gewaehlt', { hasText: 'Kunz' }).count())) await a.locator('.lvt-kopf .ps-kopf-bieter', { hasText: 'Kunz' }).first().click();
await a.locator('.karte').getByRole('button', { name: 'Bauvertrag anlegen' }).click();
const v = a.locator('.bv-rechts .karte');   // Mock 10.12.2026: der Vertrag groß neben den Aufträgen
await v.getByLabel('§ 2 Vertragsbestandteile').waitFor();
const best = await v.getByLabel('§ 2 Vertragsbestandteile').inputValue();
ok(/2\. das Protokoll der Angebotsbesprechung vom/.test(best) && /VOB\/B/.test(best), 'Bauvertrag: Bestandteile mit Protokoll und VOB/B');
const verg = await v.getByLabel('§ 3 Vergütung').inputValue(); ok(/Vorläufige Auftragssumme: [\d.]+,\d\d €/.test(verg), 'Vergütung mit der Auftragssumme: ' + verg.slice(-90));
ok(/Kunz/.test(await v.getByRole('textbox', { name: /^Auftragnehmer:in/ }).inputValue()), 'Auftragnehmer:in aus den Adressen');
// wie bisher: Art der Auftraggeber:in als Knöpfe – Privatperson baut die Texte nach BGB neu auf (mit Hinweis), Ort/Datum vorausgefüllt
ok(/\d\d\.\d\d\.\d{4}/.test(await v.getByLabel('Ort, Datum (Auftraggeber:in)').inputValue()), 'Ort, Datum vorausgefüllt');
await v.locator('.bv-art').getByRole('radio', { name: 'Privatperson' }).click(); await a.waitForTimeout(400);
ok(/650a/.test(await v.getByLabel('§ 2 Vertragsbestandteile').inputValue()) && /BGB/.test(await v.locator('.bv-art').innerText()), 'Privatperson: Texte nach BGB neu, Hinweis darunter');
await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
ok(/VOB\/B/.test(await v.getByLabel('§ 2 Vertragsbestandteile').inputValue()), 'Rückgängig: wieder VOB/B');
const zl = await a.locator('.bv-bieter li').allInnerTexts(); ok(zl.length === 1 && /Kunz/.test(zl[0]) && /Malerarbeiten/.test(zl[0]) && /angelegt/.test(zl[0]), 'links unter den Aufträgen gelistet: ' + zl.join(' | ').replace(/\s+/g, ' '));
await a.screenshot({ path: '/tmp/pruef/bauvertraege.png' });
// Auftragsschreiben: derselbe Vertrag als Brief – Anrede mit Gegenstand, Abschnitte ohne §
await v.getByRole('button', { name: /Drucken \/ PDF – Auftragsschreiben/ }).click();
const ds = a.getByRole('dialog', { name: /Auftragsschreiben/ }); await ds.waitFor(); await a.waitForTimeout(400);
const bs = await ds.locator('.druck-blatt-wurzel').evaluate((el) => el.shadowRoot?.textContent ?? '');
ok(/Sehr geehrte Damen und Herren/.test(bs) && /den Auftrag über: \S/.test(bs), 'Auftragsschreiben: Anrede mit dem Gegenstand');
ok(/Vergütung/.test(bs) && !/§ 3/.test(bs) && /Mit freundlichen Grüßen/.test(bs), 'Auftragsschreiben: Abschnitte ohne §, mit Gruß');
await ds.getByRole('button', { name: 'Schließen' }).click().catch(() => ds.getByRole('button', { name: 'Abbrechen' }).click());
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
