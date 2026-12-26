// Gebäudemodell, Ansicht „Maßnahmen“ (Entwurf „Maßnahme und Leistung“, Entscheidungen 23.12.2026): Eine Maßnahme hat einen Bereich aus Räumen;
// was sich dort zwischen Bestand und Geplant ändert, gehört von selbst dazu, der Rest steht unter „Noch keiner Maßnahme zugeordnet“.
// Eine Leistung (ohne Bauteil) hängt an der Maßnahme – Menge und Verbindung sind Aussage und Beziehung mit Beleg. Läuft nach f2.mjs.
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
import { alsGesagt } from './_sagen.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle, vorgang) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: alsGesagt(befehle, beleg, 'bestand').map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b, ...(vorgang ? { vorgang } : {}) })) } })).json()).ergebnis;
await belegVorgeben(a, B);
let S = await snap();
const p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name));
const beleg = S.beleg.find((x) => !x.geloescht && x.werte.projekt === p.id && x.werte.quelle === 'Prüfablauf').id;
const v = crypto.randomUUID(), z = { projekt: p.id, version: v };
const haus = crypto.randomUUID(), og = crypto.randomUUID(), bad = crypto.randomUUID(), flur = crypto.randomUUID(), alt = crypto.randomUUID(), neu = crypto.randomUUID(), mass = crypto.randomUUID();
const bez = (von, von_art, art, nach, nach_art, zustand, rolle) => ({ objekt: 'beziehung', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...z, von, von_art, art, nach, nach_art, zustand, beleg, ...(rolle ? { rolle } : {}) } });
const gibt = (traeger) => ({ objekt: 'angabe', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...z, traeger, traeger_art: 'raum', eigenschaft: 'gibt_es', wort: 'ja', zustand: 'bestand', beleg } });   // den Raum gibt es im Bestand heute
const sag = (traeger, eigenschaft, zahl) => ({ objekt: 'angabe', art: 'anlegen', objektId: crypto.randomUUID(), werte: { ...z, traeger, traeger_art: 'raum', eigenschaft, zahl, zustand: 'bestand', beleg } });
let r = await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Maßnahmen', gueltig: false } }]);
r = r.concat(await bef([{ objekt: 'gebaeude', art: 'anlegen', objektId: haus, werte: { ...z, name: 'Prüfhaus' } }]));
r = r.concat(await bef([{ objekt: 'geschoss', art: 'anlegen', objektId: og, werte: { ...z, name: '2. OG', ebene: 2 } }, bez(og, 'geschoss', 'gehoert_zu', haus, 'gebaeude', 'bestand')], crypto.randomUUID()));
r = r.concat(await bef([
  { objekt: 'aufbau', art: 'anlegen', objektId: alt, werte: { ...z, name: 'Fliese im Mörtelbett', art: 'bodenbelag', einheit: 'm2' } },
  { objekt: 'aufbau', art: 'anlegen', objektId: neu, werte: { ...z, name: 'Fliese auf Abdichtung', art: 'bodenbelag', einheit: 'm2' } }]));
for (const [id, name, fl] of [[bad, 'Bad', 4.8], [flur, 'Flur', 6]]) r = r.concat(await bef([{ objekt: 'raum', art: 'anlegen', objektId: id, werte: { ...z, name } }, bez(id, 'raum', 'gehoert_zu', og, 'geschoss', 'bestand'), gibt(id),
  sag(id, 'flaeche', fl), sag(id, 'hoehe', 2.6), bez(id, 'raum', 'hat_aufbau', alt, 'aufbau', 'bestand', 'boden'), bez(id, 'raum', 'hat_aufbau', neu, 'aufbau', 'ziel', 'boden')], crypto.randomUUID()));
r = r.concat(await bef([{ objekt: 'massnahme', art: 'anlegen', objektId: mass, werte: { ...z, name: 'Badsanierung', von: 'bestand', nach: 'ziel', raeume: bad } }]));
ok(r.every((e) => !e.fehler), 'Prüfhaus mit Bad und Flur (beide: neuer Boden geplant) und Maßnahme „Badsanierung“ mit Bereich Bad angelegt ' + (r.find((e) => e.fehler)?.fehler ?? ''));

