// Versand: Unterlagen wie bisher – vom Rechner dazu, je Datei „Entfernen“, GAEB an/aus; die Mail nimmt genau diese mit – läuft nach ava.mjs
import { datei } from './_datei.mjs';
import { chromium } from 'playwright';
import { deckblattFuellen } from './deckblatt.mjs';
import fs from 'node:fs';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1388, height: 806 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
let S = await snap();
const lv = S.lv.find((x) => !x.geloescht && x.werte.nummer === '034');
const ang = S.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id);
await a.request.post(B + '/api/befehle', { data: { befehle: [
  ...ang.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'angebot', art: 'aendern', objektId: x.id, werte: { angeschrieben: null, eingang: null, beauftragt: false } })),
  ...ang.map((x, i) => ({ id: crypto.randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'aendern', objektId: x.werte.bieter, werte: { email: `bieter${i}@beispiel.de` } })),
  { id: crypto.randomUUID(), gesehen: 0, objekt: 'lv', art: 'aendern', objektId: lv.id, werte: { status: 'versendet' } }] } });
fs.copyFileSync('/tmp/pruef/skizze.png', '/tmp/pruef/Detail Sockel.png');
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click(); await a.waitForTimeout(600);
await a.getByRole('tab', { name: 'Versand & Rücklauf' }).click(); await a.waitForTimeout(500);
await a.locator('.vr-lvwahl .auswahlliste-knopf').click(); await a.getByRole('option', { name: /Malerarbeiten/ }).first().click(); await a.waitForTimeout(300);
const u = a.locator('.vr-unterlagen');
ok(/2 Dateien/.test(await u.locator('h3').innerText()), 'ab Werk: PDF und X83');
await datei(a, u.getByRole('button', { name: 'Vom Rechner …' }), '/tmp/pruef/Detail Sockel.png');
const d = a.getByRole('dialog').filter({ hasText: 'Ablegen' }).last(); await d.getByText('gehört zu: LV').waitFor({ timeout: 20000 });
ok(/Unterlage für die Bieter:innen/.test(await d.innerText()), 'vom Rechner: Art „Unterlage für die Bieter:innen“');
await d.getByRole('button', { name: 'Ablegen', exact: true }).click(); await a.waitForTimeout(1200);
ok(/3 Dateien/.test(await u.locator('h3').innerText()) && /Detail Sockel/.test(await u.innerText()), 'Unterlage steht in der Liste');
ok(/Detail Sockel[\s\S]*\d+ (KB|B|MB)/.test(await u.innerText()), 'mit Größe');
// hineinziehen: wird Unterlage dieses LV (wie bisher)
const png = fs.readFileSync('/tmp/pruef/skizze.png').toString('base64');
await a.evaluate(async (b64) => {
  const f = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'Gezogen.png', { type: 'image/png' });
  const dt = new DataTransfer(); dt.items.add(f);
  for (const t of ['dragenter', 'dragover', 'drop']) window.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true }));
}, png);
const d2 = a.getByRole('dialog').filter({ hasText: 'Ablegen' }).last(); await d2.getByText('gehört zu: LV').waitFor({ timeout: 20000 });
await d2.getByRole('button', { name: 'Ablegen', exact: true }).click(); await a.waitForTimeout(1200);
ok(/4 Dateien/.test(await u.locator('h3').innerText()) && /Gezogen/.test(await u.innerText()), 'hineingezogen: Unterlage des LV');
ok(await u.locator('.vr-datei', { hasText: 'Gezogen' }).getByRole('checkbox').count() === 0, 'angehängte Datei: kein „mitschicken“ (nur bei der GAEB-Datei)');
await u.locator('.vr-datei', { hasText: 'Gezogen' }).getByRole('button', { name: 'Entfernen' }).click(); await a.waitForTimeout(400);
ok(/3 Dateien/.test(await u.locator('h3').innerText()) && !/Gezogen/.test(await u.innerText()), 'Entfernen: nicht mehr bei den Unterlagen');
await u.getByRole('checkbox', { name: /GAEB-Datei \(X83\) mitschicken/ }).uncheck(); await a.waitForTimeout(300);
ok(/2 Dateien/.test(await u.locator('h3').innerText()), 'GAEB aus');
// Online-Angebot hier sichtbar und schaltbar (06.12.2026) – zählt nicht als Datei
{ const z = u.getByRole('checkbox', { name: /Online-Angebot/ }); ok(await z.count() === 1 && !(await z.isChecked()), 'Online-Angebot: Häkchen bei den Unterlagen, aus (14.12.2026: einmal für alle LVs)');
  await z.check(); await a.waitForTimeout(400);
  { const w = (await snap()).lv.find((x) => x.id === lv.id).werte; ok(w.online_angebot === true, 'eingeschaltet: am LV gespeichert ' + JSON.stringify(w.online_angebot) + ' ' + await z.isChecked()); }
  await z.uncheck(); await a.waitForTimeout(400); }
await deckblattFuellen(a, B); await a.waitForTimeout(600);   // fürs Deckblatt alles da – sonst fragt erst der Assistent (15.12.2026)
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'An Bieter:innen senden' }).click();
const m = a.getByRole('dialog', { name: 'Angebotsanfrage an Bieter:innen' }); await m.waitFor();
const t = await m.innerText();
ok(/\.pdf/.test(t) && /Detail Sockel\.png/.test(t) && !/\.X83/.test(t), 'Mail-Dialog: PDF und Unterlage, ohne X83');
await m.getByRole('button', { name: /In den Postausgang/ }).click(); await a.waitForTimeout(800);
S = await snap();
const doc = S.dokument.find((x) => !x.geloescht && x.werte.bezug === lv.id);
const n = S.nachricht.find((x) => !x.geloescht && String(x.werte.quelle).startsWith('angebot|'));
ok(n && n.werte.anhaenge.includes(`dokument|${doc.id}`) && !n.werte.anhaenge.includes('x83|'), 'Nachricht: Unterlage als Anhang, ohne X83');
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
