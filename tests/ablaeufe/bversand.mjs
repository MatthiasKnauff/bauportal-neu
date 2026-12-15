// Versand an Bieter:innen: „An Bieter:innen senden“ → Mail-Dialog mit Text, Empfänger:innen, Anhängen → Postausgang;
// „angeschrieben am“ im selben Schritt; Rückgängig nimmt beides zurück
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv = S.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name));
const ang = S.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id);
await a.request.post(B + '/api/befehle', { data: { befehle: [
  ...ang.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'aendern', objektId: x.id, werte: { angeschrieben: null } })),
  ...ang.map((x, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: x.werte.bieter, werte: { email: `bieter${i}@beispiel.de` } })),
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { abgabe: '2026-12-10', rueckmeldung_bis: '2026-12-01' } }] } });
await a.waitForTimeout(800);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Malerarbeiten/ }).first().click(); await a.waitForTimeout(300);
{ const u = await a.locator('.vr-unterlagen').boundingBox(), t = await a.locator('.vr-unterlagen .vr-termine').boundingBox(); ok(!!u && !!t && t.y > u.y, 'beide Daten beim LV in den Unterlagen (Wunsch 15.12.2026 – nicht mehr oben rechts)'); }
ok(await a.locator('.vr-kopf .vr-termine').count() === 0, 'oben keine Termine mehr');
ok(await a.locator('.ansicht-kopf .kopf-lv').count() === 0, 'keine zweite LV-Wahl im Kopf (Entscheidung 07.12.2026)');
const leiste = a.getByRole('toolbar', { name: 'Menüleiste' });
ok(await leiste.getByRole('button', { name: 'Erinnern' }).isDisabled(), 'Erinnern gesperrt, solange niemand angeschrieben ist');
await leiste.getByRole('button', { name: 'An Bieter:innen senden' }).click();
const d = a.getByRole('dialog', { name: 'Angebotsanfrage an Bieter:innen' }); await d.waitFor();
ok(/Angebotsanfrage LV .*Maler/.test(await d.getByLabel('Betreff').inputValue()), 'Betreff mit LV');
const text = await d.getByLabel('Text', { exact: true }).inputValue();
ok(text.includes('bis 01.12.2026') && text.includes('bis 10.12.2026'), 'Text mit Rückmeldung und Abgabe');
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
