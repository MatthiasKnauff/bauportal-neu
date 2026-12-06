// Lesefassung des Wikis (wie bisher die Wiki-Sicherung): „Büro/Wiki/Wiki des Büros.html“ in der Ablage – nach Kapiteln, mit Stand der
// Prüfung; neu abgelegt nur, wenn sich etwas geändert hat, die vorige wandert in „_Papierkorb“. Frischer Stand mit SMB-Testserver.
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
const W = `${SMB}/Büro/Wiki`; rmSync(W, { recursive: true, force: true });
const ich = (await ruf('/api/schnappschuss')).d.objekte.benutzer.find((x) => x.werte.anmeldename === 'mk');
const id = randomUUID();
await bef({ objekt: 'wiki_eintrag', art: 'anlegen', objektId: id, werte: { kapitel: 'Abdichtung', titel: 'Kellerwand <Kehle>', text: 'Kehle ausrunden.\nDann streichen.' } });
await bef({ objekt: 'wiki_eintrag', art: 'anlegen', objektId: randomUUID(), werte: { kapitel: 'Ausbau', text: 'Randstreifen erst nach dem Belag abschneiden.' } });
await bef({ objekt: 'wiki_pruefung', art: 'anlegen', objektId: randomUUID(), werte: { eintrag: id, fassung: '', von: ich.id, am: '2026-12-06' } });
const r = await ruf('/api/wiki/lesefassung', {});
const datei = `${W}/Wiki des Büros.html`, h = existsSync(datei) ? readFileSync(datei, 'utf8') : '';
ok(r.status === 200 && r.d.abgelegt && /<h2[^>]*>Abdichtung<\/h2>/.test(h) && /<h2[^>]*>Ausbau<\/h2>/.test(h), 'Lesefassung abgelegt, nach Kapiteln');
ok(/Kellerwand &lt;Kehle&gt;/.test(h) && /Kehle ausrunden\.<br>Dann streichen\./.test(h) && /Randstreifen erst nach dem Belag abschneiden\./.test(h) && !/<script/i.test(h), 'Titel (sonst aus dem Text), Absätze, nichts Ausführbares');
ok(/noch nicht geprüft/.test(h), 'Stand der Prüfung steht dabei');
await bef({ objekt: 'wiki_eintrag', art: 'aendern', objektId: id, werte: { text: 'Kehle ausrunden, dann zweimal streichen.' } });
await ruf('/api/wiki/lesefassung', {});
ok(/zweimal streichen/.test(readFileSync(datei, 'utf8')) && existsSync(`${W}/_Papierkorb`) && readdirSync(`${W}/_Papierkorb`).length === 1, 'geändert: neue Fassung, die vorige im Papierkorb');
rmSync(W, { recursive: true, force: true });
