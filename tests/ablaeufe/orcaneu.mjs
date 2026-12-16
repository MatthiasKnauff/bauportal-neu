// Neues LV aus einer ORCA-Projektdatei (13.12.2026): „+ LV“ → „Aus einer Datei“ → .ava → LVs per Häkchen wählen, je LV die Angebotspreise.
// Das Lesen der Datei (Server, server/ava.ts) ist eigens geprüft; hier antwortet ein nachgebautes Projekt (keine echten Projektdateien im Repo).
import { chromium } from 'playwright';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1600, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
const zeile = (id, oz, art, kurztext, menge, einheit, preise = {}) => ({ id, oz, ozOrca: oz, art, kurztext, langtext: '', menge, einheit, preise });
const projekt = { name: 'Testprojekt', gewerke: [
  { id: 'g1', oz: '71', name: 'Rohbau ORCA', bieter: [{ nr: 1, name: 'Firma A', datum: '', summe: 500, guenstig: true }, { nr: 2, name: 'Firma B', datum: '', summe: 700, guenstig: false }],
    zeilen: [zeile('z1', '01', 'titel', 'Erdarbeiten', null, ''), zeile('z2', '01.0010', 'normal', 'Aushub', 10, 'm3', { 1: 50, 2: 70 }), zeile('z3', '01.0010a', 'hinweis', 'Hinweis zum Aushub', null, '')],
    nachtraege: [{ titel: 'Nachtrag 1 Mehraushub', zeilen: [{ kurztext: 'Mehraushub', langtext: 'Boden Klasse 3', menge: 5, einheit: 'm3', ep: 55 }] }] },
  { id: 'g2', oz: '72', name: 'Dach ORCA', bieter: [], zeilen: [zeile('y1', '01', 'titel', 'Dach', null, ''), zeile('y2', '01.0010', 'normal', 'Ziegel', 100, 'm2')] },
  { id: 'g3', oz: '73', name: 'Leer', bieter: [], zeilen: [] }] };
await a.route('**/api/ava/orca', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(projekt) }));
await a.goto('http://localhost:8000'); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
{ const g = a.getByRole('dialog', { name: 'Was ist neu' }).getByRole('button', { name: 'Gesehen' }); if (await g.count()) await g.click(); }
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option', { name: /Musterprojekt/ }).click();
await a.locator('.kopf .marke').click(); await a.locator('.kachel').filter({ has: a.locator('strong', { hasText: /^Ausschreibung & Abrechnung$/ }) }).click();
await a.getByRole('tab', { name: 'Leistungsverzeichnis', exact: true }).click(); await a.waitForTimeout(300);
await a.getByRole('toolbar', { name: 'Menüleiste' }).getByRole('button', { name: 'LV', exact: true }).click();
const d = a.getByRole('dialog', { name: 'Neues Leistungsverzeichnis' }); await d.waitFor();
ok(/ORCA/.test(await d.innerText()), '„Aus einer Datei“ nennt ORCA');
await d.getByText('Aus einer Datei', { exact: true }).click();
const wahl = a.waitForEvent('filechooser'); await d.getByRole('button', { name: 'Datei wählen …' }).click();
const fc = await wahl; ok((await fc.element().getAttribute('accept'))?.includes('.ava'), 'Dateiwahl nimmt .ava');
await fc.setFiles({ name: 'Projekt.ava', mimeType: 'application/octet-stream', buffer: Buffer.from('x') });
const o = a.getByRole('dialog', { name: /ORCA einlesen/ }); await o.waitFor(); await o.locator('.orca-wahl li').first().waitFor();
ok(await o.locator('.orca-wahl li').count() === 2, 'nur LVs mit Positionen stehen zur Wahl');
ok(await o.getByRole('button', { name: /LVs? anlegen/ }).isDisabled(), 'ohne Häkchen nichts anzulegen');
await o.locator('.orca-wahl li', { hasText: 'Rohbau ORCA' }).getByRole('checkbox').first().check();
ok(await o.locator('.orca-wahl li', { hasText: 'Rohbau ORCA' }).getByRole('checkbox', { name: /mit Nachträgen \(1\)/ }).isChecked(), '„mit Nachträgen (1)“ vorgewählt');
const preis = o.locator('.orca-wahl li', { hasText: 'Rohbau ORCA' }).locator('.auswahlliste-knopf');
ok(/Firma A/.test(await preis.innerText()), 'vorgewählt: das günstigste Angebot');
await preis.click(); await a.getByRole('option', { name: /Firma B/ }).click();
await o.getByRole('button', { name: '1 LV anlegen' }).click(); await o.waitFor({ state: 'detached' });
await a.waitForTimeout(800);
await a.locator('.lvt-lv', { hasText: 'Rohbau ORCA' }).first().waitFor({ timeout: 5000 }); ok(true, 'LV „Rohbau ORCA“ angelegt');
ok(await a.locator('.lvt-lv', { hasText: 'Dach ORCA' }).count() === 0, 'nicht gewähltes LV bleibt weg');
{ const r = a.locator('.lvt-lv:not(.offen)', { hasText: 'Rohbau ORCA' }); if (await r.count()) await r.first().click(); await a.waitForTimeout(400); }
const t = await a.locator('.lvt-zeile', { hasText: 'Aushub' }).first().innerText();
ok(/70/.test(t), `Preis von Firma B übernommen: ${t.replace(/\s+/g, ' ').slice(0, 120)}`);
ok(await a.locator('.lvt-zeile', { hasText: 'Hinweis zum Aushub' }).count() > 0, 'Hinweistext mit übernommen');
// Nachträge des ORCA-Auftrags (16.12.2026): „mit Nachträgen“ vorgewählt – als Nachtrag N1, beauftragt, mit dem Auftragspreis
{ const S = (await (await a.request.get('http://localhost:8000/api/schnappschuss')).json()).objekte;
  const lv = S.lv.find((x) => !x.geloescht && x.werte.name === 'Rohbau ORCA'), nt = lv && S.nachtrag.find((x) => !x.geloescht && x.werte.lv === lv.id);
  const np = nt && S.lv_position.find((x) => !x.geloescht && x.werte.nachtrag === nt.id && x.werte.art === 'normal');
  ok(nt?.werte.nummer === 'N1' && nt?.werte.stand === 'beauftragt' && np?.werte.ep === 55 && np?.werte.menge === 5 && /orca/.test(String(np?.werte.herkunft)), `Nachtrag aus ORCA: ${nt?.werte.nummer} ${nt?.werte.stand}, ${np?.werte.kurztext} ${np?.werte.ep}`); }
ok(!fehler.length, fehler.length ? `JavaScript-Fehler: ${fehler.join(' | ')}` : 'keine JavaScript-Fehler');
await br.close();
