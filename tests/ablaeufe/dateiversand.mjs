// Datei versenden (Post & Vorgänge, wie bisher): Neu … → Datei versenden, Empfänger:in wählen, Datei vom Gerät dazunehmen
// (wird Dokument des Projekts), ✕ nimmt eine wieder heraus, ohne Datei geht nichts raus, In den Postausgang → Nachricht mit
// dem Original als Anhang – läuft nach f2.mjs und ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bild = await a.screenshot({ type: 'png' });
// eine Beteiligte mit E-Mail-Adresse am Projekt (wie unter Projekte → Beteiligte)
{ const o = await S(), p = o.projekt.find((x) => /Musterprojekt/.test(x.werte.name)), k = o.kontakt.find((x) => String(x.werte.email ?? '').includes('@'));
  await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'projekt_kontakt', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p.id, kontakt: k.id } }] } });
  await a.waitForTimeout(500); }
// eine beauftragte Firma aus der Ausschreibung (Angebote aus ava.mjs)
const ang = ((await S()).angebot ?? []).find((x) => !x.geloescht);
const firmaName = ang ? (await S()).kontakt.find((k) => k.id === ang.werte.bieter)?.werte.name : null;
if (ang) { await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'aendern', objektId: ang.id, werte: { beauftragt: true } }] } }); await a.waitForTimeout(500); }
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(800);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neu …' }).click();
const n = a.getByRole('dialog', { name: 'Neu anlegen' }); await n.getByRole('radio', { name: /^Datei versenden/ }).click(); await n.waitFor({ state: 'detached' });
const d = a.getByRole('dialog', { name: 'Datei versenden' }); await d.waitFor();
ok(!firmaName || (await d.innerText()).includes(firmaName), 'beauftragte Firma steht bei den Empfänger:innen (ohne Adresse: darunter genannt)' + (firmaName ? `: ${firmaName}` : ' (keine Angebote da)'));
const an = d.locator('.mail-an label').first(); await an.locator('input').check();
await d.getByLabel('Betreff').fill('Pläne zur Ausführung');
const knopf = d.getByRole('button', { name: /In den Postausgang/ });
await knopf.click(); await a.waitForTimeout(300);
ok(await d.isVisible(), 'ohne Datei geht nichts raus');
const vorher = ((await S()).dokument ?? []).filter((x) => !x.geloescht).length;
const datei = [{ name: 'Foto Ansicht.png', mimeType: 'image/png', buffer: bild }, { name: 'Zweites Foto.png', mimeType: 'image/png', buffer: bild },
  { name: 'Baubeschreibung.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('PK\u0003\u0004 Probe') }];
for (const f of datei) {
  const fc = a.waitForEvent('filechooser'); await d.getByRole('button', { name: 'Vom Gerät …' }).click();
  await (await fc).setFiles(f);
  await d.locator('.mail-datei', { hasText: f.name.replace(/\.\w+$/, '') }).waitFor({ timeout: 30000 });
}
ok((await d.locator('.mail-datei').count()) === 3, 'drei Dateien gewählt (auch Word)');
const docs = ((await S()).dokument ?? []).filter((x) => !x.geloescht);
ok(docs.length === vorher + 3 && docs.some((x) => x.werte.art === 'Versandte Datei'), 'vom Gerät: Dokumente des Projekts');
// Weitere Adresse von Hand
await d.getByLabel('Weitere Adresse').fill('kein-at-zeichen'); await d.getByRole('button', { name: 'Dazu' }).click();
ok(!(await d.locator('.mail-an-liste .pille').count()), 'ungültige Adresse wird nicht genommen');
await d.getByLabel('Weitere Adresse').fill('statik@beispiel.de'); await d.getByLabel('Weitere Adresse').press('Enter');
ok((await d.locator('.mail-an-liste .pille', { hasText: 'statik@beispiel.de' }).count()) === 1, 'weitere Adresse dazu');
await d.getByRole('button', { name: /Zweites Foto.* herausnehmen/ }).click();
ok((await d.locator('.mail-datei').count()) === 2, '✕ nimmt eine Datei heraus');
await knopf.click(); await d.waitFor({ state: 'detached' }); await a.waitForTimeout(800);
const nach = ((await S()).nachricht ?? []).filter((x) => !x.geloescht && x.werte.betreff === 'Pläne zur Ausführung');
const foto = docs.find((x) => /Foto Ansicht/.test(x.werte.name)), word = docs.find((x) => /Baubeschreibung/.test(x.werte.name));
const soll = `dokument|${foto?.id}\ndokument|${word?.id}`;
ok(nach.length === 2 && nach.every((x) => String(x.werte.anhaenge ?? '').trim() === soll), 'zwei Mails im Postausgang, je mit den Originalen als Anhang: ' + JSON.stringify(nach.map((x) => x.werte.anhaenge)));
ok(nach.some((x) => x.werte.an === 'statik@beispiel.de' && !x.werte.kontakt && /^Sehr geehrte Damen und Herren,/.test(x.werte.text)), 'weitere Adresse: eigene Mail mit allgemeiner Anrede');
ok(nach[0]?.werte.projekt && nach[0].werte.stand === 'wartet', 'gehört zum Projekt, wartet im Postausgang');
ok(!fehler.length, 'keine JS-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
