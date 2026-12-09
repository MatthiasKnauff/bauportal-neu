// Postfächer: Büro über SMTP oder Microsoft 365 (Anmeldung mit Microsoft), eigenes Postfach unter Mein Konto, im Mail-Dialog „von mir“ – läuft nach versand.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const zu = async (n) => { await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: new RegExp(`^${n}$`) }) }).click(); await a.waitForTimeout(800); };
// Verwaltung → Mail & Versand: Art des Postfachs
await zu('Verwaltung'); await a.getByRole('tab', { name: 'Mail & Versand' }).evaluate((e) => e.click()); await a.waitForTimeout(800);
const m = a.locator('.platz-mitte');
ok(/Art des Postfachs/.test(await m.innerText()) && /IMAP-Server/.test(await m.innerText()) && /Kennwort eintragen/.test(await m.innerText()), 'Büro: Mailserver mit SMTP und IMAP, Kennwort');
await m.getByRole('radio', { name: /Anmeldung mit Microsoft/ }).click(); await a.waitForTimeout(500);
ok(/Mit Microsoft anmelden/.test(await m.innerText()) && !/IMAP-Server/.test(await m.innerText()), 'Microsoft 365: Anmelden statt Kennwort, ohne SMTP-Felder');
await m.getByRole('button', { name: /Mit Microsoft anmelden/ }).click(); await a.waitForTimeout(600);
ok(/noch nicht eingerichtet/.test(await m.innerText()), 'ohne App des Büros: klare Meldung');
// Büro-Postfach als App ohne Anmeldung (09.12.2026, wie bisher): kein Anmeldeknopf, kein Kennwort
await m.getByRole('radio', { name: /App, ohne Anmeldung/ }).click(); await a.waitForTimeout(500);
ok(/ohne Anmeldung einer Person/.test(await m.innerText()) && await m.getByRole('button', { name: /Mit Microsoft anmelden|Kennwort eintragen/ }).count() === 0, 'App ohne Anmeldung: weder Anmelden noch Kennwort');
await m.getByRole('radio', { name: /Mailserver/ }).click(); await a.waitForTimeout(400);
// Mein Konto: eigenes Postfach
let S = await snap(); const ich = S.benutzer.find((x) => x.werte.anmeldename === 'mk');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'aendern', objektId: ich.id, werte: { email: 'mk@beispiel.de' } }] } });
await a.getByRole('tab', { name: 'Mein Konto' }).evaluate((e) => e.click()); await a.waitForTimeout(800);
await a.getByRole('button', { name: 'Eigenes Postfach einrichten' }).click(); await a.waitForTimeout(800);
S = await snap(); const pf = (S.postfach ?? []).find((x) => !x.geloescht && x.werte.inhaber === ich.id);
ok(pf && pf.werte.absender === 'mk@beispiel.de', 'Mein Konto: eigenes Postfach mit der eigenen Adresse');
ok(/Kennwort eintragen/.test(await a.locator('aside.karte[aria-label="Mein Postfach"]').innerText()), 'eigenes Postfach: Kennwort bzw. Anmeldung wie beim Büro');
// Mail-Dialog: über das Büro (ab Werk) oder von mir
await zu('Adressen');
const k = S.kontakt.find((x) => !x.geloescht && x.werte.email);
await a.locator('.platz-mitte tbody tr', { hasText: k.werte.name }).first().getByRole('checkbox').check();
await a.locator('.platz-mitte tbody tr', { hasText: k.werte.name }).first().click({ button: 'right' });
await a.getByRole('menuitem', { name: 'Mail an alle' }).click();
const d = a.getByRole('dialog', { name: 'Mail an alle' }); await d.waitFor();
ok(await d.getByRole('radio', { name: /über das Büro/ }).getAttribute('aria-checked') === 'true', 'ab Werk über das Büro');
await d.getByRole('radio', { name: /von mir/ }).click();
await d.getByLabel('Betreff').fill('Von mir');
await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(800);
S = await snap(); ok(S.nachricht.some((x) => !x.geloescht && x.werte.betreff === 'Von mir' && x.werte.postfach === pf.id), 'Nachricht geht über das eigene Postfach');
// Postfächer zuweisen (09.12.2026, wie bisher): gemeinsame Postfächer und wer sie im Posteingang sieht – eine Tabelle in der Verwaltung
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'gemeinsames_postfach', art: 'anlegen', objektId: crypto.randomUUID(), werte: { adresse: 'rechnungen@gk3.de', name: 'Rechnungen', fuer: ich.id } }] } });
await zu('Verwaltung'); await a.getByRole('tab', { name: 'Postfächer zuweisen' }).evaluate((e) => e.click()); await a.waitForTimeout(800);
{ const t = await a.locator('main').innerText(); ok(/rechnungen@gk3\.de/.test(t) && /Rechnungen/.test(t) && new RegExp(String(ich.werte.name)).test(t), 'Postfächer zuweisen: Adresse, Bezeichnung und wer es sieht'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
