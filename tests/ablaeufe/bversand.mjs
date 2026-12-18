// Versand an Bieter:innen: „An Bieter:innen senden“ → Mail-Dialog mit Text, Empfänger:innen, Anhängen → Postausgang;
// „angeschrieben am“ im selben Schritt; Rückgängig nimmt beides zurück
import { chromium } from 'playwright';
import { deckblattFuellen } from './deckblatt.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv = S.lv.find((x) => !x.geloescht && /^Malerarbeiten/.test(x.werte.name));
const ang = S.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id);
const vorbereitet = await a.request.post(B + '/api/befehle', { data: { befehle: [
  ...ang.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'aendern', objektId: x.id, werte: { angeschrieben: null } })),
  ...ang.map((x, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: x.werte.bieter, werte: { email: `bieter${i}@beispiel.de` } })),
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { abgabe: '2026-12-10', rueckmeldung_bis: '2026-12-01' } }] } });
ok(vorbereitet.ok(), 'Vorbereitung angenommen: ' + vorbereitet.status() + ' ' + (vorbereitet.ok() ? '' : (await vorbereitet.text()).slice(0, 200)));
await a.waitForTimeout(800);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Malerarbeiten/ }).first().click(); await a.waitForTimeout(300);
{ const u = await a.locator('.vr-unterlagen').boundingBox(), t = await a.locator('.vr-unterlagen .vr-termine').boundingBox(); ok(!!u && !!t && t.y > u.y, 'beide Daten beim LV in den Unterlagen (Wunsch 15.12.2026 – nicht mehr oben rechts)'); }
ok(await a.locator('.vr-kopf .vr-termine').count() === 0, 'oben keine Termine mehr');
ok(await a.locator('.ansicht-kopf .kopf-lv').count() === 0, 'keine zweite LV-Wahl im Kopf (Entscheidung 07.12.2026)');
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
ok(await leiste.getByRole('button', { name: 'Erinnern' }).isDisabled(), 'Erinnern gesperrt, solange niemand angeschrieben ist');
// Deckblatt (Wunsch 15.12.2026): neben dem LV steht, was fehlt; beim Senden fragt erst der Assistent – Schließen unterbricht, „ausfüllen“ nimmt ihn wieder auf
ok(await a.locator('.vr-kopf').getByRole('button', { name: /Ausschreibungsdaten/ }).count() === 0 && await a.locator('.ansicht-kopf').getByRole('button', { name: /Ausschreibungsdaten/ }).count() === 0, 'im Versand oben kein Knopf Ausschreibungsdaten mehr');
ok(await a.locator('.vr-lvkopf').getByRole('button', { name: /Ausschreibungsdaten/ }).count() === 1, 'Ausschreibungsdaten beim LV');
const fehltKnopf = a.locator('.vr-lvkopf').getByRole('button', { name: /Angabe(n)? fehl/ });
const vorher = Number((await fehltKnopf.innerText()).match(/\d+/)?.[0] ?? 0);
ok(vorher > 0, `neben dem LV: „${await fehltKnopf.innerText()}“`);
await leiste.getByRole('button', { name: 'An Bieter:innen senden' }).click(); await a.waitForTimeout(500);
const asst = a.getByRole('dialog', { name: /Angaben fürs Deckblatt/ });
ok(await asst.count() === 1 && await a.getByRole('dialog', { name: 'Angebotsanfrage an Bieter:innen' }).count() === 0, 'Senden: erst der Assistent, noch keine Mail');
// eine Seite in drei Blöcken (Mock entschieden 16.12.2026): rote Punkte an dem, was fehlt, Zähler unten
ok(await asst.locator('.lva-block h3').count() >= 2 && await asst.locator('.lva-reihe.fehlt').count() === vorher, `eine Seite in Blöcken, ${vorher} Angaben rot markiert`);
ok(new RegExp(`fehlt noch: ${vorher}`).test(await asst.locator('.lva-stand').innerText()), `unten: „fehlt noch: ${vorher}“`);
// Felder bekannter Länge nur so breit wie nötig (Datum schmaler als ein Textfeld)
{ const dat = await asst.locator('.lva-reihe[data-feld=abgabe] .feld > :not(label)').first().boundingBox(), txt = await asst.locator('.lva-reihe[data-feld=vergabenummer] .feld > :not(label)').first().boundingBox();
  ok(!!dat && !!txt && dat.width < txt.width * 0.7, `Datum schmal (${Math.round(dat?.width ?? 0)} px), Text breit (${Math.round(txt?.width ?? 0)} px)`); }
