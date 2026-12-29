// Datensicherung zurückspielen (wie bisher aus der Verwaltung): Rückfrage, der Container der Datenbank spielt ein (hier das Skript aus
// deploy/compose.template.yml gegen die Test-Datenbank), vorher eine Sicherung „vor“; danach neue Kennung, der Server startet neu und
// die offene Seite lädt von selbst neu – mit dem Stand der Sicherung. Frischer Stand.
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { programm } from './_neustart.mjs';
const B = 'http://localhost:8000', DATEN = '/tmp/bp-ablauf-daten', S = `${DATEN}/sicherung`;
const REPO = existsSync(new URL('../../deploy', import.meta.url)) ? new URL('../..', import.meta.url).pathname : readFileSync('/tmp/pruef/bp_repo.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => ({})) }; };
const kontakt = (name) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, objekt: 'kontakt', art: 'anlegen', objektId: randomUUID(), werte: { name } }] });
const kontakte = async () => ((await ruf('/api/schnappschuss')).d.objekte.kontakt ?? []).filter((k) => !k.geloescht).map((k) => k.werte.name);

await kontakt('Vorher GmbH');
mkdirSync(S, { recursive: true });
const name = 'bauportal-20261206-080000-manuell.dump';
execFileSync('pg_dump', ['-h', '/tmp/pg', '-p', '5433', '-U', 'postgres', '-d', 'bp_dev', '-Fc', '-f', `${S}/${name}`]);
await kontakt('Nachher GmbH');
// seit der Sicherung hat ein neues Programm Tabellen dazugelegt, die an den alten hängen (Verweis, Rechte-Funktion) – daran brach das Zurückspielen ab
const sql = (q) => execFileSync('psql', ['-h', '/tmp/pg', '-p', '5433', '-U', 'postgres', '-d', 'bp_dev', '-v', 'ON_ERROR_STOP=1', '-Atc', q], { encoding: 'utf8' }).trim();
sql(`create table o_spaeter (id uuid primary key, kontakt uuid references o_kontakt (id)); alter table o_spaeter enable row level security;
  create policy lesen on o_spaeter for select using (bp_darf('kontakt', 'lesen', null)); create schema spaeter; create view spaeter.namen as select name from public.o_kontakt`);
const rechte = () => sql("select nspacl::text || pg_get_userbyid(nspowner) from pg_namespace where nspname = 'public'"), rechteVorher = rechte();
const server = programm(B);
ok((await kontakte()).includes('Nachher GmbH'), 'nach der Sicherung ein neuer Kontakt');
ok((await ruf('/api/sicherung/zurueckspielen', { name: 'bauportal-20990101-000000-auto.dump' })).status === 409, 'eine Sicherung, die es nicht gibt: abgelehnt');

