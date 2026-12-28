// Honorar (wie bisher): je Projekt die Aufträge; neu: Stufe Anfrage, nach HOAI, Zone III, alle Leistungsphasen; anrechenbare Kosten →
// Grundhonorar aus der Honorartafel, Phasen abwählen, erbracht eintragen, Nebenkosten, Hinweis beim Aufwand; Stufen mit „Weiter ›“.
// Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Honorar$/ }) }).count() === 1, 'Kachel „Honorar“');
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Honorar$/ }) }).click(); await a.waitForTimeout(800);
ok(await a.locator('.ho-uebersicht').count() === 0, 'Honorar beginnt wie bisher mit den Aufträgen');
await a.getByRole('tab', { name: 'Aufträge', exact: true }).click(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Anfrage', exact: true }).click(); await a.waitForTimeout(500);
const neu = a.getByRole('dialog', { name: 'Anfrage anlegen' }); await neu.waitFor();
ok(await neu.getByLabel('Anfrage von').count() === 1 && await neu.getByLabel('Bindefrist').count() === 0 && await neu.getByLabel('Vertrag vom').count() === 0, 'Anlegen: Grundlagen und Anfrage – die späteren Stufen erst danach');
await neu.getByRole('textbox', { name: /^Bezeichnung/ }).first().fill('Neubau EFH LPh 1–9'); await neu.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(600);
const karte = a.locator('.ho-mitte');   // wie bisher: der Auftrag groß in der Mitte (15.12.2026)
let au = (await S()).honorar_auftrag?.find((x) => x.werte.name === 'Neubau EFH LPh 1–9');
ok(au && au.werte.status === 'anfrage' && au.werte.art === 'hoai' && au.werte.zone === '3' && au.werte.nk_p === 5, 'neu: Anfrage, nach HOAI, Zone III, Nebenkosten 5 %');
// wie bisher: ohne eigenen Wert ist die Auftraggeber:in die Bauherr:in des Projekts („vom Projekt“, 17.12.2026)
{ const O = await S(), k = O.kontakt.find((x) => !x.geloescht && x.werte.name), pr = au?.werte.projekt;
  if (pr && k) {
    await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt', art: 'aendern', objektId: pr, werte: { bauherrschaft: k.id } }] } }); await a.waitForTimeout(900);
    const feld = karte.locator('.feld[data-geerbt]', { hasText: 'Auftraggeber:in' }).first();
    const t = await feld.innerText().catch(() => '');
    ok(!au.werte.auftraggeber && t.includes(String(k.werte.name)) && /vom Projekt/.test(t), `Auftraggeber:in ohne eigenen Wert = Bauherr:in des Projekts (${t.replace(/\s+/g, ' ').slice(0, 80)})`);
  } else ok(false, 'Auftraggeber:in vom Projekt: Projekt oder Kontakt fehlt im Test'); }
// wie bisher „✎ Projektdaten“ am Auftrag (17.12.2026): öffnet die Projektdaten im Fenster
await karte.getByRole('button', { name: 'Projektdaten', exact: true }).click(); await a.waitForTimeout(500);
ok(await a.getByText('Projektdaten', { exact: true }).count() >= 1 && await a.locator('.schwebefenster, [role=dialog]').filter({ hasText: 'Bauherr' }).count() >= 1, '„Projektdaten“ am Auftrag öffnet die Projektdaten');
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
// wie bisher: die Berechnung steht im Schritt Angebot (in der Anfrage nur die Grunddaten)
ok(await karte.getByLabel('Anrechenbare Kosten (€ netto)').count() === 0, 'Anfrage: nur die Grunddaten, noch keine Berechnung');
await karte.locator('.abfolge.pfeile button', { hasText: 'Angebot' }).click(); await a.waitForTimeout(400);
const kosten = karte.getByLabel('Anrechenbare Kosten (€ netto)'); await kosten.fill('500000'); await kosten.press('Tab'); await a.waitForTimeout(500);

const r = karte;
ok(/Grundhonorar 62\.900,00 €/.test(await r.innerText()), 'Grundhonorar aus der Honorartafel (500.000 €, Zone III, Basis): 62.900 €');
ok(/Leistungsphasen \(100 %\)\s*62\.900,00 €/.test(await r.innerText()), 'alle Phasen: 100 %');
await r.getByRole('checkbox', { name: /LPh 9/ }).uncheck(); await a.waitForTimeout(400);
ok(/Leistungsphasen \(98 %\)\s*61\.642,00 €/.test(await r.innerText()), 'ohne LPh 9: 98 % = 61.642 €');
ok(/Nebenkosten 5 %\s*3\.082,10 €/.test(await r.innerText()) && /Honorar netto\s*64\.724,10 €/.test(await r.innerText()), 'Nebenkosten 5 % und netto');
const e1 = r.getByLabel('erbracht Grundlagenermittlung'); await e1.fill('100'); await e1.press('Tab'); await a.waitForTimeout(400);
ok(/erbracht \(für Abschläge\)\s*1\.258,00 €/.test(await r.innerText()), 'LPh 1 erbracht 100 % → 1.258 €');
// Honorarangebot als PDF
await karte.getByRole('button', { name: 'Angebot (PDF) …' }).click();
{ const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor({ timeout: 20000 }); await a.waitForTimeout(1500);
  ok(await dv.getByText('Honorarangebot: Neubau EFH LPh 1–9').count() >= 1 && await dv.getByText('64.724,10 €').count() >= 1 && await dv.getByText(/LPh 9/).count() === 0, 'Honorarangebot: Phasen ohne LPh 9, netto 64.724,10 €');
  await a.screenshot({ path: '/tmp/pruef/honorar-angebot.png' });
  await dv.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click(); await a.waitForTimeout(300); }
// Versionen (wie bisher, eigene je Auftrag): speichern, weiterrechnen, zweite speichern, PDF und Laden der ersten
await r.getByRole('button', { name: '＋ Jetzigen Stand speichern' }).click(); await a.waitForTimeout(500);
await r.getByRole('checkbox', { name: /LPh 8/ }).uncheck(); await a.waitForTimeout(400);
await r.getByLabel('Name der neuen Version').fill('ohne Bauleitung'); await r.getByRole('button', { name: '＋ Jetzigen Stand speichern' }).click(); await a.waitForTimeout(500);
{ const vs = (await S()).honorar_version.filter((v) => !v.geloescht).map((v) => `${v.werte.name}: ${v.werte.netto}`).sort();
  ok(vs.length === 2 && vs[0] === 'Angebot 1: 64724.1' && /^ohne Bauleitung: \d/.test(vs[1]), 'zwei Versionen mit ihrem netto: ' + vs.join(' · ')); }
const v1 = r.locator('.ho-vl tr').nth(1); ok(await v1.locator('input').inputValue() === 'Angebot 1', 'neueste oben, „Angebot 1“ darunter');
await v1.getByRole('button', { name: 'PDF' }).click();
{ const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor({ timeout: 20000 }); await a.waitForTimeout(1500);
  ok(await dv.getByText('64.724,10 €').count() >= 1 && await dv.getByText(/LPh 8/).count() >= 1, 'PDF der Version „Angebot 1“ mit ihrem Stand (LPh 8 dabei)');
  await dv.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click(); await a.waitForTimeout(300); }
await v1.getByRole('button', { name: 'Laden' }).click(); await a.waitForTimeout(600);
ok(/Honorar netto\s*64\.724,10 €/.test(await r.innerText()) && (await S()).honorar_version.filter((v) => !v.geloescht).length === 3, '„Laden“: Stand von „Angebot 1“ zurück, der vorige als Version gesichert');
// Versionen je Projekt (wie bisher umstellbar): eine Version hält alle Aufträge des Projekts, die je Auftrag bleiben erhalten
await r.getByRole('radio', { name: 'je Projekt' }).click(); await a.waitForTimeout(500);
ok((await S()).honorar_projekt?.find((x) => !x.geloescht)?.werte.versionen === 'projekt' && /3 Versionen je Auftrag/.test(await r.innerText()) && await r.locator('.ho-vl tr').count() === 0, 'je Projekt: eigene Liste, die drei je Auftrag bleiben (Hinweis)');
await r.getByRole('button', { name: '＋ Jetzigen Stand speichern' }).click(); await a.waitForTimeout(500);
{ const o = await S(), n = o.honorar_auftrag.filter((x) => !x.geloescht && x.werte.projekt === au.werte.projekt).length, g = o.honorar_version.filter((v) => !v.geloescht && v.werte.gruppe);
  ok(n >= 1 && g.length === n && new Set(g.map((v) => v.werte.gruppe)).size === 1 && g.every((v) => v.werte.name === 'Angebot 1'), `Version je Projekt: eine Zeile je Auftrag (${n}), eine Gruppe`); }
ok(await r.locator('.ho-vl tr').count() === 1 && await r.locator('.ho-vl tr').first().getByRole('button', { name: 'PDF' }).isEnabled(), 'je Projekt: eine Version, PDF dieses Auftrags');
await r.getByRole('radio', { name: 'je Auftrag' }).click(); await a.waitForTimeout(500);
ok(await r.locator('.ho-vl tr').count() === 3 && /1 Version je Projekt/.test(await r.innerText()), 'zurück je Auftrag: wieder die drei, Hinweis auf die je Projekt');
// Stufen: Weiter › setzt die nächste und das Datum
await karte.locator('.abfolge.pfeile button', { hasText: 'Anfrage' }).click(); await a.waitForTimeout(300);
await karte.getByRole('button', { name: 'Angebot erstellen ›' }).click(); await a.waitForTimeout(400);
await karte.getByRole('button', { name: 'Auftrag erhalten ›' }).click(); await a.waitForTimeout(400);
au = (await S()).honorar_auftrag.find((x) => x.werte.name === 'Neubau EFH LPh 1–9');
ok(au.werte.status === 'beauftragt' && /^\d{4}-\d{2}-\d{2}$/.test(String(au.werte.auftrag_datum)), 'Weiter ›: beauftragt, mit Datum');
ok((await S()).honorar_version.filter((v) => !v.geloescht && v.werte.gilt === true).length === 1, '„Auftrag erhalten“: die neueste Version gilt');
// Schritte wie bisher: unter der Stufenleiste nur der gezeigte Schritt; ein Klick auf eine Stufe zeigt sie, ohne die Stufe zu ändern
ok(await karte.locator('.ho-schritt').count() === 1 && /Auftrag/.test(await karte.locator('.ho-schritt h3').innerText()) && await karte.locator('.ho-schritt').getByLabel('beauftragt am').count() === 1, 'Schritt Auftrag mit seinen Angaben');
await karte.locator('.abfolge').getByRole('button', { name: /Angebot/ }).click(); await a.waitForTimeout(300);
ok(await karte.locator('.ho-schritt').getByLabel('Bindefrist').count() === 1 && /Versionen: \d/.test(await karte.locator('.ho-schritt').innerText()) && await karte.locator('.ho-schritt').getByRole('button', { name: 'Angebot (PDF) …' }).count() === 1, 'Schritt Angebot: Bindefrist, Versionen, Angebot als PDF');
await karte.locator('.ho-schritt').scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/honorar-schritt.png' });
ok((await S()).honorar_auftrag.find((x) => x.werte.name === 'Neubau EFH LPh 1–9').werte.status === 'beauftragt' && /erledigt/.test(await karte.locator('.ho-schritt h3').innerText()), 'Stufe bleibt beauftragt, Angebot „erledigt“');
await karte.locator('.abfolge').getByRole('button', { name: /Auftrag/ }).click(); await a.waitForTimeout(300);
// Rückgängig
await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(400);
ok((await S()).honorar_auftrag.find((x) => x.werte.name === 'Neubau EFH LPh 1–9').werte.status === 'angebot', 'Rückgängig: wieder Angebot');
await a.screenshot({ path: '/tmp/pruef/honorar.png' });
// rechts wie bisher die Vorschau: das Honorarangebot als Blatt
await a.waitForTimeout(1500);
ok(await a.locator('.platz-rechts .druck-eingebettet').getByText(/Honorar/).count() >= 1 && await a.getByRole('dialog', { name: /Druckvorschau/ }).count() === 0, 'rechts das Angebot als PDF-Vorschau, ohne Fenster');
await a.screenshot({ path: '/tmp/pruef/honorar-pdfreiter.png' });
// Rechnungen (§ 15): Abschlag aus dem Leistungsstand, Stellen vergibt die Nummer, der nächste Abschlag zieht den ersten ab
await karte.getByRole('button', { name: 'Auftrag erhalten ›' }).click(); await a.waitForTimeout(400);
await karte.getByRole('button', { name: 'Vertrag (PDF) …' }).click();
{ const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor({ timeout: 20000 }); await a.waitForTimeout(1500);
  ok(await dv.getByText(/§ 1\s+Gegenstand des Vertrags/).count() === 1 && await dv.getByText(/§ 3\s+Honorar/).count() === 1 && await dv.getByText('LPh 8 Objektüberwachung').count() === 1 && await dv.getByText(/§§ 650p ff\. BGB und die HOAI 2021/).count() >= 1, 'Architektenvertrag: Gegenstand, Leistungsphasen, Honorar, weitere Vereinbarungen');
  await a.screenshot({ path: '/tmp/pruef/honorar-vertrag.png' });
  await dv.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click(); await a.waitForTimeout(300); }
// Verbraucher:in, Vertrag im Fernabsatz: Widerrufsbelehrung nach dem gesetzlichen Muster
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'honorar_auftrag', art: 'aendern', objektId: (await S()).honorar_auftrag[0].id, werte: { vertrag_verbraucher: true, vertrag_ort: 'fern', vertrag_vorzeitig: true } }] } });
await a.waitForTimeout(500);
await karte.getByRole('button', { name: 'Widerrufsbelehrung (PDF) …' }).click();
{ const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor({ timeout: 20000 }); await a.waitForTimeout(1500);
  ok(await dv.getByText('Sie haben das Recht, binnen vierzehn Tagen ohne Angabe von Gründen diesen Vertrag zu widerrufen.').count() === 1 && await dv.getByText('Muster-Widerrufsformular').count() >= 1
    && await dv.getByText(/Verlangen des vorzeitigen Beginns/).count() === 1, 'Widerrufsbelehrung (Muster), Formular, Empfangsbestätigung, vorzeitiger Beginn');
  await dv.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click(); await a.waitForTimeout(300); }
