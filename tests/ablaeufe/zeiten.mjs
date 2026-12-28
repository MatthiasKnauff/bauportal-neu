// App Zeiten (wie bisher): Mein Tag – Zeiten anlegen und ändern (Takt, Überschneidung), Kommen/Gehen/Pause, Bestätigen und wieder
// öffnen; Woche; Monat – Urlaub eintragen, Zeitkonto; Arbeitszeitmodell der Büroleitung. Läuft nach f2.mjs.
import { chromium } from 'playwright';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// Standardvertretung in der Personalakte (07.12.2026): bei jeder Abwesenheit vorgeschlagen
const S0 = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
const ichId = S0.benutzer.find((b) => b.werte.anmeldename === 'mk').id, andere = S0.benutzer.find((b) => !b.geloescht && b.werte.anmeldename !== 'mk');
const akte = S0.personal_person.find((p) => p.werte.benutzer === ichId);
ok(!!akte && !!andere, 'Personalakte und eine zweite Person da');
await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'personal_person', art: 'aendern', objektId: akte.id, werte: { vertretung: andere.id } }] } });
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Zeiten$/ }) }).click();
const M = a.locator('.platz-mitte');
await M.locator('.zt-zahlen').waitFor();
const zahl = async (t) => (await M.locator('.zt-zahlen span', { hasText: t }).locator('b').innerText());
// einen Arbeitstag wählen (Mi 02.12.2026 – fest, damit der Test nicht vom Wochentag abhängt)
const iso = (t) => { const m = /(\d\d)\.(\d\d)\.(\d\d)/.exec(t); return `20${m[3]}-${m[2]}-${m[1]}`; };
for (let i = 0; i < 400; i++) { const t = iso(await M.locator('.zt-datum').innerText()); if (t === '2026-12-02') break; await M.getByRole('button', { name: t > '2026-12-02' ? 'Tag davor' : 'Tag danach' }).click(); }
ok(await zahl('Soll') === '8:00', 'Mittwoch: Soll 8:00');
await M.getByRole('button', { name: '＋ Zeit' }).click(); await a.waitForTimeout(300);
const zeilen = M.locator('.zt-zeiten tbody tr[data-id]:not(.zt-neu)');
ok(await zeilen.count() === 0 && await M.locator('.zt-neu').count() === 1, 'neue Zeile – gespeichert erst mit der ersten Angabe');
let von = M.locator('.zt-neu td').nth(0).locator('input');
await von.fill('807'); await von.press('Tab'); await a.waitForTimeout(300);
ok(await zeilen.count() === 1, 'Zeit angelegt');
const bis = zeilen.first().locator('td').nth(1).locator('input');
await bis.fill('12:02'); await bis.press('Tab'); await a.waitForTimeout(300);
ok(await zeilen.first().locator('td').nth(0).locator('input').inputValue() === '08:00' && await zeilen.first().locator('td').nth(1).locator('input').inputValue() === '12:00', 'auf den Takt gerundet: 08:00–12:00');
await M.getByRole('button', { name: '＋ Zeit' }).click(); await a.waitForTimeout(300);
await M.locator('.zt-neu td').nth(0).locator('input').fill('12:30'); await M.locator('.zt-neu td').nth(0).locator('input').press('Tab'); await a.waitForTimeout(300);
const z2 = zeilen.nth(1);
await z2.locator('td').nth(1).locator('input').fill('17'); await z2.locator('td').nth(1).locator('input').press('Tab'); await a.waitForTimeout(300);
await z2.locator('td').nth(3).getByRole('button').click(); await a.getByRole('option', { name: 'LPh 8 Objektüberwachung' }).click(); await a.waitForTimeout(300);
ok(await zahl('Projekte') === '8:30' && await zahl('Ist') === '8:30', `zwei Zeiten: Projekte ${await zahl('Projekte')}, Ist ${await zahl('Ist')} (Pause 30 aus der Lücke)`);
// Überschneidung: die geänderte behält ihre Zeit
await zeilen.nth(1).locator('td').nth(0).locator('input').fill('11'); await zeilen.nth(1).locator('td').nth(0).locator('input').press('Tab'); await a.waitForTimeout(300);
ok(await zeilen.first().locator('td').nth(1).locator('input').inputValue() === '11:00', 'Überschneidung: die erste endet jetzt um 11:00');
await a.getByRole('button', { name: /^Zurück/ }).first().click(); await a.waitForTimeout(300);
ok(await zeilen.first().locator('td').nth(1).locator('input').inputValue() === '12:00', 'Rückgängig: in einem Schritt wieder 12:00');
// Kommen fest → Ist danach
const kommen = M.locator('.zt-arbeitszeit label', { hasText: 'Kommen' }).locator('input');
await kommen.fill('7:45'); await kommen.press('Tab'); await a.waitForTimeout(300);
ok(await zahl('Ist') === '8:30', 'Kommen 07:45: die Viertelstunde bis zur ersten Zeit zählt wie bisher als Pause – Ist ' + await zahl('Ist'));
await M.getByRole('button', { name: 'Tag bestätigen' }).click(); await a.waitForTimeout(300);
ok(/Bestätigt am/.test(await M.innerText()) && await M.getByRole('button', { name: '＋ Zeit' }).count() === 0, 'bestätigt: fest, kein „＋ Zeit“');
ok(/\+0:30/.test(await zahl('Saldo')), 'Saldo nach dem Bestätigen +0:30: ' + await zahl('Saldo'));
await a.screenshot({ path: '/tmp/pruef/zeiten-tag.png' });
// Woche
await a.locator('.platz-links').getByText('Woche', { exact: true }).click(); await a.waitForTimeout(300);
ok(/✓ bestätigt/.test(await M.innerText()) && /Projektzeiten der Woche/.test(await M.innerText()), 'Woche: Tag bestätigt, Projektzeiten');
ok(/Mein Arbeitszeitmodell/.test(await (async () => { await a.locator('.platz-links').getByText('Monat & Urlaub', { exact: true }).click(); await a.waitForTimeout(300); return M.innerText(); })()), 'Monat: mein Arbeitszeitmodell zu sehen (14.12.2026)');
// Monat: Urlaub 21.–23.12.
await a.locator('.platz-links').getByText('Monat & Urlaub', { exact: true }).click(); await a.waitForTimeout(300);
const zelle = (n) => M.locator('.zt-zelle').filter({ has: a.locator('b', { hasText: new RegExp(`^${n}$`) }) }).first();
await zelle(21).click(); await zelle(23).click({ modifiers: ['Shift'] });
await M.getByRole('button', { name: 'Beantragen …' }).click();
{ const d = a.getByRole('dialog', { name: 'Abwesenheit beantragen' }); ok(/3 Arbeitstage/.test(await d.innerText()), 'Antrag: 3 Arbeitstage');
  ok(await d.getByLabel('Vertretung').inputValue() === andere.werte.name, 'Vertretung vorgeschlagen: die Standardvertretung aus der Personalakte (' + await d.getByLabel('Vertretung').inputValue() + ')');
  await d.getByLabel('Vertretung').fill('Kollegin'); await d.getByLabel('Vertretung').press('Tab'); await d.getByRole('button', { name: 'Beantragen' }).click(); await a.waitForTimeout(300); }
