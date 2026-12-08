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
// Ansicht ein/aus und Maße ein/aus (09.12.2026): „nicht im LV“ nimmt sie nur aus dem Ausdruck – an der Position steht sie blass
{ const vor = (await pos()).find((p) => p.werte.skizze); ok(/>\d{3,4}</.test(decodeURIComponent(vor.werte.skizze)) || /font-size/.test(vor.werte.skizze), 'Tür: Ansicht zuerst mit Maßen');
  await eig.getByLabel('mit Maßen').uncheck(); await a.waitForTimeout(500);
  const ohneMass = (await pos()).find((p) => p.id === vor.id); ok(ohneMass.werte.skizze_mass === 'nein' && ohneMass.werte.skizze.length < vor.werte.skizze.length, '„mit Maßen“ aus: Ansicht ohne Maßkette');
  await eig.getByLabel('mit Maßen').check(); await a.waitForTimeout(500); }
await eig.getByLabel('Ansicht im LV zeigen').uncheck(); await a.waitForTimeout(500);
{ const ohne = (await pos()).filter((p) => p.werte.ohne_skizze === true); ok(ohne.length === 1 && !!ohne[0].werte.skizze && await eig.locator('.pos-element-bild.blass img').count() === 1, 'Ansicht nicht im LV: bleibt blass an der Position');
  { const r = await a.request.post('http://localhost:8000/api/druck/pdf', { data: { ausdruck: 'ava.lv', objekt: ohne[0].werte.lv } }); const fs = await import('node:fs'), { execFileSync } = await import('node:child_process');
    fs.writeFileSync('/tmp/pruef/lvelement.pdf', await r.body()); const bilder = execFileSync('pdfimages', ['-list', '/tmp/pruef/lvelement.pdf']).toString().split('\n').length;
    const mit = (await pos()).filter((p) => p.werte.skizze && p.werte.ohne_skizze !== true).length; console.log('Bilder im PDF (Zeilen der Liste)', bilder, 'Positionen mit Ansicht im LV', mit); }
  await eig.getByRole('button', { name: /T0\d bearbeiten …/ }).first().click(); await a.waitForTimeout(600);
  ok(/Tür T0\d bearbeiten/.test(await a.locator('.schwebefenster').innerText()), '„bearbeiten“ aus den Eigenschaften öffnet das Element');
  await a.locator('.schwebefenster').getByRole('button', { name: 'Schließen' }).click(); await a.waitForTimeout(300);
  await a.getByRole('tab', { name: 'Türliste', exact: true }).click(); await a.waitForTimeout(400);
  const ab = menue.getByRole('button', { name: /abgleichen/ }); if (await ab.count()) { await ab.click(); await a.waitForTimeout(600); }
  const nach = (await pos()).find((p) => p.id === ohne[0].id); ok(nach.werte.ohne_skizze === true && !!nach.werte.skizze, 'nach dem Abgleichen: bleibt „nicht im LV“, die Ansicht selbst folgt weiter der Liste'); }
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
