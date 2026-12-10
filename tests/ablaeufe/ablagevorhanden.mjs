// Ablegen (Fehler 10.12.2026, Bild von Matthias): heißt der Ordner im Projekt „A481 8. Fotos + Bautagebuch“, zeigt das Fenster vor dem Speichern
// genau diesen – nicht „8. Fotos + Bautagebuch (wird angelegt)“ daneben. Dieselbe Abbildung wie beim Speichern.
import fs from 'node:fs';
const B = 'http://localhost:8000', SMB = fs.readFileSync('/tmp/pruef/smb.txt', 'utf8').trim();
const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; };
const r = await fetch(B + '/api/anmelden', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anmeldename: 'mk', kennwort: 'ein-langes-kennwort' }) });
const h = { cookie: r.headers.get('set-cookie').split(';')[0], 'content-type': 'application/json' };
const p = (await (await fetch(B + '/api/schnappschuss', { headers: h })).json()).objekte.projekt[0];
const bef = (befehle) => fetch(B + '/api/befehle', { method: 'POST', headers: h, body: JSON.stringify({ befehle: befehle.map((x) => ({ id: crypto.randomUUID(), gesehen: 0, ...x })) }) });
await bef([{ objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '\\\\127.0.0.1:4456\\projekte', benutzer: 'bauportal' } },
  { objekt: 'projekt', art: 'aendern', objektId: p.id, werte: { ordner: '2026-02 Vorhanden' } }]);
await fetch(B + '/api/ablage/kennwort', { method: 'POST', headers: h, body: JSON.stringify({ kennwort: 'geheim-geheim' }) });
fs.mkdirSync(`${SMB}/2026-02 Vorhanden/A481 8. Fotos + Bautagebuch/Bautagebuch`, { recursive: true });
const v = async (o) => (await (await fetch(`${B}/api/ablage/vorhanden?projekt=${p.id}&ordner=${encodeURIComponent(o)}`, { headers: h })).json()).ordner;
ok(await v('8. Fotos + Bautagebuch/Bautagebuch') === 'A481 8. Fotos + Bautagebuch/Bautagebuch', 'Kürzel vorn: der vorhandene Ordner');
ok(await v('8. Fotos + Bautagebuch/Neu') === 'A481 8. Fotos + Bautagebuch/Neu', 'nur was fehlt, käme neu dazu');
ok(await v('9. Pläne') === '9. Pläne', 'gibt es nicht: wie in der Regel');
