// App Baukosten (wie bisher „Kosten aus Bauteilen“): Kostenermittlung anlegen, Übersicht mit Zuschlägen und Genauigkeit, Bauteile mit
// Preis von Hand, DIN 276, Mittelabfluss. Läuft nach f2.mjs und baukasten.mjs (Gebäudemodell mit Aufbau aus dem Baukasten).
import { chromium } from 'playwright';
import { belegBeantworten, belegJetzt } from './_beleg.mjs';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Baukosten$/ }) }).click();
const M = a.locator('.platz-mitte');
await M.getByRole('button', { name: 'Kostenermittlung anlegen …' }).click();
const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Startversion'); await d.getByRole('button', { name: 'Anlegen' }).click();
await M.locator('.kos-summen').first().waitFor();
const summe = async (t) => (await M.locator('.kos-summen tr', { hasText: t }).first().locator('td.z').innerText());
const zahl = (t) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'));
ok(zahl(await summe('Summe netto')) > 0, 'Übersicht: Summe netto ' + await summe('Summe netto'));
ok(await M.getByRole('radio', { name: 'Kostenberechnung' }).getAttribute('aria-checked') === 'true', 'Stufe: Kostenberechnung vorgewählt');
ok(/Ziel ±20–25 %/.test(await M.locator('.kos-karte', { hasText: 'Genauigkeit' }).innerText()), 'Genauigkeit mit Ziel der Kostenberechnung');
await M.getByRole('radio', { name: 'Kostenschätzung' }).click(); await a.waitForTimeout(300);
ok(/Ziel ±30–40 %/.test(await M.locator('.kos-karte', { hasText: 'Genauigkeit' }).innerText()), 'Stufe Kostenschätzung: Ziel ±30–40 %');
ok(/FGK 300/.test(await M.locator('.kos-grad').innerText()) && /reicht für die Kostenschätzung/.test(await M.locator('.kos-grad').innerText()), 'Fertigstellungsgrad der Mengen: ' + await M.locator('.kos-grad').innerText());
const vor = zahl(await summe('Unvorhergesehenes'));
const risiko = M.locator('.kos-summen tr', { hasText: 'Unvorhergesehenes' }).locator('input');
await risiko.fill('20'); await risiko.press('Tab'); await a.waitForTimeout(300);
ok(Math.abs(zahl(await summe('Unvorhergesehenes')) - 2 * vor) <= 1, `Unvorhergesehenes 20 %: ${vor} → ${await summe('Unvorhergesehenes')}`);
await a.getByRole('button', { name: /^Zurück/ }).first().click(); await a.waitForTimeout(300);
ok(Math.abs(zahl(await summe('Unvorhergesehenes')) - vor) <= 1, 'Rückgängig: wieder 10 %');
// Drucken wie bisher: Bericht mit Zusammenfassung, DIN 276, Genauigkeit, Bauteile
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click();
const dv = a.getByRole('dialog', { name: /Druckvorschau/ }); await dv.waitFor({ timeout: 15000 }); await a.waitForTimeout(1200);
ok(await dv.getByText('Kosten nach DIN 276', { exact: true }).count() >= 1 && await dv.getByText('Summe brutto', { exact: true }).count() >= 1 && await dv.getByText(/^Bauteile \(Menge/).count() >= 1, 'Drucken: Bericht mit Zusammenfassung, DIN 276 und Bauteilen');
await a.screenshot({ path: '/tmp/pruef/kosten-druck.png' });
await dv.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click(); await a.waitForTimeout(300);
// Excel wie bisher (gewohnter Aufbau)
{ const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Excel', exact: true }).click()]);
  const { readFileSync } = await import('node:fs'); const roh = readFileSync(await dl.path());
  ok(roh.subarray(0, 2).toString() === 'PK' && roh.includes(Buffer.from('Summe brutto')), 'Excel: echte .xlsx mit „Summe brutto“'); }
// Kostenstand für die Bauherr:in (wie bisher „Teilen → Bauherr:in“, 19.12.2026 wieder): persönlicher Link im Partnerportal, fester Stand
{ await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Freigeben', exact: true }).click();
  const fd = a.locator('.freigeben'); await fd.waitFor();
  ok(/Fester Stand: zeigt die Kosten von jetzt/.test(await fd.innerText()), 'Freigeben: Kostenstand als fester Stand');
  await fd.getByLabel('oder Name').fill('Berta Bauherrin'); await a.getByRole('button', { name: 'Link anlegen' }).click(); await a.waitForTimeout(500);
  const f = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.freigabe.find((x) => x.werte.inhalt === 'kosten' && x.werte.name === 'Berta Bauherrin');
  ok(f && f.werte.art === 'fest' && /Summe brutto/.test(String(f.werte.stand)), 'Link angelegt: Kostenstand mit den Summen im festen Stand');
  await a.getByRole('dialog').getByRole('button', { name: 'Schließen', exact: true }).last().click();
  if (f) { const g = await (await a.context().browser().newContext()).newPage(); await g.goto(`http://localhost:8000/partner/${f.werte.schluessel}`);
    const t = await g.locator('main').innerText();
    ok(/300 Bauwerk – Baukonstruktionen/.test(t) && /Summe brutto/.test(t) && /Stand vom/.test(t) && /€/.test(t), 'Bauherr:in sieht den Kostenstand ohne Anmeldung');
    await g.screenshot({ path: '/tmp/pruef/kosten-bauherr.png' }); await g.close(); } }
// rechts wie bisher: Reiter „Bauteile“ (des Gebäudemodells) und „Planung“
{ const r = a.locator('.platz-rechts');
  ok(JSON.stringify(await r.getByRole('tab').allInnerTexts()) === JSON.stringify(['Bauteile', 'Planung']), 'Reiter rechts: ' + (await r.getByRole('tab').allInnerTexts()).join(' · '));
  ok(/Gebäudemodell „Vorentwurf“/i.test(await r.innerText()) && /Aufbau/.test(await r.innerText()), 'Reiter „Bauteile“: die Bauteile des Gebäudemodells – ' + (await r.innerText()).replace(/\s+/g, ' ').slice(0, 160));
  await r.getByRole('tab', { name: 'Planung' }).click(); await a.waitForTimeout(300);
  ok(await r.locator('.pa [data-pa-sec="gebaeude"]').count() === 1, 'Reiter „Planung“: der Planungsassistent');
  await r.getByRole('tab', { name: 'Bauteile' }).click(); }
// Bauteile: Preis von Hand
await a.locator('.platz-links').getByText('Bauteile', { exact: true }).click();
const zeile = M.locator('.kos-zeilen tbody tr[data-schluessel]').first(); await zeile.waitFor();
const n = await M.locator('.kos-zeilen tbody tr[data-schluessel]').count();
ok(n > 0 && /eigener Aufbau|kein Aufbau|\d{3}\.\d{2}/.test(await M.locator('.kos-zeilen').innerText()), `Bauteile: ${n} Kostenzeilen (je Bauteil, mit Element), gruppiert nach Kostengruppe (${await M.locator('.kos-gruppe').count()} Gruppe(n))`);
const offen = M.locator('.kos-zeilen tbody tr.offen').first();
if (await offen.count()) {
  const sch = await offen.getAttribute('data-schluessel'), r = M.locator(`.kos-zeilen tbody tr[data-schluessel="${sch}"]`);
  const ep = r.locator('td').nth(5).locator('input'); await ep.fill('12,5'); await ep.press('Tab'); await a.waitForTimeout(300);
  ok(!(await r.evaluate((e) => e.classList.contains('offen'))), 'offene Zeile bekommt einen Preis von Hand: ' + (await r.locator('td').last().innerText()));
}
// Die Menge ist eine Angabe am Bauteil (24.12.2026): Hier geändert, steht sie mit Beleg im Gebäudemodell – die Baukosten halten keine eigene
const betrag = await zeile.locator('td').last().innerText(), mg = zeile.locator('td').nth(3).locator('input'), sch1 = await zeile.getAttribute('data-schluessel');
const modellMenge = async () => { const o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte; const b = o.bauteil.find((x) => x.id === sch1); return { menge: b.werte.menge, beleg: o.beleg.find((x) => x.id === b.beleg?.menge)?.werte.quelle }; };
const vorher = await modellMenge();
await mg.fill('100'); await mg.press('Tab'); await belegJetzt(a); await a.waitForTimeout(600);
ok((await zeile.locator('td').last().innerText()) !== betrag, `Menge geändert: Betrag ${betrag} → ${await zeile.locator('td').last().innerText()}`);
{ const m = await modellMenge(); ok(m.menge === 100 && m.beleg === 'Prüfablauf', `im Gebäudemodell steht sie mit Beleg: ${vorher.menge} → ${m.menge} (${m.beleg})`); }
ok(await zeile.locator('td').nth(3).locator('.belegstufe').innerText() === 'A', 'Belegstufe neben der Menge');
ok(await M.locator('.kos-hinweis', { hasText: 'Das Gebäudemodell hat sich geändert' }).count() === 0, 'kein Hinweis „geändert“: Der festgehaltene Stand hat dieselbe Menge');
await a.screenshot({ path: '/tmp/pruef/kosten-menge.png' });
await a.getByRole('button', { name: /^Zurück/ }).first().click(); await a.waitForTimeout(600);
ok((await zeile.locator('td').last().innerText()) === betrag && (await modellMenge()).menge === vorher.menge, 'Rückgängig: beides wie vorher');
// Gruppen umschaltbar: nach Kostengruppe oder wie bisher nach Bereich
await M.getByRole('radio', { name: 'nach Bereich' }).click(); await a.waitForTimeout(200);
ok(/Rohbau|Öffnungen|Weitere/.test(await M.locator('.kos-gruppe').first().innerText()), 'Gruppen nach Bereich: ' + (await M.locator('.kos-gruppe td:first-child').allInnerTexts()).join(' · '));
await M.getByRole('radio', { name: 'nach Kostengruppe' }).click();
// Stand festgehalten (wie bisher): Modell geändert → Hinweis, „Aus dem Gebäudemodell übernehmen“
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links').getByText('Bauteile', { exact: true }).click();
await belegBeantworten(a);   // die erste Eingabe von Hand fragt nach dem Beleg (23.12.2026)
await a.locator('.platz-mitte tbody tr', { hasText: 'Haustür' }).first().click(); await a.waitForTimeout(300);
const menge = a.locator('.platz-rechts').getByLabel(/^Menge/).first(); await menge.fill('2'); await menge.press('Tab'); await a.waitForTimeout(300);
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Baukosten$/ }) }).click();
await a.locator('.platz-links').getByText('Bauteile', { exact: true }).click(); await a.waitForTimeout(300);
const hw = M.locator('.kos-hinweis', { hasText: 'Das Gebäudemodell hat sich geändert' });
ok(await hw.count() === 1, 'Modell geändert: Hinweis, die Kostenermittlung zeigt noch den Stand von vorher');
await hw.getByRole('button', { name: 'Aus dem Gebäudemodell übernehmen' }).click(); await a.waitForTimeout(300);
ok(await hw.count() === 0 && /^2$/.test((await M.locator('.kos-zeilen tr', { hasText: 'Haustür' }).locator('input').first().inputValue()) || (await M.locator('.kos-zeilen tr', { hasText: 'Haustür' }).locator('input').first().getAttribute('placeholder')) || ''), 'übernommen: Hinweis weg, Menge der Haustür 2');
// Kennwerte (02.12.2026): Vergleich Bauteile × Preis · NHK 2010 · eigene Projekte
await a.locator('.platz-links').getByText('Kennwerte', { exact: true }).click(); await a.waitForTimeout(300);
ok(/Vergleich/.test(await M.innerText()) && /NHK 2010 je Gebäude/.test(await M.innerText()) && /Eigene Projekte/.test(await M.innerText()), 'Kennwerte: Vergleich, NHK 2010 je Gebäude, eigene Projekte');
// DIN 276 und Mittelabfluss
await a.locator('.platz-links').getByText('DIN 276', { exact: true }).click();
ok(/Summe netto/.test(await M.locator('.kos-din').innerText()) && /700/.test(await M.locator('.kos-din').innerText()), 'DIN 276: Kostengruppen bis KG 700 und Summe');
await a.locator('.platz-links').getByText('Mittelabfluss', { exact: true }).click(); await a.waitForTimeout(300);
ok(/Bauzeitenplan/.test(await M.innerText()), 'Mittelabfluss: ' + (await M.innerText()).split('\n')[0].slice(0, 120));
await a.screenshot({ path: '/tmp/pruef/kosten.png' });
// Kosten aus Excel (wie bisher): erfundene alte Liste (.xls) → Vorschau mit Befunden, 441 → 444, als neue Kostenermittlung
{ const { execFileSync } = await import('node:child_process'); execFileSync('npx', ['tsx', 'tests/xlsbau.ts', '/tmp/pruef/kosten-liste.xls'], { cwd: process.env.BP_REPO ?? new URL('../..', import.meta.url).pathname });
  const [fc] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Aus Excel …' }).click()]);
  await fc.setFiles('/tmp/pruef/kosten-liste.xls');
  const xd = a.getByRole('dialog', { name: 'Kostenberechnung aus Excel' }); await xd.waitFor();
  const t = await xd.innerText();
  ok(/9 Beträge/.test(t) && /59\.064,50 €/.test(t) && /Rechenfehler/.test(t) && /doppelt\?/.test(t) && /Lücke/.test(t), 'Aus Excel: Vorschau mit Summe und Befunden');
  await xd.getByRole('button', { name: '→ 444 übernehmen' }).click();
  ok(await xd.getByRole('button', { name: '→ 444 übernehmen' }).count() === 0, 'Vorschlag 441 → 444 angenommen');
  await a.screenshot({ path: '/tmp/pruef/kosten-excel-vorschau.png' });
  await xd.getByRole('button', { name: 'Als neue Kostenermittlung übernehmen' }).click(); await xd.waitFor({ state: 'detached' }); await a.waitForTimeout(500);
  await a.locator('.platz-links').getByText('Übersicht', { exact: true }).click(); await a.waitForTimeout(300);
  ok(/Beim Einlesen von „kosten-liste\.xls“ aufgefallen/.test(await M.innerText()) && /9 Beträge aus/.test(await M.innerText()), 'eingelesen: neue Kostenermittlung mit den Hinweisen');
  ok(zahl(await summe('Summe netto')) === 59065 && zahl(await summe('Baunebenkosten')) === 12000, `Summe netto ${await summe('Summe netto')}, KG 700 aus der Liste ${await summe('Baunebenkosten')}`);
  await M.getByRole('button', { name: 'Gelesen' }).click(); await a.waitForTimeout(300);
  ok(/Hinweise aus dem Einlesen \(\d+\)/.test(await M.innerText()), 'Gelesen: Hinweise eingeklappt');
  await a.locator('.platz-links').getByText('Bauteile', { exact: true }).click(); await a.waitForTimeout(300);
  ok(/war 324/.test(await M.innerText()) && /war 441/.test(await M.innerText()), 'Bauteile: Beträge der Liste mit „war …“ (DIN 276:2008)');
  const z1 = M.locator('.kos-zeilen tbody tr[data-schluessel="xl:1"]'), ep = z1.locator('td').nth(5).locator('input');
  await ep.fill('1300'); await ep.press('Tab'); await a.waitForTimeout(300);
  await a.locator('.platz-links').getByText('Übersicht', { exact: true }).click(); await a.waitForTimeout(300);
  ok(zahl(await summe('Summe netto')) === 59069, 'Betrag geändert (wie ein Preis von Hand): ' + await summe('Summe netto'));
  await a.screenshot({ path: '/tmp/pruef/kosten-excel.png' }); }