// eine Angabe eintragen (Vergabenummer), der rote Punkt geht sofort weg; dann unterbrechen
const textfeld = asst.locator('.lva-reihe[data-feld=vergabenummer] input').first();
const eingetragen = (await textfeld.count()) > 0 && (await asst.locator('.lva-reihe.fehlt[data-feld=vergabenummer]').count()) === 1;
if (eingetragen) { await textfeld.fill('V-TEST-1'); await textfeld.press('Tab'); await a.waitForTimeout(500);
  ok(await asst.locator('.lva-reihe.fehlt[data-feld=vergabenummer]').count() === 0, 'eingetragen: kein roter Punkt mehr'); }
await asst.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(500);
ok(await a.getByRole('dialog', { name: /Angaben fürs Deckblatt|Angebotsanfrage/ }).count() === 0, 'Schließen unterbricht – keine Mail');
const danach = Number((await fehltKnopf.innerText()).match(/\d+/)?.[0] ?? 0);
ok(!eingetragen || danach === vorher - 1, `Eingetragenes gilt sofort (${vorher} → ${danach})`);
await fehltKnopf.click(); await a.waitForTimeout(400);
ok(await asst.locator('.lva-reihe.fehlt').count() === danach, 'wieder geöffnet: rot nur noch, was fehlt');
// nur ausfüllen (ohne Versand): „Fertig“; aus dem Versand: „Fertig – weiter zum Versand“ – fehlt noch etwas, erst die Rückfrage mit der Liste
ok(await asst.getByRole('button', { name: 'Fertig', exact: true }).count() === 1, 'nur ausfüllen: Knopf „Fertig“');
await asst.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
await leiste.getByRole('button', { name: 'An Bieter:innen senden' }).click(); await a.waitForTimeout(500);
await asst.getByRole('button', { name: 'Fertig – weiter zum Versand' }).click(); await a.waitForTimeout(400);
{ const t = a.getByRole('dialog', { name: 'Mit fehlenden Angaben versenden?' });
  ok(await t.count() === 1 && (await t.locator('li').count()) === danach, `Rückfrage nennt die ${danach} fehlenden Angaben`);
  await t.getByRole('button', { name: 'Zurück zu den Angaben' }).click(); await a.waitForTimeout(400);
  ok(await asst.count() === 1, 'zurück bei den Angaben');
  await asst.getByRole('button', { name: 'Fertig – weiter zum Versand' }).click(); await a.waitForTimeout(400);
  await t.getByRole('button', { name: 'Trotzdem versenden' }).click(); await a.waitForTimeout(800);
  const d0 = a.getByRole('dialog', { name: 'Angebotsanfrage an Bieter:innen' });
  ok(await d0.count() === 1, 'Trotzdem versenden: der Mail-Dialog öffnet (gesendet wird erst dort)');
  await d0.getByRole('button', { name: 'Abbrechen' }).click(); await a.waitForTimeout(300);
  { const vf = a.getByRole('button', { name: /^Verwerfen/ }); if (await vf.count()) await vf.first().click(); await a.waitForTimeout(400); }
  ok(await d0.count() === 0, 'Mail-Dialog verworfen'); }
