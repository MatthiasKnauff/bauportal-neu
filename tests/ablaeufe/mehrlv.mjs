// Mehrere LVs auf einmal (wie bisher): Häkchen an zwei LVs → Firma × LV, eine Mail je Firma mit allen ihren LVs; ＋ fragt eine Firma auch für ein LV an.
// Dazu: Kachel „Nachverfolgen“ auf der Startseite, „Kopie an mich“ an die eigene Adresse, sonst ans Büro – läuft nach ava.mjs
import { chromium } from 'playwright';
import { deckblattFuellen } from './deckblatt.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
ok(await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Nachverfolgen$/ }) }).count() === 1, 'Kachel „Nachverfolgen“ auf der Startseite');
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const l1 = S.lv.find((x) => !x.geloescht && S.angebot.some((g) => !g.geloescht && g.werte.lv === x.id));
const l2 = S.lv.find((x) => !x.geloescht && x.id !== l1.id && x.werte.projekt === l1.werte.projekt && !x.werte.archiviert);
ok(!!l2, 'zweites LV im Projekt');
const b1 = S.angebot.filter((x) => !x.geloescht && x.werte.lv === l1.id), beide = b1[0].werte.bieter;
const nurZwei = S.kontakt.find((x) => !x.geloescht && x.werte.art === 'firma' && !b1.some((y) => y.werte.bieter === x.id))?.id;
await a.request.post(B + '/api/befehle', { data: { befehle: [beide, nurZwei].map((k) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: l2.werte.projekt, lv: l2.id, bieter: k } })) } });
S = await snap(); const b2 = S.angebot.filter((x) => !x.geloescht && x.werte.lv === l2.id);
await a.request.post(B + '/api/befehle', { data: { befehle: [
  ...[...b1, ...b2].map((x) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'aendern', objektId: x.id, werte: { angeschrieben: null, rueckmeldung: 'offen' } })),
  ...[...new Set([...b1, ...b2].map((x) => x.werte.bieter))].map((k, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: k, werte: { email: `firma${i}@beispiel.de` } })),
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'aendern', objektId: l1.id, werte: { abgabe: '2026-12-10', rueckmeldung_bis: '2026-12-01' } },
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'aendern', objektId: l2.id, werte: { abgabe: '2026-12-14', rueckmeldung_bis: '2026-12-01' } }] } });
await a.waitForTimeout(800);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
const name = (l) => [l.werte.nummer, l.werte.name].filter(Boolean).join(' ');
await a.locator('.vr-lvwahl .auswahlliste-knopf').click();   // LV-Auswahl oben als Dropdown, vorne Häkchen zum Mitverschicken
ok(await a.locator('.auswahlliste-haken:checked').count() === 1, 'das offene LV ist von Anfang an angehakt (16.12.2026)');
await a.getByRole('checkbox', { name: new RegExp(`^${name(l1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*mitverschicken`) }).check();
await a.getByRole('checkbox', { name: new RegExp(`^${name(l2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*mitverschicken`) }).check();
ok(await a.locator('.auswahlliste-fenster').count() === 1, 'Häkchen lassen das Dropdown offen');
await a.keyboard.press('Escape'); await a.waitForTimeout(400);
{ const l = await a.locator('.vr-lvwahl').boundingBox(); ok(!!l && l.x < 500, 'LV-Auswahl oben links im Kopf'); }
ok(await a.locator('.vm').count() === 1 && /\(2 LVs\)/.test(await a.locator('.vm .vr-jetzt').innerText()) && await a.locator('.vm .vm-kopf').count() === 0, 'zwei Häkchen: gemeinsamer Versand (ohne Kasten oben, 18.12.2026)');
ok(await a.locator('.vm .vr-lvkopf .vr-termine').count() === 2, 'je LV Abgabe und Rückmeldung neben dem LV (Wunsch 15.12.2026)');
{ const w = await a.locator('.vm .ps-rollen, .vm table').first().evaluate((e) => (e.closest('[class*=rollen]') ?? e.parentElement).scrollWidth - (e.closest('[class*=rollen]') ?? e.parentElement).clientWidth); ok(w <= 1, `ohne waagerechtes Rollen (${w} px)`); }
await a.screenshot({ path: '/tmp/pruef/mehrlv.png' });
const kName = S.kontakt.find((x) => x.id === beide).werte.name;
// Haken je LV (18.12.2026): eine Firma, die nur in LV 2 steht, auch für LV 1 anfragen – und wieder abhaken; die Firma bleibt in der Liste
if (nurZwei) {
  const fn = S.kontakt.find((x) => x.id === nurZwei).werte.name, zeile = a.locator('.vm tbody tr', { hasText: fn }).first();
  const lv = (l) => zeile.getByRole('checkbox', { name: new RegExp(`${l.werte.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) });
  ok(!(await lv(l1).isChecked()) && await lv(l2).isChecked(), 'normale Haken je LV: in LV 2 angehakt, in LV 1 nicht');
  await lv(l1).click(); await a.waitForTimeout(400);
  S = await snap(); ok(S.angebot.some((x) => !x.geloescht && x.werte.lv === l1.id && x.werte.bieter === nurZwei) && await lv(l1).isChecked(), 'Haken an: auch für LV 1 angefragt');
  await lv(l1).click(); await lv(l2).click(); await a.waitForTimeout(500);
  S = await snap(); ok(!S.angebot.some((x) => !x.geloescht && [l1.id, l2.id].includes(x.werte.lv) && x.werte.bieter === nurZwei), 'beide Haken weg: in keinem LV mehr');
  ok(await a.locator('.vm tbody tr', { hasText: fn }).count() === 1 && !(await lv(l1).isChecked()) && !(await lv(l2).isChecked()), 'ohne Haken bleibt die Firma in der Liste');
  await lv(l2).click(); await a.waitForTimeout(400);
  S = await snap(); ok(S.angebot.some((x) => !x.geloescht && x.werte.lv === l2.id && x.werte.bieter === nurZwei), 'wieder angehakt: zurück in LV 2');
  // Mülleimer vorne: erst er nimmt die Firma aus der Liste – Rückgängig holt sie zurück
  await zeile.getByRole('button', { name: `${fn} aus der Bieterliste nehmen` }).click(); await a.waitForTimeout(500);
  ok(await a.locator('.vm tbody tr', { hasText: fn }).count() === 0, 'Mülleimer: die Firma ist aus der Liste');
  await a.keyboard.press('Control+z'); await a.waitForTimeout(500);
  ok(await a.locator('.vm tbody tr', { hasText: fn }).count() === 1, 'Rückgängig: wieder da');
}
// Auswahl (16.12.2026): „keine“ bleibt keine, das letzte Häkchen weg bleibt weg – vorher hakte die Vorauswahl sofort wieder alle an
{ const kopf = a.locator('.vm thead input[type=checkbox]').first(), zahl = async () => Number((await a.locator('.vm .vr-jetzt b').innerText()).match(/\d+/)?.[0] ?? -1);
  const vorher = await zahl();
  await kopf.click(); await a.waitForTimeout(300); if (await zahl() !== 0) { await kopf.click(); await a.waitForTimeout(300); }
  ok(await zahl() === 0, `„keine“ wählt alle ab (${await zahl()})`);
  const k1 = a.locator('.vm tbody tr td:first-child input[type=checkbox]').first(); await k1.click(); await a.waitForTimeout(200);
  ok(await zahl() === 1, 'eine einzeln gewählt'); await k1.click(); await a.waitForTimeout(300);
  ok(await zahl() === 0, 'das letzte Häkchen weg: bleibt weg');
  await kopf.click(); await a.waitForTimeout(300); ok(await zahl() > 0, `„alle“ wählt alle (${await zahl()})`);
  if (await zahl() !== vorher) { await kopf.click(); await a.waitForTimeout(200); for (const c of await a.locator('.vm tbody tr td:first-child input[type=checkbox]').all()) { if (await zahl() >= vorher) break; await c.click(); } } }
await deckblattFuellen(a, B); await a.waitForTimeout(600);   // fürs Deckblatt alles da – sonst fragt erst der Assistent (15.12.2026)
await a.locator('.vm').getByRole('button', { name: /senden \(2 LVs\)/ }).click();
const d = a.getByRole('dialog').filter({ hasText: '2 LVs' }).last(); await d.waitFor();
ok(/Anhänge je Firma/.test(await d.innerText()), 'Dialog: Anhänge je Firma');
{ const bk = await d.getByRole('checkbox', { name: 'Kopie an mich' }).evaluate((e) => [e.disabled, e.closest('label').title]);
  const bueroMail = S.buero?.find((x) => x.id === '00000000-0000-4000-8000-0000000b0e01')?.werte.email ?? '';
  ok(bueroMail.includes('@') ? !bk[0] && bk[1].includes(bueroMail) : bk[0], '„Kopie an mich“ ohne eigene E-Mail: ans Büro (' + (bueroMail || 'keine Büroadresse – gesperrt') + ')'); }
await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(900);
S = await snap();
const mail = S.nachricht.filter((x) => !x.geloescht && x.werte.an === `firma${[...new Set([...b1, ...b2].map((x) => x.werte.bieter))].indexOf(beide)}@beispiel.de`);
ok(mail.length === 1, `eine Mail für die Firma in beiden LVs (${mail.length})`);
const m = mail[0]?.werte ?? {};
ok(String(m.anhaenge).includes(`x83|${l1.id}`) && String(m.anhaenge).includes(`x83|${l2.id}`), 'mit beiden LVs im Anhang');
ok([`LV ${name(l1)} und LV ${name(l2)}`, `LV ${name(l2)} und LV ${name(l1)}`].some((t) => m.text?.includes(t)) && /10\.12\.2026 \(LV /.test(m.text) && /14\.12\.2026 \(LV /.test(m.text) && !/\{/.test(m.text), 'Text: beide LVs, Abgabe je LV, keine Platzhalter übrig');
ok(!/\{/.test(String(m.betreff)) && String(m.betreff).includes(`LV ${name(l1)}`) && String(m.betreff).includes(`LV ${name(l2)}`), 'Betreff ohne {lv} – mit beiden LVs: ' + m.betreff);
ok(S.angebot.filter((x) => !x.geloescht && x.werte.bieter === beide && [l1.id, l2.id].includes(x.werte.lv)).every((x) => x.werte.angeschrieben), 'angeschrieben je LV');
// Kopie an mich: E-Mail in Verwaltung → Benutzer
const ich = S.benutzer.find((x) => x.werte.anmeldename === 'mk');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'aendern', objektId: ich.id, werte: { email: 'mk@beispiel.de' } }] } });
await a.waitForTimeout(600);
await a.locator('.vm').getByRole('button', { name: /senden \(2 LVs\)/ }).click();
const d2 = a.getByRole('dialog').filter({ hasText: '2 LVs' }).last(); await d2.waitFor();
ok(/mk@beispiel\.de/.test(await d2.getByRole('checkbox', { name: 'Kopie an mich' }).evaluate((e) => e.closest('label').title)), '„Kopie an mich“ an die eigene Adresse');
await d2.getByRole('button', { name: 'Abbrechen' }).click();
// ohne Kasten „Auswahl aufheben“ (18.12.2026): das Häkchen des zweiten LV oben abnehmen
await a.locator('.vr-lvwahl .auswahlliste-knopf').click();
await a.getByRole('checkbox', { name: new RegExp(`^${name(l2).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*mitverschicken`) }).uncheck(); await a.keyboard.press('Escape'); await a.waitForTimeout(300);
ok(await a.locator('.vm').count() === 0, 'Häkchen oben weg: zurück zum einzelnen LV');
// Häkchen wieder weg (Wunsch 07.12.2026): bleibt ein LV übrig, ist es das LV der Seite – auch wenn alle schon angeschrieben sind (keine Schleife)
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.waitForTimeout(200);
const zweite = (await a.getByRole('option').nth(1).innerText()).split(' · ')[0].trim();
await a.locator('.auswahlliste-haken').nth(0).check(); await a.locator('.auswahlliste-haken').nth(1).check(); await a.waitForTimeout(400);
ok(await a.locator('.vm').count() === 1, 'zwei Häkchen: gemeinsamer Versand');
await a.locator('.auswahlliste-haken').nth(0).uncheck(); await a.waitForTimeout(400);
ok(await a.locator('.vm').count() === 0 && await a.locator('.auswahlliste-haken:checked').count() === 1, 'Häkchen des ersten LV entfernt: wieder ein LV (nur sein Häkchen steht)');
await a.keyboard.press('Escape');
ok((await a.locator('.vr-lvwahl .auswahlliste-knopf').innerText()).includes(zweite), 'das übrige LV ist jetzt gewählt: ' + zweite);
// Bieter:innen auch im gemeinsamen Versand hinzufügen (Fehler 14.12.2026: ging nur bei einem LV) – die Firma kommt in alle gewählten LVs
{ await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.waitForTimeout(200);
  await a.locator('.auswahlliste-haken').nth(0).check(); await a.locator('.auswahlliste-haken').nth(1).check(); await a.waitForTimeout(400); await a.keyboard.press('Escape'); await a.waitForTimeout(300);
  const zwei = S.lv.filter((x) => !x.geloescht && x.werte.projekt === l1.werte.projekt && !x.werte.archiviert);
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Bieter:in', exact: true }).click();
  const w = a.locator('.wahltabelle'); await w.waitFor({ timeout: 5000 });
  await w.locator('.wt-kopf input').first().fill('Gerüstbau Sammelfirma'); await a.waitForTimeout(300);
  await w.getByRole('button', { name: /„Gerüstbau Sammelfirma“ als neue Firma anlegen/ }).click(); await a.waitForTimeout(300);
  await w.locator('.wt-fuss .knopf.haupt').click(); await a.waitForTimeout(800);
  S = await snap(); const k = S.kontakt.find((x) => !x.geloescht && x.werte.name === 'Gerüstbau Sammelfirma');
  const gewaehlt = (await a.locator('.vm').innerText()); ok(!!k && zwei.filter((l) => gewaehlt.includes(String(l.werte.name))).length === 2 && zwei.filter((l) => gewaehlt.includes(String(l.werte.name))).every((l) => S.angebot.some((g) => !g.geloescht && g.werte.lv === l.id && g.werte.bieter === k.id)), 'gemeinsamer Versand: neue Bieter:in in beiden LVs ' + JSON.stringify([!!k, S.angebot.filter((g) => k && g.werte.bieter === k.id).map((g) => g.werte.lv === l1.id ? 1 : g.werte.lv === l2.id ? 2 : 0), await w.count()])); }
ok(!fehler.length, 'keine Fehler ' + fehler.join(' | '));
await br.close();
