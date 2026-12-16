// Handy (29.11.2026): die Seite reicht bis zur Leiste unten und über die ganze Breite; die Menüleiste ist eine Zeile –
// Ansicht ▾, Zurück, wenige Knöpfe, Lupe, ⋯ (Rest als Menü); Listen ohne eigene Kachel als Standardkarte – läuft nach f2.mjs und bautagebuch.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const h = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage(); h.on('pageerror', (e) => fehler.push(e.message));
await h.goto(B); await h.getByLabel('Anmeldename').fill('mk'); await h.getByLabel('Kennwort').fill('ein-langes-kennwort'); await h.getByRole('button', { name: 'Anmelden' }).click(); await h.locator('.st-raster').waitFor();
await h.locator('.projektwahl-knopf').click(); await h.getByRole('option', { name: /Musterprojekt/ }).click(); await h.waitForTimeout(500);
const zu = async (n) => { await h.locator('.kopf .marke').click(); await h.locator('.kachel').filter({ has: h.locator('strong', { hasText: new RegExp('^' + n + '$') }) }).click(); await h.waitForTimeout(1000); };
const L = h.getByRole('toolbar', { name: 'Menüleiste' });
const masse = () => h.evaluate(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(); return { leiste: r('.menueleiste').height, plaetze: r('.plaetze'), unten: r('.handyleiste').top, mitte: r('.platz-mitte')?.width }; });

await zu('Adressen');
let m = await masse();
ok(Math.round(m.plaetze.bottom) >= Math.round(m.unten) && Math.round(m.mitte) === 390, `bildschirmfüllend: Inhalt bis zur Leiste unten, volle Breite (${Math.round(m.plaetze.bottom)}/${Math.round(m.unten)}, ${Math.round(m.mitte)} px)`);
ok(m.leiste < 60, `Menüleiste eine Zeile (${Math.round(m.leiste)} px)`);
ok(await L.getByRole('button', { name: 'Tabelle' }).count() === 0, 'kein Umschalter Karten/Tabelle am Handy');
// Adressen am Handy (16.12.2026): beginnen mit den Beteiligten des Projekts, ein Tipp zeigt alle
{ const sch = h.getByRole('radiogroup', { name: 'Welche Einträge' });
  if (await sch.count()) {
    const n = () => h.locator('.kachel-flaeche .kachel, .kachel-flaeche [role=listitem]').count();
    const amProjekt = await n(); ok(await sch.getByRole('radio', { name: 'Am Projekt' }).getAttribute('aria-checked') === 'true', 'Adressen starten „Am Projekt“');
    await sch.getByRole('radio', { name: 'Alle' }).tap(); await h.waitForTimeout(400); const alle = await n();
    ok(alle > amProjekt, `ein Tipp auf „Alle“ zeigt alle Adressen (${amProjekt} → ${alle})`);
    await sch.getByRole('radio', { name: 'Am Projekt' }).tap(); await h.waitForTimeout(400);
  } else console.log('hinweis: Projekt ohne Beteiligte – kein Schalter'); }

await zu('Bautagebuch');
m = await masse();
ok(m.leiste < 60, `Bautagebuch: eine Zeile (${Math.round(m.leiste)} px)`);
ok(await L.getByRole('button', { name: 'PDF' }).isVisible() && await L.getByRole('button', { name: 'Standort' }).isVisible(), 'draußen: PDF und Standort (wie bisher)');
// kompakt (16.12.2026): auf einem iPhone 13 (390 × 664 sichtbar) passt der Bericht samt Kacheln ohne Rollen
if (await h.locator('.bt-kacheln').count()) {
  await h.setViewportSize({ width: 390, height: 664 }); await h.waitForTimeout(400);
  const r = await h.evaluate(() => { const s = document.querySelector('.bt-seite'); return { voll: s.scrollHeight, sicht: s.clientHeight }; });
  ok(r.voll <= r.sicht + 2, `Bautagebuch am Handy ohne Rollen (${r.voll}/${r.sicht} px)`);
  await h.setViewportSize({ width: 390, height: 844 }); await h.waitForTimeout(300);
}
ok(/^1 · \d\d\.\d\d\.\d{4}/.test(await L.locator('.mh-links').innerText()), 'links in der Leiste: der Bericht zum Wechseln, Nummer und Datum (wie bisher)');
ok(await L.locator('.mh-suchen.klein').count() === 1, 'Suche daneben nur als Lupe (wie bisher) – das Datum hat Platz');
ok(await h.getByRole('button', { name: 'Bericht Schritt für Schritt' }).isVisible(), 'groß: Bericht Schritt für Schritt');
ok(!(await L.getByRole('button', { name: 'Löschen' }).isVisible().catch(() => false)), 'Löschen nicht in der Leiste');
await L.getByRole('button', { name: 'Weitere Befehle' }).click();
ok(await h.getByRole('menuitem', { name: 'Löschen' }).count() === 1 && await h.getByRole('menuitem', { name: 'Senden' }).count() === 1, '⋯: Löschen und Senden im Menü');
ok(await h.locator('.kontextmenue button').count() <= 9, 'höchstens 9 Punkte');
await h.getByRole('menuitem', { name: /^Ansicht/ }).click();   // im Bautagebuch steht links der Bericht – die Ansichten in „⋯“
await h.getByRole('menuitem', { name: 'Mängel' }).click(); await h.waitForTimeout(800);
ok(/Mängel/.test(await L.getByRole('button', { name: 'Ansicht wählen' }).innerText()), 'Ansicht ▾ zeigt die gewählte Ansicht');
ok(await h.locator('.standardkarte').count() >= 1 && await h.locator('table').count() === 0, 'Mängel als Karten statt Tabelle');
await L.getByRole('button', { name: 'Suchen' }).click(); await h.keyboard.type('Riss'); await h.waitForTimeout(400);
ok(await h.locator('.standardkarte').count() === 1, 'Lupe: Suchfeld klappt auf und filtert');
ok(await L.getByRole('button', { name: 'Weitere Befehle' }).isHidden(), 'beim Suchen nur das Suchfeld');