const br = await chromium.launch(); const fehler = [];
const ctx = await br.newContext({ timezoneId: 'Europe/Berlin', viewport: { width: 1400, height: 900 } });
await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: B }]);
const a = await ctx.newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B + '/?app=verwaltung&ansicht=sicherung'); await a.locator('.sicherung-liste').waitFor();
{ const wn = a.getByRole('dialog', { name: 'Was ist neu' }); await a.waitForTimeout(800); if (await wn.count()) await wn.getByRole('button', { name: 'Gesehen' }).click(); }
const zeile = a.locator('.sicherung-liste li').filter({ hasText: '06.12.2026' });
await zeile.getByRole('button', { name: 'Zurückspielen …' }).click();
const d = a.getByRole('dialog', { name: 'Sicherung zurückspielen' }); await d.waitFor();
ok(/06\.12\.2026, 08:00/.test(await d.innerText()) && /vor dem Zurückspielen/.test(await d.innerText()), 'Rückfrage: Stand, was verloren geht, Sicherung vorher');
await d.getByRole('button', { name: 'Zurückspielen', exact: true }).click(); await d.waitFor({ state: 'detached' });
ok(readFileSync(`${S}/.zurueck`, 'utf8').trim() === name, 'beauftragt: der Name liegt für den Container der Datenbank bereit');
ok(/Wird zurückgespielt/.test(await a.locator('.blatt').innerText()), 'die Seite zeigt: wird zurückgespielt');
ok((await ruf('/api/sicherung/zurueckspielen', { name })).status === 409, 'zweimal gleichzeitig: abgelehnt');
// der Container der Datenbank: genau das Skript aus deploy/compose.template.yml, gegen die Test-Datenbank
const compose = readFileSync(`${REPO}/deploy/compose.template.yml`, 'utf8');
const anf = compose.indexOf('          if [ -e $$S/.zurueck ]; then'), ende = compose.indexOf('            continue\n          fi', anf);
const skript = (compose.slice(anf, ende) + '          fi\n').replaceAll('$$', '$').replaceAll('-U bauportal -d bauportal', '-h /tmp/pg -p 5433 -U postgres -d bp_dev');
const kennungVorher = (await (await fetch(B + '/api/zustand', { headers: { cookie } })).json()).kennung;
execFileSync('sh', ['-c', `S=${S}\n${skript}`], { stdio: 'inherit' });
ok(readFileSync(`${S}/.zurueck-ok`, 'utf8').trim() === name && !existsSync(`${S}/.zurueck`), 'zurückgespielt: ' + (existsSync(`${S}/.zurueck-fehler`) ? readFileSync(`${S}/.zurueck-fehler`, 'utf8') : 'ok'));
ok(readdirSync(S).some((n) => /-vor\.dump$/.test(n)), 'vorher eine Sicherung „vor dem Zurückspielen“');
await a.waitForTimeout(5000);
let weg = false; try { await fetch(B + '/api/zustand'); } catch { weg = true; }
ok(weg, 'der Server hat sich beendet (Docker startet ihn neu)');
await server.starten();
const z = await (await fetch(B + '/api/zustand', { headers: { cookie } })).json();
ok(z.kennung && z.kennung !== kennungVorher, 'neue Kennung der Datenbank');
const k = await kontakte();
ok(k.includes('Vorher GmbH') && !k.includes('Nachher GmbH'), 'Stand der Sicherung: ' + k.join(', '));
ok(sql("select count(*) from pg_class where relname = 'o_spaeter'") === '0' && sql("select count(*) from pg_namespace where nspname = 'spaeter'") === '0' && rechte() === rechteVorher, 'was nach der Sicherung dazukam, ist weg; Rechte am Schema wie vorher');
// die offene Seite merkt die neue Kennung und lädt neu
await a.waitForLoadState('load'); await a.waitForTimeout(6000);
ok(await a.evaluate(() => performance.getEntriesByType('navigation')[0]?.type) === 'reload', 'die offene Seite hat neu geladen');
await a.goto(B + '/?app=verwaltung&ansicht=sicherung'); await a.locator('.sicherung-liste').waitFor();
ok(/Zuletzt zurückgespielt: bauportal-20261206-080000-manuell\.dump/.test(await a.locator('.blatt').first().innerText()) && /vor dem Zurückspielen/.test(await a.locator('.sicherung-liste').innerText()), 'danach: zuletzt zurückgespielt, die Sicherung „vor“ in der Liste');
// eine beschädigte Sicherung: nichts geändert, der Grund steht in der Verwaltung, der Server läuft weiter
writeFileSync(`${S}/bauportal-20261206-070000-manuell.dump`, 'PGDMP kaputt');
ok((await ruf('/api/sicherung/zurueckspielen', { name: 'bauportal-20261206-070000-manuell.dump' })).status === 200, 'beschädigte beauftragt');
execFileSync('sh', ['-c', `S=${S}\n${skript}`]);
await new Promise((r) => setTimeout(r, 4000));
const st = (await ruf('/api/sicherung')).d;
ok(/beschädigt/.test(st.zurueck.fehler) && !st.zurueck.wartet && (await kontakte()).includes('Vorher GmbH'), 'beschädigt: abgelehnt, Server läuft, Stand unverändert – ' + st.zurueck.fehler.slice(0, 80));
// eine Sicherung, der mittendrin Daten fehlen (Inhaltsverzeichnis lesbar): Das Leeren wird mit zurückgenommen
{ const ganz = readFileSync(`${S}/${name}`), kurz = 'bauportal-20261206-060000-manuell.dump', da = () => sql('select count(*) from kern_befehl') + ' ' + sql("select wert from kern_meta where schluessel = 'kennung'");
  const vorher = da(); writeFileSync(`${S}/${kurz}`, ganz.subarray(0, ganz.length - 3000));
  execFileSync('pg_restore', ['--list', `${S}/${kurz}`]);
  ok((await ruf('/api/sicherung/zurueckspielen', { name: kurz })).status === 200, 'abgeschnittene beauftragt');
  execFileSync('sh', ['-c', `S=${S}\n${skript}`]);
  const st = (await ruf('/api/sicherung')).d;
  ok(/fehlgeschlagen/.test(st.zurueck.fehler) && !st.zurueck.wartet && da() === vorher && (await kontakte()).includes('Vorher GmbH'), 'mittendrin abgebrochen: Stand unverändert – ' + st.zurueck.fehler.slice(0, 160)); }
// löschen (wie bisher): mit Rückfrage
{ const z = a.locator('.sicherung-liste li').filter({ hasText: 'vor dem Zurückspielen' }).first();
  await a.goto(B + '/?app=verwaltung&ansicht=sicherung'); await a.locator('.sicherung-liste').waitFor();
  const vorher = readdirSync(S).filter((n) => /-vor\.dump$/.test(n)).length;
  await z.getByRole('button', { name: 'Löschen …' }).click();
  const ld = a.getByRole('dialog', { name: 'Sicherung löschen' }); await ld.getByRole('button', { name: 'Löschen', exact: true }).click(); await ld.waitFor({ state: 'detached' });
  ok(readdirSync(S).filter((n) => /-vor\.dump$/.test(n)).length === vorher - 1, 'eine Sicherung gelöscht'); }
ok(!fehler.length, 'keine Fehler in der Seite ' + fehler.join(' | '));
await br.close();
