// Datensicherung auf OneDrive (Entscheidung 06.12.2026): ab Werk aus; eingeschaltet braucht sie ein Konto und ein Kennwort (mindestens 12 Zeichen);
// ohne eingerichtetes Microsoft 365 steht der Grund im Stand. Die Karte „Auf OneDrive“ unter Verwaltung → Datensicherung. Frischer Stand.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const B = 'http://localhost:8000', DATEN = '/tmp/bp-ablauf-daten', ID = '00000000-0000-4000-8000-00000005c4e2';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
mkdirSync(`${DATEN}/sicherung`, { recursive: true });
writeFileSync(`${DATEN}/sicherung/bauportal-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Date.now()).slice(-6)}-manuell.dump`, Buffer.concat([Buffer.from('PGDMP'), Buffer.alloc(1000, 7)]));

let o = await ruf('/api/sicherung/onedrive');
ok(o.status === 200 && o.d.an === false && o.d.kennwort === false, 'ab Werk aus, ohne Kennwort');
await bef({ objekt: 'sicherung_onedrive', art: 'aendern', objektId: ID, werte: { an: true } });
o = await ruf('/api/sicherung/onedrive');
ok(/Konto/.test(o.d.fehler), 'eingeschaltet ohne Konto: ' + o.d.fehler);
await bef({ objekt: 'sicherung_onedrive', art: 'aendern', objektId: ID, werte: { konto: 'buero@gk3-architektur.de' } });
o = await ruf('/api/sicherung/onedrive', {});
ok(/Kennwort/.test(o.d.fehler) && /OneDrive von buero@gk3-architektur.de › Bauportal Datensicherung/.test(o.d.ziel), 'ohne Kennwort nicht hochgeladen: ' + o.d.fehler);
ok((await ruf('/api/sicherung/onedrive/kennwort', { kennwort: 'kurz' })).status === 400, 'Kennwort zu kurz: abgelehnt');
ok((await ruf('/api/sicherung/onedrive/kennwort', { kennwort: 'ein-sehr-langes-kennwort' })).status === 200, 'Kennwort gespeichert');
o = await ruf('/api/sicherung/onedrive', {});
ok(o.d.kennwort === true && /Microsoft 365 ist noch nicht eingerichtet/.test(o.d.fehler), 'ohne Microsoft 365 steht der Grund im Stand: ' + o.d.fehler);

const br = await chromium.launch(); const ctx = await br.newContext({ viewport: { width: 1400, height: 950 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B + '/?app=verwaltung&ansicht=sicherung'); await a.waitForTimeout(2000);
ok(/Zuletzt nicht hochgeladen: Microsoft 365/.test(await a.locator('body').innerText()) && await a.getByRole('button', { name: 'Kennwort ändern …' }).count() === 1, 'Karte „Auf OneDrive“ mit Stand und Kennwort');
ok(!fehler.length, 'keine Seitenfehler ' + fehler.join(' | '));
await br.close();
