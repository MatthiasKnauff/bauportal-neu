// Ablage aufräumen gegen den SMB-Testserver (wie alledateien.mjs): ein Projektordner mit doppelter Datei, fremdem Kürzel, „_old“ und leerem
// Ordner – die Untersuchung läuft im Hintergrund und findet sie; „Nur dieses Projekt“ sagt nichts über die erste Ebene. Läuft auf frischem Stand.
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
const B = 'http://localhost:8000', SMB = readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const json = { 'content-type': 'application/json' };
const ein = await fetch(`${B}/api/einrichtung`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true }) });
const cookie = ein.headers.get('set-cookie').split(';')[0];
const ruf = async (pfad, body) => { const r = await fetch(B + pfad, body === undefined ? { headers: { cookie } } : { method: 'POST', headers: { ...json, cookie }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json().catch(() => null) }; };
const bef = (b) => ruf('/api/befehle', { befehle: [{ id: randomUUID(), gesehen: 0, ...b }] });
const projekt = (await ruf('/api/schnappschuss')).d.objekte.projekt[0].id;
await bef({ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } });
await ruf('/api/ablage/kennwort', { kennwort: 'geheim-geheim' });
const ordner = `A9${String(Date.now()).slice(-3)} Aufraeumen`;
await bef({ objekt: 'projekt', art: 'aendern', objektId: projekt, werte: { ordner } });
for (const o of ['Pläne', 'Kopie', 'Bautagebuch', 'Leer/Tiefer']) mkdirSync(`${SMB}/${ordner}/${o}`, { recursive: true });
const inhalt = 'gleicher Inhalt ' + Date.now();
writeFileSync(`${SMB}/${ordner}/Pläne/Grundriss.pdf`, inhalt); writeFileSync(`${SMB}/${ordner}/Kopie/Grundriss Kopie.pdf`, inhalt);
writeFileSync(`${SMB}/${ordner}/Pläne/A100 fremd.pdf`, 'x'); writeFileSync(`${SMB}/${ordner}/Bautagebuch/Bericht_old1.pdf`, 'alt');
const s = await ruf('/api/ablagepruefung/start', { projekt });
ok(s.status === 200 && s.d.stand.laeuft, 'Untersuchung gestartet (nur dieses Projekt)');
let d; for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 1000)); d = (await ruf('/api/ablagepruefung')).d; if (!d.stand.laeuft) break; }
const e = d.ergebnis;
ok(!d.stand.laeuft && !d.stand.fehler && e && e.bereich === 'projekt', 'Untersuchung fertig: ' + (d.stand.fehler || `${e?.dateien} Dateien`));
ok(e.funde.doppelt.some((f) => f.zeilen.length === 2 && f.zeilen.some((z) => z.pfad.endsWith('Grundriss Kopie.pdf'))), 'doppelte Datei gefunden');
ok(e.funde.ort.some((f) => /A100/.test(f.text)), 'fremdes Kürzel gefunden');
ok(e.funde.alt.some((f) => f.titel === 'Bericht_old1.pdf'), 'alter Stand gefunden');
ok(e.funde.leer.some((f) => f.zeilen[0].pfad.endsWith('/Leer')), 'leerer Ordner (nur der oberste)');
ok(e.anzahl.verwaist === 0 && e.anzahl.ohne_nr === 0, 'nur ein Projekt: nichts über die erste Ebene');
const k = e.funde.doppelt[0].schluessel;
ok((await ruf('/api/ablagepruefung/ok', { schluessel: k, an: true })).d.ok.includes(k), '„Kein Problem“ gemerkt');
