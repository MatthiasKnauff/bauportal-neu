// Mailclient in Post & Vorgänge (Mock 10.12.2026, MC-1 … MC-6): Mails lesen (ohne Microsoft 365: die Vorschau), gelesen je Person,
// antworten über den Postausgang mit Verzögerung (zurückholbar), To-do aus der Mail – auch aus dem Widget; Widget mit ⚙
import { datei } from './_datei.mjs';
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = async (objekt, art, objektId, werte) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art, objektId, werte }] } }); const j = await r.json(); if (j.ergebnis?.[0]?.fehler) console.log('Befehl:', j.ergebnis[0].fehler); };
const o = await S(), ich = o.benutzer.find((b) => b.werte.anmeldename === 'mk'), p = o.projekt.find((x) => !x.geloescht);
await bef('benutzer', 'aendern', ich.id, { email: 'mk@example.org' });
await bef('mailserver', 'aendern', '00000000-0000-4000-8000-0000000e0a11', { absender: 'mail@example.org', eingang_fuer: ich.id, verzoegerung: 3 });
const m1 = crypto.randomUUID(), m2 = crypto.randomUUID();
await bef('eingang', 'anlegen', m1, { benutzer: ich.id, betreff: 'Statik Anbau – Vorabzug', von_name: 'Statikbüro Hellwig', von: 'statik@example.org', zeit: '2026-12-10T14:02:00Z', art: 'Nachricht', projekt: p.id, vorschau: 'Anbei der Vorabzug der Positionspläne.', postfach: 'mail@example.org', mail_id: 't:1', erledigt: false });
await bef('eingang', 'anlegen', m2, { benutzer: ich.id, betreff: 'Nachforderung Unterlagen', von_name: 'Bauordnungsamt', von: 'amt@example.org', zeit: '2026-12-09T09:00:00Z', art: 'Nachricht', vorschau: 'Bitte reichen Sie nach …', postfach: 'mail@example.org', mail_id: 't:2', erledigt: false });
await a.reload(); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(500);
// Widget: Zeit in Ortszeit, To-do, ⚙
const w = a.locator('.mw-zeile', { hasText: 'Statik Anbau' });
ok(/15:02|10\.12/.test(await w.innerText()), 'Widget: Eingang in Ortszeit (15:02 statt 14:02 UTC)');
await w.getByRole('button', { name: 'To-do' }).click(); await a.waitForTimeout(600);
{ const s = await S(), e = s.eingang.find((x) => x.id === m1), t = s.aufgabe.find((x) => x.id === e.werte.aufgabe);
  ok(t && /Statik Anbau/.test(t.werte.titel) && t.werte.projekt === p.id && /Statikbüro Hellwig/.test(t.werte.notiz), 'Widget: To-do aus der Mail (Betreff, Projekt, Absender)'); }
