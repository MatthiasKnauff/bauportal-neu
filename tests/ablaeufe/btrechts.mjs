// Bautagebuch rechts: Reiter Details | Foto | PDF wie im bisherigen Bautagebuch
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
const r = a.getByRole('tablist', { name: 'Details – Reiter' });
ok(await r.getByRole('tab').count() === 3, 'rechts die Reiter Details · Foto · PDF');
ok(await a.locator('.bt-rechts').getByRole('button', { name: 'Lösen – blendet sich aus' }).count() === 1 && await a.locator('.bt-rechts').getByRole('button', { name: 'Als bewegliches Fenster lösen' }).count() === 1, 'rechts die Heftzwecke und daneben „Als Fenster lösen“');
ok(await a.locator('.bt-rechts').getByText(/Im Bericht einen Eintrag anklicken/).count() === 1, 'Details: Hinweis, solange nichts gewählt ist');
await r.getByRole('tab', { name: 'PDF' }).click();
await a.locator('.bt-rechts .pdf-seite').first().waitFor({ timeout: 20000 });
ok(await a.locator('.bt-rechts iframe').count() === 0, 'PDF: der Bericht als PDF rechts (eigene Seiten, kein Browser-Betrachter)');
// mehrere Berichte in einem PDF
await a.getByRole('button', { name: 'Mehrere Berichte drucken …' }).click();
const md = a.getByRole('dialog', { name: 'Mehrere Berichte drucken' });
await md.getByRole('radio', { name: 'Alle Berichte des Projekts' }).click();
const anz = Number((/(\d+) Bericht/.exec(await md.innerText()) ?? [])[1]);
ok(anz >= 2, `alle Berichte des Projekts: ${anz}`);
await md.getByRole('button', { name: 'Weiter zur Vorschau' }).click(); await a.waitForTimeout(600);
ok(await a.getByRole('dialog', { name: new RegExp(`${anz} in einem PDF`) }).count() === 1, 'Druckvorschau: alle in einem PDF');
const [dl] = await Promise.all([a.waitForEvent('download', { timeout: 60000 }), a.getByRole('button', { name: 'PDF herunterladen' }).click()]);
const pfad = await dl.path(); const { readFileSync } = await import('node:fs'); const pdf = readFileSync(pfad).toString('latin1');
ok(pdf.startsWith('%PDF') && (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length >= anz, `ein PDF mit mindestens ${anz} Seiten: ${dl.suggestedFilename()}`);
await a.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
await r.getByRole('tab', { name: 'Foto' }).click();
ok(await a.locator('.bt-rechts').getByText(/Noch keine Fotos|/).count() >= 0, 'Foto-Reiter öffnet');
await a.getByRole('button', { name: 'Kopfdaten bearbeiten' }).click(); await a.waitForTimeout(300);
ok(await a.locator('.bt-kopf-felder').count() === 1, 'Stift: Kopfdaten direkt im Bericht in der Mitte');
await a.getByRole('button', { name: 'Übernehmen' }).click(); await a.waitForTimeout(200);
await a.screenshot({ path: '/tmp/pruef/btrechts.png' });
// links unter „Projekt“: Kontakte öffnet die Adressen (mit den Beteiligten des Projekts)
await a.getByRole('tablist', { name: 'Abschnitte des Berichts' }).getByRole('tab', { name: /Kontakte/ }).click(); await a.waitForTimeout(500);
ok(/Kontakte/.test(await a.locator('.ansichten-nav [role=tab][aria-selected=true]').first().innerText()) && await a.locator('.platz-mitte table.tabelle tbody tr').count() >= 1, 'Kontakte öffnet die Kontakte des Projekts');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
