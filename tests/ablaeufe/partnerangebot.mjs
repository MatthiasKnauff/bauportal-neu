// Online-Angebot im Partnerportal (Entscheidung 06.12.2026): Link je Bieter:in (Freigabe „angebot“), Preise eintragen, speichern,
// Pflichtpositionen vor „Fertig“, zusätzliche Positionen, „Jetzt bin ich fertig“ sperrt, Verlängerung (eine Woche automatisch, dann der
// Bauleiter), Preise am Angebot im Bauportal; öffentliche Ausschreibung: erst ab der Eröffnung. Läuft nach f2.mjs
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, art, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } });
const p = (await S()).projekt.find((x) => /Musterprojekt/.test(x.werte.name));

// LV mit Titel, Position, Bedarfsposition (ohne GP), Pauschale – Online-Angebot mit zusätzlichen Positionen
const lv = crypto.randomUUID(), firma = crypto.randomUUID(), ang = crypto.randomUUID(), fid = crypto.randomUUID(), s = crypto.randomUUID().replace(/-/g, '');
await bef('lv', 'anlegen', lv, { projekt: p.id, name: 'Dachdeckung', online_angebot: true, online_zusatz: true, online_bedarf: 'lv', online_aendern: 'fertig', vergabeart: 'Preisanfrage (privat)', abgabe: '2099-01-29' });
const pos = {}; let r = 0;
for (const [k, w] of [['t', { oz: '01', art: 'titel', kurztext: 'Dach' }], ['n', { oz: '01.0010', art: 'normal', kurztext: 'Dachziegel verlegen', menge: 120, einheit: 'm2' }],
  ['b', { oz: '01.0020', art: 'bedarf', kurztext: 'Lattung tauschen', menge: 10, einheit: 'm2' }], ['p', { oz: '01.0030', art: 'pauschal', kurztext: 'Gerüst stellen', menge: 1, einheit: 'psch' }]]) {
  pos[k] = crypto.randomUUID(); await bef('lv_position', 'anlegen', pos[k], { projekt: p.id, lv, reihe: ++r, ...w });
}
await bef('kontakt', 'anlegen', firma, { art: 'firma', name: 'Dach Meier GmbH', email: 'dach@example.org' });
await bef('angebot', 'anlegen', ang, { projekt: p.id, lv, bieter: firma });
await bef('freigabe', 'anlegen', fid, { projekt: p.id, name: 'Dach Meier GmbH', kontakt: firma, inhalt: 'angebot', ziel: ang, gueltig_bis: '2099-01-29', zurueckgezogen: false, schluessel: s, erstellt: new Date().toISOString() });

