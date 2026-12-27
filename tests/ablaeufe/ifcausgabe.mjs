// Das Gebäudemodell als IFC ausgeben (Konzept: „IFC-Schnittstelle für Import und Export“; Plan-Dokument, Phase 6) – über die Oberfläche: ohne Plan
// als neue Datei mit angenommenen Körpern, mit Plan in die eingelesene Datei geschrieben. Gelesen wird die Ausgabe wieder mit dem IFC-Dienst.
// Läuft nach f2, positionen und gebaeudewissen (Kataloge eingespielt).
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { assistentAlles } from './_assistent.mjs';
import { belegVorgeben, planFragen } from './_beleg.mjs';
const B = 'http://localhost:8000', DATEIEN = readFileSync('/tmp/pruef/ifc.txt', 'utf8').trim();
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 1200 }, acceptDownloads: true })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await belegVorgeben(a, B);
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte, p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name)), v = crypto.randomUUID();
const r = await (await a.request.post(B + '/api/befehle', { data: { befehle: [{ objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p.id, bereich: 'gebaeudemodell', name: 'IFC-Ausgabe', gueltig: false } },
  { objekt: 'gebaeude', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p.id, version: v, name: 'Mietshaus', nutzung: 'mfh', wohnflaeche: 240, geschosszahl: 2, keller: 'gemauert', dach_oben: 'kalt', dachform: 'sattel', tragwerk: 'massiv' } }].map((b) => ({ id: crypto.randomUUID(), gesehen: 0, ...b })) } })).json();
ok(r.ergebnis.every((e) => !e.fehler), 'Version mit einem Haus aus Angaben');
await a.reload(); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /IFC-Ausgabe/ }).click();
await assistentAlles(a); await a.waitForTimeout(1000);
await a.locator('.gw .fb-zeile').filter({ hasText: 'Neue Dämmung' }).getByRole('radio', { name: '16 cm', exact: true }).click(); await a.locator('.gw-zahlen').waitFor({ timeout: 20000 }); await a.waitForTimeout(1500);
// ausgeben und mit dem IFC-Dienst wieder lesen
const lesen = async (puffer) => (await fetch('http://127.0.0.1:8091/auswerten', { method: 'POST', headers: { 'x-schluessel': 'x' }, body: puffer })).json();
const fenster = a.getByRole('dialog', { name: 'IFC ausgeben' });
const oeffnen = async () => { await a.getByRole('tab', { name: 'Bauteile', exact: true }).click(); await a.waitForTimeout(500); await a.getByRole('button', { name: 'IFC ausgeben' }).first().click(); await fenster.waitFor(); await a.waitForTimeout(600); };
const holen = async () => { const [d] = await Promise.all([a.waitForEvent('download', { timeout: 60000 }), fenster.getByRole('button', { name: 'Herunterladen' }).click()]); await fenster.waitFor({ state: 'detached' }); const inhalt = readFileSync(await d.path()); return { name: d.suggestedFilename(), text: inhalt.toString('latin1'), d: await lesen(inhalt) }; };
const klar = (t) => t.replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_, h) => h.match(/.{4}/g).map((x) => String.fromCharCode(parseInt(x, 16))).join(''));   // Umlaute in der IFC-Datei

// 1) ohne Plan: eine neue Datei
await oeffnen(); { const t = (await fenster.innerText()).replace(/\s+/g, ' ');
  ok(/Geplanter Zustand/.test(t) && /In eine neue Datei Aus dem Gebäudemodell\. Ohne Plan ist der Körper angenommen/.test(t) && !/In den Plan/.test(t), 'ohne Plan gibt es nur die neue Datei, und das Fenster sagt, dass der Körper angenommen ist'); await a.screenshot({ path: '/tmp/pruef/ifcausgabe-1.png' }); }
{ const x = await holen(), t = klar(x.text), w = x.d.bauteile.filter((b) => b.art === 'aussenwand'), o = await S(), wand = o.bauteil.filter((b) => !b.geloescht && b.werte.version === v && /^gw:wand\..+:ziel$/.test(b.werte.kennung));
  ok(/Musterprojekt.* IFC-Ausgabe geplant\.ifc$/.test(x.name) && /FILE_SCHEMA\(\('IFC4'\)\)/.test(x.text), 'die Datei heißt nach Projekt, Version und Zustand · ' + x.name);
  ok(x.d.geschosse.map((g) => `${g.ebene} ${g.name}`).join() === '-1 Keller,0 Erdgeschoss,1 1. Obergeschoss', 'Geschosse mit ihrer Lage · ' + x.d.geschosse.map((g) => `${g.ebene} ${g.name}`).join());
  ok(w.length === wand.length && wand.map((b) => b.werte.kennung).sort().join() === 'gw:wand.geschoss:0:ziel,gw:wand.geschoss:1:ziel,gw:wand.giebel:ziel' && w.every((b) => b.menge > 0 && b.schichten.length >= 4 && b.schichten.some((s) => /WDVS|Mineralwolle|Dämm/i.test(s.material) && s.dicke === 16)), `jede Außenwand einmal, mit der neuen Dämmung, auch der Giebel unter dem kalten Dach (Entscheidung vom 25.12.2026) · ${wand.map((b) => b.werte.kennung).join()}, ${w[0]?.schichten.map((s) => `${s.material} ${s.dicke ?? '–'}`).join(' / ').slice(0, 200)}`);
  ok(/IFCEXTRUDEDAREASOLID/.test(t) && /angenommen aus Fläche und Höhe des Geschosses/.test(t) && /Bauportal_Herkunft/.test(t) && /C – aus Regeln und Typologien abgeleitet/.test(t), 'mit Körpern, und an jedem Wert steht, woher er kommt');
  ok(/Bauportal_Leistungen/.test(t) && /m² · Herstellen/.test(t) && /m² · Gerüst/.test(t), 'die Leistungen stehen dabei: Dämmung an der Wand, Gerüst am Gebäude · ' + (/IFCTEXT\('([^']*Herstellen[^']*)'/.exec(t)?.[1] ?? 'fehlt'));
  ok(/IFCBUILDINGELEMENTPART/.test(t) && /IFCPROPERTYENUMERATEDVALUE\('Status',\$,\(IFCLABEL\('EXISTING'\)\)/.test(t) && !x.d.uebersprungen.IfcBuildingElementPart, 'Schichten als eigene Teile, Zustand als Eigenschaft der Norm ' + JSON.stringify(x.d.uebersprungen)); }

// 2) mit Plan: in die eingelesene Datei geschrieben
{ const [w] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: 'IFC einlesen' }).first().click()]); await w.setFiles(`${DATEIEN}/haus.ifc`); await planFragen(a, { zustand: /^Bestand heute/ });
  const d = a.getByRole('dialog').last(); await d.getByRole('button', { name: 'Übernehmen' }).click({ timeout: 30000 }); await a.getByText(/ist ins Gebäudemodell übernommen/).first().waitFor({ timeout: 30000 }); await a.waitForTimeout(3000); }