// wie bisher: der Vertrag per Mail hat die Widerrufsbelehrung als zweite Anlage (Verbraucher:in im Fernabsatz)
await karte.getByRole('button', { name: 'Vertrag (PDF) …' }).click();
{ const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor({ timeout: 20000 }); await a.waitForTimeout(800);
  await dv.getByRole('button', { name: 'Per Mail senden …' }).click();
  const m = a.getByRole('dialog', { name: /per Mail senden/ }); await m.waitFor(); const t = await m.innerText();
  ok(/Architektenvertrag.*\.pdf/.test(t) && /Widerruf.*\.pdf/i.test(t), 'Vertrag per Mail: Widerrufsbelehrung als Anlage dabei');
  await m.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
  const ja = a.getByRole('dialog').getByRole('button', { name: /Verwerfen|Ja/ }); if (await ja.count()) { await ja.first().click(); await a.waitForTimeout(300); }
  const dv2 = a.getByRole('dialog', { name: /Druckvorschau/ }); if (await dv2.count()) await dv2.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click(); await a.waitForTimeout(300); }
// wie bisher: die Rechnungen stehen im Schritt Abrechnung
await karte.locator('.abfolge.pfeile button', { hasText: 'Abrechnung' }).click(); await a.waitForTimeout(300);
await karte.getByRole('button', { name: 'Abschlag anlegen' }).click(); await a.waitForTimeout(600);
let re = (await S()).honorar_rechnung ?? [];
ok(re.length === 1 && re[0].werte.titel === '1. Abschlagsrechnung' && re[0].werte.status === 'entwurf' && re[0].werte.betrag === 1320.9, `1. Abschlag als Entwurf: 1.258 € + 5 % Nebenkosten = 1.320,90 € (${re[0]?.werte.betrag})`);
await karte.getByRole('button', { name: 'Abschlag anlegen' }).click(); await a.waitForTimeout(400);
ok((await S()).honorar_rechnung.length === 1, 'nur ein Entwurf je Auftrag');
await a.getByRole('tab', { name: 'Rechnungen', exact: true }).click(); await a.waitForTimeout(700);
await a.locator('.platz-mitte tbody tr', { hasText: '1. Abschlagsrechnung' }).click(); await a.waitForTimeout(400);
const rk = a.locator('.platz-rechts .karte').first();
await rk.getByRole('button', { name: 'Stellen' }).click(); await a.waitForTimeout(500);
re = (await S()).honorar_rechnung;
ok(re[0].werte.status === 'gestellt' && re[0].werte.nr === `${new Date().getFullYear()}-001`, 'Stellen: Nummer ' + re[0].werte.nr);
await rk.getByRole('button', { name: 'PDF …' }).click();
const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor({ timeout: 20000 }); await a.waitForTimeout(1500);
ok(await dv.getByText('1. Abschlagsrechnung Nr.').count() >= 1 && await dv.getByText(/^Erläuterung zur 1\. Abschlagsrechnung/).count() === 1 && await dv.getByText('Leistungsstand').count() >= 1, 'PDF: Rechnung und Erläuterung (Blatt 2 mit Leistungsstand)');
// Leistungszeitraum (§ 14 UStG, 16.12.2026): erste Rechnung – ab dem Auftragsdatum („beauftragt am“) bis zum Rechnungsdatum
{ const heute = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
  ok(await dv.getByText('Leistungszeitraum').count() >= 1 && await dv.getByText(new RegExp(`– ${heute.replace(/\./g, '\\.')}`)).count() >= 1, 'PDF: Leistungszeitraum bis zum Rechnungsdatum unter dem Rechnungsbetrag'); }
