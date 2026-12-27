// Bauantrag Stufe 1: Antrag als Version anlegen, Abfolge mit fehlenden Pflichtangaben, Angaben mit Herkunft (Änderung landet in den
// Projektdaten), Bauvorlagen „wird nachgereicht“ mit Frist in „Alles offen“, Prüfen. Läuft nach f2.mjs
import { datei } from './_datei.mjs';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauantrag$/ }) }).click(); await a.waitForTimeout(500);
// 1. erster Antrag
await a.getByRole('button', { name: /anlegen …$/ }).click();
const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Hauptantrag'); await d.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(700);
const abf = a.locator('ol.abfolge:not(.eingebettet)'), teile = a.locator('.ba-teile ol.abfolge');
const teil = async (n) => { if (!(await teile.count())) { await abf.getByRole('button', { name: /Ausfüllen/ }).click(); await a.waitForTimeout(400); } await teile.getByRole('button', { name: n }).click(); };
ok(await abf.locator('li').count() === 4 && /Formulare wählen[\s\S]*Ausfüllen[\s\S]*Dokumente[\s\S]*Ausdruck/.test(await abf.innerText()) && await abf.locator('li.rot').count() >= 2, 'Abfolge in vier Schritten (Formulare wählen · Ausfüllen · Dokumente · Ausdruck), rot wo Pflichtangaben fehlen');
const z = async (t) => Number((await teile.locator('li', { hasText: t }).locator('.abfolge-offen').innerText().catch(() => '0')) || 0);
// 2. Verfahren: ab Werk „Antrag auf Baugenehmigung“
const m = a.locator('.ba-schritt');
ok(/Antrag auf Baugenehmigung/.test(await m.innerText()) && await m.locator('.herkunft-geerbt', { hasText: 'ab Werk' }).count() >= 1, 'Verfahren: Vorschlag ab Werk mit Herkunft');
// 3. Grundstück: Gemarkung eintragen → steht in den Projektdaten
await teil(/Grundstück/); await a.waitForTimeout(400);
const vorher = await z('Grundstück');
await a.locator('.ba-schritt .feld', { hasText: 'Gemarkung' }).locator('input').fill('Altenessen'); await a.keyboard.press('Tab'); await a.waitForTimeout(500);
const pr = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
ok(pr.werte.gemarkung === 'Altenessen', 'Gemarkung landet in den Projektdaten');
ok(await z('Grundstück') === vorher - 1, `Zahl im Schritt sinkt (${vorher} → ${await z('Grundstück')})`);
// 4. Vorhaben: Bezeichnung aus den Projektdaten
await teil(/Vorhaben/); await a.waitForTimeout(400);
ok(await a.locator('.ba-schritt .feld', { hasText: 'Genaue Bezeichnung' }).locator('.herkunft-geerbt').count() === 1, 'Bezeichnung: Vorschlag aus den Projektdaten');
await a.locator('.ba-schritt .feld', { hasText: 'Art des Vorhabens' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Errichtung' }).click(); await a.waitForTimeout(500);
ok(((await S()).bauantrag ?? []).filter((x) => !x.geloescht).length === 1, 'erste Angabe legt den Antrag an (einmal)');
ok(await a.locator('.ba-gk [role=radio]').count() === 5, 'Gebäudeklasse wie bisher als fünf Skizzen');
await a.locator('.ba-gk [role=radio]', { hasText: 'GK 3' }).click(); await a.waitForTimeout(400);
ok((await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)).werte.gebaeudeklasse === '3', 'GK 3 gewählt – steht in den Projektdaten');
await a.locator('.ba-gk [role=radio]', { hasText: 'GK 3' }).click(); await a.keyboard.press('Control+z'); await a.waitForTimeout(400);
// 4b. Vordrucke: Bundesland wählen, Vordruck hochladen (passt zum Verfahren: Anlage I/2), Angabe eintragen, ausgefüllt holen
await abf.getByRole('button', { name: /Formulare wählen/ }).click(); await a.waitForTimeout(300);
await a.locator('.ba-schritt .feld', { hasText: 'Bundesland' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Nordrhein-Westfalen' }).click(); await a.waitForTimeout(400);
// wie bisher: die Vordrucke wählt man in Schritt 1 „Verfahren & Formulare“
const [wahl] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Vordruck hochladen/ }).click()]);
await wahl.setFiles(new URL('../daten/anlage_i_2.pdf', import.meta.url).pathname); await a.waitForTimeout(2500);
const vd = ((await S()).vordruck ?? []).find((x) => !x.geloescht);
ok(vd?.werte.nr === 'I/2' && vd.werte.land === 'Nordrhein-Westfalen' && JSON.parse(vd.werte.felder).length === 13, 'Vordruck hochgeladen: Anlage I/2, 13 Felder');
const vz = a.locator('.ba-vordrucke .ba-vorlage').first();
ok(/passt zum Verfahren/.test(await vz.innerText()) && await vz.getByRole('switch').getAttribute('aria-checked') === 'true', 'passt zum Verfahren und ist gewählt');
const pdf = await a.request.post(`${B}/api/vordruck/${vd.id}/ausfuellen`, { data: { werte: { Text1: 'Familie Muster', KK1: true } } });
ok(pdf.ok() && (await pdf.body()).subarray(0, 4).toString() === '%PDF', 'ausgefüllter Vordruck kommt als PDF');
const [antw] = await Promise.all([a.waitForResponse((r) => r.url().endsWith('/ausfuellen')), a.waitForEvent('popup'), vz.getByRole('button', { name: 'Ausgefüllt ansehen' }).click()]);
ok(antw.ok() && antw.headers()['content-type'] === 'application/pdf', 'Ausgefüllt ansehen holt das ausgefüllte PDF in ein neues Fenster');
for (const p of a.context().pages()) if (p !== a) await p.close();
// 4c. Statistikbogen ohne Formularfelder: hochladen, Gemarkung platzieren, ausgefüllt steht sie im PDF
const [wahl2] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Vordruck hochladen/ }).click()]);
await wahl2.setFiles(new URL('../daten/statistikbogen_leer.pdf', import.meta.url).pathname); await a.waitForTimeout(2500);
await a.locator('.ba-vordrucke').getByRole('button', { name: /alle 2 Vordrucke zeigen/ }).click();   // wie bisher: gezeigt sind gewählte und vorgeschlagene
const sb = a.locator('.ba-vordrucke .ba-vorlage', { hasText: 'statistikbogen' });
ok(await sb.count() === 1 && await a.locator('.ba-hinweis').count() === 0, 'Statistikbogen hochgeladen, Hinweis weg');
await sb.getByRole('button', { name: /Platzieren/ }).click();
const pd = a.getByRole('dialog', { name: /Platzieren/ }); await pd.locator('canvas').first().waitFor(); await a.waitForTimeout(800);
await pd.locator('.auswahlliste-knopf').first().click(); await a.getByRole('option', { name: 'Gemarkung', exact: true }).click();
const cv = await pd.locator('[data-ziel="seite:1"]').boundingBox();
await a.mouse.click(cv.x + cv.width * 0.3, cv.y + cv.height * 0.1); await a.waitForTimeout(600);
ok(await pd.locator('.ba-platz-marke').count() === 1, 'Platzieren: Marke auf der Seite');
await pd.getByRole('button', { name: 'Fertig' }).click();
const sbv = ((await S()).vordruck ?? []).find((x) => /statistikbogen/.test(x.werte.titel));
const pl = JSON.parse(sbv.werte.platzierungen);
ok(pl.length === 1 && pl[0].feld === 'gemarkung' && pl[0].seite === 1 && pl[0].x > 0.25 && pl[0].x < 0.35, 'Platzierung gespeichert (Gemarkung, Seite 1, Lage)');
const sbpdf = await a.request.post(`${B}/api/vordruck/${sbv.id}/ausfuellen`, { data: { werte: {}, stempel: [{ seite: 1, x: 0.3, y: 0.1, text: 'Altenessen', groesse: 10 }] } });
const fs0 = await import('node:fs'); fs0.writeFileSync('/tmp/ba_stat.pdf', await sbpdf.body());
const { execSync } = await import('node:child_process');
ok(sbpdf.ok() && /Altenessen/.test(execSync('pdftotext /tmp/ba_stat.pdf -').toString()), 'eingedruckt: Gemarkung steht im PDF');
// 4c'. Eigene Unterlagen (wie bisher): z. B. Formular der Stadt – im Projektordner abgelegt, am Antrag, kommt ins Paket
const eu = a.locator('aside.karte[aria-label="Eigene Unterlagen"]');
await datei(a, eu.getByRole('button', { name: /auswählen/ }), { name: 'Formular der Stadt.pdf', mimeType: 'application/pdf', buffer: readFileSync(new URL('../daten/anlage_i_2.pdf', import.meta.url)) });
await a.getByRole('dialog').filter({ has: a.getByRole('button', { name: 'Ablegen', exact: true }) }).getByRole('button', { name: 'Ablegen', exact: true }).click({ timeout: 30000 });
await eu.locator('.ba-datei', { hasText: 'Formular der Stadt' }).waitFor({ timeout: 15000 });
ok(await eu.locator('.ba-datei', { hasText: 'Formular der Stadt' }).count() === 1 && ((await S()).dokument ?? []).some((x) => x.werte.bezug_objekt === 'bauantrag'), 'Eigene Unterlage am Antrag');
ok(await a.locator('.platz-links').getByRole('tab', { name: /Formular der Stadt/ }).count() === 1, 'links: Eigene Unterlagen');
// 4d. Schritt 5 „Angaben der Vordrucke“: eine Liste für alle gewählten Vordrucke
await teil(/Angaben der Vordrucke/); await a.waitForTimeout(500);
const ang = a.locator('.ang-tabelle tr', { hasText: 'Anzahl der Aufzüge' });
ok(/steht/.test(await a.locator('.ang-tabelle').first().innerText()) && /I\/2/.test(await ang.innerText()), 'Angaben: Zeile mit „steht in“ (Anlage I/2)');
// wie bisher: „Offene nacheinander ausfüllen“ setzt den Cursor ins erste leere Feld
{ const k = a.getByRole('button', { name: 'Offene nacheinander ausfüllen' }); if (await k.count()) { await k.click(); await a.waitForTimeout(200);
  ok(await a.evaluate(() => { const x = document.activeElement; return !!x && x.nodeName === 'INPUT' && !!x.closest('.ang-tabelle') && !x.value.trim(); }), 'Offene nacheinander ausfüllen: Cursor im ersten leeren Feld'); }
  else ok(false, 'Knopf „Offene nacheinander ausfüllen“ fehlt'); }
