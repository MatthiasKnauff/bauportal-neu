// Wiki (wie bisher): „Dateien …“ in der Karte eines Eintrags → Ordner „Büro/Wiki/<Titel>“ auf dem Dateiserver, Hineinziehen legt dort ab.
// Läuft auf frischem Stand mit SMB-Testserver.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
const WO = `${SMB}/Büro/Wiki/Abdichtung Kellerwand`;
rmSync(WO, { recursive: true, force: true });   // Stand früherer Läufe
const id = randomUUID();
await bef({ objekt: 'wiki_eintrag', art: 'anlegen', objektId: id, werte: { kapitel: 'Rohbau', titel: 'Abdichtung Kellerwand', text: 'Kehle vor dem Anstrich ausrunden.' } });

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
await ctx.addInitScript(() => { try { localStorage.setItem('bp.dateien.form', 'liste'); } catch { /* */ } });
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B + '/?app=wiki&ansicht=eintraege'); await a.waitForTimeout(1500);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden|Gesehen/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
await a.locator('.platz-mitte tbody tr:not([aria-hidden])', { hasText: 'Abdichtung Kellerwand' }).click(); await a.waitForTimeout(800);
await a.getByRole('button', { name: 'Dateien …' }).click(); await a.waitForTimeout(2500);
ok(existsSync(WO) && /Abdichtung Kellerwand/.test(await a.locator('.alle-baum').innerText()), 'Karte → „Dateien …“: Ordner „Büro/Wiki/Abdichtung Kellerwand“ angelegt und gezeigt');
await a.evaluate(() => { const dt = new DataTransfer(); dt.items.add(new File(['Skizze'], 'Kehle.txt', { type: 'text/plain' }));
  for (const t of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true })); });
await a.waitForTimeout(2500);
ok(existsSync(`${WO}/Kehle.txt`) && await a.getByRole('row', { name: /Kehle\.txt/ }).count() === 1, 'hineingezogen: im Ordner des Eintrags abgelegt und gleich in der Liste');
ok((await ruf('/api/schnappschuss')).d.objekte.wiki_eintrag.find((x) => x.id === id)?.werte.ordner === 'Abdichtung Kellerwand', 'Ordner am Eintrag festgehalten (Umbenennen des Titels trennt die Dateien nicht)');
// wie bisher: Einträge per Drag & Drop in ein anderes Kapitel ziehen
await bef({ objekt: 'wiki_eintrag', art: 'anlegen', objektId: randomUUID(), werte: { kapitel: 'Ausbau', titel: 'Estrich Randstreifen', text: 'Randstreifen erst nach dem Belag abschneiden.' } });
await a.goto(B + '/?app=wiki&ansicht=eintraege'); await a.waitForTimeout(1500);
await a.locator('.platz-mitte tbody tr:not([aria-hidden])', { hasText: 'Abdichtung Kellerwand' }).dragTo(a.locator('.platz-links').getByText('Ausbau', { exact: true }));
await a.waitForTimeout(800);
ok((await ruf('/api/schnappschuss')).d.objekte.wiki_eintrag.find((x) => x.id === id)?.werte.kapitel === 'Ausbau', 'auf das Kapitel „Ausbau“ gezogen: Kapitel geändert');
ok(fehler.length === 0, 'keine Seitenfehler ' + fehler.join(' | '));
await br.close();
