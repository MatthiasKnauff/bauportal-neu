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
ok(new RegExp(`Schritt 1 von ${vorher}`).test(await asst.innerText()), `je fehlende Angabe ein Schritt (${vorher})`);
// eine Angabe im Assistenten eintragen (Vergabenummer, ein Textfeld), dann unterbrechen
const textfeld = asst.locator('.lva-schritt input[type=text], .lva-schritt input:not([type])').first();
let eingetragen = false;
for (let i = 0; i < vorher && !eingetragen; i++) {
  if (await textfeld.count()) { await textfeld.fill('V-TEST-1'); await textfeld.press('Tab'); await a.waitForTimeout(500); eingetragen = true; break; }
  await asst.getByRole('button', { name: /Weiter/ }).click(); await a.waitForTimeout(200);
}
await asst.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(500);
ok(await a.getByRole('dialog', { name: /Angaben fürs Deckblatt|Angebotsanfrage/ }).count() === 0, 'Schließen unterbricht – keine Mail');
const danach = Number((await fehltKnopf.innerText()).match(/\d+/)?.[0] ?? 0);
ok(!eingetragen || danach === vorher - 1, `Eingetragenes gilt sofort (${vorher} → ${danach})`);
await fehltKnopf.click(); await a.waitForTimeout(400);
ok(new RegExp(`Schritt 1 von ${danach}`).test(await asst.innerText()), 'wieder aufgenommen: nur noch, was fehlt');
// Versand trotz fehlender Angaben (16.12.2026): „Ohne diese Angaben versenden …“ – Rückfrage mit der Liste; „Zurück zu den Angaben“ öffnet den Assistenten wieder
ok(await asst.getByRole('button', { name: 'Ohne diese Angaben versenden …' }).count() === 0, 'nur ausfüllen (ohne Versand): kein Versand-Knopf');
await asst.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
await leiste.getByRole('button', { name: 'An Bieter:innen senden' }).click(); await a.waitForTimeout(500);
await asst.getByRole('button', { name: 'Ohne diese Angaben versenden …' }).click(); await a.waitForTimeout(400);
{ const t = a.getByRole('dialog', { name: 'Mit fehlenden Angaben versenden?' });
  ok(await t.count() === 1 && (await t.locator('li').count()) === danach, `Rückfrage nennt die ${danach} fehlenden Angaben`);
  await t.getByRole('button', { name: 'Zurück zu den Angaben' }).click(); await a.waitForTimeout(400);
  ok(await asst.count() === 1, 'zurück im Assistenten');
  await asst.getByRole('button', { name: 'Ohne diese Angaben versenden …' }).click(); await a.waitForTimeout(400);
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
await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(900);
S = await snap();
const N = S.nachricht.filter((x) => !x.geloescht && /Angebotsanfrage/.test(x.werte.betreff));
ok(N.length === ang.length && N.every((n) => n.werte.anhaenge === `druck|ava.lv|${lv.id}\nx83|${lv.id}` && !n.werte.text.includes('{anrede}')), `${N.length} Nachrichten mit Anhängen, Anrede ersetzt`);
ok(S.angebot.filter((x) => x.werte.lv === lv.id && !x.geloescht).every((x) => x.werte.angeschrieben), '„angeschrieben am“ gesetzt');
ok(!(await leiste.getByRole('button', { name: 'Erinnern' }).isDisabled()), 'Erinnern jetzt möglich');
await a.keyboard.press('Control+z'); await a.waitForTimeout(900);
S = await snap();
ok(!S.nachricht.some((x) => !x.geloescht && /Angebotsanfrage/.test(x.werte.betreff)) && S.angebot.filter((x) => x.werte.lv === lv.id && !x.geloescht).every((x) => !x.werte.angeschrieben), 'Rückgängig nimmt Mails und „angeschrieben“ zusammen zurück');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
