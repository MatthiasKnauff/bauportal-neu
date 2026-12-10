// Bauzeitenplan, neu nach Inventur 28.11. (nach bzp.mjs): Darstellung, In einem Satz, später fertig um … AT, Löschen mit Dauer umlegen,
// n ändern …, Ablauf der Teile, Leistungskatalog zurücksetzen
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bauzeitenplan$/ }) }).click(); await a.locator('.bzp-zeile').first().waitFor(); await a.waitForTimeout(600);
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
const zeile = (n) => a.locator('.bzp-zeilen .bzp-zeile', { hasText: n }).first();
const dauer = async (n) => (await zeile(n).locator('.bzp-zelle').nth(2).innerText()).trim();
// Darstellung
await leiste.getByRole('button', { name: 'Darstellung' }).click();
let d = a.getByRole('dialog', { name: 'Darstellung' }); await d.waitFor();
ok(/Beschriftung der Balken/.test(await d.innerText()) && /Dauer der Gruppen/.test(await d.innerText()), 'Darstellung: Beschriftung, Pfeile, Dauer der Gruppen, Zeilen, Gruppen');
await d.locator('.feld', { hasText: /^Zeilen/ }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: /Bänderung/ }).click();
await d.locator('.feld', { hasText: /^Links/ }).locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: 'Dauer', exact: true }).click();
await d.getByRole('button', { name: 'Fertig' }).click();
ok(await a.locator('.bzp-flaeche.zeilen-band').count() === 1 && await a.locator('.bzp-text-links').count() > 0, 'Bänderung an, Beschriftung links');
await a.screenshot({ path: '/tmp/vergleich/neu-bzp-darstellung.png' });
// In einem Satz
const d0 = await dauer('Dach');
await leiste.getByRole('button', { name: 'In einem Satz' }).click();
d = a.getByRole('dialog', { name: 'Plan in einem Satz ändern' }); await d.waitFor();
await d.getByLabel('Was soll sich ändern?').fill('Dach 2 Tage länger');
await d.locator('tbody tr').first().waitFor();
ok(/Dach/.test(await d.locator('tbody').innerText()) && /Projektende/.test(await d.innerText()), 'Vorschau: vorher → nachher, Projektende');
await a.screenshot({ path: '/tmp/vergleich/neu-bzp-satz.png' });
await d.getByRole('button', { name: 'Ausführen' }).click(); await a.waitForTimeout(400);
ok(await dauer('Dach') === `${parseInt(d0) + 2} T`, `In einem Satz: Dach ${d0} → ${await dauer('Dach')}`);
// später fertig um … AT
await zeile('Dach').click(); await a.waitForTimeout(300);
const k = a.locator('.platz-rechts .karte');
await k.getByLabel('Später fertig um … Arbeitstage').fill('3'); await k.getByLabel('Später fertig um … Arbeitstage').press('Tab'); await a.waitForTimeout(400);
ok(await a.locator('.bzp-ueberzug').count() === 1, 'Überzug schraffiert am Balken');
// Löschen: Decke über EG → Dauer auf Mauerwerk EG umlegen
const m0 = parseInt(await dauer('Mauerwerk EG')), dk = parseInt(await dauer('Decke über EG'));
await zeile('Decke über EG').locator('.bzp-zelle').nth(1).click(); await a.keyboard.press('Delete');
d = a.getByRole('dialog', { name: 'Leistungen löschen' }); await d.waitFor();
await a.screenshot({ path: '/tmp/vergleich/neu-bzp-umlegen.png' });
await d.getByRole('button', { name: 'Dauer umlegen', exact: true }).click(); await a.waitForTimeout(400);
ok(parseInt(await dauer('Mauerwerk EG')) === m0 + dk && await a.locator('.bzp-zeilen .bzp-zeile', { hasText: 'Decke über EG' }).count() === 0, `Dauer umgelegt: Mauerwerk ${m0} + ${dk}`);
// n ändern … (Gemeinsam bearbeiten)
await zeile('Baustelle').click(); await zeile('Fenster').click({ modifiers: ['Control'] });
await zeile('Fenster').click({ button: 'right' });
await a.locator('.kontextmenue').getByRole('menuitem', { name: /ändern …/ }).click();
d = a.getByRole('dialog').first(); await d.waitFor();
ok(/2 Leistungen|gewählt/.test(await d.innerText()), 'n ändern … öffnet „Gemeinsam bearbeiten“');
await d.getByRole('button', { name: 'Abbrechen' }).click();
// Kontextmenü einer Leistung (Entscheidung 10.12.2026): höchstens 9 Punkte, Bearbeiten ▸, Fortschritt ▸, Gliederung ▸, Terminrüge
await zeile('Fenster').click(); await zeile('Fenster').click({ button: 'right' });
{ const km = a.locator('.kontextmenue'); const n = await km.getByRole('menuitem').count();
  ok(n <= 9 && await km.getByRole('menuitem', { name: /Terminrüge/ }).count() === 1 && await km.getByRole('menuitem', { name: /Verknüpfungen dieser Leistung lösen/ }).count() === 1, `Kontextmenü: ${n} Punkte mit Terminrüge und Lösen`);
  await km.getByRole('menuitem', { name: /Fortschritt/ }).click(); await km.getByRole('menuitem', { name: '50 %' }).click(); await a.waitForTimeout(300);
  ok(/50/.test(await k.getByLabel(/% abgeschlossen/).inputValue().catch(() => '')) || (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.vorgang.some((v) => !v.geloescht && v.werte.name === 'Fenster' && v.werte.fortschritt === 50), 'Fortschritt ▸ 50 %');
  await zeile('Fenster').click({ button: 'right' }); await km.getByRole('menuitem', { name: /Bearbeiten/ }).click();
  ok(await km.getByRole('menuitem', { name: 'Duplizieren …' }).count() === 1, 'Bearbeiten ▸ mit Duplizieren'); await a.keyboard.press('Escape'); }
// Gebäudeteile setzen → Ablauf der Teile
for (const [n, t] of [['Baustelle', 'Bestand'], ['Mauerwerk EG', 'Anbau'], ['Dach', 'Anbau']]) {
  await zeile(n).click(); await a.waitForTimeout(200);
  const f = k.getByLabel('Gebäudeteil', { exact: true }); await f.fill(t); await f.press('Tab'); await a.waitForTimeout(300);
}
await a.locator('.platz-links').getByRole('tab', { name: 'Ablauf der Teile' }).click(); await a.locator('.ablauf').waitFor(); await a.waitForTimeout(500);
ok(await a.locator('.ablauf-kiste').count() === 2, 'Ablauf der Teile: zwei Kisten');
ok(await a.locator('.ablauf-pfeil').count() >= 1, 'Pfeil Bestand → Anbau aus den Verknüpfungen');
await a.screenshot({ path: '/tmp/vergleich/neu-bzp-ablauf.png' });
// Leistungskatalog zurücksetzen (Admin)
await a.locator('.platz-links').getByRole('tab', { name: 'Leistungskatalog' }).click(); await a.waitForTimeout(500);
ok(await leiste.getByRole('button', { name: 'Zurücksetzen …' }).count() === 1, 'Leistungskatalog: Zurücksetzen …');
await leiste.getByRole('button', { name: 'Zurücksetzen …' }).click();
d = a.getByRole('dialog').filter({ hasText: /zurücksetzen/ }); await d.waitFor(); await a.waitForTimeout(2500);
console.log('     ' + (await d.innerText()).replace(/\s+/g, ' ').slice(0, 200));
ok(/ab Werk|nichts zurückzusetzen|eingespielt/.test(await d.innerText()), 'Zurücksetzen: Vorschau');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
