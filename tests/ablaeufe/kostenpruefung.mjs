// Baukosten → „KI prüft die Kostenberechnung“ (21.12.2026): Befunde der KI als Hinweise, ein Preisvorschlag lässt sich als Ansatz übernehmen.
// Läuft nach f2.mjs und einem Gebäudemodell mit Bauteilen (z. B. /tmp/video/gm-setup.mjs oder gmhand) und den Kostengruppen im Katalog – der Ollama-Nachbau antwortet mit festen Befunden.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000';
let gefragt = '';
const ollama = createServer((req, res) => { let roh = ''; req.on('data', (t) => (roh += t)); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'test' }] }));
  gefragt = roh; const m = /^([\w.:-]+) \| KG (\d+) \| ([^|]+) \| ([\d.,]+) (\S+) \| EP ([\d.,]+) €/m.exec(roh.replace(/\\n/g, '\n'));
  const schluessel = m ? m[1] : '';
  res.end(JSON.stringify({ message: { content: JSON.stringify({ befunde: [{ schluessel, art: 'preis', text: 'Der Einheitspreis liegt unter dem Üblichen (Spanne 90–120 €).', p: 0.7, ep: 111.5, menge: null },
    { schluessel: '', art: 'fehlt', text: 'Eine Baustelleneinrichtung kommt nicht vor.', p: 0.6, ep: null, menge: null }], gesamt: 'Die Berechnung liegt im üblichen Rahmen.' }) }, prompt_eval_count: 40, eval_count: 20 }));
}); });
await new Promise((r) => ollama.listen(11499, '127.0.0.1', r));
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(500);
if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
const bef = async (b) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] } }); return (await r.json()).ergebnis?.[0]; };
await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://127.0.0.1:11499', modell: 'test', aktiv: true } });
await a.reload(); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
if (await a.locator('.st-ordner', { hasText: 'Kosten & Vergabe' }).count()) { await a.locator('.st-ordner', { hasText: 'Kosten & Vergabe' }).first().click(); await a.waitForTimeout(400); }
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Baukosten$/ }) }).click(); await a.waitForTimeout(800);
if (await a.locator('.projektwahl-knopf').count() && !(await a.locator('.kos-seite').count())) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click(); await a.waitForTimeout(800); }
if (await a.locator('.platz-mitte').getByRole('button', { name: 'Kostenermittlung anlegen …' }).count()) { await a.locator('.platz-mitte').getByRole('button', { name: 'Kostenermittlung anlegen …' }).click(); await a.getByRole('dialog').getByLabel('Name der Version').fill('Berechnung'); await a.getByRole('dialog').getByRole('button', { name: /Anlegen/ }).last().click(); await a.waitForTimeout(1500); }
const knopf = a.getByRole('button', { name: /KI prüft die Kostenberechnung/ });
ok(await knopf.count() === 1, 'Knopf „KI prüft die Kostenberechnung“ in der Übersicht');
await knopf.click(); await a.locator('.kos-befunde').waitFor({ timeout: 20000 }); await a.waitForTimeout(400);
ok(/Stufe: .+\n.*Gebäude:/.test(gefragt.replace(/\\n/g, '\n')) && /Vergleichswerte:/.test(gefragt), 'Beschreibung mit Gebäude, Bauteilen und Vergleichswerten an die KI');
const frage = JSON.parse(gefragt).messages?.map((m) => m.content).join('\n') ?? gefragt; console.log(frage.match(/.{0,60}(Lindenweg|Musterberg|45133).{0,60}/)?.[0]); ok(!/Lindenweg|Musterberg|45133/.test(frage), 'keine Namen oder Adressen in der Anfrage');
const li = a.locator('.kos-befunde li'); ok(await li.count() === 2, 'zwei Befunde');
ok(/Preis/.test(await li.first().innerText()) && /fehlt/.test(await li.nth(1).innerText()), 'Befunde mit Art und Text');
const ueb = li.first().getByRole('button', { name: /Preis .* übernehmen/ }); ok(await ueb.count() === 1, 'Preisvorschlag zum Übernehmen am Bauteil');
await ueb.click(); await a.waitForTimeout(800);
const S = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const an = (S.kostenansatz ?? []).filter((x) => !x.werte.geloescht && x.werte.ep === 111.5);
ok(an.length === 1, 'Ansatz mit dem Preis der KI angelegt');
ok(await a.getByText('Die Berechnung liegt im üblichen Rahmen.').count() === 1, 'Gesamteinschätzung steht dabei');
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close(); ollama.close();
