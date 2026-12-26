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
ok(e.funde.alt.some((f) => f.zeilen[0].pfad.endsWith('Bericht_old1.pdf') && f.aktion?.art === 'loeschen'), 'alter Stand („_old1“) mit Vorschlag „in den Papierkorb“');
ok(e.funde.leer.some((f) => f.zeilen[0].pfad.endsWith('/Leer')), 'leerer Ordner (nur der oberste)');
ok(e.anzahl.verwaist === 0 && e.anzahl.ohne_nr === 0, 'nur ein Projekt: nichts über die erste Ebene');
const k = e.funde.doppelt[0].schluessel;
ok((await ruf('/api/ablagepruefung/ok', { schluessel: k, an: true })).d.ok.includes(k), '„Kein Problem“ gemerkt');
await ruf('/api/ablagepruefung/ok', { schluessel: k, an: false });

// neu nach Mock (07.12.2026): ausgewählte Projekte, nur geänderte Ordner, tiefe Suche, Empfehlung ausführen und zurück
import { existsSync } from 'node:fs';
writeFileSync(`${SMB}/${ordner}/Pläne/Notiz.txt`, 'Abschlagsrechnung Nr. 4 – Rechnungsnummer 4711');
mkdirSync(`${SMB}/${ordner}/2. Ausschreibung`, { recursive: true }); mkdirSync(`${SMB}/${ordner}/4. Rechnungen`, { recursive: true });
writeFileSync(`${SMB}/${ordner}/2. Ausschreibung/AR-4.txt`, 'Dach Meier\nAbschlagsrechnung Nr. 4\nRechnungsnummer 4711');
await ruf('/api/ablagepruefung/start', { projekte: [projekt], zeitraum: 'tag', nurGeaendert: true, tief: true });
for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 1000)); d = (await ruf('/api/ablagepruefung')).d; if (!d.stand.laeuft) break; }
const n = d.ergebnis;
ok(n.nurGeaendert && n.tief && n.geaendert.some((g) => g.ordner === ordner && g.dateien >= 5), 'geänderter Ordner mit Anzahl der Dateien: ' + JSON.stringify(n.geaendert));
const r4 = n.funde.inhalt.find((f) => f.titel === 'AR-4.txt');
ok(r4 && r4.tief && r4.aktion?.ziel === '4. Rechnungen', 'tiefe Suche: Rechnung im Ordner der Ausschreibung → „4. Rechnungen“');
const dp = n.funde.doppelt.find((f) => f.aktion);
ok(dp && dp.aktion.art === 'loeschen' && /Papierkorb/.test(dp.rat), 'Empfehlung mit Schritt: Kopie in den Papierkorb');
const weg = `${SMB}/${ordner}/${dp.aktion.pfade[0]}`;
const x = await ruf('/api/ablagepruefung/ausfuehren', { schluessel: [dp.schluessel, r4.schluessel] });
ok(x.status === 200 && x.d.erledigt.includes(dp.schluessel) && x.d.zurueck === 2, 'ausgeführt: ' + JSON.stringify(x.d).slice(0, 160));
ok(!existsSync(weg) && existsSync(`${SMB}/${ordner}/_Papierkorb/${dp.aktion.pfade[0]}`) && existsSync(`${SMB}/${ordner}/4. Rechnungen/AR-4.txt`), 'Kopie im Papierkorb, Rechnung verschoben');
const z = await ruf('/api/ablagepruefung/zurueck', {});
ok(z.status === 200 && existsSync(weg) && existsSync(`${SMB}/${ordner}/2. Ausschreibung/AR-4.txt`) && !z.d.erledigt.length, '„Zurück“ holt beides wieder');
// „Kein Problem“ gilt, bis sich die Datei ändert
const kf = n.funde.ort.find((f) => /A100/.test(f.text)), ka = kf.schluessel, kp = kf.zeilen[0].pfad.split('/').slice(1).join('/');
ok((await ruf('/api/ablagepruefung/ok', { schluessel: ka, an: true })).d.ok.includes(ka), '„Kein Problem“ an der Datei mit fremdem Kürzel');
await new Promise((r) => setTimeout(r, 1100)); writeFileSync(`${SMB}/${ordner}/${kp}`, 'geändert');
await ruf('/api/ablagepruefung/start', { projekte: [projekt], zeitraum: 'tag' });
for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 1000)); d = (await ruf('/api/ablagepruefung')).d; if (!d.stand.laeuft) break; }
ok(d.ergebnis.funde.ort.some((f) => f.schluessel === ka) && !d.ok.includes(ka), 'Datei geändert: der Fund ist wieder da');

// Vorabsuche (08.12.2026): eine höchstens 24 Stunden alte Suche über alles sagt, in welchen Ordnern sich etwas getan hat – die anderen
// liest die nächste Suche nicht neu; „Alles neu lesen“ liest doch alles
// (auf einem frischen Test-Dateiserver ist jede Datei von heute – übernommen werden dann nur die leeren Ordner, gelesen wird höchstens die neue Datei mehr)
const warten = async () => { for (let i = 0; i < 90; i++) { await new Promise((r) => setTimeout(r, 1000)); d = (await ruf('/api/ablagepruefung')).d; if (!d.stand.laeuft) break; } return d; };
await ruf('/api/ablagepruefung/start', { zeitraum: 'tag' }); let v = await warten();
const gelesen = v.ergebnis.dateien;
ok(!v.ergebnis.vorab && v.vorab && v.ergebnis.uebersprungen >= 1, 'Suche über alles: selbst gelesen, die Vorabsuche ist gemerkt');
writeFileSync(`${SMB}/${ordner}/Pläne/Nachtrag.pdf`, 'neu');
await ruf('/api/ablagepruefung/start', { zeitraum: 'tag' }); v = await warten();
ok(v.ergebnis.vorab?.ordner >= 1 && v.ergebnis.dateien <= gelesen + 1 && v.ergebnis.geaendert.some((g) => g.ordner === ordner && g.dateien >= 1),
  `zweite Suche: Ordner ohne Änderung aus der Vorabsuche übernommen (${v.ergebnis.vorab?.ordner}), gelesen ${v.ergebnis.dateien} statt ${gelesen} Dateien`);
ok(v.ergebnis.funde.doppelt.some((f) => f.zeilen.some((z) => z.pfad.startsWith(ordner + '/'))), 'die Funde im geänderten Ordner sind dieselben');
await ruf('/api/ablagepruefung/start', { zeitraum: 'tag', frisch: true }); v = await warten();
ok(!v.ergebnis.vorab && v.ergebnis.dateien >= gelesen, '„Alles neu lesen“ liest wieder alles');
await ruf('/api/ablagepruefung/start', { zeitraum: 'tag', nurGeaendert: false }); v = await warten();
ok(!v.ergebnis.vorab, 'ohne „nur in Ordnern mit Änderungen“ wird nichts übernommen');