// Unterlage zur Ausschreibung am LV (Versand & Rücklauf → Dateien des LV) – im Online-Angebot als Link (Wunsch 15.12.2026)
{ const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF').toString('base64');
  const r = await a.request.post(B + '/api/dokument/ablegen', { data: { id: crypto.randomUUID(), projekt: p.id, art: 'Unterlage für die Bieter:innen', name: 'Vorbemerkungen Dach.pdf', unterordner: '', inhalt: pdf, vorschau: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==', bezug_objekt: 'lv', bezug: lv } });
  ok(r.ok(), 'Unterlage am LV abgelegt ' + (r.ok() ? '' : (await r.text()).slice(0, 200))); }
const g = await (await br.newContext()).newPage(); g.on('pageerror', (e) => fehler.push(e.message));
await g.goto(`${B}/partner/${s}`);
const text = async () => g.locator('main').innerText();
// Passwort am Bieter-Link (06.12.2026): beim ersten Aufruf festlegen, mindestens 10 Zeichen
ok(/Passwort festlegen/.test(await text()) && await g.getByLabel('Einheitspreis 01.0010').count() === 0, 'erster Aufruf: Passwort festlegen, noch kein Angebot');
ok((await g.request.post(`${B}/partner/${s}/angebot`, { form: { aktion: 'speichern' }, maxRedirects: 0 })).status() === 303 && !(await S()).angebot_preis?.some((x) => x.werte.angebot === ang), 'ohne Anmeldung nichts speichern');
await g.getByLabel(/^Passwort/).fill('kurz'); await g.getByLabel('Noch einmal').fill('kurz'); await g.locator('form').evaluate((f) => { for (const i of f.querySelectorAll('input')) i.removeAttribute('minlength'); });
await g.getByRole('button', { name: 'Festlegen' }).click();
ok(/mindestens 10 Zeichen/.test(await text()), 'zu kurz: abgelehnt');
await g.getByLabel(/^Passwort/).fill('dach-meier-2026'); await g.getByLabel('Noch einmal').fill('dach-meier-2026'); await g.getByRole('button', { name: 'Festlegen' }).click();
// neue Sitzung (anderes Gerät): anmelden – falsch, dann richtig
{ const h = await (await br.newContext()).newPage(); await h.goto(`${B}/partner/${s}`);
  ok(/Anmelden/.test(await h.locator('main').innerText()) && /Passwort vergessen/.test(await h.locator('main').innerText()), 'zweites Gerät: anmelden (Passwort schon festgelegt)');
  await h.getByLabel('Passwort').fill('falsch-falsch'); await h.getByRole('button', { name: 'Anmelden' }).click();
  ok(/stimmt nicht/.test(await h.locator('main').innerText()), 'falsches Passwort');
  await h.getByLabel('Passwort').fill('dach-meier-2026'); await h.getByRole('button', { name: 'Anmelden' }).click();
  ok(await h.getByLabel('Einheitspreis 01.0010').count() === 1, 'richtiges Passwort: das Angebot');
  // Passwort vergessen: Mail an die hinterlegte Adresse, sofort (Ausnahme), mit Link zum Neusetzen
  const v = await (await br.newContext()).newPage(); await v.goto(`${B}/partner/${s}`); await v.getByRole('button', { name: 'Passwort vergessen' }).click();
  ok(/Link zum Neusetzen/.test(await v.locator('main').innerText()), 'Passwort vergessen: Hinweis');
  await g.waitForTimeout(800);
  const n = (await S()).nachricht.find((x) => !x.geloescht && x.werte.an === 'dach@example.org' && /Neues Passwort/.test(x.werte.betreff));
  ok(n && n.werte.stand !== 'entwurf' && !/\/neu\//.test(n.werte.text), 'Mail „Neues Passwort“ an die Firma, wartet auf den Versand (keine Freigabe nötig)');
  const link = /(http\S+\/neu\/\S+)/.exec(execFileSync('psql', ['-h', '/tmp/pg', '-p', '5433', '-U', 'postgres', '-d', 'bp_dev', '-qtAc', `select text from kern_mail_geheim where nachricht = '${n?.id}'`], { encoding: 'utf8' }))?.[1] ?? '';
  await v.goto(link.replace(/^https?:\/\/[^/]+/, B)); await v.getByLabel(/^Passwort/).fill('neues-passwort-1'); await v.getByLabel('Noch einmal').fill('neues-passwort-1'); await v.getByRole('button', { name: 'Festlegen' }).click();
  ok(await v.getByLabel('Einheitspreis 01.0010').count() === 1, 'neues Passwort gesetzt: direkt im Angebot');
  await h.reload(); ok(/Anmelden/.test(await h.locator('main').innerText()), 'nach dem Neusetzen: andere Geräte müssen sich neu anmelden');
  await v.goto(link.replace(/^https?:\/\/[^/]+/, B)); ok(/gilt nicht mehr/.test(await v.locator('main').innerText()), 'der Link zum Neusetzen gilt nur einmal'); }
await g.reload(); if (/Anmelden/.test(await text())) { await g.getByLabel('Passwort').fill('neues-passwort-1'); await g.getByRole('button', { name: 'Anmelden' }).click(); }
ok(/Angebot: .*Dachdeckung/.test(await text()) && /Abgabe bis 29\.01\.2099/.test(await text()), 'Seite des Online-Angebots mit Frist');
ok(await g.getByLabel('Einheitspreis 01.0010').count() === 1 && await g.getByLabel('Einheitspreis 01.0020').count() === 1, 'Preisfelder je Position (auch Bedarf)');
// zugeklappt beginnen (Wunsch 07.12.2026): unter den Titeln ist alles ausgeblendet; aufgeklappt bleibt es auch nach dem Speichern (je Fenster gemerkt)
{ const ti = g.locator('table.lv tr.titel');
  if (await ti.count()) { ok(await ti.first().getAttribute('aria-expanded') === 'false' && await g.getByLabel('Einheitspreis 01.0010').isHidden(), 'LV beginnt zugeklappt');
    for (const t of await g.locator('table.lv tr.titel[aria-expanded="false"]').all()) if (await t.isVisible()) await t.click();
    ok(await g.getByLabel('Einheitspreis 01.0010').isVisible(), 'aufgeklappt: Preisfelder sichtbar'); } }
// Enter springt ins nächste EP-Feld, Umschalt+Enter zurück – ohne die Seite abzuschicken (Wunsch 09.12.2026)
{ await g.getByLabel('Einheitspreis 01.0010').focus(); await g.keyboard.press('Enter'); await g.waitForTimeout(100);
  ok(await g.evaluate(() => document.activeElement?.getAttribute('aria-label')) === 'Einheitspreis 01.0020' && !/gespeichert/i.test(await g.locator('body').innerText()), 'Enter: weiter ins nächste EP');
  await g.keyboard.press('Shift+Enter'); await g.waitForTimeout(100);
  ok(await g.evaluate(() => document.activeElement?.getAttribute('aria-label')) === 'Einheitspreis 01.0010', 'Umschalt+Enter: zurück'); }
// Foto an einer Position (Wunsch 07.12.2026): im Bauportal an die Position gelegt, steht es auch im Online-Angebot
{ const jpg = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const erste = (await S()).lv_position.find((x) => !x.geloescht && x.werte.lv === lv && x.werte.oz === '01.0010');
  const r = await a.request.post(B + '/api/dokument/ablegen', { data: { id: crypto.randomUUID(), projekt: p.id, art: 'Foto', name: 'Dachrand.jpg', unterordner: 'Fotos', inhalt: jpg, vorschau: jpg, bezug_objekt: 'lv_position', bezug: erste.id } });
  ok(r.ok(), 'Foto an die Position gelegt ' + (r.ok() ? '' : await r.text()));
  await g.reload(); const bild = g.locator('table.lv .pfotos img').first();
  ok(await g.locator('table.lv .pfotos img').count() === 1 && await g.getByLabel('Einheitspreis 01.0010').isVisible(), 'Online-Angebot: Foto an der Position, LV bleibt aufgeklappt');
  const f = await g.request.get(new URL(await bild.getAttribute('src'), B).toString());
  ok(f.ok() && /image\/jpeg/.test(f.headers()['content-type'] ?? ''), 'das Foto wird ausgeliefert');
  const fremd = await (await br.newContext()).request.get(new URL(await bild.getAttribute('src'), B).toString());
  ok(fremd.status() === 404, 'ohne Anmeldung am Link kein Foto'); }

// speichern: Preise kommen ans Angebot im Bauportal
await g.getByLabel('Einheitspreis 01.0010').fill('25,40');
await g.getByRole('button', { name: 'Speichern', exact: true }).click();
ok(/Gespeichert/.test(await text()), 'gespeichert');
let preise = (await S()).angebot_preis.filter((x) => x.werte.angebot === ang);
ok(preise.length === 1 && preise[0].werte.ep === 25.4, 'Preis am Angebot im Bauportal');
ok(/in Arbeit/.test(String((await S()).angebot.find((x) => x.id === ang)?.werte.online ?? '')), 'Angebot im Bauportal: „in Arbeit“');

// Live-Mitsehen (Wunsch 11.12.2026): solange das Büro den Preisspiegel offen hat, blinkt beim Bieter ein Rahmen mit Hinweis und
// Eingaben kommen ohne Speichern an; ohne Mitsehen bleibt es beim Speichern per Knopf
ok(!(await g.evaluate(() => document.body.classList.contains('mitsehen'))), 'ohne Mitsehen: kein Rahmen');
{ const r = await (await a.request.post(B + '/api/online/mitsehen', { data: { lv } })).json();
  ok(r.ids?.length === 1 && !r.gesperrt, 'Mitsehen gemeldet – ' + JSON.stringify(r));
  await g.waitForFunction(() => document.body.classList.contains('mitsehen'), null, { timeout: 8000 }).catch(() => undefined);
  ok(await g.evaluate(() => document.body.classList.contains('mitsehen')) && await g.locator('.mitsehen-hinweis').isVisible(), 'Bieter sieht: Büro sieht mit (Rahmen und Hinweis)');
  await g.getByLabel('Einheitspreis 01.0010').fill('26,10'); await g.waitForTimeout(2500);
  const p = (await S()).angebot_preis.find((x) => x.werte.angebot === ang);
  ok(p?.werte.ep === 26.1, 'Eingabe ohne Speichern im Bauportal angekommen – ' + p?.werte.ep);
  await g.getByLabel('Einheitspreis 01.0010').fill('25,40'); await g.waitForTimeout(2500);   // wieder wie vorher (die Rechnung unten rechnet damit)
  ok((await S()).angebot_preis.find((x) => x.werte.angebot === ang)?.werte.ep === 25.4, 'zurückgestellt: 25,40');
  const fremd = await g.request.post(`${B}/partner/${s}/angebot`, { form: { aktion: 'fertig' }, headers: { 'x-live': '1' }, maxRedirects: 0 });
  ok(fremd.status() === 204 && !(await S()).angebot.find((x) => x.id === ang)?.werte.eingang, 'live geht nur Speichern, nie „fertig“'); }
// fertig ohne Pauschale: geht nicht, Zeile rot
await g.getByRole('button', { name: /Jetzt bin ich fertig/ }).click();
ok(/es fehlen Preise/.test(await text()) && await g.locator('tr.rot').count() === 1, 'Pflichtposition fehlt: nicht abgegeben, rot');

// unterschriebene Seite: kommt als Datei in den Projektordner und als To-do
const pdf = (await import('node:fs')).readFileSync(new URL('../daten/anlage_i_2.pdf', import.meta.url));
await g.goto(`${B}/partner/${s}`);
ok(await g.locator('.angebot .block').count() >= 4 && (await g.locator('.angebot').boundingBox()).x > 40, 'Seite: Blöcke, mittig statt am linken Rand');
// Feld zum Unterschreiben sichtbar (Fehler 09.12.2026: fehlte)
{ const blk = g.locator('.block', { has: g.locator('h3', { hasText: 'Unterschrift' }) }), c = await blk.getByLabel('Feld zum Unterschreiben').boundingBox(), b = await blk.boundingBox(); await g.screenshot({ path: '/tmp/pruef/partner-unterschrift.png', fullPage: true });
  ok(!!c && !!b && c.height > 100 && c.width > 200 && c.y > b.y && c.y + c.height < b.y + b.height, `Feld zum Unterschreiben sichtbar im Block (${c ? `${Math.round(c.width)} × ${Math.round(c.height)}` : 'fehlt'})`); }
// 10.12.2026: die Datei fürs eigene Programm (GAEB X83) oben und unten, Hochladen nur unten; Schritte nummeriert
{ const u = g.locator('.unterlagen-lv a', { hasText: 'Vorbemerkungen Dach.pdf' }); ok(await u.count() === 1, 'Unterlagen zur Ausschreibung als Link');
  if (await u.count()) { const r = await g.request.get(B + await u.getAttribute('href')); ok(r.ok() && (await r.body()).subarray(0, 5).toString() === '%PDF-' && /Vorbemerkungen/.test(decodeURIComponent(r.headers()['content-disposition'] ?? '')), 'Unterlage lässt sich herunterladen'); }
  ok((await g.request.get(`${B}/partner/${s}/unterlagen/a${crypto.randomUUID()}-${crypto.randomUUID()}`)).status() === 404, 'fremde Unterlage: nicht gefunden'); }
{ const links = g.locator('a[href$="/x83"]'); ok(await links.count() === 2, 'GAEB-Datei zum Herunterladen oben und unten');
  const r = await g.request.get(await links.first().getAttribute('href').then((h) => new URL(h, g.url()).href)); ok(r.ok() && /GAEB/.test(await r.text()), 'X83 lässt sich herunterladen');
  ok(await g.locator('#pa-gaeb').count() === 1 && await g.locator('h3.schritt').count() >= 5, 'Hochladen nur einmal unten, Schritte nummeriert'); }
// 07.12.2026: die unterschriebene Seite geht unter „Unterlagen“ – das steht dort und unter „Unterschrift“
ok(/Unterschriftenseite/.test(await g.locator('.block', { has: g.locator('h3', { hasText: 'Unterlagen' }) }).innerText()) && /unter „Unterlagen“ hochladen/.test(await g.locator('.block', { has: g.locator('h3', { hasText: 'Unterschrift' }) }).innerText()), 'Hinweis: unterschriebene Seite unter „Unterlagen“');
// Unterlagen per Drag & Drop-Fläche, mehrere auf einmal: ein To-do für alle
const bild = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
await g.setInputFiles('input[aria-label="Dateien hierher ziehen"]', [{ name: 'Datenblatt.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: 'Foto.png', mimeType: 'image/png', buffer: bild }]);
ok(/Datenblatt\.pdf, Foto\.png/.test(await g.locator('.ablage', { has: g.locator('input[aria-label="Dateien hierher ziehen"]') }).innerText()), 'Ablagefläche nennt die gewählten Dateien');
await g.locator('form', { has: g.locator('input[aria-label="Dateien hierher ziehen"]') }).getByRole('button', { name: 'Schicken' }).click();
ok(/Unterlagen sind beim Büro angekommen/.test(await text()), 'Unterlagen angekommen');
const ul = (await S()).aufgabe.filter((x) => /^Unterlagen zum Online-Angebot/.test(String(x.werte.titel ?? '')));
ok(ul.length === 1 && /Datenblatt/.test(String(ul[0].werte.notiz)) && /Foto/.test(String(ul[0].werte.notiz)), `Bauportal: ein To-do für beide Unterlagen (${ul.length})`);
// Unterschrift zeichnen (auf der Seite; am Handy dieselbe Seite über den QR-Code)
ok(await g.locator('.handyqr svg').count() === 1, 'QR-Code zum Unterschreiben am Handy');
{ const qrSvg = await g.locator('.handyqr').innerHTML(); ok(qrSvg.length > 100, 'QR-Code als Bild');   // Link: dieselbe Adresse wie die Seite (07.12.2026)
  const ti = g.locator('table.lv tr.titel').first();
  if (await ti.count()) { const oz = await ti.getAttribute('data-oz'), unter = g.locator(`table.lv tr[data-oz^="${oz}."]`);
    await ti.click(); ok(await unter.count() > 0 && await unter.first().isHidden(), 'Titel zugeklappt: Positionen darunter ausgeblendet');
    await ti.click(); ok(await unter.first().isVisible(), 'wieder aufgeklappt'); }
  ok(await g.locator('.zeichnen-form').getByRole('button', { name: 'Zurücksetzen' }).count() === 1, 'Unterschrift zurücksetzen'); }
// Unterschreiben am Handy (Entscheidung 16.12.2026): hochkant nur „Handy drehen“, quer die Fläche – Name und Knöpfe rechts daneben
{ const ziel = await g.locator('.unterschreiben form.zeichnen-form').getAttribute('action');
  const h = await (await br.newContext({ viewport: { width: 390, height: 664 }, hasTouch: true })).newPage(); await h.goto(B + ziel);
  ok(await h.getByText('Bitte das Handy quer drehen').isVisible() && !(await h.locator('canvas.zeichnen').isVisible()), 'Handy hochkant: „Bitte das Handy quer drehen“, keine Fläche');
  await h.setViewportSize({ width: 844, height: 390 }); await h.waitForTimeout(300);
  const c = await h.locator('canvas.zeichnen').boundingBox(), n = await h.getByLabel('Name der unterschreibenden Person').boundingBox();
  ok(!(await h.getByText('Bitte das Handy quer drehen').isVisible()) && !!c && c.width > 450 && c.height > 200 && !!n && n.x >= c.x + c.width, `Handy quer: Fläche ${Math.round(c?.width ?? 0)}×${Math.round(c?.height ?? 0)}, Name rechts daneben (verdeckt nichts)`);
  await h.close(); }
// iPhone (Fehler 07.12.2026): ändert sich die Breite nach dem Laden, muss der Strich trotzdem unter dem Finger liegen
{ const vp = g.viewportSize(); await g.setViewportSize({ width: Math.round(vp.width * 0.6), height: vp.height }); await g.waitForTimeout(300);
  const c0 = g.locator('canvas.zeichnen').first(); await c0.scrollIntoViewIfNeeded(); const b = await c0.boundingBox();
  await g.mouse.move(b.x + b.width * 0.7, b.y + 60); await g.mouse.down(); await g.mouse.move(b.x + b.width * 0.7 + 30, b.y + 90, { steps: 5 }); await g.mouse.up();
  const dunkel = await c0.evaluate((c, p) => { const d = c.width / c.getBoundingClientRect().width, px = c.getContext('2d').getImageData(Math.round(p.x * d), Math.round(p.y * d), 1, 1).data; return px[3] > 0; }, { x: b.width * 0.7 + 15, y: 75 });
  ok(dunkel, 'Strich liegt unter dem Finger, auch nach geänderter Breite');
  await g.locator('.zeichnen-form').getByRole('button', { name: 'Zurücksetzen' }).click(); await g.setViewportSize(vp); await g.waitForTimeout(300); }
await g.locator('canvas.zeichnen').first().scrollIntoViewIfNeeded(); const cv = await g.locator('canvas.zeichnen').first().boundingBox();
await g.mouse.move(cv.x + 20, cv.y + 40); await g.mouse.down(); await g.mouse.move(cv.x + 120, cv.y + 90, { steps: 8 }); await g.mouse.move(cv.x + 200, cv.y + 50, { steps: 8 }); await g.mouse.up();
await g.locator('.zeichnen-form').getByLabel('Name der unterschreibenden Person').fill('Erika Muster');
await g.locator('.zeichnen-form').getByRole('button', { name: 'Unterschrift schicken' }).click();
// 07.12.2026: die Unterschrift steht in der Karte, ans Büro geht sie erst mit „Jetzt bin ich fertig“
ok(/steht jetzt unten in der Karte/.test(await text()) && await g.locator('.unterschrift img.unterschrift-bild').count() === 1 && /Erika Muster/.test(await g.locator('.unterschrift').innerText()), 'Unterschrift in der Karte „Unterschrift“');
ok(!(await S()).aufgabe.some((x) => /Erika Muster/.test(String(x.werte.titel ?? ''))) && !(await S()).dokument?.some((x) => /Unterschrift/.test(String(x.werte.name ?? ''))), 'noch nicht beim Büro');

// zusätzliche Position, Nachlass, dann fertig
await g.getByLabel('Einheitspreis 01.0030').fill('1.500');
await g.getByLabel('Kurztext zusätzliche Position 1').fill('Schneefanggitter'); await g.getByLabel('Langtext zusätzliche Position 1').fill('verzinkt, mit Halterungen'); await g.getByLabel('Menge', { exact: true }).first().fill('12'); await g.getByLabel('Einheit', { exact: true }).first().fill('m'); await g.getByLabel('EP', { exact: true }).first().fill('30');
await g.getByLabel('Nachlass in %').fill('2');
ok(/Summe netto/.test(await text()), 'Summe steht da');
await g.getByRole('button', { name: /Jetzt bin ich fertig/ }).click();
ok(/ist abgegeben/.test(await text()) && await g.getByLabel('Einheitspreis 01.0010').count() === 0, 'abgegeben: nur noch lesen');
ok(/Schneefanggitter/.test(await text()) && /4\.908,00/.test(await text()), 'zusätzliche Position und Summe (120 × 25,40 + 1.500 + 12 × 30)');
const an = (await S()).angebot.find((x) => x.id === ang)?.werte;
ok(/abgegeben am/.test(String(an?.online ?? '')) && !!an?.eingang && an?.nachlass === 2, 'Bauportal: abgegeben, Eingang, Nachlass');
// ungeprüft bis zur Freischaltung (16.12.2026): rot im Preisspiegel, Vergabe gesperrt; „Freischalten“ nimmt es auf
ok(!an?.online_frei, 'Online-Angebot noch nicht freigeschaltet');
{ const lvName = String((await S()).lv.find((x) => x.id === lv)?.werte.name ?? '');
  await a.goto(B); await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).first().click(); await a.waitForTimeout(400);
  await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(800);
  await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(400);
  const r = a.locator('.lvt-lv', { hasText: lvName }); if (await r.count()) { await r.first().click(); await a.waitForTimeout(400); }
  await a.getByRole('tab', { name: 'Angebote & Preisspiegel' }).click(); await a.locator('.lvt-tabelle').waitFor(); await a.waitForTimeout(500);
  const kopf = a.locator('.ps-kopf-bieter', { has: a.locator('.ps-ungeprueft') });
  ok(await kopf.count() === 1, 'Preisspiegel: die Spalte des Online-Angebots rot „ungeprüft“');
  await kopf.click(); await a.waitForTimeout(300);
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Freischalten' }).click(); await a.waitForTimeout(600);
  ok(!!(await S()).angebot.find((x) => x.id === ang)?.werte.online_frei && await a.locator('.ps-ungeprueft').count() === 0, 'Freischalten: nicht mehr ungeprüft (mit Datum und Name)'); }
ok(/Schneefanggitter/.test(String(an?.online_zusatz ?? '')) && /verzinkt, mit Halterungen/.test(String(an?.online_zusatz ?? '')), 'Bauportal: zusätzliche Position mit Langtext am Angebot');
// Angebots-PDF (Wunsch 07.12.2026): Quittung mit Unterschrift und alle Unterlagen in einem PDF im Angebotsordner
{ const d = (await S()).dokument?.filter((x) => !x.geloescht && /online abgegeben\)\.pdf$/.test(String(x.werte.name ?? ''))) ?? [];
  ok(d.length === 1 && d[0].werte.bezug === ang && d[0].werte.art === 'Angebot' && Number(d[0].werte.groesse) > 20000, 'Angebots-PDF abgelegt (mit den Unterlagen): ' + (d[0] ? `${d[0].werte.name} · ${d[0].werte.groesse} Byte` : 'fehlt – ' + ((await S()).dokument ?? []).map((x) => x.werte.name).join(' | '))); }
ok(/Teil des abgegebenen Angebots/.test(await g.locator('.block', { has: g.locator('h3', { hasText: 'Unterschrift' }) }).innerText()) && await g.locator('.zeichnen-form').count() === 0, 'abgegeben: Unterschrift bleibt, kein Zeichnen mehr');
preise = (await S()).angebot_preis.filter((x) => x.werte.angebot === ang);
ok(preise.length === 2, 'Bauportal: zwei Preise (Bedarf ohne Preis bleibt leer)');
const nochmal = await g.request.post(`${B}/partner/${s}/angebot`, { form: { aktion: 'speichern', [`ep_${pos.n}`]: '1' }, maxRedirects: 0 });
ok(/m=zu/.test(nochmal.headers().location ?? ''), 'nach „Fertig“ nimmt die Seite nichts mehr an');

// Quittung als PDF
const q = await g.request.get(`${B}/partner/${s}/quittung`);
ok(q.status() === 200 && /pdf/.test(q.headers()['content-type'] ?? ''), 'PDF-Quittung');

// nach dem Zuschlag (Wunsch: Bieter-Seite nach dem Zuschlag): die Seite zeigt den Auftrag mit seinen Unterlagen – auch nach der Angebotsfrist
await bef('angebot', 'aendern', ang, { beauftragt: true });
await bef('freigabe', 'aendern', fid, { gueltig_bis: '2020-01-01' });
await g.goto(`${B}/partner/${s}`);
{ const t = await text(); ok(/Ihr Auftrag: .*Dachdeckung/.test(t), 'beauftragt: Seite des Auftrags trotz abgelaufener Frist – ' + t.replace(/\s+/g, ' ').slice(0, 120));
  ok(!/Jetzt bin ich fertig/.test(t) && /Auftrags-LV \(PDF\)/.test(t), 'beauftragt: kein Angebotsformular, Auftrags-LV als Unterlage'); }
{ const u = await g.request.get(`${B}/partner/${s}/unterlage/lv`); ok(u.status() === 200 && /pdf/.test(u.headers()['content-type'] ?? ''), 'Auftrags-LV als PDF');
  ok((await g.request.get(`${B}/partner/${s}/unterlage/vertrag`)).status() === 404, 'Bauvertrag erst, wenn es ihn gibt'); }
{ const fremd = await (await br.newContext()).newPage(); ok((await fremd.request.get(`${B}/partner/${s}/unterlage/lv`)).status() === 404, 'Unterlage nur angemeldet'); await fremd.close(); }
// Abschlagsrechnung: Leistungsstand je Position (Pauschale in %), Rechnung als PDF – im Bauportal Rechnung mit Mengen laut Firma und To-do
await g.getByLabel('Rechnungsnummer').fill('AR-1'); await g.getByLabel('Rechnungsdatum').fill('2026-12-07');
await g.getByLabel('Menge bisher 01.0010').fill('60'); await g.getByLabel('Anteil in % 01.0030').fill('50');
ok(/2\.274,00 €/.test(await g.locator('.rsumme').innerText()), 'Leistungsstand rechnet mit (60 × 25,40 + 50 % von 1.500)');
// „1.500“ sind anderthalb Tausend, auch ohne Komma – die Seite rechnet wie der Server (28.12.2026: sie las 1,5)
await g.getByLabel('Menge bisher 01.0010').fill('1.500'); ok(/38\.850,00 €/.test(await g.locator('.rsumme').innerText()), 'Punkt als Tausender: 1.500 × 25,40 + 750 – ' + await g.locator('.rsumme').innerText());
await g.getByLabel('Menge bisher 01.0010').fill('60');
await g.setInputFiles('input[aria-label="Rechnung, Aufmaß und Fotos"]', [{ name: 'AR-1.pdf', mimeType: 'application/pdf', buffer: pdf }, { name: 'Aufmass.png', mimeType: 'image/png', buffer: bild }]);
await g.getByRole('button', { name: 'Rechnung einreichen' }).click();
ok(/Rechnung ist eingereicht/.test(await text()), 'Rechnung eingereicht');
{ const o = await S(), re = o.rechnung.find((x) => x.werte.nummer === 'AR-1' && x.werte.lv === lv);
  ok(!!re && re.werte.art === 'abschlag' && re.werte.betrag === 2274 && re.werte.status === 'offen' && re.werte.firma === firma, 'Bauportal: Abschlagsrechnung angelegt (offen, 2.274 €)');
  const mg = o.rechnungsmenge.filter((x) => x.werte.rechnung === re?.id);
  ok(mg.length === 2 && mg.some((x) => x.werte.position === pos.n && x.werte.menge === 60) && mg.some((x) => x.werte.position === pos.p && x.werte.menge === 0.5), 'Bauportal: Mengen laut Firma an der Rechnung');
  ok(o.aufgabe.some((x) => /Abschlagsrechnung AR-1 von .* prüfen/.test(String(x.werte.titel))), 'Bauportal: To-do „Rechnung prüfen“');
  // die Dateien legt das Bauportal beim Verarbeiten des Eingangs ab – kurz darauf warten statt sofort zu zählen
  let n = 0; for (let i = 0; i < 20 && n < 2; i++) { n = (await S()).dokument.filter((x) => x.werte.bezug === re?.id && x.werte.bezug_objekt === 'rechnung').length; if (n < 2) await g.waitForTimeout(250); }
  ok(n === 2, `Bauportal: Rechnung und Aufmaß hängen an der Rechnung (${n})`); }
await g.reload();
ok(/Bisher eingereicht[\s\S]*AR-1/.test(await text()) && await g.getByLabel('Menge bisher 01.0010').inputValue() === '60', 'nächste Rechnung setzt auf dem letzten Stand auf');
// zweite Rechnung mit dem Aufmaß als GAEB X31 (10.12.2026): die Menge der Datei gilt vor dem Formular, die Datei hängt an der Rechnung
{ const x31 = Buffer.from('<?xml version="1.0" encoding="UTF-8"?><GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA31/3.2"><QtyDeterm><DP>31</DP><BoQ><BoQBody>'
    + '<BoQCtgy RNoPart="01"><BoQBody><Itemlist><Item RNoPart="0010"><QtyDeterm><Qty>75</Qty><QDetermItem><QTakeoff Row="x"/></QDetermItem></QtyDeterm></Item></Itemlist></BoQBody></BoQCtgy></BoQBody></BoQ></QtyDeterm></GAEB>');
  await g.getByLabel('Rechnungsnummer').fill('AR-2'); await g.getByLabel('Rechnungsdatum').fill('2026-12-10');
  await g.setInputFiles('input[aria-label="Rechnung, Aufmaß und Fotos"]', [{ name: 'Aufmass.x31', mimeType: 'application/xml', buffer: x31 }]);
  await g.getByRole('button', { name: 'Rechnung einreichen' }).click();
  ok(/Rechnung ist eingereicht/.test(await text()), 'Rechnung mit GAEB X31 eingereicht');
  const o = await S(), re = o.rechnung.find((x) => x.werte.nummer === 'AR-2' && x.werte.lv === lv);
  ok(o.rechnungsmenge.some((x) => x.werte.rechnung === re?.id && x.werte.position === pos.n && x.werte.menge === 75), 'Bauportal: Menge 75 aus der GAEB-Datei der Firma');
  let n = 0; for (let i = 0; i < 20 && !n; i++) { n = (await S()).dokument.filter((x) => x.werte.bezug === re?.id && /x31$/i.test(String(x.werte.name))).length; if (!n) await g.waitForTimeout(250); }
  ok(n === 1, 'Bauportal: die X31 hängt an der Rechnung'); }
// Nachtrag: Positionen mit Preis und Anlage – im Bauportal Nachtrag N1 „Angebot liegt vor“ mit Positionen und To-do
await g.locator('.nachtrag').getByRole('button', { name: 'Nachtrag einreichen' }).click();
ok(await g.locator('.nachtrag input[name=name]:invalid').count() === 1, 'Nachtrag ohne Bezeichnung: nicht abgeschickt');
await g.locator('.nachtrag').getByLabel('Bezeichnung').fill('Schneefanggitter'); await g.locator('.nachtrag').getByLabel('Begründung').fill('Auflage der Stadt');
await g.getByLabel('Kurztext Position 1').fill('Schneefanggitter liefern und montieren'); await g.getByLabel('Langtext Position 1').fill('verzinkt, 2-reihig');
await g.getByLabel('Menge Position 1').fill('24'); await g.getByLabel('Einheit Position 1').fill('m'); await g.getByLabel('EP Position 1').fill('38,50');
await g.setInputFiles('input[aria-label="Anlagen zum Nachtrag"]', [{ name: 'Kalkulation.pdf', mimeType: 'application/pdf', buffer: pdf }]);
await g.locator('.nachtrag').getByRole('button', { name: 'Nachtrag einreichen' }).click();
ok(/Nachtrag ist eingereicht/.test(await text()) && /Schneefanggitter/.test(await g.locator('.nachtrag').innerText()), 'Nachtrag eingereicht und gelistet');
{ const o = await S(), n = o.nachtrag.find((x) => x.werte.lv === lv && x.werte.name === 'Schneefanggitter');
  ok(!!n && n.werte.nummer === 'N1' && n.werte.stand === 'angeboten' && n.werte.angeboten_betrag === 924 && n.werte.grund === 'zusaetzlich', 'Bauportal: Nachtrag N1, Angebot liegt vor, 924 €');
  ok(o.lv_position.some((x) => x.werte.nachtrag === n?.id && x.werte.ep === 38.5 && x.werte.menge === 24 && /verzinkt/.test(String(x.werte.langtext))), 'Bauportal: Position des Nachtrags mit EP der Firma');
  ok(o.aufgabe.some((x) => /Nachtrag N1 „Schneefanggitter“ .* prüfen/.test(String(x.werte.titel))), 'Bauportal: To-do „Nachtrag prüfen“');
  ok(o.dokument.some((x) => x.werte.bezug === n?.id && x.werte.bezug_objekt === 'nachtrag'), 'Bauportal: Anlage am Nachtrag'); }

// Verlängerung: die erste eine Woche automatisch, die zweite geht an den Bauleiter
const lv2 = crypto.randomUUID(), ang2 = crypto.randomUUID(), fid2 = crypto.randomUUID(), s2 = crypto.randomUUID().replace(/-/g, '');
await bef('lv', 'anlegen', lv2, { projekt: p.id, name: 'Rohbau', online_angebot: true, vergabeart: 'Öffentliche Ausschreibung', eroeffnung: '2099-02-01', abgabe: '2099-01-29' });
const p2 = crypto.randomUUID(); await bef('lv_position', 'anlegen', p2, { projekt: p.id, lv: lv2, reihe: 1, oz: '01', art: 'normal', kurztext: 'Mauerwerk', menge: 50, einheit: 'm2' });
await bef('angebot', 'anlegen', ang2, { projekt: p.id, lv: lv2, bieter: firma });
await bef('freigabe', 'anlegen', fid2, { projekt: p.id, name: 'Dach Meier GmbH', kontakt: firma, inhalt: 'angebot', ziel: ang2, gueltig_bis: '2099-01-29', zurueckgezogen: false, schluessel: s2, erstellt: new Date().toISOString() });
await g.goto(`${B}/partner/${s2}`);
await g.getByLabel(/^Passwort/).fill('rohbau-passwort'); await g.getByLabel('Noch einmal').fill('rohbau-passwort'); await g.getByRole('button', { name: 'Festlegen' }).click();   // eigener Link, eigenes Passwort
await g.getByRole('button', { name: 'Um Verlängerung bitten' }).click();
ok(/Verlängerung ist angekommen/.test(await text()) && /Abgabe bis 05\.02\.2099/.test(await text()), 'erste Verlängerung: eine Woche automatisch');
await g.getByRole('button', { name: 'Um Verlängerung bitten' }).click();
ok((await S()).aufgabe.some((x) => /bittet um weitere Verlängerung/.test(String(x.werte.titel ?? ''))) && /Abgabe bis 05\.02\.2099/.test(await text()), 'zweite Verlängerung: To-do für den Bauleiter, Frist bleibt');

// Bieterfragen auf der Angebotsseite (09.12.2026): mit Absender und Datum in die Bieterfragen des LV, ein gesammeltes To-do je LV
ok(await g.getByLabel('Ihre Frage').count() === 1, 'Feld für Bieterfragen bis zur Abgabe');
await g.getByLabel('Ihre Frage').fill('Ist das Mauerwerk mit Kalksandstein gemeint?'); await g.getByRole('button', { name: 'Frage stellen' }).click();
ok(/Frage ist beim Büro angekommen/.test(await text()) && /Kalksandstein gemeint/.test(await text()), 'Frage gestellt, steht auf der Seite');
await g.waitForTimeout(300);
ok(/#fragen$/.test(g.url()) && await g.evaluate(() => scrollY) > 200 && /Frage ist beim Büro angekommen/.test(await g.locator('#fragen').innerText()), `nach „Frage stellen“ bei den Fragen geblieben, Meldung dort (scrollY ${await g.evaluate(() => Math.round(scrollY))})`);
await g.getByLabel('Ihre Frage').fill('Gibt es Pläne zum Rohbau?'); await g.getByRole('button', { name: 'Frage stellen' }).click();
{ const o = await S(), fr = o.bieterfrage.filter((x) => !x.geloescht && x.werte.lv === lv2);
  ok(fr.length === 2 && fr.every((x) => x.werte.angebot === ang2 && x.werte.eingang === new Date().toLocaleDateString('sv', { timeZone: 'Europe/Berlin' })), 'Bauportal: zwei Bieterfragen mit Absender und Eingang');
  const td = o.aufgabe.filter((x) => !x.geloescht && /Bieterfragen zu .*Rohbau beantworten/.test(String(x.werte.titel)));
  ok(td.length === 1 && /Kalksandstein/.test(td[0].werte.notiz) && /Pläne zum Rohbau/.test(td[0].werte.notiz), 'Bauportal: ein To-do sammelt beide Fragen'); }

// öffentliche Ausschreibung: das Büro sieht den Preis erst ab der Eröffnung
await g.getByLabel('Einheitspreis 01').fill('88'); await g.getByRole('button', { name: /Jetzt bin ich fertig/ }).click();
ok(/ist abgegeben/.test(await text()), 'öffentlich: abgegeben');
ok(!(await S()).angebot_preis.some((x) => x.werte.angebot === ang2), 'öffentlich: vor der Eröffnung kein Preis im Bauportal');
ok(await g.getByLabel('Ihre Frage').count() === 0 && /Kalksandstein gemeint/.test(await text()), 'nach der Abgabe: keine neuen Fragen, die gestellten bleiben sichtbar');
await bef('lv', 'aendern', lv2, { eroeffnung: new Date().toISOString().slice(0, 10) });
await a.request.post(B + '/api/partner/abgleich', { data: {} });
ok((await S()).angebot_preis.some((x) => x.werte.angebot === ang2 && x.werte.ep === 88), 'öffentlich: ab der Eröffnung ist der Preis da');
// Bieteransicht fürs Büro (09.12.2026): die Seite des LV ohne Link, Eingaben gesperrt; ohne Anmeldung nicht
{ const r = await a.request.get(`${B}/api/bieteransicht/${lv}`); const t = await r.text();
  ok(r.status() === 200 && /Vorschau fürs Büro/.test(t) && /Dachziegel verlegen/.test(t) && /<fieldset disabled/.test(t), 'Bieteransicht: Seite des LV, gesperrt');
  ok(/class="zeichnen"/.test(t) && /x83/.test(t), 'Bieteransicht zeigt auch das Feld zum Unterschreiben und die GAEB-Datei (10.12.2026)');
  ok(/<svg[^>]*>[\s\S]*?<path/.test(t) && /Beispiel – bei der Bieter:in führt der QR-Code/.test(t), 'Bieteransicht zeigt den QR-Code (Beispiel) wie bei der Bieter:in (16.12.2026)');
  // Fehler 10.12.2026: die Knöpfe verwiesen auf „/partner/vorschau/…“ – der Download kam als „x83.htm, keine Datei“
  const hrefs = [...t.matchAll(/href="([^"]*\/(?:x83|quittung))"/g)].map((m) => m[1]);
  ok(hrefs.length >= 2 && hrefs.every((h) => h.startsWith(`/api/bieteransicht/${lv}/`)), 'Bieteransicht: Download-Knöpfe zeigen auf die Bieteransicht');
  const x = await a.request.get(B + hrefs.find((h) => h.endsWith('/x83')));
  ok(x.status() === 200 && /\.x83/i.test(x.headers()['content-disposition'] ?? '') && /<GAEB/.test(await x.text()), 'Bieteransicht: GAEB X83 lädt herunter');
  const q = await a.request.get(B + hrefs.find((h) => h.endsWith('/quittung')));
  ok(q.status() === 200 && (await q.body()).subarray(0, 5).toString() === '%PDF-', 'Bieteransicht: PDF-Quittung');
  const fremd = await (await br.newContext()).request.get(`${B}/api/bieteransicht/${lv}`, { maxRedirects: 0 }); ok(fremd.status() !== 200, 'Bieteransicht ohne Anmeldung: nicht'); }
// Zentraler Eingang (11.12.2026): was online eingereicht wurde, steht fürs Büro in einer Liste – je Person „gesehen“
{ const E = async () => (await (await a.request.get(`${B}/api/online/eingang?lv=${lv}`)).json()).eingaenge;
  let L = await E();
  ok(L.some((x) => x.art === 'angebot' && /Online-Angebot/.test(x.titel)) && L.filter((x) => x.art === 'angebot').length === 1 && L.every((x) => x.lv === lv && x.gesehen === false),
    'Eingang zum LV: das Online-Angebot einmal (nicht jeder Zwischenstand), ungesehen – ' + L.map((x) => x.titel).join(' · '));
  { const F = (await (await a.request.get(`${B}/api/online/eingang?lv=${lv2}`)).json()).eingaenge.filter((x) => x.art === 'frage');
    ok(F.length === 2 && F.some((x) => /Kalksandstein/.test(x.text)), 'die Bieterfragen stehen beim anderen LV: ' + F.map((x) => x.text).join(' · ')); }
  await a.request.post(B + '/api/online/gesehen', { data: { ids: [L[0].id] } }); L = await E();
  ok(L[0].gesehen === true && L.slice(1).every((x) => !x.gesehen), '„gesehen“ gilt für die eine Nachricht');
  const fremd = await (await br.newContext()).request.get(`${B}/api/online/eingang?lv=${lv}`, { maxRedirects: 0 }); ok(fremd.status() !== 200, 'Eingang ohne Anmeldung: nicht'); }
// E5 (11.12.2026): Eingegangenes steht als Vorschlag in „Alles offen“, bis ich es gesehen habe; öffnen führt zum LV und hakt es ab
{ await a.goto(B + '/?app=post&ansicht=offen'); await a.locator('.alles-offen').waitFor(); await a.waitForTimeout(1200);
  const alleP = a.getByRole('radio', { name: 'Alle Projekte' }); if (await alleP.count()) { await alleP.click(); await a.waitForTimeout(800); }
  const v = a.locator('.alles-offen .ao-art.ao-eingegangen'); const n = await v.count();
  ok(n >= 2 && /Bieterfrage/.test(await a.locator('.alles-offen').innerText()), 'Alles offen: Eingegangenes als Vorschläge (' + n + ')');
  const E = async () => (await (await a.request.get(`${B}/api/online/eingang`)).json()).eingaenge.filter((x) => !x.gesehen).length; const vor = await E();
  await a.locator('.alles-offen .ao-titel', { hasText: 'Bieterfrage' }).first().dblclick(); await a.waitForTimeout(1200);
  ok(await E() === vor - 1 && /app=ava/.test(a.url()), 'Doppelklick: führt in die Ausschreibung und hakt die Nachricht für mich ab – ' + a.url().slice(-70)); }
// Verlauf als Chronik (11.12.2026): das Eingegangene steht dabei; ab Werk dieses Projekt, umschaltbar auf alle; „Neu …“ in der Leiste
{ await a.goto(B + '/?app=post&ansicht=verlauf'); const v = a.locator('.post-verlauf'); await v.waitFor(); await a.waitForTimeout(1200);
  const t = await v.innerText();
  ok(/Eingegangen: Bieterfrage/.test(t) && /Eingegangen: Angebot/.test(t), 'Verlauf: online Eingegangenes steht in der Chronik');
  { const L = a.getByRole('toolbar', { name: 'Menüleiste' }); ok(await L.getByRole('button', { name: /^Neu/ }).count() >= 1, 'Verlauf: „Neu …“ in der Leiste – ' + (await L.getByRole('button').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label') || x.textContent).join('|'))).slice(0, 200)); }
  await v.getByRole('radio', { name: 'Eingegangen' }).click(); await a.waitForTimeout(300);
  const nur = await v.locator('tbody tr, .tab-zeile').count();
  await v.getByRole('radio', { name: 'Alle Projekte' }).click(); await a.waitForTimeout(1000);
  ok(/Projekt/.test(await v.innerText()) && await v.locator('tbody tr, .tab-zeile').count() >= nur, 'Alle Projekte: Spalte „Projekt“ kommt dazu'); 
  await v.getByRole('radio', { name: 'Alle Projekte' }).evaluate(() => 0); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