await deckblattFuellen(a, B, (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.lv.filter((x) => !x.geloescht && /Maler/.test(x.werte.name)).map((x) => x.id)); await a.waitForTimeout(800);
ok(await fehltKnopf.count() === 0, 'alles da: kein Hinweis mehr am LV');
await leiste.getByRole('button', { name: 'An Bieter:innen senden' }).click();
const d = a.getByRole('dialog', { name: 'Angebotsanfrage an Bieter:innen' }); await d.waitFor();
ok(/Angebotsanfrage LV .*Maler/.test(await d.getByLabel('Betreff').inputValue()), 'Betreff mit LV');
const text = await d.getByLabel('Text', { exact: true }).inputValue();
ok(text.includes('bis 01.12.2026') && text.includes('bis 10.12.2026'), 'Text mit Rückmeldung und Abgabe: ' + text.slice(0, 300).replace(/\s+/g, ' '));
const dt = await d.innerText();
ok(/\.pdf/.test(dt) && /\.X83/.test(dt), 'Anhänge PDF und X83 genannt');
ok(new RegExp(`In den Postausgang \\(${ang.length}\\)`).test(dt), `alle ${ang.length} noch nicht Angeschriebenen angehakt`);
// je Bieter:in (17.12.2026): ◀ ▶ blättert, jede einzeln änderbar – ab Werk die Vorlage (Entscheidung 18.12.2026), „Mails ansehen“ zeigt die erste
ok(text.includes('{anrede}') && /Vorlage für alle/.test(dt), 'ab Werk die Vorlage für alle: mit {anrede}');
await d.getByRole('button', { name: 'Mails ansehen' }).click(); await a.waitForTimeout(200);
ok(!(await d.getByLabel('Text', { exact: true }).inputValue()).includes('{anrede}') && /Mail an .* \(1 von \d+\)/.test(await d.innerText()), 'Mails ansehen: die erste Bieter:in, Anrede eingesetzt');
await d.getByRole('button', { name: 'Vorherige Mail' }).click(); await a.waitForTimeout(200);
await d.getByRole('button', { name: 'Nächste Mail' }).click(); await d.getByRole('button', { name: 'Nächste Mail' }).click(); await a.waitForTimeout(200);
ok(/\(2 von \d+\)/.test(await d.innerText()), '▶ blättert zur zweiten Mail');
const zweite = await d.locator('.mail-blaettern-titel b').innerText();
await d.getByLabel('Text', { exact: true }).fill('Nur für diese Firma.'); await a.waitForTimeout(200);
ok(/eigens geändert/.test(await d.innerText()), 'einzeln geändert');
await d.getByRole('button', { name: 'Vorherige Mail' }).click(); await a.waitForTimeout(200);
ok(!(await d.getByLabel('Text', { exact: true }).inputValue()).includes('Nur für diese Firma'), 'die erste bleibt wie die Vorlage');
await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(900);
S = await snap();
const N = S.nachricht.filter((x) => !x.geloescht && /Angebotsanfrage/.test(x.werte.betreff));
ok(N.filter((n) => n.werte.text === 'Nur für diese Firma.').length === 1, 'die einzeln geänderte Mail geht so raus, nur an diese eine Firma (' + zweite + ')');
ok(N.length === ang.length && N.every((n) => n.werte.anhaenge === `druck|ava.lv|${lv.id}\nx83|${lv.id}` && !n.werte.text.includes('{anrede}')), `${N.length} Nachrichten mit Anhängen, Anrede ersetzt`);
ok(S.angebot.filter((x) => x.werte.lv === lv.id && !x.geloescht).every((x) => x.werte.angeschrieben), '„angeschrieben am“ gesetzt');
ok(!(await leiste.getByRole('button', { name: 'Erinnern' }).isDisabled()), 'Erinnern jetzt möglich');
await a.keyboard.press('Control+z'); await a.waitForTimeout(900);
S = await snap();
ok(!S.nachricht.some((x) => !x.geloescht && /Angebotsanfrage/.test(x.werte.betreff)) && S.angebot.filter((x) => x.werte.lv === lv.id && !x.geloescht).every((x) => !x.werte.angeschrieben), 'Rückgängig nimmt Mails und „angeschrieben“ zusammen zurück');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
