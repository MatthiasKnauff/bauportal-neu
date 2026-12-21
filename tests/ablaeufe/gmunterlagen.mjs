// Gebäudemodell-Assistent → „Unterlagen auswerten“ (21.12.2026, KI-Schicht): eingefügter Text (Baubeschreibung) → die KI füllt die
// Fragen vor, jede Antwort mit Marke „von der KI“ und Fundstelle; von Hand geändert fällt die Marke weg. Ollama-Nachbau.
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
  res.end(JSON.stringify({ message: { content: JSON.stringify({ antworten: [
    { feld: 'nutzung', wert: 'efh', p: 0.95, fundstelle: 'Baubeschreibung: Einfamilienhaus' },
    { feld: 'wohnflaeche', wert: '155,5', p: 0.9, fundstelle: 'Baubeschreibung: Wohnfläche 155,5 m²' },
    { feld: 'keller', wert: 'wu', p: 0.8, fundstelle: 'Baubeschreibung: Keller aus WU-Beton' },
    { feld: 'denkmal', wert: false, p: 0.6, fundstelle: 'kein Hinweis auf Denkmalschutz' },
    { feld: 'dachform', wert: 'Zeltdach', p: 0.5, fundstelle: 'unklar' },   // keine Kennung → wird verworfen
    { feld: 'gibtesnicht', wert: 'x', p: 1 },
  ] }) } }));
}); });
await new Promise((r) => ollama.listen(11499, '127.0.0.1', r));
const br = await chromium.launch(); const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 1000 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor(); await a.waitForTimeout(500);
const bef = async (b) => { const r = await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] } }); return (await r.json()).ergebnis?.[0]; };
await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://127.0.0.1:11499', modell: 'test', aktiv: true } });
const pid = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.projekt[0].id;
const mk = (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte.benutzer.find((b) => b.werte.anmeldename === 'mk').id;
void (await bef({ objekt: 'eingang', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: mk, betreff: 'Baubeschreibung Musterweg', von_name: 'Bauherr Muster', von: 'muster@example.org', zeit: '2026-12-20T09:00:00Z', projekt: pid, vorschau: 'Guten Tag, anbei die Baubeschreibung: Einfamilienhaus, Keller aus WU-Beton.' } }));
await a.reload(); await a.locator('.st-raster').waitFor(); await a.waitForTimeout(800);
if (await a.locator('.fenster').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); }
if (await a.locator('.st-ordner', { hasText: 'Projekt' }).count()) { await a.locator('.st-ordner', { hasText: 'Projekt' }).first().click(); await a.waitForTimeout(400); }
await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Gebäudemodell$/ }) }).click(); await a.waitForTimeout(800);
if (await a.getByRole('button', { name: 'Projekt wählen …' }).count()) { await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click(); await a.waitForTimeout(600); }
if (await a.getByRole('button', { name: 'Gebäudemodell anlegen …' }).count()) {
  await a.getByRole('button', { name: 'Gebäudemodell anlegen …' }).click(); const nv = a.getByRole('dialog', { name: /Neue Version/ }); await nv.waitFor();
  await nv.getByLabel('Name der Version').fill('Entwurf'); await nv.getByRole('button', { name: 'Anlegen' }).click(); await a.waitForTimeout(1000);
}
const knopf = a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: /Assistent/ });
ok(await knopf.count() >= 1, 'Knopf „Assistent“ in der Menüleiste');
await knopf.first().click(); const d = a.getByRole('dialog', { name: 'Assistent – Angaben zum Gebäude' }); await d.waitFor(); await a.waitForTimeout(400);
ok(await d.getByText('Unterlagen auswerten').count() === 1, 'Abschnitt „Unterlagen auswerten“ mit KI-Modus');
const aus = d.getByRole('button', { name: 'Auswerten' });
ok(await aus.isDisabled(), 'Auswerten ohne Unterlagen gesperrt');
ok(await d.getByRole('button', { name: 'Aus dem Projektordner …' }).isDisabled(), 'ohne Projektordner: Knopf gesperrt');
await d.getByRole('button', { name: 'Aus dem Posteingang …' }).click(); const mw = a.getByRole('dialog', { name: 'Unterlagen aus dem Posteingang' }); await mw.waitFor();
await mw.getByRole('checkbox').first().check(); await mw.getByRole('button', { name: '1 Mail dazu' }).click(); await a.waitForTimeout(200);
ok(await d.locator('.as-unterlage', { hasText: 'Mail „Baubeschreibung Musterweg“' }).count() === 1, 'Mail aus dem Posteingang als Unterlage');
await d.locator('.as-unterlage button').click(); await a.waitForTimeout(100); ok(await d.locator('.as-unterlage').count() === 0, 'Unterlage wieder entfernt');
await d.getByLabel('Oder Text einfügen (z. B. eine Mail)').fill('Baubeschreibung: Einfamilienhaus, Wohnfläche 155,5 m², Keller aus WU-Beton.');
await a.waitForTimeout(200); await aus.click(); await d.getByText(/Antworten aus 1 Unterlage vorausgefüllt/).waitFor({ timeout: 20000 });
ok(/^Fragen \(Kennung/m.test(gefragt) && /^nutzung \| Gebäudeart \| auswahl \| /m.test(gefragt) && /Unterlage „Eingefügter Text“:\nBaubeschreibung/m.test(gefragt), 'Anfrage: Fragen mit Antworten und die Unterlage');
ok(/4 Antworten aus 1 Unterlage/.test(await d.innerText()), 'vier Antworten übernommen (Zeltdach und unbekanntes Feld verworfen)');
const bis = async (label) => { for (let i = 0; i < 15 && !(await d.getByLabel(label).count()); i++) { await d.getByRole('button', { name: 'Weiter →' }).click(); await a.waitForTimeout(150); } return d.getByLabel(label); };
ok(await (await bis('Wohn-/Nutzfläche in m²')).inputValue() === '155,5', 'Wohnfläche 155,5 vorausgefüllt');
ok(/von der KI|155,5/.test(await d.locator('.as-verlauf').innerText()) || (await d.locator('.herkunft-ki').count()) >= 1, 'Marken „von der KI“ an den Antworten');
await bis('Keller / Gründung');
ok(await d.getByText('Baubeschreibung: Keller aus WU-Beton · 80 %').count() === 1, 'Fundstelle mit Sicherheit unter der Frage');
const vorher = await d.locator('.herkunft-ki').count(); await d.getByLabel('Keller / Gründung').click().catch(() => {}); await a.keyboard.press('Escape');
await d.getByRole('button', { name: '← Zurück' }).click(); await a.waitForTimeout(150);
while (!(await d.getByLabel('Wohn-/Nutzfläche in m²').count())) { await d.getByRole('button', { name: '← Zurück' }).click(); await a.waitForTimeout(150); }
const mitKi = await d.locator('.herkunft-ki').count(); await d.getByLabel('Wohn-/Nutzfläche in m²').fill('160'); await a.waitForTimeout(300);
ok((await d.locator('.herkunft-ki').count()) === mitKi - 1, 'von Hand geändert: Marke weg');
await d.getByRole('button', { name: 'Abbrechen' }).click();
ok(!fehler.length, `keine Fehler in der Seite${fehler.length ? ': ' + fehler[0] : ''}`);
await br.close(); ollama.close();
