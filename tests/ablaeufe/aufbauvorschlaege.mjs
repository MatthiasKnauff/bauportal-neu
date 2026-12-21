// Gebäudemodell → Aufbauten → „KI: Vorlagen zuordnen“ (21.12.2026): Aufbauten ohne Vorlage bekommen Vorschläge aus dem Baukasten, angehakte
// werden wie „Aus dem Baukasten …“ übernommen (Schichten und Preise). Läuft auf Stand 2 der Videos (f2 + gm-setup: Entwurf aus dem Plan) – Ollama-Nachbau.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const B = 'http://localhost:8000';
let gefragt = '';
const ollama = createServer((req, res) => { let roh = ''; req.on('data', (t) => (roh += t)); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'test' }] }));
  gefragt = JSON.parse(roh).messages?.map((m) => m.content).join('\n') ?? roh;
  // der erste Aufbau bekommt die erste Außenwand-Vorlage (331.xx) aus der Liste, der zweite die erste Dach-Vorlage (363.xx) – wie eine KI es täte
  const codes = [...gefragt.matchAll(/^(\d{3}\.\d{2}) \| /gm)].map((m) => m[1]);
  const aw = codes.find((c) => c.startsWith('331')), da = codes.find((c) => c.startsWith('363'));
  res.end(JSON.stringify({ message: { content: JSON.stringify({ zuordnungen: [{ nr: 1, code: aw, p: 0.85, grund: 'Außenwand mit Mauerwerk und Dämmung' }, { nr: 2, code: da, p: 0.4, grund: 'eher unsicher' }] }) }, prompt_eval_count: 40, eval_count: 20 }));
}); });
await new Promise((r) => ollama.listen(11499, '127.0.0.1', r));
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(500);
const bef = async (b) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] } }); return (await r.json()).ergebnis?.[0]; };
await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://127.0.0.1:11499', modell: 'test', aktiv: true } });
await a.reload(); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const ohneVorher = (await S()).aufbau.filter((x) => !x.werte.geloescht && !x.werte.vorlage && !x.werte.ursprung);
ok(ohneVorher.length >= 2, `${ohneVorher.length} Aufbauten ohne Vorlage vorher`);
if (await a.locator('.st-ordner', { hasText: 'Projekt' }).count()) { await a.locator('.st-ordner', { hasText: 'Projekt' }).first().click(); await a.waitForTimeout(400); }
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(800);
if (await a.getByRole('button', { name: 'Projekt wählen …' }).count()) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Lindenweg/ }).click(); await a.waitForTimeout(800); }
await a.getByRole('tab', { name: 'Aufbauten', exact: true }).click(); await a.waitForTimeout(800);
const knopf = a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'KI: Vorlagen zuordnen' });
ok(await knopf.count() === 1, 'Knopf „KI: Vorlagen zuordnen“ in der Menüleiste');
await knopf.click(); const d = a.getByRole('dialog', { name: /Aufbauten dem Baukasten zuordnen/ }); await d.waitFor({ timeout: 30000 }); await a.waitForTimeout(400);
ok(/^Aufbauten:\n1\. .+ \| .+ \| /m.test(gefragt) && /Vorlagen des Baukastens:\n\d{3}\.\d{2} \| /.test(gefragt), 'Anfrage: Aufbauten mit Schichten und die Vorlagen des Baukastens');
const zeilen = d.locator('tbody tr'); ok(await zeilen.count() === 2, 'zwei Vorschläge im Fenster');
const haken = zeilen.locator('input[type=checkbox]');
ok(await haken.nth(0).isChecked() && !(await haken.nth(1).isChecked()), 'ab 50 % angehakt, der unsichere nicht');
await d.getByRole('button', { name: 'Angehakte übernehmen' }).click(); await a.waitForTimeout(1500);
ok(await d.count() === 0, 'Fenster zu');
const nachher = (await S()).aufbau.filter((x) => !x.werte.geloescht && !x.werte.vorlage && !x.werte.ursprung);
const erster = (await S()).aufbau.find((x) => ohneVorher.some((o) => o.id === x.id) && x.werte.vorlage);
ok(nachher.length === ohneVorher.length - 1 && erster && /^331/.test(String(erster.werte.vorlage)), `ein Aufbau hat jetzt die Vorlage ${erster?.werte.vorlage}, der unsichere nicht`);
const schichten = (await S()).aufbau_schicht.filter((x) => !x.werte.geloescht && x.werte.aufbau === erster.id);
ok(schichten.length >= 2, `Schichten aus der Vorlage (${schichten.length})`);
ok(fehler.length === 0, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close(); ollama.close();