ok(/beantragt/.test(await zelle(22).innerText()) && /Meine Anträge/.test(await M.innerText()), 'beantragt: im Kalender und unter „Meine Anträge“');
// Büroleitung entscheidet
await a.locator('.platz-links').getByText('Urlaubsanträge', { exact: true }).click(); await a.waitForTimeout(500);
ok(/Resturlaub \d{4}: 30 Tage, davon 3 beantragt/.test(await M.innerText()) && /Vertretung: Kollegin/.test(await M.innerText()), 'Urlaubsanträge: Resturlaub, beantragt, Vertretung');
await M.getByRole('button', { name: 'Genehmigen' }).click(); await a.waitForTimeout(800);
ok(/Entschieden/.test(await M.innerText()) && /genehmigt/.test(await M.innerText()), 'genehmigt');
await a.locator('.platz-links').getByText('Monat & Urlaub', { exact: true }).click(); await a.waitForTimeout(500);
const konto = await M.locator('.kos-karte', { hasText: 'Zeitkonto' }).innerText();
// wie viele der drei Tage schon vorbei sind, hängt vom Tag ab, an dem der Ablauf läuft
const vorbei = [21, 22, 23].filter((n) => new Date().getDate() >= n).length;
ok(new RegExp(`genommen\\s+${vorbei}\\s`).test(konto) && new RegExp(`geplant\\s+${3 - vorbei}\\s`).test(konto) && /übrig\s+27/.test(konto), `genehmigt: im Kalender eingetragen, genommen ${vorbei}, geplant ${3 - vorbei}, übrig 27 – ` + konto.replace(/\s+/g, ' '));
ok(/Urlaub/.test(await zelle(22).innerText()), 'Kalender zeigt Urlaub: ' + (await zelle(22).innerText()).replace(/\s+/g, ' '));
await a.screenshot({ path: '/tmp/pruef/zeiten-monat.png' });
// Büroleitung: Arbeitszeitmodell
await a.locator('.platz-links').getByText('Arbeitszeitmodelle', { exact: true }).click(); await a.waitForTimeout(300);
ok(await M.locator('table').count() >= 1, 'Arbeitszeitmodelle: Tabelle');
// die Einstellungen stehen unter Verwaltung → Apps (wie bisher) – ⚙ in der App führt dorthin
await a.getByRole('button', { name: 'Einstellungen', exact: true }).click(); await a.waitForTimeout(600);
ok(await a.locator('.platz-links').getByText('Büro & Standort', { exact: true }).count() === 1, '⚙ führt in die Verwaltung (Apps → Zeiten)');
ok(/Arbeitszeit je Wochentag/.test(await a.locator('main').innerText()), 'Einstellungen: Arbeitszeit je Wochentag');
{ const fr = a.locator('.zt-az tr', { hasText: /^Fr/ }).locator('input').nth(1); ok(await fr.inputValue() === '14:00', 'Freitag bis 14:00 ab Werk');
  await fr.fill('15'); await fr.press('Tab'); await a.waitForTimeout(300);
  ok(await a.locator('.zt-az tr', { hasText: /^Fr/ }).locator('input').nth(1).inputValue() === '15:00', 'Freitag bis 15:00 geändert'); }
