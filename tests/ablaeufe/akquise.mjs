// Akquise (wie bisher): Anfrage ohne Projekt anlegen, Überschlag daran hängen, in ein Projekt umwandeln – Projekt mit der nächsten freien
// Nummer, Baustelle aus der Anschrift, Überschlag wird Honorarauftrag (Stand Angebot), Akquise auf Zusage. Läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
ok(await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Akquise$/ }) }).count() === 1, 'Kachel „Akquise“');
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Akquise$/ }) }).click(); await a.waitForTimeout(800);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Akquise/ }).first().click();
{ const d = a.getByRole('dialog', { name: 'Akquise anlegen' }); await d.waitFor();
  await d.getByRole('textbox', { name: /^Akquise/ }).first().fill('EFH Familie Sommer');
  await d.getByLabel('Baustelle (Straße, PLZ Ort)').fill('Lindenweg 4, 45133 Essen');
  await d.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(600); }
let ak = (await S()).akquise?.find((x) => x.werte.name === 'EFH Familie Sommer');
ok(ak && ak.werte.stand === 'anfrage' && ak.werte.archiviert === false, 'angelegt: Stand Anfrage');
// Überschlag an die Akquise hängen (wie in Honorar → Honorar überschlagen)
const ue = crypto.randomUUID();
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'honorar_ueberschlag', art: 'anlegen', objektId: ue,
  werte: { wofuer: 'EFH Sommer', kosten: 500000, zone: '3', satz: 0, umbau: 0, nk_p: 5, akquise: ak.id } }] } });
await a.waitForTimeout(500);
const k = a.locator('.platz-rechts .karte').first();
ok(/EFH Sommer · 66\.045 € netto/.test(await k.locator('.ak-zusatz').innerText()), 'Karte: Überschlag mit Honorar netto');
const vorher = (await S()).projekt.length;
await k.getByRole('button', { name: 'In ein Projekt umwandeln …' }).click();
const d = a.getByRole('dialog', { name: 'In ein Projekt umwandeln' }); await d.waitFor();
const nr = await d.getByLabel('Projektnummer (nächste freie)').inputValue();
ok(/^[A-Z]{1,3}\d{2,5}$/.test(nr), 'Vorschlag der nächsten freien Nummer: ' + nr);
await d.getByLabel('Projektnummer (nächste freie)').fill('A777'); await d.getByRole('button', { name: 'Umwandeln' }).click(); await a.waitForTimeout(800);
const s = await S(), p = s.projekt.find((x) => x.werte.nummer === 'A777');
ok(s.projekt.length === vorher + 1 && p && p.werte.name === 'EFH Familie Sommer' && p.werte.strasse === 'Lindenweg 4' && p.werte.plz === '45133' && p.werte.ort === 'Essen', 'Projekt A777 mit Baustelle');
ok(s.honorar_auftrag?.some((x) => x.werte.projekt === p?.id && x.werte.status === 'angebot' && x.werte.kosten === 500000) && !(s.honorar_ueberschlag ?? []).some((x) => x.id === ue && !x.geloescht), 'Überschlag ist Honorarauftrag (Angebot) im Projekt');
ak = s.akquise.find((x) => x.id === ak.id);
ok(ak.werte.stand === 'zusage' && ak.werte.projekt === p?.id, 'Akquise: Zusage, umgewandelt in A777');
await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(600);
ok(!(await S()).projekt.some((x) => x.werte.nummer === 'A777' && !x.geloescht), 'Rückgängig in einem Schritt');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