await zu('Verwaltung');
await L.getByRole('button', { name: 'Ansicht wählen' }).click();
ok(await h.locator('.kontextmenue button').count() <= 9, 'Verwaltung: Ansichten nach Abschnitten, höchstens 9 Punkte');
await h.keyboard.press('Escape');

// wie im bisherigen Bauportal (Video 10.12.2026): ＋ rund über der Leiste; „Hinzufügen“ von unten mit ✕; Zeiten am Handy als Stechuhr
await zu('Bautagebuch');
{ const p = await h.locator('.handyleiste-plus i').evaluate((e) => { const s = getComputedStyle(e); return { r: s.borderRadius, w: e.getBoundingClientRect().width, o: e.getBoundingClientRect().top < e.closest('.handyleiste').getBoundingClientRect().top }; });
  ok(p.r === '50%' && p.w >= 46 && p.o, '＋ unten: rund, 48 px, steht über der Leiste'); }
await h.locator('.handyleiste-plus').click(); const hz = h.getByRole('dialog', { name: 'Hinzufügen' });
ok(await hz.getByRole('button', { name: 'Schließen' }).count() === 1 && await hz.getByRole('button', { name: 'Abbrechen' }).count() === 0, '„Hinzufügen“: ✕ oben statt „Abbrechen“');
{ const b = await hz.boundingBox(); ok(Math.abs(b.y + b.height - 844) < 2, '„Hinzufügen“ kommt von unten'); }
ok((await hz.locator('.bt-kachel b').allInnerTexts()).slice(0, 3).join('|') === 'Foto aufnehmen|Foto aus Mediathek|Diktieren', 'Reihenfolge wie bisher: Foto, Mediathek, Diktieren …');
await hz.getByRole('button', { name: 'Schließen' }).click();
await zu('Zeiten');
ok(await h.getByRole('button', { name: 'Kommen', exact: true }).isVisible() && await h.locator('.zh-ring').count() === 1, 'Zeiten am Handy: Ring und großes „Kommen“ (wie bisher)');
await h.getByRole('button', { name: 'Kommen', exact: true }).click(); await h.waitForTimeout(500);
ok(await h.getByRole('button', { name: 'Gehen' }).isVisible() && /seit \d\d:\d\d/.test(await h.locator('.zh-ut').innerText()), 'nach „Kommen“: seit …, Pause und Gehen');
await h.locator('.handyleiste-plus').click(); const zf = h.getByRole('dialog', { name: 'Zeit von Hand' });
ok(await zf.count() === 1, '＋ unten in Zeiten: Zeit von Hand');
await zf.getByRole('textbox', { name: 'bis' }).fill('23:45'); await zf.getByRole('textbox', { name: 'bis' }).press('Tab'); await zf.getByRole('button', { name: 'Speichern' }).click(); await h.waitForTimeout(500);
ok(await h.locator('.zh-liste .zh-bl:not(.p)').count() >= 1, 'die Zeit steht unter „Erfasst“');
await h.getByRole('tab', { name: 'Woche' }).click(); await h.waitForTimeout(300);
ok(await h.locator('.zh-tag').count() >= 5 && /^KW \d+/.test(await h.locator('.zh-nav b').innerText()) && await h.locator('.zh-str i').count() >= 1, 'Woche am Handy: KW, Karten je Tag, Streifen mit den Zeiten');
await h.getByRole('tab', { name: 'Monat & Urlaub' }).click(); await h.waitForTimeout(300);
ok(await h.locator('.zh-kal .g button').count() >= 28 && /Urlaub übrig/.test(await h.locator('.zh-urlaub').innerText()), 'Monat & Urlaub am Handy: Kalender und Urlaubsring');
await h.locator('.zh-kal .g button.hz').click(); await h.waitForTimeout(300);
ok(await h.getByRole('tab', { name: 'Mein Tag' }).getAttribute('aria-selected') === 'true', 'ein Tipp auf den Tag öffnet ihn in „Mein Tag“');

ok(!fehler.length, 'keine JavaScript-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