// Spaltenbreite wie in Excel auch in dieser einfachen Tabelle: Griff ziehen, Doppelklick wieder nach dem Inhalt
{ const th = a.locator('.ang-tabelle thead th').first(), b0 = (await th.boundingBox()).width, gr = await th.locator('.griff').boundingBox();
  await a.mouse.move(gr.x + gr.width / 2, gr.y + 5); await a.mouse.down(); await a.mouse.move(gr.x + gr.width / 2 + 60, gr.y + 5, { steps: 4 }); await a.mouse.up();
  const b1 = (await th.boundingBox()).width;
  await th.locator('.griff').dblclick(); await a.waitForTimeout(100);
  ok(Math.abs(b1 - b0 - 60) < 4 && Math.abs((await th.boundingBox()).width - b0) < 4, `Spalte breiter gezogen (${Math.round(b0)} → ${Math.round(b1)}), Doppelklick zurück`); }
await ang.locator('input').fill('1'); await a.keyboard.press('Tab'); await a.waitForTimeout(500);
ok(((await S()).vordruck_angabe ?? []).some((x) => x.werte.schluessel === 'a:anzahl_der_aufzuege' && x.werte.wert === '1'), 'Angabe gilt fürs Projekt');
ok(await a.locator('.ba-weiter').getByRole('button', { name: /Statistikbogen ›/ }).count() === 1, 'unten: weiter zum nächsten Schritt');
// Statistikbogen (Wunsch 03.12.2026): Frage für Frage mit Hinweis, Antwort als Angabe im Vordruck, Übersicht zum Abschreiben
await teil(/Statistikbogen/); await a.waitForTimeout(500);
{ const st = a.locator('.stb-bogen');
  ok(/Wirtschaftliche Zuordnung/.test(await st.locator('.stb-frage h4').innerText()) && await st.locator('.stb-hinweis').count() === 1, 'Statistikbogen: erste Frage mit Ausfüllhinweis');
  await st.getByRole('radio', { name: /privater Haushalt/ }).click(); await a.waitForTimeout(1000);
  ok(((await S()).vordruck_angabe ?? []).some((x) => x.werte.schluessel === 'statistik:6' && x.werte.wert === '7'), 'Antwort gilt als Angabe fürs Projekt (statistik:6 = 7)');
  await st.getByRole('button', { name: 'Weiter ›' }).click(); await a.waitForTimeout(300);
  ok(/Gebäude umfasst/.test(await st.locator('.stb-frage h4').innerText()), 'Weiter: nächste Frage');
  await st.getByText('Übersicht zum Abschreiben').first().click(); await a.waitForTimeout(300);
  ok(/7 · privater Haushalt/.test(await st.locator('.stb-tabelle').innerText()), 'Übersicht: Antwort mit Schlüssel zum Abschreiben');
  await a.screenshot({ path: '/tmp/pruef/statistik.png' });
  ok(await a.locator('.ba-weiter').getByRole('button', { name: /Bauvorlagen & Dokumente ›/ }).count() === 1, 'Statistikbogen: weiter zu den Bauvorlagen'); }
