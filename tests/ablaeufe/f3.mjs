import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch();
const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
// Läuft nach fuellen.mjs (5004 Kontakte)
const c = await br.newContext({ viewport: { width: 1400, height: 880 } });
const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
const Z = 'tbody tr:not([aria-hidden])';
let t = Date.now();
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Adressen$/ }) }).click();
await a.getByText('5004 Kontakte').waitFor();
console.log('     erster Abgleich mit 5004 Kontakten:', Date.now() - t, 'ms');
ok(await a.locator(Z).count() < 80, 'nur sichtbare Zeilen im Dokument (' + await a.locator(Z).count() + ')');
t = Date.now(); await a.reload(); await a.getByText('5004 Kontakte').waitFor();
console.log('     Neuladen (Daten aus dem Gerät):', Date.now() - t, 'ms');

// Klickreaktion messen: Zeit vom Klick bis die Karte den Namen zeigt (im Browser gemessen)
const messen = async (was, tun, fertig) => {
  const ms = await a.evaluate(async ([tunS, fertigS]) => {
    const tun = new Function('return (' + tunS + ')')(), fertig = new Function('return (' + fertigS + ')')();
    const t0 = performance.now(); tun();
    await new Promise((ok) => { const p = () => (fertig() ? ok() : requestAnimationFrame(p)); p(); });
    await new Promise((r) => requestAnimationFrame(() => r()));
    return performance.now() - t0;
  }, [tun.toString(), fertig.toString()]);
  console.log(`     ${was}: ${ms.toFixed(0)} ms`); return ms;
};
// die Karte zeigt den Eintrag: im Kopf oder (mit Reitern ohne Kopf, 12.12.2026) im Feld „Name“
/** zeigt die Karte diesen Eintrag – im Kopf oder (mit Reitern ohne Kopf, 12.12.2026) in einem Feld? */
const kartenZeigt = (name) => a.evaluate((n) => document.querySelector('.karte h2')?.textContent === n || [...document.querySelectorAll('.karte input')].some((i) => i.value === n), name);
const m1 = await messen('Klick auf Zeile -> Karte', () => document.querySelectorAll('tbody tr:not([aria-hidden])')[5].click(), () => { const n = document.querySelectorAll('tbody tr:not([aria-hidden])')[5].querySelector('td:not(.haken-zelle)').textContent; return document.querySelector('.karte h2')?.textContent === n || [...document.querySelectorAll('.karte input')].some((i) => i.value === n); });
const m2 = await messen('Klick auf andere Zeile', () => document.querySelectorAll('tbody tr:not([aria-hidden])')[9].click(), () => { const n = document.querySelectorAll('tbody tr:not([aria-hidden])')[9].querySelector('td:not(.haken-zelle)').textContent; return document.querySelector('.karte h2')?.textContent === n || [...document.querySelectorAll('.karte input')].some((i) => i.value === n); });
const m3 = await messen('Sortieren nach Ort (5004 Zeilen)', () => [...document.querySelectorAll('th button')].find((b) => b.textContent.startsWith('Ort')).click(), () => !!document.querySelector('th[aria-sort=ascending] button')?.textContent.startsWith('Ort'));
const m4 = await messen('Suche tippen', () => { const s = document.querySelector('.suche'); s.value = 'dach bochum'; s.dispatchEvent(new Event('input', { bubbles: true })); }, () => /\d+ von 5004/.test(document.querySelector('.zaehler').textContent));
ok(Math.max(m1, m2) < 50, 'Klickreaktion unter 50 ms');
ok(m3 < 150 && m4 < 150, 'Sortieren und Suchen über 5004 Zeilen zügig');
await a.locator('input.suche:visible').first().fill('');