await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Maßnahmen/ }).click();
await a.getByRole('tab', { name: 'Maßnahmen', exact: true }).click();
const m = a.getByRole('region', { name: 'Maßnahme Badsanierung' }); await m.waitFor();
const text = async (l) => (await l.locator('tr.nr-zeile').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
// 1) der Bereich teilt die Änderungen auf
{ const t = await text(m), frei = await text(a.getByRole('region', { name: 'Noch keiner Maßnahme zugeordnet' }));
  ok(/Bestand heute → Geplanter Zustand · Bereich: Bad/.test((await m.locator('.nr-kopf').innerText()).replace(/\s+/g, ' ')), 'Kopf: von → zu und Bereich – ' + (await m.locator('.nr-kopf').innerText()).replace(/\s+/g, ' '));
  ok(t.length === 4 && t.filter((x) => /2\. OG · Bad/.test(x)).length === 2 && /neu 4,8 m²/.test(t.join('|')) && /entfällt 4,8 m²/.test(t.join('|')), 'Badsanierung: neuer Boden und der bisherige als „entfällt“, je 4,8 m² · ' + t.join(' | '));
  // was dafür zu tun ist, steht je Maßnahme getrennt da (24.12.2026): im Bad bei der Badsanierung, im Flur bei keiner
  ok(t.filter((x) => /(zurückbauen|herstellen).* Bad 4,8 m²/.test(x)).length === 2 && frei.filter((x) => /(zurückbauen|herstellen).* Flur 6 m²/.test(x)).length === 2, 'Rückbau und Herstellen getrennt nach Maßnahme · ' + [...t, ...frei].filter((x) => /zurückbauen|herstellen/.test(x)).join(' | '));
  ok(frei.length === 4 && frei.filter((x) => /2\. OG · Flur/.test(x)).length === 2, 'Noch keiner Maßnahme zugeordnet: die beiden Änderungen im Flur · ' + frei.join(' | ')); }
// 2) „Leistung“: Arbeit ohne Bauteil an der Maßnahme – entsteht mit Beziehung und Aussage
await m.getByRole('button', { name: 'Badsanierung', exact: true }).click();
await a.locator('.menueleiste').getByRole('button', { name: 'Leistung', exact: true }).click();
{ await a.getByRole('dialog', { name: 'Leistung · Badsanierung' }).getByRole('button', { name: 'ohne Position eintragen …' }).click();   // gesucht wird im Baukasten und in den Positionen – hier von Hand
  const f = a.getByRole('dialog').last(); await f.waitFor();
  await f.getByLabel('Bezeichnung').fill('Schlitze stemmen'); await f.getByLabel('Menge', { exact: true }).fill('12');
  await f.getByRole('button', { name: 'Anlegen', exact: true }).click(); await a.waitForTimeout(900);
  const t = await text(m); ok(t.some((x) => /^Schlitze stemmen – ?A? 12 /.test(x)), 'Leistung „Schlitze stemmen“ steht unter der Maßnahme, Menge 12 mit Belegstufe · ' + t.join(' | '));
  S = await snap(); const l = S.leistung?.find((x) => !x.geloescht && x.werte.name === 'Schlitze stemmen');
  const b = l && S.beziehung.find((x) => !x.geloescht && x.werte.von === l.id && x.werte.art === 'gehoert_zu' && x.werte.nach === mass), an = l && S.angabe.find((x) => !x.geloescht && x.werte.traeger === l.id && x.werte.eigenschaft === 'menge');
  ok(!!l && l.werte.massnahme === mass && !!b && b.werte.beleg === beleg && !!an && an.werte.zahl === 12 && an.werte.beleg === beleg, 'in der Datenbank: Leistung, Beziehung „gehört zu“ zur Maßnahme und Aussage „Menge 12“ – beide mit Beleg'); }
// 3) den Flur in den Bereich nehmen: seine Änderungen wandern zur Maßnahme
r = await bef([{ objekt: 'massnahme', art: 'aendern', objektId: mass, werte: { raeume: bad + ',' + flur } }]); await a.waitForTimeout(900);
{ const t = await text(m); ok(!r[0].fehler && t.filter((x) => /Flur/.test(x)).length === 2 && await a.getByRole('region', { name: 'Noch keiner Maßnahme zugeordnet' }).count() === 0, 'Flur im Bereich: 4 Änderungen bei der Maßnahme, nichts mehr unzugeordnet'); }
// 4) der Bereich kennt auch die Hülle (Entscheidung 23.12.2026): Eine Leistung des Generators (Gerüst, an den Außenwänden; hier ohne Menge, die schriebe nur er selbst) steht erst unter
//    „Noch keiner Maßnahme zugeordnet“ – und gehört von selbst zur Maßnahme, sobald deren Bereich „Außenwände“ nennt
r = await bef([{ objekt: 'leistung', art: 'anlegen', objektId: crypto.randomUUID(), herkunft: 'gebaeudewissen', werte: { ...z, kennung: 'gw:geruest', name: 'Fassadengerüst', art: 'geruest', teil: 'aussenwand', rechenweg: 'Summe über 2 Außenwände: 90 + 90 m²' } }]); await a.waitForTimeout(900);
{ const frei = await text(a.getByRole('region', { name: 'Noch keiner Maßnahme zugeordnet' }));
  ok(!r[0].fehler && frei.some((x) => /^Fassadengerüst/.test(x)), 'Gerüst des Generators: steht unter „Noch keiner Maßnahme zugeordnet“ · ' + (r[0].fehler ?? frei.join(' | '))); }
r = await bef([{ objekt: 'massnahme', art: 'aendern', objektId: mass, werte: { huelle: 'aussenwand' } }]); await a.waitForTimeout(900);
{ const t = await text(m);
  ok(!r[0].fehler && t.some((x) => /^Fassadengerüst/.test(x)) && /Bereich: Außenwände, Bad, Flur/.test((await m.locator('.nr-kopf').innerText()).replace(/\s+/g, ' ')) && await a.getByRole('region', { name: 'Noch keiner Maßnahme zugeordnet' }).count() === 0,
    'Bereich „Außenwände“: das Gerüst gehört von selbst zur Maßnahme · ' + (await m.locator('.nr-kopf').innerText()).replace(/\s+/g, ' ')); }
// 5) Fenster, Kellerdecke und Anlagen sind eigene Bereiche (Entscheidung 24.12.2026): Neue Fenster gehören nicht zu „Außenwände“, sondern zu „Fenster“
r = await bef([{ objekt: 'leistung', art: 'anlegen', objektId: crypto.randomUUID(), herkunft: 'gebaeudewissen', werte: { ...z, kennung: 'gw:fenster.eg:herstellen', name: 'Neue Fenster', art: 'herstellen', teil: 'fenster' } }]); await a.waitForTimeout(900);
ok(!r[0].fehler && (await text(a.getByRole('region', { name: 'Noch keiner Maßnahme zugeordnet' }))).some((x) => /^Neue Fenster/.test(x)), 'neue Fenster: „Außenwände“ reicht nicht, sie sind ein eigener Bereich');
r = await bef([{ objekt: 'massnahme', art: 'aendern', objektId: mass, werte: { huelle: 'aussenwand,fenster' } }]); await a.waitForTimeout(900);
ok(!r[0].fehler && (await text(m)).some((x) => /^Neue Fenster/.test(x)) && /Bereich: Außenwände, Fenster, Bad, Flur/.test((await m.locator('.nr-kopf').innerText()).replace(/\s+/g, ' ')), 'Bereich „Fenster“: jetzt gehören sie zur Maßnahme');
ok(!fehler.length, 'keine Fehler auf der Seite ' + fehler.join(' | '));
await br.close();
