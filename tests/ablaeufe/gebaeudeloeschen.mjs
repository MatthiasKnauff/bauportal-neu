// Gebäude löschen (27.12.2026): Ein Haus aus dem Assistenten und ein Haus mit eigenem Geschoss, Raum und Wand (wie aus einem Plan) gehen mit allem, was an
// ihnen hängt, in einem Schritt in den Papierkorb und kommen mit einem Rückgängig vollständig zurück – das Haus daneben bleibt unberührt.
// Läuft nach gebaeudewissen.mjs (das spielt die Kataloge ein).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { alsGesagt, pruefbeleg } from './_sagen.mjs';
const B = 'http://localhost:8000', browser = await chromium.launch(), fehler = [];
const a = await (await browser.newContext({ viewport: { width: 1500, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click(); await a.locator('.st-raster').waitFor();
const befehle = async (liste) => { const r = await (await a.request.post(B + '/api/befehle', { data: { befehle: liste.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } })).json();
  assert.deepEqual(r.ergebnis.filter((x) => x.fehler), []); };
const [projekt, version, haus, eg, bad, wand] = Array.from({ length: 6 }, () => crypto.randomUUID());
const an = (objekt, objektId, werte) => ({ objekt, art: 'anlegen', objektId, werte });
await befehle([an('projekt', projekt, { nummer: 'GL-1', name: 'Löschprobe' })]);
await befehle([an('version', version, { projekt, bereich: 'gebaeudemodell', name: 'Start', gueltig: true })]);
const beleg = await pruefbeleg(a, B, projekt), z = { projekt, version };
const da = async () => { const o = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
  return Object.fromEntries(['gebaeude', 'geschoss', 'raum', 'bauteil', 'aufbau', 'aufbau_schicht', 'beziehung'].map((k) => [k, (o[k] ?? []).filter((x) => !x.geloescht && x.werte.version === version).map((x) => x.id).sort()])); };
const wartenAuf = async (gilt) => { for (let i = 0; i < 60; i++) { const s = await da(); if (gilt(s)) return s; await a.waitForTimeout(250); } return da(); };

await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Löschprobe/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.getByRole('tab', { name: 'Assistent', exact: true }).click(); const gw = a.locator('.gw'); await gw.waitFor();
await gw.getByRole('radio', { name: /^Einfamilienhaus|^Ein-/ }).first().click(); await gw.getByLabel('Baujahr').fill('1965'); await gw.getByLabel(/^Volle Geschosse/).fill('2'); await gw.getByLabel(/^Grundfläche/).fill('90');
await gw.getByRole('button', { name: /weiter|erzeugen/i }).last().click();
const nurAssistent = await wartenAuf((s) => s.geschoss.length && s.bauteil.length);
assert.ok(nurAssistent.gebaeude.length === 1 && nurAssistent.geschoss.length > 1 && nurAssistent.bauteil.length > 1);
const assistentHaus = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.gebaeude.find((x) => x.id === nurAssistent.gebaeude[0]).werte.name;

await befehle([an('gebaeude', haus, { ...z, name: 'Hinterhof nach Plan' })]);
await befehle(alsGesagt([an('geschoss', eg, { ...z, name: 'EG', ebene: 0, gebaeude: haus }), an('raum', bad, { ...z, name: 'Bad', geschoss: eg, flaeche: 8 }),
  an('bauteil', wand, { ...z, name: 'Wand Nord', art: 'aussenwand', lage: 'aussen', geschoss: eg, menge: 20, einheit: 'm2' })], beleg));
const beide = await wartenAuf((s) => s.raum.length === 1 && s.beziehung.length >= 3);

const loeschen = async (name) => {
  await a.getByRole('tab', { name: 'Gebäude', exact: true }).click(); await a.locator('tr').filter({ has: a.getByText(name, { exact: true }) }).last().click();
  await a.getByRole('button', { name: 'Gebäude löschen' }).click(); const f = a.getByRole('dialog').last(); await f.waitFor();
  const text = (await f.innerText()).replace(/\s+/g, ' '); await f.getByRole('button', { name: /in den Papierkorb/ }).click(); await f.waitFor({ state: 'detached' }); return text;
};
const gleich = (ist, soll) => assert.deepEqual(ist, soll);
const zurueck = async () => { await a.getByRole('button', { name: 'Rückgängig' }).last().click(); gleich(await wartenAuf((s) => JSON.stringify(s) === JSON.stringify(beide)), beide); };

// 1) das Haus mit eigenem Geschoss: Das Fenster zeigt Geschoss, Raum und Wand; alle drei gehen mit, vom anderen Haus geht nichts
const text = await loeschen('Hinterhof nach Plan');
for (const x of ['Geschoss: EG', 'Raum: Bad', 'Bauteil: Wand Nord']) assert.ok(text.includes(x), `„${x}“ fehlt im Fenster: ${text}`);
gleich(await wartenAuf((s) => s.gebaeude.length === 1), nurAssistent);
assert.equal(await a.getByText('Nicht gespeichert').count(), 0);
await zurueck();

// 2) das Haus aus dem Assistenten: Was aus seinen Angaben gerechnet ist, geht mit
await loeschen(assistentHaus);
const rest = await wartenAuf((s) => s.gebaeude.length === 1 && s.geschoss.length === 1 && s.bauteil.length === 1 && !s.aufbau.length);
gleich([rest.gebaeude, rest.geschoss, rest.raum, rest.bauteil, rest.aufbau, rest.aufbau_schicht], [[haus], [eg], [bad], [wand], [], []]);
assert.equal(await a.getByText('Nicht gespeichert').count(), 0);
// zurück: Geschosse sind dieselben, was errechnet ist, legt das Programm wieder an – nichts fehlt, nichts steht doppelt da
await a.getByRole('button', { name: 'Rückgängig' }).last().click();
const zahl = (s) => Object.fromEntries(Object.entries(s).map(([k, ids]) => [k, ids.length])), wieder = await wartenAuf((s) => JSON.stringify(zahl(s)) === JSON.stringify(zahl(beide)));
gleich(zahl(wieder), zahl(beide)); gleich([wieder.gebaeude, wieder.geschoss], [beide.gebaeude, beide.geschoss]);
await a.waitForTimeout(1500); gleich(zahl(await da()), zahl(beide));

// 3) dasselbe über den Papierkorb (29.12.2026): ein Schritt, ein Vorgang – dieselben Geschosse kommen wieder, keines entsteht neu daneben
await loeschen(assistentHaus); await wartenAuf((s) => s.gebaeude.length === 1);
await a.goto(B + '/?app=verwaltung&ansicht=papierkorb'); await a.locator('.pk-eintrag').first().getByRole('button', { name: 'Wiederherstellen' }).click();
const ausKorb = await wartenAuf((s) => JSON.stringify(zahl(s)) === JSON.stringify(zahl(beide))); await a.waitForTimeout(1500);
gleich(zahl(await da()), zahl(beide)); gleich([ausKorb.gebaeude, ausKorb.geschoss], [beide.gebaeude, beide.geschoss]);

assert.deepEqual(fehler, []);
await browser.close();
console.log('Gebäude löschen: alles in Ordnung');