// Ausschreibung: Neues LV „Aus der Kostenermittlung“ (wie bisher) – Bauteile mit Mengen, Positionen mit Schätzpreis
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click();
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click();
const nd = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await nd.getByRole('radio', { name: /Aus der Kostenermittlung/ }).check();
ok(await nd.getByRole('group', { name: 'Kostengruppen' }).getByRole('checkbox').count() >= 1, 'Neues LV aus der Kostenermittlung: Kostengruppen zum Wählen');
await nd.getByRole('button', { name: 'Anlegen' }).click(); await nd.waitFor({ state: 'detached' }); await a.waitForTimeout(500);
const zeilenLv = a.locator('.lvt-zeilen .lvt-zeile[data-id]:not(.titel)');
ok(await zeilenLv.count() >= 1, `LV angelegt mit ${await zeilenLv.count()} Positionen`);
const mitEp = (await zeilenLv.allInnerTexts()).filter((t) => /\d+,\d{2}\s+[\d.]+,\d{2}/.test(t.replace(/\s+/g, ' ')));
ok(mitEp.length >= 1, `Positionen mit Schätzpreis: ${mitEp.length}`);
// „Aus Baukosten“ in der Menüleiste: dasselbe ins offene LV – hier schon auf dem Stand
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Aus Baukosten' }).click();
const ab = a.getByRole('dialog', { name: 'Aus Baukosten' }); await ab.getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText(/schon auf dem Stand der Kostenermittlung/).waitFor({ timeout: 5000 }).then(() => ok(true, '„Aus Baukosten“: LV ist schon auf dem Stand der Kostenermittlung'), () => ok(false, '„Aus Baukosten“: Meldung fehlt'));
// Gliederung (wie bisher zwei Schalter): im LV mit Positionen aus den Bauteilen fest; ein neues LV je Leistung
{ const ab2 = a.getByRole('dialog', { name: 'Aus Baukosten' }); await ab2.waitFor();
  ok(await ab2.getByRole('radio', { name: /je Leistung/ }).isDisabled() && /steht fest/.test(await ab2.innerText()), 'Aus Baukosten: Gliederung fest, solange Positionen aus den Bauteilen im LV sind');
  await ab2.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300); }
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click();
{ const nd2 = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await nd2.getByRole('radio', { name: /Aus der Kostenermittlung/ }).check();
  await nd2.getByRole('radio', { name: /je Leistung/ }).click(); await nd2.getByRole('radio', { name: 'Leistungsbereich', exact: true }).click();
  await nd2.getByRole('button', { name: 'Anlegen' }).click(); await nd2.waitFor({ state: 'detached' }); await a.waitForTimeout(800);
  const S2 = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const lv2 = S2.lv.filter((l) => l.werte.kosten_gliederung).sort((x, y) => String(y.werte.nummer).localeCompare(String(x.werte.nummer)))[0];
  const pos2 = S2.lv_position.filter((x) => x.werte.lv === lv2?.id && !x.geloescht);
  ok(lv2?.werte.kosten_gliederung === 'leistung/gliederung/lb' && pos2.some((x) => x.werte.art === 'titel') && pos2.every((x) => String(x.werte.quelle).startsWith('modell|L|')),
    `Neues LV je Leistung, Titel nach Leistungsbereich (${lv2?.werte.kosten_gliederung}, ${pos2.length} Zeilen)`);
  // Herkunft nicht im Langtext (21.12.2026 – die Bieter:innen lasen „aus: AW Mauerwerk …“ als Leistung), sondern im Quellverweis
  ok(pos2.filter((x) => x.werte.art === 'normal').every((x) => !/aus: |Bauteile: /.test(String(x.werte.langtext ?? ''))), 'je Leistung: keine Herkunft im Langtext');
  await a.locator('.lvt-zeile[data-id]').filter({ hasNot: a.locator('.lvt-titel') }).last().locator('.lvt-text').first().dblclick(); await a.waitForTimeout(500);
  const e = a.getByRole('dialog').last(); await e.getByRole('tab', { name: 'Weiteres' }).click(); await a.waitForTimeout(200);
  const qv = (await e.locator('.quellverweis').innerText()).trim();
  ok(/Gebäudemodell: .+\(\d/.test(qv) && !/Türliste/.test(qv), 'Quellverweis: Gebäudemodell mit Aufbau und Menge – ' + qv.replace(/\s+/g, ' ').slice(0, 90));
  await e.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300); }
