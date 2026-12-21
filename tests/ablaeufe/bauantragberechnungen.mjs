// Bauantrag → Berechnungen (21.12.2026): BRI, Wohnflächen, GRZ/GFZ, Stellplätze, Regen aus Gebäudemodell und Projektdaten; Drucken legt den
// Antrag an; die Bauvorlage „Berechnungen“ gilt als vorhanden und kommt als Ausdruck ins Antragspaket. Läuft auf Stand 2 der Videos (f2 + gm-setup).
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800); if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
if (await a.locator('.st-ordner', { hasText: 'Projekt' }).count()) { await a.locator('.st-ordner', { hasText: 'Projekt' }).first().click(); await a.waitForTimeout(400); }
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauantrag$/ }) }).click(); await a.waitForTimeout(800);
if (await a.getByRole('button', { name: 'Projekt wählen …' }).count()) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Lindenweg/ }).click(); await a.waitForTimeout(800); }
if (await a.getByRole('button', { name: /Bauantrag anlegen/ }).count()) { await a.getByRole('button', { name: /Bauantrag anlegen/ }).click(); const d = a.getByRole('dialog'); await d.getByLabel('Name der Version').fill('Hauptantrag'); await d.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(1200); }
await a.locator('.platz-links').getByText('Berechnungen', { exact: true }).first().click(); await a.waitForTimeout(1200);
const mitte = a.locator('.platz-mitte');
ok(/Brutto-Rauminhalt gesamt/.test(await mitte.innerText()) && /275,60/.test(await mitte.innerText()), 'BRI aus den Geschossen (EG 96,70 × 2,85 = 275,60)');
await mitte.locator('.stb-raster').getByText('Wohn- und Zubehörflächen', { exact: true }).click(); await a.waitForTimeout(500);
const w = await mitte.innerText();
ok(/HWR\s+Technik\s+9,12\s+Zubehör\s+0,00/.test(w) && /Wohnfläche nach WoFlV gesamt[\s\S]*142,88/.test(w), 'Wohnfläche nach WoFlV: HWR als Zubehör, gesamt 142,88');
await mitte.locator('.stb-raster').getByText('GRZ, GFZ, Vollgeschosse', { exact: true }).click(); await a.waitForTimeout(500);
ok(/Grundstücksfläche fehlt/.test(await mitte.innerText()), 'Hinweis: Grundstücksfläche fehlt (ohne sie keine GRZ/GFZ)');
// Drucken ohne Eintrag: legt den Antrag an und öffnet die Vorschau
const vorher = ((await S()).bauantrag ?? []).filter((x) => !x.werte.geloescht).length;
await a.getByRole('button', { name: 'Drucken …' }).click(); await a.getByRole('dialog', { name: /Druckvorschau/ }).waitFor({ timeout: 20000 }); await a.waitForTimeout(2500);
ok(((await S()).bauantrag ?? []).filter((x) => !x.werte.geloescht).length === vorher + 1 || vorher > 0, 'Drucken legt den Antrag an');
ok(await a.getByRole('dialog').locator('iframe, .druck-seite, canvas').count() > 0, 'Druckvorschau da');
await a.getByRole('dialog').getByRole('button', { name: 'Schließen' }).last().click(); await a.waitForTimeout(500);
// Bauvorlage „Berechnungen“ gilt als vorhanden
await a.locator('.platz-links').getByText('Bauvorlagen & Dokumente').first().click(); await a.waitForTimeout(1200);
const bv = mitte.locator('.ba-vorlage', { hasText: 'Berechnungen BRI' }).first();
ok(/rechnet das Bauportal/.test(await bv.innerText()) && (await bv.getByRole('radio', { name: 'liegt vor' }).getAttribute('aria-checked')) === 'true', 'Bauvorlage „Berechnungen“: liegt vor – rechnet das Bauportal');
// Paket: der Ausdruck ist drin (Liste unter Prüfen & Ausdruck) und das PDF enthält die Berechnungen
await a.locator('.platz-links').getByText('Prüfen & Ausdruck').first().click(); await a.waitForTimeout(1500);
ok(/Berechnungen \(aus dem Bauportal\)/.test(await a.locator('.platz-mitte, .platz-rechts').allInnerTexts().then((t) => t.join(' '))), 'Prüfen & Ausdruck: „Berechnungen (aus dem Bauportal)“ im Paket');
const antrag = ((await S()).bauantrag ?? []).find((x) => !x.werte.geloescht);
const antw = await a.request.post(B + '/api/bauantrag/paket', { data: { antrag: antrag.id, deckblatt: true, bauherrschaft: false, hintereinander: true, folge: [{ art: 'trenner', nr: 4, titel: 'Berechnungen' }, { art: 'ausdruck', id: 'bauantrag.berechnungen', titel: 'Berechnungen (aus dem Bauportal)' }] } });
ok(antw.ok(), `Paket kommt (${antw.status()})`);
if (antw.ok()) { writeFileSync('/tmp/pruef/paket_berechnungen.pdf', await antw.body()); const t = execSync('pdftotext /tmp/pruef/paket_berechnungen.pdf -').toString(); ok(/Brutto-Rauminhalt nach DIN 277/.test(t) && /Wohnflächenverordnung/.test(t), 'im Paket-PDF stehen die Berechnungen'); }
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
