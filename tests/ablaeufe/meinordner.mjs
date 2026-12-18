// Pläne & Dateien → „Mein Ordner“ wie bisher (GO 19.11.2026): in Mein Konto einen Unterordner der Benutzerordner wählen (Vorschlag: der
// eigene Name), dann in Pläne & Dateien unter „Benutzerordner“ wie „Alle Dateien“ – auch Kopieren aus dem Projekt in den eigenen Ordner
// (andere Freigabe). Läuft auf frischem Stand mit SMB-Testserver (Freigaben PROJEKTE und BENUTZER, wie alledateien.mjs)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
const projekt = (await ruf('/api/schnappschuss')).d.objekte.projekt[0].id;
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
const ordner = `mein-${Date.now()}`, ich = `Matthias`;
await bef({ objekt: 'projekt', art: 'aendern', objektId: projekt, werte: { ordner } });
mkdirSync(`${SMB}/${ordner}/Pläne`, { recursive: true }); writeFileSync(`${SMB}/${ordner}/Pläne/Liste.txt`, 'aus dem Projekt');
const BEN = `${SMB}_benutzer`; mkdirSync(`${BEN}/${ich}`, { recursive: true }); mkdirSync(`${BEN}/Jemand anderes`, { recursive: true });
writeFileSync(`${BEN}/${ich}/Notiz.txt`, 'meins'); if (existsSync(`${BEN}/${ich}/Liste.txt`)) throw new Error('alter Stand');
ok((await ruf('/api/ablage/alle?projekt=ich')).status === 409, 'ohne gewählten Ordner: keine Liste');

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1500, height: 950 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B + '/?app=dateien&ansicht=ich'); await a.waitForTimeout(1500);
while (await a.locator('.fenster-hinter').count()) { await a.keyboard.press('Escape'); await a.waitForTimeout(300); const x = a.getByRole('button', { name: /Schließen|Später|Verstanden|Gesehen/ }).first(); if (await x.count()) await x.click().catch(() => {}); }
{ const nav = (await a.locator('.platz-links .ansichten-nav').first().innerText()).replace(/\s+/g, ' ');
  ok(/Dateien[\s\S]*Mein Ordner/.test(nav) && !/Benutzerordner/.test(nav), 'links „Mein Ordner“ im Abschnitt Dateien, ohne eigenen Kasten (18.12.2026) – ' + nav.slice(0, 200)); }
ok(await a.getByRole('button', { name: 'In Mein Konto festlegen' }).count() === 1, 'ohne Ordner: „In Mein Konto festlegen“');
await a.getByRole('button', { name: 'In Mein Konto festlegen' }).click(); await a.waitForTimeout(1500);
const vor = a.getByRole('button', { name: `„${ich}“ übernehmen` });
ok(await vor.count() === 1, 'Mein Konto: Vorschlag ist der Ordner mit dem eigenen Namen');
await vor.click(); await a.waitForTimeout(800);
ok((await ruf('/api/meinordner')).d?.ordner === ich, 'gewählt: Matthias');
ok((await ruf('/api/meinordner', { ordner: '../projekte' })).status === 400, 'kein freier Pfad – nur Ordner der Benutzerordner');
await a.goto(B + '/?app=dateien&ansicht=ich'); await a.waitForTimeout(2000);
ok(await a.locator('.kachelliste-eintrag', { hasText: 'Notiz.txt' }).count() === 1, 'Mein Ordner zeigt die eigene Datei');
ok(/Alle Dateien\s*1/.test(await a.locator('.alle-baum').innerText()), 'Ordnerbaum: oben „Alle Dateien“ (der Name des Ordners steht nicht noch einmal da)');
// aus dem Projekt kopieren (Strg+C) und im eigenen Ordner einfügen (Strg+V) – über zwei Freigaben
await a.locator('.projektwahl-knopf').click(); await a.getByRole('option').first().click(); await a.waitForTimeout(500);
await a.locator('.platz-links .ansichten-nav').getByText('Alle Dateien', { exact: true }).click(); await a.waitForTimeout(2000);
await a.locator('.kachelliste-eintrag', { hasText: 'Liste.txt' }).click(); await a.keyboard.press('Control+c');
await a.locator('.platz-links').getByText('Mein Ordner', { exact: true }).click(); await a.waitForTimeout(2000);
await a.locator('.kachelliste-eintrag', { hasText: 'Notiz.txt' }).click(); await a.keyboard.press('Control+v'); await a.waitForTimeout(2500);
ok(existsSync(`${BEN}/${ich}/Liste.txt`) && existsSync(`${SMB}/${ordner}/Pläne/Liste.txt`), 'Strg+C im Projekt, Strg+V in Mein Ordner: kopiert (Original bleibt)');
ok(await a.locator('.kachelliste-eintrag', { hasText: 'Liste.txt' }).count() === 1, 'steht gleich in der Liste');
await a.getByRole('button', { name: /Zurück/ }).first().click(); await a.waitForTimeout(2500);
ok(!existsSync(`${BEN}/${ich}/Liste.txt`), 'Rückgängig nimmt die Kopie wieder weg (in den Papierkorb des eigenen Ordners)');
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
