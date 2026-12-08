// Fenster und Türen aus dem LV heraus (Wunsch 08.12.2026): Kennzeichen F/T an der Position, Klick öffnet das Element im Türbauer bzw.
// Fensterbau, „Fotos & Dokumente“ zeigt die Ansicht mit „bearbeiten“, die Ansicht lässt sich aus dem LV nehmen. Läuft nach ava.mjs + tueren.mjs (LV „Türen“).
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1700, height: 1100 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const snap = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (objekt, objektId, werte) => a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt, art: 'aendern', objektId, werte }] } });
// Türen mit Maßen, damit sie eine Ansicht haben; dann das LV abgleichen
{ const S = await snap(); for (const t of S.tuer.filter((x) => !x.geloescht && /^T/.test(x.werte.nr))) await bef('tuer', t.id, { b: 885, h: 2130 }); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(500);
const menue = a.getByRole('toolbar', { name: 'Menüleiste' });
await menue.getByRole('button', { name: /abgleichen/ }).click(); await a.waitForTimeout(600);
await menue.getByRole('button', { name: /^Zum LV/ }).first().click(); await a.waitForTimeout(800);
const pos = async () => (await snap()).lv_position.filter((p) => !p.geloescht && /#tuer\|/.test(p.werte.quelle ?? '') && p.werte.art === 'normal' && !/\|zub\|/.test(p.werte.quelle) && Number(p.werte.menge) > 0);   // ohne die auf 0 gesetzten alten Ausführungen
const marken = a.locator('.platz-mitte .lvt-marke.element');
ok(await marken.count() >= 2 && (await marken.allInnerTexts()).every((t) => t === 'T'), `Kennzeichen „T“ an den Positionen aus der Türliste (${await marken.count()})`);
ok((await pos()).every((p) => String(p.werte.skizze ?? '').startsWith('<svg')), 'jede Tür-Position hat ihre Ansicht');
// Klick auf das Kennzeichen: das Element im Türbauer
const oz = (await pos())[0].werte.oz, zeileMit = a.locator('.platz-mitte .lvt-zeile').filter({ has: a.locator('.lvt-oz', { hasText: new RegExp(`^${oz.replace(/\./g, '\\.')}$`) }) }).first();
await zeileMit.locator('.lvt-marke.element').click(); await a.waitForTimeout(600);
const fenster = a.locator('.schwebefenster');
ok(await fenster.count() === 1 && /Tür T0\d bearbeiten/.test(await fenster.innerText()) && await fenster.locator('.tuerbau').count() === 1, 'Klick auf „T“: Fenster „Tür … bearbeiten“ mit dem Türbauer');
await fenster.getByRole('checkbox', { name: 'Türstopper' }).click(); await a.waitForTimeout(400);
await fenster.getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(400);
ok(await a.getByRole('button', { name: /abgleichen|Abgleichen|Stand/ }).count() >= 0 && (await snap()).tuer.some((t) => /stopper/.test(t.werte.ausstattung ?? '')), 'im Türbauer geändert: an der Tür gespeichert');
// Doppelklick: Eigenschaften → Fotos & Dokumente zeigt die Ansicht und „bearbeiten“
await zeileMit.locator('.lvt-text').first().dblclick(); await a.waitForTimeout(700);
const eig = a.locator('.schwebefenster'); await eig.waitFor();
await eig.getByRole('tab', { name: /Fotos & Dokumente/ }).click(); await a.waitForTimeout(400);
ok(await eig.locator('.pos-element img').count() === 1 && /Aus der Türliste/.test(await eig.locator('.pos-element').innerText()) && await eig.getByRole('button', { name: /T0\d bearbeiten …/ }).count() >= 1, 'Fotos & Dokumente: Ansicht der Tür, Herkunft und „bearbeiten“ – ' + (await eig.locator('.pos-element').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120));
ok(await eig.locator('.pos-element img').evaluate((i) => i.complete && i.naturalWidth > 0), 'das Bild wird wirklich gezeigt');
await a.screenshot({ path: '/tmp/pruef/lvelement.png' });
// Ansicht aus dem LV nehmen – der Abgleich bringt sie nicht wieder
await eig.getByRole('button', { name: 'Ansicht aus dem LV nehmen' }).click(); await a.waitForTimeout(500);
{ const ohne = (await pos()).filter((p) => p.werte.ohne_skizze === true); ok(ohne.length === 1 && !ohne[0].werte.skizze && await eig.locator('.pos-element img').count() === 0, 'Ansicht aus dem LV genommen');
  await eig.getByRole('button', { name: /T0\d bearbeiten …/ }).first().click(); await a.waitForTimeout(600);
  ok(/Tür T0\d bearbeiten/.test(await a.locator('.schwebefenster').innerText()), '„bearbeiten“ aus den Eigenschaften öffnet das Element');
  await a.locator('.schwebefenster').getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
  await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(400);
  const ab = menue.getByRole('button', { name: /abgleichen/ }); if (await ab.count()) { await ab.click(); await a.waitForTimeout(600); }
  const nach = (await pos()).find((p) => p.id === ohne[0].id); ok(nach.werte.ohne_skizze === true && !nach.werte.skizze, 'nach dem Abgleichen: die Ansicht bleibt draußen'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