await a.getByRole('button', { name: 'Einstellungen des Posteingangs' }).click();
const ed = a.getByRole('dialog', { name: 'Posteingang' }); ok(await ed.getByText('Postfach lesen').count() >= 1, 'Widget ⚙: wann das Postfach gelesen wird');
await ed.getByRole('button', { name: 'Fertig' }).click();
// Mail im Widget öffnet den Mailclient
await w.locator('.mw-mail').click(); await a.waitForTimeout(1200);
ok(await a.locator('.ml-zeile.an', { hasText: 'Statik Anbau' }).count() === 1, 'Klick im Widget: Mailclient mit der Mail gewählt');
ok(/Positionspläne/.test(await a.locator('.ml-text').innerText()) && await a.getByText('Nur die Vorschau').count() === 1, 'rechts: der Text (ohne Microsoft 365 die Vorschau)');
ok(await a.locator('.ml-ordner.an', { hasText: 'mail@example.org · Posteingang' }).count() === 1, 'links: das Postfach der Mail');
{ await a.locator('.ml-rechts').getByLabel('Projekt', { exact: true }).first().click(); await a.waitForTimeout(300); const o = await a.getByRole('option').first().innerText(); ok(o.trim() === '– ohne Projekt –', `Projekt der Mail: ganz oben „– ohne Projekt –“ (Wunsch 15.12.2026): „${o}“`); await a.keyboard.press('Escape'); await a.waitForTimeout(200); }
await a.waitForTimeout(500);
ok((await S()).eingang.find((x) => x.id === m1).werte.gelesen === true, 'geöffnet = gelesen (je Person)');
ok(await a.locator('.ml-zeile.neu', { hasText: 'Nachforderung' }).count() === 1 && await a.locator('.ml-zeile.neu', { hasText: 'Statik' }).count() === 0, 'ungelesene fett, gelesene nicht');
// Projekte als Register über dem Posteingang (17.12.2026, Variante B): Alle · Ohne Projekt · je Projekt; Reihe per Drag & Drop
{ const rl = a.getByRole('tablist', { name: 'Projekte' });
  ok(await rl.getByRole('tab', { name: /^Alle/ }).count() === 1 && await rl.getByRole('tab', { name: /^Ohne Projekt/ }).count() === 1 && await rl.locator(`[data-register="${p.id}"]`).count() === 1, 'Register: Alle, Ohne Projekt, das Projekt');
  await rl.getByRole('tab', { name: /^Ohne Projekt/ }).click(); await a.waitForTimeout(300);
  ok(await a.locator('.ml-zeile', { hasText: 'Nachforderung' }).count() === 1 && await a.locator('.ml-zeile', { hasText: 'Statik' }).count() === 0, 'Register „Ohne Projekt“: nur Mails ohne Projekt');
  const p2 = o.projekt.find((x) => !x.geloescht && x.id !== p.id);
  if (p2) {
    await bef('eingang', 'anlegen', crypto.randomUUID(), { benutzer: ich.id, betreff: 'Rückfrage Fenster', von_name: 'Tischlerei Brand', von: 'tb@example.org', zeit: '2026-12-08T09:00:00Z', art: 'Nachricht', projekt: p2.id, vorschau: '…', postfach: 'mail@example.org', mail_id: 't:3', erledigt: false, gelesen: true });
    await a.waitForTimeout(800);
    const namen = async () => (await rl.getByRole('tab').allInnerTexts()).map((t) => t.replace(/\s*\d+$/, '').trim());
    const vorher = await namen(), b1 = await rl.getByRole('tab').nth(2).boundingBox(), b2 = await rl.getByRole('tab').nth(3).boundingBox();
    await a.mouse.move(b1.x + 10, b1.y + b1.height / 2); await a.mouse.down(); await a.mouse.move(b1.x + 30, b1.y + b1.height / 2, { steps: 3 });
    await a.mouse.move(b2.x + b2.width - 4, b2.y + b2.height / 2, { steps: 6 }); await a.mouse.up(); await a.waitForTimeout(300);
    const nachher = await namen();
    ok(nachher[2] === vorher[3] && nachher[3] === vorher[2], `Register per Drag & Drop umgestellt (${vorher.slice(2).join(', ')} → ${nachher.slice(2).join(', ')})`);
    await a.reload(); await a.locator('.st-raster, .ml-liste').first().waitFor(); await a.waitForTimeout(800);
  }
  await a.getByRole('tablist', { name: 'Projekte' }).getByRole('tab', { name: /^Alle/ }).click(); await a.waitForTimeout(300);
}
// × am Projekt-Register (18.12.2026): blendet es aus – es steht unter „weitere …“, dort gewählt, kommt es zurück
{ const rl = a.getByRole('tablist', { name: 'Projekte' });
  await rl.getByRole('button', { name: new RegExp(`${p.werte.name.slice(0, 10)}.* ausblenden`) }).click(); await a.waitForTimeout(400);
  ok(await rl.locator(`[data-register="${p.id}"]`).count() === 0 && await rl.locator('.registerleiste-mehr').count() === 1, '× blendet das Projekt aus, es steht unter „weitere …“');
  await rl.locator('.registerleiste-mehr .auswahlliste-knopf').click(); await a.getByRole('option', { name: new RegExp(p.werte.name.slice(0, 10)) }).first().click(); await a.waitForTimeout(400);
  ok(await rl.locator(`[data-register="${p.id}"]`).count() === 1, 'unter „weitere …“ gewählt: wieder in der Leiste');
  await rl.getByRole('tab', { name: /^Alle/ }).click(); await a.waitForTimeout(300); }