await a.screenshot({ path: '/tmp/pruef/honorar-rechnung.png' });
await dv.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click(); await a.waitForTimeout(300);
// LPh 2 halb erbracht → 2. Abschlag zieht den ersten ab
await a.getByRole('tab', { name: 'Aufträge', exact: true }).click(); await a.waitForTimeout(700);
{ const ne = a.locator('.ho-links-auftrag', { hasText: 'Neubau EFH' }); if (await ne.count()) await ne.click(); await a.waitForTimeout(400); }
{ const H = (await S()).honorar_auftrag.filter((x) => !x.geloescht), ne = H.find((y) => /Neubau EFH/.test(y.werte.name));
  ok(await a.locator('.ho-links-auftrag.gewaehlt', { hasText: 'Neubau EFH' }).count() === 1 && await a.locator('.ho-links-auftrag').count() === H.filter((x) => x.werte.projekt === ne?.werte.projekt).length, 'links: alle Aufträge des Projekts untereinander, der gewählte markiert (17.12.2026)'); }
const e2 = karte.getByLabel('erbracht Vorplanung'); await e2.fill('50'); await e2.press('Tab'); await a.waitForTimeout(400);
await karte.getByRole('button', { name: 'Abschlag anlegen' }).click(); await a.waitForTimeout(600);
const r2 = (await S()).honorar_rechnung.find((x) => x.werte.titel === '2. Abschlagsrechnung');
ok(r2 && r2.werte.betrag === 2311.58, `2. Abschlag: kumuliert 3.632,48 € − 1.320,90 € = 2.311,58 € (${r2?.werte.betrag})`);
// Fachplaner über uns: freigegebene Rechnung mit 10 % Zuschlag geht in die nächste Rechnung; beim Stellen steht, in welcher
const auId = (await S()).honorar_auftrag[0].id, fp = crypto.randomUUID(), fr = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'honorar_fremd', art: 'anlegen', objektId: fp, werte: { projekt: au.werte.projekt, auftrag: auId, leistung: 'Tragwerksplanung', beauftragt: 'buero', weiter: 'zuschlag', zuschlag_p: 10, auftrag_netto: 800 } },
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'honorar_fremd_re', art: 'anlegen', objektId: fr, werte: { projekt: au.werte.projekt, fremd: fp, nr: 'T-1', datum: '2026-12-01', netto: 1000, status: 'freigegeben', weiter: true } }] } });
await a.waitForTimeout(600);
await a.locator('.ho-mitte .abfolge.pfeile button', { hasText: 'Abrechnung' }).click(); await a.waitForTimeout(300);
{ const zf = a.locator('.ho-mitte .ho-fremd-liste tbody tr', { hasText: 'Tragwerksplanung' }).first(), t = await zf.innerText().catch(() => '');
  ok(/über uns/.test(t) && /800,00 €/.test(t) && /1\.000,00 €/.test(t) && await zf.locator('.fehler-text').count() === 1 && /noch nicht weiterberechnet/.test(t), 'am Auftrag (wie bisher Tabelle): Fachplaner, Rechnungen über dem Auftrag rot ' + t.replace(/\s+/g, ' '));
  await zf.click(); await a.waitForTimeout(300);
  ok(await a.locator('.ho-mitte .ho-fremd-auf').getByLabel('Zuschlag (%)').count() === 1 && /Rechnung T-1/.test(await a.locator('.ho-mitte .ho-fremd-auf').innerText()), 'aufgeklappt: Angaben zum Ändern und die Rechnungen');
  // ＋ Rechnung gleich am Auftrag (17.12.2026): neue Fachplaner-Rechnung, aufgeklappt zum Ausfüllen – kein Sprung in eine andere Ansicht
  const vor = (await S()).honorar_fremd_re.filter((x) => !x.geloescht && x.werte.fremd === fp).length;
  await a.locator('.ho-mitte .ho-fremd-auf').getByRole('button', { name: '＋ Rechnung' }).click(); await a.waitForTimeout(500);
  const fr2 = (await S()).honorar_fremd_re.filter((x) => !x.geloescht && x.werte.fremd === fp);
  ok(fr2.length === vor + 1 && await a.locator('.ho-mitte .ho-fremd-auf').getByLabel('Rechnungsnummer').count() === 1 && await a.locator('.ho-mitte .abfolge.pfeile').count() === 1, '＋ Rechnung am Auftrag: neue Fachplaner-Rechnung aufgeklappt, man bleibt im Auftrag');
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'honorar_fremd_re', art: 'loeschen', objektId: fr2.find((x) => x.id !== fr).id }] } }); await a.waitForTimeout(400);
  await zf.click(); await a.waitForTimeout(200); }
