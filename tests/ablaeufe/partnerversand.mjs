// Online-Angebot beim Versand an Bieter:innen (06.12.2026): ist am LV „Angebot online abgeben lassen“ an, steht in der Mail je Firma
// ihr eigener Link ({link}); beim Senden entsteht je Firma die Freigabe „angebot“ (gültig bis zur Abgabe). Läuft nach f2.mjs
import { chromium } from 'playwright';
import { deckblattFuellen } from './deckblatt.mjs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const s0 = await S(), lv = s0.lv.find((x) => !x.geloescht && x.werte.name === 'Malerarbeiten');
const ang = s0.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id);
await a.request.post(B + '/api/befehle', { data: { befehle: [
  ...ang.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'aendern', objektId: x.id, werte: { angeschrieben: null } })),
  ...ang.map((x, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: x.werte.bieter, werte: { email: `bieter${i}@beispiel.de` } })),
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { abgabe: '2099-12-10', online_angebot: true } }] } });
await a.waitForTimeout(800);
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Malerarbeiten/ }).first().click(); await a.waitForTimeout(300);
await deckblattFuellen(a, B); await a.waitForTimeout(600);   // fürs Deckblatt alles da – sonst fragt erst der Assistent (15.12.2026)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'An Bieter:innen senden' }).click();
const d = a.getByRole('dialog', { name: 'Angebotsanfrage an Bieter:innen' }); await d.waitFor();
const text = await d.getByLabel('Text', { exact: true }).inputValue();
ok(/direkt online abgeben/.test(text) && text.includes('{link}') && text.includes('10.12.2099'), 'Text mit {link} und Abgabedatum');
await d.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(1200);
const s1 = await S();
const fr = s1.freigabe.filter((x) => !x.geloescht && x.werte.inhalt === 'angebot' && ang.some((g) => g.id === x.werte.ziel));
ok(fr.length === ang.length && fr.every((x) => x.werte.gueltig_bis === '2099-12-10'), `je Firma eine Freigabe „angebot“ (${fr.length}/${ang.length}), gültig bis zur Abgabe`);
const mails = s1.nachricht.filter((x) => /Angebotsanfrage/.test(String(x.werte.betreff ?? '')) && /@beispiel\.de/.test(String(x.werte.an ?? '')));
ok(mails.length === ang.length && mails.every((m) => fr.some((f) => String(m.werte.text).includes(`/partner/${f.werte.schluessel}`))), 'jede Mail mit dem eigenen Link');
const g = await (await br.newContext()).newPage();
await g.goto(`${B}/partner/${fr[0].werte.schluessel}`);
ok(/Passwort festlegen/.test(await g.locator('main').innerText()), 'Link öffnet die Seite des Online-Angebots (erst Passwort festlegen)');
await g.getByLabel(/^Passwort/).fill('maler-passwort'); await g.getByLabel('Noch einmal').fill('maler-passwort'); await g.getByRole('button', { name: 'Festlegen' }).click();
ok(/Angebot: .*Maler/.test(await g.locator('main').innerText()), 'danach das Online-Angebot');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
