// Bautagebuch: ein Bericht je Tag (Neues kommt in den Bericht von heute, fehlt er, wird er angelegt), Rückfrage bei einem älteren Bericht,
// Tätigkeit für eine von Hand eingetragene Firma – läuft nach bautagebuch.mjs
import { datei } from './_datei.mjs';
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (b) => a.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
const heute = new Date().toLocaleDateString('sv');
let S = await snap();
const p = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id;
const alt = crypto.randomUUID(), firma = crypto.randomUUID();
await bef([...S.tagesbericht.filter((x) => !x.geloescht && x.werte.projekt === p && x.werte.datum === heute).map((x) => ({ objekt: 'tagesbericht', art: 'loeschen', objektId: x.id })),
  { objekt: 'tagesbericht', art: 'anlegen', objektId: alt, werte: { projekt: p, nummer: 90, datum: '2026-11-02' } },
  { objekt: 'kontakt', art: 'anlegen', objektId: firma, werte: { art: 'firma', name: 'Fliesen Testfirma', gewerk: 'Fliesenleger' } }]);
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Bautagebuch$/ }) }).click();
await a.locator('.bt-kopf').waitFor(); await a.waitForTimeout(500);
await a.getByRole('radio', { name: 'Liste' }).click();
await a.locator('.bt-berichte button', { hasText: 'Nr. 90' }).click(); await a.waitForTimeout(300);
ok(/nicht von heute/.test(await a.locator('.bt-kopf').innerText()), 'alter Bericht gewählt');
// Rückfrage beim Ändern
await a.locator('.bt-schalter [role=switch]').first().click();
const d = a.getByRole('dialog', { name: 'Bericht nicht von heute' }); await d.waitFor();
ok(true, 'Ändern am alten Bericht: Rückfrage');
await d.getByRole('button', { name: /Bericht vom 02\.11\.2026 ändern/ }).click(); await a.waitForTimeout(400);
S = await snap(); ok(S.tagesbericht.find((x) => x.id === alt).werte.aufgeraeumt === true, '„Bericht vom … ändern“: Änderung gilt');
await a.locator('.bt-schalter [role=switch]').nth(1).click(); await a.waitForTimeout(300);
ok(await a.getByRole('dialog', { name: 'Bericht nicht von heute' }).count() === 0, 'nur einmal je Bericht gefragt');
// Neues kommt in den Bericht von heute
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Mangel', exact: true }).click(); await a.waitForTimeout(800);
S = await snap(); const h = S.tagesbericht.filter((x) => !x.geloescht && x.werte.projekt === p && x.werte.datum === heute);
ok(h.length === 1, 'Mangel: Bericht für heute angelegt');
ok(!/nicht von heute/.test(await a.locator('.bt-kopf').innerText()), 'und gleich gewählt');
// Tätigkeit nach Gewerk für eine von Hand eingetragene Firma
await a.getByRole('button', { name: /Firma hinzufügen/ }).first().click();
await a.getByLabel('Firma hinzufügen suchen').fill('Fliesen Test'); await a.getByRole('option', { name: /Fliesen Testfirma/ }).click(); await a.waitForTimeout(400);
S = await snap(); const e = S.bericht_eintrag.find((x) => !x.geloescht && x.werte.firma === firma);
ok(e && e.werte.bericht === h[0].id && e.werte.text === 'Fliesenarbeiten' && Number(e.werte.personen) === 1, 'Tätigkeit nach Gewerk und 1 Person: ' + JSON.stringify(e && e.werte));
// Foto gleich beim Anlegen (wie bisher): erst wählen, mit dem neuen Eintrag geht es hoch; Enter = neue Zeile, Strg+Enter legt an
// das ＋ im Kopf eines Abschnitts öffnet, was der Baustein darin zum Anlegen hat (Stellschraube neuGriff): Feld, Firmenliste, Dateiwahl
await a.getByRole('button', { name: 'Mängel: neuer Eintrag' }).click(); await a.waitForTimeout(300);
ok(await a.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).evaluate((e) => e === document.activeElement), '＋ an Mängel: das Eingabefeld ist bereit');
await a.getByRole('button', { name: 'Anwesende: neuer Eintrag' }).click(); await a.waitForTimeout(300);
ok(await a.evaluate(() => /Firma hinzufügen/.test(document.activeElement?.getAttribute('aria-label') ?? '')), '＋ an Anwesende: bei „Firma hinzufügen“');
{ const [w] = await Promise.all([a.waitForEvent('filechooser'), a.getByRole('button', { name: 'Bilder: neuer Eintrag' }).click()]); ok(w.isMultiple(), '＋ an Bilder: die Dateiwahl geht auf'); }
const m = a.locator('#abschnitt-mangel');
await datei(a, m.getByRole('button', { name: 'Mängel: Foto zum neuen Eintrag' }), '/tmp/pruef/skizze.png');
await m.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).fill('Riss Sohle');
await m.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).press('Enter'); await m.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).pressSequentially('Achse 3');
await m.getByRole('textbox', { name: 'Mängel: neuer Eintrag' }).press('Control+Enter'); await a.waitForTimeout(3000);
S = await snap(); const mg = S.bericht_eintrag.find((x) => !x.geloescht && x.werte.art === 'mangel' && /Riss Sohle/.test(x.werte.text));
ok(mg && mg.werte.text === 'Riss Sohle\nAchse 3', 'mehrzeilig angelegt: ' + JSON.stringify(mg && mg.werte.text));
ok(mg && S.foto.some((f) => !f.geloescht && f.werte.eintrag === mg.id), 'Foto hängt am neuen Mangel');
// hineingezogen: irgendwo im Bericht → unter Bilder, auf eine Liste → neuer Eintrag mit dem Foto
const png = (await import('node:fs')).readFileSync('/tmp/pruef/skizze.png').toString('base64');
const ziehen = (sel, name) => a.evaluate(async ([b64, sel, name]) => {
  const f = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], name, { type: 'image/png' });
  const dt = new DataTransfer(); dt.items.add(f); const el = sel ? document.querySelector(sel) : document.body;
  for (const t of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
}, [png, sel, name]);
const vorher = S.foto.filter((f) => !f.geloescht && f.werte.bericht === h[0].id && !f.werte.eintrag).length;
await ziehen('.bt-kopf', 'irgendwo.png'); await a.waitForTimeout(2500);
S = await snap(); ok(S.foto.filter((f) => !f.geloescht && f.werte.bericht === h[0].id && !f.werte.eintrag).length === vorher + 1, 'ins Bericht gezogen: unter Bilder');
ok(await a.locator('.ablage-ziel').count() === 0, 'Rahmen wieder weg');
await ziehen('#abschnitt-notiz fieldset', 'notiz.png'); await a.waitForTimeout(300);
const nz = a.locator('#abschnitt-notiz').getByRole('textbox', { name: 'Notizen: neuer Eintrag' });
ok(/1 Foto dabei/.test(await a.locator('#abschnitt-notiz').innerText()), 'auf die Liste gezogen: Foto wartet auf den neuen Eintrag');
await nz.fill('Lieferschein fotografiert'); await nz.press('Control+Enter'); await a.waitForTimeout(3000);
S = await snap(); const nt = S.bericht_eintrag.find((x) => !x.geloescht && x.werte.text === 'Lieferschein fotografiert');
ok(nt && S.foto.some((f) => !f.geloescht && f.werte.eintrag === nt.id), 'neuer Eintrag mit dem gezogenen Foto');
// Bauleitung vor Ort: mehrere Benutzer:innen (wie bisher mehrere Personen)
const anna = crypto.randomUUID();
await bef([{ objekt: 'benutzer', art: 'anlegen', objektId: anna, werte: { name: 'Anna Bau', anmeldename: 'annabau', rolle: '00000000-0000-4000-8000-0000000a0003' } }]); await a.waitForTimeout(600);
await a.getByRole('button', { name: 'Kopfdaten bearbeiten' }).click();
await a.locator('.bt-kopf-felder').getByRole('checkbox', { name: 'Anna Bau' }).click(); await a.waitForTimeout(400);
S = await snap(); ok(String(S.tagesbericht.find((x) => x.id === h[0].id).werte.bauleitung).split(',').length === 2, 'zwei Personen in der Bauleitung');
ok(/Anna Bau/.test(await a.locator('.bt-kopf .bt-info').innerText()) && /,/.test(await a.locator('.bt-kopf .bt-info').innerText()), 'im Kopf: ' + (await a.locator('.bt-kopf .bt-info').innerText()).replace(/\n/g, ' | '));
// Ring „n/8 Abschnitte ausgefüllt“, Umschalt+Klick im Kalender markiert einen Zeitraum zum Drucken
ok(/\d\/8/.test(await a.locator('.bt-ring').innerText()), 'Ring: ' + await a.locator('.bt-ring').innerText());
await a.getByRole('radio', { name: 'Kalender' }).click(); await a.waitForTimeout(200);
// der erste Tag des laufenden Monats mit Bericht (Tage ohne Bericht sind gesperrt – der Ablauf gilt an jedem Tag, nicht nur im November 2026)
const MJ = `${String(new Date().getMonth() + 1).padStart(2, '0')}\\.${new Date().getFullYear()}`;
await a.locator('.bt-tag:not([disabled])').first().click({ modifiers: ['Shift'] }); await a.waitForTimeout(200);
ok(new RegExp(`Markiert: \\d\\d\\.${MJ} – \\d\\d\\.${MJ} · \\d+ Bericht`).test(await a.locator('.bt-markiert').innerText()), 'markiert: ' + await a.locator('.bt-markiert').innerText());
await a.locator('.bt-markiert').getByRole('button', { name: 'Drucken …' }).click();
ok(await a.getByRole('dialog').filter({ hasText: /\d in einem PDF, Vorschau des ersten|Druckvorschau/ }).count() === 1, 'Drucken: die markierten Berichte in einem PDF (ein einzelner: gleich die Druckvorschau)');
await a.getByRole('dialog').getByRole('button', { name: 'Schließen' }).click();
// Schritt für Schritt: Schritte wählen (⚙) – gilt für die Benutzer:in
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Schritt für Schritt' }).click();
await a.getByRole('dialog', { name: /Tagesbericht – Wetter/ }).getByRole('button', { name: 'Schritte wählen' }).click();
const sw = a.getByRole('dialog', { name: /Schritte wählen/ });
await sw.getByRole('checkbox', { name: 'Wetter' }).uncheck(); await a.waitForTimeout(600);
await sw.getByRole('button', { name: 'Fertig' }).click();
ok(await a.getByRole('dialog', { name: /Tagesbericht – Anwesende/ }).count() === 1, 'Wetter ausgelassen: es beginnt mit Anwesende');
S = await snap(); ok(S.benutzer.find((x) => x.werte.anmeldename === 'mk').werte.schritte_aus === 'Wetter', 'gemerkt am Konto');
await a.keyboard.press('Escape'); await a.waitForTimeout(300);
// Mein Konto: Erinnerungen „an mich und die Bauleitung des Projekts“
const r = await a.request.post(B + '/api/konto/einstellung', { data: { feld: 'erinnerung', wert: 'bauleitung' } });
S = await snap(); ok(r.ok() && S.benutzer.find((x) => x.werte.anmeldename === 'mk').werte.erinnerung === 'bauleitung', 'Mein Konto: Erinnerung auch an die Bauleitung');
ok((await a.request.post(B + '/api/konto/einstellung', { data: { feld: 'erinnerung', wert: 'alle' } })).status() >= 400, 'unbekannte Einstellung abgelehnt');
ok((await a.request.post(B + '/api/konto/einstellung', { data: { feld: 'rolle', wert: 'admin' } })).status() >= 400, 'Rolle nicht selbst änderbar');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
