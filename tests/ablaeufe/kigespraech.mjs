// KI-Gespräch (29.12.2026): Die KI sieht nach, fragt zurück und schlägt vor; geändert wird erst nach dem Ja. Ein Ollama-Nachbau antwortet wie eine
// KI, nach dem letzten Satz der Person und dem, was sie in dieser Runde schon nachgesehen hat. Gegangen wird durch Fragen, Anlegen, Ändern,
// Löschen, Rückgängig, Aktionen, Öffnen, einen fehlerhaften Vorschlag und eine unlesbare Antwort.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { belegJetzt } from './_beleg.mjs';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000';
let gefragt = '', versuche = 0;
const antwortZu = (t) => {
  const g = t.slice(t.indexOf('\nGespräch:\n')), teile = g.split('\nPerson: '), letzter = teile.at(-1), satz = letzter.split('\n')[0], danach = letzter.slice(satz.length);
  const da = (art) => danach.includes(`"art":"${art}"`) && danach.includes('Ergebnis ');
  const kennung = (muster) => new RegExp(`(e\\d+) ${muster}`).exec(danach)?.[1] ?? '';
  if (/wie viele Kontakte/.test(satz)) return da('liste') ? { antwort: `Es sind ${/^(\d+) Kontakt/m.exec(danach)?.[1]}.` } : { antwort: '', nachsehen: [{ art: 'liste', objekt: 'kontakt' }] };
  if (/erinnere/.test(satz)) return da('felder') ? { antwort: 'Ich trage das für morgen ein.', vorschlag: { titel: 'To-do für morgen anlegen', schritte: [{ tun: 'anlegen', objekt: 'aufgabe', neu: 'n1', werte: { titel: 'Statik nachfragen', faellig: '2027-01-04', personen: /Es spricht: (e\d+)/.exec(t)[1] } }] } } : { antwort: '', nachsehen: [{ art: 'felder', objekt: 'aufgabe' }] };
  if (/verschiebe/.test(satz)) return da('suche') ? { antwort: 'Auf den 8. Januar?', vorschlag: { titel: 'Frist ändern', schritte: [{ tun: 'aendern', eintrag: kennung('To-do'), werte: { faellig: '2027-01-08' } }] } } : { antwort: '', nachsehen: [{ art: 'suche', text: 'Statik nachfragen' }] };
  if (/lösche/.test(satz)) return da('suche') ? { antwort: 'Weg damit?', vorschlag: { titel: 'To-do löschen', schritte: [{ tun: 'loeschen', eintrag: kennung('To-do') }] } } : { antwort: '', nachsehen: [{ art: 'suche', text: 'Statik nachfragen' }] };
  if (/zurück/.test(satz)) return { antwort: 'Den letzten Schritt?', vorschlag: { titel: 'Zurücknehmen', schritte: [{ tun: 'aktion', aktion: 'rueckgaengig', angaben: { schritte: 1 } }] } };
  if (/Benachrichtigungen/.test(satz)) return { antwort: 'Alle für dich aus?', vorschlag: { titel: 'Benachrichtigungen aus', schritte: [{ tun: 'aktion', aktion: 'meldungen', angaben: { an: false } }] } };
  if (/Mail/.test(satz)) return da('liste') ? { antwort: 'So?', vorschlag: { titel: 'Mail entwerfen', schritte: [{ tun: 'aktion', aktion: 'mail', angaben: { an: kennung('Kontakt'), betreff: 'Termin Baustelle', text: 'Guten Tag, wir schlagen Donnerstag vor.' } }] } } : { antwort: '', nachsehen: [{ art: 'liste', objekt: 'kontakt' }] };
  if (/zeig mir die Meldungen/.test(satz)) return { antwort: 'Hier sind sie.', oeffnen: { seite: /^(verwaltung\.\S+): Meldungen/m.exec(t)?.[1] ?? '' } };
  if (/kaputt/.test(satz)) return versuche++ ? { antwort: 'Jetzt lesbar.' } : null;
  if (/Unfug/.test(satz)) return /Der Vorschlag geht so nicht/.test(danach) ? { antwort: 'Das Feld gibt es nicht, tut mir leid.' } : { antwort: 'So.', vorschlag: { titel: 'x', schritte: [{ tun: 'anlegen', objekt: 'aufgabe', werte: { gibtesnicht: 1 } }] } };
  if (/Haus an/.test(satz)) return { antwort: 'Ein Haus mit einem Geschoss und einem Raum?', vorschlag: { titel: 'Haus anlegen', schritte: [{ tun: 'anlegen', objekt: 'gebaeude', neu: 'n1', werte: { name: 'KI-Haus' } }, { tun: 'anlegen', objekt: 'geschoss', neu: 'n2', werte: { gebaeude: 'n1', name: 'EG' } }, { tun: 'anlegen', objekt: 'raum', werte: { geschoss: 'n2', name: 'Küche' } }] } };
  if (/öffne das Projekt/.test(satz)) return da('liste') ? { antwort: 'Bitte.', oeffnen: { eintrag: kennung('Projekt') } } : { antwort: '', nachsehen: [{ art: 'liste', objekt: 'projekt' }] };
  if (/Was siehst du/.test(satz)) return da('bildschirm') ? { antwort: 'Gesehen.' } : { antwort: '', nachsehen: [{ art: 'bildschirm' }] };
  if (/Internet/.test(satz)) return da('netz') ? { antwort: 'Das geht hier nicht.' } : { antwort: '', nachsehen: [{ art: 'netz', frage: 'Preis WDVS 16 cm' }] };
  return { antwort: 'Was genau meinst du?' };
};
const ollama = createServer((req, res) => { let roh = ''; req.on('data', (t) => (roh += t)); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'test' }] }));
  gefragt = JSON.parse(roh).messages.at(-1).content;
  const a = antwortZu(gefragt); res.end(JSON.stringify({ message: { content: a ? JSON.stringify(a) : 'kein JSON' }, done_reason: 'stop' }));
}); });
await new Promise((r) => ollama.listen(11499, '127.0.0.1', r));
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
// nachgestelltes Gehör und Stimme: window.__hoere(satz) spricht zum Gerät, window.__gesagt sammelt das Vorgelesene
await a.addInitScript(() => {
  window.__gesagt = [];
  window.SpeechRecognition = class { start() { window.__hoere = (t) => { this.onresult?.({ results: [[{ transcript: t }]] }); this.onend?.(); }; } abort() { this.onend?.(); } };
  Object.defineProperty(window, 'speechSynthesis', { value: { cancel() {}, speak(u) { if (u.text.trim()) window.__gesagt.push(u.text); setTimeout(() => u.onend?.(), 20); } } });
});
a.on('pageerror', (e) => fehler.push(e.message));
a.setDefaultTimeout(15000);
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(500);
ok(await a.getByRole('button', { name: 'KI-Gespräch' }).count() === 0, 'ohne eingeschaltete KI kein Knopf');
const bef = async (b) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] } }); return (await r.json()).ergebnis?.[0]; };
await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://127.0.0.1:11499', modell: 'test', aktiv: true } });
await a.reload(); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const start = await S(), ich = start.benutzer.find((b) => b.werte.anmeldename === 'mk')?.id;

