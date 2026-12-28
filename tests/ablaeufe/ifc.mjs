import { chromium } from 'playwright';
import { belegBeantworten } from './_beleg.mjs';
import { readFileSync } from 'node:fs';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000', I = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1400, height: 880 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
await belegBeantworten(a);
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
const Z = '.platz-mitte tbody tr:not([aria-hidden])';
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await zu(a, 'Gebäudemodell');
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
await a.getByRole('dialog').getByLabel('Name der Version').fill('Vorentwurf');
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.locator('.versionswahl .auswahlliste-knopf', { hasText: 'Vorentwurf' }).waitFor();
const einlesen = async (datei, stand, gebaeude, bleibtWeg) => { const [wahl] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: /IFC einlesen/ }).click()]); await wahl.setFiles(`${I}/${datei}`);
  // Entscheidungen 23.12.2026: erst die Fragen zur Datei – Zustand, Umfang, neuer Stand von …
  const f = a.getByRole('dialog', { name: 'Plan einlesen' }); await f.waitFor();
  await f.getByRole('radio', { name: /^Geplanter Zustand/ }).click(); await f.getByRole('radio', { name: /Das ganze Gebäude/ }).click();
  if (stand) await f.getByRole('radio', { name: stand }).click();
  // zu welchem Gebäude die Datei gehört, wird nur gefragt, wenn es nicht klar ist (24.12.2026): ein neuer Stand und eine bekannte Datei bringen es mit
  ok(await f.getByRole('radiogroup', { name: 'Gebäude' }).count() === (gebaeude ? 1 : 0), `${datei}: ${gebaeude ? 'gefragt, zu welchem Gebäude' : 'keine Frage nach dem Gebäude'}`); if (gebaeude) await f.getByRole('radio', { name: gebaeude }).click();
  await f.getByRole('button', { name: 'Weiter zur Vorschau' }).click();
  // was jemand von Hand gelöscht hat, fragt das Bauportal jedes Mal (Entscheidung 26.12.2026)
  if (bleibtWeg) { const g = a.getByRole('dialog').filter({ has: a.getByRole('radio', { name: 'bleibt weg' }) }); await g.waitFor(); await g.getByRole('radio', { name: 'bleibt weg' }).click(); await g.getByRole('button', { name: 'Weiter zur Vorschau' }).click(); }
  await a.getByRole('dialog').getByText(/Das würde sich ändern/).waitFor(); };
const zeile = async (n) => (await a.getByRole('dialog').locator('tbody tr', { hasText: n }).locator('td').allInnerTexts()).join(' ');
await einlesen('haus.ifc');
// übernommen wird nur, was im Plan steht (Entscheidung 23.12.2026) – Baugrube, Gerüst, Technik ergänzt der Assistent
ok(await zeile('Bauteile') === '6 0 0 0' && await zeile('Geschosse') === '2 0 0 0' && await zeile('Räume') === '1 0 0 0', 'Vorschau: 6 Bauteile, 2 Geschosse, 1 Raum neu – ' + await zeile('Bauteile'));
ok(await a.getByRole('dialog').getByText(/Nicht ins Modell übernommen: 1 × Furniture/).isVisible() && await a.getByRole('dialog').getByText(/Bei 2 Bauteilen oder Räumen stand keine Menge/).isVisible(), 'Vorschau nennt Ausgelassenes und gerechnete Flächen');
await a.screenshot({ path: '/tmp/pruef/ifc-1.png' });
ok(await a.locator(Z).count() === 0, 'vor der Bestätigung ist nichts im Modell');
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText('„haus.ifc“ ist ins Gebäudemodell übernommen.').waitFor();
await a.getByRole('tab', { name: 'Bauteile', exact: true }).click();
await a.locator(Z, { hasText: 'Außenwand Nord' }).waitFor();
{ const o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte, b = (o.bauteil ?? []).filter((x) => !x.geloescht && x.werte.kennung);
  ok(b.length === 6 && o.beleg.some((x) => x.werte.quelle === 'haus.ifc' && x.werte.stufe === 'B') && o.angabe.filter((x) => !x.geloescht).length > 20 && b.find((x) => /Außenwand Nord/.test(x.werte.name))?.werte.lage === 'aussen', '6 Bauteile im Modell, die Außenwand liegt außen, ihre Werte als Aussagen mit dem Beleg der Datei (B) – ' + b.length); }   // die Tabelle zeichnet nur die sichtbaren Zeilen