await teil(/Angaben der Vordrucke/); await a.waitForTimeout(500);
// rechts „Im PDF ausfüllen“ (wie bisher): Felder auf dem Vordruck – Antragswerte fließen dorthin zurück, wo sie herkommen, sonst als Angabe
await a.getByRole('tab', { name: 'Im PDF ausfüllen' }).click();
await a.locator('.ba-pdf-feld').nth(5).waitFor({ timeout: 20000 });
const flur = a.locator('.ba-pdf-feld[aria-label="Grundstück Flur"]');
ok(/antrag/.test(await flur.getAttribute('class') ?? '') || /angabe/.test(await flur.getAttribute('class') ?? ''), 'Im PDF: Felder liegen auf dem Vordruck');
await a.locator('.ba-pdf-feld[aria-label="Grundstück Gemarkung"]').fill('Altenessen-Süd'); await a.keyboard.press('Enter'); await a.waitForTimeout(600);
ok((await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)).werte.gemarkung === 'Altenessen-Süd', 'Im PDF: Gemarkung geändert – steht in den Projektdaten');
await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
await a.locator('.ba-pdf-feld[aria-label="Anzahl der Aufzüge"]').fill('2'); await a.keyboard.press('Enter'); await a.waitForTimeout(600);
ok(((await S()).vordruck_angabe ?? []).some((x) => x.werte.schluessel === 'a:anzahl_der_aufzuege' && x.werte.wert === '2'), 'Im PDF: Angabe eingetragen');
await a.getByRole('tab', { name: 'PDF', exact: true }).click();
// links unter den Schritten wie bisher: die gewählten Vordrucke (offen/✓) und die Pläne & Anlagen (Stand); Klick zeigt rechts
const lk = a.locator('.platz-links');
ok(await lk.getByRole('tab', { name: /Anlage I\/2/ }).count() === 1 && /fehlt/.test(await lk.getByRole('tab', { name: /Lageplan/ }).first().innerText() + await lk.innerText()), 'links: Amtliche Vordrucke und Pläne & Anlagen mit Stand');
await lk.getByRole('tab', { name: /Anlage I\/2/ }).click();
await a.locator('.ba-vorschau-kopf').getByRole('button', { name: /Antragspaket/ }).waitFor({ timeout: 20000 });
ok(/Anlage I\/2/.test(await a.locator('.ba-vorschau-kopf').innerText()), 'Klick: der Vordruck steht rechts, „← Antragspaket“ zurück');
await a.locator('.ba-vorschau-kopf').getByRole('button', { name: /Antragspaket/ }).click();
// 5. Bauvorlagen: Statik wird nachgereicht bis …
await abf.getByRole('button', { name: /Dokumente/ }).click(); await a.waitForTimeout(600);
const st = a.locator('.ba-vorlage', { hasText: 'Standsicherheitsnachweis' });
// beim Umschalten bleibt die Liste stehen (18.12.2026: sprang nach oben, weil jede Änderung alle Zeilen neu baute)
await st.scrollIntoViewIfNeeded(); const oben = async () => a.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 20 && e.contains(document.querySelector('.ba-liste'))).map((e) => e.scrollTop).join(','));
const vorBv = await oben(), zeileVor = await st.evaluate((e) => e.getBoundingClientRect().top);
await st.getByRole('radio', { name: 'wird nachgereicht' }).click(); await a.waitForTimeout(400);
ok(await oben() === vorBv && Math.abs(await st.evaluate((e) => e.getBoundingClientRect().top) - zeileVor) < 2, `Umschalten: die Liste bleibt stehen (${vorBv} → ${await oben()})`);
await st.locator('.feld', { hasText: 'Bis' }).locator('input').fill('15.01.2027'); await a.keyboard.press('Tab'); await a.waitForTimeout(500);
let bv; for (let i = 0; i < 20 && bv?.werte.bis !== '2027-01-15'; i++) { await a.waitForTimeout(250); bv = ((await S()).bauvorlage ?? []).find((x) => x.werte.schluessel === 'statik'); }   // die Vorschau rechts rechnet mit
ok(bv?.werte.stand === 'nachgereicht' && bv.werte.bis === '2027-01-15' && /15\.01\.2027/.test(await st.innerText()), 'Statik: wird nachgereicht bis 15.01.2027');
// 5b. Datei von Hand zu einer Bauvorlage (wie bisher „📎 ablegen / hochladen“): vom Rechner → Ablegen → steht an der Zeile; ✕ löst
const lp = a.locator('.ba-vorlage', { hasText: 'Lageplan' }).first();
await datei(a, lp.getByRole('button', { name: /Vom Rechner/ }), { name: 'Lageplan amtlich.pdf', mimeType: 'application/pdf', buffer: readFileSync(new URL('../daten/anlage_i_2.pdf', import.meta.url)) });
const abl = a.getByRole('dialog').filter({ has: a.getByRole('button', { name: 'Ablegen', exact: true }) });
await abl.getByRole('button', { name: 'Ablegen', exact: true }).click({ timeout: 30000 }); await a.waitForTimeout(1200);
const lpv = ((await S()).bauvorlage ?? []).find((x) => x.werte.schluessel === 'lageplan');
const dok = ((await S()).dokument ?? []).find((x) => x.werte.bezug_objekt === 'bauvorlage' && x.werte.bezug === lpv?.id);
ok(!!dok && /Lageplan amtlich/.test(await lp.innerText()), 'Vom Rechner: Datei abgelegt und an der Bauvorlage');
ok(await lp.getByRole('radio', { name: 'liegt vor' }).getAttribute('aria-checked') === 'true', '… Bauvorlage gilt damit als da');
await lp.locator('.ba-loesen').first().click(); await a.waitForTimeout(600);
ok(!/Lageplan amtlich/.test(await lp.innerText()), '✕ löst die Zuordnung');
ok(await a.locator('.ba-datei').count() === await a.locator('.ba-datei .ba-loesen').count(), 'jede Datei an einer Bauvorlage hat ihr ✕ (auch die im Projektordner erkannten)');
ok(/statistik-bw/.test(await a.locator('.ba-vorlage', { hasText: 'Statistischer Erhebungsbogen' }).getByRole('link', { name: /Online ausfüllen/ }).getAttribute('href') ?? ''), 'Statistik: „Online ausfüllen ↗“ an der Zeile');
ok(await lp.getByRole('button', { name: /Aus dem Projektordner/ }).count() === 1, 'Aus dem Projektordner … immer da – ohne Ordner gesperrt mit Hinweis');
// App-Einstellungen (wie bisher ⚙): eigene Ansicht, ⚙ im Kopf führt hin
await a.locator('.kopf').getByRole('button', { name: 'Einstellungen' }).click(); await a.waitForTimeout(500);
ok(await a.getByRole('textbox', { name: 'Seite der Vordrucke Bayern' }).count() > 0 && /Verwaltung/.test(await a.locator('.kopf .modulname').innerText()), '⚙ im Bauantrag: Verwaltung → Apps → Bauantrag (Quelle der Vordrucke)');
await a.locator('.kopf').getByRole('button', { name: 'Apps' }).click(); await a.locator('.apps-eintrag', { hasText: 'Bauantrag' }).click(); await a.waitForTimeout(500);
await a.locator('.platz-links').getByText('Bauvorlagen & Dokumente', { exact: true }).first().click(); await abf.waitFor();
// 6. Prüfen
await abf.getByRole('button', { name: /Ausdruck/ }).click(); await a.waitForTimeout(400);
const pt = await a.locator('.ba-pruefen').innerText();
ok(/Bauvorlage „.+“ fehlt/.test(pt) && !/Standsicherheitsnachweis/.test(pt) && /Gebäudeklasse fehlt – Vorhaben/.test(pt), 'Prüfen: je fehlender Angabe eine Zeile mit Schritt, Nachgereichtes fehlt nicht');
await a.locator('.ba-pruefen').getByRole('link', { name: 'Grundstück' }).first().click(); await a.waitForTimeout(400);
ok(await a.locator('.ba-schritt .feld', { hasText: 'Gemarkung' }).count() === 1, 'Sprung zum Schritt');
// 6b. Paket als PDF (Entwurf: mit Aufdruck) und Einreichen
await abf.getByRole('button', { name: /Ausdruck/ }).click(); await a.waitForTimeout(400);
const pk = a.locator('.ba-paket');
ok(/Anschreiben an die Bauaufsicht mit Anlagenliste/.test(await pk.innerText()) && /Anlage I\/2/.test(await pk.innerText()), 'Paket: Anschreiben und gewählter Vordruck');
ok(/Eigene Unterlage/.test(await pk.innerText()), 'Paket: mit der eigenen Unterlage');
// Reihenfolge mit Trennblättern (wie bisher): fünf Trennblätter, Titel änderbar mit ↺, Stücke per Drag & Drop umstellen – gemerkt am Antrag
ok(await pk.locator('.ba-paket-liste > li.trenner').count() === 5, 'Reihenfolge mit fünf Trennblättern');
{ const t2 = pk.getByLabel('Titel Trennblatt 2');
  await t2.fill('Lagepläne'); await t2.press('Tab'); await a.waitForTimeout(400);
  ok(await t2.evaluate((x) => x.classList.contains('eigen')) && await pk.getByRole('button', { name: 'Trennblatt 2: Standardtitel' }).count() === 1, 'Trennblatt mit eigenem Titel: markiert, ↺ da');
  await pk.getByRole('button', { name: 'Trennblatt 2: Standardtitel' }).click(); await a.waitForTimeout(400);
  ok(await t2.inputValue() === 'Lageplan und Katasterauszüge', '↺: wieder der Standardtitel');
  const eig = pk.locator('.ba-paket-liste > li', { hasText: 'Eigene Unterlage' }).first(), oben = pk.locator('.ba-paket-liste > li').first();
  const q = await eig.boundingBox(), z = await oben.boundingBox();
  await a.mouse.move(q.x + 8, q.y + q.height / 2); await a.mouse.down(); await a.mouse.move(q.x + 8, q.y + q.height / 2 - 10, { steps: 3 });
  await a.mouse.move(z.x + 8, z.y + 3, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(500);
  const reihe = JSON.parse(((await S()).bauantrag ?? []).find((x) => !x.geloescht).werte.paket_reihe || '[]');
  ok(reihe[0]?.startsWith('e:') && /Eigene Unterlage/.test(await pk.locator('.ba-paket-liste > li').first().innerText()), 'Drag & Drop: eigene Unterlage ganz nach vorn, gemerkt am Antrag'); }
// Ausfertigungen (wie bisher): 3 insgesamt – 2 für die Bauaufsicht, 1 für die Bauherrschaft; alle hintereinander in einem PDF
const seiten = async (antw) => { const { execFileSync } = await import('node:child_process'); const f = '/tmp/ba_seiten.pdf'; (await import('node:fs')).writeFileSync(f, await antw.body());
  return Number(execFileSync('python3', ['-c', 'import sys;from pypdf import PdfReader;print(len(PdfReader(sys.argv[1]).pages))', f], { encoding: 'utf8' })); };
// rechts wie bisher: das Antragspaket als Vorschau (die Vorschau fragt ohne Ausfertigungen – daran unterscheiden sich die Anfragen)
await a.locator('.ba-vorschau canvas').first().waitFor({ timeout: 20000 });
ok(/Antragspaket · \d+ Unterlage/.test(await a.locator('.ba-vorschau').innerText()), 'rechts: Reiter „PDF“ mit dem Antragspaket');
const paket = async () => { const [r] = await Promise.all([a.waitForResponse((x) => x.url().endsWith('/api/bauantrag/paket') && x.request().postDataJSON()?.hintereinander === true), a.waitForEvent('popup'), pk.getByRole('button', { name: 'Paket als PDF' }).click()]);
  for (const p of a.context().pages()) if (p !== a) await p.close(); return r; };
ok(/die eine Ausfertigung geht an die Bauaufsicht/.test(await pk.innerText()), 'eine Ausfertigung: geht an die Bauaufsicht');
await pk.getByRole('checkbox', { name: /Anschreiben an die Bauherrschaft in dieses PDF/ }).uncheck();
const eine = await seiten(await paket());
await pk.getByRole('checkbox', { name: /Anschreiben an die Bauherrschaft in dieses PDF/ }).check();
await pk.getByRole('radio', { name: '3', exact: true }).click(); await a.waitForTimeout(400);
ok(/davon 2 für die Bauaufsicht und 1 für die Bauherrschaft/.test(await pk.innerText()) && /\(2-fach\)/.test(await pk.innerText()), '3 Ausfertigungen: 2 für die Bauaufsicht, 1 für die Bauherrschaft');
const drei = await seiten(await paket());
ok(eine >= 2 && drei > 3 * eine && drei <= 3 * eine + 2, `3 Ausfertigungen hintereinander + Anschreiben an die Bauherrschaft einmal vorne (${eine} Seiten je Ausfertigung → ${drei})`);
await pk.locator('.ba-ausf-frei input').fill('12'); await pk.locator('.ba-ausf-frei input').blur(); await a.waitForTimeout(400);
ok(/davon 11 für die Bauaufsicht/.test(await pk.innerText()), 'freie Zahl: 12 Ausfertigungen');
await pk.getByRole('radio', { name: '1', exact: true }).click(); await a.waitForTimeout(400);
const [pantw] = await Promise.all([a.waitForResponse((r) => r.url().endsWith('/api/bauantrag/paket') && r.request().postDataJSON()?.hintereinander === true), a.waitForEvent('popup'), pk.getByRole('button', { name: 'Paket als PDF' }).click()]);
const pbody = await pantw.body();
ok(pantw.ok() && pbody.subarray(0, 4).toString() === '%PDF', `Paket als PDF (${Math.round(pbody.length / 1024)} KB)`);
for (const p of a.context().pages()) if (p !== a) await p.close();
const fs = await import('node:fs'); fs.writeFileSync('/tmp/ba_paket.pdf', pbody);
{ const { execFileSync } = await import('node:child_process');
  const marken = execFileSync('python3', ['-c', 'import sys;from pypdf import PdfReader;r=PdfReader(sys.argv[1]);print("|".join(o.title for o in r.outline if not isinstance(o, list)))', '/tmp/ba_paket.pdf'], { encoding: 'utf8' });
  ok(/Anschreiben/.test(marken) && /Inhaltsverzeichnis/.test(marken) && /^|\|1 +Antrag und Formulare/.test(marken), 'Paket: Sprungmarken für Anschreiben, Inhaltsverzeichnis und Trennblätter – ' + marken.trim().slice(0, 160)); }
// Elektronisch unterschreiben (sign-me, 06.12.2026): PDF/A laden, unterschrieben zurückgeben – nur mit Unterschrift
ok(!(await pk.locator('.signieren').count()), 'sign-me in Verwaltung → Büro aus: kein Unterschreiben');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'buero', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000b0e01', werte: { signme: true } }] } });
await a.waitForTimeout(1000);
{ const sg = pk.locator('.signieren');
  ok(await sg.getByRole('link', { name: /sign-me öffnen/ }).getAttribute('href') === 'https://cloud.sign-me.de/signature/start', 'sign-me öffnen: das Portal von sign-me');
  const [dl] = await Promise.all([a.waitForEvent('download'), sg.getByRole('button', { name: '1. Als PDF/A laden' }).click()]);
  const pa = fs.readFileSync(await dl.path());
  ok(/\(PDF-A\)\.pdf$/.test(dl.suggestedFilename()) && pa.includes('pdfaid:part') && pa.includes('/OutputIntents'), 'PDF/A geladen: ' + dl.suggestedFilename());
  const { execFileSync } = await import('node:child_process');
  const sigpdf = execFileSync('python3', ['-c', 'import sys;sys.path.insert(0,sys.argv[1]);import test_dienst;sys.stdout.buffer.write(test_dienst.signiertes_pdf())', (fs.existsSync(new URL('../../dienste/dateidienst', import.meta.url)) ? new URL('../..', import.meta.url).pathname : fs.readFileSync('/tmp/pruef/bp_repo.txt', 'utf8').trim()) + '/dienste/dateidienst']);
  const antrag = ((await S()).bauantrag ?? []).find((x) => !x.geloescht);
  const ohne = await a.request.post(B + '/api/bauantrag/unterschrieben', { data: { antrag: antrag.id, name: 'ohne.pdf', inhalt: pbody.toString('base64') } });
  ok(ohne.status() === 409 && /keine elektronische Unterschrift/.test(await ohne.text()), 'ohne Unterschrift: abgelehnt');
  fs.writeFileSync('/tmp/Bauantrag unterschrieben.pdf', sigpdf);
  const [wahl] = await Promise.all([a.waitForEvent('filechooser'), sg.getByRole('button', { name: '3. Unterschrieben zurückgeben …' }).click()]);
  await wahl.setFiles('/tmp/Bauantrag unterschrieben.pdf'); await a.waitForTimeout(2500);
  ok(/qualifiziert unterschrieben von Max Muster am 06\.12\.2026 \(Zertifikat von Test-CA qualifiziert\)/.test(await sg.locator('.signiert').innerText()), 'zurück: ' + (await sg.innerText()).split('\n').slice(-2).join(' | '));
}
const er = a.locator('.ba-einreichen');
{ const r = er.getByRole('radio', { name: 'über das Bauportal des Landes' });
  if (await r.count()) await r.click(); else { await er.locator('.feld', { hasText: 'Weg' }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'über das Bauportal des Landes' }).click(); }
  await a.waitForTimeout(300);
  ok(/Elektronisch unterschrieben: Bauantrag unterschrieben\.pdf/.test(await er.innerText()), 'digital einreichen: das unterschriebene Paket steht dabei'); }
