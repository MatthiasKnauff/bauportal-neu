// Ein eingelesener Plan wirkt in „Wissen (Versuch)“ (24.12.2026) – mit einer echten IFC-Datei über die Oberfläche: haus.ifc (EG und OG mit je
// einer Außenwand, aus dienste/ifcdienst/test_dienst.py). Zeigt die Datei nur einen Teil, bleibt die Schätzung und das Ergebnis sagt das; zeigt sie
// das ganze Gebäude, lösen ihre Wände die geschätzten ihres Geschosses ab. Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { belegVorgeben, planFragen } from './_beleg.mjs';
const B = 'http://localhost:8000', DATEIEN = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1400 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (befehle) => (await (await a.request.post(B + '/api/befehle', { data: { befehle: befehle.map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } })).json()).ergebnis;
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v = crypto.randomUUID();
const r = await bef([{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'Plan in Wissen', gueltig: false } },
  { objekt: 'gebaeude', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p.id, version: v, name: 'Mietshaus', nutzung: 'mfh', wohnflaeche: 240, geschosszahl: 3, keller: 'gemauert', dach_oben: 'kalt', dachform: 'sattel', tragwerk: 'massiv' } }]);
ok(r.every((e) => !e.fehler), 'Version mit einem Haus aus drei Geschossen ' + (r.find((e) => e.fehler)?.fehler ?? ''));
await a.reload(); await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click();
await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Plan in Wissen/ }).click();
const wissen = async () => { await a.getByText('Wissen (Versuch)').click(); await a.locator('.gw').waitFor({ timeout: 15000 }); await a.waitForTimeout(1200); };
const wahl = async (zeile, name) => { await a.locator('.gw .fb-zeile').filter({ hasText: zeile }).getByRole('radio', { name, exact: true }).click(); await a.waitForTimeout(600); };
await wissen(); await wahl('Baujahr', '1969–1978'); await wahl('Neue Dämmung', '16 cm'); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 });
const hinweis = async () => (await a.locator('.gw-masshinweis').innerText()).replace(/\s+/g, ' ');
const teile = async () => { const o = await S(); return { b: o.bauteil.filter((x) => !x.geloescht && x.werte.version === v), z: o.beziehung.filter((x) => !x.geloescht && x.werte.version === v && x.werte.art === 'ersetzt'), g: o.geschoss.filter((x) => !x.geloescht && x.werte.version === v) }; };
const bestand = (t) => t.b.filter((x) => /^gw:wand\..+:bestand$/.test(String(x.werte.kennung))).map((x) => x.werte.name).sort();
ok(/sind aus Wohnfläche und Geschossen geschätzt/.test(await hinweis()) && bestand(await teile()).length === 3, 'ohne Plan: drei geschätzte Außenwände');
const lies = async (umfang) => {
  await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.waitForTimeout(500);
  const [w] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: /IFC\) einlesen|IFC einlesen|Plan einlesen/ }).first().click()]); await w.setFiles(`${DATEIEN}/haus.ifc`);
  await planFragen(a, { zustand: /Bestand heute/, umfang });
  const d = a.getByRole('dialog').last(), t = await d.getByRole('button', { name: 'Übernehmen' }).waitFor({ timeout: 30000 }).then(() => d.innerText());
  await d.getByRole('button', { name: 'Übernehmen' }).click(); await a.getByText(/ist ins Gebäudemodell übernommen/).first().waitFor({ timeout: 30000 }); await a.waitForTimeout(1200); await wissen(); return t.replace(/\s+/g, ' '); };
await lies(/Nur einen Teil/);
{ const t = await teile(), f = t.b.find((x) => x.werte.art === 'fenster');
  ok(bestand(t).length === 3 && /2 Außenwände im Gebäudemodell zählen hier nicht/.test(await hinweis()), 'Datei zeigt einen Teil: Die Schätzung bleibt, das Ergebnis sagt, dass zwei Wände nicht zählen');
  ok(f && f.werte.laenge === 1.26 && f.werte.hoehe === 1.38, 'das Fenster kennt Breite und Höhe als Zahlen – ' + JSON.stringify([f?.werte.laenge, f?.werte.hoehe])); }
const vorschau = await lies(/Das ganze Gebäude/);
{ const t = await teile(), plan = t.b.filter((x) => x.werte.art === 'aussenwand' && !String(x.werte.kennung).startsWith('gw:')), neu = t.b.filter((x) => /:ziel:/.test(String(x.werte.kennung)));
  ok(/neu ist nur die Angabe, was sie zeigt/.test(vorschau), 'dieselbe Datei als ganzes Gebäude: Die Vorschau sagt, dass nur diese Angabe neu ist');
  ok(/Gerechnet wird mit 2 Außenwänden aus dem Gebäudemodell \(Plan\)/.test(await hinweis()) && bestand(t).join() === 'Außenwand 2. Obergeschoss', 'jetzt rechnet „Wissen“ mit den zwei Wänden aus dem Plan; geschätzt bleibt nur das 2. Obergeschoss · ' + bestand(t).join());
  ok(plan.length === 2 && neu.length === 2 && neu.every((n) => t.z.some((z) => z.werte.nach === n.id && plan.some((w) => w.id === z.werte.von && w.werte.menge === n.werte.menge))), 'das Geplante hängt an den Wänden aus dem Plan, mit ihrer Fläche und „wird ersetzt durch“'); }
ok(!fehler.length, 'keine Fehler auf der Seite ' + fehler.join(' | '));
await br.close();