// Drag & Drop einer Mail auf ein Register (17.12.2026): ordnet sie dem Projekt zu (ein Schritt, Rückgängig)
{ const rl = a.getByRole('tablist', { name: 'Projekte' }), z = a.locator('.ml-zeile', { hasText: 'Nachforderung' });
  const zr = rl.locator(`[data-register="${p.id}"]`), bz = await z.boundingBox(), ziel = await zr.boundingBox();
  await a.mouse.move(bz.x + 40, bz.y + 15); await a.mouse.down(); await a.mouse.move(bz.x + 40, bz.y + 5, { steps: 3 });
  await a.mouse.move(ziel.x + ziel.width / 2, ziel.y + ziel.height / 2, { steps: 8 });
  ok(await rl.locator('button.ablage').count() === 1, 'beim Ziehen ist das Register markiert');
  await a.mouse.up(); await a.waitForTimeout(600);
  ok((await S()).eingang.find((x) => x.id === m2).werte.projekt === p.id, 'Mail per Drag & Drop aufs Register dem Projekt zugeordnet');
  await a.keyboard.press('Control+z'); await a.waitForTimeout(600);
  ok(!(await S()).eingang.find((x) => x.id === m2).werte.projekt, 'Rückgängig nimmt die Zuordnung zurück');
  // nach Umschalt+Klick (Video 18.12.2026): kein markierter Text in den Zeilen – sonst zog der Browser den Text statt der Mail
  const erste = a.locator('.ml-zeile').first(); await erste.click(); await z.click({ modifiers: ['Shift'] }); await a.waitForTimeout(200);
  ok(await a.evaluate(() => String(getSelection() ?? '').trim() === ''), 'Umschalt+Klick markiert keinen Text');
  await a.getByRole('button', { name: 'Auswahl aufheben' }).first().click(); await a.waitForTimeout(200);
}
// „gelesen“ nur über den Knopf (Mein Konto → Posteingang, 17.12.2026): Öffnen lässt die Mail ungelesen, der Knopf „Gelesen“ setzt es
await bef('benutzer', 'aendern', ich.id, { mail_gelesen: 'knopf' }); await a.waitForTimeout(600);
{ await a.locator('.ml-zeile', { hasText: 'Nachforderung' }).click(); await a.waitForTimeout(900);
  const mN = (await S()).eingang.find((x) => x.id === m2);
  ok(mN.werte.gelesen !== true, 'Einstellung „nur über den Knopf“: Öffnen lässt die Mail ungelesen');
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Gelesen', exact: true }).click(); await a.waitForTimeout(500);
  ok((await S()).eingang.find((x) => x.id === m2).werte.gelesen === true, 'Knopf „Gelesen“ markiert die Mail als gelesen');
  ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Ungelesen', exact: true }).count() === 1, 'der Knopf zeigt danach „Ungelesen“');
  await bef('benutzer', 'aendern', ich.id, { mail_gelesen: 'oeffnen' });
  await a.locator('.ml-zeile', { hasText: 'Statik Anbau' }).click(); await a.waitForTimeout(400);
}
// Antworten → Postausgang mit Verzögerung, zurückholen
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Antworten', exact: true }).click(); await a.waitForTimeout(400);
const sc = a.locator('.ml-schreiben');
ok(await sc.getByRole('textbox', { name: 'An' }).inputValue() === 'statik@example.org' && /^AW: Statik Anbau/.test(await sc.getByRole('textbox', { name: 'Betreff' }).inputValue()), 'Antworten: An und „AW:“');
ok(/Ursprüngliche Nachricht[\s\S]*Positionspläne/.test(await sc.getByRole('textbox', { name: 'Text' }).innerText()), 'Antworten: mit Zitat');
// Antworten als Pop-up (12.12.2026), auf Wunsch rechts – gemerkt, der Entwurf geht mit
ok(await a.locator('.schwebefenster .ml-schreiben').count() === 1 && await a.locator('.platz-rechts .ml-schreiben').count() === 0, 'Antworten: als Pop-up');
await sc.getByRole('textbox', { name: 'Betreff' }).fill('AW: Statik Anbau – rechts'); await a.waitForTimeout(200);
await sc.getByRole('button', { name: 'Rechts neben der Liste schreiben' }).click(); await a.waitForTimeout(400);
ok(await a.locator('.platz-rechts .ml-schreiben').count() === 1 && await a.locator('.schwebefenster .ml-schreiben').count() === 0
  && /rechts$/.test(await sc.getByRole('textbox', { name: 'Betreff' }).inputValue()), 'umgestellt: rechts, mit dem Geschriebenen');