const nord = (await a.locator(Z, { hasText: 'Außenwand Nord' }).innerText()).replace(/\t/g, ' | ');
ok(nord.includes('Außenwand') && nord.includes('EG') && nord.includes('22 m²') && nord.includes('Mauerwerk 36,5'), 'Zeile mit Bezeichnung, Geschoss, Menge samt Einheit und Aufbau – ' + nord);
await a.locator(Z, { hasText: 'Außenwand Nord' }).click();
ok(await a.locator('.karte .belegstufe').count() >= 5 && await a.locator('.karte .belegstufe').first().textContent() === 'B', 'Karte: Belegstufe B an den Werten aus dem Plan');
await a.screenshot({ path: '/tmp/pruef/ifc-2.png' });
// von Hand korrigieren, dann neuer Planstand
await a.locator('.karte').getByLabel(/^Menge/).fill('23,5'); await a.locator('.karte').getByLabel(/^Menge/).press('Tab');
await a.getByText('Alles gespeichert').waitFor();
await einlesen('haus-neuer-stand.ifc', /Neuer Stand von „haus\.ifc“/);
ok(await zeile('Bauteile') === '5 0 6 0', 'Neuer Stand von haus.ifc (neu erzeugte Datei, andere Kennungen): 5 neu, die 6 alten entfallen – ' + await zeile('Bauteile'));
await a.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
await einlesen('haus.ifc');
ok(await zeile('Bauteile') === '0 0 0 6' && await a.getByRole('dialog').getByText(/stimmt mit dem Gebäudemodell überein/).isVisible(), 'Dieselbe Datei noch einmal: nichts zu tun – ' + await zeile('Bauteile'));
{ const o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte; ok(o.bauteil.find((x) => x.werte.name === 'Außenwand Nord' && !x.geloescht).werte.menge === 23.5, 'die Korrektur von Hand (gemessen, A) gilt weiter vor dem Plan (B)'); }
ok(await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).isDisabled(), 'Übernehmen ist dann gesperrt');
await a.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
await a.getByRole('tab', { name: 'Geschosse' }).click();
ok((await a.locator(Z, { hasText: 'EG' }).innerText()).includes('2,85') && (await a.locator(Z, { hasText: 'EG' }).innerText()).includes('Wohnhaus'), 'Geschoss mit Höhe und Gebäude');
await a.getByRole('tab', { name: 'Räume' }).click();
ok((await a.locator(Z, { hasText: 'Wohnen' }).innerText()).includes('28,4'), 'Raum mit Fläche');
// Fenster- und Türliste (wie im bisherigen Bauportal): nur die Fenster bzw. Türen, mit Abmessung
await a.getByRole('tab', { name: 'Fensterliste' }).click();
await a.locator(Z).first().waitFor();
ok(await a.locator(Z).count() === 1 && (await a.locator(Z).innerText()).includes('Fenster 1,26 x 1,38'), 'Fensterliste: das eine Fenster');
await a.getByRole('tab', { name: 'Türliste' }).click();
await a.locator(Z, { hasText: 'Haustür' }).waitFor();
ok(await a.locator(Z).count() === 1, 'Türliste: die Haustür');
// Ohne Räume im Plan (wie bisher): Räume aus den Wänden ermittelt; im Grundriss Entf → Schacht (bleibt beim neuen Einlesen weg), „Doch ein Raum“ holt ihn zurück
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('button', { name: /Neue Version/ }).click();
await a.getByRole('dialog').getByLabel('Name der Version').fill('Ohne Räume'); await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.locator('.versionswahl .auswahlliste-knopf', { hasText: 'Ohne Räume' }).waitFor();
await einlesen('raeume.ifc', undefined, /Ein weiteres Gebäude/);
ok(await zeile('Räume') === '2 0 0 0', 'Plan ohne Räume: 2 Räume aus den Wänden; eine weitere Datei entfernt nichts (der Raum „Wohnen“ der kopierten Version bleibt) – ' + await zeile('Räume'));
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText('„raeume.ifc“ ist ins Gebäudemodell übernommen.').waitFor();
await a.getByRole('tab', { name: 'Räume', exact: true }).click();
await a.locator(Z, { hasText: 'EG.01' }).waitFor();
ok(/EG\.01.*Raum.*1[12],\d+/s.test((await a.locator(Z, { hasText: 'EG.01' }).innerText()).replace(/\t/g, ' ')), 'Raum EG.01 mit ermittelter Fläche – ' + (await a.locator(Z, { hasText: 'EG.01' }).innerText()).replace(/\s+/g, ' '));
{ const snap = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
  const liste = (o) => (Array.isArray(o) ? o : Object.values(o ?? {})).filter((x) => !x.geloescht);
  const fenster = liste(snap.bauteil).find((x) => x.werte.name === 'Fenster Süd')?.werte;
  const raum = liste(snap.raum).find((x) => x.id === fenster?.raum)?.werte;
  ok(Number(fenster?.bruestung) === 0.9 && raum?.nummer === 'EG.01', `Fenster: Brüstung ${fenster?.bruestung} m, im Raum ${raum?.nummer} (aus dem Plan)`); }
