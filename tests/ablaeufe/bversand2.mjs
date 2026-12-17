// Versand wie bisher je Firma aufklappbar: Ansprechperson (E-Mail, Anrede), Telefonnotizen, angerufen, zugesagt bis, einzeln senden,
// „n noch nicht angeschrieben“, Text für dieses LV merken; Nachverfolgen über alle Projekte mit Filter und „✉ erinnern“ – läuft nach ava.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
// fehlt etwas fürs Deckblatt, kommen vor dem Mail-Fenster erst die Angaben (16.12.2026) – hier gleich „Trotzdem versenden“
const ueberAngaben = async () => { await a.waitForTimeout(500); const f = a.getByRole('dialog', { name: 'Angaben fürs Deckblatt' });
  if (await f.count()) { await f.getByRole('button', { name: /^Fertig/ }).click(); await a.getByRole('dialog', { name: 'Mit fehlenden Angaben versenden?' }).getByRole('button', { name: 'Trotzdem versenden' }).click(); } };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name) && S.angebot.some((g) => !g.geloescht && g.werte.lv === x.id));   // nach ava.mjs gibt es mehrere Maler-LVs
const ang = S.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id);
const k0 = ang[0].werte.bieter;
await a.request.post(B + '/api/befehle', { data: { befehle: [
  ...ang.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'aendern', objektId: x.id, werte: { angeschrieben: null, eingang: null, beauftragt: false, rueckmeldung: 'offen' } })),
  ...ang.map((x, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: x.werte.bieter, werte: { email: `bieter${i}@beispiel.de` } })),
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'kontaktweg', art: 'anlegen', objektId: crypto.randomUUID(), werte: { kontakt: k0, art: 'person', anrede: 'Frau', wert: 'Petra Kalk', email: 'kalk@beispiel.de', bezeichnung: 'Kalkulation' } },
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { status: 'versendet', abgabe: '2026-12-10', rueckmeldung_bis: '2026-12-01' } }] } });
await a.waitForTimeout(800);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Malerarbeiten/ }).first().click(); await a.waitForTimeout(300);
ok(/noch nicht angeschrieben/.test(await a.locator('.vr-jetzt').innerText()), 'Hinweis „n noch nicht angeschrieben“');
const name0 = S.kontakt.find((x) => x.id === k0).werte.name;
const zeile = a.locator('table.versand tbody tr', { hasText: name0 }).first();
await zeile.locator('.vr-auf').click(); await a.waitForTimeout(200);
const det = a.locator('tr.vr-det').first();
await det.getByRole('button', { name: /Firma allgemein|Ansprechperson/ }).first().click(); await a.getByRole('option', { name: /Petra Kalk/ }).click(); await a.waitForTimeout(300);
S = await snap(); let an = S.angebot.find((x) => x.id === ang[0].id);
ok(an.werte.ansprechpartner === 'Petra Kalk' && an.werte.an_email === 'kalk@beispiel.de', 'Ansprechperson wählen: Name und ihre E-Mail');
ok(/kalk@beispiel\.de/.test(await zeile.innerText()), 'Zeile zeigt „An“');
{ const b = await a.locator('.ps-rollen').first().evaluate((e) => e.scrollWidth - e.clientWidth); ok(b <= 1, `Versand ohne waagerechtes Rollen (${b} px)`); await a.screenshot({ path: '/tmp/pruef/bversand2a.png' }); }
ok((await det.getByLabel('Anrede').getAttribute('placeholder')) === 'Sehr geehrte Frau Kalk,', 'Anrede aus der Ansprechperson');
await det.getByRole('textbox', { name: 'Telefonnotiz' }).fill('Rückruf zugesagt'); await det.getByRole('textbox', { name: 'Telefonnotiz' }).press('Enter'); await a.waitForTimeout(300);
await det.getByRole('button', { name: '📞 angerufen' }).click(); await a.waitForTimeout(300);
S = await snap(); const N = S.telefonnotiz.filter((x) => x.werte.angebot === ang[0].id && !x.geloescht);
ok(N.length === 2 && N.some((x) => x.werte.text === 'angerufen') && N.every((x) => x.werte.wer && /T\d\d:\d\d$/.test(x.werte.zeit)), `Telefonnotizen mit Zeit und Name (${N.length})`);
ok(/☎/.test(await zeile.innerText()), 'zuletzt: ☎');
// einzeln senden: Dialog nur für diese Firma, an die Ansprechperson, mit ihrer Anrede
ok(/✉ senden/.test(await zeile.innerText()) && (await zeile.evaluate((e) => e.getBoundingClientRect().height)) < 60, 'Zeile einzeilig, mit „✉ senden“');
await zeile.getByRole('button', { name: '✉ senden' }).click(); await ueberAngaben();
const d = a.getByRole('dialog').filter({ hasText: 'Angebotsanfrage' }).last(); await d.waitFor();
const dt = await d.innerText();
ok(/Sehr geehrte Frau Kalk,/.test(dt) && !/bieter1@/.test(dt), 'Einzeln senden: nur diese Firma, Anrede der Ansprechperson');
await d.getByLabel('Text', { exact: true }).fill((await d.getByLabel('Text', { exact: true }).inputValue()).replace('Mit freundlichen Grüßen', 'Wir freuen uns auf Ihr Angebot.\n\nMit freundlichen Grüßen'));
await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(800);
S = await snap();
const m = S.nachricht.filter((x) => !x.geloescht && x.werte.quelle === `angebot|${ang[0].id}`);
ok(m.length === 1 && m[0].werte.an === 'kalk@beispiel.de' && /^Sehr geehrte Frau Kalk,/.test(m[0].werte.text), 'Mail an die Ansprechperson');
ok(/✉ erneut/.test(await zeile.innerText()), 'nach dem Senden: „✉ erneut“');
await a.getByRole('button', { name: /Alle erneut senden/ }).click(); await ueberAngaben();
{ const d2 = a.getByRole('dialog').filter({ hasText: 'Angebotsanfrage' }).last(); await d2.waitFor();
  ok(await d2.locator('.mail-an input[type=checkbox]:checked').count() >= 2, 'Alle erneut senden: alle Bieter:innen angehakt');
  await d2.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300); const j = a.getByRole('button', { name: /Verwerfen|Ja/ }); if (await j.count()) await j.first().click(); }