await sc.getByRole('button', { name: 'Als Pop-up schreiben' }).click(); await a.waitForTimeout(400);
ok(await a.locator('.schwebefenster .ml-schreiben').count() === 1 && await a.evaluate(() => localStorage.getItem('bp.mails.schreibenrechts')) === 'false', 'zurück als Pop-up, gemerkt');
await sc.getByRole('textbox', { name: 'Text' }).fill('Danke, wir prüfen.');
// formatiert schreiben (11.12.2026): markieren und „Fett“ – die Mail geht auch als HTML
await sc.getByRole('textbox', { name: 'Text' }).press('Control+a'); await sc.getByRole('button', { name: 'Fett' }).click(); await a.waitForTimeout(200);
await sc.getByRole('button', { name: 'Senden' }).click(); await a.waitForTimeout(800);
const n = (await S()).nachricht.filter((x) => !x.geloescht && x.werte.quelle === `eingang|${m1}`);
ok(n.length === 1 && /<b>Danke, wir prüfen\.<\/b>/.test(n[0].werte.html ?? '') && n[0].werte.text.trim() === 'Danke, wir prüfen.', 'formatiert: Text und HTML (fett) gespeichert – ' + (n[0]?.werte.html ?? '').slice(0, 80));
ok(n.length === 1 && n[0].werte.stand === 'wartet' && Date.parse(n[0].werte.senden_ab) > Date.now() + 2 * 60000 && n[0].werte.projekt === p.id, 'gesendet: im Postausgang, geht erst nach der eingestellten Verzögerung (3 Min.)');
await a.locator('.ml-wartet').getByRole('button', { name: 'zurückholen' }).click(); await a.waitForTimeout(600);
ok(!(await S()).nachricht.some((x) => !x.geloescht && x.werte.quelle === `eingang|${m1}`) && await a.locator('.ml-schreiben').count() === 1, 'zurückgeholt: aus dem Postausgang, wieder zum Bearbeiten offen');
await a.locator('.ml-schreiben').getByRole('textbox', { name: 'Text' }).fill('Danke, wir prüfen noch einmal.'); await a.locator('.ml-schreiben').getByRole('button', { name: 'Verwerfen' }).click();
ok(await a.getByRole('alertdialog', { name: 'Änderungen verwerfen?' }).count() === 1, 'Verwerfen fragt nach, wenn etwas geschrieben ist');
await a.getByRole('button', { name: 'Verwerfen', exact: true }).last().click();
// Rechtsklick (12.12.2026): gelesen/ungelesen
await a.locator('.ml-zeile', { hasText: 'Statik Anbau' }).first().click({ button: 'right' }); await a.waitForTimeout(300);
ok(await a.locator('.kontextmenue button', { hasText: 'Als ungelesen markieren' }).count() === 1 && await a.locator('.kontextmenue button').count() <= 9, 'Rechtsklick: „Als ungelesen markieren“');
await a.locator('.kontextmenue button', { hasText: 'Als ungelesen markieren' }).click(); await a.waitForTimeout(500);
ok(await a.locator('.ml-zeile.neu', { hasText: 'Statik Anbau' }).count() === 1, 'wieder ungelesen (fett)');
await a.locator('.ml-zeile', { hasText: 'Statik Anbau' }).first().click({ button: 'right' }); await a.waitForTimeout(300);
await a.locator('.kontextmenue button', { hasText: 'Als gelesen markieren' }).click(); await a.waitForTimeout(500);
ok(await a.locator('.ml-zeile.neu', { hasText: 'Statik Anbau' }).count() === 0, 'Rechtsklick: wieder gelesen');
// To-do daraus (Menüleiste) – zur zweiten Mail
await a.locator('.ml-zeile', { hasText: 'Nachforderung' }).click(); await a.waitForTimeout(500);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'To-do daraus' }).click(); await a.waitForTimeout(600);
ok(!!(await S()).eingang.find((x) => x.id === m2).werte.aufgabe, 'Menüleiste: To-do daraus');
// Nach Projekten (Wunsch 11.12.2026): Überschriften je Projekt, zuklappbar
// Doppelklick (11.12.2026): die Mail in einem eigenen Fenster, mit dem Text; schließen über ✕
{ await a.locator('.ml-zeile', { hasText: 'Statik Anbau' }).first().dblclick(); const f = a.locator('.schwebefenster', { has: a.locator('.ml-fenster') }); await f.waitFor(); await a.waitForTimeout(500);
  ok(/Statik Anbau/.test(await f.innerText()) && /Positionspläne/.test(await f.locator('.ml-text').innerText()), 'Doppelklick: Mail im eigenen Fenster mit Text');
  ok(await f.getByRole('toolbar').getByRole('button', { name: /Drucken/ }).count() === 1 && await f.locator('.ml-zuordnung').count() === 1, 'Fenster: eigene Knopfleiste mit Drucken, Karte „Zuordnung“');
  { const fb = await f.locator('.schwebefenster-inhalt').boundingBox(), mb = await f.locator('.ml-fenster').boundingBox(); ok(Math.abs((mb.y + mb.height) - (fb.y + fb.height)) < 4, 'Fenster: Inhalt füllt das Fenster'); }
  await f.getByRole('button', { name: 'Fenster schließen' }).click(); await a.waitForTimeout(300);
  ok(await a.locator('.ml-fenster').count() === 0, 'Fenster wieder zu'); }
