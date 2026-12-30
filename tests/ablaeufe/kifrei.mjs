// KI-Gespräch, frei geredet (Wunsch 30.12.2026): „Parkett im ganzen Haus, nur nicht in den Schlafzimmern und Bädern“ wird ein Vorschlag für viele Räume,
// der die Ausnahmen zeigt; „denk an die Sommerferien“ eine Änderung am Bauzeitenplan, die ihre Folgen zeigt, bevor sie gilt. Ein Ollama-Nachbau antwortet
// wie eine KI: Er sieht nach und wählt aus dem, was er bekommt. Vorgeschichte: Kataloge eingespielt (Vorlage k4).
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { belegJetzt } from './_beleg.mjs';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000';
let gefragt = '';
const RAEUME = ['Wohnzimmer', 'Küche', 'Flur', 'Schlafzimmer', 'Kinderzimmer', 'Bad'];
const antwortZu = (t) => {
  const g = t.slice(t.indexOf('\nGespräch:\n')), letzter = g.split('\nPerson: ').at(-1), satz = letzter.split('\n')[0], danach = letzter.slice(satz.length);
  const da = (art) => danach.includes(`"art":"${art}"`);
  const raeume = (ohne) => [...danach.matchAll(/^(e\d+) Raum „([^“]+)“/gm)].filter((x) => !ohne.test(x[2])).map((x) => x[1]);
  if (/Haus an/.test(satz)) return { antwort: 'So?', vorschlag: { titel: 'Haus anlegen', schritte: [{ tun: 'anlegen', objekt: 'gebaeude', neu: 'n1', werte: { name: 'Freihaus' } }, { tun: 'anlegen', objekt: 'geschoss', neu: 'n2', werte: { gebaeude: 'n1', name: 'EG' } },
    ...RAEUME.map((name) => ({ tun: 'anlegen', objekt: 'raum', werte: { geschoss: 'n2', name, flaeche: 20 } }))] } };
  if (/Fliesen im Wohnzimmer/.test(satz)) return /geht so nicht/.test(danach) ? { antwort: 'Die Vorlage passt nicht zum Boden. Welche Fliese soll es sein?' } : da('liste') ? { antwort: 'So?', vorschlag: { titel: 'x', schritte: [{ tun: 'aktion', aktion: 'raumflaeche', angaben: { flaeche: 'boden', vorlage: '345.01', raeume: raeume(/^(?!Wohn)/) } }] } } : { antwort: '', nachsehen: [{ art: 'liste', objekt: 'raum' }] };
  if (/Parkett/.test(satz)) {
    if (!da('liste') || !da('baukasten')) return { antwort: '', nachsehen: [{ art: 'liste', objekt: 'raum' }, { art: 'baukasten', text: 'Parkett' }] };
    const nr = /Parkett: .*?(\d+)\*? Eiche Stabparkett Schiffsverband/.exec(danach)?.[1];
    return { antwort: 'Parkett überall, außer in Schlafzimmer, Kinderzimmer und Bad. Das Kinderzimmer habe ich zu den Schlafzimmern gezählt.', vorschlag: { titel: 'Parkett planen', schritte: [{ tun: 'aktion', aktion: 'raumflaeche', angaben: { flaeche: 'boden', vorlage: '353.02', schichten: { Parkett: Number(nr) }, raeume: raeume(/Schlaf|Kinder|Bad/) } }] } };
  }
  if (/Raumhöhe/.test(satz)) return da('liste') ? { antwort: 'Alle bis auf den Flur?', vorschlag: { titel: 'Höhe eintragen', schritte: [{ tun: 'aendern', eintraege: raeume(/Flur/), werte: { hoehe: 2.6 } }] } } : { antwort: '', nachsehen: [{ art: 'liste', objekt: 'raum' }] };
  if (/Sommerferien/.test(satz)) { const z = (n) => [...danach.matchAll(/^(e\d+) +(\S+) \|/gm)].find((x) => x[2] === n)?.[1];
    return da('termine') ? { antwort: 'In den Ferien ist weniger los, dann lege ich den lauten Abbruch dorthin.', vorschlag: { titel: 'Abbruch in die Ferien legen', schritte: [{ tun: 'aendern', eintrag: z('Abbruch'), werte: { anfang_nicht_vor: '2027-07-19' } }] } } : { antwort: '', nachsehen: [{ art: 'termine' }] }; }
  return { antwort: 'Was genau meinst du?' };
};
const ollama = createServer((req, res) => { let roh = ''; req.on('data', (t) => (roh += t)); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'test' }] }));
  gefragt = JSON.parse(roh).messages.at(-1).content;
  res.end(JSON.stringify({ message: { content: JSON.stringify(antwortZu(gefragt)) }, done_reason: 'stop' }));
}); });
await new Promise((r) => ollama.listen(11499, '127.0.0.1', r));
const br = await chromium.launch(), fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: process.env.BILD ? 2 : 1 })).newPage();
a.on('pageerror', (e) => fehler.push(e.message)); a.setDefaultTimeout(15000);
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const bef = async (b) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] } }); const e = (await r.json()).ergebnis?.[0]; if (e && e.ok === false) console.log('abgelehnt', JSON.stringify(e)); return e; };
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://127.0.0.1:11499', modell: 'test', aktiv: true } });
const projekt = randomUUID(), gm = randomUUID(), bzp = randomUUID(), abbruch = randomUUID(), maurer = randomUUID();
await bef({ objekt: 'projekt', art: 'anlegen', objektId: projekt, werte: { nummer: 'F900', name: 'Freigespräch' } });
await bef({ objekt: 'version', art: 'anlegen', objektId: gm, werte: { projekt, bereich: 'gebaeudemodell', name: 'Entwurf' } });
await bef({ objekt: 'version', art: 'anlegen', objektId: bzp, werte: { projekt, bereich: 'bauzeitenplan', name: 'Bauablauf' } });
await bef({ objekt: 'zeitplan', art: 'anlegen', objektId: randomUUID(), werte: { projekt, version: bzp, anfang: '2027-06-07' } });
await bef({ objekt: 'vorgang', art: 'anlegen', objektId: abbruch, werte: { projekt, version: bzp, name: 'Abbruch', dauer: 5, reihe: 1 } });
await bef({ objekt: 'vorgang', art: 'anlegen', objektId: maurer, werte: { projekt, version: bzp, name: 'Rohbau', dauer: 10, reihe: 2 } });
await bef({ objekt: 'verknuepfung', art: 'anlegen', objektId: randomUUID(), werte: { projekt, version: bzp, von: abbruch, nach: maurer, art: 'ea' } });
await a.evaluate((p) => localStorage.setItem('bp_projekt', JSON.stringify(p)), projekt);
await a.reload(); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
await a.getByRole('button', { name: 'KI-Gespräch' }).click();
const d = a.getByRole('dialog', { name: 'KI-Gespräch' }), letzte = () => d.locator('.kig-beitrag').last(), vorschlag = () => d.locator('.kig-vorschlag').last().innerText();
const ruhig = async () => { await a.waitForTimeout(150); await d.locator('.kig-tut').waitFor({ state: 'detached' }); await a.waitForTimeout(100); };
const sagen = async (satz) => { await d.getByLabel('Was soll die KI tun?').fill(satz); await a.keyboard.press('Enter'); await ruhig(); };
const ja = async () => { await d.getByRole('button', { name: 'Ja, ausführen' }).click(); await ruhig(); };