const lv1 = S.lv.find((x) => x.id === lv.id);
ok(/Wir freuen uns/.test(lv1.werte.versand_texte || '') && /\{abgabe\}/.test(lv1.werte.versand_texte || ''), 'Text für dieses LV gemerkt (mit Platzhaltern)');
ok(S.angebot.find((x) => x.id === ang[0].id).werte.angeschrieben, 'angeschrieben am gesetzt');
// auch für ein anderes LV anfragen
const vorher = S.angebot.filter((x) => !x.geloescht && x.werte.bieter === k0).length;
await det.getByRole('button', { name: /Auch anfragen/ }).click(); await a.getByRole('option').first().click(); await a.waitForTimeout(400);
S = await snap(); ok(S.angebot.filter((x) => !x.geloescht && x.werte.bieter === k0).length === vorher + 1, 'Auch anfragen für ein weiteres LV');
// Stand „will abgeben“ → zugesagt bis
await zeile.getByRole('button', { name: /Rückmeldung/ }).first().click(); await a.getByRole('option', { name: 'will abgeben' }).click(); await a.waitForTimeout(300);
ok(await det.getByText('Abgabe zugesagt bis').count() === 1, 'will abgeben: „zugesagt bis“');
// Nachverfolgen: alle Projekte, LV-Zeile, erinnern nur diese Firma
await a.getByRole('tab', { name: 'Nachverfolgen' }).click(); await a.waitForTimeout(600);
ok(await a.getByRole('radio', { name: 'meine Projekte' }).count() === 0, 'kein Knopf „meine Projekte“ mehr – alle Projekte, eingegrenzt mit der Projektwahl (09.12.2026)');
// die Abgabefrist des Vorlaufs ist ein festes Datum – je nach Tag „laufend“ oder „Frist vorbei“; geprüft wird unter „alle“
await a.getByRole('radiogroup', { name: 'Stand' }).getByRole('radio', { name: /^alle/ }).click(); await a.waitForTimeout(300);
for (const k of await a.locator('.nv-projekt-kopf[aria-expanded="false"]').all()) { await k.click(); await a.waitForTimeout(200); }   // Projekte aufklappen
const nv = a.locator('.nv-lv', { hasText: 'Malerarbeiten' }).first();
ok(await nv.count() === 1 && /Rücklauf 0\//.test(await nv.innerText()), 'Nachverfolgen: LV-Zeile mit Rücklauf');
ok(/alle 1/.test(await a.locator('.nv-kopf').innerText()) && /(laufend|Frist vorbei) 1/.test(await a.locator('.nv-kopf').innerText()), 'Filter mit Anzahl');
await nv.getByRole('button', { name: '✉ erinnern' }).first().click();
const e = a.getByRole('dialog').filter({ hasText: 'erinnern' }).last(); await e.waitFor();
ok((await e.innerText()).includes(name0) && /Erinnerung/.test(await e.getByLabel('Betreff').inputValue()), 'erinnern: nur diese Firma');
await e.getByRole('button', { name: 'Abbrechen' }).click();
await a.locator('.nv-lv .ps-rollen').first().evaluate((e) => { e.scrollLeft = 0; }); await a.screenshot({ path: '/tmp/pruef/bversand2.png' });
const breit = await a.locator('.nv-lv .ps-rollen').first().evaluate((e) => e.scrollWidth - e.clientWidth); ok(breit <= 1, `Nachverfolgen ohne waagerechtes Rollen (${breit} px)`);
// Nachverfolgen (Fehler 09.12.2026): die LVs stehen direkt unter den Zahlen – die Zahlenzeile nahm die ganze Höhe und schob sie nach unten
{ const z = await a.locator('.nachverfolgen .vr-zahlen').boundingBox(), l = await a.locator('.nachverfolgen .nv-projekt').first().boundingBox();
  ok(!!z && !!l && l.y - (z.y + z.height) < 40 && z.height < 60, `LVs direkt unter den Zahlen (Zahlen ${Math.round(z.height)} px hoch, Abstand ${Math.round(l.y - z.y - z.height)} px)`); }
// nach Projekten (Mock): je Projekt ein Abschnitt, darin die LVs – Projekt und LV nicht mehr in jeder Zeile
{ const kopf = await a.locator('.nv-lv').first().locator('thead').innerText(); ok(!/Projekt · LV/.test(kopf) && await a.locator('.nv-projekt .nv-projekt-kopf').count() >= 1, 'je Projekt ein Abschnitt, ohne Spalte „Projekt · LV“: ' + kopf.replace(/\s+/g, ' ').slice(0, 120));
  await a.locator('.nv-projekt-kopf').first().click(); await a.waitForTimeout(200); ok(await a.locator('.nv-projekt').first().locator('.nv-lv').count() === 0, 'Projekt zugeklappt');
  await a.locator('.nv-projekt-kopf').first().click(); await a.waitForTimeout(200); }
await a.locator('.nv-kopf').getByRole('button', { name: /Projekt:/ }).click(); await a.waitForTimeout(200);
const po = a.getByRole('option'); ok(await po.count() >= 2, 'Projektwahl: alle und die Projekte mit verschickten LVs (' + await po.count() + ')');
await po.nth(1).click(); await a.waitForTimeout(300);
ok(await a.locator('.nv-lv').count() >= 1, 'ein Projekt gewählt: seine LVs');
await a.locator('.nv-kopf').getByRole('button', { name: 'Drucken …' }).click(); await a.waitForTimeout(200);
ok(await a.getByRole('menuitem', { name: /Letzter Stand/ }).count() === 1 && await a.getByRole('menuitem', { name: /Alle Anrufe/ }).count() === 1, 'Drucken: letzter Stand oder alle Anrufe');
await a.getByRole('menuitem', { name: /Letzter Stand/ }).click();
{ const d = a.getByRole('dialog', { name: /Druckvorschau/ }); await d.waitFor({ timeout: 15000 }); await a.waitForTimeout(800);
  // Papier steht als Schalter da (A4/A3, hoch/quer) – gewählt: A3 quer
  const an = async (n) => (await d.getByRole('radio', { name: n, exact: true }).getAttribute('aria-checked')) === 'true';
  ok(/Nachverfolgung – letzter Stand/.test(await d.innerText()) && await an('A3') && await an('quer'), 'Ausdruck: A3 quer, letzter Stand');
  await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
await a.locator('.nv-kopf input[type=search]').fill('gibtsnicht'); await a.waitForTimeout(200);
ok(/Nichts in dieser Auswahl/.test(await a.locator('.nachverfolgen').innerText()), 'Suche filtert');

// Spalten ziehen wie in Excel (08.12.2026): schmaler ziehen ändert nur diese Spalte – die anderen behalten ihre Breite, die Tabelle wird schmaler
{ await a.goto(B + '/?app=ava&ansicht=versand'); await a.locator('table.versand').first().waitFor(); await a.waitForTimeout(800);
  const w = () => a.evaluate(() => Object.fromEntries([...document.querySelector('table.versand').querySelectorAll('thead th[data-spalte]')].map((th) => [th.dataset.spalte, Math.round(th.getBoundingClientRect().width)])));
  const g = await a.locator('table.versand thead th[data-spalte=stand] .griff').first().boundingBox();
  await a.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await a.mouse.down(); await a.mouse.move(g.x + g.width / 2 - 1, g.y + 4); const v = await w();
  await a.mouse.move(g.x - 50, g.y + 4, { steps: 5 }); await a.mouse.up(); await a.waitForTimeout(300); const n = await w();
  ok(n.stand < v.stand - 30 && Object.keys(v).filter((k) => k !== 'stand').every((k) => Math.abs(n[k] - v[k]) <= 2), 'Spalte „Stand“ schmaler gezogen: nur sie ändert sich – ' + JSON.stringify(v) + ' → ' + JSON.stringify(n)); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