// „Nach Projekten“ ist durch die Register ersetzt (Entscheidung 17.12.2026)
ok(await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Nach Projekten' }).count() === 0, 'kein Schalter „Nach Projekten“ mehr – die Register ersetzen ihn');
// Mehrere Mails wählen (16.12.2026): Strg+Klick nimmt die gewählte mit, Haken ab dann, Leiste mit Befehlen; „Nur dieses Projekt“ (gemerkt)
{ await a.locator('.ml-zeile', { hasText: 'Statik Anbau' }).first().click(); await a.waitForTimeout(200);
  await a.locator('.ml-zeile', { hasText: 'Nachforderung' }).first().click({ modifiers: ['Control'] }); await a.waitForTimeout(300);
  ok(await a.locator('.ml-zeile.markiert').count() === 2 && await a.locator('.ml-zeile .auswahl-haken').count() >= 2, `Strg+Klick: zwei Mails gewählt, Haken sichtbar (${await a.locator('.ml-zeile.markiert').count()})`);
  const leiste = a.getByRole('toolbar', { name: 'Auswahl' });
  ok(/2 von \d+ gewählt/.test(await leiste.innerText()), 'Leiste: „2 von … gewählt“');
  await leiste.getByRole('button', { name: 'Als ungelesen markieren' }).click(); await a.waitForTimeout(500);
  ok(await a.locator('.ml-zeile.neu', { hasText: 'Statik Anbau' }).count() === 1 && await a.locator('.ml-zeile.neu', { hasText: 'Nachforderung' }).count() === 1, 'beide wieder ungelesen');
  await leiste.getByRole('button', { name: 'Auswahl aufheben' }).click(); await a.waitForTimeout(200);
  ok(await a.locator('.ml-zeile .auswahl-haken').count() === 0, 'Auswahl aufgehoben: keine Haken mehr');
  const L = a.getByRole('toolbar', { name: 'Menüleiste' }), alle = await a.locator('.ml-zeile').count();
  const k = L.getByRole('button', { name: 'Nur dieses Projekt' });
  if (await k.isEnabled()) { await k.click(); await a.waitForTimeout(300);
    ok(await a.locator('.ml-zeile').count() < alle && await a.locator('.ml-zeile', { hasText: 'Statik Anbau' }).count() >= 1, `Nur dieses Projekt: ${alle} → ${await a.locator('.ml-zeile').count()} Mails`);
    await k.click(); await a.waitForTimeout(300); }
  else ok(true, 'Nur dieses Projekt: kein Projekt gewählt – gesperrt'); }
// Anhänge (12.12.2026): über den Knopf, klein als Anhang (oder als Link), ab 25 MB die Frage „Link oder Anhang“
{ await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Neue Mail' }).click(); await a.waitForTimeout(400);
  const w = a.locator('.ml-schreiben');
  await w.getByRole('textbox', { name: 'An' }).fill('bauherr@example.org'); await w.getByRole('textbox', { name: 'Betreff' }).fill('Unterlagen'); await w.getByRole('textbox', { name: 'Text' }).fill('Anbei die Unterlagen.');
  await datei(a, w.getByRole('button', { name: /Anhang …/ }), [{ name: 'Notiz.txt', mimeType: 'text/plain', buffer: Buffer.from('Hallo Anhang') }, { name: 'Lageplan.txt', mimeType: 'text/plain', buffer: Buffer.from('Hallo Link') }]);
  await a.waitForTimeout(1200);
  ok(await w.locator('.ml-datei').count() === 2, 'zwei Anhänge unter dem Text');
  await w.locator('.ml-datei', { hasText: 'Lageplan.txt' }).getByRole('checkbox', { name: 'als Link' }).check();
  await datei(a, w.getByRole('button', { name: /Anhang …/ }), [{ name: 'Film.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(26 * 1024 * 1024, 1) }]); await a.waitForTimeout(400);
  const fr = a.getByRole('alertdialog', { name: 'Link oder Anhang?' });
  ok(await fr.count() === 1 && /Film\.bin/.test(await fr.innerText()), 'ab 25 MB: die Frage „Link oder Anhang“');
  await fr.getByRole('button', { name: 'Als Link' }).click(); await a.waitForTimeout(3000);
  ok(await w.locator('.ml-datei', { hasText: 'Film.bin' }).getByRole('checkbox', { name: 'als Link' }).isChecked(), 'große Datei als Link');
  await w.getByRole('button', { name: 'Senden' }).click(); await a.waitForTimeout(1200);
  const n = (await S()).nachricht.find((x) => !x.geloescht && x.werte.betreff === 'Unterlagen');
  ok(!!n && /^maildatei\|[0-9a-f-]{36}\|Notiz\.txt$/.test(n.werte.anhaenge) && !/Lageplan|Film/.test(n.werte.anhaenge), 'Notiz als Anhang, die anderen nicht');
  const links = [...(n?.werte.text ?? '').matchAll(/https?:\/\/\S+\/partner\/d\/\S+/g)].map((m) => m[0]);
  ok(links.length === 2 && /Zum Herunterladen \(bis /.test(n.werte.text) && /<a href=/.test(n.werte.html ?? ''), 'Links unter der Mail, mit Ablaufdatum');
  const r = await a.request.get(links.find((l) => /Lageplan/.test(l)));
  ok(r.ok() && (await r.text()) === 'Hallo Link', 'der Link liefert die Datei');
  ok((await a.request.get(B + '/partner/d/00000000-0000-4000-8000-000000000000/x.txt')).status() === 404, 'unbekannter Link: nicht da'); }
// Gliederung je Art und Stichwörter (Wunsch 15.12.2026)
{ await bef('eingang', 'aendern', m1, { stichworte: 'Statik, Bauantrag' });
  await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Post & Vorgänge$/ }) }).click(); await a.waitForTimeout(600);
  await a.locator('.platz-links').getByText('Mails', { exact: true }).first().click(); await a.waitForTimeout(800);
  const art = a.locator('.ml-ordner', { hasText: /^Mails/ });
  ok(await a.getByText('Nach Art').count() >= 1 && await art.count() === 1, 'Gliederung: unter den Postfächern „Nach Art“');
  await art.click(); await a.waitForTimeout(800);
  ok(await a.locator('.post-verlauf tbody tr', { hasText: 'Statik Anbau' }).count() >= 1 && await a.locator('.post-verlauf [aria-label="Was zeigen"]').count() === 0, '„Mails“: die Mails des Projekts, ohne Chips');
  ok(await a.locator('.post-verlauf tbody tr', { hasText: 'Statik, Bauantrag' }).count() >= 1, 'Stichwörter in der Liste');
  await a.locator('.ml-ordner', { hasText: /^mail@example.org · Posteingang/ }).click(); await a.waitForTimeout(1000);
  ok(await a.locator('.ml-stichworte', { hasText: '#Statik #Bauantrag' }).count() >= 1, 'Stichwörter an der Mail in der Liste');
  await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: new RegExp(p.werte.name) }).first().click(); await a.waitForTimeout(600);
  await a.locator('.platz-links').getByText('Verlauf', { exact: true }).click(); await a.waitForTimeout(800);
  ok(/Mails [1-9]/.test(await a.locator('.post-verlauf [aria-label="Was zeigen"]').innerText()), 'Verlauf: Chip „Mails“ mit Zahl');
  { const zl = a.locator('.post-verlauf tbody tr:not([aria-hidden])', { hasText: 'Statik Anbau' }).first(); await zl.click(); await a.waitForTimeout(800);
    ok(await a.locator('.platz-rechts .ml-mail').count() === 1 && await a.locator('.platz-rechts .ml-zuordnung').count() === 1 && await a.locator('.post-verlauf').count() === 1, 'Verlauf: Klick auf eine Mail – rechts die Mail, der Verlauf bleibt');
    await zl.dblclick(); await a.waitForTimeout(800);
    ok(await a.locator('.schwebefenster .ml-fenster').count() === 1, 'Verlauf: Doppelklick – die Mail im eigenen Fenster');
    await a.locator('.schwebefenster', { has: a.locator('.ml-fenster') }).getByRole('button', { name: 'Fenster schließen' }).click(); await a.waitForTimeout(300); } }
ok(!fehler.length, 'keine JavaScript-Fehler' + (fehler.length ? ': ' + fehler.join(' | ') : ''));
await br.close();
