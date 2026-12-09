// Übernahme aus der Datenbank des bisherigen Bauportals (07.12.2026): eine kleine alte Datenbank (Tabellen wie dort) wird angelegt,
// die Verbindung eingetragen, „AVA“ übernommen – LV mit Titel, Positionen, Bedarf mit GP, Zuschlag, Nachtrag, zwei Angebote mit Preisen,
// Auftrag mit den Preisen der Vergabe. Wiederholt: nichts doppelt, von Hand Geändertes bleibt. Läuft nach f2.mjs
import { chromium } from 'playwright';
import { execSync } from 'node:child_process';
const B = 'http://localhost:8000';
const br = await chromium.launch(); const ok = (b, t) => { console.log((b ? 'ok   ' : 'FEHLT ') + t); if (!b) process.exitCode = 1; }; const fehler = [];
const a = await (await br.newContext({ viewport: { width: 1400, height: 900 } })).newPage(); a.on('pageerror', (e) => fehler.push(e.message));
await a.goto(B); await a.getByLabel('Anmeldename').fill('mk'); await a.getByLabel('Kennwort').fill('ein-langes-kennwort'); await a.getByRole('button', { name: 'Anmelden' }).click();
await a.locator('.st-raster').waitFor();
const S = async () => (await (await a.request.get(B + '/api/schnappschuss')).json()).objekte;
const sql = (q, db = 'altbp_test') => execSync(`psql -h /tmp/pg -p 5433 -U postgres -q -d ${db}`, { input: q });
sql('drop database if exists altbp_test', 'postgres'); sql('create database altbp_test', 'postgres');
const items = [
  { id: 't1', typ: 'titel', oz: '01', kurz: 'Innenputz', lvl: 1 },
  { id: 'v1', typ: 'pos', oz: '01.0005', kurz: 'Vorbemerkung Putz', lang: 'Gilt für alle Positionen.', art: 'T' },
  { id: 'p1', typ: 'pos', oz: '01.0010', kurz: 'Kalkputz Wände', lang: 'Kalkputz, 15 mm', menge: 120.5, einheit: 'm2', art: 'N', ep_s: 24.5, kg: '345' },
  { id: 'p2', typ: 'pos', oz: '01.0020', kurz: 'Eckschienen', menge: 40, einheit: 'm', art: 'E', gb: true, ep_s: 6 },
  { id: 'p3', typ: 'pos', oz: '01.0030', kurz: 'Baustelleneinrichtung', menge: 1, einheit: 'psch', art: 'P', ep_s: 800 },
  { id: 'z1', typ: 'pos', oz: '01.0040', kurz: 'Zuschlag Kleinflächen', einheit: '%', art: 'Z', ep_s: 5, zu: ['p1', 'p2'] },
  { id: 'n1', typ: 'pos', oz: '01.0050', kurz: 'Mehrputz Laibungen', menge: 12, einheit: 'm', art: 'N', nt: 'NT 1', nt_status: 'beauftragt', nt_grund: 'Laibungen vergessen' },
];
const q = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'`;
sql(`create table projects(id integer primary key, name text); create table contacts(id integer primary key, name text);
create table ava_lv(id integer primary key, project_id integer, nr text default '', name text default '', gewerk text default '', status text default 'entwurf', data text default '{}', vergabe text default '{}', archived integer default 0);
create table ava_angebot(id integer primary key, lv_id integer, contact_id integer, bieter text default '', eingang text default '', preise text default '{}', nachlass real default 0, skonto real default 0, notiz text default '', nachlass_eur real default 0, skonto_tage integer default 0, daten text default '{}');
insert into projects values (7, 'Altprojekt'); insert into contacts values (11, 'Putz Abel'), (12, 'Putz Kunz');
insert into ava_lv values (3, 7, '02', 'Putzarbeiten', 'Putz- und Stuckarbeiten', 'vergeben', ${q({ items, vorbem: 'Allgemeine Vorbemerkung' })}, ${q({ angebot_id: 21, contact_id: 11, datum: '2026-10-02', preise: { p1: 22, p2: 5.5, p3: 750, z1: 4, n1: 9 } })}, 0);
insert into ava_angebot values (21, 3, 11, 'Putz Abel', '2026-09-20', ${q({ p1: 23, p2: 5.5, p3: 750, z1: 4 })}, 2, 3, 'günstigstes', 0, 14, ${q({ nummer: 'A-77' })}),
  (22, 3, 12, 'Putz Kunz', '2026-09-21', ${q({ p1: 26, p2: 7, p3: 900 })}, 0, 0, '', 0, 0, '{}');`);