await er.locator('.feld', { hasText: 'Aktenzeichen' }).locator('input').fill('63-0815/26');
await er.getByRole('button', { name: 'Als eingereicht vermerken' }).click(); await a.waitForTimeout(600);
const ant = ((await S()).bauantrag ?? []).find((x) => !x.geloescht);
ok(ant.werte.stand === 'eingereicht' && ant.werte.aktenzeichen === '63-0815/26' && ant.werte.eingereicht_am, 'Einreichen: Stand eingereicht, Datum und Aktenzeichen am Antrag');
ok(/Az\. 63-0815\/26/.test(await er.locator('.ba-verlauf').innerText()), 'Einreichung im Verlauf');
await teil(/Grundstück/); await a.waitForTimeout(300);
ok(await a.locator('.ba-fest').count() === 1 && await a.locator('.ba-schritt .feld', { hasText: 'Gemarkung' }).locator('input').getAttribute('readonly') !== null, 'eingereicht: Angaben stehen fest');
{ const prj = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt', art: 'aendern', objektId: prj.id, werte: { gemarkung: 'Borbeck' } }] } }); await a.waitForTimeout(600);
  ok(await a.locator('.ba-schritt .feld', { hasText: 'Gemarkung' }).locator('input').inputValue() === 'Altenessen', 'eingereicht: Stand beim Einreichen gilt, auch wenn sich das Projekt ändert');
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt', art: 'aendern', objektId: prj.id, werte: { gemarkung: 'Altenessen' } }] } }); await a.waitForTimeout(300); }
await abf.getByRole('button', { name: /Ausdruck/ }).click(); await a.waitForTimeout(300);
// 7. Alles offen: Nachreichen mit Frist
await a.getByTitle('Zur Startseite').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(700);
await a.getByRole('tab', { name: /Alles offen/ }).first().click(); await a.waitForTimeout(500);   // die App merkt sich die letzte Ansicht
const n = a.locator('.ao-zeile', { hasText: 'Standsicherheitsnachweis' });
ok(await n.count() === 0, 'Alles offen: Nachreichen erst 7 Tage vor der Frist (Zu-tun-Regel wie bisher)');
{ const r = ((await S()).zutun_regel ?? []).find((x) => x.werte.regel === 'nachreichen');
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'zutun_regel', art: 'aendern', objektId: r.id, werte: { wert: 365, an: true } }   /* ab Werk aus (zurückhaltend voreingestellt) */] } }); await a.waitForTimeout(600); }
// mk steht nicht im Team des Musterprojekts – „Alle Projekte“ zeigt es
{ const alle = a.getByRole('radio', { name: 'Alle Projekte' }).or(a.getByRole('button', { name: 'Alle Projekte' })).first(); if (await alle.count()) { await alle.click(); await a.waitForTimeout(500); } }
ok(await n.count() === 1 && /15\.01\./.test(await n.innerText()), 'Alles offen: Nachreichen mit Frist (Regel 365 Tage vorher)');
await n.locator('.ao-inhalt').click(); await a.waitForTimeout(300);
await a.locator('.platz-rechts').getByRole('button', { name: 'Öffnen' }).click(); await a.waitForTimeout(800);
ok(await a.locator('.ba-vorlage').count() === 14, 'Öffnen führt zu den Bauvorlagen');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