// Tastatur
await a.locator('input.suche:visible').first().fill('Firma 0042 GmbH');
await a.locator('input.suche:visible').first().press('ArrowDown');
await a.locator('.karte').waitFor(); await a.waitForTimeout(200); const erster = (await a.locator(Z).first().innerText()).split('	')[0]; ok(await kartenZeigt(erster), 'Suche + Pfeil runter öffnet den ersten Treffer: ' + erster);
await a.locator('input.suche:visible').first().fill('');
await a.locator('.tabelle-rollen').focus();
await a.keyboard.press('End');
await a.locator(Z + '.gewaehlt').waitFor({ timeout: 3000 });
ok(await a.locator(Z + '.gewaehlt').evaluate((e) => { const r = e.getBoundingClientRect(), k = e.closest('.tabelle-rollen').getBoundingClientRect(); return r.bottom <= k.bottom + 1 && r.top >= k.top; }), 'Ende: letzte Zeile gewählt und sichtbar');
await a.keyboard.press('Home'); await a.keyboard.press('ArrowDown'); await a.keyboard.press('ArrowDown');
const name3 = (await a.locator(Z + '.gewaehlt td:not(.haken-zelle)').first().innerText()).trim();   // der gewählte Eintrag (die Karte hat mit Reitern keinen Kopf)
await a.keyboard.press('Enter');
ok(await a.evaluate(() => document.activeElement?.closest('.karte') !== null && document.activeElement.tagName === 'INPUT'), 'Enter springt ins erste Feld der Karte');
await a.keyboard.press('Escape');
ok(await a.evaluate(() => document.activeElement?.classList.contains('tabelle-rollen')), 'Esc: zurück in die Tabelle');
const vorEntf = parseInt(await a.locator('.zaehler').first().innerText(), 10);
await a.keyboard.press('Delete');
await a.getByText(`„${name3}“ gelöscht.`).waitFor();
ok(await a.getByText(`${vorEntf - 1} Kontakte`).isVisible(), 'Entf löscht');
await a.keyboard.press('Control+z');
await a.getByText(`${vorEntf} Kontakte`).waitFor();
ok(true, 'Strg+Z holt zurück');

// Spalten: Rechtsklick auf den Kopf wie in jeder Tabelle (einen eigenen Knopf „Spalten“ gibt es nicht mehr)
await a.locator('thead tr').first().click({ button: 'right' });
const sf = a.getByRole('dialog', { name: 'Spalten' });
await sf.getByRole('checkbox', { name: 'Mobil', exact: true }).click();
await sf.getByRole('checkbox', { name: 'Art', exact: true }).click();
await sf.getByRole('checkbox', { name: 'E-Mail', exact: true }).press('Alt+ArrowUp');
await sf.getByRole('button', { name: 'Spalten schließen' }).click();
await a.screenshot({ path: '/tmp/pruef/f3-spalten.png' }); let kopf = await a.locator('thead th').allInnerTexts(); console.log(JSON.stringify(kopf));
ok(kopf.includes('Mobil') && !kopf.includes('Art'), 'Spalten ein- und ausblenden: ' + kopf.join(' | '));
const th = a.locator('thead th', { hasText: 'Name' });
const b0 = (await th.boundingBox()).width;
const g = await th.locator('.griff').boundingBox();
await a.mouse.move(g.x + 4, g.y + 10); await a.mouse.down(); await a.mouse.move(g.x + 84, g.y + 10); await a.mouse.up();
ok(Math.abs((await th.boundingBox()).width - b0 - 80) < 3, 'Spaltenbreite ziehen');
await a.locator('thead th', { hasText: 'Ort' }).dragTo(a.locator('thead th', { hasText: 'Name' }), { targetPosition: { x: 5, y: 10 } });
// nur Köpfe mit Text: vorne steht die Häkchen-Spalte, darunter die Filterzeile
const kopfTexte = async () => (await a.locator('thead th').allInnerTexts()).filter((t) => t.trim());
kopf = await kopfTexte();
ok(kopf[0].startsWith('Ort'), 'Spalte am Kopf ziehen: ' + kopf.join(' | '));
await a.reload(); await a.getByText('5004 Kontakte').waitFor();
ok((await kopfTexte())[0].startsWith('Ort'), 'Spalten bleiben nach Neuladen');
await a.locator('thead tr').first().click({ button: 'right' });
await a.getByRole('dialog', { name: 'Spalten' }).getByRole('button', { name: 'Standard' }).click();
await a.keyboard.press('Escape');
ok((await kopfTexte())[0].startsWith('Firma / Name'), 'Rechtsklick am Kopf: Spalten-Feld, „Standard“ setzt zurück');

// Kontextmenü Zeile: Duplizieren
await a.locator(Z).nth(2).click({ button: 'right' });
ok(await a.locator('.kontextmenue button').count() <= 6, 'Kontextmenü mit höchstens 6 Punkten');
await a.screenshot({ path: '/tmp/pruef/f3-1-menue.png' });
await a.getByRole('menuitem', { name: 'Duplizieren …' }).click();
ok((await a.getByRole('dialog').getByLabel('Firma / Name *', { exact: true }).inputValue()).endsWith('(Kopie)'), 'Duplizieren füllt das Fenster vor');
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.getByText('5005 Kontakte').waitFor();

