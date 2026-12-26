// Schadstoffe in Räumen und beim Abbruch (Entscheidung 24.12.2026; Ansicht „Maßnahmen“): Aus Baujahr und Schichtart folgt der Verdacht – daneben Analyse
// und möglicher Mehrpreis. Der Befund hängt am heutigen Aufbau und wählt im Rückbau die Variante dafür. Läuft nach f2, positionen und gebaeudewissen
// (Kataloge eingespielt).
import { chromium } from 'playwright';
import { belegVorgeben } from './_beleg.mjs';
import { alsGesagt } from './_sagen.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1300 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle, vorgang) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: alsGesagt(befehle, beleg, 'bestand').map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b, ...(vorgang ? { vorgang } : {}) })) } })).json()).ergebnis;
const S = await snap(), p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), beleg = S.beleg.find((x) => !x.geloescht && x.werte.projekt === p.id && x.werte.quelle === 'Prüfablauf').id;
const v = crypto.randomUUID(), z = { projekt: p.id, version: v }, [haus, eg, wz, flur, alt, neu, wand] = Array.from({ length: 7 }, () => crypto.randomUUID());
const an = (objekt, objektId, werte) => ({ objekt, art: 'anlegen', objektId, werte: { ...z, ...werte } }), bez = (von, von_art, art, nach, nach_art, zustand, rolle) => an('beziehung', crypto.randomUUID(), { von, von_art, art, nach, nach_art, zustand, beleg, ...(rolle ? { rolle } : {}) });
const sag = (traeger, traeger_art, eigenschaft, w, zustand = 'bestand') => an('angabe', crypto.randomUUID(), { ...(traeger ? { traeger, traeger_art } : { gebaeude: haus }), eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg });
let r = await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Schadstoffe', gueltig: false } }]);
r = r.concat(await bef([an('gebaeude', haus, { name: 'Altbau' })]), await bef([an('geschoss', eg, { name: 'EG', ebene: 0 }), bez(eg, 'geschoss', 'gehoert_zu', haus, 'gebaeude', 'bestand')], crypto.randomUUID()));
r = r.concat(await bef([an('aufbau', alt, { name: 'PVC auf Estrich', art: 'bodenbelag', einheit: 'm2' }), an('aufbau', neu, { name: 'Trockenestrich mit Parkett', art: 'bodenbelag', einheit: 'm2' })]));
for (const [i, [material, dicke]] of [['Mineralwolle', 4], ['Zementestrich', 5], ['PVC-Belag, geklebt', 0.3]].entries()) { const id = crypto.randomUUID(); r = r.concat(await bef([an('aufbau_schicht', id, { material, dicke, reihe: i + 1 }), bez(id, 'aufbau_schicht', 'gehoert_zu', alt, 'aufbau', 'bestand')], crypto.randomUUID())); }
for (const [id, name, fl] of [[wz, 'Wohnen', 20], [flur, 'Flur', 5]]) r = r.concat(await bef([an('raum', id, { name }), bez(id, 'raum', 'gehoert_zu', eg, 'geschoss', 'bestand'), sag(id, 'raum', 'gibt_es', 'ja'), sag(id, 'raum', 'flaeche', fl), sag(id, 'raum', 'hoehe', 2.5), bez(id, 'raum', 'hat_aufbau', alt, 'aufbau', 'bestand', 'boden'), bez(id, 'raum', 'hat_aufbau', neu, 'aufbau', 'ziel', 'boden')], crypto.randomUUID()));
// eine Trockenbauwand mit Mineralwolle, die es geplant nicht mehr gibt
r = r.concat(await bef([an('bauteil', wand, { name: 'Trennwand', art: 'innenwand' }), bez(wand, 'bauteil', 'gehoert_zu', eg, 'geschoss', 'bestand'), sag(wand, 'bauteil', 'material', 'Trockenbau, Gipskarton'), sag(wand, 'bauteil', 'menge', 12), sag(wand, 'bauteil', 'einheit', 'm2'), sag(wand, 'bauteil', 'gibt_es', 'ja'), sag(wand, 'bauteil', 'gibt_es', 'nein', 'ziel')], crypto.randomUUID()));
ok(r.every((e) => !e.fehler), 'Altbau mit zwei Räumen (PVC auf Estrich, neu geplant) und einer Trockenbauwand, die entfällt ' + (r.find((e) => e.fehler)?.fehler ?? ''));
await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Schadstoffe/ }).click();
await a.getByRole('tab', { name: 'Maßnahmen', exact: true }).click();
const kasten = a.getByRole('region', { name: 'Schadstoffe beim Rückbau' }), text = async () => (await kasten.innerText()).replace(/\s+/g, ' '); await kasten.waitFor({ timeout: 15000 });
ok(/fehlt das Baujahr des Gebäudes/.test(await text()) && !/ist möglich/.test(await text()), 'ohne Baujahr: kein Verdacht, aber der Hinweis, was fehlt · ' + (await text()).slice(0, 200));
await bef([sag(null, null, 'baujahr', 1972)]); await kasten.getByText(/ist möglich/).first().waitFor({ timeout: 10000 }); await a.waitForTimeout(500);
{ const t = await text();
  ok(/PVC auf Estrich \(25 m²\): Asbest ist möglich in: PVC-Belag, geklebt/.test(t) && /PVC auf Estrich \(25 m²\): PAK[^:]* ist möglich/.test(t) && /PVC auf Estrich \(25 m²\): alte Mineralwolle ist möglich in: Mineralwolle/.test(t), 'Boden beider Räume: Asbest, PAK und alte Mineralwolle möglich, je Aufbau einmal mit der Summe der Flächen');
  ok(/Trennwand[^:]*\(12 m²\): (Asbest|alte Mineralwolle) ist möglich/.test(t), 'die Trockenbauwand, die abgebrochen wird, steht dabei'); ok(!/war damals die Regel/.test(t) && /Analyse rund [\d.]+ €/.test(t), 'nie „die Regel“ (Beläge können erneuert sein), mit den Kosten der Analyse'); }