// im neuen Bauportal: Projekt und Kontakte wie aus der Übernahme des Bautagebuchs
const b = (objekt, werte) => ({ id: crypto.randomUUID(), gesehen: 0, objekt, art: 'anlegen', objektId: crypto.randomUUID(), werte });
await a.request.post(B + '/api/befehle', { data: { befehle: [b('projekt', { name: 'Altprojekt', status: 'aktiv', kennung: 'alt:projekt:7' }),
  b('kontakt', { name: 'Putz Abel', art: 'firma', kennung: 'alt:kontakt:11' }), b('kontakt', { name: 'Putz Kunz', art: 'firma', kennung: 'alt:kontakt:12' })] } });
await a.waitForTimeout(600);
ok((await a.request.post(B + '/api/altdb/zugang', { data: { host: '/tmp/pg', port: 5433, datenbank: 'altbp_test', benutzer: 'postgres', kennwort: 'x' } })).ok(), 'Verbindung eingetragen');
const z = await (await a.request.post(B + '/api/altdb/pruefen', { data: {} })).json();
ok(z.je?.ava === 3, `Verbindung prüfen: ${JSON.stringify(z.je)}`);
const uebernehmen = async () => { const v = await (await a.request.post(B + '/api/altdb/bereich/ava', { data: {} })).json(); if (v.token) { const r = await a.request.post(B + '/api/uebernehmen', { data: { token: v.token } }); if (!r.ok()) console.log('FEHLT Übernahme: ' + await r.text()); } await a.waitForTimeout(800); return v; };
const v1 = await uebernehmen();
ok(v1.je?.lv?.neu === 1 && v1.je?.lv_position?.neu === 7 && v1.je?.angebot?.neu === 2 && v1.je?.nachtrag?.neu === 1, `Vorschau: ${JSON.stringify(v1.je)} ${v1.hinweise?.join(' ')}`);
let s = await S();
const lv = s.lv.find((x) => x.werte.kennung === 'altdb:lv:3'), pos = s.lv_position.filter((x) => x.werte.lv === lv?.id && !x.geloescht);
const p = (oz) => pos.find((x) => x.werte.oz === oz)?.werte ?? {};
ok(lv && lv.werte.nummer === '02' && lv.werte.status === 'vergeben' && lv.werte.vorbemerkungen === 'Allgemeine Vorbemerkung', 'LV: Nummer, Stand, Vorbemerkung');
ok(p('01').art === 'titel' && p('01.0005').art === 'hinweis' && p('01.0010').art === 'normal' && p('01.0010').menge === 120.5 && p('01.0010').ep === 24.5, 'Titel, Hinweis, Position mit Menge und Schätzpreis');
ok(p('01.0020').art === 'bedarf' && p('01.0020').mit_gp === true && p('01.0030').art === 'pauschal', 'Bedarf mit GP, Pauschal');
const zu = String(p('01.0040').zuschlag_auf).split(',');
ok(p('01.0040').art === 'zuschlag' && zu.length === 2 && zu.every((id) => pos.some((x) => x.id === id)), 'Zuschlag verweist auf die neuen Positionen');
const nt = s.nachtrag.find((x) => x.werte.lv === lv?.id);
ok(nt && nt.werte.stand === 'beauftragt' && p('01.0050').nachtrag === nt.id, 'Nachtrag beauftragt, Position hängt daran');
const auf = s.angebot.find((x) => x.werte.lv === lv?.id && x.werte.beauftragt === true);
const preis = (ang, oz) => s.angebot_preis.find((x) => x.werte.angebot === ang?.id && x.werte.position === pos.find((y) => y.werte.oz === oz)?.id)?.werte.ep;
ok(auf && auf.werte.auftragsdatum === '2026-10-02' && auf.werte.nachlass === 2 && auf.werte.skonto_tage === 14 && auf.werte.nummer === 'A-77', 'Auftrag: Datum, Nachlass, Skonto, Angebotsnummer');
ok(preis(auf, '01.0010') === 22 && preis(auf, '01.0050') === 9, 'Auftrag mit den Preisen der Vergabe (auch für den Nachtrag)');
const kunz = s.angebot.find((x) => x.werte.lv === lv?.id && x.werte.beauftragt !== true);
ok(preis(kunz, '01.0010') === 26, 'zweites Angebot mit seinen Preisen');
// von Hand geändert, dann noch einmal übernehmen: nichts doppelt, Handänderung bleibt
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'lv_position', art: 'aendern', objektId: pos.find((x) => x.werte.oz === '01.0010').id, werte: { kurztext: 'Kalkputz Wände (von Hand)' } }] } });
await a.waitForTimeout(500);
const v2 = await uebernehmen();
s = await S();
ok(s.lv.filter((x) => x.werte.kennung === 'altdb:lv:3' && !x.geloescht).length === 1 && s.lv_position.filter((x) => x.werte.lv === lv?.id && !x.geloescht).length === 7, `wiederholt: nichts doppelt (${JSON.stringify(v2.je?.lv_position)})`);
ok(s.lv_position.find((x) => x.werte.oz === '01.0010' && x.werte.lv === lv?.id).werte.kurztext === 'Kalkputz Wände (von Hand)', 'von Hand Geändertes bleibt');
// To-dos und Wiki: Personen über den Namen (das Konto „admin“ gibt es hier nicht), Projekt über die Kennung; geprüft → Prüfung
sql(`create table users (id int, name text);
insert into users values (1, 'admin'), (3, 'Matthias');
create table todo (id int, titel text, notiz text, project_id int, faellig text, prio int, personen text, mail int, status text, erstellt text, erstellt_von int, erstellt_name text, erledigt text, erledigt_name text, geaendert text, erinnerung text);
insert into todo values (1, 'Angebot Dach anfragen', 'bis Freitag', 7, '2026-12-10', 1, '[3]', 0, 'offen', '2026-12-01', 3, 'Matthias', '', '', '', '2t'),
  (2, 'Nur für admin', '', null, '', 0, '[1]', 0, 'erledigt', '2026-11-01', 1, 'admin', '2026-11-05T10:00:00', 'admin', '', 'tag');
create table wiki_eintrag (id int, kapitel text, titel text, text text, stichworte text, quelle text, projekt_id int, status text, autor int, created text, updated text, deleted text, projekte text, pruefer int, warten int);
insert into wiki_eintrag values (5, 'Abdichtung', 'Sockel abdichten', 'Sockel  immer mit Kehle.', 'Sockel,  Abdichtung, sockel', 'Bericht 3', null, 'geprueft', 3, '2026-11-13T10:00:00', '2026-11-14T10:00:00', '', '[{"id": 7, "name": "Altprojekt"}]', 3, 0);`);
const bereich = async (id) => { const v = await (await a.request.post(B + `/api/altdb/bereich/${id}`, { data: {} })).json(); if (v.token) await a.request.post(B + '/api/uebernehmen', { data: { token: v.token } }); await a.waitForTimeout(600); return v; };
const t1 = await bereich('todo'), w1 = await bereich('wiki');
s = await S();
const ich = s.benutzer.find((x) => x.werte.anmeldename === 'mk');
await a.request.post(B + '/api/befehle', { data: { befehle: [{ id: crypto.randomUUID(), gesehen: 0, objekt: 'benutzer', art: 'aendern', objektId: ich.id, werte: { name: 'Matthias' } }] } });
await a.waitForTimeout(400);
await bereich('todo'); s = await S();
const td = (k) => s.aufgabe.find((x) => x.werte.kennung === k)?.werte ?? {};
const projekt = s.projekt.find((x) => x.werte.kennung === 'alt:projekt:7');
ok(td('altdb:todo:1').titel === 'Angebot Dach anfragen' && td('altdb:todo:1').faellig === '2026-12-10' && td('altdb:todo:1').prio === true && td('altdb:todo:1').erinnerung === '2t' && td('altdb:todo:1').projekt === projekt?.id, 'To-do: Titel, Fälligkeit, wichtig, Erinnerung, Projekt');
ok(td('altdb:todo:1').personen === ich.id, 'To-do: Person über den Namen');
ok(td('altdb:todo:2').erledigt === true && td('altdb:todo:2').erledigt_am === '2026-11-05' && !td('altdb:todo:2').personen && t1.hinweise?.some((h) => h.includes('admin')), 'To-do nur für „admin“: erledigt, ohne Person, mit Hinweis');
const we = s.wiki_eintrag.find((x) => x.werte.kennung === 'altdb:wiki:5');
ok(we && we.werte.kapitel === 'Abdichtung' && we.werte.stichworte === 'Sockel, Abdichtung' && we.werte.projekte === projekt?.id, `Wiki: Kapitel, Stichwörter vereinheitlicht, Projekt (${we?.werte.stichworte})`);
ok(s.wiki_pruefung.some((x) => x.werte.eintrag === we?.id), 'Wiki: geprüft → Prüfung');
const w2 = await bereich('wiki');
ok(w2.je?.wiki_eintrag?.unveraendert === 1 && w2.je?.wiki_eintrag?.geaendert === 0 && w2.je?.wiki_pruefung?.unveraendert === 1, `Wiki wiederholt: unverändert (${JSON.stringify(w2.je)})`);
// Büro (09.12.2026): Anschrift (nur Leeres), Logo, Stempel, je Person Signatur und Unterschrift; wiederholt nichts doppelt
const png = await a.screenshot({ clip: { x: 0, y: 0, width: 60, height: 30 } }), b64 = png.toString('base64');
sql(`create table settings (key text primary key, value text); insert into settings values ('office_name', 'GK3 Test'), ('co_street', 'Teststraße 1'), ('co_city', 'Essen');
create table buero_logo (id int, daten bytea, ext text, geaendert text); insert into buero_logo values (1, decode('${png.toString('hex')}', 'hex'), '.png', 'x');
create table bp_store (key text primary key, data text, updated text, updated_by text);
insert into bp_store values ('stempel:pruef', '${b64}', '', ''), ('konto:3', '{"mailsignatur": "Gruß {name}", "funktion": "Bauleitung"}', '', ''), ('konto:1', '{"funktion": "x"}', '', ''), ('signatur:3', '${b64}', '', '');`);
const bu1 = await bereich('buero'); s = await S();
const buero = Object.values(s.buero)[0]?.werte ?? s.buero[0]?.werte ?? {};
ok(bu1.je?.stempel?.neu === 1 && bu1.je?.benutzer?.geaendert === 1 && bu1.hinweise?.some((h) => h.includes('admin')), `Büro-Vorschau: ${JSON.stringify(bu1.je)} ${bu1.hinweise?.join(' ')}`);
ok(buero.strasse === 'Teststraße 1' && buero.ort === 'Essen' && !!buero.logo, `Büro: Anschrift und Logo (${JSON.stringify({ strasse: buero.strasse, ort: buero.ort, logo: buero.logo })})`);
ok((await a.request.get(B + '/api/buero/datei/logo')).ok(), 'Logo liegt als Bürodatei');
const st = s.stempel?.find((x) => x.werte.name === 'Prüfstempel');
ok(st && st.werte.verhaeltnis === 2 && (await a.request.get(B + '/api/bild/' + st.werte.bild)).ok(), 'Prüfstempel mit Bild');
const ich2 = s.benutzer.find((x) => x.werte.anmeldename === 'mk')?.werte ?? {};
ok(ich2.mailsignatur === 'Gruß {name}' && ich2.funktion === 'Bauleitung', 'Signatur und Funktion der Person');
ok((await a.request.get(B + '/api/konto/unterschrift')).ok(), 'gespeicherte Unterschrift der Person');
const bu2 = await bereich('buero'); s = await S();
ok(bu2.je?.stempel?.neu === 0 && s.stempel.filter((x) => x.werte.name === 'Prüfstempel' && !x.geloescht).length === 1 && bu2.je?.benutzer?.geaendert === 0, `Büro wiederholt: nichts doppelt (${JSON.stringify(bu2.je)})`);
ok(!fehler.length, 'keine JS-Fehler ' + fehler.join(' | '));
await br.close();
