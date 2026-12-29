// Preis im Internet suchen (29.12.2026): in den Baukosten und an einer LV-Position – mit nachgestellter Antwort. Läuft nach f2 und gebaeudewissen (Vorlage k4).
import { chromium } from 'playwright';
import { randomUUID } from 'node:crypto';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000', br = await chromium.launch(), fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const bef = async (...L) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: L.map((b) => ({ id: randomUUID(), gesehen: 0, art: 'anlegen', ...b })) } })).json()).ergebnis;
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const [pid, vid, kid, lv, pos, ki] = Array.from({ length: 6 }, () => randomUUID());
const zeile = { schluessel: 'xl:1', art: 'excel', kg: '335', aufbau: '', element: '', name: 'WDVS Mineralwolle 16 cm', einheit: 'm²', menge: 200, ep: 140, epVon: null, epBis: null, quelle: 'hand' };
const r = [...await bef({ objekt: 'projekt', objektId: pid, werte: { nummer: 'P-9', name: 'Preisprojekt Lindenweg' } }), ...await bef({ objekt: 'version', objektId: vid, werte: { projekt: pid, bereich: 'baukosten', name: 'Berechnung', gueltig: true } }),
  ...await bef({ objekt: 'kostenermittlung', objektId: kid, werte: { projekt: pid, version: vid, stufe: 'berechnung', stand: JSON.stringify([zeile]) } }, { objekt: 'lv', objektId: lv, werte: { projekt: pid, nummer: '01', name: 'Fassade' } }),
  ...await bef({ objekt: 'lv_position', objektId: pos, werte: { projekt: pid, lv, oz: '01.0010', art: 'normal', kurztext: 'WDVS Mineralwolle 16 cm', menge: 200, einheit: 'm²' } })];
ok(r.every((x) => !x.fehler), 'Projekt mit Kostenzeile und LV-Position ' + (r.find((x) => x.fehler)?.fehler ?? ''));
const oeffnen = async (app) => { await a.goto(B); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(500); if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
  await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Preisprojekt/ }).first().click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: app }) }).click(); };
await oeffnen(/^Baukosten$/); await a.getByRole('tablist', { name: 'Ansichten' }).getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.locator('.kos-zeilen').waitFor();
const suchknopf = a.getByRole('button', { name: /im Internet suchen/ }); ok(await suchknopf.count() === 0, 'ohne KI kein Knopf');
await bef({ objekt: 'ki_anbindung', objektId: ki, werte: { name: 'Außen', art: 'openai', modell: 'test', aktiv: true } }); await suchknopf.first().waitFor({ timeout: 8000 });
let gefragt = null, zahlen = { von: 119, bis: 238, einheit: 'm²', netto: null, einbau: true, jahr: 2026 }, quellen = [{ url: 'https://preise.test/wdvs', titel: 'WDVS Kosten', stelle: '' }, { url: 'javascript:alert(1)', titel: 'böse', stelle: '' }];
await a.route('**/api/ki/text', (x) => { gefragt = x.request().postDataJSON(); return x.fulfill({ json: { vorschlag: `Zwei Quellen nennen 119 bis 238 €.\n${JSON.stringify(zahlen)}`, extern: true, ersetzt: 0, euro: 0.02, quellen } }); });
await suchknopf.first().click(); const d = a.getByRole('dialog', { name: 'Preis im Internet suchen' }); await d.waitFor();
ok(gefragt === null, 'vor dem Klick geht nichts hinaus'); await d.getByRole('button', { name: 'Suchen', exact: true }).click(); await d.getByText('Zwei Quellen nennen').waitFor();
ok(gefragt.aufgabe === 'preis_suchen' && gefragt.anbindung === ki && /^Leistung: WDVS Mineralwolle 16 cm\nEinheit: m²\nMenge: 200 m²/.test(gefragt.text) && !/Preisprojekt|Lindenweg|P-9|140/.test(gefragt.text), 'hinaus gehen nur Leistung, Einheit, Menge: ' + JSON.stringify(gefragt.text));
ok(await d.locator('.netzquellen a').count() === 1 && /preise\.test/.test(await d.locator('.netzquellen a').getAttribute('href')), 'Fundstelle als Link, nur echte Adressen');
const nehmen = d.getByRole('button', { name: 'Preis übernehmen' }); ok(await nehmen.isDisabled(), 'netto oder brutto unbekannt: erst wählen');
await d.getByRole('radio', { name: 'brutto' }).click(); ok(/100,00 € bis 200,00 €/.test(await d.innerText()), 'Spanne ohne Umsatzsteuer'); await a.screenshot({ path: '/tmp/pruef/preisrecherche.png' });
await nehmen.click(); await d.waitFor({ state: 'detached' }); await a.waitForTimeout(800);
const an = (await S()).kostenansatz.find((x) => x.werte.version === vid); ok(an?.werte.ep === 150 && an.herkunft?.ep === 'ki' && /preise\.test/.test(an.werte.quelle), 'Preis mit Herkunft und Fundstellen gespeichert');
const tr = a.locator('tr[data-schluessel="xl:1"]'); ok(/100–200/.test(await tr.innerText()), 'eigene Spanne in der Zeile');
await tr.getByRole('button', { name: /im Internet ansehen/ }).click(); ok(await d.locator('.netzquellen a').count() === 1, 'später noch zu sehen, woher der Preis kommt'); await d.getByRole('button', { name: 'Abbrechen' }).click(); await d.waitFor({ state: 'detached' });
zahlen = { ...zahlen, einbau: false, netto: true }; await tr.getByRole('button', { name: /im Internet/ }).click(); await d.getByRole('button', { name: 'Suchen', exact: true }).click(); await d.getByText(/nur den Materialpreis/).waitFor(); ok(await nehmen.count() === 0, 'nur Material: nicht zu übernehmen');
zahlen = { ...zahlen, einbau: true, von: 120, bis: 180 };
await a.goto(B + '/?app=ava&ansicht=lv'); await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).first().click(); await a.locator(`.lvt-zeile[data-id="${pos}"] .lvt-text`).first().click();
await a.getByRole('button', { name: 'Preis im Internet suchen …' }).first().click(); await d.getByRole('button', { name: 'Suchen', exact: true }).click(); await nehmen.click(); await d.waitFor({ state: 'detached' }); await a.waitForTimeout(800);
const p = (await S()).lv_position.find((x) => x.id === pos); ok(p.werte.ep === 150 && /preise\.test/.test(p.werte.ep_herkunft), 'LV-Position: EP mit Herkunft');
ok(/Preis aus dem Internet vom .*120,00 € bis 180,00 €/.test(await a.locator(`.lvt-zeile[data-id="${pos}"] .lvt-zelle[data-spalte="ep"]`).getAttribute('title') ?? '') && await a.locator('.netzquellen a').count() === 1, 'Marke am EP, Fundstelle in den Details');
await a.screenshot({ path: '/tmp/pruef/preisrecherche-lv.png' });
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | ')); await br.close();