ok(await a.locator('.nr-raum').evaluateAll((l) => l.length > 0 && l.every((x) => x.scrollHeight <= x.clientHeight + 1)), 'keine Tabelle ist abgeschnitten – die Seite rollt');
await a.screenshot({ path: '/tmp/pruef/raumschadstoffe.png', fullPage: true });
// Befund: alte Mineralwolle nachgewiesen → der Rückbau nimmt ihre Variante; zurück auf „offen“ → die gewöhnliche
const rueckbau = async () => { const o = await snap(), l = o.leistung.find((x) => !x.geloescht && x.werte.version === v && /^raumbuch:boden:.*:rueckbau$/.test(String(x.werte.kennung))); return o.aufbau_schicht.filter((x) => !x.geloescht && x.werte.aufbau === l?.werte.aufbau).map((x) => x.werte.material).sort().join(' | '); };
const vorher = await rueckbau(), zeile = kasten.locator('.gw-zeile').filter({ hasText: /alte Mineralwolle/ }).filter({ hasText: 'PVC auf Estrich' }).first(), befund = (name) => zeile.locator('xpath=following-sibling::*[1]').getByRole('radio', { name, exact: true });
await befund('nachgewiesen').click(); await kasten.getByText(/PVC auf Estrich \(25 m²\): alte Mineralwolle/).waitFor(); await a.waitForTimeout(1500); const mit = await rueckbau(), t2 = await text();
ok(!/TRGS 521/.test(vorher) && /TRGS 521/.test(mit) && /alte Mineralwolle nachgewiesen/.test(t2) && /Der Rückbau ist damit gerechnet/.test(t2), 'Befund „nachgewiesen“: Der Rückbau rechnet mit der Variante dafür · ' + vorher + ' → ' + mit);
{ const o = await snap(), w = o.angabe.find((x) => !x.geloescht && x.werte.traeger === alt && x.werte.eigenschaft === 'schadstoff_kmf'); ok(w?.werte.wort === 'ja' && o.beleg.find((x) => x.id === w.werte.beleg)?.werte.quelle === 'Probe mit Laborbefund', 'der Befund ist eine Aussage am heutigen Aufbau, mit dem Beleg „Probe mit Laborbefund“ (A)'); }
await befund('offen').click(); await a.waitForTimeout(1500); ok(await rueckbau() === vorher, 'zurück auf „offen“: der gewöhnliche Rückbau');
ok(!fehler.length, 'keine Fehler auf der Seite ' + fehler.join(' | '));
await br.close();
