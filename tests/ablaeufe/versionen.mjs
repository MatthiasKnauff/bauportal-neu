import { chromium } from 'playwright';
const zu = async (s, n) => { await s.locator('.kopf .marke').click(); await s.locator('.kachel').filter({ has: s.locator('strong', { hasText: new RegExp('^' + (n === 'Projekte' ? 'Verwaltung' : n) + '$') }) }).click(); if (n === 'Projekte') await s.getByRole('tab', { name: 'Projekte', exact: true }).click(); };
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const c = await br.newContext({ viewport: { width: 1400, height: 880 } }); const a = await c.newPage();
a.on('pageerror', (e) => fehler.push('JS: ' + e.message));
a.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|EventSource/.test(m.text())) fehler.push('Konsole: ' + m.text()); });
const Z = 'tbody tr:not([aria-hidden])', P = '.bzp-zeilen .bzp-zeile:not(.bzp-neu)';
const app = (n) => zu(a, n);
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const projekt = async (name) => { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: new RegExp(name) }).click(); };
await app('Bauzeitenplan');
await a.getByText('Bitte ein Projekt wählen.').waitFor();
ok(true, 'ohne Projekt: Hinweis');
await projekt('Musterprojekt');
await a.getByText(/gibt es für .* noch nicht/).waitFor();
const wahl = async () => { await a.locator('.platz-links .versionswahl .auswahlliste-knopf').click(); return a.locator('.auswahlliste-fenster'); };
const zuVersion = async (name) => { await (await wahl()).getByRole('option', { name }).click(); await a.locator('.versionswahl .auswahlliste-knopf', { hasText: name }).waitFor(); };
const imMenue = async (titel) => (await wahl()).getByRole('button', { name: titel }).click();
const neueVersion = async (name, weg, vorlage) => {
  await imMenue(/Neue Version/);
  const d = a.getByRole('dialog');
  await d.getByLabel('Name der Version').fill(name);
  if (weg) await d.getByRole('radio', { name: weg }).click();
  if (vorlage) { await d.locator('.auswahlliste-knopf').click(); await a.getByRole('option', { name: vorlage }).click(); }
  await d.getByRole('button', { name: 'Anlegen' }).click();
  await a.locator('.versionswahl .auswahlliste-knopf', { hasText: name }).waitFor();
};
await a.getByRole('button', { name: /anlegen …$/ }).click();
ok(await a.getByRole('dialog').getByRole('radio').count() === 1, 'erste Version: nur „Leer“ wird angeboten');
await a.getByRole('dialog').getByRole('button', { name: 'Abbrechen' }).click();
await neueVersion('Startversion');
ok(await a.locator('.platz-links .versionswahl .auswahlliste-knopf:has-text("★")').count() === 1, 'erste Version ist die gültige');
await a.screenshot({ path: '/tmp/pruef/v-0.png' });
const vorgang = async (name, gewerk, dauer) => {
  await a.getByRole('button', { name: 'Leistung', exact: true }).click();
  await a.keyboard.press('Control+a'); await a.keyboard.type(name); await a.keyboard.press('Enter');   // „Leistung“ legt im Plan unter der markierten an, der Name ist gleich offen
  await a.locator(P, { hasText: name }).waitFor();
  const k = a.locator('.platz-rechts .karte');
  await k.getByLabel('Gewerk', { exact: true }).fill(gewerk); await k.getByLabel('Gewerk', { exact: true }).press('Tab');
  await k.getByLabel('Dauer in Arbeitstagen').fill(dauer); await k.getByLabel('Dauer in Arbeitstagen').press('Tab');
};
await vorgang('Rohbau', 'Rohbau', '40');
await vorgang('Dachstuhl', 'Zimmerer', '15');
ok((await a.locator(P, { hasText: 'Dachstuhl' }).innerText()).includes('15 T'), 'Dauer in der Tabelle');
await a.locator('.karte .knopf[aria-label*="chließen"], .karte button[title*="chließen"]').first().click().catch(() => {});
ok(await a.locator('.karte').getByLabel('Projekt').count() === 0, 'Projekt und Version stehen nicht als Felder in der Karte');
await a.getByText('Alles gespeichert').waitFor();
await neueVersion('nach Bauherrengespräch', 'Aus der aktuellen Version');
await a.locator(P, { hasText: 'Dachstuhl' }).waitFor();
ok(await a.locator(P).count() === 2, 'Kopie aus der aktuellen Version: beide Leistungen da');
// ein Klick markiert die Leistung, rechts stehen ihre Angaben (Doppelklick auf eine Zelle bearbeitet die Zelle selbst)
await a.locator(P, { hasText: 'Dachstuhl' }).locator('.bzp-zelle').first().click(); await a.waitForTimeout(300);
{ const k = a.locator('.platz-rechts .karte'); await k.getByLabel('Dauer in Arbeitstagen').fill('20'); await k.getByLabel('Dauer in Arbeitstagen').press('Tab'); }
await a.locator(P, { hasText: '20 T' }).waitFor();
await zuVersion('Startversion');
await a.locator(P, { hasText: '15 T' }).waitFor();
ok(true, 'Versionen sind unabhängig: Startversion unverändert');
ok(await a.locator('.karte:not(.karte-hinweis)').count() === 0, 'nach dem Versionswechsel steht keine Karte der anderen Version mehr da');
await zuVersion('nach Bauherrengespräch');
await imMenue('Als gültig markieren');
await a.locator('.platz-links .versionswahl .auswahlliste-knopf:has-text("★")').waitFor();
const m = await wahl(); await a.waitForFunction(() => { const s = [...document.querySelectorAll('.auswahlliste-fenster [role=option]')].filter((o) => o.textContent.includes('★')); return s.length === 1 && s[0].textContent.includes('Bauherrengespräch'); });
await a.screenshot({ path: '/tmp/pruef/v-2.png' });
await a.keyboard.press('Escape');
ok(true, 'gültig markieren: genau eine Version trägt den Stern');
// Rückgängig und wieder vor: Die Startversion gilt wieder, dann erneut die neue
for (const [taste, name] of [['Control+z', 'Startversion'], ['Control+y', 'Bauherrengespräch']]) {
  await a.keyboard.press(taste); await a.waitForTimeout(700); await a.getByText('Alles gespeichert').waitFor(); await wahl();
  ok(await a.waitForFunction((n) => { const s = [...document.querySelectorAll('.auswahlliste-fenster [role=option]')].filter((o) => o.textContent.includes('★')); return s.length === 1 && s[0].textContent.includes(n); }, name, { timeout: 5000 }).then(() => true, () => false), `${taste}: gültig ist „${name}“`);
  await a.keyboard.press('Escape');
}
await a.screenshot({ path: '/tmp/pruef/v-1.png' });
await neueVersion('Test 3', 'Leer');
ok(await a.locator(P).count() === 0, 'leere Version: keine Leistungen');
await imMenue('Löschen …'); await a.getByRole('dialog').getByRole('button', { name: 'Löschen', exact: true }).click();
await a.locator('.versionswahl .auswahlliste-knopf', { hasText: 'Test 3' }).waitFor({ state: 'detached' });
ok(true, 'Version löschen');
// anderes Projekt, Version aus Vorlage
await app('Projekte');
await a.getByRole('button', { name: 'Projekt', exact: true }).click();
await a.getByRole('dialog').getByLabel('Projektname *').fill('Haus B');
await a.getByRole('dialog').getByRole('button', { name: 'Anlegen' }).click();
await a.getByText('Alles gespeichert').waitFor();
await projekt('Haus B');
await app('Bauzeitenplan');
await a.getByText(/gibt es für .* noch nicht/).waitFor();
await neueVersion('Start aus Muster', 'Aus einem anderen Projekt', /Musterprojekt Wohnhaus – nach Bauherrengespräch/);
await a.locator(P, { hasText: '20 T' }).waitFor();
ok(await a.locator(P).count() === 2, 'Version aus anderem Projekt: Leistungen kommen mit');
await a.getByPlaceholder('Leistungen durchsuchen').fill('dach');
await a.waitForFunction(() => document.querySelectorAll('.bzp-zeilen .bzp-zeile:not(.bzp-neu)').length === 1);
ok(true, 'Suche filtert den Balkenplan');
// (das Bautagebuch prüft bautagebuch.mjs)
console.log(fehler.length ? fehler.join('\n') : 'keine JavaScript-Fehler'); await br.close();