// Handy: sehr knapp, nur ansehen (gemeinsamer Handy-Baustein)
{ const h = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  h.on('pageerror', (e) => fehler.push('Handy JS: ' + e.message));
  await h.goto('http://localhost:8000'); await h.getByLabel('Anmeldename').fill('mk'); await h.getByLabel('Kennwort').fill('ein-langes-kennwort'); await h.getByRole('button', { name: 'Anmelden' }).click();
  await h.locator('.st-raster, .kachelliste').first().waitFor();
  await h.locator('.projektwahl-knopf').click(); await h.getByRole('option', { name: /Musterprojekt/ }).click();
  await h.locator('.kachel').filter({ has: h.locator('strong', { hasText: /^Baukosten$/ }) }).first().click();
  await h.locator('.mv').waitFor();
  ok(/Summe brutto/.test(await h.locator('.mv').innerText()) && await h.locator('.mv input').count() === 0, 'Handy: Summe brutto, nichts zum Eintragen');
  await h.getByRole('tab', { name: 'Bauteile' }).click();
  ok(await h.locator('.mv-karte').count() >= 1, 'Handy: Bauteile als Karten');
  const raus = await h.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).length);
  ok(raus === 0, 'Handy: nichts ragt über den Rand');
  await h.screenshot({ path: '/tmp/pruef/kosten-handy.png' }); await h.getByRole('tab', { name: 'Summe' }).click(); await h.screenshot({ path: '/tmp/pruef/kosten-handy1.png' }); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
