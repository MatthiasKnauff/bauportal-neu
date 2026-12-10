// Zentrale Versandstelle: Adressen → zwei wählen → „Mail an alle“ → Postausgang (je Kontakt eine Nachricht, Anrede ersetzt);
// Verwaltung → Mail & Versand zeigt die Einstellungen (zurückhaltend: einmal am Tag)
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
// zwei Kontakte mit E-Mail
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const k = (await snap()).kontakt.filter((x) => !x.geloescht).slice(0, 2);
await a.request.post(B + '/api/befehle', { data: { befehle: k.map((x, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: x.id, werte: { email: `test${i}@beispiel.de`, anrede: 'Frau', ansprechpartner: 'Erika Muster' } })) } });
await a.waitForTimeout(800);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Adressen$/ }) }).click(); await a.waitForTimeout(600);
const zeile = (n) => a.locator('.platz-mitte tbody tr', { hasText: n }).first();
await zeile(k[0].werte.name).getByRole('checkbox').check(); await zeile(k[1].werte.name).getByRole('checkbox').check(); await a.waitForTimeout(200);
await zeile(k[1].werte.name).click({ button: 'right' });
await a.getByRole('menuitem', { name: 'Mail an alle' }).click();
const d = a.getByRole('dialog', { name: 'Mail an alle' }); await d.waitFor();
ok(/Sehr geehrte Frau Muster,/.test(await d.innerText()), 'Dialog zeigt die Anrede');
// Textvorlagen fürs ganze Büro (wie bisher „📋 Vorlage“): einsetzen und aus dem Geschriebenen speichern
await d.getByRole('button', { name: /^Textvorlage:/ }).click();
await a.getByRole('option', { name: 'Unterlagen anbei' }).click(); await a.waitForTimeout(200);
ok((await d.getByLabel('Text', { exact: true }).inputValue()).includes('anbei erhalten Sie die Unterlagen'), 'Vorlage „Unterlagen anbei“ eingesetzt');
const vorher = (await snap()).textvorlage.filter((x) => !x.geloescht).length;
await d.getByRole('button', { name: /^Textvorlage:/ }).click();
await a.getByRole('button', { name: 'Als Vorlage speichern' }).click(); await a.waitForTimeout(600);
ok((await snap()).textvorlage.filter((x) => !x.geloescht).length === vorher + 1, `Als Vorlage gespeichert (${vorher} → ${vorher + 1})`);
await d.getByLabel('Betreff').fill('Baubesprechung am Montag');
await d.getByRole('button', { name: /In den Postausgang \(2\)/ }).click(); await a.waitForTimeout(800);
const N = (await snap()).nachricht.filter((x) => !x.geloescht);
ok(N.length === 2 && N.every((n) => n.werte.betreff === 'Baubesprechung am Montag' && /^Sehr geehrte Frau Muster,/.test(n.werte.text) && n.werte.text.includes('anbei erhalten') && n.werte.stand === 'wartet'), `Postausgang: ${N.length} Nachrichten, je mit Anrede`);
await a.locator('.kopf .marke').click(); await a.locator('.kachel', { has: a.locator('strong', { hasText: /^Verwaltung$/ }) }).click(); await a.waitForTimeout(800);
await a.getByRole('tab', { name: 'Postausgang' }).evaluate((e) => e.click()); await a.waitForTimeout(800);
ok((await a.locator('.platz-mitte').innerText()).includes('Baubesprechung am Montag'), 'Verwaltung → Postausgang listet die Nachrichten');
await a.getByRole('tab', { name: 'Mail & Versand' }).evaluate((e) => e.click()); await a.waitForTimeout(800);
const t = await a.locator('.platz-mitte').innerText();
ok(/Postfach des Büros/.test(t) && /Kennwort eintragen/.test(t), 'Verwaltung → Mail & Versand: Postfach und Kennwort (Bündeln steht seit 637c2c4 unter Meldungen)');
// wie bisher „Testmail an mich“: steht im Postausgang (der Testserver verschickt sie nicht)
{ const S1 = await (await a.request.get(B + '/api/schnappschuss')).json(); const mk = S1.objekte.benutzer.find((x) => x.werte.anmeldename === 'mk');
  if (!String(mk.werte.email ?? '').includes('@')) await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'aendern', objektId: mk.id, werte: { email: 'mk@buero.example' } }] } }); await a.waitForTimeout(500); }
await a.locator('.platz-mitte').getByRole('button', { name: 'Testmail an mich' }).click(); await a.waitForTimeout(600);
{ const S2 = await (await a.request.get('http://localhost:8000/api/schnappschuss')).json(); ok((S2.objekte.nachricht ?? []).some((n) => !n.geloescht && n.werte.betreff === 'Testmail aus dem Bauportal'), 'Testmail an mich im Postausgang'); }
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
