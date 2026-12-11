// AVA: Türliste und Fensterliste (getrennt, 07.12.2026) – Liste anlegen, Türen eintragen, ins LV (gleiche Ausführung = eine Position), Abgleich; Fenster für sich ins LV
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(300);
const leiste = a.getByRole('toolbar').first();
ok(await a.locator('.tl-listen, .tl-leiste').count() === 0, 'keine Zeile über der Tabelle (Wunsch 06.12.: verschiebt alles)');
// Wunsch 07.12.2026: noch keine Liste – „＋ Tür / Fenster“ legt sie selbst an (sonst hätte „Liste“ im Dialog keine Wahl)
const listen = async () => (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.tuerliste.filter((x) => !x.geloescht).length;
ok(await listen() === 0, 'vorher keine Liste');
// drei Türen über „+ Tür / Fenster“
// ohne Vordialog (Wunsch 08.12.2026): der Knopf legt die Zeile sofort an und zeigt ihre Karte mit dem Türbauer; die Angaben setzt der Test über die Schnittstelle
const tuerenJetzt = async () => ((await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte.tuer ?? []).filter((x) => !x.geloescht);
const neu = async (nr, art, din, knopf = 'Tür') => {
  const vor = new Set((await tuerenJetzt()).map((x) => x.id));
  await leiste.getByRole('button', { name: knopf, exact: true }).click(); await a.waitForTimeout(500);
  ok(await a.getByRole('dialog').count() === 0, `„${knopf}“: kein Fenster „anlegen“ davor`);
  ok(await listen() === 1, 'die erste Liste ist angelegt');
  const da = (await tuerenJetzt()).filter((x) => !vor.has(x.id));
  ok(da.length === 1, 'genau eine neue Zeile'); if (!da.length) return;
  ok(await a.locator('.tuerbau, .fensterbau').count() >= 1, 'rechts steht gleich der Bauer');
  await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'tuer', art: 'aendern', objektId: da[0].id, werte: { nr, art, ...(din ? { din } : {}) } }] } }); await a.waitForTimeout(400);
};
await a.screenshot({ path: '/tmp/pruef/tueren0.png' });
await neu('T01', 'Innentür', 'DIN L'); await neu('T02', 'Innentür', 'DIN L'); await neu('T04', 'Haustür');
ok(await a.locator('.platz-mitte tbody tr').count() >= 3, 'drei Zeilen in der Türliste');
{ const k = a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'In LV übernehmen …' });
  ok(await k.isDisabled() && /anhaken/.test(await k.getAttribute('title') ?? ''), 'ohne Haken: „In LV übernehmen“ grau, der Tooltip sagt warum'); }
await a.locator('.platz-mitte thead th.haken-zelle input').first().check(); await a.waitForTimeout(200);   // nur Angehakte gehen ins LV (09.12.2026)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'In LV übernehmen …' }).click();
const d = a.getByRole('dialog', { name: 'Ins LV übernehmen' });
ok(/3 Türen → 2 Positionen/.test(await d.innerText()), 'gleiche Ausführung zusammengefasst: 3 → 2 Positionen');
await d.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(800);
ok(await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true, selected: true }).count() === 1 || /LV bearbeiten/.test(await a.locator('[role="tab"][aria-selected="true"]').first().innerText()), 'danach das neue LV');
const lvText = await a.locator('.platz-mitte').innerText();
ok(/Systembeschreibung Innentüren/.test(lvText) && /Innentür gemäß vorangegangener Systembeschreibung/.test(lvText), 'LV: Titel, Systembeschreibung, Position');
// eine Tür dazu → oben: Abgleich
await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(300);
await neu('T03', 'Innentür', 'DIN L');
const menue = a.getByRole('toolbar', { name: 'Menüleiste' });   // Stand der LVs in der Gruppe „LV“, keine Zeile über der Tabelle (07.12.2026)
ok(await a.locator('.hinweis-leiste').count() === 0 && await menue.getByRole('button', { name: /abgleichen \(1\)/ }).count() === 1, 'Menüleiste: das LV ist nicht auf dem Stand (1)');
// im LV selbst: Warnsymbol im Tabellenkopf statt einer Zeile darüber – der Text klappt erst beim Darüberfahren aus (Baustein Meldesymbol, 09.12.2026)
{ const lvTab = a.locator('[role="tab"]', { hasText: /^(Leistungsverzeichnis|LV bearbeiten)/ }).first(); await lvTab.click(); await a.waitForTimeout(500);
  const ms = a.locator('.meldesymbol-knopf'), text = a.locator('.meldesymbol-text');
  ok(await ms.count() === 1 && /1 Hinweis/.test(await ms.getAttribute('aria-label') ?? '') && !(await text.isVisible()), 'LV: ein Warnsymbol mit Anzahl, der Text ist zugeklappt');
  await ms.hover(); await a.waitForTimeout(250);
  ok(await text.isVisible() && /noch nicht im LV/.test(await text.innerText()) && await text.getByRole('button', { name: 'Abgleichen' }).count() === 1, 'beim Darüberfahren: Meldung mit „Abgleichen“');
  ok(await text.evaluate((e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + 20, r.top + 8)); }), 'der Hinweis liegt über der Filterzeile (nicht darunter) – oben liegt: ' + await text.evaluate((e) => { const r = e.getBoundingClientRect(); const o = document.elementFromPoint(r.left + 20, r.top + 8); let k = o, w = []; while (k && w.length < 5) { w.push(k.className + '/z' + getComputedStyle(k).zIndex + '/' + getComputedStyle(k).position); k = k.parentElement; } return w.join(' < '); }));
  await a.mouse.move(5, 400); await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(300); }
