// Datensicherung außer Haus (Stufe 2, 06.12.2026): eingeschaltet, kommt die neueste Sicherung auf den Dateiserver – ohne eigene
// Freigabe in die der Ablage, Ordner „_Bauportal Datensicherung“; dort bleiben die letzten 14. Gegen den SMB-Testserver, frischer Stand.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim(), DATEN = '/tmp/bp-ablauf-daten';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
mkdirSync(`${DATEN}/sicherung`, { recursive: true });
const name = `bauportal-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Date.now()).slice(-6)}-manuell.dump`;
writeFileSync(`${DATEN}/sicherung/${name}`, Buffer.concat([Buffer.from('PGDMP'), Buffer.alloc(300_000, 7)]));

let a = await ruf('/api/sicherung/aussen');
ok(a.status === 200 && a.d.an === false, 'ab Werk aus');
await bef({ objekt: 'sicherungsziel', art: 'aendern', objektId: '00000000-0000-4000-8000-00000005c4e1', werte: { an: true } });
a = await ruf('/api/sicherung/aussen');
ok(a.d.an === true && /_Bauportal Datensicherung/.test(a.d.ziel) && !a.d.name, 'eingeschaltet: Ziel in der Freigabe der Ablage, noch nichts abgelegt');
a = await ruf('/api/sicherung/aussen', {});
ok(a.status === 200 && a.d.name === name && !a.d.fehler, 'abgelegt: ' + (a.d.fehler || a.d.name));
const dort = `${SMB}/_Bauportal Datensicherung/${name}`;
ok(existsSync(dort) && readFileSync(dort).length === 300_005, 'liegt vollständig auf dem Dateiserver');
ok(/Nach einem Ausfall/.test(readFileSync(`${SMB}/_Bauportal Datensicherung/LIESMICH.txt`, 'utf8')), 'Anleitung für den Ernstfall liegt daneben');
// eigene Freigabe mit falschem Kennwort: klare Auskunft, nichts kaputt
await bef({ objekt: 'sicherungsziel', art: 'aendern', objektId: '00000000-0000-4000-8000-00000005c4e1', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal', ordner: 'NAS/Sicherung' } });
await ruf('/api/sicherung/kennwort', { kennwort: 'falsch' });
a = await ruf('/api/sicherung/aussen', {});
ok(!!a.d.fehler && /Anmeldung|Kennwort|verweigert|nicht erreichbar/.test(a.d.fehler) && a.d.name === name, 'falsches Kennwort: Auskunft, der letzte Stand bleibt: ' + a.d.fehler);
await ruf('/api/sicherung/kennwort', { kennwort: 'geheim-geheim' });
a = await ruf('/api/sicherung/aussen', {});
ok(!a.d.fehler && existsSync(`${SMB}/NAS/Sicherung/${name}`), 'eigene Freigabe mit eigenem Kennwort');
// Dateien, die nur im Bauportal liegen: mit außer Haus gespiegelt und nach einem Ausfall (hier: neuer Start ohne sie) zurückgeholt
{ const pid = randomUUID(), datei = `${DATEN}/originale/${pid}/0123456789abcdef-Notiz.pdf`;
  mkdirSync(`${DATEN}/originale/${pid}`, { recursive: true }); writeFileSync(datei, '%PDF-1.4 Notiz');
  a = await ruf('/api/sicherung/aussen', {});
  const dort = `${SMB}/NAS/Sicherung/Dateien des Bauportals/${pid}/0123456789abcdef-Notiz.pdf`;
  ok(!a.d.fehler && existsSync(dort) && readFileSync(dort, 'utf8') === '%PDF-1.4 Notiz', 'Dateien des Bauportals außer Haus gespiegelt' + (a.d.fehler ? ': ' + a.d.fehler : ''));
  rmSync(datei);
  // Neu gestartet wird genau das Programm, das hier geprüft wird (an seinem Port erkannt), mit denselben Einstellungen – nicht jedes andere, das daneben läuft
  const { spawn } = await import('node:child_process'); const port = new URL(B).port;
  const lies = (nr, was) => { try { return readFileSync(`/proc/${nr}/${was}`, 'utf8').split('\0').filter(Boolean); } catch { return []; } };
  const nr = readdirSync('/proc').find((n) => /^\d+$/.test(n) && lies(n, 'cmdline')[1] === 'dist/server.mjs' && (lies(n, 'environ').find((z) => z.startsWith('PORT=')) ?? 'PORT=8000') === `PORT=${port}`);
  const env = Object.fromEntries(lies(nr, 'environ').map((z) => [z.slice(0, z.indexOf('=')), z.slice(z.indexOf('=') + 1)]));
  const cwd = readlinkSync(`/proc/${nr}/cwd`), aufruf = lies(nr, 'cmdline');
  process.kill(Number(nr)); while (existsSync(`/proc/${nr}`)) await new Promise((r) => setTimeout(r, 200));
  spawn(aufruf[0], aufruf.slice(1), { cwd, env, detached: true, stdio: 'ignore' }).unref();
  await new Promise((r) => setTimeout(r, 6000));
  ok(existsSync(datei) && readFileSync(datei, 'utf8') === '%PDF-1.4 Notiz', 'nach dem Neustart: fehlende Datei von außer Haus zurückgeholt'); }
// Zurückspielen von außer Haus (wie bisher): die Liste dort, die Sicherung wird ins Haus geholt und für den Container der Datenbank bereitgelegt
{ const l = await ruf('/api/sicherung/aussen/liste');
  ok(l.status === 200 && l.d.liste.some((x) => x.name === name && x.groesse === 300_005), 'Sicherungen außer Haus: ' + l.d.liste.map((x) => x.name).join(', '));
  rmSync(`${DATEN}/sicherung/${name}`);
  const z = await ruf('/api/sicherung/zurueckspielen', { name, aussen: true });
  ok(z.status === 200 && readFileSync(`${DATEN}/sicherung/${name}`).length === 300_005 && readFileSync(`${DATEN}/sicherung/.zurueck`, 'utf8') === name && z.d.zurueck.wartet === name,
    'von außer Haus geholt und zum Zurückspielen bereitgelegt');
  rmSync(`${DATEN}/sicherung/.zurueck`); }   // den Container der Datenbank gibt es hier nicht – Zurückspielen selbst: zurueckspielen.mjs

const br = await chromium.launch(); const fehler = [];
const p = await (await br.newContext({ viewport: { width: 1500, height: 950 } })).newPage(); p.on('pageerror', (e) => fehler.push(e.message));
await p.goto(B); await p.getByLabel('Anmeldename').fill('mk'); await p.getByLabel('Kennwort').fill('ein-langes-kennwort'); await p.getByRole('button', { name: 'Anmelden' }).click();
await p.locator('.st-raster').waitFor();
{ const wn = p.getByRole('dialog', { name: 'Was ist neu' }); await p.waitForTimeout(800); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click(); }
await p.locator('.kachel strong', { hasText: /^Verwaltung$/ }).click(); await p.getByRole('tab', { name: 'Datensicherung' }).click(); await p.waitForTimeout(800);
const k = p.locator('aside[aria-label="Außer Haus"]');
ok(/Zuletzt abgelegt: bauportal-/.test(await k.innerText()) && await k.getByText('Jede Sicherung auch außer Haus ablegen').count() === 1, 'Verwaltung: Karte „Außer Haus“ mit Einstellung und Stand');
await p.screenshot({ path: '/tmp/pruef/sicherungaussen.png', fullPage: true });
ok(!fehler.length, 'keine Skriptfehler ' + fehler.join(' | '));
await br.close();
