// Assistent, Ergebnis → „Ergebnis erklären lassen“ (KI-Schicht): Die KI (hier antwortet der Ablauf selbst) bekommt nur die Ergebnisse, kein Projekt und keine Namen;
// nennt sie eine Zahl, die dort nicht steht, wird ihr Text nicht gezeigt; ändert sich das Ergebnis, ist der Text weg. Gespeichert wird nichts.
// Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt); eigenes Projekt.
import { chromium } from 'playwright';
const B = 'http://localhost:8000', br = await chromium.launch(), ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }, fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (...befehle) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, art: 'anlegen', ...b })) } })).json()).ergebnis;
const [pid, vid, gid, ortstermin, wahl, daemmung, ki] = Array.from({ length: 7 }, () => crypto.randomUUID()), zus = { projekt: pid, version: vid };
await bef({ objekt: 'projekt', objektId: pid, werte: { nummer: 'W-1', name: 'Wortprojekt Gartenstraße' } }); await bef({ objekt: 'version', objektId: vid, werte: { projekt: pid, bereich: 'gebaeudemodell', name: 'Start', gueltig: true } });
const r = await bef({ objekt: 'beleg', objektId: ortstermin, werte: { projekt: pid, quelle: 'Ortstermin 12.12.', methode: 'gemessen', stufe: 'A' } }, { objekt: 'beleg', objektId: wahl, werte: { projekt: pid, quelle: 'Entscheidung', methode: 'entscheidung', stufe: 'B' } },
  { objekt: 'gebaeude', objektId: gid, werte: { ...zus, name: 'Haus', nutzung: 'efh', grundflaeche: 90, geschosszahl: 2 } }, { objekt: 'angabe', objektId: crypto.randomUUID(), werte: { ...zus, gebaeude: gid, eigenschaft: 'baujahr', zahl: 1962, zustand: 'bestand', beleg: ortstermin } },
  { objekt: 'angabe', objektId: daemmung, werte: { ...zus, gebaeude: gid, eigenschaft: 'daemmung_cm', zahl: 16, einheit: 'cm', zustand: 'ziel', beleg: wahl } });
ok(r.every((x) => !x.fehler), 'Haus von 1962, 16 cm Dämmung geplant ' + (r.find((x) => x.fehler)?.fehler ?? ''));
await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Wortprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); await a.locator('.gw').waitFor();
await a.locator('.gw').getByRole('list', { name: 'Abfolge' }).getByRole('button', { name: /Ergebnis/ }).click(); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 });
const kasten = a.getByRole('region', { name: 'Erklärung' }), knopf = kasten.getByRole('button', { name: /erklären lassen/ });
ok(await kasten.count() === 0, 'ohne KI gibt es den Kasten nicht');
await bef({ objekt: 'ki_anbindung', objektId: ki, werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://ollama.test:11434', modell: 'test', aktiv: true } }); await kasten.waitFor({ timeout: 8000 });
let gefragt = null, antwort = 'Die Kosten liegen bei etwa 999.999 €.'; await a.route('**/api/ki/text', (x) => { gefragt = x.request().postDataJSON(); return x.fulfill({ json: { vorschlag: antwort, extern: false, ersetzt: 0 } }); });
await knopf.click(); await a.getByText(/Zahl genannt, die nicht im Ergebnis steht \(999999\)/).waitFor({ timeout: 5000 }); ok(await knopf.isVisible() && !/999\.999/.test(await kasten.innerText()), 'eine erfundene Zahl: Der Text wird nicht gezeigt');
console.log(gefragt.text);
ok(gefragt.aufgabe === 'ergebnis_erklaeren' && gefragt.projekte?.[0] === pid && /Kosten netto: [\d.]+ € bis [\d.]+ €, mittel [\d.]+ €/.test(gefragt.text) && /die wichtigste zuerst:\n- .+ – klärt \d+ % der Unsicherheit bei den Kosten; .+: rund [\d.]+ €/.test(gefragt.text) && !/Wortprojekt|Gartenstraße|undefined|neu_|[a-z]_[a-z]/.test(gefragt.text), 'die KI bekommt Ergebnis, Spanne und die wichtigste Frage – ohne Projekt und in Worten');
const mittel = gefragt.text.match(/mittel ([\d.]+ €)/)[1], vorher = JSON.stringify(Object.entries(await S()).map(([k, l]) => [k, l.length])); antwort = `Die Dämmung kostet im Mittel ${mittel}.\nAm meisten hilft jetzt ein Blick auf die Wand.`;
await knopf.click(); await kasten.getByText(/Am meisten hilft jetzt/).waitFor(); ok((await kasten.innerText()).includes(mittel) && /Von der KI formuliert/.test(await kasten.innerText()) && !await knopf.count(), 'eine Erklärung mit den Zahlen des Ergebnisses steht da, gekennzeichnet');
ok(JSON.stringify(Object.entries(await S()).map(([k, l]) => [k, l.length])) === vorher, 'gespeichert ist nichts'); await kasten.scrollIntoViewIfNeeded(); await a.screenshot({ path: '/tmp/pruef/ergebnisworte.png' });
await bef({ objekt: 'angabe', art: 'aendern', objektId: daemmung, werte: { zahl: 20 } }); await knopf.waitFor({ timeout: 10000 }); ok(!/Am meisten hilft/.test(await kasten.innerText()), 'anderes Ergebnis: Der alte Text ist weg, der Knopf wieder da');
await bef({ objekt: 'ki_anbindung', art: 'loeschen', objektId: ki }); await a.waitForTimeout(800); ok(await kasten.count() === 0 && fehler.length === 0, 'KI aus: Kasten weg; keine Fehler in der Seite ' + fehler.join(' | ')); await br.close();
