// „Keine externe KI“ am Projekt (Vorgabe der Bauherrschaft): der KI-Ausgang lehnt eine externe KI für dieses Projekt ab, bevor etwas
// hinausgeht (kein Eintrag im Protokoll); die KI im Büro bleibt. In der Oberfläche steht die externe KI dort gar nicht zur Wahl. Läuft nach f2.mjs
import { execFileSync } from 'node:child_process';
const B = 'http://localhost:8000';
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const cookie = r.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const x = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) }); return { status: x.status, d: await x.json() }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: crypto.randomUUID(), gesehen: 0, ...b }] });
const psql = (sql) => execFileSync('psql', ['-h', '/tmp/pg', '-p', '5433', '-U', 'postgres', '-d', 'bp_dev', '-qtAc', sql], { encoding: 'utf8' }).trim();
const ki = crypto.randomUUID();
await bef({ objekt: 'ki_anbindung', art: 'anlegen', objektId: ki, werte: { name: 'Claude', art: 'claude', modell: 'claude-test', aktiv: true } });
const pr = (await ruf('/api/schnappschuss')).d.objekte.projekt[0].id;
await bef({ objekt: 'projekt', art: 'aendern', objektId: pr, werte: { ki_extern_aus: true } });
const vorher = psql(`select count(*) from kern_ki_ausgang where anbindung_id = '${ki}'`);
const t = await ruf('/api/ki/text', { anbindung: ki, aufgabe: 'glaetten', text: 'Bodenplatte betoniert', projekt: pr });
ok(t.status === 409 && /externe KI abgeschaltet \(Vorgabe der Bauherrschaft\)/.test(t.d.fehler), 'Projekt mit „Keine externe KI“: abgelehnt – ' + t.d.fehler);
ok(psql(`select count(*) from kern_ki_ausgang where anbindung_id = '${ki}'`) === vorher, 'nichts hinausgegangen (kein Eintrag im Protokoll)');
const t2 = await ruf('/api/ki/text', { anbindung: ki, aufgabe: 'glaetten', text: 'Bodenplatte betoniert' });
ok(!/Bauherrschaft/.test(t2.d.fehler ?? ''), 'ohne Projekt gilt die Vorgabe nicht (' + (t2.d.fehler ?? 'ok') + ')');
await bef({ objekt: 'projekt', art: 'aendern', objektId: pr, werte: { ki_extern_aus: false } });
const t3 = await ruf('/api/ki/text', { anbindung: ki, aufgabe: 'glaetten', text: 'Bodenplatte betoniert', projekt: pr });
ok(!/Bauherrschaft/.test(t3.d.fehler ?? ''), 'Vorgabe aufgehoben: es geht wieder (' + (t3.d.fehler ?? 'ok') + ')');
