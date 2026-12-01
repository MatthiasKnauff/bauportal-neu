// Live-Hilfe: anna teilt ihren Bildschirm (getDisplayMedia als Attrappe aus einer Leinwand), mk hilft – Bild kommt an, Zeiger und
// Chat gehen hin und her, Erledigt beendet bei beiden und hält den Chat an der Meldung fest
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const fehler = [];
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const neu = async (name, kw) => {
  const c = await br.newContext({ viewport: { width: 1400, height: 900 } }); const p = await c.newPage();
  p.on('pageerror', (e) => fehler.push(name + ' JS: ' + e.message));
  await p.addInitScript(() => { navigator.mediaDevices.getDisplayMedia = async () => { const cv = document.createElement('canvas'); cv.width = 800; cv.height = 450; const g = cv.getContext('2d');
    let n = 0; setInterval(() => { g.fillStyle = n++ % 2 ? '#c33' : '#36c'; g.fillRect(0, 0, 800, 450); g.fillStyle = '#fff'; g.font = '40px sans-serif'; g.fillText('Annas Ansicht ' + n, 40, 120); }, 400); return cv.captureStream(5); }; });
  await p.goto(B); await p.getByLabel('Anmeldename').fill(name); await p.getByLabel('Kennwort').fill(kw); await p.getByRole('button', { name: 'Anmelden' }).click();
  await p.locator('.st-raster').waitFor(); await p.waitForTimeout(800);
  const wn = p.getByRole('dialog', { name: 'Was ist neu' }); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click();
  return p;
};
const anna = await neu('anna', 'anna-kennwort-1'), mk = await neu('mk', 'ein-langes-kennwort');
const fragezeichen = (p) => p.getByRole('button', { name: 'Hilfe und Änderungen' });
// anna bittet um Live-Hilfe
await fragezeichen(anna).click(); await anna.getByRole('menuitem', { name: /^🖥️ Live-Hilfe|^Live-Hilfe/ }).first().click();
const dl = anna.getByRole('dialog', { name: 'Live-Hilfe' }); await dl.getByRole('textbox').fill('Wo finde ich die Bieterliste?');
await dl.getByRole('button', { name: 'Bildschirm teilen' }).click();
await anna.locator('.live-leiste').waitFor(); ok(/wartet auf Hilfe/.test(await anna.locator('.live-leiste').innerText()), 'Teilen läuft, Leiste: wartet auf Hilfe');
// mk sieht, dass jemand wartet, und hilft
await mk.waitForTimeout(1500); await mk.reload(); await mk.locator('.st-raster').waitFor(); await mk.waitForTimeout(1500);
await fragezeichen(mk).click(); const pkt = mk.getByRole('menuitem', { name: /Live-Hilfe geben/ }); ok(await pkt.count() === 1, 'Helfer:in: „Live-Hilfe geben“ im ?-Menü');
ok(/1 wartet/.test(await mk.locator('.kontextmenue').innerText()), 'Menü zeigt: 1 wartet');
await pkt.click(); await mk.getByRole('dialog', { name: 'Live-Hilfe' }).getByRole('button', { name: /Wo finde ich die Bieterliste/ }).click();
const zs = mk.getByRole('dialog', { name: /Live-Hilfe – / }); await zs.locator('img').waitFor({ timeout: 10000 });
ok(await zs.locator('.live-stand').innerText().then((t) => /LIVE/.test(t)), 'Bild kommt an (LIVE)');
await anna.waitForTimeout(1500); ok(/sieht zu/.test(await anna.locator('.live-leiste').innerText()), 'anna sieht: … sieht zu');
// Zeiger mit Text
await zs.getByLabel('Text am Zeiger').fill('Hier klicken');
const bb = await zs.locator('img').boundingBox(); await mk.mouse.click(bb.x + bb.width * 0.25, bb.y + bb.height * 0.5);
await anna.locator('.live-zeiger.fest').waitFor({ timeout: 5000 });
const st = await anna.locator('.live-zeiger.fest').getAttribute('style'); ok(/left: 2[45]\.\d*%/.test(st) && /top: (49|50)(\.\d*)?%/.test(st), 'Zeiger bei anna an derselben Stelle – ' + st);
ok(/Hier klicken/.test(await anna.locator('.live-zeiger.fest').innerText()), 'Text am Zeiger');
// Chat hin und her
await zs.getByLabel('Nachricht').fill('Oben unter Versand'); await zs.getByLabel('Nachricht').press('Enter');
await anna.locator('.live-chat').getByText('Oben unter Versand').waitFor({ timeout: 5000 }); ok(true, 'Nachricht der Helferin kommt bei anna an');
await anna.locator('.live-chat').getByLabel('Nachricht').fill('Danke, gefunden!'); await anna.locator('.live-chat').getByRole('button', { name: 'Senden' }).click();
await zs.getByText('Danke, gefunden!').waitFor({ timeout: 5000 }); ok(true, 'Antwort von anna kommt an');
await mk.screenshot({ path: '/tmp/pruef/live-helfer.png' }); await anna.screenshot({ path: '/tmp/pruef/live-teilen.png' });
// Erledigt: bei beiden zu, Chat an der Meldung
await zs.getByRole('button', { name: 'Erledigt' }).click();
await anna.locator('.live-leiste').waitFor({ state: 'detached', timeout: 5000 }); ok(true, 'Erledigt beendet das Teilen bei anna');
const m = await mk.evaluate(async () => (await (await fetch('/api/schnappschuss')).json()).objekte.meldung?.find((x) => x.werte.art === 'live'));
ok(m && m.werte.stand === 'erledigt' && /Danke, gefunden/.test(m.werte.verlauf ?? ''), 'Meldung „Live-Hilfe“: erledigt, Chat als Verlauf – ' + JSON.stringify(m?.werte.stand));
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
