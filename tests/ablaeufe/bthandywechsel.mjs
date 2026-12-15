// Bautagebuch am Handy (Fehler 15.12.2026): die Berichtswahl oben zeigt den richtigen Bericht – auch nach dem Projektwechsel
// (vorher blieb der Bericht des vorigen Projekts gewählt, die Wahl oben leer) – läuft nach f2.mjs
import { chromium } from 'playwright';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const h = await (await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage(); h.on('pageerror', (e) => fehler.push(e.message));
await h.goto(B); await h.getByLabel('Anmeldename').fill('mk'); await h.getByLabel('Kennwort').fill('ein-langes-kennwort'); await h.getByRole('button', { name: 'Anmelden' }).click(); await h.locator('.st-raster').waitFor();
const snap = async () => (await (await h.request.get(B + '/api/schnappschuss')).json()).objekte;
const bef = (b) => h.request.post(B + '/api/befehle', { data: { befehle: b.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) } });
const S = await snap();
const p1 = S.projekt.find((x) => /Musterprojekt/.test(x.werte.name)).id, p2 = crypto.randomUUID();
await bef([{ objekt: 'projekt', art: 'anlegen', objektId: p2, werte: { name: 'Zweites Handyprojekt', nummer: '2099-01', status: 'aktiv' } },
  { objekt: 'tagesbericht', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p1, nummer: 41, datum: '2026-12-01' } },
  { objekt: 'tagesbericht', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p1, nummer: 42, datum: '2026-12-02' } },
  { objekt: 'tagesbericht', art: 'anlegen', objektId: crypto.randomUUID(), werte: { projekt: p2, nummer: 7, datum: '2026-11-20' } }]);
await h.reload(); await h.locator('.st-raster').waitFor();
const projekt = async (n) => { await h.locator('.projektwahl-knopf').click(); await h.getByRole('option', { name: n }).first().click(); await h.waitForTimeout(600); };
await projekt(/Musterprojekt/);
await h.locator('.kopf .marke').click(); await h.locator('.kachel').filter({ has: h.locator('strong', { hasText: /^Bautagebuch$/ }) }).click(); await h.waitForTimeout(1000);
const oben = () => h.getByRole('toolbar', { name: 'Menüleiste' }).locator('.mh-links').innerText();
const neuester = async (p) => { const t = (await snap()).tagesbericht.filter((x) => !x.geloescht && x.werte.projekt === p)
  .sort((a, b) => String(b.werte.datum).localeCompare(String(a.werte.datum)) || Number(b.werte.nummer) - Number(a.werte.nummer))[0]; return String(t.werte.nummer); };
const n1 = await neuester(p1);
ok((await oben()).startsWith(`${n1} · `), `oben der neueste Bericht des Projekts (Nr. ${n1}): „${await oben()}“`);
// in der Liste einen anderen Bericht wählen: oben steht dann dieser (Fehler 15.12.2026 – oben blieb der erste stehen)
for (const n of ['41', n1]) {
  await h.getByRole('toolbar', { name: 'Menüleiste' }).locator('.mh-links .auswahlliste-knopf').click(); await h.waitForTimeout(300);
  await h.getByRole('option', { name: new RegExp(`^${n} · `) }).click(); await h.waitForTimeout(600);
  ok((await oben()).startsWith(`${n} · `) && (await h.locator('.bt-kopf').innerText()).includes(`Nr. ${n}`), `Bericht ${n} gewählt: oben und im Bericht ${n} („${await oben()}“)`);
}
await projekt(/Zweites Handyprojekt/);
ok((await oben()).startsWith('7 · 20.11.2026'), `nach dem Projektwechsel der Bericht des neuen Projekts: „${await oben()}“`);
ok(/20\.11\.2026/.test(await h.locator('.bt-kopf').innerText()), 'auch der Bericht selbst ist der des neuen Projekts');
await projekt(/Musterprojekt/);
ok((await oben()).startsWith(`${n1} · `), `zurück: wieder der neueste Bericht von Musterprojekt: „${await oben()}“`);
ok(!fehler.length, `ohne Fehler auf der Seite ${fehler.join(' | ')}`);
await br.close();