// 1) ein Haus zum Reden
await sagen('leg ein Haus an'); await d.getByRole('button', { name: 'Ja, ausführen' }).click(); await belegJetzt(a); await ruhig(); await a.waitForTimeout(1200);
ok((await S()).raum.filter((r) => r.werte.version === gm).length === 6, 'Haus mit sechs Räumen');
// 2) viele Räume auf einmal, mit Ausnahmen
await sagen('Parkett im ganzen Haus, nur nicht in den Schlafzimmern und im Bad'); let v = await vorschlag();
ok(/353\.02 Estrich \+ Parkett/.test(v) && /Stabparkett Schiffsverband/.test(v), 'der Aufbau aus dem Baukasten, mit der genannten Sorte');
ok(/3 Räume[\s\S]*Wohnzimmer \(EG\)[\s\S]*Bleibt, wie es ist[\s\S]*Bad \(EG\)/.test(v) && /60\S* m²/.test(v), 'die Räume, die Ausnahmen und die Fläche');
if (process.env.BILD) await a.screenshot({ path: process.env.BILD });
await ja(); await a.waitForTimeout(1500);
const boeden = async () => { const m = await S(); return m.beziehung.filter((b) => !b.geloescht && b.werte.art === 'hat_aufbau' && b.werte.rolle === 'boden').map((b) => ({ raum: m.raum.find((r) => r.id === b.werte.von)?.werte.name, zustand: b.werte.zustand, beleg: b.werte.beleg, aufbau: m.aufbau.find((x) => x.id === b.werte.nach)?.werte.name })); };
let l = await boeden();
ok(l.map((x) => x.raum).sort().join() === 'Flur,Küche,Wohnzimmer', `Parkett genau in den drei Räumen (${l.map((x) => x.raum).join(', ')})`);
ok(l.every((x) => x.zustand === 'ziel' && x.beleg && /Stabparkett/.test(x.aufbau)) && new Set(l.map((x) => x.aufbau)).size === 1, 'geplant, mit Beleg, ein gemeinsamer Aufbau');
await a.keyboard.press('Escape').catch(() => {});
// 3) dieselbe Änderung an vielen Einträgen
await sagen('die Raumhöhe ist überall 2,60, nur im Flur nicht'); v = await vorschlag();
ok(/5 Räume ändern/.test(v) && /Nicht dabei[\s\S]*Flur/.test(v), 'ein Schritt für fünf Räume, der Flur steht als nicht dabei');
await ja(); await a.waitForTimeout(1200);
ok((await S()).raum.filter((r) => r.werte.version === gm && Number(r.werte.hoehe) === 2.6).length === 5, 'fünf Räume geändert');
// 4) was nicht passt, erfährt die KI und fragt nach
await sagen('Fliesen im Wohnzimmer'); ok(/passt nicht zur Fläche/.test(gefragt) && /Welche Fliese/.test(await letzte().innerText()), 'unpassende Vorlage: Rückfrage statt Fehler');
// 5) Umstände im Terminplan: Die Folgen stehen da, bevor es gilt
await sagen('denk beim Terminplan an die Sommerferien, da ist weniger los'); v = await vorschlag();
ok(/Abbruch \| 2027-06-07 bis 2027-06-11/.test(gefragt), 'die KI bekommt gerechnete Termine');
ok(/Wirkung auf den Bauzeitenplan[\s\S]*18\.06\.27|Wirkung auf den Bauzeitenplan[\s\S]*→/.test(v) && /Rohbau Mo/.test(v), 'neues Ende und verschobene Leistungen in der Vorschau');
if (process.env.BILD) await a.screenshot({ path: process.env.BILD.replace('.png', '-termine.png') });
const vor = (await S()).vorgang.find((x) => x.id === abbruch).werte.anfang_nicht_vor; await ja(); await a.waitForTimeout(500);
ok(!vor && (await S()).vorgang.find((x) => x.id === abbruch).werte.anfang_nicht_vor === '2027-07-19', 'erst nach dem Ja im Plan');
await sagen('und sonst'); ok(/\[Das Bauportal zeigt der Person: .*Wirkung auf den Bauzeitenplan/.test(gefragt), 'die KI weiß, was gezeigt wurde');
ok(!fehler.length, `keine Fehler in der Seite${fehler.length ? ': ' + fehler[0] : ''}`);
await br.close(); ollama.close();
