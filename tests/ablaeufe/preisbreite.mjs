// Preisspiegel-Papier (Wunsch 10.12.2026): quer, A4 bis 8 Bieter:innen, A3 bis 16 – die Tabelle passt jeweils aufs Blatt. Läuft nach ava.mjs
import { chromium } from 'playwright'; import crypto from 'node:crypto';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const br = await chromium.launch();
const a = await (await br.newContext({ viewport: { width: 1500, height: 1000 } })).newPage();
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
async function pruefe(N) {
  await a.goto('http://localhost:8000'); await a.locator('.kopf .marke').waitFor();
  const o = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte, lv = o.lv.find((x) => !x.geloescht && /Maler/.test(x.werte.name) && o.angebot.some((g) => !g.geloescht && g.werte.lv === x.id));   // das LV mit Angeboten (ava.mjs legt mehrere Maler-LVs an)
  const pos = o.lv_position.filter((x) => !x.geloescht && x.werte.lv === lv.id && x.werte.art !== 'titel');
  const ang = o.angebot.filter((x) => !x.geloescht && x.werte.lv === lv.id);
  const neu = () => crypto.randomUUID(), bef = [];
  for (let i = ang.length; i < N; i++) { const k = neu(), g = neu();
    bef.push({ id: neu(), gesehen: 0, objekt: 'kontakt', art: 'anlegen', objektId: k, werte: { name: `Malerbetrieb Nummer ${i + 1} GmbH`, art: 'firma' } });
    bef.push({ id: neu(), gesehen: 0, objekt: 'angebot', art: 'anlegen', objektId: g, werte: { projekt: lv.werte.projekt, lv: lv.id, bieter: k, eingang: '2026-12-01' } });
    for (const p of pos) bef.push({ id: neu(), gesehen: 0, objekt: 'angebot_preis', art: 'anlegen', objektId: neu(), werte: { projekt: lv.werte.projekt, angebot: g, position: p.id, ep: 1234.5 + i } }); }
  const r = await a.request.post('http://localhost:8000/api/befehle', { data: { befehle: bef } }); { const j = await r.json().catch(() => null); const f = (j?.ergebnis ?? j ?? []).filter?.((x) => x.fehler) ?? []; ok(r.ok() && !f.length, `${N} Bieter:innen angelegt ${r.ok() ? JSON.stringify(f.slice(0, 2)) : await r.text()}`); }
  await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
  await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
  await a.getByRole('tab', { name: /^Angebote & Preisspiegel/ }).click(); await a.waitForTimeout(800);
  await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'Drucken' }).click(); await a.locator('.kontextmenue').getByText('Preisspiegel …').click();
  const v = a.getByRole('dialog', { name: /Preisspiegel/ }); await v.locator('.bogen').waitFor(); await a.waitForTimeout(1500);
  const ueber = await v.locator('.bogen').first().evaluate((b) => [...b.querySelectorAll('table')].map((t) => [t.scrollWidth, t.parentElement.clientWidth]));
  const breite = await v.locator('.bogen').first().evaluate((b) => b.getBoundingClientRect().width / b.getBoundingClientRect().height);
    ok(ueber.every(([w, p]) => w <= p + 1), `${N} Bieter:innen: die Tabelle passt aufs Blatt (${JSON.stringify(ueber)})`);
    ok(Math.abs(breite - Math.SQRT2) < 0.02, `${N} Bieter:innen: quer`);
    { const w = await v.locator('.bogen').first().evaluate((b) => b.offsetWidth); ok(N > 8 ? w > 1300 : w < 1300, `${N} Bieter:innen: ${N > 8 ? 'A3' : 'A4'} (${w} px)`); }
  await v.locator('.bogen').first().screenshot({ path: `/tmp/pruef/preisbreite-${N}.png` });
    await v.getByRole('button', { name: /Schließen|Abbrechen/ }).first().click().catch(() => {}); await a.keyboard.press('Escape').catch(() => {});
  }
await pruefe(8); await pruefe(16);
await br.close();