await a.getByRole('tab', { name: 'Rechnungen', exact: true }).click(); await a.waitForTimeout(700);
await a.locator('.platz-mitte tbody tr', { hasText: '2. Abschlagsrechnung' }).click(); await a.waitForTimeout(400);
await rk.getByRole('button', { name: 'Neu rechnen' }).click(); await a.waitForTimeout(400);
ok((await S()).honorar_rechnung.find((x) => x.werte.titel === '2. Abschlagsrechnung').werte.betrag === 2311.58 + 1100, 'Neu rechnen: + Fachplaner 1.000 € + 10 % = 1.100 €');
await rk.getByRole('button', { name: 'Stellen' }).click(); await a.waitForTimeout(500);
ok((await S()).honorar_fremd_re.find((x) => x.id === fr).werte.re === r2.id, 'Stellen: Fachplaner-Rechnung ist in der 2. Abschlagsrechnung weiterberechnet');
// Honorar überschlagen (ohne Projekt) und in ein Projekt übernehmen
await a.getByRole('tab', { name: 'Honorar überschlagen', exact: true }).click(); await a.waitForTimeout(700);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Überschlag/ }).first().click();
{ const d = a.getByRole('dialog', { name: 'Überschlag anlegen' }); await d.waitFor(); await d.getByRole('textbox', { name: /^Wofür/ }).first().fill('Anbau Garage');
  await d.getByLabel('Anrechenbare Kosten (€ netto)').fill('100000'); await d.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(600); }