await menue.getByRole('button', { name: /abgleichen \(1\)/ }).click(); await a.waitForTimeout(400);
ok(await menue.getByRole('button', { name: /abgleichen/ }).count() === 0 && await menue.getByRole('button', { name: /^Zum LV/ }).count() >= 1, 'nach „Abgleichen“ auf dem Stand');
await a.screenshot({ path: '/tmp/pruef/tueren.png' });
// Fenster- & Türliste drucken (Verzeichnis quer)
await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(400);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click();
{ const dv = a.locator('.fenster').filter({ hasText: /Türliste/ }); await dv.waitFor(); await a.waitForTimeout(500);
  const t = await dv.locator('.bogen').innerText().catch(() => '');
  ok(/Türen und Fenster/.test(t) && /Einbaupos/.test(t), 'Türliste drucken: Verzeichnis – ' + t.replace(/\s+/g, ' ').slice(0, 160));
  await dv.getByRole('button', { name: 'Schließen' }).click(); }
// LV drucken: die Türliste als Anlage (nur weil Positionen aus ihr stammen)
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(400);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await a.locator('.kontextmenue').getByText('LV drucken …').click();
{ const dl = a.getByRole('dialog', { name: /Leistungsverzeichnis/ }); await dl.waitFor(); await a.waitForTimeout(500);
  const t = await dl.locator('.bogen').innerText().catch(() => '');
  ok(/Anlage: Fenster- & Türliste/.test(t) && /T03/.test(t) && /B × H/.test(t) && !/F01/.test(t), 'LV-Druck: Türliste als Anlage (nur die Türen) – ' + t.replace(/\s+/g, ' ').slice(-160));
  await dl.getByRole('button', { name: 'Schließen' }).click(); }
// Fensterliste: dieselben Listen, nur die Fenster; eigenes „In LV übernehmen“ (neues LV „Fenster“)
await a.getByRole('tab', { name: 'Fensterliste', exact: true }).click(); await a.waitForTimeout(300);
ok(await a.locator('.platz-mitte tbody tr').filter({ hasText: /T0\d/ }).count() === 0, 'Fensterliste zeigt keine Türen');
await neu('F01', 'Fenster', undefined, 'Fenster');
ok(await a.locator('.platz-mitte tbody tr').filter({ hasText: 'F01' }).count() === 1, 'F01 in der Fensterliste');
await a.locator('.platz-mitte thead th.haken-zelle input').first().check(); await a.waitForTimeout(200);   // nur Angehakte gehen ins LV (09.12.2026)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'In LV übernehmen …' }).click();
{ const df = a.getByRole('dialog', { name: 'Ins LV übernehmen' }); await df.waitFor();
  ok(/1 Fenster →/.test(await df.innerText()) && /Neues LV „Fenster“/.test(await df.innerText()), 'Fenster für sich: 1 Fenster, neues LV „Fenster“');
  await df.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(800); }
{ const S = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const lvF = S.lv.find((x) => !x.geloescht && x.werte.name === 'Fenster'), lvT = S.lv.find((x) => !x.geloescht && x.werte.name === 'Türen');
  const von = (lv) => S.lv_position.filter((q) => !q.geloescht && q.werte.lv === lv?.id).map((q) => String(q.werte.kurztext));
  ok(lvF && von(lvF).some((k) => /Fenster/.test(k)) && !von(lvF).some((k) => /Innentür/.test(k)), 'LV „Fenster“ nur mit Fenstern');
  ok(lvT && !von(lvT).some((k) => /^Fenster/.test(k)), 'LV „Türen“ bleibt ohne Fenster'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