const plan = await lesen(readFileSync(`${DATEIEN}/haus.ifc`));
await oeffnen(); { const t = (await fenster.innerText()).replace(/\s+/g, ' ');
  ok(/In den Plan „haus\.ifc“/.test(t) && await fenster.getByRole('radio', { name: /In den Plan/ }).getAttribute('aria-checked') === 'true', 'mit Plan ist er die vorgeschlagene Grundlage'); await a.screenshot({ path: '/tmp/pruef/ifcausgabe-2.png' }); }
{ const x = await holen(), je = new Map(x.d.bauteile.map((b) => [b.kennung, b])), nord = plan.bauteile.find((b) => b.name === 'Außenwand Nord'), t = klar(x.text);
  ok(plan.bauteile.every((b) => je.has(b.kennung)), `alles aus dem Plan ist noch da (${plan.bauteile.length} von ${x.d.bauteile.length} Bauteilen)`);
  const n = je.get(nord.kennung); ok(n.menge === nord.menge && n.schichten.length > nord.schichten.length && n.schichten.some((s) => s.dicke === 16) && nord.schichten.every((x) => n.schichten.some((s) => s.material.includes(x.material) && s.dicke === x.dicke)), 'die Außenwand aus dem Plan trägt jetzt ihre eigenen Schichten und die Dämmung davor, ihre Fläche bleibt · ' + n.schichten.map((s) => `${s.material} ${s.dicke ?? '–'}`).join(' / ').slice(0, 220));
  ok(/bleibt, neuer Aufbau/.test(t) && x.d.bauteile.filter((b) => b.art === 'aussenwand' && b.geschoss === nord.geschoss).length === plan.bauteile.filter((b) => b.art === 'aussenwand' && b.geschoss === nord.geschoss).length, 'sie steht einmal da, nicht als alte und neue Wand übereinander'); }
// Bestand heute: ohne das Geplante, der Aufbau bleibt, wie er in der Datei steht
await oeffnen(); await fenster.getByRole('radio', { name: /^Bestand heute/ }).click(); await a.waitForTimeout(200); await fenster.getByLabel(/Schichten auch als eigene Teile/).uncheck();
{ const x = await holen(), je = new Map(x.d.bauteile.map((b) => [b.kennung, b])), nord = plan.bauteile.find((b) => b.name === 'Außenwand Nord');
  ok(/Bestand\.ifc$/.test(x.name) && JSON.stringify(je.get(nord.kennung).schichten) === JSON.stringify(nord.schichten) && !/IFCBUILDINGELEMENTPART/.test(x.text) && !/IFCLABEL\('NEW'\)/.test(x.text), 'Bestand heute: der Aufbau wie in der Datei, nichts Neues, auf Wunsch ohne Schicht-Teile · ' + x.name); }
// in eine neue Datei: die Körper aus dem 3D-Netz des Plans
await oeffnen(); await fenster.getByRole('radio', { name: /In eine neue Datei/ }).click();
{ const x = await holen(), t = klar(x.text); ok(/IFCTRIANGULATEDFACESET|IFCPOLYGONALFACESET/.test(t) && /aus dem Plan/.test(t) && plan.bauteile.filter((b) => b.art !== 'fenster' && b.art !== 'tuer').every((b) => x.d.bauteile.some((y) => y.kennung === b.kennung)), 'als neue Datei: dieselben Kennungen, Körper aus dem Plan'); }
ok(!fehler.length, 'keine Fehler im Browser ' + fehler.join(' | ')); await br.close();
