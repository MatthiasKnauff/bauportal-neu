// Bauportal per Text steuern (21.12.2026, KI-Schicht): in der Suche über alles (Strg+K) einen Satz eingeben → KI-Zeile → Vorschlag → Ausführen.
// Ollama-Nachbau antwortet wie eine KI: Benachrichtigungen aus, Erinnerung mit Projekt, Seite öffnen. Ausgeführt wird erst nach dem Klick.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000';
let gefragt = '';
const ollama = createServer((req, res) => { let roh = ''; req.on('data', (t) => (roh += t)); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'test' }] }));
  gefragt = JSON.parse(roh).messages?.map((m) => m.content).join('\n') ?? roh;
  const anweisung = /Anweisung: (.*)/.exec(gefragt)?.[1] ?? '';
  const heute = /Heute: (\S+)/.exec(gefragt)?.[1];
  const projekt = /^Projekte[^\n]*\n([0-9a-f-]{36}): /m.exec(gefragt)?.[1] ?? '';
  const seite = /^(verwaltung\.\S+): Meldungen/m.exec(gefragt)?.[1] ?? '';
  let antwort;
  if (/Benachrichtigungen/.test(anweisung)) antwort = { aktion: 'meldungen', angaben: { an: false }, erklaerung: 'Alle Benachrichtigungen für dich aus.', p: 0.9 };
  else if (/erinnere/.test(anweisung)) antwort = { aktion: 'erinnern', angaben: { titel: 'Statik nachfragen', faellig: heute, projekt }, erklaerung: 'To-do „Statik nachfragen“ für heute im Musterprojekt.', p: 0.9 };
  else if (/Mail/.test(anweisung)) antwort = { aktion: 'mail', angaben: { an: 'Muster, Niemand Unbekannt', betreff: 'Termin Baustelle', text: 'Guten Tag, wir schlagen Donnerstag vor.' }, erklaerung: 'Mail an Muster entwerfen.', p: 0.9 };
  else if (/Version/.test(anweisung)) antwort = { aktion: 'version', angaben: { seite: /^(bauzeitenplan\.\S+): /m.exec(gefragt)?.[1] ?? '' }, erklaerung: 'Neue Version im Bauzeitenplan.', p: 0.9 };
  else if (/Meldungen/.test(anweisung)) antwort = { aktion: 'seite', angaben: { seite }, erklaerung: 'Verwaltung → Meldungen öffnen.', p: 0.9 };
  else antwort = { aktion: '', angaben: {}, erklaerung: 'Dafür gibt es keine Aktion.', p: 0 };
  res.end(JSON.stringify({ message: { content: JSON.stringify(antwort) } }));
}); });
await new Promise((r) => ollama.listen(11499, '127.0.0.1', r));
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(500);
const bef = async (b) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] } }); return (await r.json()).ergebnis?.[0]; };
await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://127.0.0.1:11499', modell: 'test', aktiv: true } });
await a.reload(); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const ich = (await S()).benutzer.find((b) => b.werte.anmeldename === 'mk')?.id;

const sagen = async (satz) => {
  await a.keyboard.press('Control+k'); const d = a.getByRole('dialog', { name: 'Suche über alles' }); await d.waitFor();
  await d.getByRole('searchbox').fill(satz); await a.waitForTimeout(300);
  const z = d.getByRole('option', { name: /Die KI fragen/ }); ok(await z.count() === 1, `KI-Zeile zu „${satz}“`);
  await z.click(); await d.locator('.steuern-vorschlag').waitFor({ timeout: 20000 }); await a.waitForTimeout(200);
  return d;
};