// 1) aus der Suche über alles: der Satz geht gleich mit
await a.keyboard.press('Control+k'); const suche = a.getByRole('dialog', { name: 'Suche über alles' }); await suche.waitFor();
await suche.getByRole('searchbox').fill('wie viele Kontakte haben wir'); await suche.getByRole('option', { name: /Die KI fragen/ }).click();
const d = a.getByRole('dialog', { name: 'KI-Gespräch' }), letzte = () => d.locator('.kig-beitrag').last();
const ruhig = async () => { await a.waitForTimeout(150); await d.locator('.kig-tut').waitFor({ state: 'detached' }); await a.waitForTimeout(100); };
await d.waitFor(); await ruhig();
const zahl = start.kontakt.filter((k) => !k.geloescht).length;
ok((await letzte().innerText()).includes(`Es sind ${zahl}.`), `nachgesehen und beantwortet (${zahl} Kontakte)`);
ok(!/[0-9a-f]{8}-[0-9a-f]{4}-/.test(gefragt), 'keine langen Kennungen in der Frage');
ok(/^aufgabe – To-dos – anlegen, ändern, löschen/m.test(gefragt) && /^meldungen – /m.test(gefragt), 'Objekte mit Rechten und Aktionen dabei');

const sagen = async (satz) => { await d.getByLabel('Was soll die KI tun?').fill(satz); await a.keyboard.press('Enter'); await ruhig(); };
const ja = async () => { await d.getByRole('button', { name: 'Ja, ausführen' }).click(); await ruhig(); };
const todo = async () => (await S()).aufgabe.find((x) => x.werte.titel === 'Statik nachfragen');