await a.getByRole('tab', { name: 'Grundriss', exact: true }).click();
const fl = a.locator('.grundriss-bild g[data-flaeche]');
await fl.nth(1).waitFor({ timeout: 30000 });
ok(await fl.count() === 2 && await a.locator('.grundriss-bild g.gr-raum[data-flaeche]').count() === 2, 'Grundriss: beide Flächen sind Räume');
await a.locator('.grundriss-bild g.gr-raum[data-flaeche]', { hasText: 'EG.01' }).locator('path').click({ force: true });
await a.keyboard.press('Delete');
const d = a.getByRole('dialog'); await d.getByText(/ist kein Raum\?/).waitFor();
await d.getByRole('button', { name: 'Schacht' }).click();
await a.locator('.grundriss-bild g.gr-flaeche.weg', { hasText: 'Schacht' }).waitFor();
ok(await a.locator('.grundriss-bild g.gr-raum[data-flaeche]').count() === 1, 'Entf → Schacht: grau, nur noch ein Raum');
await einlesen('raeume.ifc', undefined, undefined, true);
ok(await zeile('Räume') === '0 0 0 1', 'Neu eingelesen: der Schacht bleibt weg – ' + await zeile('Räume'));
await a.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
await a.locator('.grundriss-bild g.gr-flaeche.weg path').click({ button: 'right', force: true });
await a.getByRole('menuitem', { name: 'Doch ein Raum' }).click();
await a.locator('.grundriss-bild g.gr-raum[data-flaeche]').nth(1).waitFor();
ok(await a.locator('.grundriss-bild g.gr-flaeche').count() === 0, '„Doch ein Raum“: wieder zwei Räume');
await einlesen('raeume.ifc');
ok(await zeile('Räume') === '0 0 0 2', 'und beim neuen Einlesen derselbe Raum (gleiche Kennung) – ' + await zeile('Räume'));
await a.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
// Plan mit einem Raum, die zweite Fläche ohne: gelb gestrichelt „＋ Raum“ – Klick nimmt sie mit dem Neu-Fenster als Raum an
await einlesen('raeume-teil.ifc', undefined, /Ein weiteres Gebäude/);
await a.getByRole('dialog').getByRole('button', { name: 'Übernehmen' }).click();
await a.getByText('„raeume-teil.ifc“ ist ins Gebäudemodell übernommen.').waitFor();
const frei = a.locator('.grundriss-bild g.gr-flaeche:not(.weg)');
await a.locator('.grundriss-bild g.gr-raum[data-raum]').waitFor({ timeout: 30000 });   // das Netz des neuen Plans ist da (vorher galt das alte ohne Räume)
ok(await frei.count() === 1 && /＋ Raum/.test(await frei.textContent()) && await a.locator('.grundriss-bild g.gr-raum[data-raum]').count() === 1, 'Plan mit einem Raum: die zweite Fläche „＋ Raum“, der Raum aus dem Plan daneben');
await frei.locator('path').click({ force: true });
const nf = a.getByRole('dialog'); await nf.getByText(/als Raum annehmen/).waitFor();
ok(Number((await nf.getByLabel(/^Fläche/).inputValue()).replace(',', '.')) > 11, 'Neu-Fenster mit der Fläche: ' + await nf.getByLabel(/^Fläche/).inputValue());
await nf.getByLabel(/^Bezeichnung/).fill('Bad'); await nf.getByRole('button', { name: 'Anlegen' }).click();
await a.locator('.grundriss-bild g.gr-raum[data-flaeche].an').waitFor();
ok(await frei.count() === 0 && await a.locator('.platz-rechts').getByLabel(/^Bezeichnung/).inputValue() === 'Bad', 'angenommen: Raum „Bad“, rechts seine Karte');
console.log(fehler.length ? 'Fehler:\n' + fehler.join('\n') : 'keine JavaScript-Fehler');
if (fehler.length) process.exitCode = 1;
await br.close();