// 1) alle Benachrichtigungen aus – erst der Vorschlag, dann Ausführen
let d = await sagen('schalte alle meine Benachrichtigungen ab');
ok(/^Aktionen/m.test(gefragt) && /^meldungen – /m.test(gefragt) && /^Regeln/m.test(gefragt) && /^Projekte/m.test(gefragt), 'Anfrage: Aktionen, Regeln und Projekte dabei');
ok(/Alle Benachrichtigungen für dich aus\./.test(await d.locator('.steuern-vorschlag').innerText()), 'Erklärung der KI im Vorschlag');
let vorher = (await S()).zutun_eigen.filter((x) => x.werte.benutzer === ich && x.werte.wie === 'aus').length;
ok(vorher === 0, 'vorher keine eigene Regel aus');
await d.getByRole('button', { name: 'Ausführen' }).click(); await a.waitForTimeout(800);
ok(await a.getByRole('dialog', { name: 'Suche über alles' }).count() === 0, 'Suche zu nach dem Ausführen');
const aus = (await S()).zutun_eigen.filter((x) => x.werte.benutzer === ich && x.werte.wie === 'aus' && !x.werte.geloescht);
ok(aus.length >= 3, `${aus.length} eigene Regeln auf „aus“`);
ok(/Regeln für dich aus/.test(await a.locator('.hinweise').innerText()), 'Hinweis nach dem Ausführen');

// 2) Erinnerung mit Projekt und Datum
d = await sagen('erinnere mich heute an die Statik Musterprojekt');
await d.getByRole('button', { name: 'Ausführen' }).click(); await a.waitForTimeout(800);
const todo = (await S()).aufgabe.find((x) => x.werte.titel === 'Statik nachfragen' && !x.werte.geloescht);
ok(!!todo && todo.werte.personen === ich && todo.werte.von === ich, 'To-do angelegt, für mich');
ok(!!todo && !!todo.werte.projekt && !!todo.werte.faellig, 'To-do mit Projekt und Fälligkeit');

// 3) Seite öffnen
d = await sagen('zeig mir die Meldungen der Verwaltung');
await d.getByRole('button', { name: 'Ausführen' }).click(); await a.waitForTimeout(1000);
ok(await a.getByRole('heading', { name: 'Meldungen' }).count() >= 1, 'Verwaltung → Meldungen offen');

// 3b) Mail-Entwurf: das Mail-Fenster mit Betreff und Text, verschickt wird dort
const kontaktName = (await S()).kontakt.find((k) => !k.geloescht && k.werte.name)?.werte.name ?? 'Muster';
d = await sagen(`schreib eine Mail an ${kontaktName} wegen Termin`);
await d.getByRole('button', { name: 'Ausführen' }).click(); await a.waitForTimeout(800);
const mw = a.getByRole('dialog', { name: /Mail aus dem Satz/ });
ok(await mw.count() === 1, 'Mail-Fenster offen');
ok(/Termin Baustelle/.test(await mw.locator('input, textarea').evaluateAll((l) => l.map((e) => e.value).join(' '))), 'Betreff und Text aus dem Vorschlag');
ok(/Empfänger/.test(await a.locator('.hinweise').innerText()), 'Hinweis: nicht gefundene Empfänger:innen im Fenster wählen');
await mw.getByRole('button', { name: /Abbrechen|Schließen/ }).first().click(); await a.waitForTimeout(300);
if (await a.getByRole('dialog').count()) { const j = a.getByRole('dialog').getByRole('button', { name: /Verwerfen|Ja/ }); if (await j.count()) await j.first().click(); }

// 3c) neue Version (21.12.2026): erst die Seite, dann „Neue Version“ – ohne feste Wartezeit (der Baustein merkt sich den Wunsch)
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click(); await a.waitForTimeout(300);
d = await sagen('lege eine neue Version im Bauzeitenplan an');
await d.getByRole('button', { name: 'Ausführen' }).click();
ok(await a.getByRole('dialog', { name: /Neue Version/ }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'Bauzeitenplan offen, Fenster „Neue Version“ da');
await a.getByRole('dialog', { name: /Neue Version/ }).getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
if (await a.getByRole('dialog').count()) { const j = a.getByRole('dialog').getByRole('button', { name: /Verwerfen|Ja/ }); if (await j.count()) await j.first().click(); }

// 4) Verwerfen tut nichts
d = await sagen('schalte alle meine Benachrichtigungen ab');
await d.getByRole('button', { name: 'Verwerfen' }).click(); await a.waitForTimeout(200);
ok(await d.getByRole('option', { name: /Die KI fragen/ }).count() === 1, 'nach Verwerfen wieder die KI-Zeile');
await a.keyboard.press('Escape');

ok(!fehler.length, `keine Fehler in der Seite${fehler.length ? ': ' + fehler[0] : ''}`);
await br.close(); ollama.close();