const uk = a.locator('.platz-rechts .karte').first();
ok(/Grundhonorar 15\.005,00 €/.test(await uk.locator('.ho-rechnung').innerText()), 'Überschlag: 100.000 €, Zone III → 15.005 €');
await uk.getByRole('button', { name: '＋ Neue Akquise daraus' }).click(); await a.waitForTimeout(600);
{ const s = await S(), aq = (s.akquise ?? []).find((x) => x.werte.name === 'Anbau Garage'); ok(!!aq && s.honorar_ueberschlag.find((x) => !x.geloescht).werte.akquise === aq.id, '＋ Neue Akquise daraus: Akquise „Anbau Garage“, der Überschlag hängt daran'); }
await uk.getByRole('button', { name: /In ein Projekt übernehmen|Projekt wählen/ }).first().click(); await a.getByRole('option', { name: /Musterprojekt/ }).click(); await a.waitForTimeout(600);
{ const s = await S(); ok(s.honorar_auftrag.some((x) => x.werte.name === 'Anbau Garage' && x.werte.status === 'angebot' && x.werte.kosten === 100000) && !(s.honorar_ueberschlag ?? []).some((x) => !x.geloescht), 'übernommen: Auftrag im Stand Angebot, Überschlag weg'); }
// Übersicht über alle Projekte (Entscheidung 15.12.2026): Stufen mit Zahl, Anfrage ohne Projekt, Klick zeigt die Karte mit den Stufen
await a.getByRole('tab', { name: 'Übersicht', exact: true }).click(); await a.waitForTimeout(700);
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Anfrage ohne Projekt', exact: true }).count() === 1, 'Übersicht: Menüleiste wie unter Aufträge, „Anfrage ohne Projekt“ (17.12.2026)');
{ const u = a.locator('.ho-uebersicht'); ok(await u.count() === 1 && /Musterprojekt/.test(await u.innerText()) && /Angebot/.test(await u.innerText()), 'Übersicht: Aufträge aus den Projekten mit Stufe');
  const an = crypto.randomUUID(); await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'honorar_auftrag', art: 'anlegen', objektId: an, werte: { name: 'Kita Holsterhausen', status: 'anfrage', anfrage_datum: '2026-12-01', art: 'hoai' } }] } });
  const ok1 = (await (await a.request.post(B + '/api/befehle', { data: { befehle: [] } })).ok()); void ok1; await a.waitForTimeout(1200);
  ok((await S()).honorar_auftrag.some((x) => x.id === an && !x.werte.projekt), 'Anfrage ohne Projekt angelegt');
  await u.getByRole('radio', { name: /^Anfrage/ }).click(); await a.waitForTimeout(300);
  const z = u.locator('tbody tr', { hasText: 'Kita Holsterhausen' }); ok(await z.count() === 1 && /ohne Projekt/.test(await z.innerText()) && /seit \d+ Tagen/.test(await z.innerText()), 'Anfrage ohne Projekt mit „seit … Tagen“');
  await z.click(); await a.waitForTimeout(600);
  ok(await a.locator('.fenster, .schwebefenster').filter({ has: a.locator('.ho-schritt') }).count() >= 1 || await a.locator('.ho-mitte .ho-schritt').count() === 1, 'Klick: der Auftrag mit seinen Stufen (ohne Projekt im Fenster)'); }
