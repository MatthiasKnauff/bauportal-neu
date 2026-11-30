// Datei versenden (Post & Vorgänge, wie bisher): Neu … → Datei versenden, Empfänger:in wählen, Datei vom Gerät dazunehmen
// (wird Dokument des Projekts), ✕ nimmt eine wieder heraus, ohne Datei geht nichts raus, In den Postausgang → Nachricht mit
// dem Original als Anhang – läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.kacheln').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bild = await a.screenshot({ type: 'png' });
// eine Beteiligte mit E-Mail-Adresse am Projekt (wie unter Projekte → Beteiligte)
{ const o = await S(), p = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), k = o.kontakt.find((x) => String(x.werte.email ?? '').includes('@'));
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt_kontakt', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p.id, kontakt: k.id } }] } });
  await a.waitForTimeout(500); }
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(800);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neu …' }).click();
const n = a.getByRole('dialog', { name: 'Neu anlegen' }); await n.getByRole('radio', { name: /^Datei versenden/ }).click(); await n.waitFor({ state: 'detached' });
const d = a.getByRole('dialog', { name: 'Datei versenden' }); await d.waitFor();
const an = d.locator('fieldset.mail-an label').first(); await an.locator('input').check();
await d.getByLabel('Betreff').fill('Pläne zur Ausführung');
const knopf = d.getByRole('button', { name: /In den Postausgang \(1\)/ });
await knopf.click(); await a.waitForTimeout(300);
ok(await d.isVisible(), 'ohne Datei geht nichts raus');
const vorher = ((await S()).dokument ?? []).filter((x) => !x.geloescht).length;
for (const name of ['Foto Ansicht.png', 'Zweites Foto.png']) {
  const fc = a.waitForEvent('filechooser'); await d.getByRole('button', { name: 'Vom Gerät …' }).click();
  await (await fc).setFiles({ name, mimeType: 'image/png', buffer: bild });
  await d.locator('.mail-datei', { hasText: name.replace('.png', '') }).waitFor({ timeout: 30000 });
}
ok((await d.locator('.mail-datei').count()) === 2, 'zwei Dateien gewählt');
const docs = ((await S()).dokument ?? []).filter((x) => !x.geloescht);
ok(docs.length === vorher + 2 && docs.some((x) => x.werte.art === 'Versandte Datei'), 'vom Gerät: Dokumente des Projekts');
await d.getByRole('button', { name: /Zweites Foto.* herausnehmen/ }).click();
ok((await d.locator('.mail-datei').count()) === 1, '✕ nimmt eine Datei heraus');
await knopf.click(); await d.waitFor({ state: 'detached' });
const nach = ((await S()).nachricht ?? []).filter((x) => !x.geloescht && x.werte.betreff === 'Pläne zur Ausführung');
const foto = docs.find((x) => /Foto Ansicht/.test(x.werte.name));
ok(nach.length === 1 && String(nach[0].werte.anhaenge ?? '').trim() === `dokument|${foto?.id}`, 'Nachricht im Postausgang mit dem Original als Anhang: ' + JSON.stringify(nach.map((x) => x.werte.anhaenge)));
ok(nach[0]?.werte.projekt && nach[0].werte.stand === 'wartet', 'gehört zum Projekt, wartet im Postausgang');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