await a.screenshot({ path: '/tmp/pruef/zeiten-einst.png' });
// Vorschläge aus dem Puls (wie bisher): Minuten am 01.12. nachgestellt – Bautagebuch im Musterprojekt 08:00–10:00, LV 10:00–11:00
{ const { execFileSync } = await import('node:child_process');
  const ich = (await (await a.request.get('http://localhost:8000/api/zustand')).json()).benutzer.id;
  const pr = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.projekt[0].id;
  const werte = [];
  for (let m = 480; m < 660; m++) werte.push(`('${ich}', '2026-12-01 ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}', '${m < 600 ? 'bautagebuch' : 'ava'}', '${m < 600 ? 'tag' : 'lv'}', '${pr}')`);
  execFileSync('psql', ['-h', '/tmp/pg', '-p', '5433', '-U', 'postgres', '-d', 'bp_dev', '-q', '-c', `insert into kern_zeitpuls values ${werte.join(',')}`]);
  await a.goto('http://localhost:8000/?app=zeiten'); await a.waitForTimeout(1200);
  await a.locator('.platz-links').getByText('Mein Tag', { exact: true }).click(); await a.waitForTimeout(300);
  for (let i = 0; i < 40; i++) { const t = iso(await M.locator('.zt-datum').innerText()); if (t === '2026-12-01') break; await M.getByRole('button', { name: t > '2026-12-01' ? 'Tag davor' : 'Tag danach' }).click(); }
  await M.locator('.zt-vorschlag').first().waitFor({ timeout: 5000 });
  const v = await M.locator('.zt-vorschlag').allInnerTexts();
  ok(v.length === 2 && /08:00\s+10:00/.test(v[0]) && /LPh 8/.test(v[0]) && /Bautagebuch/.test(v[0]) && /LPh 6/.test(v[1]), 'zwei Vorschläge: 08–10 Bautagebuch (LPh 8), 10–11 LV (LPh 6)');
  ok(await zahl('Projekte') === '0:00', 'Vorschläge zählen noch nicht');
  // Bestätigen nimmt die Vorschläge nicht mit (14.12.2026); nach dem Wiederöffnen sind sie wieder da
  await M.getByRole('button', { name: 'Tag bestätigen' }).click(); await a.waitForTimeout(400);
  ok(await zahl('Projekte') === '0:00' && await M.locator('.zt-vorschlag').count() === 0, 'bestätigt: Vorschläge nicht übernommen');
  await M.getByRole('button', { name: 'Noch einmal bearbeiten' }).click(); await a.waitForTimeout(400);
  ok(await M.locator('.zt-vorschlag').count() === 2, 'wieder geöffnet: die zwei Vorschläge stehen wieder da');
  { const t = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.zeit_tag.find((x) => x.werte.tag === '2026-12-01' && !x.geloescht);   // Kommen/Gehen des Bestätigens wieder leer – weiter wie vorher
    await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'zeit_tag', art: 'aendern', objektId: t.id, werte: { kommen: '', gehen: '', pause: null } }] } }); await a.waitForTimeout(600); }
  // freier Eintrag (14.12.2026; als kleines Fenster mit Vorschlägen aus dem Büro 16.12.2026): „Frei …“ legt ein Kärtchen an, × nimmt es wieder weg
  await M.getByRole('button', { name: 'Frei …' }).click();
  { const d = a.getByRole('dialog', { name: 'Freier Eintrag' }); await d.waitFor(); const f = d.getByRole('textbox', { name: 'Freier Text' });
    await f.fill('Fortbildung Brandschutz'); await f.press('Enter'); await a.waitForTimeout(400); }
  ok(await M.locator('.zs-karte', { hasText: 'Fortbildung Brandschutz' }).count() === 1, 'freies Kärtchen neben „Büro“');
  await M.getByRole('button', { name: 'Fortbildung Brandschutz entfernen' }).click(); await a.waitForTimeout(400);
  ok(await M.locator('.zs-karte', { hasText: 'Fortbildung Brandschutz' }).count() === 0, '× nimmt das Kärtchen weg');
  // Vorschläge aus dem Büro: was schon frei eingetragen wurde, steht beim Tippen darunter
  { const t = crypto.randomUUID(), ich = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.benutzer.find((b) => b.werte.anmeldename === 'mk');
    await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'zeit_eintrag', art: 'anlegen', objektId: t, werte: { benutzer: ich.id, tag: '2026-11-03', von: '08:00', bis: '09:00', art: 'buero', notiz: 'Akquise Messe' } }] } }); }
  await M.getByRole('button', { name: 'Frei …' }).click();
  { const d = a.getByRole('dialog', { name: 'Freier Eintrag' }); await d.waitFor(); const f = d.getByRole('textbox', { name: 'Freier Text' });
    await f.fill('akq'); await a.waitForTimeout(600);
    ok(await a.getByRole('option', { name: /Akquise Messe/ }).count() === 1, 'Frei …: Vorschlag aus dem Büro beim Tippen');
    await a.getByRole('option', { name: /Akquise Messe/ }).click(); await a.waitForTimeout(400); }
  ok(await M.locator('.zs-karte', { hasText: 'Akquise Messe' }).count() === 1, 'Vorschlag gewählt: Kärtchen angelegt');
  await M.getByRole('button', { name: 'Akquise Messe entfernen' }).click(); await a.waitForTimeout(300);
  // × auch an den Projekten der letzten zwei Wochen (nicht am gewählten)
  ok(await M.locator('.zs-karte', { hasText: 'Büro' }).first().getByRole('button').count() === 0, 'Büro bleibt fest (ohne ×)');
  // ein Kärtchen je Projekt (17.12.2026, statt „＋ Projekt …“): beim Loslassen fragt eine kleine Liste am Eintrag nach der Tätigkeit
  { ok(await M.getByRole('button', { name: '＋ Projekt …' }).count() === 0, 'kein „＋ Projekt …“ mehr');
    if (await a.locator('.projektwahl-knopf').count()) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click(); await a.waitForTimeout(500); }   // das gewählte Projekt steht immer als Kärtchen da
    const k = M.locator('.zs-karte:not(.pause):not(.zs-frei)').filter({ hasNotText: /^Büro/ }).first();
    if (await k.count()) {
      // in den letzten zwei Wochen zwei verschiedene Tätigkeiten beim Projekt – dann wird gefragt
      const S0 = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte, mk = S0.benutzer.find((b) => b.werte.anmeldename === 'mk'), pr = S0.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
      const gestern = new Date(Date.now() - 86400000).toLocaleDateString('sv'), h1 = crypto.randomUUID(), h2 = crypto.randomUUID();
      await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [[h1, 'lph2', '07:00', '07:30'], [h2, 'lph3', '07:30', '08:00']].map(([id, art, von, bis]) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'zeit_eintrag', art: 'anlegen', objektId: id, werte: { benutzer: mk.id, tag: gestern, von, bis, projekt: pr.id, art } })) } }); await a.waitForTimeout(600);
      const vorher = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.zeit_eintrag.filter((x) => !x.geloescht).length;
      const kb = await k.boundingBox(), bb = await M.locator('.zs-bahn').first().boundingBox();
      await a.mouse.move(kb.x + 10, kb.y + kb.height / 2); await a.mouse.down(); await a.mouse.move(bb.x + bb.width * 0.85, bb.y + bb.height / 2, { steps: 10 }); await a.mouse.up(); await a.waitForTimeout(600);
      const l = a.getByRole('listbox', { name: 'Tätigkeit' });
      ok(await l.count() === 1, 'Projekt losgelassen: Liste „Tätigkeit“ am neuen Eintrag');
      if (await l.count()) { await a.getByRole('option', { name: /LPh 8/ }).click(); await a.waitForTimeout(500); }
      const neu = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.zeit_eintrag.filter((x) => !x.geloescht);
      ok(neu.length === vorher + 1 && neu.some((x) => x.werte.art === 'lph8' && x.werte.tag === '2026-12-01'), 'Eintrag mit der gewählten Tätigkeit (LPh 8)');
      for (let i = 0; i < 2; i++) { await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(400); }
      await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [h1, h2].map((id) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'zeit_eintrag', art: 'loeschen', objektId: id })) } }); await a.waitForTimeout(400);
    } else ok(false, 'kein Projektkärtchen zum Ziehen'); }
  await M.locator('.zt-vorschlag').nth(1).getByRole('button', { name: 'Vorschlag verwerfen' }).click(); await a.waitForTimeout(300);
  ok(await M.locator('.zt-vorschlag').count() === 1, 'verworfen: einer bleibt');
  await M.locator('.zt-vorschlag').first().getByTitle('Vorschlag übernehmen').click(); await a.waitForTimeout(300);
  ok(await M.locator('.zt-vorschlag').count() === 0 && await zahl('Projekte') === '2:00', 'übernommen: 2:00 Projektzeit');
  await a.screenshot({ path: '/tmp/pruef/zeiten-vorschlag.png' }); }