// Zahlungserinnerung (08.12.2026): Ausdruck zu einer Honorarrechnung
{ const re = ((await S()).honorar_rechnung ?? []).find((x) => !x.geloescht);
  if (re) { const r = await a.request.post(B + '/api/druck/pdf', { data: { ausdruck: 'honorar.mahnung', objekt: re.id } });
    ok(r.status() === 200 && (await r.body()).subarray(0, 5).toString() === '%PDF-', 'Zahlungserinnerung als PDF ' + (r.status() === 200 ? '' : (await r.text()).slice(0, 200))); }
  else ok(false, 'keine Honorarrechnung für die Zahlungserinnerung'); }
// wie bisher (15.12.2026): Rechnungen am Auftrag als Liste mit ihren Knöpfen, Schritt Abrechnung mit den Zahlen, „Neue Version“ im Angebot
await a.goto(B + '/?app=honorar&ansicht=auftraege'); await a.waitForTimeout(1500);
{ const ne = a.locator('.ho-links-auftrag', { hasText: 'Neubau EFH' }); if (await ne.count()) { await ne.click(); await a.waitForTimeout(600); }
  const mk = a.locator('.ho-mitte');
  await mk.locator('.abfolge.pfeile button', { hasText: 'Abrechnung' }).click(); await a.waitForTimeout(300);
  ok(await mk.locator('.ho-re-liste tbody tr').count() >= 1 && await mk.locator('.ho-re-liste').getByRole('button', { name: 'PDF …' }).count() >= 1, 'am Auftrag: Rechnungen als Liste mit PDF und Knöpfen');
  // E-Rechnung (XRechnung): ohne IBAN des Büros sagt der Hinweis, was fehlt – mit IBAN kommt die XML-Datei
  { const k = mk.locator('.ho-re-liste').getByRole('button', { name: 'E-Rechnung' }).first();
    if (await k.count()) { await k.click(); await a.waitForTimeout(400);
      ok(/Für die E-Rechnung fehlt:.*IBAN/.test(await a.locator('.meldung, [role=status], [role=alert]').allInnerTexts().then((l) => l.join(' ')).catch(() => '')), 'E-Rechnung ohne IBAN: Hinweis, was fehlt');
      await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'buero', art: 'aendern', objektId: (await S()).buero[0].id, werte: { iban: 'DE02 1203 0000 0000 2020 51', steuernummer: 'DE123456789', email: 'buero@example.org', telefon: '0201 1', strasse: 'Musterweg 1', plz: '45127', ort: 'Essen' } }] } });
      await a.waitForTimeout(600);
      const ag = (await S()).kontakt.find((x) => !x.geloescht && x.werte.ort);
      const R0 = (await S()).honorar_rechnung.filter((x) => !x.geloescht && ['gestellt', 'bezahlt'].includes(x.werte.status));
      await a.request.post(B + '/api/befehle', { data: { befehle: R0.map((r0) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'honorar_rechnung', art: 'aendern', objektId: r0.id, werte: { empfaenger: ag.id } })) } }); await a.waitForTimeout(1000);
      // ohne E-Mail-Adresse der Empfänger:in wäre die Datei ungültig (28.12.2026)
      if (!ag.werte.email) await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: ag.id, werte: { email: 'familie@example.org' } }] } }); await a.waitForTimeout(600);
      const [dl] = await Promise.all([a.waitForEvent('download', { timeout: 8000 }).catch(() => null), mk.locator('.ho-re-liste').getByRole('button', { name: 'E-Rechnung' }).first().click()]);
      const xml = dl ? await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8') : '';
      ok(/xrechnung_3\.0/.test(xml) && /<ram:IBANID>DE02120300000000202051<\/ram:IBANID>/.test(xml) && /XRechnung\.xml$/.test(dl?.suggestedFilename() ?? ''), 'E-Rechnung als XRechnung (XML) ' + (dl?.suggestedFilename() ?? 'kein Download: ' + (await a.locator('.meldung, [role=status], [role=alert]').allInnerTexts()).join(' | '))); }
    else ok(false, 'Knopf „E-Rechnung“ an der gestellten Rechnung'); }
  await mk.locator('.abfolge').getByRole('button', { name: /Abrechnung/ }).click(); await a.waitForTimeout(300);
  ok(/erbracht/.test(await mk.locator('.ho-abr').innerText().catch(() => '')) && await mk.locator('.ho-schritt').getByRole('button', { name: '＋ Abschlag' }).count() === 1, 'Schritt Abrechnung: erbracht, netto, abgerechnet, offen – „＋ Abschlag“');
  await mk.locator('.abfolge').getByRole('button', { name: /Angebot/ }).click(); await a.waitForTimeout(300);
  ok(await mk.locator('.ho-schritt').getByRole('button', { name: 'Neue Version' }).count() === 1, 'Schritt Angebot: „Neue Version“'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
// umbenennen und löschen in jeder Stufe (16.12.2026)
{ const k = a.locator('.ho-fuss'); await k.waitFor();
  ok(await k.getByRole('button', { name: /löschen$/ }).count() === 1, 'Löschen-Knopf am Auftrag');
  const vor = (await S()).honorar_auftrag.filter((x) => !x.geloescht).length;
  await k.getByRole('button', { name: /löschen$/ }).click(); await a.waitForTimeout(600);
  ok((await S()).honorar_auftrag.filter((x) => !x.geloescht).length === vor - 1, 'gelöscht'); }
await br.close();