// 2) anlegen: erst nach dem Ja
await sagen('erinnere mich an die Statik');
ok(!(await todo()), 'vor dem Ja steht nichts da');
ok(/Statik nachfragen/.test(await d.locator('.kig-vorschlag').last().innerText()), 'Vorschau nennt den Titel');
await ja(); let t = await todo();
ok(t?.werte.personen === ich && t?.werte.faellig === '2027-01-04', 'To-do angelegt, für mich, mit Frist');
ok(/Erledigt/.test(await letzte().innerText()), 'gesagt, dass es erledigt ist');
// 3) ändern, das Ja geschrieben
await sagen('verschiebe das um ein paar Tage');
ok(/04\.01\.2027[\s\S]*08\.01\.2027/.test(await d.locator('.kig-vorschlag').last().innerText()), 'Vorschau: alt → neu');
await sagen('ja bitte'); ok((await todo()).werte.faellig === '2027-01-08', 'geschriebenes Ja führt aus');
// 4) verwerfen und weiterreden ändern nichts
await sagen('lösche die Erinnerung'); await d.getByRole('button', { name: 'Verwerfen' }).click();
ok(!(await todo()).geloescht, 'Verwerfen löscht nicht');
await sagen('lösche die Erinnerung'); await sagen('hm'); ok(!(await todo()).geloescht && await d.getByRole('button', { name: 'Ja, ausführen' }).count() === 0, 'Weiterreden ist kein Ja');
await sagen('lösche die Erinnerung'); await ja(); ok((await todo()).geloescht, 'nach dem Ja gelöscht');
// 5) Rückgängig über das Gespräch
await sagen('mach das zurück'); await ja(); await a.waitForTimeout(500); ok(!(await todo()).geloescht, 'zurückgenommen');
// 6) Fehler gehen an die KI zurück, nicht an die Person
await sagen('mach Unfug'); ok(await letzte().locator('.kig-vorschlag').count() === 0 && /gibt es nicht, tut mir leid/.test(await letzte().innerText()), 'fehlerhafter Vorschlag kommt nicht zur Person');
await sagen('antworte kaputt'); ok(/Jetzt lesbar/.test(await letzte().innerText()), 'unlesbare Antwort: noch einmal gefragt');
// 7) Netz ohne externe KI: ehrlich
await sagen('such im Internet nach Preisen'); ok(/nur eine KI außerhalb des Büros/.test(gefragt), 'Netzrecherche ohne externe KI: Die KI erfährt, dass es nicht geht');
// 8) Aktionen
await sagen('schalte alle meine Benachrichtigungen ab'); await ja(); await a.waitForTimeout(500);
ok((await S()).zutun_eigen.filter((x) => x.werte.benutzer === ich && x.werte.wie === 'aus').length >= 3, 'eigene Regeln aus');
await sagen('zeig mir die Meldungen der Verwaltung'); await a.waitForTimeout(500);
ok(await a.getByRole('heading', { name: 'Meldungen' }).count() >= 1, 'Seite geöffnet, ohne Ja');
await sagen('schreib eine Mail wegen Termin'); await ja();
const mw = a.getByRole('dialog', { name: /Mail aus dem Gespräch/ }); ok(await mw.count() === 1, 'Mail-Fenster offen, nicht verschickt');
ok(/Termin Baustelle/.test(await mw.locator('input, textarea').evaluateAll((l) => l.map((e) => e.value).join(' '))), 'Betreff und Text übernommen');
await mw.getByRole('button', { name: /Abbrechen|Schließen/ }).first().click(); await a.waitForTimeout(300);
const frage = a.getByRole('dialog').getByRole('button', { name: /Verwerfen|^Ja/ }); if (await frage.count()) await frage.first().click();
// 8b) Gebäudemodell: ein Vorschlag aus drei Schritten, die aufeinander zeigen; vor dem Eintragen fragt das Bauportal nach dem Beleg
await sagen('öffne das Projekt'); ok(/ist gewählt/.test(await d.innerText()) && /Muster/.test(await a.locator('.projektwahl-knopf').innerText()), 'Projekt gewählt'); const projekt = (await S()).projekt.find((x) => !x.geloescht).id;
await sagen('leg ein Haus an'); ok(/gehören zu einer Version/.test(gefragt), 'ohne Version des Gebäudemodells: Die KI erfährt es');
await a.getByRole('button', { name: 'Anhalten' }).click().catch(() => {});
await bef({ objekt: 'version', art: 'anlegen', objektId: randomUUID(), werte: { projekt, bereich: 'gebaeudemodell', name: 'Entwurf' } }); await a.waitForTimeout(500);
await sagen('leg ein Haus an'); ok(/n1|KI-Haus/.test(await d.locator('.kig-vorschlag').last().innerText()), 'Vorschau nennt das neue Haus auch am Geschoss');
await d.getByRole('button', { name: 'Ja, ausführen' }).click(); await belegJetzt(a); await ruhig(); await a.waitForTimeout(1200);
const m = await S(), haus = m.gebaeude.find((x) => x.werte.name === 'KI-Haus'), eg = m.geschoss.find((x) => x.werte.gebaeude === haus?.id), raum = m.raum.find((x) => x.werte.geschoss === eg?.id);
ok(!!haus && eg?.werte.name === 'EG' && raum?.werte.name === 'Küche', 'Haus, Geschoss und Raum stehen da und hängen zusammen');
ok(m.beziehung.some((b) => b.werte.beleg && [eg?.id, raum?.id].includes(b.werte.von)), 'die Verbindungen tragen den gewählten Beleg');
ok(/Eingetragen: Haus anlegen/.test(await letzte().innerText()), 'nach der Antwort auf den Beleg gesagt, dass es dasteht');
await sagen('Was siehst du gerade'); ok(gefragt.length > 3000 && /"art":"bildschirm"/.test(gefragt), 'die Seite gelesen');
// 8c) Netzrecherche: Quellen mit Datum als Links, Kosten des Gesprächs (die Antwort des KI-Ausgangs ist hier nachgestellt)
let runde = 0;
await a.route('**/api/ki/text', (r) => { const b = JSON.parse(r.request().postData()); const netz = b.aufgabe === 'netz';
  return r.fulfill({ json: netz ? { vorschlag: '120 bis 180 Euro je m².', extern: true, ersetzt: 0, euro: 0.02, quellen: [{ url: 'https://example.org/wdvs', titel: 'WDVS Preise', stelle: '' }, { url: 'javascript:alert(1)', titel: 'böse', stelle: '' }], vorschlaege: '<a href="https://example.org">Suche</a>' }
    : { vorschlag: JSON.stringify(runde++ ? { antwort: 'Zwischen 120 und 180 Euro je m².' } : { antwort: '', nachsehen: [{ art: 'netz', frage: 'Preis WDVS 16 cm je m²' }] }), extern: true, ersetzt: 0, euro: 0.01 } }); });