// Zeitstrahl (wie bisher): Block im Strahl, ziehen verschiebt im Takt, Vorschlag nach oben ziehen übernimmt, Klick in eine Lücke: Pause
{ await M.getByRole('button', { name: 'Tag danach' }).click(); await a.waitForTimeout(300);   // 02.12. ist bestätigt: 01.12 → 02.12 → zurück wäre fest; wir bleiben am 02.12.?
  await M.getByRole('button', { name: 'Tag davor' }).click(); await a.waitForTimeout(300);
  const blk = M.locator('.zs-bahn').first().locator('.zs-b:not(.zs-p)').first();
  ok(await blk.count() === 1 && /M-001/.test(await blk.innerText()), 'Zeitstrahl: Block in der Projektfarbe mit Namen');
  const bb = await blk.boundingBox(), bahn = await M.locator('.zs-bahn').first().boundingBox();
  const proStunde = bahn.width / ((await M.locator('.zs-stunden span').count()) - 1);
  await a.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await a.mouse.down(); await a.mouse.move(bb.x + bb.width / 2 + proStunde, bb.y + bb.height / 2, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(400);
  ok(/09:00–11:00/.test(await M.locator('.zs-bahn').first().locator('.zs-b:not(.zs-p)').first().innerText()), 'eine Stunde nach rechts gezogen: 09:00–11:00 – ' + (await M.locator('.zs-bahn').first().locator('.zs-b:not(.zs-p)').first().innerText()).replace(/\s+/g, ' '));
  // Ende am rechten Rand ziehen – auch wenn die Gehen-Linie genau dort liegt (Matthias 03.12.: Balken größer/kleiner)
  { const g = await M.locator('.zs-bahn').first().locator('.zs-b:not(.zs-p) .zs-griff.r').first().boundingBox();
    await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await a.mouse.down(); await a.mouse.move(g.x + g.width / 2 + proStunde, g.y + g.height / 2, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(400);
    const t = (await M.locator('.zs-bahn').first().locator('.zs-b:not(.zs-p)').first().innerText()).replace(/\s+/g, ' ');
    ok(/09:00–12:00/.test(t), 'rechten Rand gezogen: 09:00–12:00 – ' + t);
    const l = await M.locator('.zs-bahn').first().locator('.zs-b:not(.zs-p) .zs-griff.l').first().boundingBox();
    await a.mouse.move(l.x + l.width / 2, l.y + l.height / 2); await a.mouse.down(); await a.mouse.move(l.x + l.width / 2 + proStunde, l.y + l.height / 2, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(400);
    ok(/10:00–12:00/.test(await M.locator('.zs-bahn').first().locator('.zs-b:not(.zs-p)').first().innerText()), 'linken Rand gezogen: 10:00–12:00'); }
  // Abstand zum Rand der Mitte (Matthias 03.12.) – einheitlich am Rahmen (--mitte-rand)
  { const s = await M.boundingBox(), d = await M.locator('.zt-leiste').first().boundingBox();
    ok(d.x - s.x >= 12, 'Inhalt mit Abstand zum Rand: ' + Math.round(d.x - s.x) + ' px'); }
  // Klick in die Lücke um 13 Uhr: Menü mit Pause
  await a.mouse.click(bahn.x + proStunde * 6.2, bahn.y + bahn.height / 2); await a.waitForTimeout(200);
  await a.getByRole('menuitem', { name: /Pause hier/ }).click(); await a.waitForTimeout(300);
  ok(await M.locator('.zs-p').count() === 1, 'Pause im Strahl gesetzt');
  await a.screenshot({ path: '/tmp/pruef/zeiten-strahl.png' });
  // Zoom (wie bisher): Ganzer Tag, ＋, Arbeitszeit setzt zurück
  const zz = M.locator('.zs-zoom');
  await zz.getByRole('button', { name: 'Ganzer Tag' }).click(); ok(/00:00–23:59/.test(await zz.innerText()), 'Zoom: ganzer Tag');
  await zz.getByRole('button', { name: 'Vergrößern' }).click(); ok(/(\d\d:\d\d)–(\d\d:\d\d)/.test(await zz.innerText()) && !/00:00–23:59/.test(await zz.innerText()), 'Zoom: ＋ vergrößert – ' + (await zz.locator('small').innerText()));
  await zz.getByRole('button', { name: 'Arbeitszeit' }).click(); ok(/07:00–18:00/.test(await zz.innerText()), 'Zoom: Arbeitszeit – ' + (await zz.locator('small').innerText()));
  // Mausrahmen (wie bisher): über beide Bahnen aufziehen markiert Zeit, Pause und Vorschlag – Entf löscht in einem Schritt, Zurück holt alles
  { const ob = await M.locator('.zs-bahn').first().boundingBox(), vb = await M.locator('.zs-vb').first().boundingBox();
    await a.mouse.move(ob.x + 4, ob.y + 4); await a.mouse.down(); await a.mouse.move(ob.x + ob.width - 4, vb.y + vb.height - 4, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(200);
    ok(await M.locator('.zs-b.mark').count() === 3, 'Rahmen: 3 markiert (Zeit, Pause, Vorschlag) – ' + await M.locator('.zs-b.mark').count());
    await a.keyboard.press('Delete'); await a.waitForTimeout(500);
    ok(await M.locator('.zs-bahn').first().locator('.zs-b').count() === 0 && await M.locator('.zs-vb .zs-b').count() === 0, 'Entf: alle drei weg – ' + await M.locator('.zs-bahn').first().locator('.zs-b').count() + '/' + await M.locator('.zs-vb .zs-b').count() + ' ' + await a.evaluate(() => document.activeElement?.outerHTML.slice(0, 80)));
    await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(500);
    ok(await M.locator('.zs-bahn').first().locator('.zs-b').count() === 2 && await M.locator('.zs-vb .zs-b').count() === 1, 'Zurück: in einem Schritt wieder da'); } }
// Woche: eine Zeit auf einen anderen Tag ziehen (wie bisher) – auf einen bestätigten Tag nicht
{ await a.locator('.platz-links').getByText('Woche', { exact: true }).click(); await a.waitForTimeout(500);
  const von = M.locator('.zs-bahn[data-tag="2026-12-01"] .zs-b:not(.zs-p)').first(), ziel = M.locator('.zs-bahn[data-tag="2026-12-03"]');
  const b = await von.boundingBox(), z = await ziel.boundingBox();
  await a.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await a.mouse.down(); await a.mouse.move(b.x + b.width / 2, z.y + z.height / 2, { steps: 8 }); await a.mouse.up(); await a.waitForTimeout(500);
  const sch = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.zeit_eintrag.filter((x) => !x.geloescht && x.werte.von === '10:00' && x.werte.bis === '12:00');
  ok(sch.length === 1 && sch[0].werte.tag === '2026-12-03', 'Woche: 10:00–12:00 vom 01.12. auf den 03.12. gezogen – ' + sch.map((x) => x.werte.tag).join(','));
  await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(500);
  const z2 = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.zeit_eintrag.filter((x) => !x.geloescht && x.werte.von === '10:00' && x.werte.bis === '12:00');
  ok(z2.length === 1 && z2[0].werte.tag === '2026-12-01', 'Rückgängig in einem Schritt'); }
// Mitarbeiter:innen (wie bisher): wer ist wann weg – Monat, eigene Zeile zuerst
{ await a.getByRole('tab', { name: 'Mitarbeiter:innen', exact: true }).click(); await a.waitForTimeout(900);
  const t = M.locator('.zt-team'); ok(await t.count() === 1 && await t.locator('tbody tr').count() >= 1, 'Mitarbeiter:innen: Kalender mit ' + await t.locator('tbody tr').count() + ' Person(en)');
  ok(await t.locator('thead th').count() >= 30, 'eine Spalte je Tag');
  const w = await M.evaluate((m) => m.scrollWidth <= m.clientWidth + 1); ok(w, 'kein waagerechter Rollbalken'); await a.screenshot({ path: '/tmp/pruef/zeiten-team.png' }); }
// Abwesenheit anklicken (wie bisher): Tage zurückgeben ab dem angeklickten Tag, Rückgängig holt sie zurück
{ const snap = async () => (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const ich = (await snap()).benutzer.find((x) => x.werte.anmeldename === 'mk').id;
  const befehle = ['2026-12-28', '2026-12-29', '2026-12-30'].map((tag) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'zeit_tag', art: 'anlegen', objektId: crypto.randomUUID(), werte: { benutzer: ich, tag, abw: 'frei' } }));
  await a.request.post('http://localhost:8000/api/befehle', { data: { befehle } });
  await a.reload(); await a.getByRole('tab', { name: 'Mitarbeiter:innen', exact: true }).click(); await M.locator('.zt-team').waitFor(); await a.waitForTimeout(600);
  const zelle = M.locator('.zt-team tbody tr').first().locator('td').nth(29);
  ok(/Klick: zurücknehmen/.test(await zelle.getAttribute('title') ?? ''), 'Abwesenheit im Kalender anklickbar');
  await zelle.click(); const d = a.getByRole('dialog', { name: /Frei/ }); await d.waitFor({ timeout: 5000 }).catch(() => {});
  ok(await d.count() === 1 && /28\.12\.2026 – 30\.12\.2026/.test(await d.innerText()), 'Fenster: Frei mit dem ganzen Zeitraum – ' + (await d.count() ? (await d.innerText()).replace(/\s+/g, ' ').slice(0, 160) : 'keins'));
  await d.getByRole('button', { name: '2 Tage zurückgeben' }).click(); await a.waitForTimeout(1200);
  const tage = async () => (await snap()).zeit_tag.filter((x) => !x.geloescht && x.werte.benutzer === ich && x.werte.tag >= '2026-12-28' && x.werte.tag <= '2026-12-30').map((x) => `${x.werte.tag.slice(8)}:${x.werte.abw || '-'}`).sort().join(' ');
  ok(await tage() === '28:frei 29:- 30:-', 'ab dem angeklickten Tag zurückgegeben: ' + await tage());
  await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(1200);
  ok(await tage() === '28:frei 29:frei 30:frei', 'Rückgängig: wieder frei – ' + await tage());
  await M.locator('.zt-team tbody tr').first().locator('td').nth(28).click(); const d2 = a.getByRole('dialog', { name: /Frei/ }); await d2.waitFor({ timeout: 5000 }).catch(() => {});
  await d2.getByRole('radio', { name: 'Löschen' }).click(); await d2.getByRole('button', { name: 'Löschen', exact: true }).click(); await a.waitForTimeout(1200);
  ok(await tage() === '28:- 29:- 30:-', 'Löschen: alle Tage frei – ' + await tage()); }
// Auswertung (Büroleitung): Stunden je Projekt und Leistungsphase, Excel
{ const sch = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte, mk = sch.benutzer.find((x) => x.werte.anmeldename === 'mk'), pr = sch.projekt[0];
  await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'zeit_eintrag', art: 'anlegen', objektId: crypto.randomUUID(),
    werte: { benutzer: mk.id, tag: '2026-11-30', von: '08:00', bis: '10:30', projekt: pr.id, art: 'lph5', notiz: 'Auswertung', quelle: 'hand' } }] } });
  await a.getByRole('tab', { name: 'Auswertung', exact: true }).click(); await a.waitForTimeout(1200);
  const z = a.locator('.platz-mitte tbody tr', { hasText: String(pr.werte.name) }).first();
  ok(await z.count() === 1 && /2,5/.test(await z.innerText()), 'Auswertung: Projekt mit Stunden in LPh 5 – ' + (await z.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120));
  const [dl] = await Promise.all([a.waitForEvent('download'), a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Excel' }).click()]);
  ok(/^Projektzeiten .*\.xlsx$/.test(dl.suggestedFilename()), 'Excel: ' + dl.suggestedFilename());
  // Arbeitszeitnachweis (wie bisher): Monat im Menü wählen
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Arbeitszeitnachweis/ }).click();
  const [dn] = await Promise.all([a.waitForEvent('download'), a.getByRole('menuitem').first().click()]);
  ok(/^Arbeitszeitnachweis \d{4}-\d\d\.xlsx$/.test(dn.suggestedFilename()), 'Arbeitszeitnachweis: ' + dn.suggestedFilename());
  const n = await (await a.request.get('http://localhost:8000/api/zeiten/nachweis?monat=2026-12')).json();
  ok(n.zeilen[0][0] === 'Mitarbeiter:in' && n.zeilen.some((z) => z[1] === '02.12.2026' && z[9] === 'ja'), 'Nachweis: bestätigter Tag mit Kommen/Gehen – ' + JSON.stringify(n.zeilen.find((z) => z[1] === '02.12.2026'))); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