// Karte zuklappen, eigenes Fenster
await a.locator('.platz-rechts').getByRole('button', { name: 'Lösen – blendet sich aus' }).click();
await a.mouse.move(400, 400); await a.waitForTimeout(400);   // solange die Maus darüber steht, schweben die gelösten Details noch
ok(await a.locator('.schiene.rechts').isVisible() && !(await a.locator('.karte:not(.karte-hinweis)').count()), 'Karte zugeklappt: schmale Leiste mit „Details“');
await a.screenshot({ path: '/tmp/pruef/f3-2-reiter.png' });
{ const r = await a.locator('.schiene.rechts .schiene-senk').boundingBox(); await a.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 3 }); await a.locator('.platz-rechts.schwebend').waitFor(); }
// die Karte allein im eigenen Browserfenster (?karte=…, so öffnet sie das kleine Fenster „Zu tun“) – aus dem Bauportal zieht man Fenster seit 11.12.2026 hinaus
const kName = await a.locator('.platz-rechts .karte').getByLabel('Firma / Name *', { exact: true }).inputValue();
const kId = await a.evaluate(async (n) => (await (await fetch('/api/schnappschuss')).json()).objekte.kontakt.find((x) => !x.geloescht && x.werte.name === n).id, kName);
const fenster = await c.newPage(); await fenster.goto(B + `/?karte=kontakt:${kId}`);
fenster.on('pageerror', (e) => fehler.push('JS(Fenster): ' + e.message));
await fenster.locator('.kartenfenster .karte').waitFor();
await fenster.getByLabel('Mobil').fill('0171 777'); await fenster.getByLabel('Mobil').press('Enter');
await a.locator('.karte').getByLabel('Mobil').waitFor();
await a.waitForFunction(() => [...document.querySelectorAll('.karte input')].some((i) => i.value === '0171 777'));
ok(true, 'Eigenes Fenster: Änderung kommt im Hauptfenster an');
// Rückgängig steht im Kopf der Karte, nicht in einer eigenen Menüleiste (08.12.2026)
ok(await fenster.locator('.kartenfenster > .menueleiste').count() === 0 && await fenster.locator('.karte-kopf').getByRole('button', { name: 'Zurück' }).isEnabled(), 'Eigenes Fenster: keine Menüleiste, „Zurück“ im Kopf der Karte');
await fenster.locator('.karte-kopf').getByRole('button', { name: 'Zurück' }).click(); await fenster.waitForTimeout(600);
ok(await fenster.getByLabel('Mobil').inputValue() !== '0171 777', '„Zurück“ im Kopf nimmt die Änderung zurück');
await fenster.close();

// Projekt: Beteiligte
await (async () => { await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.getByRole('tab', { name: 'Projekte', exact: true }).click(); })();
await a.locator(Z, { hasText: 'Musterprojekt' }).click();
// Die Heftzwecke gilt für die ganze Seitenleiste: rechts ist noch gelöst (aus den Adressen) – wieder anheften
{ const r = await a.locator('.schiene.rechts .schiene-senk').boundingBox(); await a.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 3 }); await a.locator('.platz-rechts.schwebend').getByRole('button', { name: 'Anheften' }).first().click(); }
ok(await a.locator('.platz-rechts:not(.schwebend)').count() === 1, 'Heftzwecke gilt in allen Apps: gelöst in Adressen ist auch in Projekte gelöst');
await a.locator('.karte .auswahlliste-knopf', { hasText: 'Kontakt hinzufügen' }).click();
await a.getByLabel('Kontakt hinzufügen suchen').fill('dachdeckerei');
await a.getByRole('option', { name: /Dachdeckerei Beispiel/ }).click();
await a.getByLabel('Aufgabe von Dachdeckerei Beispiel').waitFor();
ok(await a.getByLabel('Aufgabe von Dachdeckerei Beispiel').inputValue() === 'Dachdecker', 'Beteiligte: Kontakt zugeordnet, Aufgabe aus dem Gewerk');
await a.locator('.karte-inhalt').evaluate((e) => e.scrollTo(0, 99999));
await a.screenshot({ path: '/tmp/pruef/f3-3-beteiligte.png' });
await a.getByRole('button', { name: 'Dachdeckerei Beispiel entfernen' }).click();
ok(await a.getByLabel('Aufgabe von Dachdeckerei Beispiel').count() === 0, 'Beteiligte entfernen');

console.log(fehler.length ? 'Fehler:\n' + fehler.join('\n') : 'keine JavaScript-Fehler');
if (fehler.length) process.exitCode = 1;
await br.close();