const netzKi = randomUUID(); await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: netzKi, werte: { name: 'Netz-KI', art: 'claude', modell: 'test', aktiv: true } }); await a.waitForTimeout(400);
await sagen('Was kostet ein WDVS');
ok(await letzte().locator('.netzquellen a').count() === 1 && await letzte().locator('.netzquellen a').getAttribute('href') === 'https://example.org/wdvs', 'nur echte Links als Quelle');
ok(/Aus dem Internet, \d\d\.\d\d\.\d{4}/.test(await letzte().innerText()), 'mit Datum');
ok(await letzte().locator('iframe[sandbox]').getAttribute('sandbox') === 'allow-popups allow-popups-to-escape-sandbox', 'Suchvorschläge eingesperrt');
ok(/0,04/.test(await d.locator('.kig-fuss').innerText()), 'Kosten des Gesprächs');
if (process.env.BILD) await a.screenshot({ path: process.env.BILD.replace('.png', '-netz.png') });
await a.unroute('**/api/ki/text'); await bef({ objekt: 'ki_anbindung', art: 'aendern', objektId: netzKi, werte: { aktiv: false } }); await a.waitForTimeout(400);
// 8d) sprechen: hören, vorlesen, gesprochenes Nein, auflegen
await d.getByRole('button', { name: 'Sprechen' }).click(); ok(/Ich höre zu/.test(await d.locator('.kig-ruf').innerText()), 'hört zu');
await a.evaluate(() => window.__hoere('lösche die Erinnerung')); await ruhig(); await a.waitForTimeout(300);
ok((await a.evaluate(() => window.__gesagt)).join(' ').includes('Weg damit?'), 'liest die Antwort vor');
await a.evaluate(() => window.__hoere('nein')); await a.waitForTimeout(300); ok(!(await todo()).geloescht && await d.getByRole('button', { name: 'Ja, ausführen' }).count() === 0, 'gesprochenes Nein verwirft');
if (process.env.BILD) await a.screenshot({ path: process.env.BILD.replace('.png', '-ruf.png') });
await d.getByRole('button', { name: 'Auflegen' }).click(); ok(await d.getByLabel('Was soll die KI tun?').count() === 1, 'aufgelegt');
// 8e) am Handy passt es in die Breite
await d.getByRole('button', { name: 'Fenster schließen' }).click(); await a.setViewportSize({ width: 390, height: 780 }); await a.getByRole('button', { name: 'KI-Gespräch' }).click(); await a.waitForTimeout(400);
{ const k = await d.boundingBox(); ok(k.x >= 0 && k.x + k.width <= 390 && (await d.getByRole('button', { name: 'Senden' }).evaluate((x) => x.getBoundingClientRect().right <= x.closest('.schwebefenster').getBoundingClientRect().right)), 'am Handy passt das Fenster in die Breite'); } if (process.env.BILD) await a.screenshot({ path: process.env.BILD.replace('.png', '-handy.png') });
await a.setViewportSize({ width: 1600, height: 1000 }); await a.waitForTimeout(300);
// 9) schließen und öffnen: das Gespräch ist noch da; neues Gespräch: leer
const vorher = await d.locator('.kig-beitrag').count();
await d.getByRole('button', { name: 'Fenster schließen' }).click(); await a.getByRole('button', { name: 'KI-Gespräch' }).click();
ok(await d.locator('.kig-beitrag').count() === vorher, 'Gespräch übersteht das Schließen');
if (process.env.BILD) await a.screenshot({ path: process.env.BILD });
await d.getByRole('button', { name: 'Neues Gespräch' }).click(); ok(await d.locator('.kig-beitrag').count() === 0, 'neues Gespräch: leer');
// 10) KI aus: Knopf und Fenster weg
await a.getByRole('switch', { name: 'KI-Modus' }).click(); await a.waitForTimeout(200);
ok(await d.count() === 0 && await a.getByRole('button', { name: 'KI-Gespräch' }).count() === 0, 'KI aus: kein Gespräch');
ok(!fehler.length, `keine Fehler in der Seite${fehler.length ? ': ' + fehler[0] : ''}`);
await br.close(); ollama.close();
