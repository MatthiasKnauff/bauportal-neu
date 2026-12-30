// Tests gegen eine echte Datenbank: Kern, Protokoll, Rechte, Versionen, Übernahme (IFC, Assistent, Kataloge),
// Druckwerk, KI, Wetter, Fotos und der Server als Ganzes. Ohne grüne Tests baut die Pipeline kein Image.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { register } from '../src/module';
import { kontakt } from '../src/module/adressen/beipackzettel';
import { Eingabefehler, kartenFolge, leerwert, mengenSumme, pruefeFeld, pruefeModell, pruefeWerte, type Werte } from '../src/kern/modell';
import { angabe as angabeModell } from '../src/module/gebaeudemodell/wissenmodell';
import { sammelfilter } from '../src/kern/modul';
import { rolleId } from '../src/kern/rechte';
import { rollenregelnAnmelden } from '../src/server/bereich';
import { ketteVon } from '../src/kern/loeschkette';
import { bauteil } from '../src/module/gebaeudemodell/beipackzettel';
import { anwenden, gegenbefehle, type Befehl, type Zeile } from '../src/kern/befehl';
import { SYSTEM, alsBenutzer, schemaAnlegen, verbinden, type Absender, type Db } from '../src/server/db';
import { Ablehnung, befehlAusfuehren, befehleSeit, schnappschuss } from '../src/server/protokoll';
import { festeKennung, grundausstattung } from '../src/server/grundausstattung';
import { anmelden, ersteinrichtung, kennwortSetzen, notfallzugang, pruefwertUebernehmen } from '../src/server/anmeldung';
import { baueServer as baueServerEcht } from '../src/server/server';
import { versionKopieren, versionsregelnAnmelden } from '../src/server/versionen';
import { gebaeudemodellRegelnAnmelden } from '../src/server/gebaeudemodell';
import { gebaeudewissenRegelnAnmelden, nachbarn, postgisDa } from '../src/server/gebaeudewissen';
import { darstellungRegelnAnmelden } from '../src/server/darstellung';
import { rechteck } from '../src/module/gebaeudewissen/geometrie';
import { aussagenAusZeilen, belegeAusZeilen, geltung, type Zustand } from '../src/module/gebaeudewissen/aussagen';
import { bauzeit, haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import { BAUSTOFF } from '../src/module/gebaeudewissen/stoffe';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { DACH_AUSSEN, VARIANTEN, VORLAGE_FENSTER, VORLAGE_FENSTERAUSBAU, VORLAGE_RUECKBAU, VORLAGE_WDVS, hausAus, katalogAus, positionenAus, positionsnummern } from '../src/module/gebaeudewissen/haus';
import { durchstich } from '../src/module/gebaeudewissen/wand';
import { modellZeilen, postenAus } from '../src/module/baukosten/rechnen';
import { KALKZEMENT, RECHENWERTE, abbruchVorlagen, bodenParkett, bodenTeppich, fensterReich, reich, rueckbauRaum, stoff, vorlageFenster, vorlageFensterausbau, vorlageRueckbau, vorlageWdvs } from './wissendaten';
import { erinnerungsregelnAnmelden } from '../src/server/erinnerung';
import { postfachregelnAnmelden } from '../src/server/postfach';
import { kostengruppeNummer } from '../src/module/gebaeudemodell/beipackzettel';
import { uWert } from '../src/module/waermeschutz/physik';
import { fehlt, rechenmodell, typVonArt } from '../src/module/waermeschutz/regeln';
import { geheimnisLesen, geheimnisSetzen } from '../src/server/ablage';
import { einrichtungAusUmgebung } from '../src/server/einrichtungumgebung';
import { LISTEN_NACHLAUF } from '../src/server/fensterliste';
import { nachlaufEinrichten } from '../src/server/nachlauf';
import { geloeschteZu, planen, staendeZu } from '../src/server/ifc';
import { seiteBauen } from '../src/server/druck';
import { kiText } from '../src/server/ki';
import { katalogPlanen, katalogePlanen } from '../src/server/updates';
import { modelleNachrechnen } from '../src/server/nachrechnen';
import { QUELLE_FLAECHEN } from '../src/module/gebaeudewissen/flaechen';
import { wetterFuer, wetterlage } from '../src/server/wetter';
import { fotoAblegen } from '../src/server/foto';
import { aufbauText } from '../src/server/aufbau';
import { altAnmelden, altFotosHolen, altdatenLesen, altdatenPlanen } from '../src/server/altdaten';
// @ts-expect-error – Werkzeug in reinem JavaScript
import { aufbauLesen } from '../tools/aufbau.mjs';
import { existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { anonymisieren, klartext } from '../src/kern/anonym';
import { createServer } from 'node:http';
import { schaetzen } from '../src/module/gebaeudemodell/schaetzung';
import { gebaeude as gebaeudeModell } from '../src/module/gebaeudemodell/beipackzettel';
import { vorgangAusfuehren } from '../src/server/protokoll';
import { ERRECHNETE } from '../src/server/darstellung';
import { alsAussagen, aussageFelder, istEingabe } from '../src/module/gebaeudewissen/eingabe';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { projektnummerVerwenden } from '../src/kern/werttext';
// die Tests hier rechnen mit Projektnummern („A481 Neubau“) – der Schalter des Büros ist dafür an (Vorgabe ist aus: tests/ablageordner.test.ts)
projektnummerVerwenden(true); process.env.BUERO_PROJEKTNUMMER = '1';
// der Server liest den Schalter beim Start aus dem Büro (dort: aus) – für die Tests danach wieder an
const baueServer: typeof baueServerEcht = async (o) => { const app = await baueServerEcht(o); projektnummerVerwenden(true); return app; };
import path from 'node:path';

const DATEN = mkdtempSync(path.join(tmpdir(), 'bp-daten-'));
process.env.DATEN_PFAD = DATEN;
after(() => rmSync(DATEN, { recursive: true, force: true }));

versionsregelnAnmelden(register);
gebaeudemodellRegelnAnmelden();
gebaeudewissenRegelnAnmelden();
darstellungRegelnAnmelden();
erinnerungsregelnAnmelden();
rollenregelnAnmelden();
postfachregelnAnmelden();

const BASIS = process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5433/postgres';

async function frischeDb(vorher?: (db: Db) => Promise<void>): Promise<{ db: Db; weg: () => Promise<void> }> {
  const name = 'bp_test_' + randomUUID().replace(/-/g, '');
  const admin = new pg.Client({ connectionString: BASIS });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();
  const url = new URL(BASIS); url.pathname = '/' + name;
  const db = verbinden(url.toString());
  if (vorher) await vorher(db);
  for (let i = 0; i < 2; i++) {   // zweiter Lauf darf nichts ändern
    await schemaAnlegen(db, register);
    await grundausstattung(db, register);
  }
  return { db, weg: async () => {
    await db.end();
    const a = new pg.Client({ connectionString: BASIS });
    await a.connect(); await a.query(`drop database ${name} with (force)`); await a.end();
  } };
}

const bef = (teil: Partial<Befehl>): Befehl => ({ id: randomUUID(), objekt: 'kontakt', art: 'aendern', objektId: randomUUID(), gesehen: 0, ...teil });
const tun = (db: Db, wer: Absender, teil: Partial<Befehl>) => alleTun(db, wer, [teil]);
/** Wie ein Gerät sendet: Was über das Gebäude gesagt wird, geht als Aussage oder Beziehung mit Beleg (eingabe.ts) – mit dem am Befehl genannten,
 *  sonst mit „Angabe in der Prüfung“ (Stufe A); ohne gewählten Zustand gilt es für „Geplant“. Ein Vorgang. */
async function alleTun(db: Db, wer: Absender, teile: Partial<Befehl>[], zustand: Zustand = 'ziel') {
  const zeilen = async (sql: string, werte: unknown[]): Promise<Zeile[]> => (await db.query(sql, werte)).rows.map((r) => ({ id: r.id as string, geloescht: r.geloescht as boolean, werte: r as Werte }));
  const liste: Befehl[] = [];
  for (const b of teile.map(bef)) {
    const m = register.modell(b.objekt), { beleg, herkunft: _h, herkunftFelder: _f, ...v } = b;
    const da = m && ERRECHNETE.has(m.name) && b.art === 'aendern' ? (await zeilen(`select * from o_${m.name} where id = $1`, [b.objektId]))[0] : undefined;
    if (!m || !ERRECHNETE.has(m.name) || !istEingabe(m, v, da) || !(aussageFelder(m, v.werte).length)) { liste.push(b); continue; }
    const projekt = String(v.werte?.projekt ?? da?.werte.projekt ?? '');
    let quelle = beleg ?? (await zeilen("select * from o_beleg where projekt = $1 and kennung = 'pruefung'", [projekt]))[0]?.id;
    if (!quelle) { quelle = randomUUID(); await befehlAusfuehren(db, register, wer, bef({ objekt: 'beleg', art: 'anlegen', objektId: quelle, werte: { projekt, quelle: 'Angabe in der Prüfung', methode: 'gemessen', stufe: 'A', kennung: 'pruefung' } })); }
    const aussagen = await zeilen('select * from o_angabe where traeger = $1 and not geloescht', [b.objektId]), beziehungen = await zeilen('select * from o_beziehung where von = $1 and not geloescht', [b.objektId]);
    liste.push(...alsAussagen(m, v, { zeile: () => da, aussagen: () => aussagen, beziehungen: () => beziehungen, quelle: (x) => x, neueKennung: randomUUID }, { beleg: quelle, zustand }).befehle.map(bef));
  }
  return vorgangAusfuehren(db, register, wer, liste);
}
/** Werte von früher: So schrieben Eingänge, bevor es die Aussagen gab – und so überträgt sie das Programm (Übernahme, Kopie einer Version). */
const wieFrueher = (db: Db, wer: Absender, teile: Partial<Befehl>[]) => vorgangAusfuehren(db, register, wer, teile.map(bef), true);

async function leute(db: Db): Promise<Record<'admin' | 'leitung' | 'bau' | 'mit' | 'gast', Absender>> {
  const aus: Record<string, Absender> = {};
  for (const [kurz, rolle] of [['admin', 'admin'], ['leitung', 'bueroleitung'], ['bau', 'bauleitung'], ['mit', 'mitarbeiter'], ['gast', 'gast']] as const) {
    const id = randomUUID();
    await tun(db, SYSTEM, { objekt: 'benutzer', art: 'anlegen', objektId: id, werte: { name: kurz, anmeldename: kurz, rolle: rolleId(rolle) } });
    aus[kurz] = { id, name: kurz };
  }
  return aus as never;
}

test('Modell: Prüfung der Eingaben', () => {
  const w = pruefeWerte(kontakt, { name: '  Dach   GmbH ', email: 'info@dach.de' }, true);
  assert.equal(w.name, 'Dach GmbH');
  assert.equal(w.art, 'firma');
  assert.equal(w.ort, '');
  assert.throws(() => pruefeWerte(kontakt, { name: '' }, true), Eingabefehler);
  assert.throws(() => pruefeWerte(kontakt, { email: 'keine-adresse' }, false), Eingabefehler);
  assert.throws(() => pruefeWerte(kontakt, { anrede: 'gibtsnicht' }, false), Eingabefehler);
  assert.deepEqual(pruefeWerte(kontakt, { art: '  Planer:in ' }, false), { art: 'Planer:in' }, 'eigene Kontaktart');
  assert.throws(() => pruefeWerte(kontakt, { unbekannt: 'x' }, false), Eingabefehler);
  assert.deepEqual(pruefeWerte(kontakt, { ort: 'Essen' }, false), { ort: 'Essen' });
});

test('Feldart „baustein“: die Kennung eines Eintrags, dessen Objekt ein Nachbarfeld nennt', () => {
  const traeger = angabeModell.felder.find((f) => f.name === 'traeger')!;
  assert.deepEqual([traeger.art, traeger.artFeld, leerwert(traeger)], ['baustein', 'traeger_art', null]);
  const id = 'A3B1C2D4-0000-4000-8000-00000000ABCD';
  assert.equal(pruefeFeld(traeger, id), id.toLowerCase());
  assert.equal(pruefeFeld(traeger, ''), null);
  assert.throws(() => pruefeFeld(traeger, 'wand-nord'), /Ungültiger Verweis/);
  // ohne das Nachbarfeld mit der Art ist das Modell falsch beschrieben
  pruefeModell(angabeModell);
  assert.throws(() => pruefeModell({ ...angabeModell, felder: angabeModell.felder.map((f) => (f.name === 'traeger' ? { ...f, artFeld: 'gibt_es_nicht' } : f)) }), /Baustein ohne Feld für seine Art/);
});

test('Summe der Menge je Einheit, Sammelfilter aus dem Modell', () => {
  const menge = bauteil.felder.find((f) => f.name === 'menge')!;
  assert.deepEqual(mengenSumme([{ menge: 8.13, einheit: 'm2' }, { menge: 3.02, einheit: 'm2' }, { menge: null, einheit: 'm2' }], menge), [{ einheit: 'm2', summe: 11.15, anzahl: 2 }]);
  assert.equal(mengenSumme([{ menge: 1, einheit: 'm2' }, { menge: 2, einheit: 'stk' }], menge).length, 2);
  const f = sammelfilter(bauteil, ['art', 'geschoss']).map((x) => x.feld);
  // ab Werk stehen vier Spalten da (dazu „Im Zustand“ aus der Ansicht); gefiltert wird trotzdem nach allem (28.12.2026)
  assert.deepEqual(bauteil.felder.filter((x) => x.inListe && !x.verborgen).map((x) => x.name), ['name', 'geschoss', 'menge', 'aufbau']);
  assert.ok(['lage', 'zustand', 'kostengruppe', 'einheit'].every((x) => f.includes(x)) && !f.includes('art') && !f.includes('projekt') && !f.includes('version') && !f.includes('name'));
});

test('Rückgängig: „doch nicht erledigt“ zurückgenommen – das frühere Datum kommt mit', () => {
  const z: Zeile = { id: 'x', geloescht: false, werte: { erledigt: true, erledigt_am: '2025-11-01' } }, felder = [{ name: 'erledigt' }, { name: 'erledigt_am', stempelVon: 'erledigt' }];
  const v = { objekt: 'aufgabe', art: 'aendern' as const, objektId: 'x', werte: { erledigt: false } };
  assert.deepEqual(gegenbefehle(z, v, felder).map((g) => g.werte), [{ erledigt: true, erledigt_am: '2025-11-01' }]);
  assert.deepEqual(gegenbefehle({ ...z, werte: { erledigt: false, erledigt_am: '' } }, { ...v, werte: { erledigt: true } }, felder).map((g) => g.werte), [{ erledigt: false }]);
});

test('Befehle: anwenden und Gegenbefehl heben sich auf', () => {
  const id = randomUUID();
  let z: Zeile | undefined = anwenden(undefined, { art: 'anlegen', objektId: id, werte: { name: 'A', ort: 'Essen' } });
  const aend = { objekt: 'kontakt', art: 'aendern' as const, objektId: id, werte: { ort: 'Bochum' } };
  const gegen = gegenbefehle(z, aend);
  z = anwenden(z, aend);
  assert.equal(z!.werte.ort, 'Bochum');
  for (const g of gegen) z = anwenden(z, g);
  assert.equal(z!.werte.ort, 'Essen');
  z = anwenden(z, { art: 'loeschen', objektId: id });
  assert.equal(z!.geloescht, true);
});

test('Ein Befehl mit zwei Werten, von denen nur einer gerechnet ist: Der andere ist von Hand und verliert seine Herkunft – wie am Server', () => {
  const id = 'v1', m = 'gebaeudemodell'; let z: Zeile | undefined = anwenden(undefined, { art: 'anlegen', objektId: id, werte: { leute: 2, dauer: 11 }, herkunft: m });
  z = anwenden(z, { art: 'aendern', objektId: id, werte: { leute: 4, dauer: 6 }, herkunft: m, herkunftFelder: ['dauer'] });
  assert.deepEqual([z?.werte, z?.herkunft], [{ leute: 4, dauer: 6 }, { dauer: m }]);
});

test('Beleg je Wert: ein Befehl kennzeichnet seine Felder, eine Eingabe ohne Beleg nimmt ihn weg, Rückgängig bringt Herkunft und Beleg zurück', () => {
  const id = randomUUID(), plan = randomUUID(), ortstermin = randomUUID();
  // angelegt aus dem Plan: Der Beleg gilt für die gelieferten, nicht leeren Felder
  let z: Zeile | undefined = anwenden(undefined, { art: 'anlegen', objektId: id, werte: { name: 'Außenwand Nord', menge: 23.5, material: '' }, beleg: plan });
  assert.deepEqual(z!.beleg, { name: plan, menge: plan });
  // vor Ort nachgemessen: nur die Menge bekommt den neuen Beleg
  z = anwenden(z, { art: 'aendern', objektId: id, werte: { menge: 24.1 }, beleg: ortstermin });
  assert.deepEqual(z!.beleg, { name: plan, menge: ortstermin });
  // geschätzt (Herkunft, kein Beleg): der Beleg der Menge ist weg, die Herkunft steht da
  const geschaetzt = { objekt: 'bauteil', art: 'aendern' as const, objektId: id, werte: { menge: 25, name: 'Außenwand N' }, herkunft: 'geschaetzt' };
  const zurueck = gegenbefehle(z, geschaetzt);
  assert.equal(zurueck.length, 2, 'je Beleg des alten Werts ein Befehl');
  z = anwenden(z, geschaetzt);
  assert.equal(z!.beleg, undefined);
  assert.deepEqual(z!.herkunft, { menge: 'geschaetzt', name: 'geschaetzt' });
  // Rückgängig: Werte, Belege und (keine) Herkunft wie vorher; Wiederholen: wieder geschätzt
  const wieder = zurueck.flatMap((g) => gegenbefehle(z, g));
  for (const g of zurueck) z = anwenden(z, g);
  assert.deepEqual([z!.werte.menge, z!.werte.name, z!.beleg, z!.herkunft], [24.1, 'Außenwand Nord', { name: plan, menge: ortstermin }, undefined]);
  for (const g of wieder) z = anwenden(z, g);
  assert.deepEqual([z!.werte.menge, z!.beleg, z!.herkunft], [25, undefined, { menge: 'geschaetzt', name: 'geschaetzt' }]);
  // von Hand ohne Beleg: nimmt die Kennzeichnung des Felds
  z = anwenden(z, { art: 'aendern', objektId: id, werte: { menge: 26 } });
  assert.deepEqual(z!.herkunft, { name: 'geschaetzt' });
});

test('Protokoll: anlegen, ändern, löschen, doppelte Befehle, Ablehnung', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const id = randomUUID();
    const a = bef({ art: 'anlegen', objektId: id, werte: { name: 'Dach GmbH', ort: 'Essen' } });
    const p1 = await befehlAusfuehren(db, register, admin, a);
    assert.equal((await befehlAusfuehren(db, register, admin, a)).seq, p1.seq, 'gleicher Befehl wirkt nur einmal');
    await tun(db, admin, { objektId: id, werte: { telefon: '0201 1' }, gesehen: p1.seq });
    await assert.rejects(tun(db, admin, { objektId: id, werte: { name: '' } }), Eingabefehler);
    await assert.rejects(tun(db, admin, { objektId: randomUUID(), werte: { ort: 'x' } }), Ablehnung);
    await assert.rejects(tun(db, admin, { art: 'anlegen', objektId: id, werte: { name: 'x' } }), Ablehnung);
    await assert.rejects(befehlAusfuehren(db, register, admin, { ...a, id: randomUUID(), objekt: 'gibtsnicht' }), Ablehnung);
    const p3 = await tun(db, admin, { art: 'loeschen', objektId: id });
    const s = await schnappschuss(db, register, admin);
    assert.equal(s.stand, p3.seq);
    assert.equal(p3.seq, p1.seq + 2, 'abgelehnte Befehle stehen nicht im Protokoll');
    assert.deepEqual(s.objekte.kontakt!.map((k) => [k.werte.name, k.werte.telefon, k.geloescht]), [['Dach GmbH', '0201 1', true]]);

    // Wer das Protokoll von vorn abspielt, kommt beim selben Stand an wie die Datenbank – für jedes Objekt.
    const zeilen = new Map<string, Zeile>();
    for (const b of await befehleSeit(db, admin, 0)) { const z = anwenden(zeilen.get(b.objektId), b); if (z) zeilen.set(z.id, z); }
    const alle = Object.values(s.objekte).flat().sort((x, y) => x.id.localeCompare(y.id));
    assert.deepEqual([...zeilen.values()].sort((x, y) => x.id.localeCompare(y.id)), alle);
  } finally { await weg(); }
});

test('Gleichzeitige Änderungen: verschiedene Felder fließen zusammen, gleiches Feld – der Letzte gewinnt mit Hinweis', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung: anna, bau: ben } = await leute(db);
    const id = randomUUID();
    const p1 = await tun(db, anna, { art: 'anlegen', objektId: id, werte: { name: 'Dach GmbH', telefon: '1' } });
    const g = p1.seq;   // Anna und Ben kennen beide diesen Stand und ändern gleichzeitig.
    const p2 = await tun(db, anna, { objektId: id, werte: { telefon: '2' }, gesehen: g });
    const p3 = await tun(db, ben, { objektId: id, werte: { ort: 'Essen' }, gesehen: g });
    assert.equal(p2.ueberschrieben, undefined);
    assert.equal(p3.ueberschrieben, undefined, 'anderes Feld: kein Konflikt');
    const p4 = await tun(db, ben, { objektId: id, werte: { telefon: '3' }, gesehen: g });
    assert.deepEqual(p4.ueberschrieben, { telefon: { wert: '2', von: anna.name, vonId: anna.id } });
    const p5 = await tun(db, anna, { objektId: id, werte: { telefon: '4' }, gesehen: p4.seq });
    assert.equal(p5.ueberschrieben, undefined, 'wer den neuen Stand kannte, überschreibt nichts unbemerkt');
    const k = (await schnappschuss(db, register, anna)).objekte.kontakt![0]!;
    assert.deepEqual([k.werte.telefon, k.werte.ort], ['4', 'Essen']);
  } finally { await weg(); }
});

test('Befehl ohne Stand (vom Server geschrieben): kein gleichzeitiges Überschreiben (Fehler 15.12.2026, „gelesen“ beim Öffnen einer Mail)', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung: anna, bau: ben } = await leute(db);
    const id = randomUUID();
    await tun(db, anna, { art: 'anlegen', objektId: id, werte: { name: 'Dach GmbH', telefon: '1' } });
    const { gesehen: _g, ...ohne } = bef({ objektId: id, werte: { telefon: '2' } });
    const p = await befehlAusfuehren(db, register, ben, ohne);
    assert.equal(p.ueberschrieben, undefined, 'ohne Stand gilt der jetzige Stand');
  } finally { await weg(); }
});

test('Nullzeichen in einem Text: der Befehl wird abgelehnt, nicht die ganze Sendung (Fehler 15.12.2026, ORCA-Langtext)', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung: anna } = await leute(db);
    await assert.rejects(befehlAusfuehren(db, register, anna, bef({ art: 'anlegen', objektId: randomUUID(), werte: { name: 'Dach\u0000GmbH' } })), (e: Error) => e instanceof Ablehnung && /Nullzeichen/.test(e.message));
    // „\\u0000“ als getippter Text ist kein Nullzeichen; ein beim Kürzen halbiertes Emoji (28.12.2026: die Sendung scheiterte, das Gerät schickte sie endlos neu) fällt weg
    for (const [ein, aus] of [['Pfad C:\\u0000', 'Pfad C:\\u0000'], ['Dach 🏠🏠'.slice(0, -1), 'Dach 🏠'], ['\udc00Dach \\ud83d', 'Dach \\ud83d']] as [string, string][]) {
      const id = randomUUID(); await befehlAusfuehren(db, register, anna, bef({ art: 'anlegen', objektId: id, werte: { name: ein } }));
      assert.equal((await db.query('select name from o_kontakt where id = $1', [id])).rows[0].name, aus);
    }
  } finally { await weg(); }
});

test('Rollen selbst anlegen, Ausnahme je Person, Bereiche der Verwaltung, alle Projekte je Rolle (28.11.2026)', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin, leitung, mit } = await leute(db);
    const darf = (wer: Absender, obj: string, art: string) => alsBenutzer(db, wer, async (c) => (await c.query('select bp_darf($1, $2, null) as ok', [obj, art])).rows[0].ok as boolean);
    // Rollen ab Werk sind da, Bereiche ab Werk: Büroleitung ändert das Büro, sonst nur Administrator:innen
    assert.equal((await db.query('select count(*)::int as n from o_rolle')).rows[0].n, 8);   // mit Teamleitung, Geschäftsführung und Projektassistenz (05.12.2026)
    assert.ok(await darf(leitung, 'bereich:buero', 'schreiben') && !(await darf(leitung, 'bereich:ablage', 'lesen')) && !(await darf(mit, 'bereich:buero', 'lesen')));
    assert.ok(await darf(mit, 'app:bautagebuch', 'lesen'), 'Kachel ab Werk an');
    // eigene Rolle als Kopie der Mitarbeiter:in – nur die Administrator:in
    const pr = randomUUID();
    await assert.rejects(tun(db, leitung, { objekt: 'rolle', art: 'anlegen', objektId: pr, werte: { titel: 'Praktikum' } }), /Recht/);
    await tun(db, admin, { objekt: 'rolle', art: 'anlegen', objektId: pr, werte: { titel: 'Praktikum' } });
    for (const r of (await db.query('select objekt, lesen, schreiben, loeschen from o_recht where rolle = $1 and not geloescht', [rolleId('mitarbeiter')])).rows)
      await tun(db, admin, { objekt: 'recht', art: 'anlegen', werte: { rolle: pr, objekt: r.objekt, lesen: r.lesen, schreiben: r.schreiben, loeschen: r.loeschen } });
    const p = randomUUID();
    await tun(db, admin, { objekt: 'benutzer', art: 'anlegen', objektId: p, werte: { name: 'Pia', anmeldename: 'pia', rolle: pr } });
    const pia = { id: p, name: 'Pia' };
    assert.ok(await darf(pia, 'kontakt', 'schreiben'), 'Rechte der Kopie gelten');
    await assert.rejects(tun(db, admin, { objekt: 'rolle', art: 'loeschen', objektId: pr }), /Benutzer/, 'Rolle mit Personen bleibt');
    await assert.rejects(tun(db, admin, { objekt: 'rolle', art: 'loeschen', objektId: rolleId('gast') }), /ab Werk/);
    // Ausnahme nur für Pia: Kontakte nicht ändern – die Rolle bleibt, wie sie ist
    const aus = randomUUID();
    await tun(db, admin, { objekt: 'recht', art: 'anlegen', objektId: aus, werte: { benutzer: p, objekt: 'kontakt', lesen: true, schreiben: false, loeschen: false } });
    assert.ok(!(await darf(pia, 'kontakt', 'schreiben')) && await darf(pia, 'kontakt', 'lesen'));
    await assert.rejects(tun(db, pia, { art: 'anlegen', werte: { name: 'x' } }), /Recht/);
    await tun(db, admin, { objekt: 'recht', art: 'loeschen', objektId: aus });
    assert.ok(await darf(pia, 'kontakt', 'schreiben'), 'ohne Ausnahme wieder wie die Rolle');
    // Alle Projekte je Rolle (wie bisher „Alle Projekte sehen“)
    const alle = (wer: Absender) => alsBenutzer(db, wer, async (c) => (await c.query('select bp_alle_projekte() as ok')).rows[0].ok as boolean);
    assert.ok(!(await alle(pia)) && await alle(leitung) && await alle(admin));
    await tun(db, admin, { objekt: 'rolle', objektId: pr, werte: { alle_projekte: true } });
    assert.ok(await alle(pia));
  } finally { await weg(); }
});

test('Viele Befehle in einem Vorgang: Rechte und Zeilen werden je Vorgang einmal nachgesehen – und gelten nicht weiter, sobald sich daran etwas ändert', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin, leitung, mit } = await leute(db);
    const bef = (teil: Partial<Befehl>): Befehl => ({ id: randomUUID(), objekt: 'kontakt', art: 'anlegen', objektId: randomUUID(), gesehen: 0, ...teil });
    const kontakte = async () => (await db.query('select name, ort, geloescht from o_kontakt order by name')).rows as { name: string; ort: string; geloescht: boolean }[];
    // 1) ein Vorgang: anlegen, dieselbe Zeile ändern, noch einmal anlegen wollen – jeder Befehl sieht, was der vorige getan hat
    const a = randomUUID(), b = randomUUID();
    await vorgangAusfuehren(db, register, mit, [bef({ objektId: a, werte: { name: 'Anton' } }), bef({ objektId: b, werte: { name: 'Berta' } }), bef({ art: 'aendern', objektId: a, werte: { ort: 'Essen' } }), bef({ art: 'aendern', objektId: a, werte: { ort: 'Bochum' } })]);
    assert.deepEqual(await kontakte(), [{ name: 'Anton', ort: 'Bochum', geloescht: false }, { name: 'Berta', ort: '', geloescht: false }]);
    await assert.rejects(vorgangAusfuehren(db, register, mit, [bef({ werte: { name: 'Cäsar' } }), bef({ objektId: a, werte: { name: 'Anton zum zweiten' } })]), /gibt es schon/);
    const doppelt = randomUUID();
    await assert.rejects(vorgangAusfuehren(db, register, mit, [bef({ objektId: doppelt, werte: { name: 'Dora' } }), bef({ objektId: doppelt, werte: { name: 'Dora noch einmal' } })]), /gibt es schon/);
    assert.equal((await kontakte()).length, 2);                                        // alle oder keiner
    // der Stand je Feld trägt die laufende Nummer des Befehls, der es zuletzt geschrieben hat
    const stand = (await db.query('select _stand from o_kontakt where id = $1', [a])).rows[0]._stand as Record<string, { seq: number; von: string }>;
    const seqs = (await db.query("select seq, werte from kern_befehl where objekt_id = $1 order by seq", [a])).rows as { seq: number; werte: Werte }[];
    assert.deepEqual([Number(stand.name!.seq), Number(stand.ort!.seq), stand.ort!.von], [Number(seqs[0]!.seq), Number(seqs[2]!.seq), mit.id]);
    assert.deepEqual(seqs.map((x) => x.werte.ort), ['', 'Essen', 'Bochum']);
    // 2) Rechte: Was in einem Vorgang einmal erlaubt war, gilt nicht weiter, wenn derselbe Vorgang die Rechte ändert.
    // Die Administratorin nimmt sich selbst die Rolle (eine zweite Administratorin bleibt) – der nächste Befehl im Vorgang ist schon nicht mehr erlaubt.
    const zweite = randomUUID();
    await tun(db, admin, { objekt: 'benutzer', art: 'anlegen', objektId: zweite, werte: { name: 'Zweite', anmeldename: 'zweite', rolle: rolleId('admin') } });
    await assert.rejects(vorgangAusfuehren(db, register, admin, [bef({ werte: { name: 'Emil' } }), bef({ objekt: 'benutzer', art: 'aendern', objektId: admin.id, werte: { rolle: rolleId('gast') } }), bef({ werte: { name: 'Friedrich' } })]), /Recht/);
    assert.equal((await kontakte()).length, 2);
    // ebenso über eine Ausnahme für eine Person: erst darf sie, dann (im selben Vorgang der Administratorin) nicht mehr – ihr nächster Vorgang wird abgelehnt
    await tun(db, admin, { objekt: 'recht', art: 'anlegen', werte: { benutzer: mit.id, objekt: 'kontakt', lesen: true, schreiben: false, loeschen: false } });
    await assert.rejects(vorgangAusfuehren(db, register, mit, [bef({ werte: { name: 'Gustav' } }), bef({ werte: { name: 'Heinrich' } })]), /Recht/);
    // 3) anlegen darf nur, wer das Objekt auch lesen darf – wie bisher
    const nurSchreiben = (await db.query("select id from o_recht where benutzer = $1 and objekt = 'kontakt'", [mit.id])).rows[0].id as string;
    await tun(db, admin, { objekt: 'recht', art: 'aendern', objektId: nurSchreiben, werte: { lesen: false, schreiben: true } });
    await assert.rejects(vorgangAusfuehren(db, register, mit, [bef({ werte: { name: 'Ida' } }), bef({ werte: { name: 'Julius' } })]), /Recht/);
    await tun(db, admin, { objekt: 'recht', art: 'aendern', objektId: nurSchreiben, werte: { lesen: true, schreiben: true } });
    await vorgangAusfuehren(db, register, mit, [bef({ werte: { name: 'Ida' } }), bef({ werte: { name: 'Julius' } })]);
    assert.deepEqual((await kontakte()).map((x) => x.name), ['Anton', 'Berta', 'Ida', 'Julius']);
    // die Büroleitung löscht zwei in einem Vorgang und holt einen zurück
    await vorgangAusfuehren(db, register, leitung, [bef({ art: 'loeschen', objektId: a }), bef({ art: 'loeschen', objektId: b }), bef({ art: 'wiederherstellen', objektId: b })]);
    assert.deepEqual((await kontakte()).filter((x) => x.geloescht).map((x) => x.name), ['Anton']);
  } finally { await weg(); }
});

test('Rechte sitzen in der Datenbank: Rollen, Löschen, Benutzer und Rechte nur für Admins', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin, leitung, mit, gast } = await leute(db);
    const id = randomUUID();
    await tun(db, mit, { art: 'anlegen', objektId: id, werte: { name: 'Dach GmbH' } });
    await tun(db, mit, { objektId: id, werte: { ort: 'Essen' } });
    await assert.rejects(tun(db, mit, { art: 'loeschen', objektId: id }), /Recht/, 'Mitarbeiter:in darf Kontakte nicht löschen');
    await assert.rejects(tun(db, gast, { art: 'anlegen', werte: { name: 'x' } }), /Recht/);
    await assert.rejects(tun(db, gast, { objektId: id, werte: { ort: 'x' } }), Ablehnung, 'für den Gast gibt es den Kontakt nicht');
    assert.deepEqual((await schnappschuss(db, register, gast)).objekte.kontakt, []);
    assert.deepEqual((await befehleSeit(db, gast, 0)).filter((b) => b.objekt === 'kontakt'), [], 'auch im Protokoll sieht der Gast nichts davon');
    await tun(db, leitung, { art: 'loeschen', objektId: id });

    // Benutzer und Rechte: nur Admin
    await assert.rejects(tun(db, leitung, { objekt: 'benutzer', objektId: mit.id, werte: { rolle: rolleId('admin') } }), /Recht/);
    await assert.rejects(tun(db, mit, { objekt: 'benutzer', objektId: mit.id, werte: { rolle: rolleId('admin') } }), /Recht/);
    const rechtId = festeKennung('recht:mitarbeiter:kontakt');
    await assert.rejects(tun(db, leitung, { objekt: 'recht', objektId: rechtId, werte: { loeschen: true } }), /Recht/);
    // Admin ändert das Recht – es gilt sofort, ohne Programmänderung
    await tun(db, leitung, { art: 'wiederherstellen', objektId: id });
    await tun(db, admin, { objekt: 'recht', objektId: rechtId, werte: { loeschen: true } });
    await tun(db, mit, { art: 'loeschen', objektId: id });

    // Eindeutiger Anmeldename, letzter Admin bleibt, Gesperrte dürfen nichts
    await assert.rejects(tun(db, admin, { objekt: 'benutzer', art: 'anlegen', werte: { name: 'Doppelt', anmeldename: 'MIT', rolle: rolleId('gast') } }), Eingabefehler);
    await assert.rejects(tun(db, admin, { objekt: 'benutzer', objektId: admin.id, werte: { rolle: rolleId('mitarbeiter') } }), /Administrator/);
    await assert.rejects(tun(db, admin, { objekt: 'benutzer', objektId: admin.id, werte: { gesperrt: true } }), /Administrator/);
    await tun(db, admin, { objekt: 'benutzer', objektId: mit.id, werte: { gesperrt: true } });
    await assert.rejects(tun(db, mit, { art: 'anlegen', werte: { name: 'x' } }), /Recht/);
  } finally { await weg(); }
});

test('Projekte: sichtbar nur für Mitglieder und für Rollen, die alle Projekte sehen', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung, bau, mit } = await leute(db);
    const p = randomUUID();
    await assert.rejects(tun(db, bau, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A' } }), /Recht/, 'anlegen nur mit Blick auf alle Projekte');
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A' } });
    const sieht = async (wer: Absender) => (await schnappschuss(db, register, wer)).objekte.projekt!.map((x) => x.werte.name);
    assert.deepEqual(await sieht(bau), []);
    await assert.rejects(tun(db, bau, { objekt: 'projekt', objektId: p, werte: { ort: 'Essen' } }), Ablehnung);
    const m = randomUUID();
    await assert.rejects(tun(db, bau, { objekt: 'projekt_mitglied', art: 'anlegen', objektId: m, werte: { projekt: p, benutzer: bau.id } }), /Recht/, 'niemand macht sich selbst zum Mitglied');
    await tun(db, leitung, { objekt: 'projekt_mitglied', art: 'anlegen', objektId: m, werte: { projekt: p, benutzer: bau.id } });
    assert.deepEqual(await sieht(bau), ['Haus A']);
    assert.deepEqual(await sieht(mit), []);
    await tun(db, bau, { objekt: 'projekt', objektId: p, werte: { ort: 'Essen' } });   // Bauleitung darf ihr Projekt ändern
    assert.equal((await befehleSeit(db, mit, 0)).filter((b) => b.objekt.startsWith('projekt')).length, 0);
    assert.equal((await befehleSeit(db, bau, 0)).filter((b) => b.objekt.startsWith('projekt')).length, 3);
    await tun(db, leitung, { objekt: 'projekt_mitglied', art: 'loeschen', objektId: m });
    assert.deepEqual(await sieht(bau), []);
  } finally { await weg(); }
});

test('Personal: eine wiederkehrende Frist erledigt legt die nächste an – am Monatsende bleibt sie im Monat, und Rückgängig nimmt sie wieder weg', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin, leitung } = await leute(db), id = randomUUID();
    const da = async () => (await db.query('select id, bis, erledigt from o_personal_frist where not geloescht order by bis')).rows.map((x) => [x.bis, x.erledigt]);
    const erledigt = (ja: boolean) => tun(db, admin, { objekt: 'personal_frist', objektId: id, werte: { erledigt: ja } });
    await tun(db, admin, { objekt: 'personal_frist', art: 'anlegen', objektId: id, werte: { benutzer: leitung.id, titel: 'Unterweisung', bis: '2026-08-31', intervall: 6, vorab: 30, erledigt: false } });
    await erledigt(true); assert.deepEqual(await da(), [['2026-08-31', true], ['2027-02-28', false]]);
    await erledigt(false); assert.deepEqual(await da(), [['2026-08-31', false]], 'zurückgenommen: nur noch die eine');
    await erledigt(true); await tun(db, admin, { objekt: 'personal_frist', objektId: (await db.query("select id from o_personal_frist where bis = '2027-02-28' and not geloescht")).rows[0].id, werte: { notiz: 'Termin steht' } });
    await erledigt(false); assert.deepEqual(await da(), [['2026-08-31', false], ['2027-02-28', false]], 'was jemand daran eingetragen hat, bleibt');
  } finally { await weg(); }
});

test('Versionen: erste ist gültig, genau eine gültig, Kopie im Projekt und in ein anderes Projekt', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung, mit } = await leute(db);
    const [p1, p2, vA, vB] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p1, werte: { name: 'Haus A' } });
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p2, werte: { name: 'Haus B' } });
    const ver = (id: string, name: string, projekt = p1, bereich = 'bauzeitenplan') => tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: id, werte: { projekt, bereich, name } });
    assert.equal((await ver(vA, 'Startversion')).werte!.gueltig, true, 'die erste Version ist gültig');
    assert.equal((await ver(vB, 'Test 2')).werte!.gueltig, false);
    await assert.rejects(ver(randomUUID(), 'x', p1, 'gibtsnicht'), Ablehnung);
    const vorgang = (version: string, name: string, projekt = p1) => tun(db, leitung, { objekt: 'vorgang', art: 'anlegen', werte: { projekt, version, name, anfang_nicht_vor: '2026-12-01', dauer: 5 } });
    await vorgang(vA, 'Rohbau'); await vorgang(vA, 'Dach');
    const id = async (name: string) => (await schnappschuss(db, register, leitung)).objekte.vorgang!.find((x) => x.werte.name === name)!.id;
    await tun(db, leitung, { objekt: 'verknuepfung', art: 'anlegen', werte: { projekt: p1, version: vA, von: await id('Rohbau'), nach: await id('Dach'), art: 'ea', abstand: 2 } });
    await assert.rejects(vorgang(randomUUID(), 'ohne Version'), Ablehnung);
    await assert.rejects(vorgang(vA, 'falsches Projekt', p2), Ablehnung);
    await assert.rejects(tun(db, leitung, { objekt: 'vorgang', art: 'anlegen', werte: { projekt: p1, version: vA, name: 'x', anfang_nicht_vor: '2026-02-30' } }), Eingabefehler, 'kein gültiges Datum');
    await assert.rejects(tun(db, mit, { objekt: 'version', art: 'anlegen', werte: { projekt: p1, bereich: 'bauzeitenplan', name: 'x' } }), Ablehnung, 'Mitarbeiter:in ohne Mitgliedschaft und Recht');

    // B wird gültig -> A ist es nicht mehr, und das steht als Folgebefehl im Protokoll
    await assert.rejects(tun(db, leitung, { objekt: 'version', objektId: vA, werte: { gueltig: false } }), /andere Version/);
    await tun(db, leitung, { objekt: 'version', objektId: vB, werte: { gueltig: true } });
    const gueltig = async () => (await schnappschuss(db, register, leitung)).objekte.version!.filter((v) => v.werte.gueltig && !v.geloescht).map((v) => v.werte.name).sort();
    assert.deepEqual(await gueltig(), ['Test 2']);
    assert.ok((await befehleSeit(db, leitung, 0)).some((b) => b.objekt === 'version' && b.objektId === vA && b.werte?.gueltig === false));
    await assert.rejects(tun(db, leitung, { objekt: 'version', art: 'loeschen', objektId: vB }), /gültige Version/);
    // Rückgängig: beide Änderungen in einem Vorgang – am Ende ist wieder genau eine gültig, gleich in welcher Folge sie ankommen
    await alleTun(db, leitung, [{ objekt: 'version', objektId: vB, werte: { gueltig: false } }, { objekt: 'version', objektId: vA, werte: { gueltig: true } }]);
    assert.deepEqual(await gueltig(), ['Startversion']);
    await alleTun(db, leitung, [{ objekt: 'version', objektId: vA, werte: { gueltig: false } }, { objekt: 'version', objektId: vB, werte: { gueltig: true } }]);
    assert.deepEqual(await gueltig(), ['Test 2']);

    // Kopie im selben Projekt und in ein anderes Projekt
    const vC = randomUUID(), vD = randomUUID(), vorgangC = randomUUID();
    await versionKopieren(db, register, leitung, { vorgang: vorgangC, quelle: vA, projekt: p1, name: 'nach Bauherrengespräch', versionId: vC });
    await versionKopieren(db, register, leitung, { vorgang: vorgangC, quelle: vA, projekt: p1, name: 'nach Bauherrengespräch', versionId: vC });   // doppelt gesendet: wirkt einmal
    await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: vA, projekt: p2, name: 'aus Haus A', versionId: vD });
    await assert.rejects(versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: vA, projekt: p1, name: '', versionId: randomUUID() }), Eingabefehler);
    const s = await schnappschuss(db, register, leitung);
    const in_ = (v: string) => s.objekte.vorgang!.filter((x) => x.werte.version === v).map((x) => [x.werte.name, x.werte.projekt]).sort();
    assert.deepEqual(in_(vC), [['Dach', p1], ['Rohbau', p1]]);
    assert.deepEqual(in_(vD), [['Dach', p2], ['Rohbau', p2]]);
    assert.equal(s.objekte.vorgang!.length, 6);
    const kopie = s.objekte.verknuepfung!.find((x) => x.werte.version === vC)!;
    const name = (vid: unknown) => s.objekte.vorgang!.find((x) => x.id === vid)!;
    assert.deepEqual([name(kopie.werte.von).werte.name, name(kopie.werte.von).werte.version, name(kopie.werte.nach).werte.name, kopie.werte.abstand], ['Rohbau', vC, 'Dach', 2], 'Verknüpfungen zeigen in der Kopie auf die kopierten Leistungen');
    assert.deepEqual(await gueltig(), ['Test 2', 'aus Haus A'], 'im anderen Projekt ist die erste Version dort gültig');

    // die einzige Version eines Projekts lässt sich löschen – das Projekt hat den Bauzeitenplan dann nicht mehr
    await tun(db, leitung, { objekt: 'version', art: 'loeschen', objektId: vD });
    assert.deepEqual(await gueltig(), ['Test 2'], 'die letzte (gültige) Version ist gelöscht');
    await tun(db, leitung, { objekt: 'version', art: 'wiederherstellen', objektId: vD });
    assert.deepEqual(await gueltig(), ['Test 2', 'aus Haus A'], '„Zurück“ holt die gültige wieder');
    // Bauantrag: neue Version aus einer eingereichten (Nachtrag, 11.12.2026) – übernimmt die Angaben, ist aber wieder Entwurf und ohne die Einreichungen
    { const bA = randomUUID(), bB = randomUUID();
      await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: bA, werte: { projekt: p1, bereich: 'bauantrag', name: 'Antrag' } });
      await tun(db, leitung, { objekt: 'bauantrag', art: 'anlegen', werte: { projekt: p1, version: bA, bezeichnung: 'Neubau Wohnhaus', stand: 'eingereicht', aktenzeichen: '63-1/26', eingereicht_am: '2026-12-01' } });
      await tun(db, leitung, { objekt: 'einreichung', art: 'anlegen', werte: { projekt: p1, version: bA, datum: '2026-12-01' } });
      await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: bA, projekt: p1, name: 'Nachtrag', versionId: bB });
      const o = (await schnappschuss(db, register, leitung)).objekte, k = o.bauantrag!.find((x) => x.werte.version === bB)!;
      assert.deepEqual([k.werte.bezeichnung, k.werte.stand, k.werte.aktenzeichen || '', k.werte.eingereicht_am || ''], ['Neubau Wohnhaus', 'entwurf', '', '']);
      assert.equal((o.einreichung ?? []).filter((x) => x.werte.version === bB).length, 0); }
  } finally { await weg(); }
});

test('Gebäudemodell: Herkunft je Wert, Verweise wandern beim Kopieren einer Version mit', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const [p, v, g, eg, og] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Vorentwurf' } });
    const z = { projekt: p, version: v };
    // Werte aus einer IFC-Datei tragen ihre Herkunft – aber nur die gefüllten
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: g, herkunft: 'ifc', werte: { ...z, name: 'Wohnhaus', bgf: 420 } });
    await tun(db, leitung, { objekt: 'geschoss', art: 'anlegen', objektId: eg, werte: { ...z, gebaeude: g, name: 'EG', ebene: 0 } });
    await tun(db, leitung, { objekt: 'geschoss', art: 'anlegen', objektId: og, werte: { ...z, gebaeude: g, name: 'OG', ebene: 1 } });
    const w = randomUUID();
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: w, werte: { ...z, name: 'Außenwand Nord', art: 'aussenwand', geschoss: eg } });
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, herkunft: 'geschaetzt', werte: { menge: 38.5 } }]);
    await assert.rejects(wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, herkunft: 'Böse!', werte: { menge: 1 } }]), Ablehnung);
    const lies = async () => (await schnappschuss(db, register, leitung)).objekte;
    let o = await lies();
    assert.deepEqual(o.gebaeude![0]!.herkunft, { projekt: 'ifc', version: 'ifc', name: 'ifc', bgf: 'ifc' });
    const gesagt = { art: 'aussage', geschoss: 'aussage', zustand: 'aussage' };
    assert.deepEqual(o.bauteil![0]!.herkunft, { ...gesagt, menge: 'geschaetzt' });
    assert.equal(o.geschoss![0]!.herkunft!.name, undefined, 'die Bezeichnung von Hand: keine Kennzeichnung');
    // von Hand etwas anderes gesagt: Es gilt die Aussage, „geschätzt“ fällt weg
    await tun(db, leitung, { objekt: 'bauteil', objektId: w, werte: { menge: 40 } });
    o = await lies();
    assert.deepEqual([o.bauteil![0]!.werte.menge, o.bauteil![0]!.herkunft], [40, { ...gesagt, menge: 'aussage' }]);
    // Das Protokoll von vorn abgespielt ergibt denselben Stand – samt Herkunft
    const zeilen = new Map<string, Zeile>();
    for (const b of await befehleSeit(db, leitung, 0)) { const x = anwenden(zeilen.get(b.objektId), b); if (x) zeilen.set(x.id, x); }
    const alle = Object.values(o).flat().sort((x, y) => x.id.localeCompare(y.id));
    assert.deepEqual([...zeilen.values()].sort((x, y) => x.id.localeCompare(y.id)), alle);

    // Kopie der Version: Bauteil zeigt auf das kopierte Geschoss, das Geschoss auf das kopierte Gebäude
    const v2 = randomUUID();
    await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: v, projekt: p, name: 'Entwurf', versionId: v2 });
    o = await lies();
    const in2 = <T extends Zeile>(l: T[]) => l.filter((x) => x.werte.version === v2);
    const g2 = in2(o.gebaeude!)[0]!, eg2 = in2(o.geschoss!).find((x) => x.werte.name === 'EG')!, w2 = in2(o.bauteil!)[0]!;
    assert.notEqual(g2.id, g);
    assert.equal(eg2.werte.gebaeude, g2.id);
    assert.equal(w2.werte.geschoss, eg2.id);
    assert.equal(in2(o.geschoss!).length, 2);
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, herkunft: 'geschaetzt', werte: { material: 'Mauerwerk 36,5' } }]);
    const v3 = randomUUID();
    await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: v, projekt: p, name: 'Stand 3', versionId: v3 });
    o = await lies();
    assert.deepEqual(o.bauteil!.find((x) => x.werte.version === v3)!.herkunft, { ...gesagt, menge: 'aussage', material: 'geschaetzt' }, 'die Herkunft wandert in die Kopie mit');
    assert.deepEqual(o.gebaeude!.find((x) => x.werte.version === v3)!.herkunft, { name: 'ifc', bgf: 'ifc' });
  } finally { await weg(); }
});

test('Beleg je Wert im Protokoll: gespeichert je Feld, im Schnappschuss und beim Nachspielen gleich, wandert in die Kopie einer Version', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const [p, v, w, plan, ortstermin] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus B' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: plan, werte: { projekt: p, quelle: 'Grundriss EG, Index C', methode: 'plan', stufe: 'B' } });
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: ortstermin, werte: { projekt: p, quelle: 'Ortstermin 14.12.', methode: 'gemessen', stufe: 'A' } });
    // aus dem Plan angelegt: Der Beleg steht an den gelieferten Feldern, nicht an den Vorgaben des Modells
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', art: 'anlegen', objektId: w, beleg: plan, werte: { projekt: p, version: v, name: 'Außenwand Nord', art: 'aussenwand', menge: 38.5 } }]);
    // vor Ort gemessen (anderer Beleg), dazu ein aus IFC gelesener Baustoff: Herkunft und Beleg stehen nebeneinander
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, beleg: ortstermin, werte: { menge: 39.2 } }]);
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, herkunft: 'ifc', beleg: plan, werte: { material: 'Mauerwerk 36,5' } }]);
    await assert.rejects(wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, beleg: 'kein-beleg', werte: { menge: 1 } }]), Ablehnung);
    // ein Beleg muss ein Beleg dieses Projekts sein
    await assert.rejects(wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, beleg: randomUUID(), werte: { menge: 1 } }]), /Den Beleg gibt es nicht/);
    const [fremd, fremderBeleg] = [randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: fremd, werte: { name: 'Haus C' } });
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: fremderBeleg, werte: { projekt: fremd, quelle: 'Bauakte Haus C', methode: 'plan', stufe: 'B' } });
    await assert.rejects(wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, beleg: fremderBeleg, werte: { menge: 1 } }]), /anderen Projekt/);
    const lies = async () => (await schnappschuss(db, register, leitung)).objekte;
    let o = await lies();
    assert.deepEqual(o.bauteil![0]!.beleg, { projekt: plan, version: plan, name: plan, art: plan, menge: ortstermin, material: plan });
    assert.deepEqual(o.bauteil![0]!.herkunft, { material: 'ifc' });
    // Das Protokoll von vorn abgespielt ergibt denselben Stand – samt Beleg
    const zeilen = new Map<string, Zeile>();
    for (const b of await befehleSeit(db, leitung, 0)) { const x = anwenden(zeilen.get(b.objektId), b); if (x) zeilen.set(x.id, x); }
    assert.deepEqual(zeilen.get(w), o.bauteil![0]);
    // Kopie der Version: Die Belege wandern mit (ein Beleg gehört zum Projekt, nicht zur Version)
    const v2 = randomUUID();
    await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: v, projekt: p, name: 'Planung', versionId: v2 });
    o = await lies();
    const kopie = o.bauteil!.find((x) => x.werte.version === v2)!;
    assert.deepEqual([kopie.beleg, kopie.herkunft], [{ name: plan, art: plan, menge: ortstermin, material: plan }, { material: 'ifc' }]);
    // eine Eingabe ohne Beleg nimmt ihn dem Feld wieder
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', objektId: w, werte: { menge: 40 } }]);
    o = await lies();
    assert.equal(o.bauteil!.find((x) => x.id === w)!.beleg!.menge, undefined);
  } finally { await weg(); }
});

test('Fenster- & Türliste ohne Gebäudemodell legt ihre Bauteile selbst an (Entscheidung 24.12.2026): mit Beleg, folgt der Liste, weicht einem Plan', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db), p = randomUUID(), liste = randomUUID(), [f1, f2, t1] = [randomUUID(), randomUUID(), randomUUID()] as [string, string, string];
    let gemeldet = 0; const fehler: unknown[] = [], n = nachlaufEinrichten({ db, register, nachBefehlen: () => { gemeldet++; }, fehler: (...x) => { fehler.push(x); } }, [LISTEN_NACHLAUF]);
    n.anstossen(); await n.fertig();   // erster Start: gemerkt wird nur, wo das Protokoll steht
    const mach = async (objekt: string, art: 'anlegen' | 'aendern' | 'loeschen' | 'wiederherstellen', objektId: string, werte?: Werte) => { await tun(db, leitung, { objekt, art, objektId, ...(werte ? { werte } : {}) }); n.anstossen(); await n.fertig(); assert.deepEqual(fehler, []); };
    const stand = async () => { const o = (await schnappschuss(db, register, leitung)).objekte, lebt = (k: string) => o[k]!.filter((z) => !z.geloescht); return { versionen: lebt('version'), bauteile: lebt('bauteil').sort((a, b) => String(a.werte.name).localeCompare(String(b.werte.name))), belege: lebt('beleg').filter((x) => x.werte.kennung !== 'pruefung'), angaben: lebt('angabe').filter((x) => x.werte.traeger_art === 'bauteil'), tueren: lebt('tuer'), geschosse: lebt('geschoss') }; };
    await mach('projekt', 'anlegen', p, { name: 'Ohne Modell' }); await mach('tuerliste', 'anlegen', liste, { projekt: p, name: 'Fensterliste Altbau' });
    assert.equal((await stand()).versionen.length, 0, 'eine leere Liste sagt nichts');
    await mach('tuer', 'anlegen', f1, { projekt: p, liste, nr: 'F01', art: 'Fenster', b: 1260, h: 1.38, bruestung: 0.9, anzahl: 4, geschoss: 'EG' }); await mach('tuer', 'anlegen', t1, { projekt: p, liste, nr: 'T01', art: 'Drehtür', b: 0.885, h: 2.01 });
    let s = await stand(); assert.deepEqual(s.versionen.map((v) => [v.werte.name, v.werte.gueltig]), [['Startversion', true]]);
    const kurz = (b: { werte: Werte }) => [b.werte.name, b.werte.art, b.werte.lage, Number(b.werte.menge), b.werte.einheit, Number(b.werte.laenge), Number(b.werte.hoehe), b.werte.zustand ?? ''];
    assert.deepEqual(s.bauteile.map(kurz), [['F01 Fenster', 'fenster', 'aussen', 4, 'stk', 1.26, 1.38, ''], ['T01 Drehtür', 'tuer', 'innen', 1, 'stk', 0.885, 2.01, '']], 'Maße in m, auch wenn sie in mm dastehen; geplant, also neu');
    assert.deepEqual(s.belege.map((b) => [b.werte.quelle, b.werte.stufe, b.werte.methode]), [['Fensterliste Altbau', 'B', 'entscheidung']]); assert.ok(s.angaben.length > 6 && s.angaben.every((a) => a.werte.beleg === s.belege[0]!.id && a.werte.zustand === 'ziel'), 'jeder Wert ist eine Aussage mit der Liste als Beleg');
    assert.equal(s.bauteile[0]!.werte.geschoss ?? null, null, 'ein Geschoss, das es im Modell nicht gibt, wird nicht erfunden'); assert.equal(s.tueren.find((x) => x.id === f1)!.werte.bauteil, s.bauteile[0]!.id);
    // die Liste ändert sich: dieselbe Aussage, dasselbe Bauteil; die Ausführung allein geht das Modell nichts an
    const eg = randomUUID(), geb = randomUUID(), v = s.versionen[0]!.id, anzahl = s.angaben.length, id = s.bauteile[0]!.id;
    await mach('gebaeude', 'anlegen', geb, { projekt: p, version: v, name: 'Haus' }); await tun(db, leitung, { objekt: 'geschoss', art: 'anlegen', objektId: eg, werte: { projekt: p, version: v, gebaeude: geb, name: 'Erdgeschoss', ebene: 0 } });
    await mach('tuer', 'aendern', f1, { anzahl: 5 }); s = await stand(); assert.deepEqual([s.bauteile[0]!.id, Number(s.bauteile[0]!.werte.menge), s.bauteile[0]!.werte.geschoss, s.angaben.length], [id, 5, eg, anzahl], '„EG“ ist jetzt das Erdgeschoss');
    const vorher = gemeldet; await mach('tuer', 'aendern', f1, { glas: '3-fach' }); assert.equal(gemeldet, vorher);
    // gelöscht und zurückgeholt; ein zweites Fenster
    await mach('tuer', 'loeschen', f1); assert.deepEqual((await stand()).bauteile.map((b) => b.werte.name), ['T01 Drehtür']); await mach('tuer', 'wiederherstellen', f1); assert.deepEqual((await stand()).bauteile.map((b) => b.id).includes(id), true); await mach('tuer', 'anlegen', f2, { projekt: p, liste, nr: 'F02', art: 'Fenstertür', b: 1, h: 2.2 });
    assert.equal((await stand()).bauteile.length, 3);
    // ein Plan bringt Fenster: die der Liste gehen, die Tür bleibt – und der Verweis im Eintrag geht mit
    const plan = randomUUID(); await mach('bauteil', 'anlegen', plan, { projekt: p, version: v, name: 'Fenster aus dem Plan', art: 'fenster', kennung: '3aBcD', menge: 1, einheit: 'stk' }); s = await stand();
    assert.deepEqual(s.bauteile.map((b) => b.werte.name), ['Fenster aus dem Plan', 'T01 Drehtür']); assert.equal(s.tueren.find((x) => x.id === f1)!.werte.bauteil ?? null, null);
    await mach('tuerliste', 'loeschen', liste); assert.deepEqual((await stand()).bauteile.map((b) => b.werte.name), ['Fenster aus dem Plan']);
  } finally { await weg(); }
});

test('IFC, mehrere Gebäude in einer Version: gefragt wird, zu welchem die Datei gehört – sie kommt dorthin, und Abbruch ist nur, was an diesem Gebäude fehlt', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db), wer = { ...leitung, anmeldename: 'leitung', rolle: rolleId('bueroleitung'), admin: false }, [p, v, vorn, hinten] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()] as [string, string, string, string];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Hof' } }); await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
    const wand = (kennung: string, menge: number) => ({ kennung, art: 'aussenwand', name: `Wand ${kennung}`, geschoss: kennung.slice(0, 2), lage: 'aussen', menge, einheit: 'm2', abmessung: '', schichten: [], tragend: null });
    const plan = (k: string, ...waende: string[]) => ({ schema: 'IFC4', uebersprungen: {}, flaechen_aus_geometrie: 0, gebaeude: [{ kennung: `haus-${k}`, name: 'Default Building' }], geschosse: [{ kennung: `${k}0`, name: 'EG', ebene: 0, hoehe: 2.8, gebaeude: `haus-${k}` }], raeume: [], bauteile: waende.map((w) => wand(w, 20)) });
    const wie = (pruefsumme: string, mehr: Partial<Parameters<typeof planen>[6]> = {}) => ({ zustand: 'bestand' as const, umfang: 'ganz' as const, loestAb: null, name: `${pruefsumme}.ifc`, pruefsumme, ...mehr });
    const frage = async (d: ReturnType<typeof plan>) => { const r = await staendeZu(db, wer, p, v, d, 'x'); return [r.gehoertZu, r.gebaeude.map((x) => x.name)]; };
    assert.deepEqual(await frage(plan('v', 'v0a')), ['', []], 'noch kein Gebäude: nichts zu fragen');
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: vorn, werte: { projekt: p, version: v, name: 'Vorderhaus' } });
    assert.deepEqual(await frage(plan('v', 'v0a')), [vorn, []], 'ein Gebäude von Hand: Es ist dieses');
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: hinten, werte: { projekt: p, version: v, name: 'Hinterhaus' } });
    assert.deepEqual(await frage(plan('v', 'v0a')), ['', ['Hinterhaus', 'Vorderhaus']], 'zwei Gebäude: ohne Vorschlag gefragt');
    const einlesen = async (d: ReturnType<typeof plan>, w: ReturnType<typeof wie>) => { const r = await planen(db, register, wer, p, v, d, w); await vorgangAusfuehren(db, register, wer, r.liste); return r; };
    await einlesen(plan('v', 'v0a', 'v0b'), wie('vorn', { gebaeude: vorn })); await einlesen(plan('h', 'h0a'), wie('hinten', { gebaeude: hinten }));
    const o = async () => (await schnappschuss(db, register, leitung)).objekte;
    const stand = async () => { const x = await o(); return { gebaeude: x.gebaeude!.filter((g) => !g.geloescht).map((g) => g.werte.name).sort(), geschosse: x.geschoss!.filter((g) => !g.geloescht).map((g) => [g.werte.kennung, g.werte.gebaeude]).sort(), waende: Object.fromEntries(x.bauteil!.filter((b) => !b.geloescht).map((b) => [b.werte.kennung, b.werte.zustand])) }; };
    assert.deepEqual(await stand(), { gebaeude: ['Hinterhaus', 'Vorderhaus'], geschosse: [['h0', hinten], ['v0', vorn]], waende: { v0a: 'bestand', v0b: 'bestand', h0a: 'bestand' } }, 'kein drittes Gebäude, die Namen bleiben');
    assert.deepEqual(await frage(plan('v', 'v0a')), [vorn, ['Hinterhaus', 'Vorderhaus']], 'beim nächsten Stand: Vorschlag nach den Geschossen in der Datei');
    // neu erzeugte Datei mit anderen Kennungen: Wer sie als neuen Stand wählt, wird nicht noch einmal nach dem Gebäude gefragt
    const neu = await staendeZu(db, wer, p, v, plan('w', 'w0a'), 'x'); assert.equal(neu.gehoertZu, ''); assert.deepEqual(neu.staende.map((x) => [x.quelle, x.gebaeude]).sort(), [['hinten.ifc', hinten], ['vorn.ifc', vorn]]);
    // die Planung des Vorderhauses zeigt eine Wand weniger: Das Hinterhaus bleibt, wie es ist
    await einlesen(plan('v', 'v0a'), wie('vorn-neu', { zustand: 'ziel', gebaeude: vorn }));
    assert.deepEqual((await stand()).waende, { v0a: 'bestand', v0b: 'abbruch', h0a: 'bestand' });
    await einlesen(plan('g', 'g0a'), wie('garage', { gebaeude: 'neu' })); assert.equal((await stand()).gebaeude.length, 3, '„ein weiteres Gebäude“ kommt dazu');
    await assert.rejects(planen(db, register, wer, p, v, plan('z', 'z0a'), wie('z', { gebaeude: randomUUID() })), /gibt es nicht/);
    // von Hand gelöscht und im Plan wieder da (Entscheidung 26.12.2026: jedes Mal fragen); was ein neuer Stand entfernt hat, fragt nicht
    const id = async (k: string) => (await o()).bauteil!.find((b) => b.werte.kennung === k)!.id, fragt = async (...w: string[]) => (await geloeschteZu(db, wer, v, plan('h', ...w))).map((x) => [x.kennung, x.name, x.geschoss]);
    assert.deepEqual(await fragt('h0a', 'h0b'), []);
    const hStand = (await o()).beleg!.find((x) => x.werte.quelle === 'hinten.ifc')!.id;
    await tun(db, leitung, { objekt: 'bauteil', art: 'loeschen', objektId: await id('h0a') });
    assert.deepEqual(await fragt('h0a', 'h0b'), [['h0a', 'Wand h0a', 'EG']]);
    await einlesen(plan('h', 'h0a', 'h0b'), wie('hinten2', { gebaeude: hinten, loestAb: hStand, weg: ['h0a'] }));
    assert.deepEqual([(await stand()).waende.h0a, (await stand()).waende.h0b], [undefined, 'bestand'], 'bleibt weg'); assert.deepEqual(await fragt('h0a', 'h0b'), [['h0a', 'Wand h0a', 'EG']], 'beim nächsten Mal wieder gefragt');
    const h2 = (await o()).beleg!.find((x) => x.werte.quelle === 'hinten2.ifc')!.id;
    await einlesen(plan('h', 'h0a'), wie('hinten3', { gebaeude: hinten, loestAb: h2 }));
    assert.deepEqual([(await stand()).waende.h0a, (await stand()).waende.h0b], ['bestand', undefined], 'wieder geholt; h0b fehlt im neuen Stand'); assert.deepEqual(await fragt('h0a', 'h0b'), [], 'was ein neuer Stand entfernt hat, ist nicht von Hand gelöscht');
  } finally { await weg(); }
});

test('Version kopieren: Was an einem gelöschten Bauteil hängt (Aussagen, Verbindungen), geht nicht mit – und hält die Kopie nicht auf', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db), wer = { ...leitung, anmeldename: 'leitung', rolle: rolleId('bueroleitung'), admin: false }, [p, v, v2] = [randomUUID(), randomUUID(), randomUUID()] as [string, string, string];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus' } }); await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
    const teil = (kennung: string, art: string, mehr = {}) => ({ kennung, art, name: kennung, geschoss: 'g0', lage: 'aussen', menge: 20, einheit: 'm2', abmessung: '', schichten: [], tragend: null, ...mehr });
    const plan = { schema: 'IFC4', uebersprungen: {}, flaechen_aus_geometrie: 0, gebaeude: [{ kennung: 'h', name: 'Haus' }], geschosse: [{ kennung: 'g0', name: 'EG', ebene: 0, hoehe: 2.8, gebaeude: 'h' }], raeume: [], bauteile: [teil('w1', 'aussenwand'), teil('w2', 'aussenwand'), teil('f1', 'fenster', { einheit: 'stk', menge: 1, wand: 'w1' })] };
    const r = await planen(db, register, wer, p, v, plan as Parameters<typeof planen>[5], { zustand: 'bestand', umfang: 'ganz', loestAb: null, name: 'haus.ifc', pruefsumme: 'a' }); await vorgangAusfuehren(db, register, wer, r.liste);
    const in_ = async (version: string) => { const o = (await schnappschuss(db, register, leitung)).objekte, l = (x: string) => o[x]!.filter((y) => !y.geloescht && y.werte.version === version); return { bauteil: l('bauteil'), angabe: l('angabe'), beziehung: l('beziehung'), schicht: l('aufbau_schicht') }; };
    // ein Aufbau mit einer Schicht, der Aufbau gelöscht: Die Schicht bliebe in der Kopie ohne ihn stehen
    const auf = randomUUID(); await tun(db, leitung, { objekt: 'aufbau', art: 'anlegen', objektId: auf, werte: { projekt: p, version: v, name: 'Putz' } }); await tun(db, leitung, { objekt: 'aufbau_schicht', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, version: v, aufbau: auf, material: 'Putz' } });
    await tun(db, leitung, { objekt: 'aufbau', art: 'loeschen', objektId: auf });
    const da = await in_(v), w1 = da.bauteil.find((b) => b.werte.kennung === 'w1')!; assert.ok(da.angabe.some((x) => x.werte.traeger === w1.id));
    await tun(db, leitung, { objekt: 'bauteil', art: 'loeschen', objektId: w1.id });
    await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: v, projekt: p, name: 'Kopie', versionId: v2 });
    const neu = await in_(v2), ids = new Set(neu.bauteil.map((b) => b.id));
    assert.deepEqual(neu.bauteil.map((b) => b.werte.kennung).sort(), ['f1', 'w2']); assert.ok(neu.angabe.filter((x) => x.werte.traeger_art === 'bauteil').every((x) => ids.has(String(x.werte.traeger))) && neu.angabe.some((x) => x.werte.traeger_art === 'bauteil'));
    assert.ok(!neu.beziehung.some((x) => x.werte.art === 'sitzt_in'), 'das Fenster sitzt in der Kopie in keiner Wand mehr'); assert.deepEqual([da.schicht.length, neu.schicht.length], [1, 0]);
    // in der Vorlage bleibt alles für das Zurückholen stehen
    assert.ok((await in_(v)).angabe.some((x) => x.werte.traeger === w1.id));
    // Was der Plan zum Haus sagt, gilt für den Zustand, den er zeigt: der Bestandsplan für heute, die Planung für „Geplant“ (25.12.2026)
    {
      const haus = (dg: number) => ({ ...plan, geschosse: [{ kennung: 'g0', name: 'EG', ebene: 0, hoehe: 2.8, flaeche: 80, gebaeude: 'h' }, { kennung: 'g1', name: 'DG', ebene: 1, hoehe: 2.4, flaeche: 80, gebaeude: 'h' }], raeume: [{ kennung: 'r0', nummer: '0.1', name: 'Wohnen', nutzung: '', flaeche: 20, hoehe: 2.5, geschoss: 'g0' }, ...(dg ? [{ kennung: 'r1', nummer: '1.1', name: 'Studio', nutzung: '', flaeche: 20, hoehe: 2.3, geschoss: 'g1' }] : [])],
        bauteile: [...plan.bauteile, teil('d1', 'dach', { geschoss: 'g1', neigung: 40, richtung: 0 }), teil('d2', 'dach', { geschoss: 'g1', neigung: 40, richtung: 180 }), ...(dg ? [teil('w3', 'aussenwand', { geschoss: 'g1' })] : [])] });
      const zumHaus = async () => (await in_(v)).angabe.filter((x) => !x.werte.traeger && x.werte.eigenschaft === 'dach_oben').map((x) => `${x.werte.zustand}: ${x.werte.wort}`).sort();
      const heute = await planen(db, register, wer, p, v, haus(0) as Parameters<typeof planen>[5], { zustand: 'bestand', umfang: 'ganz', loestAb: null, name: 'haus.ifc', pruefsumme: 'b' }); await vorgangAusfuehren(db, register, wer, heute.liste);
      assert.deepEqual(await zumHaus(), ['bestand: kalt']);
      const geplant = await planen(db, register, wer, p, v, haus(1) as Parameters<typeof planen>[5], { zustand: 'ziel', umfang: 'ganz', loestAb: null, name: 'planung.ifc', pruefsumme: 'c' }); await vorgangAusfuehren(db, register, wer, geplant.liste);
      assert.deepEqual(await zumHaus(), ['bestand: kalt', 'ziel: ausgebaut']); assert.match(geplant.hinweise.join(' '), /Zum Haus sagt der Plan/);
    }
  } finally { await weg(); }
});

test('IFC: erster Plan legt an, neuer Planstand ändert nur, was nicht von Hand geändert wurde', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const wer = { ...leitung, anmeldename: 'leitung', rolle: rolleId('bueroleitung'), admin: false };
    const [p, v] = [randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Vorentwurf' } });
    // Kostengruppen-Katalog (Ausschnitt): ohne ihn bleiben Bauteile ohne Kostengruppe
    const kg: Record<string, string> = {};
    for (const n of ['330', '331', '334', '599']) { kg[n] = randomUUID(); await tun(db, leitung, { objekt: 'kostengruppe', art: 'anlegen', objektId: kg[n], werte: { nummer: n, name: 'KG ' + n } }); }
    const schichten = [{ material: 'Putz', dicke: 1.5 }, { material: 'Mauerwerk', dicke: 36.5 }];
    const wand = (kennung: string, name: string, menge: number, geschoss = 'eg') => ({ kennung, art: 'aussenwand', name, geschoss, lage: 'aussen', menge, einheit: 'm2', abmessung: '', schichten, tragend: kennung === 'w1' ? true : null });
    const fenster = { kennung: 'f1', art: 'fenster', name: 'Fenster', geschoss: 'eg', lage: 'aussen', menge: 2, einheit: 'm2', abmessung: '', schichten: [], tragend: null, wand: 'w1' };
    const plan1 = { schema: 'IFC4', uebersprungen: {}, flaechen_aus_geometrie: 0,
      gebaeude: [{ kennung: 'haus', name: 'Wohnhaus' }],
      geschosse: [{ kennung: 'eg', name: 'EG', ebene: 0, hoehe: 2.85, gebaeude: 'haus' }, { kennung: 'og', name: 'OG', ebene: 1, hoehe: null, gebaeude: 'haus' }],
      raeume: [{ kennung: 'r1', nummer: '0.01', name: 'Wohnen', nutzung: '', flaeche: 28.4, hoehe: null, geschoss: 'eg' }, { kennung: 'r2', nummer: 'x', name: 'ohne Geschoss', nutzung: '', flaeche: 1, hoehe: null, geschoss: null }],
      bauteile: [wand('w1', 'Außenwand Nord', 22), wand('w2', 'Außenwand Süd', 22), wand('w3', 'Außenwand OG', 16.5, 'og'), fenster] };
    const wie = (pruefsumme: string, mehr: Partial<Parameters<typeof planen>[6]> = {}) => ({ zustand: 'bestand' as const, umfang: 'ganz' as const, loestAb: null, name: 'Haus.ifc', pruefsumme, ...mehr });
    const a = await planen(db, register, wer, p, v, plan1, wie('stand1'));
    // Übernommen wird nur, was im Plan steht (Entscheidung 4) – Baugrube, Gerüst, Technik ergänzt nicht mehr das Einlesen
    assert.equal(a.liste.filter((x) => x.objekt === 'bauteil' && x.art === 'anlegen').length, 4);
    assert.deepEqual([a.je.gebaeude!.neu, a.je.geschoss!.neu, a.je.raum!.neu, a.je.bauteil!.neu, a.ohneGeschoss], [1, 2, 1, 4, 1]);
    assert.deepEqual([a.je.aufbau!.neu, a.je.aufbau_schicht!.neu], [1, 2], 'gleiche Schichtfolge: ein Aufbau für alle drei Wände');
    await vorgangAusfuehren(db, register, wer, a.liste);
    const lies = async () => (await schnappschuss(db, register, leitung)).objekte;
    let o = await lies();
    // die Datei ist ein Beleg (Stufe B, aus Plänen); was sie sagt, steht als Aussagen und Beziehungen für ihren Zustand – die Felder sind daraus errechnet
    const stand1 = o.beleg!.find((x) => x.werte.kennung === 'ifc:stand1')!;
    assert.deepEqual([stand1.werte.quelle, stand1.werte.methode, stand1.werte.stufe], ['Haus.ifc', 'plan', 'B']);
    const w1 = o.bauteil!.find((x) => x.werte.kennung === 'w1')!, eg = o.geschoss!.find((x) => x.werte.kennung === 'eg')!;
    assert.deepEqual([w1.werte.geschoss, w1.werte.menge, w1.werte.zustand, w1.herkunft!.menge, w1.beleg!.menge, w1.beleg!.geschoss], [eg.id, 22, 'bestand', 'aussage', stand1.id, stand1.id]);
    assert.deepEqual(o.angabe!.filter((x) => x.werte.traeger === w1.id && x.werte.eigenschaft === 'menge').map((x) => [x.werte.zahl, x.werte.zustand, x.werte.beleg]), [[22, 'bestand', stand1.id]]);
    assert.deepEqual([eg.werte.gebaeude, eg.herkunft!.gebaeude, eg.werte.hoehe], [o.gebaeude![0]!.id, 'aussage', 2.85], 'auch „Geschoss gehört zum Gebäude“ ist eine Beziehung mit dem Beleg der Datei');
    const auf = o.aufbau!.find((x) => !x.geloescht)!;
    assert.equal(auf.werte.name, 'Putz 1,5 · Mauerwerk 36,5 (38 cm)');
    assert.ok(o.bauteil!.filter((x) => x.werte.art === 'aussenwand').every((x) => x.werte.aufbau === auf.id));
    assert.deepEqual(o.aufbau_schicht!.filter((x) => x.werte.aufbau === auf.id).map((x) => [x.werte.reihe, x.werte.material, x.werte.dicke]).sort(), [[1, 'Putz', 1.5], [2, 'Mauerwerk', 36.5]]);
    const f1 = o.bauteil!.find((x) => x.werte.kennung === 'f1')!;
    assert.equal(f1.werte.wand, w1.id, 'das Fenster kennt seine Wand');
    assert.deepEqual([w1.werte.tragend, w1.werte.kostengruppe, f1.werte.kostengruppe, o.bauteil!.find((x) => x.werte.kennung === 'w2')!.werte.kostengruppe], ['ja', kg['331'], kg['334'], kg['330']]);
    assert.equal((await planen(db, register, wer, p, v, plan1, wie('stand1'))).befehle, 0, 'dieselbe Datei noch einmal: nichts zu tun');

    // Von Hand: Menge von w1 gemessen (Aussage, Stufe A), eigenes Bauteil ohne Plan angelegt
    const ort = randomUUID();
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: ort, werte: { projekt: p, quelle: 'Aufmaß', methode: 'gemessen', stufe: 'A' } });
    await tun(db, leitung, { objekt: 'angabe', art: 'anlegen', werte: { projekt: p, version: v, traeger: w1.id, traeger_art: 'bauteil', eigenschaft: 'menge', zahl: 23.5, zustand: 'bestand', beleg: ort } });
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', werte: { projekt: p, version: v, name: 'Vordach (von Hand)', art: 'sonstiges' } });
    // … und eine Schicht des Aufbaus durch eine eigene ersetzt (so übernimmt das Bauportal eine Vorlage)
    await tun(db, leitung, { objekt: 'aufbau_schicht', art: 'loeschen', objektId: o.aufbau_schicht!.find((x) => x.werte.aufbau === auf.id && x.werte.material === 'Mauerwerk')!.id });
    await tun(db, leitung, { objekt: 'aufbau_schicht', art: 'anlegen', werte: { projekt: p, version: v, aufbau: auf.id, material: 'Kalksandstein', dicke: 36.5, reihe: 2 } });
    // Neuer Stand derselben Datei: w1 und w2 mit anderer Menge, w3 entfällt, w4 neu (Entscheidungen 2 und 48)
    const plan2 = { ...plan1, bauteile: [wand('w1', 'Außenwand Nord', 25), wand('w2', 'Außenwand Süd', 24), wand('w4', 'Außenwand West', 30), fenster] };
    const b = await planen(db, register, wer, p, v, plan2, wie('stand2', { loestAb: stand1.id }));
    assert.deepEqual([b.je.bauteil!.neu, b.je.bauteil!.entfernt, b.je.bauteil!.geaendert, b.je.bauteil!.unveraendert], [1, 1, 2, 1], 'w4 neu, w3 entfällt, über w1 und w2 wird Neues gesagt, das Fenster bleibt');
    assert.equal(b.je.geschoss!.unveraendert, 2);
    assert.ok(!b.liste.some((x) => x.objekt === 'aufbau_schicht'), 'die herausgenommene Schicht kommt mit dem neuen Stand nicht wieder');
    assert.equal(b.liste.filter((x) => x.objekt === 'angabe' || x.objekt === 'beziehung').filter((x) => [w1.id, f1.id].includes(String(x.werte?.traeger ?? x.werte?.von))).length, 1, 'gesagt wird nur, was sich geändert hat: die Menge von w1');
    await vorgangAusfuehren(db, register, wer, b.liste);
    o = await lies();
    const stand2 = o.beleg!.find((x) => x.werte.kennung === 'ifc:stand2')!, teil = (k: string) => o.bauteil!.find((x) => x.werte.kennung === k)!;
    assert.equal(stand2.werte.loest_ab, stand1.id);
    assert.deepEqual([teil('w1').werte.menge, teil('w1').beleg!.menge], [23.5, ort], 'gemessen (A) gilt vor dem Plan (B) – auch vor dem neuen Stand');
    assert.deepEqual([teil('w2').werte.menge, teil('w2').beleg!.menge, teil('w2').beleg!.art], [24, stand2.id, stand1.id], 'geändert: am neuen Beleg, der alte Stand ist überholt; unverändert: bleibt am alten Beleg');
    assert.equal(o.angabe!.filter((x) => !x.geloescht && x.werte.traeger === teil('w2').id && x.werte.eigenschaft === 'menge').length, 2, 'die Aussage des alten Stands bleibt stehen');
    assert.equal(teil('w3').geloescht, true);
    assert.equal(o.bauteil!.find((x) => x.werte.name === 'Vordach (von Hand)')!.geloescht, false, 'was nicht aus dieser Datei stammt, bleibt unberührt');
    // Eine weitere Datei für den geplanten Zustand, die das ganze Gebäude zeigt: Was es im Bestand gibt und dort fehlt, ist Abbruch (Entscheidung 3)
    const plan3 = { ...plan1, raeume: [], bauteile: [wand('w1', 'Außenwand Nord', 25), wand('w9', 'Außenwand Anbau', 12)] };
    const cplan = await planen(db, register, wer, p, v, plan3, wie('planung', { zustand: 'ziel', name: 'Planung.ifc' }));
    assert.equal(cplan.je.bauteil!.entfernt, 0, 'eine andere Datei entfernt nichts');
    assert.ok(cplan.hinweise.some((h) => /3 Bauteile des Bestands .* Abbruch/.test(h)));
    await vorgangAusfuehren(db, register, wer, cplan.liste);
    o = await lies();
    assert.deepEqual(['w1', 'w2', 'w4', 'f1', 'w9'].map((k) => o.bauteil!.find((x) => x.werte.kennung === k)!.werte.zustand), ['bestand', 'abbruch', 'abbruch', 'abbruch', ''], 'bleibt · Abbruch · neu');
    assert.equal(o.bauteil!.find((x) => x.werte.name === 'Vordach (von Hand)')!.werte.zustand, '');
    // zeigt die Planung an derselben Wand einen anderen Aufbau, folgen daraus Leistungen (26.12.2026): Das Mauerwerk bleibt, der Putz geht, Dämmung und Putz kommen
    { const plan4 = { ...plan3, bauteile: [{ ...wand('w1', 'Außenwand Nord', 25), schichten: [{ material: 'Oberputz', dicke: 1 }, { material: 'EPS 035', dicke: 16 }, { material: 'Kalksandstein', dicke: 36.5 }] }, wand('w9', 'Außenwand Anbau', 12)] };
      const e = await planen(db, register, wer, p, v, plan4, wie('planung2', { zustand: 'ziel', name: 'Planung.ifc', loestAb: (await lies()).beleg!.find((x) => x.werte.kennung === 'ifc:planung')!.id })); await vorgangAusfuehren(db, register, wer, e.liste);
      const s = await lies(), da = s.leistung!.filter((x) => !x.geloescht && String(x.werte.kennung).startsWith('bauteil:')), schichten = (l: typeof da[number]) => s.aufbau_schicht!.filter((x) => !x.geloescht && x.werte.aufbau === l.werte.aufbau).sort((x, y) => Number(x.werte.reihe) - Number(y.werte.reihe)).map((x) => x.werte.material);
      assert.deepEqual(da.map((l) => [l.werte.art, l.werte.menge, schichten(l)]).sort(), [['geruest', 25, ['Fassadengerüst']], ['herstellen', 25, ['Oberputz', 'EPS 035']], ['rueckbau', 25, ['Rückbau: Putz']]]);
      // was der Bestandsplan zeigt und die Planung nicht, bleibt Abbruch – auch mit ihrem nächsten Stand (vorher wurde es gelöscht, 27.12.2026)
      assert.deepEqual(['w2', 'w4', 'f1'].map((k) => s.bauteil!.find((x) => x.werte.kennung === k)!).map((x) => [x.geloescht, x.werte.zustand]), [[false, 'abbruch'], [false, 'abbruch'], [false, 'abbruch']]);
      // die Planung zeigt wieder den Aufbau von heute: Nichts ist zu tun
      const zurueck = await planen(db, register, wer, p, v, { ...plan3, bauteile: [{ ...wand('w1', 'Außenwand Nord', 25), schichten: [{ material: 'Putz', dicke: 1.5 }, { material: 'Mauerwerk', dicke: 36.5 }] }, wand('w9', 'Außenwand Anbau', 12)] }, wie('planung3', { zustand: 'ziel', name: 'Planung.ifc', loestAb: s.beleg!.find((x) => x.werte.kennung === 'ifc:planung2')!.id })); await vorgangAusfuehren(db, register, wer, zurueck.liste);
      assert.equal((await lies()).leistung!.filter((x) => !x.geloescht && String(x.werte.kennung).startsWith('bauteil:')).length, 0);
      o = await lies(); }
    // nur ein Teil des Gebäudes: Dann bleibt, was fehlt
    assert.ok(!(await planen(db, register, wer, p, v, { ...plan3, bauteile: [wand('w9', 'Außenwand Anbau', 12)] }, wie('teil', { zustand: 'ziel', umfang: 'teil' }))).liste.some((x) => x.objekt === 'angabe' && x.werte?.eigenschaft === 'zustand'));

    // Kostengruppe folgt Art, Lage, Tragfähigkeit – bis jemand sie von Hand setzt
    const kgVon = async (id: string) => (await lies()).bauteil!.find((x) => x.id === id)!.werte.kostengruppe;
    const w2 = o.bauteil!.find((x) => x.werte.kennung === 'w2')!.id;
    await tun(db, leitung, { objekt: 'bauteil', objektId: w2, werte: { tragend: 'ja' } });
    assert.equal(await kgVon(w2), kg['331']);
    await tun(db, leitung, { objekt: 'bauteil', objektId: w2, werte: { kostengruppe: kg['599']! } });
    await tun(db, leitung, { objekt: 'bauteil', objektId: w2, werte: { tragend: '' } });
    assert.equal(await kgVon(w2), kg['599'], 'von Hand gesetzt: bleibt');
    const neu = randomUUID();
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: neu, werte: { projekt: p, version: v, name: 'Fenster Süd', art: 'fenster', lage: 'aussen' } });
    assert.equal(await kgVon(neu), kg['334'], 'beim Anlegen gesetzt');
  } finally { await weg(); }
});

test('Größenschätzung; ein Plan ersetzt, was der frühere Assistent geschätzt hat', async () => {
  // Mehrfachauswahl und Bedingungen im Modell
  assert.equal(pruefeWerte(gebaeudeModell, { massnahme: 'umbau,neubau' }, false).massnahme, 'neubau,umbau', 'gespeichert in der Reihenfolge der Optionen');
  assert.throws(() => pruefeWerte(gebaeudeModell, { massnahme: 'neubau,quatsch' }, false), Eingabefehler);
  // Die Rechnung: EFH, 2 Geschosse, Keller, ausgebautes Satteldach, 150 m² Wohnfläche
  const efh = { nutzung: 'efh', wohnflaeche: 150, geschosszahl: 2, keller: 'wu', dachform: 'sattel', dach_oben: 'ausgebaut', tragwerk: 'massiv' };
  const NEIGUNG = { sattel: 35, walm: 30, pult: 12 }, s = schaetzen(efh, NEIGUNG);
  assert.ok(!('fehlt' in s));
  assert.deepEqual(s.geschosse.map((g) => [g.name, g.ebene]), [['Keller', -1], ['Erdgeschoss', 0], ['1. Obergeschoss', 1], ['Dachgeschoss', 2]]);
  assert.equal(s.bgf, 274.1, '150 m² / 0,75 liegen in 2,7 Geschossen, der Keller kommt dazu');
  const m2 = (x: typeof s, art: string, geschoss: string | null) => x.flaechen.find((f) => f.art === art && f.geschoss === geschoss)!.m2;
  assert.ok(m2(s, 'aussenwand', 'geschoss:0') > m2(s, 'aussenwand', 'geschoss:2') && m2(s, 'fenster', 'geschoss:-1') === 0 && m2(s, 'fenster', 'geschoss:0') > 0, 'im Dachgeschoss nur Giebel und Drempel, im Keller keine Fenster');
  assert.ok('fehlt' in schaetzen({ nutzung: 'efh' }, NEIGUNG), 'ohne Fläche keine Schätzung');
  // nur Grundfläche und Geschosszahl (24.12.2026; das Beispiel des Konzepts: zwei Geschosse, 120 m² Grundfläche): Jedes Geschoss ist so groß wie der Umriss
  const grund = schaetzen({ nutzung: 'efh', grundflaeche: 120, geschosszahl: 2, keller: 'gemauert' }, NEIGUNG);
  assert.ok(!('fehlt' in grund) && grund.bgf === 360 && grund.geschosse.every((x) => x.flaeche === 120) && !grund.annahmen.some((x) => /Wohn-/.test(x)));
  // Staffelgeschoss: zurückgesetzt mit eigenem Flachdach – eigene Ebene mit 70 % Fläche, darüber keine Decke, flaches Dach
  const st = schaetzen({ ...efh, dachform: '', dach_oben: 'staffel' }, NEIGUNG);
  assert.ok(!('fehlt' in st));
  assert.deepEqual(st.geschosse.map((g) => g.name), ['Keller', 'Erdgeschoss', '1. Obergeschoss', 'Staffelgeschoss']);
  assert.equal(st.geschosse[3]!.flaeche, Math.round(st.geschosse[1]!.flaeche * 0.7 * 10) / 10);
  assert.equal(m2(st, 'dach', null), Math.round((st.geschosse[1]!.flaeche) * 1.05 * 10) / 10, 'flaches Dach mit Attika');
  const flach = schaetzen({ nutzung: 'buero', bgf: 900, geschosszahl: 3, dachform: 'flach' }, NEIGUNG);
  assert.ok(!('fehlt' in flach) && flach.geschosse.length === 3 && flach.flaechen.length === 7);

  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const wer = { ...leitung, anmeldename: 'leitung', rolle: rolleId('bueroleitung'), admin: false };
    const [p, v] = [randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus B' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Erste Idee' } });
    const lies = async () => (await schnappschuss(db, register, leitung)).objekte;
    // so stehen die Zeilen des früheren Assistenten in vorhandenen Projekten: Kennung „assistent:…“, Marke „geschätzt“
    const hausId = randomUUID(), g = (ebene: number, name: string) => ({ id: randomUUID(), objekt: 'geschoss', art: 'anlegen' as const, objektId: randomUUID(), herkunft: 'geschaetzt', werte: { projekt: p, version: v, gebaeude: hausId, name, ebene, kennung: `assistent:${hausId}:g${ebene}` } });
    const geschosse = [g(-1, 'Keller'), g(0, 'Erdgeschoss'), g(1, 'Dachgeschoss')];
    const teil2 = (k: string, art: string, menge: number) => ({ id: randomUUID(), objekt: 'bauteil', art: 'anlegen' as const, objektId: randomUUID(), herkunft: 'geschaetzt', werte: { projekt: p, version: v, name: k, art, lage: 'aussen', menge, einheit: 'm2', geschoss: geschosse[1]!.objektId, kennung: `assistent:${hausId}:${k}` } });
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: hausId, werte: { projekt: p, version: v, name: 'Wohnhaus', ...efh } });
    await wieFrueher(db, wer, [...geschosse, teil2('aussenwand:0', 'aussenwand', 90), teil2('fenster:0', 'fenster', 20)]);
    let o = await lies();
    const haus = o.gebaeude![0]!;
    // Jetzt kommt der Plan: ein Gebäude, EG und OG. Das Gebäude bleibt dasselbe (mit seinen Antworten),
    // das geschätzte EG wird das EG aus dem Plan, die geschätzten Bauteile entfallen.
    const eg = o.geschoss!.find((x) => !x.geloescht && x.werte.ebene === 0)!;
    const plan = { schema: 'IFC4', uebersprungen: {}, flaechen_aus_geometrie: 0, gebaeude: [{ kennung: 'haus', name: 'Haus aus dem Plan' }],
      geschosse: [{ kennung: 'eg', name: 'EG', ebene: 0, hoehe: 2.9, gebaeude: 'haus' }, { kennung: 'og', name: 'OG', ebene: 1, hoehe: 2.9, gebaeude: 'haus' }], raeume: [],
      bauteile: [{ kennung: 'w1', art: 'aussenwand', name: 'Außenwand Nord', geschoss: 'eg', lage: 'aussen', menge: 22, einheit: 'm2', abmessung: '', schichten: [] }] };
    const c = await planen(db, register, wer, p, v, plan, { zustand: 'ziel', umfang: 'ganz', loestAb: null, name: 'Plan.ifc', pruefsumme: 'p1' });
    assert.deepEqual([c.je.gebaeude!.neu, c.je.gebaeude!.geaendert, c.je.geschoss!.neu, c.je.geschoss!.geaendert, c.je.geschoss!.entfernt], [0, 1, 0, 2, 1], 'EG und das geschätzte Dachgeschoss (Ebene 1) werden die Geschosse aus dem Plan, der Keller entfällt');
    assert.ok(c.hinweise.some((h) => h.includes('geschätzte Bauteile')));
    await vorgangAusfuehren(db, register, wer, c.liste);
    o = await lies();
    assert.equal(o.gebaeude!.filter((x) => !x.geloescht).length, 1);
    assert.deepEqual([o.gebaeude![0]!.id, o.gebaeude![0]!.werte.name, o.gebaeude![0]!.werte.kennung, o.gebaeude![0]!.werte.tragwerk], [haus.id, 'Wohnhaus', 'haus', 'massiv'], 'der von Hand vergebene Name bleibt');
    assert.deepEqual([o.geschoss!.find((x) => x.id === eg.id)!.werte.kennung, o.geschoss!.find((x) => x.id === eg.id)!.werte.name], ['eg', 'EG']);
    assert.deepEqual(o.bauteil!.filter((x) => !x.geloescht).map((x) => x.werte.kennung), ['w1'], 'nur, was im Plan steht – Technik und Baustelle ergänzt das Einlesen nicht mehr');
  } finally { await weg(); }
});

test('Eingegangene Mail: Betreff, Absender, Text fest – zuordnen und erledigen geht (15.12.2026)', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const [m, p] = [randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus Mail' } });
    await tun(db, leitung, { objekt: 'eingang', art: 'anlegen', objektId: m, werte: { benutzer: leitung.id, betreff: 'Angebot Fenster', von_name: 'Fenster GmbH', zeit: '2026-12-15T09:00:00Z', vorschau: 'Anbei …' } });
    await assert.rejects(tun(db, leitung, { objekt: 'eingang', objektId: m, werte: { betreff: 'geändert' } }), 'Betreff ändern: abgelehnt');
    await assert.rejects(tun(db, leitung, { objekt: 'eingang', objektId: m, werte: { vorschau: 'anderer Text' } }), 'Text ändern: abgelehnt');
    await tun(db, leitung, { objekt: 'eingang', objektId: m, werte: { projekt: p, erledigt: true } });
    const z = (await schnappschuss(db, register, leitung)).objekte.eingang!.find((x) => x.id === m)!;
    assert.deepEqual([z.werte.betreff, z.werte.projekt, z.werte.erledigt], ['Angebot Fenster', p, true]);
  } finally { await weg(); }
});

test('Abnahme: die Mängelliste als eigenes Blatt nach den Unterschriften – nur mit Mängeln (15.12.2026)', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const als = { ...leitung, anmeldename: leitung.name, rolle: rolleId('bueroleitung'), admin: false };
    const [p, a, b] = [randomUUID(), randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus Abnahme', nummer: 'A901' } });
    for (const id of [a, b]) await tun(db, leitung, { objekt: 'abnahme', art: 'anlegen', objektId: id, werte: { projekt: p, arbeiten: 'Außenputz', abnahme_am: '2026-12-15' } });
    await tun(db, leitung, { objekt: 'abnahme_mangel', art: 'anlegen', werte: { projekt: p, abnahme: a, text: 'Riss am Sockel Nordseite', reihe: 1 } as never });
    const mit = (await seiteBauen(db, register, als, 'post.abnahme', a)).html, ohne = (await seiteBauen(db, register, als, 'post.abnahme', b)).html;
    const i = mit.indexOf('Mängelliste zur Abnahmeniederschrift');
    assert.ok(i > 0 && mit.indexOf('Riss am Sockel Nordseite') > i, 'mit Mängeln: eigenes Blatt, die Mängel darauf');
    assert.ok(mit.indexOf('data-stelle="unterschriften"') < i && mit.indexOf('data-stelle="m_unterschriften"') > i, 'Unterschriften der Niederschrift davor, eigene danach');
    assert.ok(!ohne.includes('Mängelliste zur Abnahmeniederschrift') && !ohne.includes('data-stelle="m_unterschriften"'), 'ohne Mängel kein Blatt');
  } finally { await weg(); }
});

test('Ablageordner je Vorgangsart: die Gesprächsnotiz unter „4. Durchführung/Gesprächsnotizen“, andere Vorgänge unter „5. Protokolle“ (15.12.2026)', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const als = { ...leitung, anmeldename: leitung.name, rolle: rolleId('bueroleitung'), admin: false };
    const [p, g, a] = [randomUUID(), randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus Ablage', nummer: 'A900' } });
    await tun(db, leitung, { objekt: 'postvorgang', art: 'anlegen', objektId: g, werte: { projekt: p, art: 'gespraech', datum: '2026-12-15' } });
    await tun(db, leitung, { objekt: 'postvorgang', art: 'anlegen', objektId: a, werte: { projekt: p, art: 'akten', datum: '2026-12-15' } });
    assert.equal((await seiteBauen(db, register, als, 'post.vorgang', g)).ordner, 'A900 4. Durchführung/Gesprächsnotizen');
    assert.equal((await seiteBauen(db, register, als, 'post.vorgang', a)).ordner, 'A900 5. Protokolle');
  } finally { await weg(); }
});

test('Druckwerk: Seite aus dem Objekt, Einstellungen des Büros, nur was man sehen darf', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung, mit, gast } = await leute(db);
    const als = (w: Absender, rolle: string) => ({ ...w, anmeldename: w.name, rolle: rolleId(rolle), admin: rolle === 'admin' });
    const [p, b] = [randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus <A> & Söhne' } });
    await tun(db, leitung, { objekt: 'buero', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000b0e01', werte: { name: 'GK3', ort: 'Essen', plz: '45127' } });
    await tun(db, leitung, { objekt: 'tagesbericht', art: 'anlegen', objektId: b, werte: { projekt: p, nummer: 7, datum: '2026-11-24', uhrzeit: '09:30', titel: 'Bodenplatte', wetter: 'regen', temperatur: 4.5, bauleitung: leitung.id, aufgeraeumt: true } });
    const firma = randomUUID();
    await tun(db, leitung, { objekt: 'kontakt', art: 'anlegen', objektId: firma, werte: { name: 'Rohbau Schmitz GmbH' } });
    const eintrag = (art: string, reihe: number, werte: Record<string, unknown>) => tun(db, leitung, { objekt: 'bericht_eintrag', art: 'anlegen', werte: { projekt: p, bericht: b, art, reihe, ...werte } as never });
    await eintrag('mangel', 2, { text: 'Riss in der Sohle\n<b>fett?</b>', firma, frist: '2026-12-01' });
    await eintrag('mangel', 1, { text: 'Abstandhalter fehlen', erledigt: true });
    await eintrag('anwesend', 1, { firma, text: 'Bewehrung', personen: 4 });
    const A = 'bautagebuch.tagesbericht';
    // Ab Werk das Formular des bisherigen Bauportals: Kästen, Häkchen, 25 mm Heftrand, Fußzeile mit Anschrift des Büros
    let s = await seiteBauen(db, register, als(leitung, 'bueroleitung'), A, b);
    for (const t of ['>BAUTAGEBUCH</span>', 'Haus &lt;A&gt; &amp; Söhne', '<span>4,5 °C Regen</span>', '>Bauleitung vor Ort</div>', '<small>Baustelle aufgeräumt</small><i class="kaestchen an">✓</i>',
      '<small>Maßkontrolle</small><i class="kaestchen"></i>', '>Bemerkungen / Anweisungen</h2>', '>Zu erledigen von GK3:</h2>', '<b>Rohbau Schmitz GmbH:</b> Riss in der Sohle', '(bis 01.12.2026)', '<s>Abstandhalter fehlen</s> (erledigt)',
      '>Anwesende Firmen</th>', 'class="seite formular"', 'margin: 14mm 12mm 18mm 25mm', 'Bautagebuch Nr. 7 · 24.11.2026\\A GK3 · 45127 Essen']) assert.ok(s.html.includes(t), t);
    assert.ok(!s.html.includes('Luftfeuchte') && !s.html.includes('<h2>Weisungen</h2>'), 'leere Teile fallen weg');
    // Vorlage „Tagesblatt“: nummerierte Abschnitte, Wochentag, Unterschriften
    const vorlage = randomUUID();
    await tun(db, leitung, { objekt: 'druckeinstellung', art: 'anlegen', objektId: vorlage, werte: { ausdruck: A, stelle: 'seite.vorlage', wert: 'tagesblatt' } });
    s = await seiteBauen(db, register, als(leitung, 'bueroleitung'), A, b);
    for (const t of ['>Bautagebuch – Tagesblatt</span>', '<span>Dienstag</span>', '<span>24.11.2026, 09:30 Uhr</span>', '>3 · Anordnungen und Absprachen</h2>', 'Kenntnisnahme Bauherrschaft', '>Firma / Gewerk</th>']) assert.ok(s.html.includes(t), t);
    // Die Vorlage „Briefkopf und Tabellen“ (der Ausdruck bis 27.11.2026) mit ihren Einstellungen
    await tun(db, leitung, { objekt: 'druckeinstellung', art: 'aendern', objektId: vorlage, werte: { wert: 'neu' } });
    s = await seiteBauen(db, register, als(leitung, 'bueroleitung'), A, b);
    assert.equal(s.name, 'Tagesbericht 7 24.11.2026 Haus -A- & Söhne.pdf');
    for (const t of ['<h1 data-stelle="titel.text">Tagesbericht Nr. 7</h1>', '24.11.2026<', '<dt>Wetter</dt><dd>Regen</dd>', '<dd>4,5</dd>', '<dt>Bauleitung vor Ort</dt><dd>leitung</dd>', '<dt>Baustelle aufgeräumt</dt><dd>Ja</dd>', '<dt>Maßkontrolle</dt><dd>Nein</dd>',
      'Haus &lt;A&gt; &amp; Söhne', '45127 Essen', '&lt;b&gt;fett?&lt;/b&gt;', 'GK3 · Tagesbericht Nr. 7 vom 24.11.2026', 'counter(pages)', '<h2>Mängel</h2>', '<h2>Anwesende</h2>', 'Rohbau Schmitz GmbH</td>', '01.12.2026', '>✓</td>']) assert.ok(s.html.includes(t), t);
    assert.ok(s.html.indexOf('Abstandhalter fehlen') < s.html.indexOf('Riss in der Sohle'), 'Einträge stehen in der Reihenfolge des Berichts');
    assert.ok(!s.html.includes('<h2>Weisungen</h2>'), 'leere Abschnitte fallen weg');
    // Büro-Logo im Briefkopf: im PDF als Bild selbst (der Druckdienst holt keine Adressen)
    assert.ok(!s.html.includes('class="logo"'), 'ohne Logo kein Bild');
    await db.query("insert into kern_buerodatei (name, inhalt) values ('logo', $1)", [Buffer.from('89504e470d0a1a0a00', 'hex')]);
    s = await seiteBauen(db, register, als(leitung, 'bueroleitung'), A, b);
    assert.ok(s.html.includes('<img class="logo" src="data:image/png;base64,'), 'Logo im Briefkopf');
    // Das Büro stellt ein: andere Überschrift, Temperatur aus, Mängel auch leer zeigen, kleine Schrift
    for (const [stelle, wert] of [['titel.text', 'Bautagesbericht {nummer}'], ['angaben.temperatur.aus', 'ja'], ['weisung.leer', 'ja'], ['angaben.wetter.titel', 'Witterung'], ['mangel.frist.aus', 'ja'], ['mangel.text.titel', 'Mangel'], ['seite.schrift', 'klein']] as [string, string][]) {
      await tun(db, leitung, { objekt: 'druckeinstellung', art: 'anlegen', werte: { ausdruck: A, stelle, wert } });
    }
    await tun(db, leitung, { objekt: 'projekt_mitglied', art: 'anlegen', werte: { projekt: p, benutzer: mit.id } });
    s = await seiteBauen(db, register, als(mit, 'mitarbeiter'), A, b);
    for (const t of ['>Bautagesbericht 7</h1>', '<dt>Witterung</dt>', '<h2>Weisungen</h2>', '>Mangel</th>', 'font: 9pt']) assert.ok(s.html.includes(t), t);
    assert.ok(!s.html.includes('Temperatur') && !s.html.includes('01.12.2026'), 'ausgeblendetes Feld und ausgeblendete Spalte fehlen');
    await assert.rejects(tun(db, mit, { objekt: 'druckeinstellung', art: 'anlegen', werte: { ausdruck: A, stelle: 'kopf.aus', wert: 'ja' } }), Ablehnung, 'das Layout des Büros ändert nur, wer es darf');
    await assert.rejects(seiteBauen(db, register, als(gast, 'gast'), A, b), Ablehnung, 'kein Mitglied des Projekts: kein Ausdruck');
  } finally { await weg(); }
});

test('KI: nach außen nur ohne Namen, im Büro unverändert, Protokoll ohne Inhalt, Gäste nutzen keine KI', async () => {
  // Die Ersetzung selbst
  const e = anonymisieren('Herr Müller (Müller Bau GmbH, 0201 123456, info@mueller-bau.de) und müller sen. – IBAN DE12 3456 7890 1234 5678 90. Müllerstraße bleibt.', ['Müller Bau GmbH', 'Müller', 'ab']);
  assert.equal(e.karte.size, 5, 'Firma, Name, Telefon, E-Mail, IBAN – der zweite „müller“ bekommt dieselbe Nummer');
  assert.ok(!/Müller(?!straße)|müller |0201 123456|mueller-bau|DE12/.test(e.text), e.text);
  assert.ok(e.text.includes('Müllerstraße bleibt'), 'nur ganze Wörter');
  assert.match(e.text, /^Herr \[\[\d{12}\]\] \(\[\[\d{12}\]\], \[\[\d{12}\]\], \[\[\d{12}\]\]\) und \[\[(\d{12})\]\] sen\./);
  const [n] = [...e.karte.keys()];
  assert.equal(klartext(`Vor ${n} und [[${n}]] und [[999999999999]]`, e.karte), `Vor ${e.karte.get(n!)} und ${e.karte.get(n!)} und [[999999999999]]`, 'auch ohne Klammern zurück; Unbekanntes bleibt stehen');

  // andere Schreibweisen desselben Namens, Genitiv, zerlegte Umlaute aus PDFs
  const v = anonymisieren(`Müllers Haus, Mueller, Mu\u0308ller, Wieprechtstr. 15, WIEPRECHTSTRASSE 15, Herr Weiss, Müllermeister. Tel. 0201 – 12 34 56`, ['Müller', 'Wieprechtstraße 15', 'Weiß']);
  assert.match(v.text, /^\[\[\d{12}\]\]s Haus, (\[\[\d{12}\]\], ){4}Herr \[\[\d{12}\]\], Müllermeister\. Tel\. \[\[\d{12}\]\]$/, v.text);
  assert.equal(klartext(v.text, v.karte), 'Müllers Haus, Mueller, Müller, Wieprechtstr. 15, WIEPRECHTSTRASSE 15, Herr Weiss, Müllermeister. Tel. 0201 – 12 34 56', 'zurück im Wortlaut');

  // Der Weg über den Server, mit einem nachgestellten KI-Ausgang
  const gesehen: { anweisung: string; text: string; art: string; schluessel: string }[] = [];
  const ausgang = createServer((req, res) => {
    let roh = ''; req.on('data', (t) => (roh += t)); req.on('end', () => {
      const b = JSON.parse(roh); gesehen.push(b);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ text: `Heute hat ${/\[\[\d{12}\]\]/.exec(b.text)?.[0] ?? 'Müller'} betoniert.`, ein: 30, aus: 9 }));
    });
  });
  await new Promise<void>((r) => ausgang.listen(0, '127.0.0.1', r));
  process.env.KIDIENST_URL = `http://127.0.0.1:${(ausgang.address() as { port: number }).port}`;
  const { db, weg } = await frischeDb();
  try {
    const { admin, mit, gast } = await leute(db);
    const als = (w: Absender, rolle: string) => ({ ...w, anmeldename: w.name, rolle: rolleId(rolle), admin: rolle === 'admin' });
    await tun(db, admin, { objekt: 'kontakt', art: 'anlegen', werte: { name: 'Rohbau Schmitz GmbH', ansprechpartner: 'Jörg Schmitz' } });
    const [buero, aussen, aus] = [randomUUID(), randomUUID(), randomUUID()];
    await tun(db, admin, { objekt: 'ki_anbindung', art: 'anlegen', objektId: buero, werte: { name: 'Büro-KI', art: 'ollama', adresse: 'http://ollama:11434', modell: 'llama', aktiv: true } });
    await tun(db, admin, { objekt: 'ki_anbindung', art: 'anlegen', objektId: aussen, werte: { name: 'Claude', art: 'claude', modell: 'claude-haiku-5-5', aktiv: true } });
    await tun(db, admin, { objekt: 'ki_anbindung', art: 'anlegen', objektId: aus, werte: { name: 'Aus', art: 'openai', modell: 'm', aktiv: false } });
    await assert.rejects(tun(db, mit, { objekt: 'ki_anbindung', art: 'anlegen', werte: { name: 'x', art: 'ollama' } }), Ablehnung, 'einrichten dürfen nur Administrator:innen');
    await geheimnisSetzen(db, `ki.${aussen}`, 'sk-geheim');
    const text = 'Schmitz hat betoniert, Rückfragen an Jörg Schmitz.';
    let r = await kiText(db, als(mit, 'mitarbeiter'), buero, 'ausformulieren', text);
    assert.deepEqual([r.extern, r.ersetzt, gesehen[0]!.text, gesehen[0]!.schluessel], [false, 0, text, ''], 'im Büro bleibt der Text, wie er ist');
    r = await kiText(db, als(mit, 'mitarbeiter'), aussen, 'glaetten', text);
    assert.ok(!/Schmitz|Jörg/.test(gesehen[1]!.text) && gesehen[1]!.anweisung.includes('doppelten eckigen Klammern') && gesehen[1]!.schluessel === 'sk-geheim', gesehen[1]!.text);
    assert.deepEqual([r.extern, r.ersetzt, r.vorschlag], [true, 2, 'Heute hat Schmitz betoniert.'], 'die Antwort kommt in Klartext zurück');
    await assert.rejects(kiText(db, als(mit, 'mitarbeiter'), aus, 'glaetten', text), /ausgeschaltet/);
    // auch die Anschrift der Baustelle (ohne Hausnummer genauso) und weitere Ansprechpersonen eines Kontakts gehen nicht hinaus
    const elektro = randomUUID(), vorher = gesehen.length;
    await tun(db, admin, { objekt: 'kontakt', art: 'anlegen', objektId: elektro, werte: { name: 'Elektro Nord' } });
    await tun(db, admin, { objekt: 'kontaktweg', art: 'anlegen', werte: { kontakt: elektro, art: 'person', wert: 'Hans Ott' } });
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', werte: { name: 'Umbau Nord', strasse: 'Wieprechtstraße 15' } });
    await kiText(db, als(admin, 'admin'), aussen, 'glaetten', 'Baustelle Wieprechtstr. 15: Herr Ott war da, die Wieprechtstraße ist gesperrt.');
    assert.match(gesehen[vorher]!.text, /^Baustelle \[\[\d{12}\]\]: Herr \[\[\d{12}\]\] war da, die \[\[\d{12}\]\] ist gesperrt\.$/);
    await db.query("delete from kern_ki_ausgang where ersetzt = 3");
    await assert.rejects(kiText(db, als(gast, 'gast'), buero, 'glaetten', text), /gibt es nicht/, 'Gäste sehen keine Anbindung');
    await assert.rejects(kiText(db, als(mit, 'mitarbeiter'), buero, 'dichten', text), Ablehnung);
    // Netzsuche: ein Name geht gar nicht hinaus, auch nicht als Nummer; ohne Namen kommt die Antwort mit ihren Quellen
    const vorNetz = gesehen.length;
    await assert.rejects(kiText(db, als(mit, 'mitarbeiter'), aussen, 'netz', 'Was baut Schmitz?'), /enthält Namen/);
    assert.equal(gesehen.length, vorNetz, 'nichts ging hinaus');
    assert.deepEqual((await kiText(db, als(mit, 'mitarbeiter'), aussen, 'netz', 'Was kostet WDVS je m²?')).quellen, [], 'Quellen gehören zur Antwort');
    // „Keine externe KI“ gilt, sobald eines der Projekte im Gespräch sie ausschließt
    const [frei, zu] = [randomUUID(), randomUUID()];
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: frei, werte: { name: 'Umbau Süd' } });
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: zu, werte: { name: 'Umbau West', ki_extern_aus: true } });
    await assert.rejects(kiText(db, als(admin, 'admin'), aussen, 'gespraech', '{}', [frei, zu]), /externe KI abgeschaltet/);
    await kiText(db, als(admin, 'admin'), buero, 'gespraech', '{}', [frei, zu]);
    await db.query("delete from kern_ki_ausgang where aufgabe in ('netz', 'gespraech')");
    const p = (await db.query('select anbindung, aufgabe, extern, ersetzt, tokens_ein, fehler from kern_ki_ausgang order by id')).rows;
    assert.deepEqual(p, [{ anbindung: 'Büro-KI', aufgabe: 'ausformulieren', extern: false, ersetzt: 0, tokens_ein: 30, fehler: null }, { anbindung: 'Claude', aufgabe: 'glaetten', extern: true, ersetzt: 2, tokens_ein: 30, fehler: null }]);
    assert.ok(!JSON.stringify((await db.query('select * from kern_ki_ausgang')).rows).includes('betoniert'), 'im Protokoll steht, dass etwas hinausging – nicht was');
  } finally { await weg(); ausgang.close(); }
});

test('Kataloge: aus dem Kanal mit Prüfsumme, Vorschau, eigene Einträge und Änderungen des Büros bleiben', async () => {
  const datei = (version: number, eintraege: [string, string, string][]) => Buffer.from(JSON.stringify({ id: 'gewerke', version, stand: '2026-01', eintraege: eintraege.map(([schluessel, name, bereich]) => ({ schluessel, werte: { name, norm: schluessel.toUpperCase(), bereich } })) }));
  const dateien: Record<string, Buffer> = {
    '/gewerke/1.json': datei(1, [['din18330', 'Mauerarbeiten', 'rohbau'], ['din18331', 'Betonarbeiten', 'rohbau'], ['din18333', 'Betonwerksteinarbeiten', 'ausbau']]),
    '/gewerke/2.json': datei(2, [['din18330', 'Mauerarbeiten', 'rohbau'], ['din18331', 'Beton- und Stahlbetonarbeiten', 'rohbau'], ['din18340', 'Trockenbauarbeiten', 'ausbau']]),
  };
  let fassung = 1, falsch = false;
  const kanal = createServer((req, res) => {
    const d = dateien[`/gewerke/${fassung}.json`]!;
    if (req.url === '/index.json') return res.end(JSON.stringify({ kataloge: [
      { id: 'gewerke', titel: 'Gewerke', beschreibung: '', version: fassung, stand: '2026-01', quelle: 'Test', datei: `gewerke/${fassung}.json`, sha256: falsch ? 'f'.repeat(64) : createHash('sha256').update(d).digest('hex') },
      { id: 'unbekannt', titel: 'kennt dieses Programm nicht', version: 1, stand: '', quelle: '', datei: 'x.json', sha256: '' }] }));
    res.end(dateien[req.url!] ?? '');
  });
  await new Promise<void>((r) => kanal.listen(0, '127.0.0.1', r));
  process.env.KATALOG_KANAL = `http://127.0.0.1:${(kanal.address() as { port: number }).port}/`;
  const { db, weg } = await frischeDb();
  try {
    const { admin, leitung } = await leute(db);
    const wer = { ...admin, anmeldename: 'admin', rolle: rolleId('admin'), admin: true };
    const lies = async () => (await schnappschuss(db, register, admin)).objekte.gewerk!.filter((x) => !x.geloescht);
    falsch = true;
    await assert.rejects(katalogPlanen(db, register, wer, 'gewerke'), /Prüfsumme/);
    falsch = false;
    await assert.rejects(katalogPlanen(db, register, wer, 'unbekannt'), Ablehnung);
    // Sammelvorschau (09.12.2026): alle Kataloge mit neuerem Stand als ein Plan – hier bietet der Kanal nur die Gewerke an
    { const alle = await katalogePlanen(db, register, wer);
      assert.deepEqual(alle.kataloge, ['gewerke']); assert.equal(alle.je.gewerk!.neu, 3); assert.equal(alle.liste.length, 3);
      assert.match(alle.hinweise[0]!, /^„Gewerke[^“]*“ – Fassung 1, Stand 2026-01: 3 neu\.$/); }
    let p = await katalogPlanen(db, register, wer, 'gewerke');
    assert.equal(p.je.gewerk!.neu, 3);
    await vorgangAusfuehren(db, register, wer, p.liste);
    assert.deepEqual((await lies()).map((x) => [x.werte.kennung, x.herkunft?.name]).sort(), [['din18330', 'katalog'], ['din18331', 'katalog'], ['din18333', 'katalog']]);
    assert.equal((await katalogPlanen(db, register, wer, 'gewerke')).liste.length, 0, 'derselbe Stand noch einmal: nichts zu tun');
    // Das Büro: eigenes Gewerk, eigener Name für die Mauerarbeiten
    await tun(db, leitung, { objekt: 'gewerk', art: 'anlegen', werte: { name: 'Lehmbau (eigenes Gewerk)' } });
    await tun(db, leitung, { objekt: 'gewerk', objektId: (await lies()).find((x) => x.werte.kennung === 'din18330')!.id, werte: { name: 'Maurer' } });
    fassung = 2;
    p = await katalogPlanen(db, register, wer, 'gewerke');
    assert.deepEqual(p.je.gewerk, { neu: 1, geaendert: 1, entfernt: 1, unveraendert: 1, behalten: 1 }, 'die Mauerarbeiten heißen im Büro anders – das bleibt');
    await vorgangAusfuehren(db, register, wer, p.liste);
    assert.deepEqual((await lies()).map((x) => x.werte.name).sort(), ['Beton- und Stahlbetonarbeiten', 'Lehmbau (eigenes Gewerk)', 'Maurer', 'Trockenbauarbeiten']);
  } finally { await weg(); kanal.close(); }
});

test('Wetter: Anschrift der Baustelle → Koordinaten → Werte für Tag und Stunde', async () => {
  assert.deepEqual([wetterlage(0, 5, 20), wetterlage(3, 5, 20), wetterlage(61, 10, 8), wetterlage(73, 10, -1), wetterlage(2, 5, -3), wetterlage(2, 70, 10), wetterlage(95, 20, 22)], ['sonnig', 'bewoelkt', 'regen', 'schnee', 'frost', 'sturm', 'sturm']);
  const gesehen: string[] = [];
  const netz = createServer((req, res) => {
    gesehen.push(req.url!);
    res.setHeader('content-type', 'application/json');
    if (req.url!.startsWith('/search')) return res.end(JSON.stringify(req.url!.includes('Nirgendwo') ? [] : [{ lat: '51.455643', lon: '7.011555' }]));
    const std = <T>(w: (i: number) => T) => Array.from({ length: 24 }, (_, i) => w(i));
    res.end(JSON.stringify({ hourly: { time: std((i) => `2026-11-24T${String(i).padStart(2, '0')}:00`), temperature_2m: std((i) => 2 + i / 4), relative_humidity_2m: std(() => 81.4), precipitation: std((i) => (i === 9 ? 1.25 : 0.1)), weather_code: std((i) => (i === 9 ? 61 : 3)), wind_speed_10m: std(() => 14.6) } }));
  });
  await new Promise<void>((r) => netz.listen(0, '127.0.0.1', r));
  const basis = `http://127.0.0.1:${(netz.address() as { port: number }).port}`;
  process.env.WETTER_GEO_URL = basis; process.env.WETTER_URL = `${basis}/wetter`;
  const { db, weg } = await frischeDb();
  try {
    const { leitung, gast } = await leute(db);
    const als = (w: Absender, rolle: string) => ({ ...w, anmeldename: w.name, rolle: rolleId(rolle), admin: rolle === 'admin' });
    const [p, leer, fern] = [randomUUID(), randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A', strasse: 'Musterweg 1', plz: '45127', ort: 'Essen' } });
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: leer, werte: { name: 'ohne Anschrift' } });
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: fern, werte: { name: 'Haus B', ort: 'Nirgendwo' } });
    const w = await wetterFuer(db, als(leitung, 'bueroleitung'), p, '2026-11-24', '09:30');
    assert.deepEqual(w, { wetter: 'regen', temperatur: 4.3, luftfeuchte: 81, wind: 15, niederschlag: 3.6, ort: 'Musterweg 1, 45127 Essen' });
    assert.ok(gesehen[0]!.includes(encodeURIComponent('Musterweg 1, 45127 Essen')) && !gesehen.join(' ').includes('Haus'), 'hinaus geht die Anschrift, nicht der Projektname');
    assert.ok(gesehen[1]!.includes('latitude=51.456&longitude=7.012') && gesehen[1]!.includes('start_date=2026-11-24'), 'Koordinaten gerundet');
    await wetterFuer(db, als(leitung, 'bueroleitung'), p, '2026-11-24', '15:00');
    assert.equal(gesehen.filter((u) => u.startsWith('/search')).length, 1, 'die Anschrift wird nur einmal nachgeschlagen');
    await assert.rejects(wetterFuer(db, als(leitung, 'bueroleitung'), leer, '2026-11-24', ''), /Anschrift der Baustelle/);
    await assert.rejects(wetterFuer(db, als(leitung, 'bueroleitung'), fern, '2026-11-24', ''), /nicht gefunden/);
    await assert.rejects(wetterFuer(db, als(gast, 'gast'), p, '2026-11-24', ''), /gibt es nicht/, 'nur für Projekte, die man sehen darf');
    // gespeicherter Standort des Projekts (wie bisher lat/lon, aus der Übernahme): gilt vor der Anschrift – auch ohne Anschrift
    await tun(db, leitung, { objekt: 'projekt', art: 'aendern', objektId: leer, werte: { lat: 51.51234, lon: 7.46789 } });
    const suchen = gesehen.filter((u) => u.startsWith('/search')).length;
    await wetterFuer(db, als(leitung, 'bueroleitung'), leer, '2026-11-24', '09:30');
    assert.ok(gesehen.at(-1)!.includes('latitude=51.512&longitude=7.468'), 'Wetter am gespeicherten Standort (gerundet)');
    assert.equal(gesehen.filter((u) => u.startsWith('/search')).length, suchen, 'ohne Suche nach der Anschrift');
  } finally { await weg(); netz.close(); }
});

test('Bundesland der Baustelle: einmal am Projekt, eine Störung des Kartendienstes wird nicht gemerkt, der Plan endet überall am selben Tag', async () => {
  const { bundeslaenderSuchen, bundeslandRegelnAnmelden } = await import('../src/server/bundesland');
  const { lageZu } = await import('../src/server/orte');
  const { planLaden } = await import('../src/server/bauzeitenplan');
  let gestoert = true; const gesehen: string[] = [];
  const netz = createServer((req, res) => {
    const q = new URL(req.url!, 'http://x').searchParams.get('q') ?? ''; gesehen.push(q);
    if (gestoert) { res.statusCode = 503; return res.end(); }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(q.includes('Nirgendwo') ? [] : [{ lat: '51.4', lon: '7.0', address: { 'ISO3166-2-lvl4': q.includes('München') ? 'DE-BY' : 'DE-NW' } }]));
  });
  await new Promise<void>((r) => netz.listen(0, '127.0.0.1', r));
  process.env.WETTER_GEO_URL = `http://127.0.0.1:${(netz.address() as { port: number }).port}`;
  bundeslandRegelnAnmelden();
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const [p, fern, v] = [randomUUID(), randomUUID(), randomUUID()], land = async (id: string) => (await db.query('select bundesland from o_projekt where id = $1', [id])).rows[0].bundesland ?? '';
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus Land', strasse: 'Landweg 9', plz: '45127', ort: 'Essen' } });
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: fern, werte: { name: 'Haus Fern', ort: 'Nirgendwo' } });
    await assert.rejects(bundeslaenderSuchen(db, register), /Fehler 503/);
    assert.equal((await db.query('select count(*)::int as n from kern_ort')).rows[0].n, 0, 'gestört: nichts gemerkt');
    gestoert = false;
    assert.equal(await bundeslaenderSuchen(db, register), 1);
    assert.deepEqual([await land(p), await land(fern)], ['NW', '']);
    assert.equal((await db.query("select lat from kern_ort where schluessel = 'Nirgendwo'")).rows[0].lat, null, 'nicht gefunden: gemerkt');
    const n = gesehen.length;
    assert.deepEqual([await bundeslaenderSuchen(db, register), await lageZu(db, 'Nirgendwo'), gesehen.length], [0, null, n], 'nicht noch einmal gefragt');
    assert.ok(!gesehen.join(' ').includes('Haus'), 'hinaus geht nur die Anschrift');
    // 20 Arbeitstage ab 10.05.2027 mit Fronleichnam (NRW) – PDF und Ansichten rechnen mit demselben Land
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'bauzeitenplan', name: 'A' } });
    await tun(db, leitung, { objekt: 'zeitplan', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, version: v, anfang: '2027-05-10', arbeitswoche: '5' } });
    await tun(db, leitung, { objekt: 'vorgang', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, version: v, name: 'Rohbau', dauer: 20, reihe: 1 } });
    assert.equal((await planLaden(db, register, leitung, v)).plan.erg.endeDatum, '2027-06-08');
    // neue Anschrift: das alte Land gilt nicht mehr und wird neu gesucht
    await tun(db, leitung, { objekt: 'projekt', art: 'aendern', objektId: p, werte: { strasse: 'Isarweg 2', plz: '80331', ort: 'München' } });
    assert.equal(await land(p), '');
    assert.equal(await bundeslaenderSuchen(db, register), 1);
    assert.equal(await land(p), 'BY');
    await tun(db, leitung, { objekt: 'projekt', art: 'aendern', objektId: p, werte: { name: 'Haus Isar' } });
    assert.equal(await land(p), 'BY', 'nur der Name neu: das Land bleibt');
  } finally { await weg(); netz.close(); }
});

test('Projektnummer aus: Die Angebotsbesprechung nennt nur den Namen des Projekts', async () => {
  const { projektnummerVerwenden, mitProjektnummer } = await import('../src/kern/werttext');
  const { ausDenDaten } = await import('../src/module/ava/besprechung');
  const vorher = mitProjektnummer(), q = { projekt: { nummer: 'A528', name: 'Neubau Müller' } } as unknown as Parameters<typeof ausDenDaten>[0];
  try {
    projektnummerVerwenden(false); assert.equal(ausDenDaten(q).bauvorhaben, 'Neubau Müller');
    projektnummerVerwenden(true); assert.equal(ausDenDaten(q).bauvorhaben, 'A528 · Neubau Müller');
  } finally { projektnummerVerwenden(vorher); }
});

test('Fotos: Vorschaubild im Bauportal, Original abgelegt, im Ausdruck eingebettet – nur wer darf', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung, mit, gast } = await leute(db);
    const als = (w: Absender, rolle: string) => ({ ...w, anmeldename: w.name, rolle: rolleId(rolle), admin: rolle === 'admin' });
    const [p, b] = [randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A' } });
    await tun(db, leitung, { objekt: 'tagesbericht', art: 'anlegen', objektId: b, werte: { projekt: p, nummer: 3, datum: '2026-11-24', titel: 'Sohle' } });
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
    const hoch = { projekt: p, bericht: b, name: '../IMG:0001.jpg', original: jpeg, vorschau: jpeg };
    // Ohne eingerichtete Ablage (und auf dem Testserver immer) bleibt das Original im Speicher des Bauportals
    const f = await fotoAblegen(db, register, 'test', als(leitung, 'bueroleitung'), hoch);
    assert.equal(f.ort, 'bauportal');
    const z = (await schnappschuss(db, register, leitung)).objekte.foto!.find((x) => x.id === f.id)!;
    assert.deepEqual([z.werte.name, z.werte.ort, z.werte.reihe, z.werte.bericht], ['..-IMG-0001.jpg'.replace(/^\.+/, ''), 'bauportal', 1, b]);
    const ordner = path.join(process.env.DATEN_PFAD!, 'originale', p);
    assert.ok(existsSync(path.join(ordner, String(z.werte.pfad))) && readdirSync(ordner).length === 1, 'Original liegt im Daten-Volume');
    assert.equal((await db.query('select length(bild) as n from kern_vorschau where id = $1', [f.id])).rows[0].n, 2004);
    assert.equal(((await fotoAblegen(db, register, 'test', als(leitung, 'bueroleitung'), { ...hoch, name: 'zwei.jpg' })) && (await schnappschuss(db, register, leitung)).objekte.foto!.length), 2);
    await assert.rejects(fotoAblegen(db, register, 'test', als(leitung, 'bueroleitung'), { ...hoch, original: Buffer.from('kein Bild') }), /kein Foto/);
    await assert.rejects(fotoAblegen(db, register, 'test', als(leitung, 'bueroleitung'), { ...hoch, bericht: randomUUID() }), /Bericht gibt es nicht/);
    await assert.rejects(fotoAblegen(db, register, 'test', als(mit, 'mitarbeiter'), hoch), Ablehnung, 'kein Mitglied des Projekts');
    await assert.rejects(fotoAblegen(db, register, 'test', als(gast, 'gast'), hoch), Ablehnung);
    const s = await seiteBauen(db, register, als(leitung, 'bueroleitung'), 'bautagebuch.tagesbericht', b);
    assert.ok(s.html.includes('<h2>Fotodokumentation</h2>') && s.html.includes('class="bilder drei neueseite"') && s.html.includes(`<img src="data:image/jpeg;base64,${jpeg.toString('base64').slice(0, 40)}`), 'im PDF steckt das Vorschaubild selbst');
  } finally { await weg(); }
});

test('Aufbau: jede Datei ist ein Baustein mit Beschreibung, die Prüfregeln finden keinen Fehler', async () => {
  const { pruefen, umfeld, codeNetz, datenNetz } = await import('../src/kern/aufbaunetz');
  const q = aufbauLesen() as import('../src/kern/aufbaunetz').Quelltext;
  const d = q.bausteine.find((b) => b.pfad === 'src/server/druck.ts')!;
  assert.ok(d.bereich === 'server' && d.bindetEin.includes('src/kern/druck.ts') && d.stelltBereit.includes('seiteBauen'));
  // Die Prüfregeln (Schichten, Verweise, Beschreibung …) sind eine feste Grenze: kein Befund der Stufe „fehler“
  assert.deepEqual(pruefen(q, register.module).filter((b) => b.stufe === 'fehler').map((b) => `${b.baustein}: ${b.text}`), []);
  // Fremde Schicht wird erkannt
  const kaputt = { ...q, bausteine: q.bausteine.map((b) => (b.pfad === 'src/kern/modell.ts' ? { ...b, bindetEin: [...b.bindetEin, 'src/server/db.ts'] } : b)) };
  assert.ok(pruefen(kaputt, register.module).some((b) => b.regel === 'schicht' && b.baustein === 'src/kern/modell.ts'));
  // Ein Kreis und eine ungenutzte Datei auch
  const kreis = pruefen({ ...q, bausteine: q.bausteine.map((b) => (b.pfad === 'src/kern/werttext.ts' ? { ...b, bindetFest: [...b.bindetFest, 'src/kern/druck.ts'] } : b)) }, register.module);
  assert.ok(kreis.some((b) => b.regel === 'kreis' && b.stufe === 'fehler' && b.text.includes('druck.ts')));
  const allein = pruefen({ ...q, bausteine: [...q.bausteine, { ...d, pfad: 'src/server/allein.ts' }] }, register.module);
  assert.ok(allein.some((b) => b.regel === 'ungenutzt' && b.baustein === 'src/server/allein.ts'));
  // Umfeld: links, wer auf den Bericht verweist, rechts, worauf er verweist; Stufe 2 schließt an
  const u = umfeld(datenNetz(register.module), 'tagesbericht', 2);
  assert.deepEqual(u.map((s) => s.seite), ['herkunft', 'herkunft', 'mitte', 'ziel', 'ziel']);
  assert.ok(u[1]!.ids.includes('bericht_eintrag') && u[3]!.ids.includes('projekt') && !u[3]!.ids.includes('tagesbericht'));
  const c = umfeld(codeNetz(q), 'src/kern/modell.ts', 1);
  assert.ok(c[0]!.ids.length > 10 && c[2]!.ids.length === 0, 'modell.ts wird viel gebraucht und bindet nichts ein');
  const text = aufbauText(register, q, ['POST /api/befehle']);
  for (const t of ['### Bautagebuch (`bautagebuch`', '- `firma` verweis → kontakt', '### `src/kern/modell.ts`', 'POST /api/befehle', 'KI-Ausgang']) assert.ok(text.includes(t), t);
});

test('Übernahme aus dem alten Bautagebuch: Export → Objekte, wiederholbar, nichts doppelt', async () => {
  const exp = { format: 1, tables: {
    contacts: [{ id: 1, name: 'Rohbau Schmitz GmbH', trade: 'Rohbau', phone: '0201 1', email: 'kaputt', art: '' }, { id: 2, name: 'Gerüstbau Ruhr', trade: 'Gerüst' }],
    projects: [{ id: 5, name: 'Haus A', client: 'Familie Muster', street: 'Musterweg 1', zip: '45127', city: 'Essen', folder: '2026-01 Haus A', archived: 0, lat: 51.4556, lon: 7.0115 }, { id: 6, name: 'Altprojekt', archived: 1 }],
    reports: [{ id: 10, project_id: 5, number: 3, date: '2026-04-15', time: '09:15', weather: 'Bedeckt', precip: 'leichter Regen', temp: '7.5', humidity: '81', wind: '12', site_manager: 'Unbekannt, leitung', chk_tidy: 1, chk_photos: 1 },
      { id: 11, project_id: 5, number: 4, date: '' }, { id: 12, project_id: 99, number: 1, date: '2026-01-01' }],
    items: [{ id: 100, report_id: 10, kind: 'anwesende', text: 'Rohbau Schmitz GmbH', contact_id: 1, activity: 'Schalung Decke', headcount: 4 },
      { id: 101, report_id: 10, kind: 'maengel', text: 'Riss in der Sohle', company: 'gerüstbau ruhr', due: '2026-05-01', done: 1 },
      { id: 102, report_id: 10, kind: 'weisungen', text: 'Gerüstlage 3 sichern', company: 'Fremdfirma Neu' }, { id: 103, report_id: 10, kind: 'material', text: 'gibt es nicht mehr' },
      { id: 104, report_id: 10, kind: 'anwesende', text: 'Elektro Unbekannt', activity: 'Leerrohre' }],
    images: [{ id: 7, report_id: 10, file: 'a1b2.jpg', caption: 'Sohle' }, { id: 8, report_id: 12, file: 'weg.jpg' }],
  } };
  const u = altdatenLesen(exp);
  assert.deepEqual([u.kontakte.length, u.projekte.length, u.berichte.length, u.eintraege.length, u.bilder.length], [2, 2, 1, 4, 1]);
  assert.deepEqual(u.berichte[0]!.werte, { nummer: 3, datum: '2026-04-15', uhrzeit: '09:15', titel: 'Tagesbericht 3', wetter: 'regen', temperatur: 7.5, luftfeuchte: 81, wind: 12, aufgeraeumt: true, masskontrolle: false, fotodoku: true, firmen_angesprochen: false });
  assert.deepEqual(u.eintraege.map((e) => [e.werte.art, e.werte.text, e.firma, e.werte.reihe]), [['anwesend', 'Schalung Decke', 'alt:kontakt:1', 1], ['mangel', 'Riss in der Sohle', 'alt:kontakt:2', 1], ['weisung', 'Gerüstlage 3 sichern (Fremdfirma Neu)', '', 1], ['anwesend', 'Elektro Unbekannt – Leerrohre', '', 2]]);
  assert.throws(() => altdatenLesen({ irgendwas: 1 }), Ablehnung);

  const { db, weg } = await frischeDb();
  try {
    const { admin, leitung } = await leute(db);
    const wer = { ...admin, anmeldename: 'admin', rolle: rolleId('admin'), admin: true };
    // Den Kontakt gibt es schon (anders geschrieben), das Projekt auch
    const schon = randomUUID();
    await tun(db, admin, { objekt: 'kontakt', art: 'anlegen', objektId: schon, werte: { name: 'rohbau schmitz gmbh', ort: 'Essen' } });
    let p = await altdatenPlanen(db, register, wer, u);
    assert.deepEqual([p.je.kontakt!.neu, p.je.kontakt!.geaendert, p.je.projekt!.neu, p.je.tagesbericht!.neu, p.je.bericht_eintrag!.neu], [1, 1, 2, 1, 4]);
    assert.ok(p.hinweise.some((h) => h.includes('1 Fotos')) && p.hinweise.some((h) => h.includes('ohne Datum')));
    await vorgangAusfuehren(db, register, wer, p.liste);
    const o = (await schnappschuss(db, register, admin)).objekte;
    const kontakt = o.kontakt!.find((x) => x.id === schon)!;
    assert.deepEqual([o.kontakt!.length, kontakt.werte.name, kontakt.werte.ort, kontakt.werte.gewerk, kontakt.werte.kennung], [2, 'rohbau schmitz gmbh', 'Essen', 'Rohbau', 'alt:kontakt:1'], 'vorhandener Kontakt wird weitergeführt; was von Hand dasteht, bleibt');
    const bericht = o.tagesbericht![0]!;
    assert.deepEqual([bericht.werte.bauleitung, bericht.herkunft?.wetter, o.projekt!.find((x) => x.id === bericht.werte.projekt)!.werte.ordner], [leitung.id, 'uebernahme', '2026-01 Haus A'], 'Bauleitung über den Namen gefunden');
    { const hausA = o.projekt!.find((x) => x.id === bericht.werte.projekt)!.werte, alt = o.projekt!.find((x) => x.werte.name === 'Altprojekt')!.werte;
      assert.deepEqual([hausA.lat, hausA.lon, alt.lat ?? null], [51.4556, 7.0115, null], 'Standort des Projekts übernommen (wie bisher lat/lon)'); }
    const mangel = o.bericht_eintrag!.find((x) => x.werte.art === 'mangel')!;
    assert.deepEqual([mangel.werte.erledigt, mangel.werte.frist, mangel.werte.bericht, o.kontakt!.find((x) => x.id === mangel.werte.firma)!.werte.name], [true, '2026-05-01', bericht.id, 'Gerüstbau Ruhr']);
    assert.equal((await altdatenPlanen(db, register, wer, u)).liste.length, 0, 'derselbe Export noch einmal: nichts zu tun');
    // Später: im alten Bautagebuch kam ein Eintrag dazu, im neuen wurde der Mangel von Hand umformuliert
    await tun(db, leitung, { objekt: 'bericht_eintrag', objektId: mangel.id, werte: { text: 'Riss in der Sohle, Achse B' } });
    exp.tables.items.push({ id: 105, report_id: 10, kind: 'notizen', text: 'Nachgereicht' });
    p = await altdatenPlanen(db, register, wer, altdatenLesen(exp));
    assert.deepEqual(p.je.bericht_eintrag, { neu: 1, geaendert: 0, entfernt: 0, unveraendert: 4, behalten: 1 });

    // Direkt vom alten Bautagebuch: anmelden, Export holen, Fotos samt Vorschaubild nachholen
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 3)]);
    const alt = createServer((req, res) => {
      if (req.url === '/bautagebuch/api/login') {
        let body = ''; req.on('data', (d) => (body += d)); req.on('end', () => {
          const d = JSON.parse(body) as { name: string; password: string };
          if (d.name !== 'chef' || d.password !== 'geheim') { res.writeHead(401, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: 'Name oder Kennwort ist falsch.' })); return; }
          res.writeHead(200, { 'set-cookie': ['session=abc; Path=/; HttpOnly', 'bp_sso=xyz; Path=/'] }); res.end('{"ok":true}');
        }); return;
      }
      if (req.headers.cookie !== 'session=abc; bp_sso=xyz') { res.writeHead(401); res.end(); return; }
      if (req.url === '/bautagebuch/api/export') { res.end(JSON.stringify(exp)); return; }
      if (req.url === '/bautagebuch/uploads/a1b2.jpg' || req.url === '/bautagebuch/api/thumb/240/a1b2.jpg') { res.writeHead(200, { 'content-type': 'image/jpeg' }); res.end(jpeg); return; }
      res.writeHead(404); res.end();
    });
    await new Promise<void>((r) => alt.listen(0, '127.0.0.1', r));
    try {
      const adresse = `http://127.0.0.1:${(alt.address() as { port: number }).port}/bautagebuch/`;
      await assert.rejects(altAnmelden(adresse, 'chef', 'falsch'), /Anmeldung am alten Bautagebuch abgelehnt: Name oder Kennwort ist falsch/);
      await assert.rejects(altAnmelden('ftp://x', 'chef', 'geheim'), /https/);
      const quelle = await altAnmelden(adresse, 'chef', 'geheim');
      assert.equal(altdatenLesen(JSON.parse((await quelle.holen('api/export')).toString())).bilder.length, 1);
      for (const b of u.bilder) await db.query('insert into kern_altbild (datei, bericht, beschriftung, reihe) values ($1,$2,$3,$4)', [b.datei, b.bericht, b.beschriftung, b.reihe]);
      const stand = { n: 0, von: 0, fehler: [] as string[] };
      await altFotosHolen(db, register, 'test', wer, quelle, stand, () => undefined);
      assert.deepEqual([stand.n, stand.von, stand.fehler], [1, 1, []]);
      const foto = (await schnappschuss(db, register, admin)).objekte.foto!;
      assert.deepEqual(foto.map((f) => [f.werte.beschriftung, f.werte.kennung, f.herkunft?.name]), [['Sohle', 'alt:bild:a1b2.jpg', 'uebernahme']]);
      await altFotosHolen(db, register, 'test', wer, quelle, stand, () => undefined);
      assert.equal((await schnappschuss(db, register, admin)).objekte.foto!.length, 1, 'noch einmal: nichts doppelt');
    } finally { alt.close(); }
  } finally { await weg(); }
});

test('Geheimnisse: verschlüsselt in der Datenbank, lesbar nur mit dem Schlüssel aus dem Daten-Volume', async () => {
  const { db, weg } = await frischeDb();
  try {
    await geheimnisSetzen(db, 'ablage.kennwort', 'Sehr Geheim! äöü');
    const roh = (await db.query("select wert from kern_geheimnis where name = 'ablage.kennwort'")).rows[0].wert as string;
    assert.ok(!roh.includes('Geheim') && !Buffer.from(roh, 'base64').toString('latin1').includes('Geheim'));
    assert.equal(await geheimnisLesen(db, 'ablage.kennwort'), 'Sehr Geheim! äöü');
    await geheimnisSetzen(db, 'ablage.kennwort', 'neu');
    assert.equal(await geheimnisLesen(db, 'ablage.kennwort'), 'neu');
    assert.equal(await geheimnisLesen(db, 'gibtsnicht'), null);
  } finally { await weg(); }
});

test('Übernahme: Benutzer aus dem ersten Stand werden zu Objekten und können sich weiter anmelden', async () => {
  const id = randomUUID();
  const { db, weg } = await frischeDb(async (d) => {
    await d.query(`create table kern_benutzer (id uuid primary key, name text not null, anmeldename text not null unique, kennwort text not null, rolle text not null default 'mitarbeiter', erstellt timestamptz not null default now())`);
    await d.query(`create table kern_kennwort (benutzer_id uuid primary key, kennwort text not null, geaendert timestamptz not null default now(), vorlaeufig boolean not null default false)`);
    await kennwortSetzen(d, id, 'ein-langes-kennwort');
    const h = (await d.query('select kennwort from kern_kennwort')).rows[0].kennwort;
    await d.query('drop table kern_kennwort');
    await d.query('insert into kern_benutzer (id, name, anmeldename, kennwort, rolle) values ($1,$2,$3,$4,$5)', [id, 'Matthias', 'mk', h, 'admin']);
  });
  const app = await baueServer({ db, register, version: 'v-test', stand: '2026-12-23T03:29:00Z', umgebung: 'test' });
  try {
    // der Zustand nennt Version und Zeitpunkt des Builds – der Testserver zeigt beides im Banner
    const z = (await app.inject({ method: 'GET', url: '/api/zustand' })).json();
    assert.deepEqual([z.version, z.stand, z.umgebung], ['v-test', '2026-12-23T03:29:00Z', 'test']);
    const r = await app.inject({ method: 'POST', url: '/api/anmelden', payload: { anmeldename: 'mk', kennwort: 'ein-langes-kennwort' } });
    assert.equal(r.statusCode, 200);
    assert.equal(r.json().benutzer.admin, true);
    assert.equal((await db.query("select to_regclass('kern_benutzer') as t")).rows[0].t, null);
  } finally { await app.close(); await weg(); }
});

test('Server: Einrichtungsassistent, Anmeldung, Kennwort, Befehle, gefilterter Live-Strom', async () => {
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    // lange Platzhalter (z. B. Kennung einer Datei für Bauportal Office, Projekt + Pfad in Base64): die Route wird gefunden (05.12.2026)
    assert.equal((await app.inject({ method: 'GET', url: '/api/bild/' + 'x'.repeat(600) })).statusCode, 401, 'lange Kennung trifft die Route');
    // „von fremder Seite“: unsere Aufrufe ja – Bauportal Office nein (Collabora prüft seinen Schlüssel; der PDF-Editor öffnet es aus tauri.localhost)
    const fremd = { origin: 'http://tauri.localhost' };
    assert.equal((await app.inject({ method: 'POST', url: '/api/abmelden', headers: fremd })).statusCode, 403);
    assert.notEqual((await app.inject({ method: 'POST', url: '/office/browser/x/cool.html', headers: fremd })).statusCode, 403, 'Office aus dem PDF-Editor');
    const adresse = await app.listen({ host: '127.0.0.1', port: 0 });
    const ruf = async (pfad: string, o: { body?: unknown; cookie?: string } = {}) => {
      const r = await fetch(adresse + pfad, {
        method: o.body ? 'POST' : 'GET',
        headers: { ...(o.body ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) },
        body: o.body ? JSON.stringify(o.body) : undefined,
      });
      return { status: r.status, daten: await r.json() as any, cookie: r.headers.get('set-cookie')?.split(';')[0] };
    };
    assert.equal((await ruf('/api/zustand')).daten.eingerichtet, false);
    assert.equal((await ruf('/api/schnappschuss')).status, 401);
    assert.equal((await ruf('/api/einrichtung', { body: { name: 'M', anmeldename: 'mk', kennwort: 'kurz' } })).status, 400);
    assert.equal((await ruf('/api/zustand')).daten.eingerichtet, false, 'fehlgeschlagene Einrichtung hinterlässt nichts');
    const ein = await ruf('/api/einrichtung', { body: { name: 'Matthias', anmeldename: 'MK', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', bundesland: 'Nordrhein-Westfalen', musterprojekt: true } });
    assert.equal(ein.status, 200);
    assert.equal((await ruf('/api/einrichtung', { body: { name: 'Böse', anmeldename: 'x1', kennwort: 'ein-langes-kennwort' } })).status, 400, 'Einrichtung nur einmal');
    assert.equal((await ruf('/api/anmelden', { body: { anmeldename: 'mk', kennwort: 'falsch' } })).status, 401);
    const cookie = (await ruf('/api/anmelden', { body: { anmeldename: 'mk', kennwort: 'ein-langes-kennwort' } })).cookie!;
    const z = (await ruf('/api/zustand', { cookie })).daten;
    assert.equal(z.benutzer.admin, true);
    assert.deepEqual(z.module.map((m: any) => m.id), ['adressen', 'projekte', 'gebaeudemodell', 'dateien', 'bautagebuch', 'bauzeitenplan', 'ava', 'baukosten', 'bauantrag', 'waermeschutz', 'zeiten', 'honorar', 'akquise', 'personal', 'karte', 'post', 'wiki', 'kataloge', 'verwaltung']);
    assert.equal(z.rechte.kontakt.loeschen, true);
    const s0 = (await ruf('/api/schnappschuss', { cookie })).daten;
    assert.equal(s0.objekte.buero[0].werte.name, 'GK3');
    assert.equal(s0.objekte.projekt[0].werte.name, 'Musterprojekt Wohnhaus');
    assert.equal(s0.objekte.kontakt.length, 4);   // mit der Bauherr:in des Musterprojekts

    // Kollegin anlegen (Befehl) und Kennwort setzen
    const kid = randomUUID();
    const neu = await ruf('/api/befehle', { cookie, body: { befehle: [bef({ objekt: 'benutzer', art: 'anlegen', objektId: kid, werte: { name: 'Kollegin', anmeldename: 'kollegin', rolle: rolleId('mitarbeiter') } })] } });
    assert.ok(neu.daten.ergebnis[0].seq);
    assert.equal((await ruf('/api/anmelden', { body: { anmeldename: 'kollegin', kennwort: 'noch-ein-kennwort' } })).status, 401, 'ohne Kennwort keine Anmeldung');
    assert.equal((await ruf('/api/kennwort', { cookie, body: { benutzerId: kid, kennwort: 'noch-ein-kennwort' } })).status, 200);
    const k = (await ruf('/api/anmelden', { body: { anmeldename: 'kollegin', kennwort: 'noch-ein-kennwort' } })).cookie!;
    assert.equal((await ruf('/api/schnappschuss', { cookie: k })).status, 403, 'von Administrator:innen gesetzt: erst ein eigenes Kennwort vergeben');
    assert.equal((await ruf('/api/kennwort', { cookie: k, body: { benutzerId: z.benutzer.id, kennwort: 'gekapert-gekapert' } })).status, 403);
    assert.equal((await ruf('/api/kennwort', { cookie: k, body: { kennwort: 'mein-neues-kennwort', altesKennwort: 'falsch' } })).status, 400);
    assert.equal((await ruf('/api/kennwort', { cookie: k, body: { kennwort: 'mein-neues-kennwort', altesKennwort: 'noch-ein-kennwort' } })).status, 200);
    const zk = (await ruf('/api/zustand', { cookie: k })).daten;
    assert.deepEqual([zk.rechte.kontakt.schreiben, zk.rechte.kontakt.loeschen, zk.rechte.benutzer.schreiben], [true, false, false]);
    assert.deepEqual(zk.projekte, []);

    // Live-Strom der Kollegin: Kontakte kommen an, das Projekt (kein Mitglied) nicht.
    const strom = await fetch(adresse + `/api/strom?seit=${s0.stand + 1}`, { headers: { cookie: k } });
    const leser = strom.body!.getReader();
    const id = randomUUID();
    const antwort = await ruf('/api/befehle', { cookie, body: { befehle: [
      bef({ art: 'anlegen', objektId: id, werte: { name: 'Dach GmbH' } }),
      bef({ objektId: id, werte: { email: 'kaputt' } }),
      bef({ objekt: 'projekt', objektId: s0.objekte.projekt[0].id, werte: { ort: 'Geheim' } }),
      bef({ objektId: id, werte: { ort: 'Essen' } }),
    ] } });
    assert.deepEqual(antwort.daten.ergebnis.map((e: any) => !!e.fehler), [false, true, false, false]);
    let text = '';
    while (!/"ort":"Essen"/.test(text)) text += new TextDecoder().decode((await leser.read()).value);
    assert.ok(text.indexOf('Dach GmbH') < text.indexOf('"ort":"Essen"'));
    assert.match(text, /event: aktuell/);
    assert.doesNotMatch(text, /Geheim/);

    // Sperren: der Strom der Kollegin endet, ihre Sitzung gilt nicht mehr.
    await ruf('/api/befehle', { cookie, body: { befehle: [bef({ objekt: 'benutzer', objektId: kid, werte: { gesperrt: true } })] } });
    for (;;) { const t = await leser.read(); if (t.done) break; }
    assert.equal((await ruf('/api/schnappschuss', { cookie: k })).status, 401);

    await ruf('/api/abmelden', { cookie, body: {} });
    assert.equal((await ruf('/api/schnappschuss', { cookie })).status, 401);
  } finally { await app.close(); await weg(); }
});

test('Gebäudemodell: Kostengruppe aus Art, Lage, Tragfähigkeit; U-Wert eines Aufbaus', () => {
  assert.deepEqual([['aussenwand', 'aussen', 'ja'], ['aussenwand', 'aussen', 'nein'], ['aussenwand', 'aussen', ''], ['innenwand', 'innen', 'ja'], ['fenster', 'innen', ''], ['dach', 'aussen', ''], ['bodenplatte', 'aussen', ''], ['sonstiges', '', '']]
    .map(([a, l, t]) => kostengruppeNummer(a, l, t)), ['331', '332', '330', '341', '344', '361', '322', null]);
  // U-Wert eines Aufbaus: dieselbe Rechnung wie im Wärmeschutz
  const b = rechenmodell(typVonArt('aussenwand'), [{ dicke: 36.5, lambda: 0.08, reihe: 1 }], () => undefined);
  assert.equal(Math.round(uWert(b).u * 100) / 100, 0.21);   // 1 / (0,13 + 4,5625 + 0,04)
  assert.deepEqual(fehlt(rechenmodell('wand', [{ dicke: 36.5, lambda: 0.08, reihe: 1 }, { dicke: 1.5, lambda: null, material: 'Putz', reihe: 2 }], () => undefined)), ['Putz'], 'ohne λ kein Wert');
});

test('Bauzeitenplan: Plan der Gantt-App in eine Version übernehmen, wiederholbar, Hand-Änderungen bleiben', async () => {
  const { altplanLesen } = await import('../src/module/bauzeitenplan/austausch');
  const { planUebernehmen, planLaden } = await import('../src/server/bauzeitenplan');
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const wer = { ...leitung, anmeldename: 'leitung', rolle: rolleId('bueroleitung'), admin: false };
    const [p, v] = [randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'bauzeitenplan', name: 'Start' } });
    const alt = { name: 'Haus A', startDate: '2026-11-16', cal: { week: 5 }, tasks: [{ uid: 1, name: 'Mauern', lvl: 0, dur: 10 }, { uid: 2, name: 'Decke', lvl: 0, dur: 5, preds: [{ uid: 1, type: 'FS', lag: 0 }] }] };
    const plane = () => alsBenutzer(db, wer, (c) => planUebernehmen(c, register, { projekt: p, version: v }, altplanLesen(alt, 'alt-gantt:7:'), 'alt-gantt:7:'));
    const a = await plane();
    assert.deepEqual([a.je.zeitplan!.neu, a.je.vorgang!.neu, a.je.verknuepfung!.neu], [1, 2, 1]);
    await vorgangAusfuehren(db, register, wer, a.liste);
    assert.equal((await plane()).liste.length, 0, 'derselbe Plan noch einmal: nichts zu tun');
    const l = await planLaden(db, register, wer, v);
    assert.deepEqual(l.plan.zeilen.map((z) => [z.name, z.termin.anfang, z.termin.ende, z.vorg]), [['Mauern', '2026-11-16', '2026-11-27', ''], ['Decke', '2026-11-30', '2026-12-04', '1']]);
    // von Hand: Dauer der Decke geändert; neuer Stand der Gantt-App ändert sie auch – die Hand-Änderung bleibt
    const decke = l.plan.reihe.find((x) => x.werte.name === 'Decke')!;
    await tun(db, leitung, { objekt: 'vorgang', objektId: decke.id, werte: { dauer: 6 } });
    alt.tasks[1]!.dur = 8;
    const b = await plane();
    assert.deepEqual(b.je.vorgang, { neu: 0, geaendert: 0, entfernt: 0, unveraendert: 2, behalten: 1 });
  } finally { await weg(); }
});

test('Adressen aufräumen: Doppelte finden, zusammenführen, Verweise wandern mit, Beteiligte nur einmal', async () => {
  const { nameSchluessel, doppelteFinden } = await import('../src/server/adressen');
  assert.equal(nameSchluessel('Müller Bau GmbH & Co. KG'), nameSchluessel('mueller bau'));
  assert.deepEqual(doppelteFinden([
    { id: 'a', werte: { name: 'Müller Bau GmbH' } }, { id: 'b', werte: { name: 'Mueller Bau' } },
    { id: 'c', werte: { name: 'Schmidt', telefon: '0201 123456' } }, { id: 'd', werte: { name: 'Elektro Schmidt', telefon: '+49 201 123456' } },
    { id: 'e', werte: { name: 'Einzeln' } },
  ]).map((g) => g.ids), [['a', 'b'], ['c', 'd']]);
  // Regler (01.12.2026): mittel – ähnliche Namen (Tippfehler); grob – auch Namen mit Zusatz
  const K = [{ id: 'm', werte: { name: 'Meyer Elektro' } }, { id: 'n', werte: { name: 'Meier Elektro' } }, { id: 'h', werte: { name: 'Hoffmann' } }, { id: 'i', werte: { name: 'Hoffmann Dachbau' } }];
  assert.deepEqual(doppelteFinden(K, 'fein').map((g) => g.ids), []);
  assert.deepEqual(doppelteFinden(K, 'mittel').map((g) => [g.ids, g.grund]), [[['m', 'n'], ['ähnlicher Name']]]);
  assert.deepEqual(doppelteFinden(K, 'grob').map((g) => [g.ids, g.grund]), [[['m', 'n'], ['ähnlicher Name']], [['h', 'i'], ['Name mit Zusatz']]]);
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    const adresse = await app.listen({ host: '127.0.0.1', port: 0 });
    const ruf = async (pfad: string, o: { body?: unknown; cookie?: string } = {}) => {
      const r = await fetch(adresse + pfad, { method: o.body ? 'POST' : 'GET', headers: { ...(o.body ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined });
      return { status: r.status, daten: await r.json() as any, cookie: r.headers.get('set-cookie')?.split(';')[0] };
    };
    await ruf('/api/einrichtung', { body: { name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true } });
    const cookie = (await ruf('/api/anmelden', { body: { anmeldename: 'mk', kennwort: 'ein-langes-kennwort' } })).cookie!;
    const p = (await ruf('/api/schnappschuss', { cookie })).daten.objekte.projekt[0].id as string;
    const [k1, k2] = [randomUUID(), randomUUID()];
    const [b1, b2, bericht, e1] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const befehle = [
      bef({ art: 'anlegen', objektId: k1, werte: { name: 'Dachbau Krause GmbH', telefon: '0201 55555' } }),
      bef({ art: 'anlegen', objektId: k2, werte: { name: 'dachbau krause', email: 'info@krause.de', notiz: 'Chef: Herr Krause' } }),
      bef({ objekt: 'projekt_kontakt', art: 'anlegen', objektId: b1, werte: { projekt: p, kontakt: k1, aufgabe: 'Dach' } }),
      bef({ objekt: 'projekt_kontakt', art: 'anlegen', objektId: b2, werte: { projekt: p, kontakt: k2, aufgabe: 'Dach' } }),
      bef({ objekt: 'tagesbericht', art: 'anlegen', objektId: bericht, werte: { projekt: p, datum: '2026-11-25', titel: 'Dach' } }),
      bef({ objekt: 'bericht_eintrag', art: 'anlegen', objektId: e1, werte: { projekt: p, bericht, art: 'mangel', text: 'Ortgang', firma: k2 } }),
    ];
    const r0 = await ruf('/api/befehle', { cookie, body: { befehle } });
    assert.ok(r0.daten.ergebnis.every((e: any) => e.seq), JSON.stringify(r0.daten));
    const gruppen = (await ruf('/api/adressen/doppelte', { cookie })).daten;
    assert.deepEqual(gruppen.map((g: any) => g.ids.sort()), [[k1, k2].sort()]);
    const v = (await ruf('/api/adressen/zusammenfuehren', { cookie, body: { gruppen: [{ behalten: k1, weg: [k2] }] } })).daten;
    assert.equal(v.je.Kontakte.entfernt, 1);
    assert.equal((await ruf('/api/uebernehmen', { cookie, body: { token: v.token } })).status, 200);
    const s = (await ruf('/api/schnappschuss', { cookie })).daten.objekte;
    const k = s.kontakt.find((x: any) => x.id === k1);
    assert.equal(k.werte.email, 'info@krause.de', 'leere Angabe ergänzt');
    assert.equal(k.werte.telefon, '0201 55555');
    assert.ok(s.kontakt.find((x: any) => x.id === k2)?.geloescht ?? true, 'Doppelter entfernt');
    assert.equal(s.bericht_eintrag.find((x: any) => x.id === e1).werte.firma, k1, 'Mangel zeigt auf den behaltenen');
    assert.deepEqual(s.projekt_kontakt.filter((x: any) => !x.geloescht && x.werte.projekt === p && x.werte.kontakt === k1).map((x: any) => x.id), [b1], 'Beteiligt nur einmal');
    assert.equal((await ruf('/api/adressen/doppelte', { cookie })).daten.length, 0);
  } finally { await app.close(); await weg(); }
});

test('Telefonanlage: Name zur Nummer und Yealink-Verzeichnis nur aus dem Büronetz mit Schlüssel, Ausschalten sperrt', async () => {
  const { BUERO_ID } = await import('../src/module/verwaltung/beipackzettel');
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    const adresse = await app.listen({ host: '127.0.0.1', port: 0 });
    const ruf = async (pfad: string, o: { body?: unknown; cookie?: string } = {}) => {
      const r = await fetch(adresse + pfad, { method: o.body ? 'POST' : 'GET', headers: { ...(o.body ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined });
      const t = await r.text();
      let daten: any = t; try { daten = JSON.parse(t); } catch { /* Text */ }
      return { status: r.status, daten, cookie: r.headers.get('set-cookie')?.split(';')[0] };
    };
    await ruf('/api/einrichtung', { body: { name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3' } });
    const cookie = (await ruf('/api/anmelden', { body: { anmeldename: 'mk', kennwort: 'ein-langes-kennwort' } })).cookie!;
    const anlage = randomUUID(), k = randomUUID();
    await ruf('/api/befehle', { cookie, body: { befehle: [
      bef({ objekt: 'telefonanlage', art: 'anlegen', objektId: anlage, werte: { name: 'FreePBX', aktiv: true } }),
      bef({ art: 'anlegen', objektId: k, werte: { name: 'Muster Bau GmbH', art: 'firma', telefon: '0201 12345-0' } }),
    ] } });
    const schluessel = (await ruf('/api/telefon/schluessel', { cookie, body: { anlage } })).daten.schluessel as string;
    assert.match(schluessel, /^bpt_/);
    const name = (nr: string, s = schluessel) => ruf(`/api/telefon/name?schluessel=${s}&nummer=${encodeURIComponent(nr)}`);
    assert.equal((await name('020112345 27')).status, 403, 'ohne eingetragenes Büronetz nichts');
    await ruf('/api/befehle', { cookie, body: { befehle: [bef({ objekt: 'buero', objektId: BUERO_ID, werte: { buero_netze: '127.0.0.0/8' } })] } });
    assert.deepEqual([(await name('020112345 27')).status, (await name('020112345 27')).daten], [200, 'Muster Bau GmbH']);
    assert.equal((await name('0201 999999')).daten, '', 'unbekannt: leer');
    assert.equal((await name('0201 12345', schluessel.slice(0, -2) + 'xx')).status, 401, 'falscher Schlüssel');
    assert.equal((await ruf('/api/telefon/name?nummer=0201123450')).status, 401, 'ohne Schlüssel');
    const xml = await ruf(`/api/telefon/yealink.xml?schluessel=${schluessel}&suche=muster`);
    assert.match(xml.daten, /<Name>Muster Bau GmbH<\/Name><Telephone label="Telefon">0201123450<\/Telephone>/);
    // ein neuer Schlüssel ersetzt den alten; Ausschalten sperrt sofort
    const neu = (await ruf('/api/telefon/schluessel', { cookie, body: { anlage } })).daten.schluessel as string;
    assert.equal((await name('0201123450')).status, 401, 'alter Schlüssel gilt nicht mehr');
    assert.equal((await name('0201123450', neu)).status, 200);
    await ruf('/api/befehle', { cookie, body: { befehle: [bef({ objekt: 'telefonanlage', objektId: anlage, werte: { aktiv: false } })] } });
    assert.equal((await name('0201123450', neu)).status, 401);
  } finally { await app.close(); await weg(); }
});

test('Prüf-KI: nur mit Schlüssel, nur lesen, Ratschläge landen in der Verwaltung, Ausschalten sperrt', async () => {
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    const adresse = await app.listen({ host: '127.0.0.1', port: 0 });
    const ruf = async (pfad: string, o: { body?: unknown; cookie?: string; schluessel?: string } = {}) => {
      const r = await fetch(adresse + pfad, { method: o.body ? 'POST' : 'GET', headers: { ...(o.body ? { 'content-type': 'application/json' } : {}), ...(o.cookie ? { cookie: o.cookie } : {}), ...(o.schluessel ? { authorization: `Bearer ${o.schluessel}` } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined });
      const t = await r.text();
      let daten: any = t; try { daten = JSON.parse(t); } catch { /* Text */ }
      return { status: r.status, daten, cookie: r.headers.get('set-cookie')?.split(';')[0] };
    };
    await ruf('/api/einrichtung', { body: { name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', musterprojekt: true } });
    const cookie = (await ruf('/api/anmelden', { body: { anmeldename: 'mk', kennwort: 'ein-langes-kennwort' } })).cookie!;
    const z = randomUUID();
    await ruf('/api/befehle', { cookie, body: { befehle: [bef({ objekt: 'pruefzugang', art: 'anlegen', objektId: z, werte: { name: 'Prüf-KI', aktiv: true } })] } });
    const schluessel = (await ruf('/api/pruefer/schluessel', { cookie, body: { zugang: z } })).daten.schluessel as string;
    assert.match(schluessel, /^bpp_/);
    assert.equal((await ruf('/api/pruefer')).status, 401, 'ohne Schlüssel nichts');
    assert.equal((await ruf('/api/pruefer', { schluessel: schluessel.slice(0, -2) + 'xx' })).status, 401, 'falscher Schlüssel');
    const start = await ruf('/api/pruefer', { schluessel });
    assert.equal(start.status, 200);
    assert.ok(start.daten.wege['POST /api/pruefer/ratschlag'] && start.daten.regeln.schicht);
    assert.ok((await ruf('/api/pruefer/aufbau', { schluessel })).daten.includes('# Bauportal – Aufbau'));
    const u = (await ruf('/api/pruefer/umfeld?sicht=daten&wahl=bericht_eintrag&tiefe=1', { schluessel })).daten;
    assert.ok(u.spalten[2].ids.includes('kontakt'), 'Ziel des Eintrags: Kontakt');
    assert.ok(Array.isArray((await ruf('/api/pruefer/pruefung', { schluessel })).daten.befunde));
    assert.ok((await ruf('/api/pruefer/betrieb', { schluessel })).daten.tabellen.includes('o_kontakt'));
    // Projektdaten und Befehle gibt es mit dem Schlüssel nicht
    assert.equal((await ruf('/api/schnappschuss', { schluessel })).status, 401);
    assert.equal((await ruf('/api/befehle', { schluessel, body: { befehle: [] } })).status, 401);
    // Ratschlag schicken, in der Verwaltung sehen, Antwort zurücklesen
    const r = await ruf('/api/pruefer/ratschlag', { schluessel, body: { titel: 'abgleich.ts in einen Ordner „Unterbau“', text: 'Dann braucht die Schichtregel keine Ausnahme.', baustein: 'src/ui/abgleich.ts', regel: 'schicht' } });
    assert.equal(r.status, 200, JSON.stringify(r.daten));
    const s = (await ruf('/api/schnappschuss', { cookie })).daten.objekte.pruefrat;
    assert.equal(s[0].werte.stand, 'offen');
    assert.equal(s[0].werte.zugang, z);
    await ruf('/api/befehle', { cookie, body: { befehle: [bef({ objekt: 'pruefrat', objektId: r.daten.id, werte: { stand: 'angenommen', antwort: 'Machen wir.' } })] } });
    const liste = (await ruf('/api/pruefer/ratschlaege', { schluessel })).daten;
    assert.deepEqual([liste[0].stand, liste[0].antwort], ['angenommen', 'Machen wir.']);
    // Lese-Link (Chat-KI): Schlüssel in der Adresse, nur GET, Wege als volle Adressen; ein Kopf-Schlüssel geht nicht in der Adresse
    const link = (await ruf('/api/pruefer/link', { cookie, body: { zugang: z } })).daten as { schluessel: string; bis: string };
    assert.match(link.schluessel, /^bpl_/);
    assert.ok(Date.parse(link.bis) - Date.now() < 86_400_000 + 5000, 'Lese-Link gilt 24 Stunden');
    const l = await ruf(`/api/pruefer?schluessel=${link.schluessel}`);
    assert.equal(l.status, 200);
    assert.ok(Object.keys(l.daten.wege).every((w: string) => w.startsWith('http') && w.includes(`schluessel=${link.schluessel}`)) && /JSON-Liste/.test(l.daten.ratschlaege_zurueck));
    assert.equal((await ruf(`/api/pruefer/aufbau?schluessel=${link.schluessel}`)).status, 200);
    assert.equal((await ruf(`/api/pruefer/ratschlag?schluessel=${link.schluessel}`, { body: { titel: 'x' } })).status, 401, 'mit dem Lese-Link nichts schicken');
    assert.equal((await ruf(`/api/pruefer?schluessel=${schluessel}`)).status, 401, 'der Kopf-Schlüssel gilt nicht in der Adresse');
    // Antwort der Chat-KI einfügen
    const ein = await ruf('/api/pruefer/einfuegen', { cookie, body: { zugang: z, text: 'Hier meine Hinweise:\n```json\n[{"titel": "Doppelte Prüfung in feld.tsx", "text": "Sahne", "baustein": "src/ui/baukasten/feld.tsx"}]\n```' } });
    assert.equal(ein.daten.anzahl, 1);
    assert.ok((await ruf('/api/schnappschuss', { cookie })).daten.objekte.pruefrat.some((x: any) => x.werte.titel === 'Doppelte Prüfung in feld.tsx' && x.werte.zugang === z));
    // Ablauf: abgelaufener Schlüssel gilt nicht (Schlüssel ohne Ablauf – von vorher – ebenso)
    const { geheimnisLesen, geheimnisSetzen } = await import('../src/server/ablage');
    const [summe] = (await geheimnisLesen(db, `pruef.${z}`))!.split('|');
    await geheimnisSetzen(db, `pruef.${z}`, `${summe}|${new Date(Date.now() - 1000).toISOString()}`);
    assert.equal((await ruf('/api/pruefer', { schluessel })).status, 401, 'abgelaufen');
    await geheimnisSetzen(db, `pruef.${z}`, summe!);
    assert.equal((await ruf('/api/pruefer', { schluessel })).status, 401, 'ohne Ablauf (alter Schlüssel)');
    await geheimnisSetzen(db, `pruef.${z}`, `${summe}|${new Date(Date.now() + 60000).toISOString()}`);
    assert.equal((await ruf('/api/pruefer', { schluessel })).status, 200);
    // Ausschalten sperrt sofort
    await ruf('/api/befehle', { cookie, body: { befehle: [bef({ objekt: 'pruefzugang', objektId: z, werte: { aktiv: false } })] } });
    assert.equal((await ruf('/api/pruefer', { schluessel })).status, 401);
    assert.equal((await ruf(`/api/pruefer?schluessel=${link.schluessel}`)).status, 401);
  } finally { await app.close(); await weg(); }
});

test('Ratschläge aus dem Text einer Chat-KI: JSON-Liste im Text, sonst je Absatz einer', async () => {
  const { ratschlaegeAusText } = await import('../src/kern/ratschlaege');
  assert.deepEqual(ratschlaegeAusText('Vorweg [Hinweis]. ```json\n[{"title": "A", "description": "a", "file": "x.ts"}, {"titel": ""}]\n```'), [{ titel: 'A', text: 'a', baustein: 'x.ts', regel: '' }]);
  assert.deepEqual(ratschlaegeAusText('1. **Erster Rat**\nweil so\n\n- Zweiter'), [{ titel: 'Erster Rat', text: 'weil so', baustein: '', regel: '' }, { titel: 'Zweiter', text: '', baustein: '', regel: '' }]);
});

test('Name eines Eintrags: Anzeigefeld, sonst Ersatzname (Tagesbericht ohne Kurzbeschreibung)', async () => {
  const { benennen } = await import('../src/kern/druck');
  const { tagesbericht } = await import('../src/module/bautagebuch/beipackzettel');
  const ohne = (z: string, id: string) => `${z}:${id}`;
  // die Kurzbeschreibung braucht der Tagesbericht nicht (26.11.2026): verborgen – auch alte Einträge heißen Nr. und Datum
  assert.equal(benennen(tagesbericht, { titel: 'Bodenplatte', nummer: 3, datum: '2026-11-25' }, ohne), 'Nr. 3 · 25.11.2026');
  assert.equal(benennen(tagesbericht, { titel: null, nummer: 3, datum: '2026-11-25' }, ohne), 'Nr. 3 · 25.11.2026');
  assert.ok(tagesbericht.felder.find((f) => f.name === 'titel')!.verborgen, 'Kurzbeschreibung steht nirgends');
});

test('Angebotsbesprechung: Protokoll aus den Daten, Abgleich folgt der Quelle, von Hand Geändertes bleibt', async () => {
  const { ausDenDaten, abgleich, GRUNDLAGEN } = await import('../src/module/ava/besprechung');
  const q = { projekt: { nummer: 'A481', name: 'Tierheim', strasse: 'Grillostr. 24', plz: '45141', ort: 'Essen' }, bauherr: { name: 'Stadt Essen' }, buero: { name: 'GK3', ort: 'Essen' },
    bieter: { name: 'Muster Rohbau GmbH', strasse: 'Weg 1', plz: '45127', ort: 'Essen', ansprechpartner: 'Frau Muster' }, angebot: { eingang: '2026-11-20', nachlass: 3, skonto: 2, skonto_tage: 10 },
    lv: { name: 'Rohbau', bindefrist: '2026-12-31', ausfuehrung_beginn: '2027-02-01' }, gewerkName: 'Mauerarbeiten', kostengruppe: '330',
    termine: { beginn: '2027-03-01', fertig: '2027-04-30', unterbrechung: '01.03.–15.03., 01.04.–30.04.', plan: 'Version „Start“' } };
  const d = ausDenDaten(q);
  assert.equal(d.bauvorhaben, 'A481 · Tierheim, Grillostr. 24, 45141 Essen', 'einzeilig (12.12.2026)');
  assert.equal(d.teilnehmer, 'Muster Rohbau GmbH: Frau Muster\nGK3', 'Teilnehmer:innen vorausgefüllt');
  assert.equal(d.angebot_vom, '2026-11-20', 'Datum als Datum');
  assert.equal(d.bieter, 'Muster Rohbau GmbH\nWeg 1, 45127 Essen\nAnsprechpartner:in: Frau Muster');
  assert.equal(d.gueltig, 'ja, gebunden bis 31.12.2026');
  assert.equal(d.gewerke, 'Mauerarbeiten · KG 330');
  assert.equal(d.skonto, '2 % binnen 10 Tagen');
  assert.equal(d.beginn, '01.03.2027', 'Termine aus dem Bauzeitenplan vor denen des LV');
  assert.equal(d.vertragsstrafe, GRUNDLAGEN.find(([n]) => n === 'vertragsstrafe')![2]);
  assert.equal(ausDenDaten({ ...q, lv: { ...q.lv, vb_zahlungsfrist: '14 Tage nach Zugang der prüfbaren Rechnung' } }).zahlungsfrist, '14 Tage nach Zugang der prüfbaren Rechnung', 'Vertragsgrundlage aus den Ausschreibungsdaten des LV');
  // Abgleich: aus den Daten folgt, von Hand geändert bleibt mit Hinweis – aber nur, wenn sich die Quelle seitdem geändert hat
  const neu = ausDenDaten({ ...q, lv: { ...q.lv, bindefrist: '2027-01-15' }, angebot: { ...q.angebot, nachlass: 4 } });
  const jetzt = { ...d, nachlass: '5 % (verhandelt)' }, herkunft = Object.fromEntries(Object.keys(d).map((k) => [k, k === 'nachlass' ? '' : 'daten']));
  const r = abgleich(jetzt, herkunft, neu, d);
  assert.deepEqual(r.folgen, { gueltig: 'ja, gebunden bis 15.01.2027' });
  assert.deepEqual(r.hinweise, [{ feld: 'nachlass', neu: '4 %' }]);
  assert.deepEqual(abgleich(jetzt, herkunft, neu, { ...d, nachlass: '4 %' }).hinweise, [], 'einmal entschieden: kein Hinweis mehr, bis sich die Quelle wieder ändert');
});

test('Bauvertrag aus Auftrag und Protokoll: Bestandteile, Vergütung, Termine, VOB/B oder BGB', async () => {
  const { vertragAusDaten } = await import('../src/module/ava/vertrag');
  const basis = { projekt: { nummer: 'A481', name: 'Tierheim' }, bieter: { name: 'Muster Rohbau GmbH', strasse: 'Weg 1', plz: '45127', ort: 'Essen' }, lv: { name: 'Rohbau' },
    angebot: { nachlass: 3, skonto: 2, skonto_tage: 10 }, gewerkName: 'Mauerarbeiten', summe: 123456.7 };
  const v = vertragAusDaten({ ...basis, agArt: 'unternehmen', protokoll: { datum: '2026-11-26', bauherr: 'Stadt Essen', beginn: '01.03.2027', fertig: '30.04.2027', bauzeitenplan: 'Version „Start“', vertragsstrafe: '0,2 % je Werktag' } });
  assert.equal(v.ag, 'Stadt Essen');
  assert.equal(v.an, 'Muster Rohbau GmbH\nWeg 1\n45127 Essen');
  assert.equal(v.gegenstand, 'Mauerarbeiten für das Bauvorhaben A481 · Tierheim');
  assert.ok(String(v.bestandteile).startsWith('1. dieser Vertrag\n2. das Protokoll der Angebotsbesprechung vom 26.11.2026'));
  assert.ok(String(v.bestandteile).includes('VOB/B'));
  assert.ok(String(v.verguetung).includes('abzüglich 3 % Nachlass') && String(v.verguetung).includes('123.456,70 €'));
  assert.ok(String(v.termine).includes('Beginn der Ausführung: 01.03.2027') && String(v.termine).includes('Vertragsstrafe: 0,2 % je Werktag'));
  assert.ok(String(v.zahlung).includes('2 % Skonto'));
  const b = vertragAusDaten({ ...basis, agArt: 'privat' });
  assert.ok(String(b.bestandteile).includes('§§ 650a ff. BGB') && !String(b.bestandteile).includes('Protokoll'), 'Verbraucher:in: BGB-Bauvertrag, ohne Protokoll');
  assert.ok(String(b.abnahme).includes('5 Jahre'), 'Gewährleistung aus den Vertragsgrundlagen ab Werk');
  const o = vertragAusDaten({ ...basis, agArt: 'oeffentlich', vertreter: { name: 'Hausverwaltung Ruhr' }, bueroOrt: 'Essen', heute: '2026-12-10' });
  assert.ok(String(o.bestandteile).includes('VOB/B') && o.ag_vertreter === 'Hausverwaltung Ruhr' && o.ort_datum === 'Essen, 10.12.2026', 'öffentlich: VOB/B, vertreten durch, Ort und Datum');
});

test('Eigene Einträge: Projekt-Merker sieht und ändert nur, wem sie gehören', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung, bau } = await leute(db);
    const p = randomUUID();
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A' } });
    await tun(db, leitung, { objekt: 'projekt_mitglied', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, benutzer: bau.id } });
    await tun(db, leitung, { objekt: 'projekt_merker', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, benutzer: leitung.id, favorit: true } });
    const sieht = async (wer: Absender) => (await schnappschuss(db, register, wer)).objekte.projekt_merker?.length ?? 0;
    assert.equal(await sieht(leitung), 1, 'sieht den eigenen Favoriten');
    assert.equal(await sieht(bau), 0, 'die anderen sehen ihn nicht');
    assert.equal((await befehleSeit(db, bau, 0)).filter((b) => b.objekt === 'projekt_merker').length, 0, 'auch nicht im Protokoll');
    await assert.rejects(tun(db, bau, { objekt: 'projekt_merker', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, benutzer: leitung.id, favorit: true } }), /Recht/, 'keine Merker für andere');
    await tun(db, bau, { objekt: 'projekt_merker', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, benutzer: bau.id, zuletzt: '2026-11-25T12:00:00Z' } });
    assert.equal(await sieht(bau), 1);
  } finally { await weg(); }
});

test('Design: Theme im shadcn-Format wird übersetzt, Gefährliches bleibt draußen', async () => {
  const { themeLesen, schriften, satzFuer } = await import('../src/kern/design');
  const d = themeLesen(`:root { --background: oklch(0.98 0 0); --primary: #e11d48; --radius: 1rem; --font-sans: "Space Grotesk", sans-serif; --card: 0 0% 100%; --muted: url(javascript:alert(1)); }
    .dark { --background: #111; --primary: #fb7185; }`);
  assert.equal(d.hell.grund, 'oklch(0.98 0 0)');
  assert.equal(d.hell.akzent, '#e11d48');
  assert.equal(d.hell.rund, '2', '1rem = doppelt so rund wie Standard');
  assert.equal(d.hell.flaeche, 'hsl(0 0% 100%)', 'ältere shadcn-Werte bekommen hsl()');
  assert.equal(d.hell.still, undefined, 'url(…) wird nicht übernommen');
  assert.equal(d.dunkel.akzent, '#fb7185');
  assert.deepEqual(schriften(d), ['Space Grotesk']);
  assert.equal(satzFuer(d, true, 0).rund, '0', 'eigene Rundung gewinnt');
  { const k = satzFuer(d, false, null, null, '#14532d'); assert.deepEqual([k.kopf, k['auf-kopf']], ['#14532d', '#ffffff'], 'eigene Farbe der Kopfleiste, helle Schrift darauf');
    assert.equal(satzFuer(d, false, null, null, '#ffffff')['auf-kopf'], '#111111', 'auf heller Kopfleiste dunkle Schrift'); }
  assert.throws(() => themeLesen('nur Text'));
});

test('Kostenrahmen: passende NHK-Zeile, Hochrechnung mit dem Baupreisindex, Grenzen', async () => {
  const { kostenrahmen, nhkNummer } = await import('../src/module/gebaeudemodell/kosten');
  const kw = [{ nummer: '1.11', gebaeudeart: 'freistehendes EFH', ausfuehrung: 'KG+EG+OG; DG ausgebaut', stufen: [655, 725, 835, 1005, 1260], kostenstand: 2010, index: 'wohn' },
    { nummer: '4.2', gebaeudeart: 'MFH 7–20 WE', ausfuehrung: '', stufen: [null, null, 765, 915, 1105], kostenstand: 2010, index: 'wohn' }];
  const ix = [{ jahr: 2010, quartal: '', wohn: 70.8, buero: 70.2, gewerbe: 70 }, { jahr: 2026, quartal: 'II', wohn: 140.3, buero: 142.7, gewerbe: 141.4 }, { jahr: 2026, quartal: 'III', wohn: 141.7, buero: 144.2, gewerbe: 142.9 }];
  assert.equal(nhkNummer({ nutzung: 'efh', keller: 'wu', geschosszahl: 2, dach_oben: 'ausgebaut' }), '1.11');
  assert.equal(nhkNummer({ nutzung: 'efh', keller: 'ohne', geschosszahl: 1, dach_oben: 'nichts' }), '1.23');
  assert.equal(nhkNummer({ nutzung: 'efh', keller: 'ohne', geschosszahl: 2, dach_oben: 'staffel' }), '1.33', 'Staffelgeschoss: Flachdach');
  assert.equal(nhkNummer({ nutzung: 'efh', keller: 'ohne', geschosszahl: 2, dach_oben: 'kalt', nachbarn: 'eins' }), '2.32', 'ein Nachbarhaus: Doppel- und Reihenendhaus');
  assert.equal(nhkNummer({ nutzung: 'efh', keller: 'wu', geschosszahl: 1, dach_oben: 'ausgebaut', nachbarn: 'zwei' }), '3.01', 'zwei Nachbarhäuser: Reihenmittelhaus');
  assert.equal(nhkNummer({ nutzung: 'mfh', einheiten: 12 }), '4.2');
  // was „Wissen“ als Aussage kennt, geht vor der Angabe am Gebäude; geplant gilt, was für „Geplant“ gesagt ist, sonst der Bestand
  { const { gebaeudeMitAussagen } = await import('../src/module/gebaeudewissen/haus'), { belegeAusZeilen } = await import('../src/module/gebaeudewissen/aussagen');
    const belege = belegeAusZeilen([{ id: 'b', werte: { stufe: 'A', quelle: 'Ortstermin' } }]);
    const an = (id: string, eigenschaft: string, wort: string, zustand = 'bestand') => ({ id, werte: { gebaeude: 'g', eigenschaft, wort, zustand, beleg: 'b' } });
    const g = gebaeudeMitAussagen({ nutzung: 'efh', geschosszahl: 1, keller: 'wu', dach_oben: 'nichts' }, [an('1', 'unter_eg', 'kein_keller'), an('2', 'dach_oben', 'kalt'), an('3', 'dach_oben', 'ausgebaut', 'ziel'), an('4', 'nachbarn', 'zwei')], belege, 'ziel');
    assert.deepEqual([g.keller, g.dach_oben, g.nachbarn, nhkNummer(g)], ['ohne', 'ausgebaut', 'zwei', '3.21']);
    // Wärmeerzeuger, Lüftung und Tragwerk: geplant im Bestand, im Neubau aus dem gewählten Weg – was nicht gesagt ist, bleibt offen
    const w = (...l: ReturnType<typeof an>[]) => { const x = gebaeudeMitAussagen({ nutzung: 'efh', tragwerk: 'massiv' }, l, belege, 'ziel'); return [x.heizung, x.lueftung, x.tragwerk]; };
    assert.deepEqual([w(), w(an('1', 'heizung', 'gaskessel')), w(an('1', 'heizung', 'gaskessel'), an('2', 'heizung', 'wp_luft', 'ziel'), an('3', 'lueftung', 'zentral', 'ziel')), w(an('1', 'neu_heizung', '421.03', 'ziel'), an('2', 'neu_lueftung', 'fenster', 'ziel'), an('3', 'neu_aussenwand', '331.07', 'ziel'))],
      [[undefined, undefined, 'massiv'], ['gaskessel', undefined, 'massiv'], ['wp_luft', 'zentral', 'massiv'], ['wp_sole', 'keine', 'holzrahmen']]); }
  const r = kostenrahmen({ nutzung: 'efh', massnahme: 'neubau', keller: 'wu', geschosszahl: 2, dach_oben: 'ausgebaut' }, 200, kw, ix);
  assert.ok('von' in r);
  assert.equal(r.von, Math.round(835 * 141.7 / 70.8));   // Beispiel aus der Hilfe: ≈ 1.671 €/m²
  assert.equal(r.stand, '3. Quartal 2026');
  assert.equal(r.summeVon, Math.round(r.von * 200 / 1000) * 1000);
  { const x = kostenrahmen({ nutzung: 'efh', massnahme: 'neubau', keller: 'wu', geschosszahl: 2, dach_oben: 'ausgebaut' }, 200, kw, ix, true); assert.ok('von' in x && /^Brutto-Grundfläche aus den Angaben zum Gebäude geschätzt/.test(x.annahmen[0]!), 'geschätzte BGF: gerechnet, mit Hinweis'); }
  assert.ok('fehlt' in kostenrahmen({ nutzung: 'efh', massnahme: 'kernsanierung' }, 200, kw, ix), 'nur für Neubau');
  assert.ok('fehlt' in kostenrahmen({ nutzung: 'efh' }, 0, kw, ix), 'ohne BGF kein Rahmen');
  assert.ok('fehlt' in kostenrahmen({ nutzung: 'efh' }, 200, kw, ix.slice(1)), 'ohne Index 2010 kein Rahmen');
});

test('Nachschlagen: Suche nach Nummer oder Wortanfängen, Beipackzettel geprüft', async () => {
  const { suchbedingung } = await import('../src/server/nachschlagen');
  assert.deepEqual(suchbedingung('012.02'), { art: 'code', wert: '012.02' });
  assert.deepEqual(suchbedingung('  Mauerw  KS-Stein '), { art: 'text', wert: 'mauerw:* & ks:* & stein:*' });
  assert.equal(suchbedingung('   '), null);
  assert.ok(!/[';]/.test(JSON.stringify(suchbedingung("a'b;c"))), 'nur Buchstaben und Ziffern kommen in die Abfrage');
  const n = register.nachschlag('position');
  assert.ok(n && n.gliederung.length === 3);
  assert.ok(register.kataloge.some((k) => k.nachschlag === 'position'));
});

test('Visitenkarte: Firma mit Ansprechpartner:in, weitere Wege, Sonderzeichen', async () => {
  const { vcard } = await import('../src/kern/vcard');
  const v = vcard({ name: 'Abba GmbH', art: 'firma', ansprechpartner: 'Aylin Cengiz', telefon: '0209-36155533', mobil: '0177-2779686', email: 'info@abba-gmbh.de', strasse: 'Luitpoldstr. 11', plz: '45879', ort: 'Gelsenkirchen', notiz: 'Tor 2; bitte klingeln' },
    [{ art: 'telefon', wert: '0209 1', bezeichnung: 'Zentrale' }, { art: 'person', wert: 'Max Muster', telefon: '0171 2', bezeichnung: 'Bauleiter' }]);
  assert.match(v, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n/);
  assert.match(v, /\r\nN:Cengiz;Aylin;;;\r\n/);
  assert.match(v, /\r\nORG:Abba GmbH\r\n/);
  assert.match(v, /TEL;TYPE=CELL:0177-2779686/);
  assert.match(v, /ADR;TYPE=WORK:;;Luitpoldstr\. 11;Gelsenkirchen;;45879;/);
  assert.match(v, /TEL;TYPE=VOICE:0171 2/);
  assert.ok(v.includes('NOTE:Tor 2\\; bitte klingeln'), 'Semikolon maskiert');
  assert.ok(v.endsWith('END:VCARD\r\n'));
  const p = vcard({ name: 'Familie Kestner', art: 'bauherr', ist_firma: false });
  assert.ok(!/ORG:/.test(p) && /FN:Familie Kestner/.test(p), 'Bauherr:in als Person: keine Firma');
});

test('Filterbedingung: UND, ODER, NICHT wie im bisherigen Bauportal', async () => {
  const f = await import('../src/kern/filterbedingung');
  const k = (art: string, gewerk: string[], ort: string) => (a: string) => (a === 'art' ? [art] : a === 'gewerk' ? gewerk : a === 'ort' ? [ort] : []);
  const dach = k('firma', ['Dachdecker', 'Zimmerer'], 'Essen'), maler = k('firma', ['Maler'], 'Bochum'), amt = k('behoerde', [], 'Essen');
  let b = f.umschalten(f.LEER, 'gewerk', 'Dachdecker');
  b = f.umschalten(b, 'gewerk', 'maler');   // Groß/klein egal
  assert.deepEqual([dach, maler, amt].map((x) => f.erfuellt(b, x)), [true, true, false], 'innerhalb ODER');
  b = f.umschalten(b, 'ort', 'Essen');
  assert.deepEqual([dach, maler, amt].map((x) => f.erfuellt(b, x)), [true, false, false], 'zwischen UND');
  b = f.zwischenWechseln(b, 0);
  assert.deepEqual([dach, maler, amt].map((x) => f.erfuellt(b, x)), [true, true, true], 'zwischen ODER');
  b = f.nichtWechseln(f.zwischenWechseln(b, 0), 1, 0);   // NICHT Essen
  assert.deepEqual([dach, maler, amt].map((x) => f.erfuellt(b, x)), [false, true, false], 'NICHT');
  assert.equal(f.satz(b, (a) => ({ gewerk: 'Gewerk', ort: 'Ort' })[a]!), 'Gewerk: (Dachdecker ODER maler) UND Ort: NICHT Essen');
  b = f.opWechseln(b, 0);
  assert.ok(!f.erfuellt(b, dach) && !f.erfuellt(b, maler), 'innerhalb UND');
  b = f.umschalten(b, 'gewerk', 'Dachdecker');   // zweiter Klick nimmt heraus
  assert.deepEqual(f.werteIn(b, 'gewerk'), ['maler']);
  b = f.wertWeg(b, 0, 0);
  assert.equal(b.gruppen.length, 1); assert.equal(b.gruppen[0]!.art, 'ort'); assert.deepEqual(b.zwischen, []);
  assert.ok(f.erfuellt(f.LEER, amt), 'ohne Filter passt alles');
  // Spaltenfilter sammeln: „enthält“ kommt dazu (ODER), doppelte nicht, leere nicht
  let s = f.enthaeltDazu(f.LEER, 'gewerk', 'dach');
  s = f.enthaeltDazu(f.enthaeltDazu(f.enthaeltDazu(s, 'gewerk', 'Male'), 'gewerk', 'DACH'), 'gewerk', '  ');
  assert.equal(s.gruppen[0]!.werte.length, 2, 'zwei Werte gesammelt');
  assert.deepEqual([dach, maler, amt].map((x) => f.erfuellt(s, x)), [true, true, false], 'enthält „dach“ ODER „Male“');
});

test('Bautagebuch laut Bauzeitenplan: erwartete Firmen, Soll und Verzug', async () => {
  const { planAus } = await import('../src/module/bauzeitenplan/plan');
  const s = await import('../src/module/bautagebuch/soll');
  const v = (id: string, reihe: number, w: Record<string, unknown>) => ({ id, werte: { reihe, ebene: 0, ...w } as never });
  // Mo 02.11.2026: Rohbau 10 AT (Firma k1), danach Dach 5 AT (ohne Firma, Gewerk Zimmerer), Elektro 10 AT parallel ab Anfang (Firma k2, fertig)
  const plan = planAus({ vorgaenge: [v('a', 1, { name: 'Rohbau', dauer: 10, firma: 'k1', gewerk: 'Rohbau', fortschritt: 20 }), v('b', 2, { name: 'Dachstuhl', dauer: 5, gewerk: 'Zimmerer' }), v('c', 3, { name: 'Elektro', dauer: 10, firma: 'k2', fortschritt: 100 })],
    links: [{ id: 'l', werte: { von: 'a', nach: 'b', art: 'ea', abstand: 0 } as never }], zeitplan: { anfang: '2026-11-02', arbeitswoche: 5, bundesland: 'NW' }, frei: [], land: 'NW', heute: '2026-11-02' });
  const mi = s.erwartet(plan, '2026-11-11', new Set(), new Set());   // 8. Arbeitstag
  assert.deepEqual(mi.firmen.map((f) => f.firma), ['k1'], 'nur laufende, nicht fertige Firmen');
  assert.deepEqual(mi.ohne, [], 'Dach läuft noch nicht');
  assert.deepEqual(s.erwartet(plan, '2026-11-11', new Set(['k1']), new Set()).firmen, [], 'schon eingetragen: kein Vorschlag');
  const l = s.laufendAm(plan, '2026-11-11').find((x) => x.id === 'a')!;
  assert.equal(l.soll, 80, '8 von 10 Arbeitstagen'); assert.equal(l.verzug, 6, '(80 − 20) % von 10 AT');
  assert.ok(l.verzug >= s.RUEGE_AB, 'Terminrüge möglich');
  const dach = s.erwartet(plan, '2026-11-17', new Set(), new Set());
  assert.equal(dach.ohne[0]?.gewerk, 'Zimmerer', 'ohne Firma je Gewerk');
  assert.deepEqual(s.erwartet(plan, '2026-11-17', new Set(), new Set(['g:Zimmerer'])).ohne, [], 'ausgeblendet');
});

test('Verlauf: auf einen früheren Stand – nachgespielt aus dem Protokoll', async () => {
  const { rueckschritte } = await import('../src/server/verlauf');
  const b = (seq: number, art: string, id: string, werte: Record<string, unknown> | null = null, objekt = 'bericht_eintrag') => ({ seq, objekt, art, objekt_id: id, werte });
  const log = [b(1, 'anlegen', 'a', { text: 'Riss', erledigt: false }), b(2, 'anlegen', 'f', { name: 'x.jpg' }, 'foto'), b(3, 'aendern', 'a', { text: 'Riss in der Sohle' }),
    b(4, 'anlegen', 'c', { text: 'später' }), b(5, 'loeschen', 'a'), b(6, 'anlegen', 'g', { name: 'y.jpg' }, 'foto')];
  const felder = () => ['text', 'erledigt', 'name'];
  const r = rueckschritte(log, 3, felder, new Set(['foto']));
  assert.deepEqual(r.map((x) => `${x.art}:${x.objektId}`).sort(), ['loeschen:c', 'wiederherstellen:a'], 'später Angelegtes weg, Gelöschtes wieder, Fotos bleiben');
  const r1 = rueckschritte(log, 1, felder, new Set(['foto']));
  assert.deepEqual(r1.find((x) => x.art === 'aendern')?.werte, { text: 'Riss' }, 'geänderte Felder bekommen den Wert von damals');
  assert.deepEqual(rueckschritte(log, 6, felder, new Set()), [], 'Stand jetzt: nichts zu tun');
});

test('Ausschreibung: OZ sortieren, Summen, Preisspiegel und Rang', async () => {
  const r = await import('../src/module/ava/rechnung');
  const p = (id: string, oz: string, art: string, menge: number, ep: number) => ({ id, werte: { oz, art, menge, ep } });
  const pos = [p('t', '01', 'titel', 0, 0), p('b', '01.10', 'normal', 10, 5), p('a', '01.9', 'normal', 2, 100), p('e', '01.11', 'bedarf', 5, 1000)];
  assert.deepEqual(r.nachOz(pos).map((x) => x.id), ['t', 'a', 'b', 'e'], '01.9 vor 01.10');
  assert.equal(r.summeGeschaetzt(pos), 250, 'Bedarfsposition zählt nicht');
  const ang = [{ id: 'x', werte: { nachlass: 10 } }, { id: 'y', werte: { nachlass: 0 } }, { id: 'z', werte: { ausgeschlossen: true } }] as { id: string; werte: Record<string, number | boolean> }[];
  const preise: Record<string, number> = { 'x:a': 100, 'x:b': 6, 'y:a': 90, 'y:b': 5, 'z:a': 1, 'z:b': 1 };
  const w = r.wertung(pos, ang, (a, q) => preise[`${a}:${q}`] ?? null);
  assert.deepEqual(w.map((x) => [x.angebot, x.netto, x.nachLass, x.rang]), [['x', 260, 234, 2], ['y', 230, 230, 1], ['z', 12, 12, null]], 'Rang nach Nachlass, ausgeschlossen ohne Rang');
  assert.equal(r.zahl('1.234,5'), 1234.5);
});

test('GAEB: Hinweistext bleibt in seinem Titel, Kopfangaben (Nummer, Gliederung, Eröffnung, Abgabeort) gehen nicht verloren (13.12.2026)', async () => {
  const g = await import('../src/module/ava/gaeb'), { nachOz } = await import('../src/kern/oz');
  const datei = `<GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/200407"><PrjInfo><NamePrj>A1</NamePrj></PrjInfo><Award><DP>83</DP><AwardInfo><OpenDate>2025-08-14</OpenDate><SubmLoc>Büro Essen</SubmLoc></AwardInfo>`
    + `<BoQ ID="b"><BoQInfo><Name>11</Name><LblBoQ>WDVS</LblBoQ><OutlCompl>AllTxt</OutlCompl><BoQBkdn><Type>BoQLevel</Type><Length>2</Length></BoQBkdn><BoQBkdn><Type>Item</Type><Length>4</Length></BoQBkdn><BoQBkdn><Type>Index</Type><Length>1</Length></BoQBkdn></BoQInfo><BoQBody>`
    + `<BoQCtgy ID="t1" RNoPart="01"><LblTx>Vorarbeiten</LblTx><BoQBody><Itemlist><Item ID="p1" RNoPart="9"><Qty>1</Qty><QU>m</QU></Item><Remark ID="h2"><Description><CompleteText><DetailTxt><Text><p>Dazwischen</p></Text></DetailTxt></CompleteText></Description></Remark><Item ID="p2" RNoPart="10"><Qty>1</Qty><QU>m</QU></Item></Itemlist></BoQBody></BoQCtgy>`
    + `<BoQCtgy ID="t2" RNoPart="10"><LblTx>Stundenlohn</LblTx><BoQBody><Itemlist><Remark ID="h1"><Description><CompleteText><DetailTxt><Text><p>Lohnstunden</p></Text></DetailTxt></CompleteText></Description></Remark><Item ID="p3" RNoPart="1"><Qty>20</Qty><QU>h</QU></Item></Itemlist></BoQBody></BoQCtgy></BoQBody></BoQ></Award></GAEB>`;
  const d = g.gaebLesen(datei);
  assert.deepEqual([d.nummer, d.name, d.maske, d.eroeffnung, d.abgabeort], ['11', 'WDVS', '2:4:10', '2025-08-14', 'Büro Essen']);
  const pos = d.posten.map((x, i) => ({ id: x.kennung, werte: { oz: x.oz, art: x.art, kurztext: x.kurztext, langtext: x.langtext, menge: x.menge, einheit: x.einheit, reihe: i + 1 } }));
  assert.deepEqual(nachOz(pos).map((x) => x.werte.oz), ['01', '01.9', '01.9~a', '01.10', '10', '10.0~a', '10.1'], 'Hinweise an ihrer Stelle – „9~a“ vor „10“');
  // gleich lange Nummern in ihrer Folge (16.12.2026, ORCA): ein Hinweis zwischen zwei Titeln bleibt dazwischen; verschieden lange: Positionen vor Untertiteln
  const h = [{ werte: { oz: '0001', art: 'titel' } }, { werte: { oz: '0003', art: 'hinweis' } }, { werte: { oz: '0002', art: 'titel' } }, { werte: { oz: '0004', art: 'titel' } }];
  assert.deepEqual(nachOz(h).map((x) => x.werte.oz), ['0001', '0002', '0003', '0004']);
  assert.deepEqual(nachOz([{ werte: { oz: '01.01', art: 'titel' } }, { werte: { oz: '01.0010', art: 'normal' } }]).map((x) => x.werte.oz), ['01.0010', '01.01']);
  const x = g.lvAlsX83({ nummer: d.nummer ?? null, name: d.name, oz_maske: d.maske ?? null, eroeffnung: d.eroeffnung ?? null, abgabeort: d.abgabeort ?? null }, pos, 'A1').xml;
  assert.match(x, /RNoPart="10"><LblTx><p><span>Stundenlohn<\/span><\/p><\/LblTx><BoQBody><Itemlist><Remark/, 'Hinweis im Titel, vor der Position');
  assert.match(x, /<Name>11<\/Name><LblBoQ>WDVS<\/LblBoQ><OutlCompl>AllTxt<\/OutlCompl><BoQBkdn><Type>BoQLevel<\/Type><Length>2<\/Length><Num>Yes<\/Num><\/BoQBkdn><BoQBkdn><Type>Item<\/Type><Length>4</);
  assert.match(x, /<OpenDate>2025-08-14<\/OpenDate><SubmLoc>Büro Essen<\/SubmLoc>/);
  assert.deepEqual(g.gaebLesen(x).posten.map((p) => [p.oz, p.art]), d.posten.map((p) => [p.oz, p.art]), 'wieder eingelesen: dasselbe LV');
});

test('GAEB DA XML: schreiben und wieder lesen (X83 ohne, X84 mit Preisen)', async () => {
  const g = await import('../src/module/ava/gaeb');
  const posten = [
    { oz: '01', art: 'titel' as const, kurztext: 'Innenwände', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '01.0010', art: 'normal' as const, kurztext: 'Wände streichen', langtext: 'Dispersionsfarbe, zweimal\nWeiß & matt', menge: 200, einheit: 'm²', ep: 8 },
    { oz: '01.0020', art: 'bedarf' as const, kurztext: 'Risse schließen', langtext: '', menge: 10, einheit: 'm', ep: 20 },
    { oz: '02', art: 'titel' as const, kurztext: 'Decken', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '02.0010', art: 'pauschal' as const, kurztext: 'Abdecken', langtext: '', menge: 1, einheit: 'psch', ep: 300 },
  ];
  const x83 = g.gaebSchreiben({ projekt: 'Haus A', name: 'Malerarbeiten', nummer: '034' }, posten, '83');
  const lv = g.gaebLesen(x83);
  assert.equal(lv.dp, '83'); assert.equal(lv.name, 'Malerarbeiten'); assert.equal(lv.projekt, 'Haus A');
  assert.deepEqual(lv.posten.map((x) => [x.oz, x.art, x.kurztext, x.menge, x.einheit, x.ep]), [
    ['01', 'titel', 'Innenwände', null, '', null], ['01.0010', 'normal', 'Wände streichen', 200, 'm2', null], ['01.0020', 'bedarf', 'Risse schließen', 10, 'm', null],
    ['02', 'titel', 'Decken', null, '', null], ['02.0010', 'pauschal', 'Abdecken', 1, 'psch', null]], 'X83: Gliederung, Arten, Mengen – ohne Preise');
  assert.equal(lv.posten[1]!.langtext, 'Dispersionsfarbe, zweimal\nWeiß & matt', 'Langtext mit Absätzen und Sonderzeichen');
  const x84 = g.gaebLesen(g.gaebSchreiben({ projekt: 'Haus A', name: 'Malerarbeiten', nummer: '034' }, posten, '84', (oz) => ({ '01.0010': 7.5, '02.0010': 280 } as Record<string, number>)[oz] ?? null));
  assert.deepEqual(x84.posten.filter((x) => x.ep != null).map((x) => [x.oz, x.ep]), [['01.0010', 7.5], ['02.0010', 280]], 'X84: Einheitspreise');
  // X86 Auftrags-LV: Preise des Auftrags, Nachträge dabei
  const P = (id: string, oz: string, w: Werte = {}) => ({ id, werte: { oz, art: 'normal', kurztext: id, menge: 1, einheit: 'St', ...w } as Werte });
  const x86 = g.lvAlsX86({ nummer: '034', name: 'Maler' }, [P('t', '01', { art: 'titel' }), P('a', '01.0010'), P('n', 'N1.0010', { nachtrag: 'nt1' })], 'Haus A', (q) => ({ a: 7.5, n: 50 } as Record<string, number>)[q.id] ?? null);
  assert.equal(x86.name, '034 Maler.X86');
  assert.deepEqual(g.gaebLesen(x86.xml).posten.filter((x) => x.ep != null).map((x) => [x.oz, x.ep]), [['01.0010', 7.5], ['N1.0010', 50]], 'X86: Auftragspreise mit Nachtrag');
  assert.throws(() => g.gaebLesen('<foo/>'), /GAEB/);
  // Bieterangaben (V9): Antworten in den Bieter-Ergänzungen – „Angeboten“ gehört zur Frage davor
  const mit = g.gaebSchreiben({ projekt: 'A', name: 'M', nummer: '1' }, [{ oz: '01', art: 'titel', kurztext: 'T', langtext: '', menge: null, einheit: '', ep: null }, { oz: '01.0010', art: 'normal', kurztext: 'W', langtext: 'Farbe [[Bieter: Fabrikat]]\nTyp [[Bieter: Typ | Caparol X]]', menge: 1, einheit: 'm2', ep: null }], '84', () => 5);
  let n = 0; const antwort = mit.replace(/<ComplBody><span>\.{20}<\/span><\/ComplBody>/g, () => `<ComplBody><span>${['Brillux', 'Caparol X'][n++]}</span></ComplBody>`);
  assert.equal(g.gaebLesen(antwort).posten[1]!.angaben, 'Fabrikat: Brillux; Typ: Caparol X');
});

test('Fensterbau: Formen – Flügel und Glas folgen dem Umriss; Pfosten zwischen zwei Flügeln 40 % schmaler', async () => {
  const f = await import('../src/module/ava/fensterbau');
  const v = (k: string) => f.VORLAGEN.find((x) => x.k === k)!.bau('fenster', 1480);
  const zwei = v('2x1') as import('../src/module/ava/fensterbau').Teilung, drei = v('3x1') as import('../src/module/ava/fensterbau').Teilung;
  assert.equal(f.stegNach(zwei, 0), f.PFOSTEN * 0.6, 'zwischen zwei Flügeln: 48 statt 80 mm');
  assert.equal(f.stegNach(drei, 0), f.PFOSTEN, 'neben einem festen Feld: voll');
  assert.equal(f.stegNach(v('stulp') as import('../src/module/ava/fensterbau').Teilung, 0), 0, 'Stulp: kein Pfosten');
  const ecken = (d: string) => d.split('L').length;
  const recht = f.zeichne({ typ: 'fenster', form: 'rechteck', feld: zwei }, 1230, 1480, 400, 400);
  assert.ok(recht.flaechen.every((x) => ecken(x.d) === 4), 'rechteckig: alles Rechtecke');
  for (const form of ['schraeg', 'rundbogen', 'segment', 'rund', 'dreieck'] as const) {
    const z = f.zeichne({ typ: 'fenster', form, feld: zwei }, 1230, 1480, 400, 400);
    assert.equal(z.felder.length, 2, `${form}: zwei Felder`);
    assert.ok(z.flaechen.filter((x) => x.fill === '#dff1f8').length === 2 && z.flaechen.filter((x) => x.fill === '#dff1f8').every((x) => !recht.flaechen.some((y) => y.d === x.d)), `${form}: das Glas ist kein Rechteck mehr, es folgt der Form`);
    assert.ok(z.symbole.length >= 6, `${form}: Öffnungszeichen gezeichnet`);
  }
});

test('Türbauer: Haustür – Seitenteil, Oberlicht und Briefkastenanlage im Fensterbauer, Klingel, Wärmeschutz', async () => {
  const tb = await import('../src/module/ava/tuerbau');
  const t = await import('../src/module/ava/tueren');
  const fb = await import('../src/module/ava/fensterbau');
  // bisher im Türbauer gewählt (Seitenteil 800 mit Briefkastenanlage für 6, Klingeltableau) – jetzt als Felder im Aufbau (09.12.2026)
  const w: Werte = { nr: 'T1', art: 'Haustür', b: 2100, h: 2500, din: 'DIN L', tuerbau: JSON.stringify({ seitenteil: 'rechts', stB: 800, brief: 'st', bk: 6, klingel: 'tableau', ud: '1,3' }) };
  const a = fb.aufbauVon(w);
  assert.equal(a.typ, 'haustuer'); assert.equal(fb.teilungText(a.feld), 'Tür l | F BK');
  const text = t.tuerenInsLv([{ id: 'a', werte: w }], 'L#tuer', { lang: true }).find((x) => x.art === 'normal')!.langtext;
  assert.match(text, /Briefkastenanlage \(Durchwurf, 6 Brieffächer, DIN EN 13724\)/); assert.match(text, /Klingeltableau mit 6 Tastern/); assert.match(text, /DIN EN 14351-1/); assert.match(text, /Ud ≤ 1,3/);
  assert.ok(!/Seitenteil: rechts/.test(text), 'das Seitenteil steht im Aufbau, nicht noch einmal als Zeile');
  assert.ok(!tb.SCHRITTE.aussen.some((s) => s.k === 'element'), 'Element und Anschlag: im Fensterbauer');
  assert.equal(tb.oberlichtHoehe({ oberlicht: true, olH: 300 }, 2500), 300); assert.equal(tb.oberlichtHoehe({ oberlicht: true }, 2500), 400);
  assert.ok(!tb.tuerbauZeilen({ art: 'Innentür' }).some((x) => /14351/.test(x)), 'Innentür: kein Außentür-Satz');
});

test('LV-Ausdruck: Ansichten der Fenster und Türen – wie an der Position, alle oder keine; Maße je Position', async () => {
  const { ansichtImDruck, elementGattung } = await import('../src/kern/lvarten');
  const { skizzeFuer } = await import('../src/module/ava/lvplan');
  assert.equal(elementGattung('abc#fenster|Fenster|x'), 'fenster'); assert.equal(elementGattung('abc#tuer|Innentüren|x'), 'tuer'); assert.equal(elementGattung('kosten:1'), null);
  const an = { skizze: '<svg/>' }, aus = { skizze: '<svg/>', ohne_skizze: true };
  assert.deepEqual([ansichtImDruck(an, undefined), ansichtImDruck(aus, undefined), ansichtImDruck(aus, 'alle'), ansichtImDruck(an, 'keine'), ansichtImDruck({}, 'alle')], [true, false, true, false, false]);
  const z = { schluessel: 's', art: 'normal' as const, kurztext: '', langtext: '', menge: 1, einheit: 'St', herkunft: [], skizze: 'ohne', skizzeMass: 'mit', massVorgabe: true };
  assert.deepEqual([skizzeFuer(z, {}), skizzeFuer(z, { skizze_mass: 'nein' }), skizzeFuer({ ...z, massVorgabe: false }, {}), skizzeFuer({ ...z, massVorgabe: false }, { skizze_mass: 'ja' })], ['mit', 'ohne', 'ohne', 'mit']);
  // Druckvorschau „Ansichten & Fotos“ (17.12.2026): die Position trägt die Ansicht ohne Maße dazu, wenn ihre Ansicht Maße hat
  const { skizzeWerte } = await import('../src/module/ava/lvplan');
  assert.deepEqual([skizzeWerte(z, {}), skizzeWerte(z, { skizze_mass: 'nein' }), skizzeWerte({ ...z, skizze: undefined, skizzeMass: undefined }, {})],
    [{ skizze: 'mit', skizze_ohne: 'ohne' }, { skizze: 'ohne', skizze_ohne: null }, { skizze: null, skizze_ohne: null }]);
});

test('Fenster- & Türliste: Rückfluss aus dem LV-Text – geänderte Merkmalszeilen ändern das Element, freier Text nicht', async () => {
  const t = await import('../src/module/ava/tueren');
  const tb = await import('../src/module/ava/tuerbau');
  const w: Werte = { nr: 'T01', art: 'Innentür', b: 2100, h: 2500, din: 'DIN L', rc: 'RC2', zarge: 'Holz-Umfassungszarge', tuerbau: JSON.stringify({ seitenteil: 'rechts', stB: 800, oberlicht: true }) };
  const alt = t.tuerenInsLv([{ id: 'a', werte: w }], 'L#tuer', { lang: true }).find((x) => x.art === 'normal')!.langtext;
  assert.match(alt, /Einbruchhemmung: RC2/); assert.match(alt, /Seitenteil: rechts, verglast, Breite 800 mm/);
  assert.equal(t.textRueckfluss(alt, alt, w), null, 'unverändert: nichts');
  assert.equal(t.textRueckfluss(alt, `${alt}\nBauseits: Anschluss an die Klingelanlage`, w), null, 'freie Zeile: kein Merkmal');
  // freier Text geht in die Bemerkung des Elements (Entscheidung 09.12.2026) – und kommt von dort wieder in den Text
  { const f = t.freitextRueckfluss(alt, `${alt}\nBauseits: Anschluss an die Klingelanlage\nFarbe nach Bemusterung`)!;
    assert.deepEqual(f.dazu, ['Bauseits: Anschluss an die Klingelanlage', 'Farbe nach Bemusterung']);
    assert.equal(t.bemNach('', f), 'Bauseits: Anschluss an die Klingelanlage\nFarbe nach Bemusterung'); assert.equal(t.bemNach('Farbe nach Bemusterung', { dazu: [], weg: ['Farbe nach Bemusterung'] }), null, 'Zeile im LV gelöscht: Bemerkung leer');
    assert.equal(t.bemNach('eigene Notiz', { dazu: [], weg: ['etwas anderes'] }), undefined, 'fremde Zeile entfernt: Bemerkung bleibt');
    assert.equal(t.freitextRueckfluss(alt, alt), null); assert.equal(t.freitextRueckfluss(alt.replace(/\nSeitenteil: [^\n]+/, ''), alt), null, 'eine Zeile des Türbaus ist kein freier Text'); assert.equal(t.freitextRueckfluss(alt, alt.replace(/\nZarge: [^\n]+/, ''))!.dazu.length, 0, 'gelöschtes Merkmal ist kein freier Text'); }
  const neu = alt.replace('Einbruchhemmung: RC2', 'Einbruchhemmung: RC3').replace('Breite 800 mm', 'Breite 950 mm').replace('Seitenteil: rechts, verglast', 'Seitenteil: links, geschlossen mit Paneel').replace(/Öffnungsrichtung: L/, 'Öffnungsrichtung: R').replace(/Maße \(bxh\): [^\n]+/, 'Maße (bxh): 2,2x2,5');
  const r = t.textRueckfluss(alt, neu, w)!;
  assert.equal(r.rc, 'RC3'); assert.equal(r.din, 'DIN R'); assert.equal(r.b, 2200); assert.equal('h' in r, false, 'gleiche Höhe: bleibt');
  assert.deepEqual(tb.tuerbauVon({ ...w, ...r }), { oberlicht: true, seitenteil: 'links', stB: 950, stf: 'paneel' });
  // die Runde schließt sich: der Text aus dem geänderten Element nennt die neuen Werte
  const danach = t.tuerenInsLv([{ id: 'a', werte: { ...w, ...r } }], 'L#tuer', { lang: true }).find((x) => x.art === 'normal')!.langtext;
  assert.match(danach, /Einbruchhemmung: RC3/); assert.match(danach, /Seitenteil: links, geschlossen mit wärmegedämmtem Paneel, Breite 950 mm/); assert.equal(t.textRueckfluss(danach, danach, { ...w, ...r }), null);
  assert.equal(t.textRueckfluss(alt, alt.replace(/\nZarge: [^\n]+/, ''), w)!.zarge, null, 'Zeile gelöscht: Feld leer');
});

test('Spaltenfilter (LV-Baum): Wörter und Zahlenvergleich in deutscher Schreibweise', async () => {
  const { spalteFilterPasst: f } = await import('../src/kern/filterbedingung');
  assert.deepEqual([f('01.0010 Wände streichen', 'wände strei'), f('01.0010 Wände streichen', 'decke'), f('1.600,00', '> 1000'), f('1.600,00', '< 1000'), f('200 m²', '= 200'), f('', '> 0'), f('8,00', '<= 8'), f('m²', 'M²')],
    [true, false, true, false, true, false, true, true]);
});

test('LV: Bezugs- und Wiederholungsbeschreibung (GAEB 4.4.4) – Regeln, Kennzeichnung, GAEB hin und zurück', async () => {
  const { bezuege } = await import('../src/kern/lvarten');
  const g = await import('../src/module/ava/gaeb');
  const P = (id: string, oz: string, w: Werte = {}) => ({ id, werte: { oz, art: 'normal', kurztext: id, menge: 1, einheit: 'm²', ...w } as Werte });
  const pos = [P('t', '01', { art: 'titel' }), P('a', '01.0010', { langtext: 'Wand streichen, weiß' }), P('b', '01.0020', { bezug: 'a', langtext: 'Farbton hellgrau' }),
    P('c', '01.0030', { bezug: 'b' }), P('d', '01.0040', { bezug: 'a', einheit: 'm' }), P('e', '01.0005', { bezug: 'a' }), P('f', '01.0050', { bezug: 'weg' })];
  const sortiert = [...pos].sort((x, y) => String(x.werte.oz).localeCompare(String(y.werte.oz)));
  const b = bezuege(sortiert);
  assert.equal(b.kennzeichen('b'), 'Wiederholungsbeschreibung zu 01.0010, jedoch'); assert.equal(b.kennzeichen('a'), 'Bezugsbeschreibung'); assert.equal(b.kennzeichen('t'), '');
  assert.match(b.hinweis('c'), /selbst eine Wiederholungsbeschreibung/); assert.match(b.hinweis('d'), /Einheit/); assert.match(b.hinweis('e'), /vor dieser Position/); assert.match(b.hinweis('f'), /nicht mehr/);
  assert.equal(b.kennzeichen('c') + b.kennzeichen('d') + b.kennzeichen('e') + b.kennzeichen('f'), '', 'ungültiger Bezug: keine Kennzeichnung');
  // die Auswahl am Feld bietet nur an, was gilt: vollständig beschriebene Positionen davor mit derselben Einheit
  const { bezugMoeglich } = await import('../src/kern/lvarten'); const { lvVergleich } = await import('../src/kern/oz');
  const fuer = (id: string) => { const p = pos.find((q) => q.id === id)!; return pos.filter((z) => bezugMoeglich(p.werte, z, (q) => lvVergleich(q, p) < 0)).map((z) => z.id).join(); };
  assert.equal(fuer('c'), 'a', 'für 01.0030: nur 01.0010 – nicht der Titel, nicht die Wiederholungen 01.0005 und 01.0020, nichts dahinter'); assert.equal(fuer('d'), '', 'andere Einheit: nichts');
  const x = g.lvAlsX83({ nummer: '034', name: 'Maler' }, pos, 'Haus A').xml;
  assert.match(x, /<Item ID="(P_\d+)" RNoPart="0010"><RefDescr>Ref<\/RefDescr>/, 'Bezugsposition: RefDescr Ref');
  const ziel = /<Item ID="(P_\d+)" RNoPart="0010">/.exec(x)![1];
  assert.ok(x.includes(`RNoPart="0020"><RefDescr>Rep</RefDescr><RefRNo IDRef="${ziel}"/><Qty>`), 'Wiederholung: RefDescr Rep mit RefRNo auf die Bezugsposition, vor der Menge');
  assert.equal((x.match(/<RefDescr>Rep/g) ?? []).length, 1, 'nur der gültige Bezug geht in die Datei');
  const zurueck = g.gaebLesen(x).posten;
  assert.equal(zurueck.find((q) => q.oz === '01.0020')!.bezug, zurueck.find((q) => q.oz === '01.0010')!.kennung, 'gelesen: Bezug zeigt auf die Kennung der Bezugsposition');
});

test('Ausschreibung: Rechenleiter einer Abschlagsrechnung (Nachlass, USt, Einbehalt, bisherige Zahlungen)', async () => {
  const r = await import('../src/module/ava/rechnung');
  const re = [{ id: 'a', werte: { datum: '2026-05-01', betrag: 10000, geprueft: 9000, einbehalt: 5 } }, { id: 'b', werte: { datum: '2026-06-01', betrag: 20000, einbehalt: 5 } }] as { id: string; werte: Record<string, string | number> }[];
  const l1 = r.leiter(re, 'a', 2), l2 = r.leiter(re, 'b', 2);
  const zahlb = (l: { titel: string; betrag: number }[]) => l.find((x) => x.titel === 'Zahlbetrag')!.betrag;
  // a: 9000 − 2 % = 8820; +19 % = 10495,80; − 5 % (524,79) = 9971,01
  assert.equal(zahlb(l1), 9971.01);
  // b: 20000 − 2 % = 19600; brutto 23324; − 5 % = 22157,80; − 9971,01 = 12186,79
  assert.equal(zahlb(l2), 12186.79);
  assert.ok(l2.some((x) => x.titel === '− bisherige Zahlungen netto' && x.betrag === -8379));
});

test('Ausschreibung: Zahlungen ohne Rechnung zählen als bisherige Zahlungen (wie bisher „Vorangegangene Zahlungen“)', async () => {
  const r = await import('../src/module/ava/rechnung');
  // 11.900 brutto überwiesen → 10.000 netto; eine Zahlung mit netto von Hand
  const b = r.bedingungenAus({}, { nachlass: 0 }, [{ brutto: 11900 }, { brutto: 1190, netto: 900 }]);
  assert.equal(b.vorherFrei, 10900);
  const re = [{ id: 'a', werte: { art: 'abschlag', datum: '2026-05-01', geprueft: 30000 } }, { id: 'b', werte: { art: 'abschlag', datum: '2026-06-01', geprueft: 40000 } }] as { id: string; werte: Record<string, string | number> }[];
  const bisher = (id: string) => r.leiter(re, id, b).find((x) => /bisherige/.test(x.titel))?.betrag;
  assert.equal(bisher('a'), -10900, 'erste Rechnung hier: die Zahlungen ohne Rechnung');
  // kumuliert: die zweite rechnet die Zahlungen und den Zahlbetrag der ersten – zusammen deren anerkannter Stand (30.000 − 5 % Einbehalt)
  assert.equal(bisher('b'), -28500);
});

test('Ausschreibung: Freigabe der Sicherheit (VOB/B § 17) – Stand und eigene Rechnung ohne Nachlass, Einbehalt, Skonto', async () => {
  const r = await import('../src/module/ava/rechnung');
  const a = await import('../src/module/ava/aufmass');
  const b = r.bedingungenAus({ ve_prozent: 5 }, { nachlass: 2, skonto: 3 });
  const re = [{ id: 'a', werte: { art: 'abschlag', datum: '2026-05-01', geprueft: 10000, status: 'geprueft' } },
    { id: 'b', werte: { art: 'abschlag', datum: '2026-06-01', geprueft: 20000, status: 'geprueft' } }] as { id: string; werte: Record<string, string | number> }[];
  // kumuliert: einbehalten ist der Einbehalt der letzten geprüften Abschlagsrechnung – 20.000 − 2 % = 19.600, davon 5 % = 980
  assert.deepEqual(r.sicherheitStand(re, b), { einbehalten: 980, freigegeben: 0, offen: 980 });
  const mit = [...re, { id: 's', werte: { art: 'sicherheit', datum: '2026-07-01', betrag: 980 } }] as typeof re;
  const l = r.leiter(mit, 's', b), w = (t: RegExp) => l.find((x) => t.test(x.titel))?.betrag;
  assert.equal(w(/^Freigabe der Sicherheit netto/), 980); assert.equal(w(/Nachlass/), undefined); assert.equal(w(/Einbehalt/), undefined);
  assert.equal(w(/bisherige/), undefined, 'steht für sich'); assert.equal(w(/Skonto/), undefined, 'ohne Skonto');
  assert.equal(w(/^Zahlbetrag$/), 1166.2, '980 + 19 % USt');
  assert.equal(a.ketteVon(mit[2]!), null); assert.equal(a.nachAufmass(mit[2]!), false); assert.equal(a.neueGesperrt(re, 'sicherheit'), null);
  // geprüft: freigegeben, nichts mehr offen; „abgerechnet“ bleibt die Leistung (keine neue Leistung)
  const gep = mit.map((x) => (x.id === 's' ? { ...x, werte: { ...x.werte, status: 'geprueft' } } : x));
  assert.deepEqual(r.sicherheitStand(gep, b), { einbehalten: 980, freigegeben: 980, offen: 0 });
  assert.equal(a.abgerechnetAus(gep), a.abgerechnetAus(re));
  // die nächste Abschlagsrechnung rechnet „bisher“ ohne die Freigabe
  const weiter = [...gep, { id: 'c', werte: { art: 'abschlag', datum: '2026-08-01', geprueft: 25000 } }] as typeof re;
  assert.equal(r.leiter(weiter, 'c', b).find((x) => /bisherige/.test(x.titel))?.betrag, r.leiter(re.concat([{ id: 'c', werte: { art: 'abschlag', datum: '2026-08-01', geprueft: 25000 } }]), 'c', b).find((x) => /bisherige/.test(x.titel))?.betrag);
});

test('Ausschreibung: Rechenleiter mit Vertragsbedingungen – Sicherheiten, Bauabzugsteuer, Vertragsstrafe, Skonto', async () => {
  const r = await import('../src/module/ava/rechnung');
  const re = [{ id: 'a', werte: { art: 'abschlag', datum: '2026-05-01', geprueft: 10000 } }, { id: 's', werte: { art: 'schluss', datum: '2026-08-01', eingang: '2026-08-03', geprueft: 30000, strafe: 500 } },
    { id: 'n', werte: { art: 'nachtrag', datum: '2026-06-01', geprueft: 2000 } }] as { id: string; werte: Record<string, string | number> }[];
  const b = r.bedingungenAus({ ve_prozent: 10, ma_prozent: 5, ma_form: 'einbehalt', bauabzug: true, freistellung_bis: '2026-06-30' }, { nachlass: 0, skonto: 2, skonto_tage: 14 });
  const wert = (l: { titel: string; betrag: number }[], t: RegExp) => l.find((x) => t.test(x.titel))?.betrag;
  const a = r.leiter(re, 'a', b);
  assert.equal(wert(a, /Vertragserfüllung 10 %/), -1000);
  assert.equal(wert(a, /^Zahlbetrag$/), 10710);
  assert.equal(wert(a, /Bauabzugsteuer/), undefined, 'Freistellung gilt noch');
  const s = r.leiter(re, 's', b);
  // 30000 − 5 % Mängel = 28500 − 9000 bisher (nur Abschläge, nicht der Nachtrag) = 19500 netto → 23205 brutto − 500 Strafe = 22705; Bauabzug 15 % = 3405,75
  assert.equal(wert(s, /Mängelansprüche 5 %/), -1500);
  assert.equal(wert(s, /bisherige/), -9000);
  assert.equal(wert(s, /Bauabzugsteuer/), -3405.75);
  assert.equal(wert(s, /^Auszahlung an die Firma$/), 19299.25);
  assert.ok(s.some((x) => /bis 17\.08\.2026: − 2 % Skonto/.test(x.titel)), 'Skonto mit Frist ab Eingang');
  assert.equal(wert(r.leiter(re, 'n', r.bedingungenAus({ ve_form: 'buergschaft' })), /Einbehalt/), -100, 'Bürgschaft vereinbart, noch nicht da: einbehalten');
  assert.equal(wert(r.leiter(re, 'n', r.bedingungenAus({ ve_form: 'buergschaft', ve_eingang: '2026-05-20' })), /Einbehalt/), undefined, 'Bürgschaft eingegangen: kein Einbehalt');
  // a gezahlt 10.000 statt 10.710 (− 2 % Skonto = 10.495,80): die Schlussrechnung holt 495,80 brutto (416,64 netto) nach
  const re2 = re.map((x) => (x.id === 'a' ? { ...x, werte: { ...x.werte, gezahlt: 10000 } } : x));
  assert.equal(wert(r.leiter(re2, 's', b), /bisherige/), -8583.36, 'zu wenig gezahlt: der Rest kommt in die nächste Rechnung');
  assert.equal(wert(r.leiter(re.map((x) => (x.id === 'a' ? { ...x, werte: { ...x.werte, gezahlt: 10495.8 } } : x)), 's', b), /bisherige/), -9000, 'mit Skonto bezahlt gilt als voll');
  assert.equal(r.gewaehrleistungBis(r.bedingungenAus({ abnahme: '2026-09-15', gewaehrleistung_jahre: 5 })), '2031-09-15');
  assert.equal(r.gewaehrleistungBis(r.bedingungenAus({ abnahme: '2026-09-15', gewaehrleistung_jahre: 5.25 })), '2031-12-15', 'fünf Jahre und drei Monate');
  assert.equal(r.gewaehrleistungBis(r.bedingungenAus({ abnahme: '2028-02-29', gewaehrleistung_jahre: 5 })), '2033-02-28');
  assert.equal(r.vertragsbedingungenText({ gewaehrleistung_jahre: 5.25 }).gewaehrleistung, '5,25 Jahre ab Abnahme');
  assert.deepEqual(r.strafeVorschlag({ nachlass: 0, strafe: 0.2, strafeMax: 5, strafeTagart: 'wt', fertigstellung: '2026-07-03' }, 30000, '2026-07-08'), { tage: 4, betrag: 240 }, 'Sa zählt als Werktag, So nicht');
  assert.equal(r.vertragsbedingungenText({ ve_prozent: 5, ve_form: 'buergschaft', strafe_prozent: 0.2, strafe_max: 5 }).vertragsstrafe, '0,2 % der Abrechnungssumme netto je Werktag Verzug, höchstens 5 %');
});

test('Ausschreibung: OZ für eine neue Position', async () => {
  const r = await import('../src/module/ava/rechnung');
  const p = (oz: string, art = 'normal') => ({ id: oz, werte: { oz, art } });
  assert.equal(r.naechsteOz([]), '01.0010');
  assert.equal(r.naechsteOz([p('01', 'titel'), p('01.0010'), p('01.0030')]), '01.0040');
  assert.equal(r.naechsteOz([p('02', 'titel')]), '02.0010');
  assert.equal(r.naechsteOz([p('1.9'), p('1.10')]), '1.20');
});

test('Tabellendateien: CSV (Trennzeichen, Anführungszeichen) und Excel (.xlsx)', async () => {
  const t = await import('../src/kern/tabellendatei');
  assert.deepEqual(t.csvLesen('﻿Name;Ort\r\n"Kunz; Maler";Essen\r\n"Sag ""Hallo""";\n'), [['Name', 'Ort'], ['Kunz; Maler', 'Essen'], ['Sag "Hallo"', '']]);
  assert.deepEqual(t.csvLesen('a,b\n1,2'), [['a', 'b'], ['1', '2']], 'Komma erkannt');
  const { csv } = await import('../src/kern/csv');
  assert.equal(csv([['Betreff', 'h', 'am'], ['=HYPERLINK("http://x")', 2.5, new Date(2026, 0, 5)], ['-3 °C; kalt', -3, null]]).slice(1), 'Betreff;h;am\r\n"\'=HYPERLINK(""http://x"")";2,5;05.01.2026\r\n"\'-3 °C; kalt";-3;\r\n', 'fremder Text wird in Excel keine Formel');
  const { readFile } = await import('node:fs/promises');
  const x = await t.tabelleLesen('adressen.xlsx', new Uint8Array(await readFile(new URL('./daten/adressen.xlsx', import.meta.url))));
  assert.deepEqual(x.kopf, ['Firma', 'Ansprechpartner', 'Straße', 'PLZ', 'Ort', 'Telefon', 'E-Mail', 'Gewerk']);
  assert.deepEqual(x.zeilen[1], ['Elektro Brand', '', '', '45130', 'Essen', '', 'brand@example.de', 'Elektro'], 'leere Zellen an ihrem Platz, Zahl als Text');
  const c = await t.tabelleLesen('a.csv', new Uint8Array([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72]));   // „Müller“ in Windows-1252
  assert.equal(c.zeilen[0]![0], 'Müller');
});

test('Adressen einlesen: Spalten zuordnen, Vorhandenes erkennen, nur Leeres ergänzen', async () => {
  const e = await import('../src/module/adressen/einlesen');
  assert.deepEqual(e.zuordnungVorschlagen(['Firma', 'Ansprechpartner', 'Straße', 'PLZ', 'Ort', 'Tel.', 'E-Mail', 'Gewerk', 'Sonstwas']),
    ['name', 'ansprechpartner', 'strasse', 'plz', 'ort', 'telefon', 'email', 'gewerk', '']);
  assert.deepEqual(e.zuordnungVorschlagen(['Firma', 'Ort', 'E-Mail', 'Anrede']), ['name', 'ort', 'email', 'anrede']);
  // je Zeile: Name aus der Ansprechperson, ohne Namen fällt sie weg; Vorhandenes am Namen oder an der E-Mail
  assert.deepEqual(e.kontaktNachbereiten({ ansprechpartner: 'Eva Kunz', ort: 'Essen' }), { ansprechpartner: 'Eva Kunz', name: 'Eva Kunz', ort: 'Essen' });
  assert.equal(e.kontaktNachbereiten({ ort: 'Essen' }), null, 'leere Zeilen fallen weg');
  const finden = e.vorhandenFinden([{ id: 'k1', werte: { name: 'kunz gmbh', ort: '', telefon: '0201' } }, { id: 'k2', werte: { name: 'Maler', email: 'info@maler.de' } }]);
  assert.equal(finden({ name: 'Kunz GmbH' }), 'k1'); assert.equal(finden({ name: 'Anders', email: 'INFO@maler.de' }), 'k2'); assert.equal(finden({ name: 'Neu AG' }), undefined);
  const w = await import('../src/kern/werttext');
  assert.deepEqual(w.nurLeereFuellen({ name: 'kunz gmbh', ort: '', telefon: '0201' }, { name: 'Kunz GmbH', ort: 'Essen', email: 'info@kunz.de', art: 'firma', telefon: '' }, ['art']),
    { ort: 'Essen', email: 'info@kunz.de' }, 'Name und Telefon bleiben, Leeres wird gefüllt, der Zusammenhang nie');
});

test('Aufmaß: Rechenweg ohne eval, je Zeile ein Ansatz mit Beschriftung; Prüfstand', async () => {
  const r = await import('../src/kern/rechenweg');
  assert.equal(r.ausdruck('2,5 * 3,10 - 0,8*2'), 2.5 * 3.1 - 1.6);
  assert.equal(r.ausdruck('(1+2)*3'), 9);
  assert.equal(r.ausdruck('-2+5'), 3);
  assert.equal(r.ausdruck('2*'), null);
  assert.equal(r.ausdruck('alert(1)'), null);
  assert.equal(r.ausdruck('1/0'), null);
  const w = r.rechenweg('Wand Nord: 2,5*3\nWand Süd: 2,5*3 - 1\n4');
  assert.equal(w.summe, 18); assert.equal(w.fehler, false);
  assert.equal(r.rechenweg('2*3\nquatsch').fehler, true);
  assert.equal(r.rechenweg('').summe, null);
  assert.equal(r.ausdruck('2 × 12,40 × 2,75 – 3 × 1,01 × 2,13'), 2 * 12.4 * 2.75 - 3 * 1.01 * 2.13);   // so wie bisher getippt (× und Gedankenstrich)
  const a = await import('../src/module/ava/aufmass');
  assert.equal(a.pruefung(12, 12), 'stimmt');
  assert.equal(a.pruefung(12.5, 12), 'abweichend');
  assert.equal(a.pruefung(12, undefined), 'offen');
});

test('Nachträge: Betrag aus Positionen oder Pauschale, Prognose mit offenen, abgelehnte zählen nicht', async () => {
  const a = await import('../src/module/ava/rechnung');
  const n = (id: string, stand: string, betrag: number | null = null) => ({ id, werte: { stand, betrag, nummer: `N${id}` } });
  const pos = [{ id: 'p1', werte: { nachtrag: '1', art: 'normal', menge: 10, ep: 20 } }, { id: 'p2', werte: { nachtrag: '1', art: 'bedarf', menge: 5, ep: 100 } }, { id: 'p3', werte: { nachtrag: null, art: 'normal', menge: 1, ep: 1 } }];
  assert.equal(a.nachtragNetto(n('1', 'beauftragt'), pos), 200, 'Bedarfsposition zählt nicht');
  assert.equal(a.nachtragNetto(n('2', 'angemeldet', 500), pos), 500, 'ohne Positionen: Pauschale');
  const s = a.auftragsstand(1000, [n('1', 'beauftragt'), n('2', 'angemeldet', 500), n('3', 'abgelehnt', 9999)], pos, 10);
  assert.deepEqual(s, { auftrag: 1000, beauftragt: 180, offen: 450, aktuell: 1180, prognose: 1630 });
  assert.equal(a.naechsterNachtrag([n('1', ''), n('3', '')]), 'N4');
  assert.equal(a.ausgeschrieben(pos[0]!), false);
});

test('Excel schreiben: .xlsx, das unser eigener Leser (und Excel) wieder liest', async () => {
  const x = await import('../src/kern/xlsx');
  const t = await import('../src/kern/tabellendatei');
  const datei = x.xlsxSchreiben([['Name', 'Menge', 'Datum', 'Notiz'], ['Müller & Söhne <GmbH>', 12.5, new Date(2026, 10, 26), ''], ['Kunz', 3, null, 'zwei\nZeilen']], 'Adressen');
  const r = await t.tabelleLesen('a.xlsx', datei);
  assert.deepEqual(r.kopf, ['Name', 'Menge', 'Datum', 'Notiz']);
  assert.equal(r.zeilen[0]![0], 'Müller & Söhne <GmbH>');
  assert.equal(r.zeilen[0]![1], '12.5');
  assert.equal(r.zeilen[1]![3], 'zwei\nZeilen');
});

test('Versand & Rücklauf: Stand je Bieter:in, Zähler, fälliges Nachfassen', async () => {
  const a = await import('../src/module/ava/rechnung');
  const b = (w: Record<string, string | null>) => ({ id: Math.random().toString(), werte: { angeschrieben: '2026-11-01', rueckmeldung: null, eingang: null, nachfassen: null, ...w } });
  const l = [b({ eingang: '2026-11-20', rueckmeldung: 'gibt_nicht_ab' }), b({ rueckmeldung: 'will_abgeben', nachfassen: '2026-11-25' }), b({ rueckmeldung: 'gibt_nicht_ab', nachfassen: '2026-11-25' }), b({ angeschrieben: null })];
  assert.deepEqual(l.map(a.ruecklaufVon), ['abgegeben', 'will_abgeben', 'gibt_nicht_ab', 'offen']);
  assert.deepEqual(a.ruecklaufZaehlen(l), { abgegeben: 1, will_abgeben: 1, gibt_nicht_ab: 1, offen: 1, angeschrieben: 3 });
  assert.deepEqual(l.map((x) => a.nachfassenFaellig(x, '2026-11-26')), [false, true, false, false]);
});

test('Werte aufräumen: ähnliche Gewerke und Stichwörter finden, zusammenführen ohne Doppelte', async () => {
  const w = await import('../src/module/adressen/werte');
  const k = (id: string, gewerk: string, stichworte = '') => ({ id, werte: { gewerk, stichworte } });
  const l = [k('1', 'Elektro'), k('2', 'elektro'), k('3', 'Elektroinstallation'), k('4', 'Maler'), k('5', 'Malerarbeiten'), k('6', 'Dachdecker'), k('9', 'Malerbetrieb; Gerüstbau, Maler'), k('7', 'Elektro', 'Fliesen, fliesen ,  Bad'), k('8', 'Sanitär', 'Bad, Fliessen')];
  const z = w.werteZaehlen(l, 'gewerk');
  assert.deepEqual(z.find((x) => x.wert === 'Elektro'), { wert: 'Elektro', anzahl: 2 });
  assert.deepEqual(z.find((x) => x.wert === 'Maler'), { wert: 'Maler', anzahl: 2 }, 'mehrere Gewerke je Kontakt zählen einzeln (wie bisher)');
  assert.ok(!z.some((x) => x.wert.includes(',')), 'kein „Malerbetrieb, Gerüstbau, Maler“ als ein Wert');
  const g = w.aehnlicheGruppen(z);
  assert.deepEqual(g.map((x) => x.map((y) => y.wert)), [['Elektro', 'Elektroinstallation', 'elektro'], ['Maler', 'Malerbetrieb', 'Malerarbeiten']], 'häufigster vorn, dann groß vor klein; Dachdecker, Gerüstbau und Sanitär allein');
  const s = w.werteZaehlen(l, 'stichworte');
  assert.deepEqual(s.map((x) => x.wert), ['Bad', 'fliesen', 'Fliesen', 'Fliessen']);
  assert.deepEqual(w.aehnlicheGruppen(s).map((x) => x.length), [3], 'Fliesen, fliesen, Fliessen – Bad bleibt allein');
  assert.deepEqual(w.umbenennen(l, 'stichworte', ['fliesen', 'Fliessen'], 'Fliesen'), [{ id: '7', werte: { stichworte: 'Fliesen, Bad' } }, { id: '8', werte: { stichworte: 'Bad, Fliesen' } }]);
  assert.deepEqual(w.umbenennen(l, 'gewerk', ['elektro', 'Elektroinstallation'], 'Elektro'), [{ id: '2', werte: { gewerk: 'Elektro' } }, { id: '3', werte: { gewerk: 'Elektro' } }]);
});

test('KI-Kosten: Preise je 1 Mio. Tokens, Kostendeckel, Guthaben', async () => {
  const k = await import('../src/kern/kikosten');
  assert.equal(k.kosten({ ein: 2_000_000, aus: 500_000 }, { preis_ein: 3, preis_aus: '15' }), 13.5);
  assert.equal(k.kosten({ ein: 0, aus: 0, suchen: 3 }, { preis_ein: 3, preis_aus: 15, preis_suche: 10 }), 0.03, 'Netzsuchen kosten je 1.000');
  assert.equal(k.deckelErreicht(13.5, 10), true);
  assert.equal(k.deckelErreicht(9.99, '10'), false);
  assert.equal(k.deckelErreicht(1000, null), false, 'ohne Deckel nie');
  assert.equal(k.guthaben(50, 13.5), 36.5);
  assert.equal(k.guthaben(null, 13.5), null);
});

test('Gewerke & Firmen: Gewerke aus dem Plan mit Einsatz (Pausen bleiben Lücken), Firma in den Plan', async () => {
  const { planAus } = await import('../src/module/bauzeitenplan/plan');
  const g = await import('../src/module/bauzeitenplan/gewerke');
  const { isoAus } = await import('../src/module/bauzeitenplan/kalender');
  const v = (id: string, reihe: number, w: Record<string, unknown>) => ({ id, werte: { reihe, ebene: 0, ...w } as never });
  // Mo 02.11.2026: Mauern 3 AT + 2 Pause + 2 AT (Rohbau, k1); Decke 2 AT danach (Rohbau, ohne Firma); Elektro 5 AT parallel
  const vs = [v('a', 1, { name: 'Mauern', dauer: 5, unterbrechung: '3+(2)+2', gewerk: 'Rohbau', firma: 'k1', vob: 'g330' }), v('b', 2, { name: 'Decke', dauer: 2, gewerk: 'Rohbau' }), v('c', 3, { name: 'Leitungen', dauer: 5, gewerk: 'Elektro' })];
  const plan = planAus({ vorgaenge: vs, links: [{ id: 'l', werte: { von: 'a', nach: 'b', art: 'ea', abstand: 0 } as never }], zeitplan: { anfang: '2026-11-02', arbeitswoche: 5, bundesland: 'NW' }, frei: [], land: 'NW', heute: '2026-11-02' });
  const w = new Map(vs.map((x) => [x.id, x.werte]));
  const z = g.gewerkeAus(plan, (id) => w.get(id));
  assert.deepEqual(z.map((x) => x.gewerk), ['Elektro', 'Rohbau'], 'gleicher Anfang: A–Z');
  const rb = z.find((x) => x.gewerk === 'Rohbau')!;
  assert.deepEqual(rb.einsatz.map(([a, b]) => `${isoAus(a)}–${isoAus(b)}`), ['2026-11-02–2026-11-04', '2026-11-09–2026-11-12'], 'Pause Do/Fr als Lücke, Decke schließt an');
  assert.deepEqual([rb.leistungen.length, rb.firmen, rb.vob], [2, ['k1'], 'g330']);
  assert.ok(g.passtZumGewerk('Heizung, Sanitär', 'Heizung') && g.passtZumGewerk('Elektroinstallation', 'Elektro') && !g.passtZumGewerk('Maler', 'Elektro'));
  const ls = vs.map((x) => ({ id: x.id, werte: x.werte as Record<string, string | null> }));
  assert.deepEqual(g.firmaInDenPlan(ls, 'Rohbau', 'k9', null), [{ id: 'b', werte: { firma: 'k9' } }], 'nur leere – k1 bleibt (Nachunternehmer)');
  assert.deepEqual(g.firmaInDenPlan(ls, 'Rohbau', 'k9', 'k1').map((x) => x.id), ['a', 'b'], 'die bisherige Firma des Gewerks wird ersetzt');
});

test('Handbuch aus dem Programm: drei Stufen, Admin-Ansichten und Rechte nur für Admins', async () => {
  const { handbuchHtml } = await import('../src/kern/handbuch');
  const MODULE = (await import('../src/module/index')).register.module;
  const a = handbuchHtml(MODULE, 'anwender', { buero: 'GK3', version: 'v1', erzeugt: 'heute' });
  const ad = handbuchHtml(MODULE, 'admin', { buero: 'GK3', version: 'v1', erzeugt: 'heute' });
  const en = handbuchHtml(MODULE, 'entwickler', { buero: 'GK3', version: 'v1', erzeugt: 'heute', aufbau: '# Aufbau <test>' });
  assert.match(a, /Handbuch für Anwender:innen/); assert.match(a, /<h2 id="bautagebuch">Bautagebuch<\/h2>/); assert.match(a, /Strg\+K/);
  assert.ok(!a.includes('id="rollen"') && !a.includes('(Verwaltung – nur mit Freigabe für den Bereich)</small>'), 'Anwender:innen: keine Rechte, keine Admin-Ansichten');
  assert.ok(ad.includes('(Verwaltung – nur mit Freigabe für den Bereich)</small>'));
  assert.ok(ad.includes('id="rollen"') && !ad.includes('Aufbau des Programms'));
  assert.ok(en.includes('Aufbau des Programms') && en.includes('# Aufbau &lt;test&gt;') && en.includes('<code>kontakt.name</code>'), 'Entwickler:innen: Aufbau und technische Namen');
});

test('Aufmaß einlesen: Kopfzeile finden, OZ zuordnen (01.0010 = 1.10), Zeilen addieren, fremde OZ melden', async () => {
  const a = await import('../src/module/ava/aufmasslesen');
  assert.equal(a.mengeLesen('1.234,5'), 1234.5);
  assert.equal(a.mengeLesen('12.5'), 12.5);
  assert.equal(a.mengeLesen('3,2 m²'), 3.2);
  assert.equal(a.mengeLesen('–'), null);
  const pos = [{ id: 'p1', werte: { oz: '01.0010' } }, { id: 'p2', werte: { oz: '01.0020' } }];
  const l = a.aufmassAusZeilen([
    ['Aufmaß Rohbau', '', '', ''],
    ['Pos.', 'Text', 'Menge LV', 'Menge'],
    ['1.10', 'Wand Nord', '20', '12,5'],
    ['1.10.', 'Wand Süd', '', '7,5'],
    ['01.0020', 'Decke', '5', '4'],
    ['01.0099', 'Zusatz', '', '1'],
    ['', 'Summe', '', '24'],
  ], pos);
  assert.match(l.gelesen, /„Pos\.“ als Ordnungszahl, „Menge“ als Menge/);
  assert.deepEqual(l.treffer.map((t) => [t.position, t.menge, t.zeilen]), [['p1', 20, 2], ['p2', 4, 1]]);
  assert.deepEqual(l.fremd, ['01.0099']);
  assert.throws(() => a.aufmassAusZeilen([['a', 'b']], pos), /Kopfzeile/);
});

test('E-Rechnung: CII aus dem PDF-Anhang (ZUGFeRD) und UBL; OZ aus der Bezeichnung, Abzüge keine Positionen', async () => {
  const e = await import('../src/module/ava/erechnung');
  const { deflateSync } = await import('node:zlib');
  const cii = `<?xml version="1.0"?><rsm:CrossIndustryInvoice xmlns:rsm="x" xmlns:ram="y"><rsm:ExchangedDocument><ram:ID>AR-7</ram:ID><ram:IssueDateTime><udt:DateTimeString format="102">20261120</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument>
<rsm:SupplyChainTradeTransaction>
<ram:IncludedSupplyChainTradeLineItem><ram:SpecifiedTradeProduct><ram:Name>01.0010 Wände streichen</ram:Name></ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeAgreement><ram:NetPriceProductTradePrice><ram:ChargeAmount>7.50</ram:ChargeAmount></ram:NetPriceProductTradePrice></ram:SpecifiedLineTradeAgreement><ram:SpecifiedLineTradeDelivery><ram:BilledQuantity unitCode="MTK">200</ram:BilledQuantity></ram:SpecifiedLineTradeDelivery><ram:SpecifiedLineTradeSettlement><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>1500.00</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>
<ram:IncludedSupplyChainTradeLineItem><ram:SpecifiedTradeProduct><ram:Name>Abschlag 1</ram:Name></ram:SpecifiedTradeProduct><ram:SpecifiedLineTradeSettlement><ram:SpecifiedTradeSettlementLineMonetarySummation><ram:LineTotalAmount>-500</ram:LineTotalAmount></ram:SpecifiedTradeSettlementLineMonetarySummation></ram:SpecifiedLineTradeSettlement></ram:IncludedSupplyChainTradeLineItem>
<ram:ApplicableHeaderTradeAgreement><ram:SellerTradeParty><ram:Name>Malerbetrieb Kunz</ram:Name></ram:SellerTradeParty></ram:ApplicableHeaderTradeAgreement>
<ram:ApplicableHeaderTradeSettlement><ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:TaxTotalAmount>190</ram:TaxTotalAmount><ram:GrandTotalAmount>1190</ram:GrandTotalAmount><ram:DuePayableAmount>1190</ram:DuePayableAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation></ram:ApplicableHeaderTradeSettlement>
</rsm:SupplyChainTradeTransaction></rsm:CrossIndustryInvoice>`;
  const strom = deflateSync(Buffer.from(cii));
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n2 0 obj\n<< /Length 4 >>\nstream\nabcd\nendstream\nendobj\n'),
    Buffer.from(`3 0 obj\n<< /Type /EmbeddedFile /Subtype /text#2Fxml /Filter /FlateDecode /Length ${strom.length} >>\nstream\n`), strom, Buffer.from('\nendstream\nendobj\n%%EOF')]);
  const x = await e.eRechnungXml(new Uint8Array(pdf));
  assert.ok(x?.includes('AR-7'));
  const r = e.eRechnungLesen(x!)!;
  assert.deepEqual([r.nummer, r.datum, r.firma, r.netto, r.brutto], ['AR-7', '2026-11-20', 'Malerbetrieb Kunz', 1500, 1190]);
  assert.deepEqual(r.zeilen.map((z) => [z.oz, z.kurztext, z.menge, z.einheit]), [['01.0010', 'Wände streichen', 200, 'm²']]);
  assert.deepEqual(r.abzuege, [{ text: 'Abschlag 1', betrag: -500 }]);
  assert.equal(await e.eRechnungXml(new Uint8Array(Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj'))), null);
  const ubl = '<Invoice xmlns="u" xmlns:cbc="c" xmlns:cac="a"><cbc:ID>R-1</cbc:ID><cbc:IssueDate>2026-11-01</cbc:IssueDate><cac:AccountingSupplierParty><cac:Party><cac:PartyName><cbc:Name>Kunz</cbc:Name></cac:PartyName></cac:Party></cac:AccountingSupplierParty>'
    + '<cac:InvoiceLine><cbc:InvoicedQuantity unitCode="HUR">3</cbc:InvoicedQuantity><cbc:LineExtensionAmount>150</cbc:LineExtensionAmount><cac:Item><cbc:Name>Regie</cbc:Name></cac:Item><cac:Price><cbc:PriceAmount>50</cbc:PriceAmount></cac:Price></cac:InvoiceLine></Invoice>';
  const u = e.eRechnungLesen((await e.eRechnungXml(new TextEncoder().encode(ubl)))!)!;
  assert.deepEqual([u.nummer, u.firma, u.netto, u.zeilen[0]!.einheit, u.zeilen[0]!.oz], ['R-1', 'Kunz', 150, 'h', '']);
  // Preis je 100 Stück und Nachlass auf die ganze Rechnung (28.12.2026)
  const n = e.eRechnungLesen(ubl.replace('</cbc:PriceAmount>', '</cbc:PriceAmount><cbc:BaseQuantity>100</cbc:BaseQuantity>').replace('<cac:InvoiceLine>', '<cac:AllowanceCharge><cbc:ChargeIndicator>false</cbc:ChargeIndicator><cbc:AllowanceChargeReason>Nachlass 3 %</cbc:AllowanceChargeReason><cbc:Amount>4.5</cbc:Amount></cac:AllowanceCharge><cac:AllowanceCharge><cbc:ChargeIndicator>true</cbc:ChargeIndicator><cbc:Amount>10</cbc:Amount></cac:AllowanceCharge><cac:InvoiceLine>'))!;
  assert.deepEqual([n.zeilen[0]!.ep, n.netto, n.abzuege], [0.5, 150, [{ text: 'Nachlass 3 %', betrag: -4.5 }, { text: 'Zuschlag', betrag: 10 }]]);
});

test('Dokument erkennen: Art nach Merkmalen, Projekt, Firma (nicht das eigene Büro), Nummer, Datum, Betrag netto', async () => {
  const { dokumentErkennen } = await import('../src/kern/dokumenterkennung');
  const { register } = await import('../src/module/index');
  const arten = register.module.flatMap((z) => z.dokumentarten ?? []);
  const q = { arten, projekte: [{ id: 'p1', nummer: 'M-001', name: 'Musterprojekt Wohnhaus', strasse: 'Musterweg 1' }, { id: 'p2', nummer: 'A484', name: 'Tierheim', strasse: 'Grillostraße 24' }],
    kontakte: [{ id: 'k1', name: 'Maler Kunz' }, { id: 'k2', name: 'GK3 Gesellschaft für Architektur' }, { id: 'k3', name: 'Kunz' }], ausser: ['GK3 Gesellschaft für Architektur'] };
  const re = dokumentErkennen(`Maler Kunz GmbH · Hauptstr. 3\nGK3 Gesellschaft für Architektur mbH\nBV Tierheim, Grillostraße 24\n2. Abschlagsrechnung\nRechnungsnummer: AR-2026/17\nRechnungsdatum: 20.11.2026\nLeistung lt. Aufmaß\nSumme netto 12.400,00 €\nabzgl. 1. Abschlag netto 5.000,00 €\nUSt 19 % 1.406,00`, q);
  const { punkte, ...rest } = re;
  assert.deepEqual(rest, { art: 'rechnung', projekt: 'p2', firma: 'k1', nummer: 'AR-2026/17', datum: '2026-11-20', betrag: 12400 });
  assert.ok(punkte.rechnung! > (punkte.aufmass ?? 0), 'Rechnung vor Aufmaß');
  const sr = dokumentErkennen('SCHLUSSRECHNUNG Nr. 88\nRechnungsdatum 1.12.26\nProjekt M-001', q);
  assert.deepEqual([sr.art, sr.nummer, sr.datum, sr.projekt], ['schlussrechnung', '88', '2026-12-01', 'p1']);
  const an = dokumentErkennen('Kunz Malerei\nAngebot Nr. 2026-311 vom 03.11.2026\nBindefrist 4 Wochen\nAngebotssumme netto 8.000,00', q);
  assert.deepEqual([an.art, an.firma, an.nummer, an.betrag], ['angebot', 'k3', '2026-311', 8000]);
  // Telefon- und LV-Nummern sind keine Angebotsnummer (Göntgen, 07.12.2026: „Nr. 0173-5859887“ im Dateinamen)
  const tel = dokumentErkennen('Kunz Malerei\nAngebot\nUnserZeichen TG\nTelefon-Nr. 0173/5859887\nLV-Nr. AT26001-07-0011\nAngebotssumme netto 8.000,00', q);
  assert.equal(tel.nummer, '');
  assert.equal(dokumentErkennen('Hallo Welt', q).art, null);
  assert.equal(dokumentErkennen('Vertragserfüllungsbürgschaft der Sparkasse', q).art, 'buergschaft');
});

test('Bauzeitenplan mit Mehrfachauswahl: Blöcke, verschieben (auch in eine Gruppe), hoch/runter, Zwischenablage mit Verknüpfungen innen', async () => {
  const b = await import('../src/module/bauzeitenplan/bearbeiten');
  const v = [{ id: 'g', reihe: 1, ebene: 0 }, { id: 'a', reihe: 2, ebene: 1 }, { id: 'b', reihe: 3, ebene: 1 }, { id: 'c', reihe: 4, ebene: 0 }, { id: 'd', reihe: 5, ebene: 0 }];
  assert.deepEqual(b.bloeckeVon(v, ['b', 'g', 'd']), [[0, 3], [4, 5]], 'Kind einer gewählten Gruppe zählt nicht extra');
  const anwenden = (cmds: { objektId: string; werte?: Record<string, unknown> }[]) => {
    const w = v.map((x) => ({ ...x }));
    for (const c of cmds) Object.assign(w.find((x) => x.id === c.objektId)!, c.werte);
    return w.sort((p, q) => p.reihe - q.reihe).map((x) => `${x.id}${x.ebene}`).join(' ');
  };
  assert.equal(anwenden(b.verschiebenNach(v, ['c', 'd'], 0)), 'c0 d0 g0 a1 b1', 'c und d nach oben');
  assert.equal(anwenden(b.verschiebenNach(v, ['d'], 2)), 'g0 a1 d1 b1 c0', 'd in die Gruppe: Ebene 1');
  assert.deepEqual(b.verschiebenNach(v, ['g'], 1), [], 'nicht in sich selbst');
  assert.equal(anwenden(b.verschiebenAlle(v, ['c'], -1)), 'c0 g0 a1 b1 d0', 'hoch: vor die Gruppe');
  assert.equal(anwenden(b.verschiebenAlle(v, ['g'], 1)), 'c0 g0 a1 b1 d0', 'runter: die ganze Gruppe hinter c');
  const l = [{ id: 'l1', von: 'a', nach: 'b', art: 'ea' as const, abstand: 0 }, { id: 'l2', von: 'b', nach: 'c', art: 'ea' as const, abstand: 0 }];
  const ab = b.ablageAus(v, l, ['g'], (id) => ({ name: id.toUpperCase() }));
  assert.deepEqual(ab.zeilen.map((z) => [z.alt, z.ebene]), [['g', 0], ['a', 1], ['b', 1]]);
  assert.equal(ab.links.length, 1, 'nur die Verknüpfung innen');
  let n = 0;
  const e = b.ablageEinfuegen(v, 5, ab, { projekt: 'p' }, () => `n${++n}`);
  assert.deepEqual(e.befehle.map((x) => [x.objekt, x.werte?.name ?? x.werte?.von, x.werte?.ebene, x.werte?.reihe]),
    [['vorgang', 'G', 0, 6], ['vorgang', 'A', 1, 7], ['vorgang', 'B', 1, 8], ['verknuepfung', 'n2', undefined, undefined]]);
  assert.equal(e.befehle[3]!.werte!.nach, 'n3');
});

test('Bauzeitenplan: Duplizieren mit Master – Ende→Anfang, Takt, parallel, Kette, Namen hochgezählt, Schema nach außen', async () => {
  const b = await import('../src/module/bauzeitenplan/bearbeiten');
  assert.equal(b.nummer('Wohnung 1', 2), 'Wohnung 3'); assert.equal(b.nummer('1. OG', 1), '2. OG'); assert.equal(b.nummer('Bad', 1), 'Bad (2)');
  const v: { id: string; reihe: number; ebene: number; master?: boolean; kopieVon?: string | null }[] = [{ id: 'W', reihe: 1, ebene: 0 }, { id: 'a', reihe: 2, ebene: 1 }, { id: 'b', reihe: 3, ebene: 1 }, { id: 'X', reihe: 4, ebene: 0 }];
  const l = [{ id: 'l1', von: 'a', nach: 'b', art: 'ea' as const, abstand: 0 }, { id: 'l2', von: 'b', nach: 'X', art: 'ea' as const, abstand: 0 }];
  const werte = (id: string) => ({ name: id === 'W' ? 'Wohnung 1' : id });
  let n = 0; const neu = () => `n${++n}`;
  const links = (r: { befehle: { objekt: string; werte?: Record<string, unknown> }[] }) => r.befehle.filter((x) => x.objekt === 'verknuepfung').map((x) => `${x.werte!.von}>${x.werte!.nach}:${x.werte!.art}`);
  const namen = (r: { befehle: { objekt: string; art: string; werte?: Record<string, unknown> }[] }) => r.befehle.filter((x) => x.objekt === 'vorgang' && x.art === 'anlegen').map((x) => `${x.werte!.name}/${x.werte!.kopie_von}`);
  const e = b.duplizieren(v, l, ['W'], 2, 'ende', false, werte, {}, neu);
  assert.deepEqual(namen(e), ['Wohnung 2/W', 'a/a', 'b/b', 'Wohnung 3/W', 'a/a', 'b/b']);
  assert.deepEqual(e.befehle[0], { objekt: 'vorgang', art: 'aendern', objektId: 'W', werte: { master: true } }, 'W wird Master');
  assert.deepEqual(links(e), ['n2>n3:ea', 'b>n2:ea', 'n7>n8:ea', 'n3>n7:ea'], 'innen kopiert; Ende der vorigen → Anfang der nächsten');
  const reihen = e.befehle.filter((x) => x.art === 'anlegen' && x.objekt === 'vorgang').map((x) => x.werte!.reihe as number);
  assert.ok(reihen.every((r, i) => r > 3 && r < 4 && (i === 0 || r > reihen[i - 1]!)), 'hinter dem Block, vor X');
  n = 0; assert.deepEqual(links(b.duplizieren(v, l, ['W'], 1, 'takt', false, werte, {}, neu)), ['n2>n3:ea', 'a>n2:ea', 'b>n3:ea'], 'Takt: jede wartet auf dieselbe');
  n = 0; assert.deepEqual(links(b.duplizieren(v, l, ['W'], 1, 'parallel', true, werte, {}, neu)), ['n2>n3:ea', 'n3>X:ea'], 'parallel; Schema: X wartet auch auf die Kopie');
  // Kette: eine Kopie (ihre oberste Zeile) gewählt → vom Master aus hinten anhängen, Nummer läuft weiter, Ende der letzten Kopie → Anfang
  const v2 = [{ id: 'W', reihe: 1, ebene: 0, master: true }, { id: 'a', reihe: 2, ebene: 1 }, { id: 'b', reihe: 3, ebene: 1 },
    { id: 'W2', reihe: 3.2, ebene: 0, kopieVon: 'W' }, { id: 'a2', reihe: 3.4, ebene: 1, kopieVon: 'a' }, { id: 'b2', reihe: 3.6, ebene: 1, kopieVon: 'b' }, { id: 'X', reihe: 4, ebene: 0 }];
  n = 0; const k = b.duplizieren(v2, l, ['W2'], 1, 'ende', false, werte, {}, neu);
  assert.deepEqual(namen(k), ['Wohnung 3/W', 'a/a', 'b/b']);
  assert.deepEqual(links(k), ['n2>n3:ea', 'b2>n2:ea']);
  assert.ok(k.befehle.every((x) => x.art !== 'aendern'), 'Master ist schon Master');
});

test('Bauzeitenplan gruppieren: Gebäudeteil › Bauphase › Gewerk, eigene Gruppen bleiben, Verknüpfungen wegfallender Zeilen gehen auf die Leistungen', async () => {
  const b = await import('../src/module/bauzeitenplan/bearbeiten');
  // Assistent-Plan mit zwei Wohnungen: Einheit › Phase › Leistung
  const z = (id: string, ebene: number, name: string, kennung = '', extra: Record<string, string> = {}) => ({ id, reihe: 0, ebene, name, kennung, ...extra });
  const v = [z('s', 0, 'Projektstart', 'assistent:_start'),
    z('u1', 0, 'Wohnung 1', 'assistent:_unit@0'), z('g1', 1, 'Rohbau', 'assistent:_grp:rohbau@0'), z('m1', 2, 'Mauern', '', { gewerk: 'Maurer' }), z('d1', 2, 'Decke', '', { gewerk: 'Maurer' }),
    z('g2', 1, 'Ausbau', 'assistent:_grp:ausbau@0'), z('e1', 2, 'Elektro', '', { gewerk: 'Elektro' }), z('f1', 1, 'Wohnung 1 fertig', 'assistent:_fertig@0', { teil: 'Wohnung 1' }),
    z('u2', 0, 'Wohnung 2', 'assistent:_unit@1'), z('g3', 1, 'Rohbau', 'assistent:_grp:rohbau@1'), z('m2', 2, 'Mauern', '', { gewerk: 'Maurer' }),
    z('eg', 0, 'Eigene Gruppe'), z('x1', 1, 'Sonder 1'),
    z('e', 0, 'Abnahme', 'assistent:_end')].map((x, i) => ({ ...x, reihe: i + 1 }));
  const l = [{ id: 'L1', von: 'g1', nach: 'e1', art: 'ea' as const, abstand: 2 }];
  let n = 0;
  const cmds = b.gruppieren(v, l, ['phase', 'teil'], { projekt: 'p' }, () => `n${++n}`);
  // anwenden und als Baum lesen
  const zeilen = new Map(v.map((x) => [x.id, { ...x } as Record<string, unknown>]));
  for (const c of cmds) { if (c.objekt !== 'vorgang') continue; if (c.art === 'loeschen') zeilen.delete(c.objektId); else zeilen.set(c.objektId, { ...(zeilen.get(c.objektId) ?? { id: c.objektId }), ...c.werte }); }
  const baum = [...zeilen.values()].sort((p, q) => (p.reihe as number) - (q.reihe as number)).map((x) => `${'.'.repeat(x.ebene as number)}${x.name}`);
  assert.deepEqual(baum, ['Projektstart', 'Rohbau', '.Wohnung 1', '..Mauern', '..Decke', '.Wohnung 2', '..Mauern', 'Ausbau', '.Wohnung 1', '..Elektro',
    'Eigene Gruppe', '.Sonder 1', 'Wohnung 1', '.Wohnung 1 fertig', 'Abnahme'], 'ohne Phase hinten – darin ohne Teil zuerst');
  assert.ok(cmds.some((c) => c.objekt === 'vorgang' && c.objektId === 'm1' && c.werte?.abschnitt === 'Rohbau' && c.werte?.teil === 'Wohnung 1'), 'Phase und Teil gespeichert');
  const neueLinks = cmds.filter((c) => c.objekt === 'verknuepfung' && c.art === 'anlegen').map((c) => `${c.werte!.von}>${c.werte!.nach}+${c.werte!.abstand}`);
  assert.deepEqual(neueLinks.sort(), ['d1>e1+2', 'm1>e1+2'], 'Vorgänger an der Phase „Rohbau“ (Wohnung 1) gilt für ihre Leistungen');
  // Gewerk innen: nur, wo es mindestens zwei Leistungen zusammenfasst
  n = 0;
  const flach = [z('a', 0, 'A', '', { gewerk: 'Maurer' }), z('c', 0, 'C', '', { gewerk: 'Maurer' }), z('d', 0, 'D', '', { gewerk: 'Elektro' })].map((x, i) => ({ ...x, reihe: i + 1 }));
  const g = b.gruppieren(flach, [], ['gewerk'], {}, () => `n${++n}`).filter((c) => c.art === 'anlegen').map((c) => c.werte!.name);
  assert.deepEqual(g, ['Maurer'], 'Elektro hat nur eine Leistung: keine Zeile');
});

test('Darstellung aus dem bisherigen Bauportal übernehmen', async () => {
  const { darstellungAusAlt } = await import('../src/kern/design');
  const d = darstellungAusAlt({ theme: 'hell', accent: '#3F6496', farbschema: 'nebel', schrift: 'arial', schrift_g: 'gross', stil: { sb: 'mac', rahmen: 'mac', verlauf: 'app', fenster: 'mac', schalter: 'an', klapp: 'plus', ecken: 'dezent' } });
  assert.equal(d.design, 'nebel');
  assert.deepEqual([d.werte.modus, d.werte.akzent, d.werte.schrift, d.werte.schriftmass, d.werte.rund], ['hell', '#3f6496', 'arial', 110, 0.5]);
  assert.deepEqual([d.werte.scrollbalken, d.werte.rahmen, d.werte.verlauf, d.werte.fenster, d.werte.schalter, d.werte.schatten], ['mac', 'mac', 'app', 'mac', 'an', '']);
  const e = darstellungAusAlt({ theme: 'dunkel', farbschema: 'gibtsnicht', schrift: 'ubuntu', stil: { rahmen: 'quatsch' } });
  assert.deepEqual([e.design, e.werte.modus, e.werte.schrift, e.werte.rahmen, e.werte.akzent], ['bauportal_dunkel', 'dunkel', '', '', '']);
});

test('Bauzeitenplan aufräumen: überflüssige Verknüpfungen', async () => {
  const { ueberfluessigeLinks } = await import('../src/module/bauzeitenplan/bearbeiten');
  const v = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, reihe: i, ebene: 0 }));
  const L = (id: string, von: string, nach: string, abstand = 0, art: 'ea' | 'aa' = 'ea') => ({ id, von, nach, art, abstand });
  // a→b→c und zusätzlich a→c: a→c ist überflüssig; c→d mit Abstand bleibt, a→d (über b, c) ist überflüssig
  assert.deepEqual(ueberfluessigeLinks(v, [L('1', 'a', 'b'), L('2', 'b', 'c'), L('3', 'a', 'c'), L('4', 'c', 'd', 2), L('5', 'a', 'd')]).sort(), ['3', '5']);
  // Anfang–Anfang trägt nicht: a→c bleibt, wenn b nur Anfang–Anfang an a hängt
  assert.deepEqual(ueberfluessigeLinks(v, [L('1', 'a', 'b', 0, 'aa'), L('2', 'b', 'c'), L('3', 'a', 'c')]), []);
  // zwei Wege, die sich gegenseitig stützen, fallen nicht beide weg
  assert.deepEqual(ueberfluessigeLinks(v, [L('1', 'a', 'b'), L('2', 'b', 'c'), L('3', 'a', 'c'), L('6', 'a', 'b')]).length, 2);
});

test('Bauzeitenplan: Gruppe um die gewählten Zeilen', async () => {
  const { gruppeUm } = await import('../src/module/bauzeitenplan/bearbeiten');
  const v = [{ id: 'a', reihe: 1, ebene: 0 }, { id: 'b', reihe: 2, ebene: 0 }, { id: 'c', reihe: 3, ebene: 1 }, { id: 'd', reihe: 4, ebene: 0 }];
  const r = gruppeUm(v, ['b'], {}, () => 'g');
  assert.deepEqual(r.befehle.map((b) => [b.objektId, b.werte?.ebene, b.werte?.reihe]), [['g', 0, 1.5], ['b', 1, undefined], ['c', 2, undefined]]);
  assert.equal(gruppeUm(v, [], {}, () => 'g').befehle[0]!.werte!.reihe, 5);
});

test('Bauzeitenplan: Unterbrechen an einem Tag im Balken', async () => {
  const { unterbrechen } = await import('../src/module/bauzeitenplan/bearbeiten');
  const r = unterbrechen('x', 10, '', [{ s: 0, f: 10 }], 4, [{ id: 'k', von: 'x', nach: 'y', art: 'ea', abstand: 0, vonAbschnitt: null }]);
  assert.ok(Array.isArray(r)); assert.equal(r[0]!.werte!.unterbrechung, '4+(5)+6');
  // schon unterbrochen: zweiter Abschnitt (s 9–15) wird geteilt, Verknüpfung am zweiten Abschnitt rückt weiter
  const r2 = unterbrechen('x', 10, '4+(5)+6', [{ s: 0, f: 4 }, { s: 9, f: 15 }], 11, []);
  assert.ok(Array.isArray(r2)); assert.equal(r2[0]!.werte!.unterbrechung, '4+(5)+2+(5)+4');
  const r3 = unterbrechen('x', 10, '4+(5)+6', [{ s: 0, f: 4 }, { s: 9, f: 15 }], 2, [{ id: 'k', von: 'x', nach: 'y', art: 'ea', abstand: 0, vonAbschnitt: 1 }]);
  assert.ok(Array.isArray(r3)); assert.equal(r3[0]!.werte!.unterbrechung, '2+(5)+2+(5)+6'); assert.equal(r3[1]!.werte!.von_abschnitt, 2);
  assert.equal(typeof unterbrechen('x', 10, '', [{ s: 0, f: 10 }], 0, []), 'string');
  assert.equal(typeof unterbrechen('x', 1, '', [{ s: 0, f: 1 }], 0, []), 'string');
});

test('Bauzeitenplan: Soll und Ist vergleichen', async () => {
  const { vergleichen, sollLesen, sollStand } = await import('../src/module/bauzeitenplan/soll');
  const soll = sollLesen(sollStand([
    { id: 'a', name: 'Rohbau', reihe: 1, anfang: '2026-11-02', ende: '2026-11-20' },
    { id: 'b', name: 'Dach', reihe: 2, anfang: '2026-11-23', ende: '2026-11-27' },
    { id: 'c', name: 'Gerüst', reihe: 3, anfang: '2026-11-02', ende: '2026-11-03' },
  ]));
  const v = vergleichen(soll, [
    { id: 'a', name: 'Rohbau', reihe: 1, anfang: '2026-11-02', ende: '2026-11-20' },
    { id: 'b2', name: 'Dach', reihe: 2, anfang: '2026-11-25', ende: '2026-12-02' },   // neu angelegt, gleicher Name: dieselbe Leistung
    { id: 'd', name: 'Fenster', reihe: 3, anfang: '2026-12-03', ende: '2026-12-04' },
  ]);
  assert.deepEqual([v.je.get('a')!.art, v.je.get('b2')!.art, v.je.get('b2')!.tage, v.je.get('d')!.art], ['gleich', 'zeit', 5, 'neu']);
  assert.deepEqual(v.entfallen.map((z) => z.name), ['Gerüst']);
  assert.deepEqual([v.endeSoll, v.endeIst, v.abweichung], ['2026-11-27', '2026-12-04', 7]);
  assert.deepEqual(sollLesen('kaputt'), []);
});

test('Bauzeitenplan: neue Zeile im Master kommt in die Kopien', async () => {
  const { masterNeu } = await import('../src/module/bauzeitenplan/bearbeiten');
  // Master M (a, NEU, b) und Kopie K (a2, b2)
  const v = [{ id: 'M', reihe: 1, ebene: 0, master: true }, { id: 'a', reihe: 2, ebene: 1 }, { id: 'n', reihe: 2.5, ebene: 1 }, { id: 'b', reihe: 3, ebene: 1 },
    { id: 'K', reihe: 4, ebene: 0, kopieVon: 'M' }, { id: 'a2', reihe: 5, ebene: 1, kopieVon: 'a' }, { id: 'b2', reihe: 6, ebene: 1, kopieVon: 'b' }];
  let n = 0;
  const r = masterNeu(v, [{ id: 'l1', von: 'a', nach: 'n', art: 'ea', abstand: 0 }], 'M', 'n', { name: 'Neu', dauer: 2 }, { projekt: 'p' }, () => `x${++n}`);
  assert.deepEqual([r[0]!.werte!.reihe, r[0]!.werte!.ebene, r[0]!.werte!.kopie_von, r[0]!.werte!.name], [5.5, 1, 'n', 'Neu']);
  assert.deepEqual([r[1]!.objekt, r[1]!.werte!.von, r[1]!.werte!.nach], ['verknuepfung', 'a2', 'x1']);
});

test('LV als Baum: Ebenen aus der OZ, Nummerieren, neue OZ', async () => {
  const { lvZeilen, nummerieren, neueOz } = await import('../src/module/ava/lvbaum');
  const P = (id: string, oz: string, art = 'normal') => ({ id, werte: { oz, art } });
  const z = lvZeilen([P('t1', '01', 'titel'), P('p1', '01.0010'), P('t2', '01.02', 'titel'), P('p2', '01.02.0010'), P('p3', '01.02.0030'), P('t3', '02', 'titel'), P('p4', '02.0010')]);
  // Reihenfolge nach OZ (Zahlen je Stelle); Positionen und Untertitel im selben Titel: die Positionen zuerst (wie bisher)
  assert.deepEqual(z.map((x) => [x.id, x.ebene, x.eltern]), [['t1', 0, null], ['p1', 1, 't1'], ['t2', 1, 't1'], ['p2', 2, 't2'], ['p3', 2, 't2'], ['t3', 0, null], ['p4', 1, 't3']]);
  assert.deepEqual([...nummerieren(z)], [['t2', '01.01'], ['p2', '01.01.0010'], ['p3', '01.01.0020']]);
  assert.equal(neueOz(z, { nach: 'p2', titel: false }), '01.02.0020');   // zwischen 0010 und 0030
  assert.equal(neueOz(z, { nach: 'p3', titel: false }), '01.02.0040');   // am Ende
  assert.equal(neueOz(z, { nach: 't3', titel: false }), '02.0005');       // erste in Titel 02, vor 0010
  assert.equal(neueOz(z, { nach: 't3', titel: true }), '03');             // Titel hinter Titel 02
});

test('LV: Zahlen eines Gliederungspunkts (wie bisher „Details“ am Titel)', async () => {
  const { gliederungZahlen } = await import('../src/module/ava/gliederung');
  const P = (id: string, oz: string, w: Record<string, unknown> = {}) => ({ id, werte: { oz, art: 'normal', ...w } as Werte });
  const alle = [P('t1', '01', { art: 'titel' }), P('p1', '01.0010', { menge: 10, ep: 5, kostengruppe: 'kg1' }), P('p2', '01.0020', { menge: 0, ep: 3, kostengruppe: 'kg1' }),
    P('p3', '01.0030', { menge: 2, art: 'bedarf', ep: 100 }), P('h1', '01.0040', { art: 'hinweis' }), P('p4', '01.0050', { menge: 4, kostengruppe: 'kg2' }),
    P('t2', '02', { art: 'titel' }), P('p5', '02.0010', { menge: 1, ep: 150 })];
  const ep = (q: { werte: Record<string, unknown> }) => (q.werte.ep == null ? null : Number(q.werte.ep));
  const g = gliederungZahlen('t1', alle, ep, new Map([['p1', 4]]));
  assert.equal(g.summe, 50);                  // Bedarfsposition ohne Gesamtpreis zählt nicht, Hinweistext ist keine Position
  assert.equal(g.lvSumme, 200);
  assert.equal(g.positionen, 4);
  assert.deepEqual(g.teuerste, [{ id: 'p1', gp: 50 }]);
  assert.equal(g.aufgemessen, 20);            // 4 × 5
  assert.deepEqual(g.kostengruppen, [['kg1', 2], ['kg2', 1]]);
  assert.equal(g.ohneMenge, 1);               // p2
  assert.equal(g.ohnePreis, 1);               // p4
});

test('Nachträge: einfach oder mit Prüfablauf, Fristen mit Erinnerung, Abschlag bei Anordnung', async () => {
  const n = await import('../src/module/ava/nachtragsablauf');
  assert.equal(n.mitPruefablauf('pruefung', null, 0), true);
  assert.equal(n.mitPruefablauf('einfach', 1000, 50000), false);
  assert.equal(n.mitPruefablauf('', 20000, 19999), false);
  assert.equal(n.mitPruefablauf(null, 20000, 20000), true);     // ab der Grenze des Büros
  assert.equal(n.mitPruefablauf(null, null, 1e9), false);
  const e = { nummer: 'N2', name: 'Spachteln', stand: 'angemeldet', frist_angebot: '2026-12-05', frist_bauherr: '2026-12-20', erinnern: 'u1' } as Werte;
  const r = n.nachtragsErinnerung(e, 'frist_angebot', 'M-001 Haus', '034 Maler');
  assert.equal(r?.faellig, '2026-12-05');
  assert.match(r!.betreff, /Nachtragsangebot der Firma „N2 Spachteln“/);
  assert.equal(n.nachtragsErinnerung(e, 'frist_pruefung', '', ''), null);                              // keine Frist
  assert.equal(n.nachtragsErinnerung({ ...e, stand: 'angeboten' }, 'frist_angebot', '', ''), null);    // Stufe erreicht
  assert.ok(n.nachtragsErinnerung({ ...e, stand: 'angeboten' }, 'frist_bauherr', '', ''));
  assert.equal(n.nachtragsErinnerung({ ...e, erinnern: null }, 'frist_angebot', '', ''), null);        // niemand zu erinnern
  assert.equal(n.strittigerAbschlag(1250), 1000);
});

test('Ausdrucke des LV: Preisspiegel, Massenermittlung, Leistungen eines Nachtrags', async () => {
  const d = await import('../src/module/ava/lvdruck');
  const P = (id: string, oz: string, w: Werte = {}) => ({ id, werte: { oz, art: 'normal', kurztext: id, menge: 10, einheit: 'm', ...w } as Werte });
  const pos = [P('t', '01', { art: 'titel' }), P('a', '01.0010'), P('b', '01.0020'), P('n', 'N1.0010', { nachtrag: 'nt', ep: 5, menge: 4 })];
  const ang = [{ id: 'A', werte: { bieter: 'k1' } as Werte }, { id: 'B', werte: { bieter: 'k2', nachlass: 10 } as Werte }];
  const pr = [['A', 'a', 2], ['A', 'b', 3], ['B', 'a', 1], ['B', 'b', 4]].map(([an, q, ep], i) => ({ id: `p${i}`, werte: { angebot: an, position: q, ep } as Werte }));
  const t = d.preisspiegelTabelle(pos, ang, pr, (k) => ({ k1: 'Abel', k2: 'Bau' } as Record<string, string>)[k]!)[0]!;
  assert.deepEqual(t.gruppen!.slice(1).map((g) => g.titel), ['Abel', 'Bau']);                                  // je Bieter:in EP und GP (07.12.2026)
  assert.deepEqual(t.spalten.slice(4).map((x) => x.titel), ['EP', 'GP', 'EP', 'GP']);
  assert.ok(t.eng && t.spalten[1]!.zweizeilig && t.spalten.every((x) => !x.breite), 'schmal, Breiten nach dem Inhalt (10.12.2026: EP und GP eng beieinander)');
  assert.deepEqual(t.zeilen.find((z) => z.zellen[0] === '01.0010')!.zellen.slice(4), ['2,00', '20,00', '◆ 1,00', '10,00']);   // der günstigste markiert
  assert.ok(!t.zeilen.some((z) => z.zellen[0] === 'N1.0010'), 'Nachträge nicht im Preisspiegel');
  assert.deepEqual(t.zeilen.find((z) => z.zellen[1] === 'Rang')!.zellen.slice(4), ['', '2', '', '1']);      // beide 50 €, Bau nach 10 % Nachlass 45 €
  const m = d.massenTabelle(pos, [{ id: 'z1', werte: { position: 'a', datum: '2026-11-02', ort: 'EG', rechenweg: '2*3' } }, { id: 'z2', werte: { position: 'a', datum: '2026-11-03', ort: 'OG', rechenweg: '+ 4' } }])[0]!;
  assert.deepEqual(m.zeilen.filter((z) => z.art === 'summe').map((z) => z.zellen[4]), ['10']);
  const n = d.nachtragsTabelle(pos.filter((q) => q.werte.nachtrag === 'nt'))[0]!;
  assert.deepEqual(n.zeilen.map((z) => z.zellen[5]), ['20,00', '20,00']);
  // mit Langtexten (Schalter „lang“): eine Zeile darunter, nur bei Positionen mit Langtext
  const posL = pos.map((q) => (q.id === 'a' ? { ...q, werte: { ...q.werte, langtext: 'Lang a' } } : q));
  const tl = d.preisspiegelTabelle(posL, ang, pr, () => 'X', { lang: true })[0]!;
  assert.deepEqual(tl.zeilen.filter((z) => z.art === 'lang').map((z) => z.zellen[1]), ['Lang a']);
  assert.equal(tl.zeilen.findIndex((z) => z.art === 'lang'), tl.zeilen.findIndex((z) => z.zellen[0] === '01.0010') + 1);
  // Wunsch 10.12.2026: Titelsumme, Schätzung und Mittelwert als eigene Spaltengruppen, Abweichung vom Mittelwert je EP und Summe
  const posS = pos.map((q) => (q.id === 'a' ? { ...q, werte: { ...q.werte, ep: 1 } } : q.id === 'b' ? { ...q, werte: { ...q.werte, ep: 4 } } : q));
  const ts = d.preisspiegelTabelle(posS, ang, pr, (k) => ({ k1: 'Abel', k2: 'Bau' } as Record<string, string>)[k]!, { schaetzung: true, mittel: true, abweichung: 'mittel' })[0]!;
  assert.deepEqual(ts.gruppen!.slice(1).map((g) => g.titel), ['Abel', 'Bau', 'Schätzung', 'Mittelwert']);
  assert.ok(ts.spalten.every((x) => !x.breite), 'mit Schätzung und Mittel: Breiten nach dem Inhalt');
  const za = ts.zeilen.find((z) => z.zellen[0] === '01.0010')!;
  assert.deepEqual(za.zellen.slice(8), ['1,00', '10,00', '1,50', '15,00']);                  // Schätzung 1 €, Mittel aus 2 und 1
  assert.equal(Math.round(za.abweichung![4]!), 33);                                          // Abel 2 € gegen Mittel 1,50 €: +33 %
  const titelSumme = ts.zeilen.find((z) => z.art === 'summe' && z.zellen[0] === '01')!;
  assert.deepEqual(titelSumme.zellen.slice(4), ['', '50,00', '', '50,00', '', '50,00', '', '50,00']);   // Summe des Titels je Spaltengruppe
  assert.equal(Math.round(ts.zeilen.find((z) => z.zellen[1] === 'Summe netto')!.abweichung![5]!), 0); // 50 gegen Mittel-Summe 50
  assert.equal(ts.zusammen, 5);   // letzte Position, Titelsumme, Summe, nach Nachlass, Rang bleiben zusammen
  // Angebots-LV einer Bieter:in: EP, GP, Summe nach Nachlass
  const al = d.angebotsLvTabelle(posL, ang[1]!, pr.filter((x) => x.werte.angebot === 'B'), true)[0]!;
  assert.deepEqual(al.zeilen.find((z) => z.zellen[0] === '01.0020')!.zellen.slice(4), ['4,00', '40,00']);
  assert.deepEqual([al.zeilen.find((z) => z.zellen[4] === 'Summe netto')!.zellen[5], al.zeilen.find((z) => z.zellen[4] === 'nach Nachlass')!.zellen[5]], ['50,00', '45,00']);
  assert.ok(!al.zeilen.some((z) => z.zellen[0] === 'N1.0010') && al.zeilen.some((z) => z.art === 'lang'));
});

test('LV: Zeilen an eine andere Stelle ziehen', async () => {
  const { lvZeilen, verschieben } = await import('../src/module/ava/lvbaum');
  const P = (id: string, oz: string, art = 'normal') => ({ id, werte: { oz, art } });
  const z = lvZeilen([P('t1', '01', 'titel'), P('a', '01.0010'), P('b', '01.0020'), P('c', '01.0030'), P('t2', '02', 'titel'), P('d', '02.0010')]);
  assert.deepEqual([...verschieben(z, ['a'], 'c')], [['a', '01.0040']]);                 // ans Ende von Titel 01
  assert.deepEqual([...verschieben(z, ['c'], 'd')], [['c', '02.0020']]);                 // in Titel 02
  assert.deepEqual([...verschieben(z, ['t1'], 't2')].sort(), [['a', '03.0010'], ['b', '03.0020'], ['c', '03.0030'], ['t1', '03']]);   // Titel nimmt seinen Inhalt mit
  assert.equal(verschieben(z, ['t1'], 'b').size, 0);                                      // nicht in sich selbst
});

test('LV: OZ-Maske lesen und damit nummerieren', async () => {
  const { lvZeilen, nummerieren, maskeLesen, maskeSchreiben } = await import('../src/module/ava/lvbaum');
  const m = maskeLesen('1.2:3:5');
  assert.deepEqual(m, { titel: [1, 2], position: 3, schritt: 5 });
  assert.equal(maskeSchreiben(m), '1.2:3:5');
  assert.deepEqual(maskeLesen('quatsch').titel, [2, 2, 2, 2]);
  const z = lvZeilen([{ id: 't', werte: { oz: '01', art: 'titel' } }, { id: 'u', werte: { oz: '01.01', art: 'titel' } }, { id: 'p', werte: { oz: '01.01.0010', art: 'normal' } }]);
  assert.deepEqual([...nummerieren(z, m)], [['t', '1'], ['u', '1.01'], ['p', '1.01.005']]);
});

test('AVA: Ablauf des LV aus seinem Inhalt', async () => {
  const { avaAbfolge, avaSchrittVon } = await import('../src/module/ava/abfolge');
  const leer = { status: 'bearbeitung', angeschrieben: 0, eingegangen: 0, besprochen: false, vergeben: false, aufmass: false, abgerechnet: false };
  assert.equal(avaAbfolge(leer).stand, 'lv');
  assert.equal(avaAbfolge({ ...leer, angeschrieben: 3 }).stand, 'versand');
  assert.equal(avaAbfolge({ ...leer, angeschrieben: 3, eingegangen: 1 }).stand, 'preisspiegel');
  assert.equal(avaAbfolge({ ...leer, angeschrieben: 3, eingegangen: 2, vergeben: true, aufmass: true }).stand, 'aufmass');
  assert.equal(avaAbfolge({ ...leer, aufmass: true }).stand, 'lv');                                  // Aufmaß zählt erst nach der Vergabe
  const weg = avaAbfolge({ ...leer, status: 'aufgehoben', angeschrieben: 2 });
  assert.equal(weg.stand, 'auftraege');
  assert.equal(weg.schritte.find((s) => s.id === 'auftraege')!.titel, 'nicht vergeben');
  assert.deepEqual(weg.schritte.filter((s) => s.weg).map((s) => s.id), ['aufmass', 'rechnungen']);
  // frei vergeben nach LV (16.12.2026): Versand und Angebote entfallen, statt als erledigt dazustehen
  const frei = avaAbfolge({ ...leer, status: 'vergeben', vergeben: true });
  assert.equal(frei.stand, 'auftraege');
  assert.deepEqual(frei.schritte.filter((s) => s.weg).map((s) => s.id), ['versand', 'preisspiegel']);
  assert.deepEqual(avaAbfolge({ ...leer, status: 'vergeben', angeschrieben: 2, eingegangen: 1, vergeben: true }).schritte.filter((s) => s.weg), []);
  assert.equal(avaSchrittVon('nachverfolgen'), 'versand');
  assert.equal(avaSchrittVon('kostenkontrolle'), undefined);
});

test('Anmeldung: Kennwort-Prüfwert aus dem bisherigen Bauportal (werkzeug scrypt/pbkdf2), ab der ersten Anmeldung im eigenen Format', async () => {
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    const anm = (k: string) => app.inject({ method: 'POST', url: '/api/anmelden', payload: { anmeldename: 'mk', kennwort: k } });
    await app.inject({ method: 'POST', url: '/api/einrichtung', payload: { name: 'Matthias', anmeldename: 'mk', kennwort: 'ein-langes-kennwort', bueroname: 'GK3', bundesland: 'Nordrhein-Westfalen' } });
    const id = (await db.query("select id from o_benutzer where anmeldename = 'mk'")).rows[0].id as string;
    assert.equal(await pruefwertUebernehmen(db, id, 'scrypt:32768:8:1$Qw3rTy12abcdEFGH$051894aadd383033bbeee8fa5ac38f0e8208e1a2fa8f0c0a5e235894c82f4747f39f1b24062b8912abfc35c61b5f7d6047d38ff7cc5cd1c902a27335c0c9b999'), false, 'wer schon ein Kennwort hat, behält es');
    await db.query('delete from kern_kennwort');
    assert.equal(await pruefwertUebernehmen(db, id, 'scrypt:1$x$zz'), false, 'nur gültige Prüfwerte');
    assert.equal(await pruefwertUebernehmen(db, id, 'scrypt:32768:8:1$Qw3rTy12abcdEFGH$051894aadd383033bbeee8fa5ac38f0e8208e1a2fa8f0c0a5e235894c82f4747f39f1b24062b8912abfc35c61b5f7d6047d38ff7cc5cd1c902a27335c0c9b999'), true);
    assert.equal((await anm('falsch-falsch')).statusCode, 401);
    assert.equal((await anm('altes-kennwort')).statusCode, 200);
    assert.match((await db.query('select kennwort from kern_kennwort')).rows[0].kennwort, /^scrypt\$/, 'danach im eigenen Format');
    assert.equal((await anm('altes-kennwort')).statusCode, 200);
    await db.query('delete from kern_kennwort');
    await pruefwertUebernehmen(db, id, 'pbkdf2:sha256:600000$Zz9yXx8wVv7u$0efff73c14fb0b0bd49972c259e64d95e9c42950d773be5e244b19e871d45e2d');
    assert.equal((await anm('kurz')).statusCode, 200, 'pbkdf2, auch ein kurzes altes Kennwort');
  } finally { await app.close(); await weg(); }
});

test('Kataster: UTM 32, Flurstücke aus ALKIS-GML, Auswahl zur Baustelle, Werte, GeoTIFF', async () => {
  const { utm32, flurstueckeLesen, flurstueckeDerBaustelle, katasterWerte } = await import('../src/kern/kataster');
  const { tiffWerte } = await import('../src/server/kataster');
  const { deflateSync } = await import('node:zlib');
  const p = utm32(51.4556, 7.0116);
  assert.ok(Math.abs(p.e - 361851.811) < 0.01 && Math.abs(p.n - 5702366.527) < 0.01, `UTM 32: ${p.e} ${p.n}`);
  const fs = (id: string, zae: string, nen: string, lage: string, x0: number) => `<wfs:member><ave:Flurstueck gml:id="${id}"><ave:gemarkung>Altendorf</ave:gemarkung><ave:flur>Flur 3</ave:flur>
    <ave:flstnrzae>${zae}</ave:flstnrzae><ave:flstnrnen>${nen}</ave:flstnrnen><ave:flaeche>412</ave:flaeche><ave:lagebeztxt>${lage}</ave:lagebeztxt>
    <ave:geometrie><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList srsDimension="2">${x0} 0 ${x0 + 10} 0 ${x0 + 10} 10 ${x0} 10 ${x0} 0</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></ave:geometrie></ave:Flurstueck></wfs:member>`;
  const gml = `<?xml version="1.0"?><wfs:FeatureCollection xmlns:wfs="w" xmlns:ave="a" xmlns:gml="g">${fs('1', '0123', '0004', 'Grillostraße 24', 0)}${fs('2', '0125', '', 'Grillostr. 24', 10)}${fs('3', '0130', '', 'Grillostraße 26', 20)}</wfs:FeatureCollection>`;
  const l = flurstueckeLesen(gml, 5, 5);
  assert.deepEqual(l.map((f) => [f.flurstueck, f.flur, f.amPunkt]), [['123/4', '3', true], ['125', '3', false], ['130', '3', false]]);
  const w = flurstueckeDerBaustelle(l, 'Grillostraße 24');
  assert.deepEqual(w.map((f) => f.flurstueck), ['123/4', '125'], 'unter dem Punkt und dieselbe Hausnummer');
  assert.deepEqual(katasterWerte(w), { gemarkung: 'Altendorf', flur: '3', flurstueck: '123/4, 125', flaeche: 824 });
  assert.deepEqual(flurstueckeDerBaustelle(flurstueckeLesen(gml, 50, 5), '').map((f) => f.flurstueck), ['130'], 'Punkt daneben: das nächste');
  assert.throws(() => flurstueckeLesen('<ows:ExceptionReport xmlns:ows="o"><ows:Exception>x</ows:Exception></ows:ExceptionReport>', 0, 0));
  // GeoTIFF 2×2, Gleitkomma, Deflate, Streifen
  const daten = Buffer.alloc(16); [51.25, 51.5, 51.75, 52].forEach((v, i) => daten.writeFloatLE(v, i * 4));
  const z = deflateSync(daten), eintraege: [number, number, number, number][] = [[256, 3, 1, 2], [257, 3, 1, 2], [258, 3, 1, 32], [259, 3, 1, 8], [273, 4, 1, 8 + 2 + 12 * 9 + 4], [277, 3, 1, 1], [278, 3, 1, 2], [279, 4, 1, z.length], [339, 3, 1, 3]];
  const kopf = Buffer.alloc(8 + 2 + 12 * eintraege.length + 4); kopf.write('II', 0); kopf.writeUInt16LE(42, 2); kopf.writeUInt32LE(8, 4); kopf.writeUInt16LE(eintraege.length, 8);
  eintraege.slice(0, 9).forEach(([t, typ, n, v], i) => { const o = 10 + 12 * i; kopf.writeUInt16LE(t, o); kopf.writeUInt16LE(typ, o + 2); kopf.writeUInt32LE(n, o + 4); if (typ === 3) kopf.writeUInt16LE(v, o + 8); else kopf.writeUInt32LE(v, o + 8); });
  assert.deepEqual(tiffWerte(Buffer.concat([kopf, z])), [51.25, 51.5, 51.75, 52]);
});

test('Kataster: Anschrift → Flurstück aus ALKIS und Geländehöhe aus dem DGM (Dienste nachgestellt)', async () => {
  const { utm32 } = await import('../src/kern/kataster');
  const { katasterFuer } = await import('../src/server/kataster');
  const { deflateSync } = await import('node:zlib');
  const { e, n } = utm32(51.4556, 7.0116);
  const tiff = (() => {
    const d = Buffer.alloc(16); [70.5, 70.6, 70.7, 99].forEach((v, i) => d.writeFloatLE(v, i * 4));
    const z = deflateSync(d), t: [number, number, number][] = [[256, 3, 2], [257, 3, 2], [258, 3, 32], [259, 3, 8], [273, 4, 8 + 2 + 12 * 9 + 4], [277, 3, 1], [278, 3, 2], [279, 4, z.length], [339, 3, 3]];
    const k = Buffer.alloc(8 + 2 + 12 * t.length + 4); k.write('II', 0); k.writeUInt16LE(42, 2); k.writeUInt32LE(8, 4); k.writeUInt16LE(t.length, 8);
    t.forEach(([tag, typ, v], i) => { const o = 10 + 12 * i; k.writeUInt16LE(tag, o); k.writeUInt16LE(typ, o + 2); k.writeUInt32LE(1, o + 4); if (typ === 3) k.writeUInt16LE(v, o + 8); else k.writeUInt32LE(v, o + 8); });
    return Buffer.concat([k, z]);
  })();
  const gesehen: string[] = [];
  const netz = createServer((req, res) => {
    gesehen.push(req.url!);
    if (req.url!.startsWith('/search')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify([{ lat: '51.4556', lon: '7.0116' }])); }
    if (req.url!.startsWith('/alkis')) return res.end(`<wfs:FeatureCollection xmlns:wfs="w" xmlns:ave="a" xmlns:gml="g"><wfs:member><ave:Flurstueck><ave:gemarkung>Altendorf</ave:gemarkung><ave:flur>3</ave:flur><ave:flstnrzae>123</ave:flstnrzae><ave:flstnrnen>4</ave:flstnrnen><ave:flaeche>412,5</ave:flaeche><ave:lagebeztxt>Musterweg 1</ave:lagebeztxt><ave:geom><gml:posList>${e - 20} ${n - 20} ${e + 20} ${n - 20} ${e + 20} ${n + 20} ${e - 20} ${n + 20} ${e - 20} ${n - 20}</gml:posList></ave:geom></ave:Flurstueck></wfs:member></wfs:FeatureCollection>`);
    if (req.url!.includes('GetCapabilities')) return res.end('<Capabilities><Contents><CoverageSummary><CoverageId>nw_dgm_schummerung</CoverageId></CoverageSummary><CoverageSummary><CoverageId>nw_dgm</CoverageId></CoverageSummary></Contents></Capabilities>');
    if (req.url!.includes('DescribeCoverage')) return res.end('<CoverageDescriptions><Envelope axisLabels="x y" /></CoverageDescriptions>');
    res.end(tiff);
  });
  await new Promise<void>((r) => netz.listen(0, '127.0.0.1', r));
  const basis = `http://127.0.0.1:${(netz.address() as { port: number }).port}`;
  Object.assign(process.env, { WETTER_GEO_URL: basis, ALKIS_URL: `${basis}/alkis`, DGM_URL: `${basis}/dgm` });
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const p = randomUUID();
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus K', strasse: 'Musterweg 1', plz: '45143', ort: 'Essen-Kataster' } });
    const r = await katasterFuer(db, leitung, p);
    assert.deepEqual(r.werte, { gemarkung: 'Altendorf', flur: '3', flurstueck: '123/4', flaeche: 412.5, hoehe_nhn: 70.7 });
    assert.ok(gesehen.some((u) => u.includes('COVERAGEID=nw_dgm&') && u.includes('SUBSET=x')), 'das Geländemodell, nicht die Schummerung');
    assert.ok(!gesehen.join(' ').includes('Haus'), 'hinaus geht die Anschrift, nicht der Projektname');
  } finally { await weg(); netz.close(); }
});

test('Umgebung in 3D: Antwortet der Dienst der Nachbarhäuser nicht, kommt die Antwort ohne sie und mit dem Grund – die Karte hängt nicht daran', async () => {
  const { umgebungUm } = await import('../src/server/kataster');
  const { deflateSync } = await import('node:zlib');
  const d = Buffer.alloc(16); [70.5, 70.6, 70.7, 99].forEach((v, i) => d.writeFloatLE(v, i * 4));
  const z = deflateSync(d), t: [number, number, number][] = [[256, 3, 2], [257, 3, 2], [258, 3, 32], [259, 3, 8], [273, 4, 8 + 2 + 12 * 9 + 4], [277, 3, 1], [278, 3, 2], [279, 4, z.length], [339, 3, 3]];
  const k = Buffer.alloc(8 + 2 + 12 * t.length + 4); k.write('II', 0); k.writeUInt16LE(42, 2); k.writeUInt32LE(8, 4); k.writeUInt16LE(t.length, 8);
  t.forEach(([tag, typ, v], i) => { const o = 10 + 12 * i; k.writeUInt16LE(tag, o); k.writeUInt16LE(typ, o + 2); k.writeUInt32LE(1, o + 4); if (typ === 3) k.writeUInt16LE(v, o + 8); else k.writeUInt32LE(v, o + 8); });
  let hoeheDa = true;
  const netz = createServer((req, res) => {
    if (req.url!.startsWith('/3dg')) { res.statusCode = 502; return res.end(); }
    if (!hoeheDa) { res.statusCode = 503; return res.end(); }
    if (req.url!.includes('GetCapabilities')) return res.end('<Capabilities><Contents><CoverageSummary><CoverageId>nw_dgm</CoverageId></CoverageSummary></Contents></Capabilities>');
    if (req.url!.includes('DescribeCoverage')) return res.end('<CoverageDescriptions><Envelope axisLabels="x y" /></CoverageDescriptions>');
    res.end(Buffer.concat([k, z]));
  });
  await new Promise<void>((r) => netz.listen(0, '127.0.0.1', r));
  const basis = `http://127.0.0.1:${(netz.address() as { port: number }).port}`;
  Object.assign(process.env, { DGM_URL: `${basis}/dgm`, LOD2_URL: `${basis}/3dg` });
  try {
    const u = await umgebungUm({ e: 362000, n: 5702000 });
    assert.deepEqual(u.teile, []); assert.equal(u.boden, 70.7); assert.match(u.fehler!, /meldet Fehler 502/);
    hoeheDa = false;   // ohne Geländehöhe und ohne Nachbarhäuser gibt es nichts, worauf die Karte liegen könnte
    await assert.rejects(umgebungUm({ e: 362000, n: 5702000 }), /meldet Fehler 502/);
  } finally { netz.close(); }
});

test('Druckwerk: Leistungsverzeichnis mit Titelsummen, Zusammenstellung, leer zum Ausfüllen oder mit Preisen', async () => {
  const { druckInhalt } = await import('../src/kern/druck');
  const ava = register.module.find((m) => m.id === 'ava')!;
  const a = ava.ausdrucke!.find((x) => x.id === 'ava.lv')!;
  const m = register.modell('lv')!;
  const pos = [
    ['t1', { oz: '01', art: 'titel', kurztext: 'Innenwände' }], ['p1', { oz: '01.0010', art: 'normal', kurztext: 'Wände streichen', langtext: 'Zweimal deckend', menge: 200, einheit: 'm²', ep: 8 }],
    ['p2', { oz: '01.0020', art: 'bedarf', kurztext: 'Risse', menge: 10, einheit: 'm', ep: 20 }], ['t2', { oz: '02', art: 'titel', kurztext: 'Decken' }],
    ['p3', { oz: '02.0010', art: 'normal', kurztext: 'Decken streichen', menge: 80, einheit: 'm²', ep: 10 }],
  ].map(([id, werte]) => ({ id: id as string, werte: werte as Werte })).reverse();
  const d = { werte: { nummer: '034', name: 'Maler', vorbemerkungen: 'Baustelle frei' }, buero: { name: 'GK3' }, projekt: 'Haus', verweis: () => '', kinder: (b: string) => (b === 'positionen' ? pos : []), bild: () => '', modell: (o: string) => register.modell(o)! };
  const leer = druckInhalt(a, m, d, {});
  assert.ok(leer.indexOf('01.0010') < leer.indexOf('02.0010') && leer.includes('Zweimal deckend') && leer.includes('Bedarfsposition'), 'nach OZ, mit Langtext und Merk');
  assert.ok(!leer.includes('Summe 01 Innenwände') && leer.includes('Zusammenstellung') && leer.includes('Summe netto') && !leer.includes('1.600,00'), 'zum Ausfüllen wie bisher: keine Titelsummen im LV, Zusammenstellung ohne Beträge');
  const mit = druckInhalt(a, m, d, { 'positionen.preise': 'ja', 'positionen.kurz': 'ja' });
  assert.ok(mit.includes('1.600,00') && mit.includes('800,00') && mit.includes('2.400,00') && mit.includes('2.856,00'), 'mit Preisen: GP, Summe ohne Bedarfsposition, brutto');
  assert.ok(!mit.includes('Zweimal deckend'), 'nur Kurztexte');
});

test('Druckwerk: mehrere Einträge in einem PDF – je eigene Seiten und Fußzeile', async () => {
  const { druckSeiten } = await import('../src/kern/druck');
  const bt = register.module.find((m) => m.id === 'bautagebuch')!;
  const a = bt.ausdrucke!.find((x) => x.id === 'bautagebuch.tagesbericht')!;
  const m = register.modell('tagesbericht')!;
  const d = (nr: number) => ({ werte: { nummer: nr, datum: `2026-11-0${nr}` }, buero: { name: 'GK3' }, projekt: 'Haus', verweis: () => '', kinder: () => [], bild: () => '', modell: (o: string) => register.modell(o)! });
  const html = druckSeiten(a, m, [d(1), d(2)], {});
  assert.equal(html.match(/<div class="seite/g)?.length, 2);
  assert.ok(html.includes('@page s0') && html.includes('@page s1') && html.includes('Bautagebuch Nr. 2'), 'eigene Fußzeile je Bericht');
  assert.ok(html.includes('.seite + .seite { break-before: page; }'));
});

test('Layout: Übertrag auf Folgeseiten – der Inhalt beginnt dort unter den Feldern „auf allen Seiten“', async () => {
  const { folgeOben, druckInhalt, layoutAus, vorlageVon } = await import('../src/kern/druck');
  const r = { oben: 15, unten: 18, links: 20, rechts: 15 };
  const l = layoutAus('l1', { name: 'Brief', grundlage: '', inhalt_oben: 95, felder: JSON.stringify([
    { id: 'a', art: 'logo', x: 150, y: 10, w: 40, h: 18, seiten: 'alle' }, { id: 'b', art: 'text', x: 20, y: 50, w: 80, h: 30, inhalt: 'Anschrift' }]) });
  assert.equal(folgeOben(l, r as never), 31, 'unter dem Logo auf allen Seiten (10 + 18 + 3)');
  assert.equal(folgeOben({ ...l, folgeOben: 40 }, r as never), 40, 'eingestellt');
  assert.equal(folgeOben({ ...l, folgeOben: 120 }, r as never), 95, 'nie tiefer als auf der ersten Seite');
  assert.equal(folgeOben({ ...l, felder: l.felder.filter((f) => f.id === 'b') }, r as never), 15, 'ohne Felder auf allen Seiten: am Rand');
  const bt = register.module.find((m) => m.id === 'bautagebuch')!, a = bt.ausdrucke!.find((x) => x.id === 'bautagebuch.tagesbericht')!;
  const d = { werte: { nummer: 1, datum: '2026-11-01' }, buero: { name: 'GK3' }, projekt: 'Haus', verweis: () => '', kinder: () => [], bild: () => '', modell: (o: string) => register.modell(o)!, layout: l };
  const html = druckInhalt(a, register.modell('tagesbericht')!, d, { 'seite.vorlage': 'layout:l1' });
  const v = vorlageVon(a, { 'seite.vorlage': 'layout:l1' }, l), ro = v.satzspiegel!.oben;
  assert.ok(v.rand.oben === 0 && v.layout!.inhaltOben === 95 && v.layout!.folgeOben === Math.max(31, ro), 'mit Layout beginnt die Seite an der Papierkante');
  assert.ok(html.includes(`<table class="folgeseiten"><thead><tr><td><div style="height:${Math.max(31, ro)}mm"></div>`), 'Streifen auf jeder Seite bis unter das Feld');
  assert.ok(html.includes(`class="layout-abstand" style="height:${95 - Math.max(31, ro)}mm"`), 'erste Seite: zusammen wie eingestellt');
  const ohne = druckInhalt(a, register.modell('tagesbericht')!, { ...d, layout: { ...l, felder: [] } }, { 'seite.vorlage': 'layout:l1' });
  assert.ok(ohne.includes(`<div style="height:${ro}mm"></div>`) && ohne.includes(`height:${95 - ro}mm`), 'ohne Felder auf allen Seiten: Folgeseiten am Rand der Grundlage');
});

test('Fensterbrief (Stellschraube anschrift): Bauantrag-Anschreiben – die Behörde im Anschriftfeld, ein Layout des Büros geht vor', async () => {
  const { druckInhalt, layoutFuer, layoutAus } = await import('../src/kern/druck');
  const a = register.ausdrucke.find((x) => x.id === 'bauantrag.anschreiben')!, m = register.modell('bauantrag')!;
  const l = layoutFuer(a, m, {}, undefined)!;
  assert.ok(l.ohne!.includes('an') && l.ohne!.includes('kopf'), 'Anschrift-Block und Briefkopf stehen nicht noch einmal im Fluss');
  const feld = l.felder.find((f) => f.art === 'text' && f.inhalt === '{block.an}')!;
  assert.ok(feld && feld.x === 25 && feld.y === 50, 'Anschriftfeld nach DIN 5008 Form B');
  const tab = (t: string[]) => [{ fliesstext: true, spalten: [{ titel: '' }], zeilen: t.map((x) => ({ zellen: [x] })) }];
  const d = { werte: {}, buero: { name: 'GK3', strasse: 'Weg 1', plz: '45127', ort: 'Essen' }, projekt: 'Haus', verweis: () => '', kinder: () => [], bild: () => '', modell: (o: string) => register.modell(o)!,
    berechnet: (id: string) => (id === 'an' ? tab(['Stadt Musterstadt', 'Bauordnungsamt', 'Rathausplatz 1', '12345 Musterstadt']) : []), layout: l } as never;
  const html = druckInhalt(a, m, d, {});
  assert.ok(html.includes('Stadt Musterstadt') && html.includes('Bauordnungsamt'), 'Behörde steht im Fenster');
  assert.equal(html.split('Rathausplatz 1').length - 1, 1, 'und nur einmal');
  const eigenes = layoutAus('x', { name: 'Eigen', grundlage: '', felder: '[]' });
  assert.equal(layoutFuer(a, m, {}, eigenes), eigenes, 'gewähltes Layout des Büros bleibt');
  const tb = register.ausdrucke.find((x) => x.id === 'bautagebuch.tagesbericht')!;
  assert.equal(layoutFuer(tb, register.modell('tagesbericht')!, {}, undefined), undefined, 'ohne Stellschraube: kein Layout ab Werk');
});

test('Druckwerk: Teile weglassen (wie bisher „mit Fotos“) – nur für diesen Ausdruck, auch als Mail-Anhang', async () => {
  const { ohneTeile } = await import('../src/kern/druck');
  const { anhaengeVon, anhangText } = await import('../src/module/verwaltung/versand');
  const a = register.ausdrucke.find((x) => x.id === 'bautagebuch.tagesbericht')!;
  assert.deepEqual(ohneTeile(a, ['Fotos']), { 'a_fotos.aus': 'ja', 'c_fotos.aus': 'ja', 'fotos.aus': 'ja' });
  assert.deepEqual(ohneTeile(a, []), {});
  const t = anhangText({ art: 'druck', ausdruck: a.id, id: 'b1', ohne: ['Fotos'] });
  assert.equal(t, 'druck|bautagebuch.tagesbericht|b1|Fotos');
  assert.deepEqual(anhaengeVon({ anhaenge: t }), [{ art: 'druck', ausdruck: a.id, id: 'b1', ohne: ['Fotos'] }]);
  assert.deepEqual(anhaengeVon({ anhaenge: 'druck|x|b2' }), [{ art: 'druck', ausdruck: 'x', id: 'b2' }]);
});

test('Mailclient: Anhänge als Datei oder Link (12.12.2026) – Anhang im Text der Nachricht, Links unter der Mail', async () => {
  const { anhaengeVon, anhangText } = await import('../src/module/verwaltung/versand');
  const { linkBlock } = await import('../src/server/maildatei');
  const id = '0e8b1f2a-1111-4222-8333-944455556666';
  const t = anhangText({ art: 'maildatei', id, name: 'Plan A|1.pdf' });
  assert.deepEqual(anhaengeVon({ anhaenge: t }), [{ art: 'maildatei', id, name: 'Plan A|1.pdf' }]);
  const b = linkBlock([{ id, name: 'Film <groß>.mp4', groesse: 30 * 1024 * 1024 }], 'https://partner.example.org', 30, new Date('2026-12-12T10:00:00Z'));
  assert.match(b.text, /bis 11\.01\.2027/);
  // am Abend vor der Zeitumstellung zählt der Kalendertag, nicht 24 Stunden
  assert.match(linkBlock([{ id, name: 'a.pdf', groesse: 1 }], '', 1, new Date('2027-03-27T22:30:00Z')).text, /bis 28\.03\.2027/);
  assert.match(b.text, new RegExp(`https://partner\\.example\\.org/partner/d/${id}/Film%20%3Cgro%C3%9F%3E\\.mp4`));
  assert.match(b.text, /30 MB/); assert.ok(b.html.includes('Film &lt;groß&gt;.mp4') && !b.html.includes('<groß>'), 'im HTML entschärft');
});

test('Druckvorschau wie in ORCA (12.12.2026): Teile aus dem Aufbau, Auswahl je LV nur für diesen Ausdruck, Fassungen', async () => {
  const { ohneTeile, teileVon } = await import('../src/kern/druck');
  const lv = register.ausdrucke.find((x) => x.id === 'ava.lv')!;
  assert.deepEqual(teileVon(lv).map((t) => t.titel), ['Deckblatt', 'Angaben zur Ausschreibung', 'Vorbemerkungen', 'Leistungen', 'Erklärung der Bieterin / des Bieters', 'Anlage: Fenster- & Türliste']);
  const e = ohneTeile(lv, ['Deckblatt', 'positionen.kurz=ja', 'positionen.fenster=keine', 'positionen.preise=nein', 'titel.text=Hallo', 'unbekannt.kurz=ja']);
  assert.equal(e['kopf.aus'], 'ja'); assert.equal(e['u1.aus'], 'ja', 'mit dem Deckblatt fällt sein Seitenumbruch weg – keine leere Seite');
  assert.equal(e['titel2.aus'], undefined);
  assert.equal(e['positionen.kurz'], 'ja'); assert.equal(e['positionen.fenster'], 'keine'); assert.equal(e['positionen.preise'], '', '„nein“ hebt die Vorgabe des Büros auf');
  // Ansichten & Fotos (17.12.2026): „ja“ lässt weg, „nein“ hebt das Weglassen des Büros für diesen Ausdruck auf
  const f = ohneTeile(lv, ['positionen.ohne_fotos=ja', 'positionen.fenster_ohne_mass=nein', 'positionen.tueren=']);
  assert.deepEqual([f['positionen.ohne_fotos'], f['positionen.fenster_ohne_mass'], f['positionen.tueren']], ['ja', '', '']);
  assert.equal(e['titel.text'], undefined, 'nur die Stellen der Auswahl'); assert.equal(e['unbekannt.kurz'], undefined);
  // ohne Seitenumbruch: Kopf und Schluss gehören fest dazu
  assert.deepEqual(teileVon(register.ausdrucke.find((x) => x.id === 'ava.eroeffnung')!), []);
  // festgelegte Teile bleiben, wie sie sind
  assert.ok(teileVon(register.ausdrucke.find((x) => x.id === 'bautagebuch.tagesbericht')!).some((t) => t.titel === 'Fotos'));
  const bsp = register.ausdrucke.find((x) => x.id === 'ava.besprechung')!, blanko = register.ausdrucke.find((x) => x.id === 'ava.besprechung_blanko')!;
  assert.deepEqual(bsp.fassungen, blanko.fassungen); assert.deepEqual(bsp.fassungen!.map((f) => f.ausdruck), ['ava.besprechung', 'ava.besprechung_blanko']);
});

test('Fenster- & Türliste: gleiche Ausführung = eine Position, Systembeschreibung je Gruppe, Abgleich mit dem LV', async () => {
  const t = { ...(await import('../src/module/ava/tueren')), ...(await import('../src/module/ava/lvplan')) };
  const tuer = (id: string, w: Record<string, unknown>) => ({ id, werte: { liste: 'L', ...w } as Werte });
  const T = [
    tuer('1', { nr: 'T01', raumname: 'Bad', art: 'Innentür', din: 'DIN L', b: 885, h: 2135, zarge: 'Stahl-Umfassungszarge', blatt: 'Röhrenspan', ausstattung: 'licht,stopper' }),
    tuer('2', { nr: 'T02', raumname: 'Flur', art: 'Innentür', din: 'DIN L', b: 885, h: 2135, zarge: 'Stahl-Umfassungszarge', blatt: 'Röhrenspan', ausstattung: 'stopper,licht' }),
    tuer('3', { nr: 'T03', raumname: 'Küche', art: 'Innentür', din: 'DIN R', b: 885, h: 2135, zarge: 'Stahl-Umfassungszarge', blatt: 'Röhrenspan', ausstattung: 'licht,stopper' }),
    tuer('4', { nr: 'F01', art: 'Fenster', b: 1.26, h: 1.38, anzahl: 2 }),
  ];
  const plan = t.tuerenInsLv(T, 'L');
  assert.deepEqual(plan.map((z) => [z.art, z.kurztext, z.menge]), [
    ['titel', 'Fenster', null], ['hinweis', 'Systembeschreibung Fenster', null], ['normal', 'Fenster gemäß vorangegangener Systembeschreibung', 2],
    ['titel', 'Innentüren', null], ['hinweis', 'Systembeschreibung Innentüren', null],
    ['normal', 'Innentür gemäß vorangegangener Systembeschreibung', 2], ['normal', 'Innentür gemäß vorangegangener Systembeschreibung', 1],
    ['normal', 'Türstopper', 3]], 'Zubehör der Türen ist eine eigene Position (Türbauer, 08.12.2026)');
  assert.ok(!/Türstopper/.test(plan.filter((z) => z.kurztext.startsWith('Innentür')).map((z) => z.langtext).join()) && !/Türstopper/.test(plan.find((z) => z.kurztext === 'Systembeschreibung Innentüren')!.langtext), 'Zubehör steht nicht mehr im Text der Tür');
  const innen = plan.filter((z) => z.art === 'normal' && z.herkunft.includes('1'))[0]!;
  assert.match(innen.langtext, /Einbauposition: T01, T02\nRaum: Bad, Flur\nTyp: Innentür\nMaße \(bxh\): 0,885x2,135/);
  assert.match(innen.langtext, /Lichtausschnitt: ja/);
  assert.match(plan.find((z) => z.kurztext === 'Systembeschreibung Innentüren')!.langtext, /Zarge: Stahl-Umfassungszarge\nTürblatt: Röhrenspan/, 'Gemeinsames steht in der Systembeschreibung');
  assert.equal(t.tuerenInsLv(T, 'L', false).filter((z) => z.art === 'normal' && !z.schluessel.includes('|zub|')).length, 2, 'links/rechts nicht getrennt');
  // Abgleich: LV hat den alten Stand
  const lv = plan.map((z, i) => ({ id: `p${i}`, werte: { quelle: z.schluessel, art: z.art, kurztext: z.kurztext, langtext: z.langtext, menge: z.menge } as Werte }));
  const neu = t.tuerenInsLv([...T.slice(0, 2), T[3]!, tuer('5', { nr: 'T05', art: 'Innentür', din: 'DIN L', b: 885, h: 2135, zarge: 'Stahl-Umfassungszarge', blatt: 'Röhrenspan', ausstattung: 'licht,stopper' })], 'L');
  const a = t.abgleichen(neu, lv, 'L');
  assert.equal(a.neu.length, 0);
  assert.deepEqual(a.null, ['p6'], 'die DIN-R-Tür ist weg: Menge 0');
  assert.ok(a.aendern.some((x) => x.id === 'p5' && x.werte.menge === 3), 'T05 dazu: Menge 3');
});

test('Gebäudemodell → LV: Titel je KG, Aufbau als Hinweis, je Schicht eine Position; Teilabgleich je LV', async () => {
  const m = await import('../src/module/ava/modellplan');
  const l = await import('../src/module/ava/lvplan');
  const z = (id: string, w: Record<string, unknown>) => ({ id, werte: w as Werte });
  const kgs = { k330: z('k330', { nummer: '330', name: 'Außenwände' }), k350: z('k350', { nummer: '350', name: 'Decken' }) };
  const aufbauten = { aw: z('aw', { name: 'AW 01 Kalksandstein WDVS' }), de: z('de', { name: 'Decke Stahlbeton' }) };
  const S = [z('s2', { aufbau: 'aw', material: 'WDVS Mineralwolle', dicke: 16, reihe: 2 }), z('s1', { aufbau: 'aw', material: 'Kalksandstein', dicke: 17.5, reihe: 1 }), z('s3', { aufbau: 'de', material: 'Stahlbeton C25/30', dicke: 20, reihe: 1 })];
  const B = [z('b1', { name: 'Wand Nord', kostengruppe: 'k330', aufbau: 'aw', menge: 40.5, einheit: 'm2' }), z('b2', { name: 'Wand Süd', kostengruppe: 'k330', aufbau: 'aw', menge: 38, einheit: 'm2' }),
    z('b3', { name: 'Decke EG', kostengruppe: 'k350', aufbau: 'de', menge: 120, einheit: 'm2' }), z('b4', { name: 'Innenwand', kostengruppe: 'k340' }), z('b5', { name: 'Fenster 1', art: 'fenster', aufbau: 'aw', menge: 1 })];
  const plan = m.bauteileInsLv(B, aufbauten, S, kgs);
  assert.deepEqual(plan.map((x) => [x.art, x.kurztext, x.menge, x.einheit]), [
    ['titel', '330 Außenwände', null, ''], ['hinweis', 'Aufbau AW 01 Kalksandstein WDVS', null, ''],
    ['normal', 'Kalksandstein, d = 17,5 cm', 78.5, 'm²'], ['normal', 'WDVS Mineralwolle, d = 16 cm', 78.5, 'm²'],
    ['titel', '350 Decken', null, ''], ['hinweis', 'Aufbau Decke Stahlbeton', null, ''], ['normal', 'Stahlbeton C25/30, d = 20 cm', 120, 'm²']]);
  assert.match(plan[1]!.langtext, /1\. Kalksandstein, d = 17,5 cm\n2\. WDVS Mineralwolle, d = 16 cm\nGesamtdicke 33,5 cm/);
  // die Herkunft (Bauteile) steht nicht im Langtext – den lesen die Bieter:innen als Leistung; der Quellverweis zeigt sie (21.12.2026)
  assert.match(plan[2]!.langtext, /Schicht 1 von 2\.$/);
  assert.deepEqual(m.ohneAufbau(B).map((b) => b.id), ['b4'], 'ohne Aufbau, Fenster gehen über die Türliste');
  // Rohbau-LV übernimmt nur das Mauerwerk: Titel und Hinweis kommen mit, Dämmung und Decke nicht
  const mw = plan.find((x) => x.kurztext.startsWith('Kalksandstein'))!.schluessel;
  const teil = l.teilplan(plan, [], m.MODELL, new Set([mw]));
  assert.deepEqual(teil.map((x) => x.kurztext), ['330 Außenwände', 'Aufbau AW 01 Kalksandstein WDVS', 'Kalksandstein, d = 17,5 cm']);
  const lv = teil.map((x, i) => ({ id: `p${i}`, werte: { quelle: x.schluessel, art: x.art, kurztext: x.kurztext, langtext: x.langtext, menge: x.menge } as Werte }));
  // Wand Süd wird größer: nur die übernommene Position ändert sich, nichts Neues kommt ungefragt dazu
  const plan2 = m.bauteileInsLv([{ ...B[0]! }, z('b2', { ...B[1]!.werte, menge: 40 }), B[2]!], aufbauten, S, kgs);
  const a = l.abgleichen(l.teilplan(plan2, lv, m.MODELL), lv, m.MODELL);
  assert.deepEqual([a.neu.length, a.aendern.map((x) => [x.id, x.werte.menge]), a.null], [0, [['p2', 80.5]], []]);
  // Aufbau weg: die Position bekommt Menge 0
  const a2 = l.abgleichen(l.teilplan(m.bauteileInsLv([B[2]!], aufbauten, S, kgs), lv, m.MODELL), lv, m.MODELL);
  assert.deepEqual(a2.null, ['p2']);
  // Aufbau ohne Schichten (vom Assistenten geschätzt): eine Position für den Aufbau, kein Hinweis
  assert.deepEqual(m.bauteileInsLv([B[2]!], aufbauten, [], kgs).map((x) => [x.art, x.kurztext, x.menge]), [['titel', '350 Decken', null], ['normal', 'Decke Stahlbeton', 120]]);
});

test('LV aus der Kostenermittlung: Gliederung je Leistung oder je Aufbau, eine Ebene oder mit Titeln (wie bisher)', async () => {
  const m = await import('../src/module/ava/modellplan');
  const z = (id: string, w: Record<string, unknown>) => ({ id, werte: w as Werte });
  const kgs = { k330: z('k330', { nummer: '330', name: 'Außenwände' }), k350: z('k350', { nummer: '350', name: 'Decken' }) };
  const aufbauten = { aw: z('aw', { name: 'AW Beton' }), de: z('de', { name: 'Decke Beton' }) };
  const pos = { B1: { kurz: 'Beton C25/30', einheit: 'm3', bereich: '013 Betonarbeiten', gruppe: 'Beton' }, S1: { kurz: 'Schalung', einheit: 'm2', bereich: '013 Betonarbeiten', gruppe: 'Schalung' },
    D1: { kurz: 'Dämmung', einheit: 'm2', bereich: '039 Trockenbau', gruppe: 'Dämmung' } };
  const S = [z('s1', { aufbau: 'aw', material: 'Beton', dicke: 20, reihe: 1, teile: JSON.stringify([['B1', 0.2], ['S1', 2]]) }), z('s2', { aufbau: 'aw', material: 'Dämmung', dicke: 10, reihe: 2, teile: JSON.stringify([['D1', 1]]) }),
    z('s3', { aufbau: 'de', material: 'Beton', dicke: 20, reihe: 1, teile: JSON.stringify([['B1', 0.2]]) })];
  const B = [z('b1', { name: 'Wand', kostengruppe: 'k330', aufbau: 'aw', menge: 100, einheit: 'm2' }), z('b2', { name: 'Decke', kostengruppe: 'k350', aufbau: 'de', menge: 50, einheit: 'm2' })];
  const ab = m.bauteileInsLv(B, aufbauten, S, kgs, pos);
  assert.deepEqual(ab.map((x) => x.art), ['titel', 'hinweis', 'normal', 'normal', 'normal', 'titel', 'hinweis', 'normal'], 'ab Werk: je Aufbau wie bisher');
  // je Leistung, Titel nach Leistungsbereich: Beton aus Wand und Decke wird eine Position (20 + 10 m³)
  const lb = m.bauteileInsLv(B, aufbauten, S, kgs, pos, undefined, { bloecke: 'leistung', ebenen: 'gliederung', titel: 'lb' });
  assert.deepEqual(lb.map((x) => [x.art, x.kurztext, x.menge]), [
    ['titel', '013 Betonarbeiten', null], ['titel', 'Beton', null], ['normal', 'Beton C25/30', 30], ['titel', 'Schalung', null], ['normal', 'Schalung', 200],
    ['titel', '039 Trockenbau', null], ['titel', 'Dämmung', null], ['normal', 'Dämmung', 100]]);
  assert.doesNotMatch(lb[2]!.langtext, /aus:|Bauteile:/, 'keine Herkunft im Langtext');
  assert.deepEqual(lb[2]!.herkunft, ['b1', 'b2']);
  // Quellverweis: je Aufbau Name und Bauteilmenge (die Fläche, aus der die Position ihre Menge rechnet)
  assert.deepEqual(m.herkunftImModell(lb[2]!.herkunft, (id) => B.find((b) => b.id === id), aufbauten).map((x) => `${x.name} (${x.menge} ${x.einheit})`), ['AW Beton (100 m²)', 'Decke Beton (50 m²)']);
  assert.ok(lb[1]!.schluessel.startsWith(`${lb[0]!.schluessel}|`), 'Untertitel unter dem Titel (Schlüssel)');
  // eine Ebene: keine Titel, je Block ein Hinweis als Überschrift (bei mehreren Titeln mit dem Titel davor)
  const eine = m.bauteileInsLv(B, aufbauten, S, kgs, pos, undefined, { bloecke: 'leistung', ebenen: 'eine', titel: 'lb' });
  assert.deepEqual(eine.filter((x) => x.art !== 'normal').map((x) => [x.art, x.kurztext]), [['hinweis', '013 Betonarbeiten – Beton'], ['hinweis', '013 Betonarbeiten – Schalung'], ['hinweis', '039 Trockenbau – Dämmung']]);
  // je Aufbau in einer Ebene: nur die Hinweise der Aufbauten
  assert.deepEqual(m.bauteileInsLv(B, aufbauten, S, kgs, pos, undefined, { bloecke: 'aufbau', ebenen: 'eine', titel: 'kg' }).filter((x) => x.art !== 'normal').map((x) => x.art), ['hinweis', 'hinweis']);
});

test('Bauteil-Baukasten: Vorlage → Aufbau, Preis aus den Positionen, LV-Positionen je Position mit Faktor', async () => {
  const k = await import('../src/module/gebaeudemodell/baukasten');
  const m = await import('../src/module/ava/modellplan');
  const z = (id: string, w: Record<string, unknown>) => ({ id, werte: w as Werte });
  const d = k.vorlageLesen(JSON.stringify({ fest: [['012.01', 0.36]], schichten: [
    { name: 'Tragschicht', optionen: [{ k: 'KS 17,5', t: 'Kalksandstein 17,5 cm', teile: [['012.02', 1]], std: true }, { k: 'KS 24', t: 'Kalksandstein 24 cm', teile: [['012.03', 1]] }] },
    { name: 'Innenseite', optionen: [{ k: '', t: 'ohne Innenbekleidung', teile: [] }, { k: 'Gipsputz', t: 'Gipsputz 10 mm', teile: [['023.02', 1], ['034.02', 1]], std: true }] }] }));
  assert.deepEqual(k.standardWahl(d), [0, 1], 'je Schicht die erste übliche Option');
  assert.deepEqual(k.alleCodes(d).sort(), ['012.01', '012.02', '012.03', '023.02', '034.02']);
  const P: Record<string, Werte> = { '012.01': { ep_von: 10, ep_mittel: 20, ep_bis: 30, kurz: 'Kimmschicht', einheit: 'm' }, '012.02': { ep_von: 50, ep_mittel: 60, ep_bis: 80, kurz: 'KS-Mauerwerk 17,5', einheit: 'm²', grundtext: 'Mauerwerk aus KS', langtext: 'd = 17,5 cm' },
    '023.02': { ep_von: 15, ep_mittel: 20, ep_bis: 25, kurz: 'Gipsputz', einheit: 'm²' } };
  const p = k.preisVon(k.teileDerWahl(d, [0, 1]), P);
  assert.deepEqual([p.von, p.mittel, p.bis, p.fehlt], [10 * 0.36 + 50 + 15, 20 * 0.36 + 60 + 20, 30 * 0.36 + 80 + 25, ['034.02']], 'Σ Faktor × EP, fehlende Position gemeldet');
  const { aufbau, schichten } = k.ausVorlage({ code: '331.01', einheit: 'm²' }, d, [1, 0]);
  assert.deepEqual(aufbau, { vorlage: '331.01', einheit: 'm2', teile: '[["012.01",0.36]]' });
  assert.deepEqual(schichten, [{ material: 'Tragschicht: Kalksandstein 24 cm', teile: '[["012.03",1]]', dicke: 24, reihe: 1 }], '„ohne“ wird keine Schicht; die Dicke aus dem Text (21.12.2026), ohne Baustoff-Katalog kein Baustoff');
  // LV: je Position eine Zeile, Menge = Bauteilmenge × Faktor; die immer enthaltenen dahinter
  const A = { aw: z('aw', { name: 'AW 01', ...k.ausVorlage({ code: '331.01', einheit: 'm²' }, d, [0, 1]).aufbau }) };
  const S = k.ausVorlage({ code: '331.01', einheit: 'm²' }, d, [0, 1]).schichten.map((w, i) => z(`s${i}`, { ...w, aufbau: 'aw' }));
  const B = [z('b1', { name: 'Wand Nord', kostengruppe: 'k', aufbau: 'aw', menge: 40, einheit: 'm2' })];
  assert.deepEqual(m.modellCodes(B, A, S).sort(), ['012.01', '012.02', '023.02', '034.02']);
  const plan = m.bauteileInsLv(B, A, S, { k: z('k', { nummer: '330', name: 'Außenwände' }) }, P);
  assert.deepEqual(plan.filter((x) => x.art === 'normal').map((x) => [x.kurztext, x.menge, x.einheit]), [
    ['KS-Mauerwerk 17,5', 40, 'm²'], ['Gipsputz', 40, 'm²'], ['Position 034.02', 40, 'm²'], ['Kimmschicht', 14.4, 'm']]);
  assert.match(plan.find((x) => x.kurztext === 'KS-Mauerwerk 17,5')!.langtext, /^Mauerwerk aus KS\nd = 17,5 cm\n\nGemäß vorangegangenem Aufbau „AW 01“/);
  const pr = k.aufbauPreis(A.aw, S, P)!;
  assert.equal(Math.round(pr.mittel * 100) / 100, 87.2);
});

test('Eigene Preise: Auftrag und Median der Angebote aus den Vergaben, von Hand notierte, 5 Jahre, Ausreißer', async () => {
  const e = await import('../src/module/kataloge/erfahrung');
  const z = (id: string, w: Record<string, unknown>) => ({ id, werte: w as Werte });
  const positionen = [z('p1', { lv: 'L', projekt: 'P', katalog: '012.02', menge: 100 }), z('p2', { lv: 'L', projekt: 'P', katalog: '', menge: 5 }), z('p3', { lv: 'M', projekt: 'P', katalog: '012.02', menge: 10 })];
  const angebote = [z('a1', { lv: 'L', bieter: 'K1', beauftragt: true, nachlass: 10, auftragsdatum: '2026-05-01' }), z('a2', { lv: 'L', bieter: 'K2' }), z('a3', { lv: 'L', bieter: 'K3', ausgeschlossen: true }),
    z('b1', { lv: 'M', bieter: 'K1' })];   // LV M ist nicht vergeben
  const preise = [z('x1', { angebot: 'a1', position: 'p1', ep: 60 }), z('x2', { angebot: 'a2', position: 'p1', ep: 70 }), z('x3', { angebot: 'a3', position: 'p1', ep: 10 }), z('x4', { angebot: 'b1', position: 'p3', ep: 50 })];
  const hand = [z('h1', { code: '012.02', ep: 58, datum: '2025-03-01' }), z('h2', { code: '012.02', ep: 40, datum: '2019-01-01' })];
  const m = e.erfahrungspreise({ positionen, angebote, preise, lvs: { L: z('L', { nummer: '03', name: 'Rohbau' }) }, hand }, '2026-11-30', () => 60);
  assert.deepEqual(m.get('012.02')!.map((x) => [x.art, x.ep, x.datum]), [['auftrag', 54, '2026-05-01'], ['median', 62, '2026-05-01'], ['hand', 58, '2025-03-01'], ['angebot', 50, '']],
    'Auftrag mit 10 % Nachlass, Median von 54 und 70 (ausgeschlossenes Angebot zählt nicht), nicht vergebenes LV als angebotener Preis (09.12.2026), älter als 5 Jahre nicht');
  assert.equal(m.get('012.02')![0]!.notiz, 'Auftrag · LV 03 Rohbau');
  assert.equal(e.eigenerMedian(m.get('012.02')!), 56);
  const r = e.erfahrungspreise({ positionen, angebote, preise, lvs: {}, hand: [] }, '2026-11-30', () => 15);
  assert.equal(r.has('012.02'), false, 'mehr als 3-fach über dem Katalogpreis: Ausreißer');
  assert.equal(e.erfahrungspreise({ positionen, angebote, preise, lvs: {}, hand }, '2026-11-30', () => null, '999').size, 0, 'nur eine Nr.');
  // Baupreisindex (Entscheidung 09.12.2026): ältere Preise auf heute hochgerechnet, der von damals bleibt dabei
  { const index = [{ jahr: 2025, quartal: 'I', wohn: 132.6, buero: 0, gewerbe: 0 }, { jahr: 2026, quartal: 'II', wohn: 140.3, buero: 0, gewerbe: 0 }, { jahr: 2026, quartal: 'III', wohn: 141.7, buero: 0, gewerbe: 0 }];
    const hi = e.erfahrungspreise({ positionen, angebote, preise, lvs: {}, hand }, '2026-11-30', () => 60, undefined, undefined, index).get('012.02')!;
    const h = hi.find((x) => x.art === 'hand')!; assert.equal(h.ep, Math.round(58 * 141.7 / 132.6 * 100) / 100); assert.equal(h.damals!.ep, 58); assert.match(h.damals!.text, /132,6 → 141,7 \(III\/2026\)/);
    const au = hi.find((x) => x.art === 'auftrag')!; assert.equal(au.ep, Math.round(54 * 141.7 / 140.3 * 100) / 100, 'Mai 2026: Quartal II');
    assert.equal(hi.find((x) => x.art === 'angebot')!.damals, undefined, 'ohne Datum: wie er war'); }
  // ähnliche Positionen ohne Katalognummer (09.12.2026): gleicher Kurztext bis auf Kleinigkeiten, gleiche Einheit – unsicher, mit der Position genannt
  const frei = [z('f1', { lv: 'L', projekt: 'P', oz: '02.0030', kurztext: 'Kalksandstein-Mauerwerk 17,5 cm, Innenwand', einheit: 'm²', menge: 80 }), z('f2', { lv: 'L', projekt: 'P', oz: '02.0040', kurztext: 'Estrich schwimmend 5 cm', einheit: 'm²' }),
    z('f3', { lv: 'L', projekt: 'P', oz: '02.0050', kurztext: 'Kalksandstein-Mauerwerk 17,5 cm Innenwand', einheit: 'm³' })];
  const fp = [z('y1', { angebot: 'a1', position: 'f1', ep: 80 }), z('y2', { angebot: 'a1', position: 'f2', ep: 30 }), z('y3', { angebot: 'a1', position: 'f3', ep: 300 })];
  const ae = e.erfahrungspreise({ positionen: frei, angebote, preise: fp, lvs: {}, hand: [] }, '2026-11-30', () => null, '012.99', { kurz: 'Mauerwerk Kalksandstein 17,5 cm Innenwand', einheit: 'm²' }).get('012.99')!;
  assert.deepEqual(ae.map((x) => [x.art, x.ep, x.aehnlich?.oz]), [['auftrag', 72, '02.0030']], 'nur die ähnliche Position mit derselben Einheit – nicht der Estrich, nicht die in m³');
  assert.ok(ae[0]!.aehnlich!.naehe >= e.AEHNLICH_AB); assert.equal(e.eigenerUnsicher(ae), 'aehnlich'); assert.equal(e.eigenerMedian(ae), 72);
  assert.equal(e.eigenerUnsicher(m.get('012.02')!), null, 'mit Auftrag und notiertem Preis: sicher');
  assert.equal(e.erfahrungspreise({ positionen: frei, angebote, preise: fp, lvs: {}, hand: [] }, '2026-11-30', () => null, '012.99').size, 0, 'ohne die Angabe „ähnlich zu“: nur Katalognummern');
});

test('Kataloge einlesen: GAEB X84 und LV → Katalog mit Leistungsbereich und Gruppe, gleiche Nr. getrennt, Preisstand aus dem Namen', async () => {
  const g = await import('../src/module/ava/gaeb');
  const k = await import('../src/module/kataloge/importieren');
  const posten = [{ oz: '01', art: 'titel' as const, kurztext: 'Mauerarbeiten', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '01.01', art: 'titel' as const, kurztext: 'Wände', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '01.01.0010', art: 'normal' as const, kurztext: 'KS 17,5', langtext: 'Kalksandstein\nd = 17,5 cm', menge: 10, einheit: 'm2', ep: null },
    { oz: '', art: 'hinweis' as const, kurztext: 'Hinweis', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '02', art: 'titel' as const, kurztext: 'Putz', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '02.0010', art: 'normal' as const, kurztext: 'Innenputz', langtext: '', menge: 5, einheit: 'qm', ep: null }];
  const x84 = g.gaebLesen(g.gaebSchreiben({ projekt: 'A', name: 'Rohbau', nummer: '1' }, posten, '84', (oz) => ({ '01.01.0010': 62.5, '02.0010': 21 } as Record<string, number>)[oz] ?? null));
  const e = k.katalogEintraege('sirAdos 2019', k.ausGaeb(x84.posten), '2019-07');
  assert.deepEqual(e.map((x) => [x.schluessel, x.werte.bereich, x.werte.gruppe, x.werte.kurz, x.werte.einheit, x.werte.ep_mittel]), [
    ['sirAdos 2019:01.01.0010', '01 Mauerarbeiten', '01.01 Wände', 'KS 17,5', 'm²', 62.5], ['sirAdos 2019:02.0010', '02 Putz', '', 'Innenputz', 'm²', 21]]);
  assert.equal(e[0]!.werte.langtext, 'Kalksandstein\nd = 17,5 cm'); assert.equal(e[0]!.werte.kennung, 'sirAdos 2019:01.01.0010'); assert.equal(e[0]!.werte.preisstand, '2019-07');
  assert.deepEqual(k.katalogEintraege('X', [{ art: 'position', ebene: 0, oz: '1', kurz: 'a' }, { art: 'position', ebene: 0, oz: '1', kurz: 'b' }]).map((x) => x.werte.code), ['1', "1'"]);
  assert.equal(k.standAusName('sirAdos_Positionen_07-19.ava'), '2019-07'); assert.equal(k.standAusName('Rohbau.x83'), '');
  const lv = k.ausLv([{ ebene: 0, titel: true, oz: '01', werte: { kurztext: 'Erdarbeiten', art: 'titel' } }, { ebene: 1, titel: false, oz: '01.0010', werte: { kurztext: 'Aushub', art: 'normal', einheit: 'm³', ep: 18 } },
    { ebene: 1, titel: false, oz: '01.0020', werte: { kurztext: 'Text', art: 'hinweis' } }]);
  assert.deepEqual(k.katalogEintraege('LV', lv).map((x) => [x.werte.bereich, x.werte.kurz, x.werte.ep_mittel]), [['01 Erdarbeiten', 'Aushub', 18]]);
});

test('Umrechnung von Katalogpreisen: Baupreisindex zum Preisstand → heute, Regionalfaktor', async () => {
  const u = await import('../src/module/kataloge/umrechnung');
  const r = [{ jahr: 2019, quartal: '', wohn: 90.2, buero: 0, gewerbe: 0 }, { jahr: 2025, quartal: 'IV', wohn: 135, buero: 0, gewerbe: 0 }, { jahr: 2026, quartal: 'I', wohn: 137, buero: 0, gewerbe: 0 },
    { jahr: 2026, quartal: 'III', wohn: 141.7, buero: 0, gewerbe: 0 }];
  assert.equal(u.indexZu(r, '2026-11')!.quartal, 'III', 'Quartal IV fehlt noch: das letzte davor');
  assert.equal(u.indexZu(r, '2026-02')!.quartal, 'I');
  assert.equal(u.indexZu(r, '2019-07')!.wohn, 90.2, 'ohne Quartalswerte: Jahresdurchschnitt');
  assert.equal(u.indexZu(r, ''), null);
  const a = u.umrechnung(r, '2019-07', 0.95, 'Ruhrgebiet');
  assert.equal(Math.round(a.faktor * 1000) / 1000, Math.round(141.7 / 90.2 * 0.95 * 1000) / 1000);
  assert.match(a.text, /Baupreisindex 90,2 → 141,7 \(III\/2026\) · Regionalfaktor 0,95 Ruhrgebiet/);
  assert.deepEqual(u.umrechnung(r, '2026-11'), { faktor: 1, text: '' }, 'Katalog auf dem neuesten Stand, kein Regionalfaktor');
  assert.equal(u.umrechnen(100, a), Math.round(100 * a.faktor * 100) / 100);
  assert.equal(u.umrechnen('', a), null);
});

test('Allplan-Katalog aus dem Baukasten: Standardelemente wie bisher, Textformat, Code am Material', async () => {
  const a = await import('../src/module/kataloge/allplan');
  const v = { code: '331.02', kg: '331', name: 'Außenwand Mauerwerk', einheit: 'm²', lang: 'Wand', bezug: 'Wandfläche', aufbau: JSON.stringify({ fest: [], schichten: [
    { name: 'Tragschicht', optionen: [{ k: 'KS 17,5', t: 'KS', teile: [['p1', 1]], std: true }, { k: 'Hlz 36,5', t: 'Hlz', teile: [['p2', 1]], std: true }, { k: 'Beton', t: 'B', teile: [['p3', 1]] }] },
    { name: 'Innen', optionen: [{ k: 'Gipsputz', t: 'G', teile: [['p4', 1]] }, { k: '', t: 'ohne', teile: [] }] }] }) };
  const P = { p1: { ep_mittel: 60, kurz: 'KS-Mauerwerk', einheit: 'm²' }, p2: { ep_mittel: 0, kurz: 'Hlz', einheit: 'm²' }, p4: { ep_mittel: 20, kurz: 'Gipsputz – Q2', einheit: 'm²' } };
  assert.deepEqual(a.kombis((await import('../src/module/gebaeudemodell/baukasten')).vorlageLesen(v.aufbau)), [[0, 0], [0, 1], [1, 0], [1, 1]], 'nur übliche Tragschichten, Innen alle');
  const el = a.standardelemente([v], P);
  assert.deepEqual(el.map((e) => [e.code, e.bez]), [['331.02.001', 'Außenwand Mauerwerk, KS 17,5, Gipsputz'], ['331.02.002', 'Außenwand Mauerwerk, KS 17,5'], ['331.02.003', 'Außenwand Mauerwerk, Hlz 36,5, Gipsputz']],
    'Hlz ohne Preis und ohne Putz fällt weg – die Nummern bleiben');
  assert.deepEqual(a.codeAusText('331.02.003 Hlz 36,5'), { vorlage: '331.02', nr: 3 }); assert.equal(a.codeAusText('Mauerwerk 331.02'), null);
  assert.deepEqual([...a.cp1252('Maß – 2²')], [77, 97, 223, 32, 45, 32, 50, 50]);
  const z = a.allplanZip(el, P, { 331: 'Tragende Außenwände' });
  const datei = (n: string) => new TextDecoder('windows-1252').decode(z.dateien.find((d) => d[0] === n)![1]);
  assert.equal(z.anzahl, 3);
  assert.deepEqual(datei('kukat1/KUKAT1.KAT').split('\r\n').slice(0, 4).map((x) => x.trimEnd()), ['*', 'REFNAM            KURZT', '', 'k331              331 Tragende Außenwände']);
  assert.equal(datei('kukat1/k33102.kat').split('\r\n')[3]!.trimEnd(), '331.02.001        331.02.001 KS 17,5, Gipsputz');
  assert.match(datei('kukat1/k33102.ktx'), /\r\n {18}1 m2 Gipsputz - Q2\r\n/);
  assert.ok(z.dateien.some((d) => d[0] === 'LIESMICH.txt'));
});

test('Schichtmaterialien: Familien aus dem Baukasten, alter Schlüssel S-…, Option nach Dicke, Allplan-Ebene k000', async () => {
  const sc = await import('../src/module/kataloge/schichten');
  const a = await import('../src/module/kataloge/allplan');
  const v = { code: '331.02', kg: '331', name: 'Außenwand Mauerwerk', einheit: 'm²', aufbau: JSON.stringify({ fest: [], schichten: [
    { name: 'Tragschicht', optionen: [{ k: 'KS 17,5', t: 'KS', teile: [['p1', 1]], std: true }, { k: 'KS 24', t: 'KS', teile: [['p5', 1]] }, { k: 'Hlz 36,5', t: 'Hlz', teile: [['p2', 1]], std: true }] },
    { name: 'Innen', optionen: [{ k: 'Gipsputz', t: 'G', teile: [['p4', 1]] }, { k: '', t: 'ohne', teile: [] }] }] }) };
  const P = { p1: { ep_mittel: 60, kurz: 'KS 17,5', einheit: 'm²' }, p5: { ep_mittel: 70, kurz: 'KS 24', einheit: 'm²' }, p2: { ep_mittel: 80, kurz: 'Hlz', einheit: 'm²' }, p4: { ep_mittel: 20, kurz: 'Gipsputz', einheit: 'm²' } };
  const F = sc.schichtFamilien([v as Werte], P);
  const ks = sc.familieZu('Mauerwerk KS', F)!;
  assert.equal(ks.schluessel, 'Mauerwerk KS');
  assert.equal(sc.familieZu('S-KS', F), ks, 'alter Schlüssel aus Allplan-Vorlagen');
  assert.equal(sc.familieZu('Beton', F), null);
  assert.deepEqual(sc.dickenVon(ks), [17.5, 24]);
  assert.deepEqual(sc.optionFuer(ks, 25, '331').teile, [['p5', 1]], 'nächste Dicke');
  assert.deepEqual(sc.optionFuer(ks, 15, '331').teile, [['p1', 1]]);
  const z = a.allplanZip(a.standardelemente([v as Werte], P), P, { 331: 'Tragende Außenwände' }, F);
  const datei = (n: string) => new TextDecoder('windows-1252').decode(z.dateien.find((d) => d[0] === n)![1]);
  assert.match(datei('kukat1/KUKAT1.KAT'), /k000 +Schichtmaterialien/);
  assert.match(datei('kukat1/k000.kat'), /k00001 +Mauerwerk/);
  assert.match(datei('kukat1/k00001.kat'), /Mauerwerk KS +KS 17,5/);
});

test('Projektordner nach der Projektvorlage (wie bisher): Kürzel ersetzt, Platzhalter weg, Pfad mit Unterprojekten, Einsortieren', async () => {
  const o = await import('../src/module/projekte/projektordner');
  const baum = [{ pfad: 'A000 1. Planung', ordner: true }, { pfad: 'A000 1. Planung/A000 Adressdatei.xlsx', ordner: false },
    { pfad: 'A000 1. Planung/A000 Gewerk 1', ordner: true }, { pfad: 'A000 1. Planung/A000 Gewerk 1/x.txt', ordner: false },
    { pfad: 'A000 4. Durchführung', ordner: true }, { pfad: 'A000 4. Durchführung/A000 Rechnungsprüfung', ordner: true },
    { pfad: 'A000 Fotos', ordner: true }, { pfad: 'A000 Fotos/Thumbs.db', ordner: false }];
  assert.equal(o.vorlagenKuerzel(['A000 1. Planung', 'A000 Fotos', 'Sonstiges']), 'A000');
  assert.deepEqual(o.vorlagePlan(baum, 'A483'), {
    ordner: ['A483 1. Planung', 'A483 4. Durchführung', 'A483 Fotos', 'A483 4. Durchführung/A483 Rechnungsprüfung'],
    kopien: [['A000 1. Planung/A000 Adressdatei.xlsx', 'A483 1. Planung/A483 Adressdatei.xlsx']] }, 'Gewerk-Platzhalter samt Inhalt und Thumbs.db fallen weg');
  // 08.12.2026: ohne Projektnummer kommt das Kürzel aus dem Ordnernamen (bis zum ersten Leerzeichen); ohne Kürzel fällt das der Vorlage weg
  assert.equal(o.kuerzelVorschlag('', 'A780 Testprojekt'), 'A780');
  assert.equal(o.kuerzelVorschlag('', '2026-014 Haus Meier'), '2026-014');
  assert.equal(o.kuerzelVorschlag('', 'Testprojekt Meier'), '', 'erstes Wort ohne Ziffer ist kein Kürzel');
  assert.equal(o.kuerzelVorschlag('', '1. Bauabschnitt'), '');
  assert.equal(o.kuerzelVorschlag('A483', 'Wohnhaus 12 Süd'), 'A483', 'die Projektnummer geht vor');
  assert.deepEqual(o.vorlagePlan(baum, '2026-014').ordner.slice(0, 2), ['2026-014 1. Planung', '2026-014 4. Durchführung']);
  assert.deepEqual(o.vorlagePlan(baum, ''), { ordner: ['1. Planung', '4. Durchführung', 'Fotos', '4. Durchführung/Rechnungsprüfung'],
    kopien: [['A000 1. Planung/A000 Adressdatei.xlsx', '1. Planung/Adressdatei.xlsx']] }, 'nie bleibt „A000“ stehen');
  assert.equal(o.vorlagenKuerzel(['000 Planung', '000 Fotos', '1. Sonstiges']), '000', 'Kürzel der Vorlage nur aus Ziffern');
  assert.equal(o.vorlagenKuerzel(['1. Planung', '2. Ausschreibung']), '', 'Zählung ist kein Kürzel');
  assert.equal(o.sollName('A0001 Fotos', 'A000', 'A483'), 'A0001 Fotos', 'anderes Kürzel bleibt');
  // vorhandenen Projektordner angleichen (08.12.2026): was noch „A000 …“ heißt, bekommt das Kürzel des Projekts – tiefste zuerst
  const schief = [{ pfad: 'A000 1. Planung', ordner: true }, { pfad: 'A000 1. Planung/A000 Adressdatei.xlsx', ordner: false }, { pfad: 'A000 1. Planung/Notiz.txt', ordner: false },
    { pfad: 'A000 Fotos', ordner: true }, { pfad: 'A000 Fotos/Thumbs.db', ordner: false }, { pfad: 'Sonstiges', ordner: true }];
  assert.deepEqual(o.namenPlan(schief, 'A780'), { vk: 'A000', umbenennen: [{ pfad: 'A000 1. Planung/A000 Adressdatei.xlsx', name: 'A780 Adressdatei.xlsx' }, { pfad: 'A000 1. Planung', name: 'A780 1. Planung' }, { pfad: 'A000 Fotos', name: 'A780 Fotos' }] });
  assert.deepEqual(o.namenPlan(schief, '').umbenennen.map((x) => x.name), ['Adressdatei.xlsx', '1. Planung', 'Fotos'], 'Projekt ohne Kürzel: das der Vorlage fällt weg');
  assert.deepEqual(o.namenPlan(schief, 'a000').umbenennen, [], 'Kürzel stimmt schon: nichts zu tun');
  assert.deepEqual(o.namenPlan([{ pfad: '1. Planung', ordner: true }, { pfad: '2. Ausschreibung', ordner: true }], 'A780'), { vk: '', umbenennen: [] }, 'Ordner ohne Kürzel bleiben');
  assert.equal(o.vorlageFinden(['A0 Projektvorlage', 'A0 Projektvorlage LEER', 'A483 Neubau']), 'A0 Projektvorlage LEER');
  assert.equal(o.vorlageFinden(['A483 Neubau']), null);
  assert.ok(o.hatKuerzel('A450.1 Kordts Feld', 'A450.1') && !o.hatKuerzel('A450.10 Weg', 'A450.1') && !o.hatKuerzel('A4501', 'A450'));
  const fs: Record<string, string[]> = { '': ['A450 Siedlung', 'A483 Alt'], 'A450 Siedlung': ['A450.1 Kordts Feld'] };
  const ordnerIn = async (p: string) => fs[p] ?? [];
  assert.equal(await o.projektPfad('A450.22', 'A450.22 Neues Haus', ordnerIn), 'A450 Siedlung/A450.22 Neues Haus', 'Unterprojekt im Ordner des Hauptprojekts');
  assert.equal(await o.projektPfad('A450.1', 'A450.1 Kordts', ordnerIn), 'A450 Siedlung/A450.1 Kordts Feld', 'vorhandener Ordner am Kürzel erkannt');
  assert.equal(await o.projektPfad('A490', 'A490 Wohnhaus', ordnerIn), 'A490 Wohnhaus');
  assert.equal(await o.projektPfad('M-001', 'M-001 Musterhaus', ordnerIn), 'M-001 Musterhaus', 'Nummer ohne Kürzel: Ordner heißt wie das Projekt');
  assert.equal((await import('../src/kern/ablageordner')).ordnerName('A490 Haus: Mitte/Süd.'), 'A490 Haus Mitte Süd');
  const ordner = o.vorlagePlan(baum, 'A483').ordner;
  assert.equal(o.einsortieren('Rechnungsprüfung Rohbau.pdf', ordner), 'A483 4. Durchführung/A483 Rechnungsprüfung');
  assert.equal(o.einsortieren('IMG_0001.jpg', ordner), '', 'passt nichts: bleibt liegen');
});

test('Bauportal Office: Discovery, Editor-Adresse, Dateikennung, Fassungen, neue Namen', async () => {
  const o = await import('../src/module/dateien/office');
  const xml = '<wopi-discovery><net-zone><app name="writer"><action default="true" ext="docx" name="edit" urlsrc="http://office:9980/office/browser/abc/cool.html?"/>'
    + '<action ext="pdf" name="view" urlsrc="https://x/office/browser/abc/cool.html?&lt;ui=UI_LLCC&amp;&gt;"/></app></net-zone></wopi-discovery>';
  const d = o.discoveryLesen(xml);
  assert.equal(d.docx?.edit, 'http://office:9980/office/browser/abc/cool.html?');
  assert.equal(o.editorAdresse(d, 'Ordner/Brief.docx', true, 'https://bauportal.example', 'http://app:8000/wopi/files/K'),
    'https://bauportal.example/office/browser/abc/cool.html?WOPISrc=http%3A%2F%2Fapp%3A8000%2Fwopi%2Ffiles%2FK&lang=de&closebutton=1', 'Adresse der Seite statt der internen');
  assert.throws(() => o.editorAdresse(d, 'x.xlsx', true, 'https://h', 'w'), /„\.xlsx“/);
  const k = o.dateiKennung('3f0b8f64-0000-4000-8000-000000000001', 'Planung/Brief ä.docx');
  assert.deepEqual(o.ausDateiKennung(k), { projekt: '3f0b8f64-0000-4000-8000-000000000001', pfad: 'Planung/Brief ä.docx' });
  assert.ok(/^[A-Za-z0-9_-]+$/.test(k), 'für die Adresse geeignet');
  assert.equal(o.ausDateiKennung('kaputt!!'), null);
  assert.deepEqual(o.fassungsZiel('Planung/Brief.docx', 'Matthias K.', new Date(2026, 11, 1, 9, 5, 7)), { ordner: 'Planung/_Fassungen/Brief', name: '2026-12-01 09-05-07 Matthias K.docx' });
  assert.equal(o.fassungsZiel('Brief.docx', 'Anna', new Date(2026, 0, 2, 3, 4, 5), ' vor Zurückholen').name, '2026-01-02 03-04-05 Anna vor Zurückholen.docx');
  assert.equal(o.neuerName('', 'xlsx'), 'Neue Tabelle.xlsx');
  assert.equal(o.neuerName('Kostenplan: Stand 1', 'xlsx'), 'Kostenplan Stand 1.xlsx');
  assert.equal(o.neuerName('Brief.docx', 'docx'), 'Brief.docx');
  assert.ok(o.bearbeitbar('a/Brief.DOCX') && o.bearbeitbar('t.odg') && !o.bearbeitbar('plan.pdf') && !o.bearbeitbar('~$Brief.docx'));
});

test('Startseite als Raster (wie bisher): Vorgabe, Neues bei den Kacheln, verschieben, einreihen, Größe, ausblenden, je Gerät', async () => {
  const r = await import('../src/module/verwaltung/startraster');
  const ids = ['a:adressen', 'a:bautagebuch', 'a:ava', 'a:dateien', 'a:wiki', 'w:zutun', 'w:bauzeit'];
  const L = r.layout(null, ids, 'pc'), von = (M: typeof L, i: string) => { const t = M.find((x) => x.i === i)!; return [t.x, t.y, t.w, t.h]; };
  assert.deepEqual([von(L, 'a:adressen'), von(L, 'a:dateien'), von(L, 'a:wiki')], [[0, 0, 3, 1], [9, 0, 3, 1], [0, 1, 3, 1]], 'vier Kacheln je Zeile');
  assert.deepEqual([von(L, 'w:zutun'), von(L, 'w:bauzeit')], [[0, 2, 6, 9], [6, 1, 6, 4]], '„Zu tun“ links, Widgets rechts – alles rückt nach oben');
  assert.ok(L.every((a) => L.every((b) => a === b || !r.ueberlappt(a, b))), 'nichts überlappt');
  // eine neue App kommt zu den Kacheln, nicht unter die Widgets
  const mit = r.layout(r.zumSpeichern(L, [], true), [...ids, 'a:bauantrag'], 'pc');
  assert.deepEqual(von(mit, 'a:bauantrag'), [3, 1, 3, 1]);
  // verschieben auf eine gleich große Kachel: einreihen – die dazwischen rücken weiter
  const v = r.verschieben(L, 'a:wiki', 0, 0);
  assert.deepEqual([von(v, 'a:wiki'), von(v, 'a:adressen'), von(v, 'a:dateien')], [[0, 0, 3, 1], [3, 0, 3, 1], [0, 1, 3, 1]]);
  // mitten in „Zu tun“ gezogen (Video 05.12.2026): das Widget kommt darunter, „Zu tun“ bleibt stehen; an der oberen Zeile verdrängt es
  const u = r.verschieben(L, 'w:bauzeit', 2, 6);
  assert.deepEqual([von(u, 'w:zutun'), von(u, 'w:bauzeit')], [[0, 2, 6, 9], [2, 11, 6, 4]]);
  const o = r.verschieben(L, 'w:bauzeit', 0, 2);
  assert.deepEqual([von(o, 'w:bauzeit'), von(o, 'w:zutun')], [[0, 2, 6, 4], [0, 6, 6, 9]]);
  // Größe: in den Grenzen der Art; alles andere weicht aus
  const g = r.groesse(L, 'a:adressen', 99, 99);
  assert.deepEqual(von(g, 'a:adressen'), [0, 0, 6, 2]);
  assert.ok(g.every((a) => g.every((b) => a === b || !r.ueberlappt(a, b))));
  assert.deepEqual(von(r.groesse(L, 'w:bauzeit', 1, 1), 'w:bauzeit').slice(2), [3, 2]);
  // ausblenden und zurückholen
  const weg = r.layout({ items: L, weg: ['a:ava'] }, ids, 'pc');
  assert.ok(!weg.some((t) => t.i === 'a:ava') && von(weg, 'a:dateien')[1] === 0);
  assert.ok(r.layout({ items: weg, weg: [] }, ids, 'pc').some((t) => t.i === 'a:ava'), 'zurückgeholt bekommt wieder einen Platz');
  // Handy: „Zu tun“ oben über die ganze Breite; „nur PC“ fehlt am Handy, „nur Handy“ am gesperrten Rechner
  assert.deepEqual(von(r.layout(null, ids, 'handy'), 'w:zutun'), [0, 0, 12, 9]);
  const nur = r.nurAuf(L, 'a:wiki', true, false);
  assert.ok(!r.sichtbar(nur, 'handy', true).some((t) => t.i === 'a:wiki') && r.sichtbar(nur, 'pc', true).some((t) => t.i === 'a:wiki'));
  assert.ok(!r.sichtbar(r.nurAuf(L, 'a:wiki', false, true), 'pc', true).some((t) => t.i === 'a:wiki') && r.sichtbar(r.nurAuf(L, 'a:wiki', false, true), 'pc', false).some((t) => t.i === 'a:wiki'));
  // Größe ⤢: klein → breit → groß; am Handy einreihen nach Reihenfolge
  assert.equal(r.stufeVon(L.find((t) => t.i === 'a:wiki')!, 'pc'), 'k');
  assert.deepEqual(von(r.naechsteStufe(L, 'a:adressen', 'pc'), 'a:adressen').slice(2), [6, 1]);
  assert.deepEqual(r.einreihen(r.layout(null, ids, 'handy'), 'a:wiki', 'a:adressen').slice(0, 3).map((t) => t.i), ['w:zutun', 'a:wiki', 'a:adressen']);
  assert.equal(r.rasterLesen('kaputt'), null);
  assert.deepEqual(r.rasterLesen(JSON.stringify(r.zumSpeichern(L, ['a:x', 'a:x'], false)))!.weg, ['a:x']);
});

test('Startseite: Ordner (Wunsch 05.12.2026) – Vorschlag, hinein/heraus, Raster, speichern', async () => {
  const r = await import('../src/module/verwaltung/startraster');
  const ids = ['a:adressen', 'a:bautagebuch', 'a:dateien', 'a:ava', 'a:wiki', 'w:zutun'];
  const O = r.ordnerVorschlag(ids);
  assert.deepEqual(O.map((o) => [o.titel, o.apps]), [['Projekt', ['a:dateien', 'a:bautagebuch']]], 'nur Ordner mit mindestens zwei vorhandenen Apps');
  assert.deepEqual(r.aufDemRaster(ids, O), ['a:adressen', 'a:ava', 'a:wiki', 'w:zutun', 'o:v1']);
  const O2 = r.inOrdner(O, 'a:wiki', 'v1');
  assert.deepEqual(O2[0]!.apps, ['a:dateien', 'a:bautagebuch', 'a:wiki']);
  assert.deepEqual(r.inOrdner(r.inOrdner(r.inOrdner(O2, 'a:wiki', null), 'a:dateien', null), 'a:bautagebuch', null), [], 'ein leerer Ordner fällt weg');
  const L = r.layout(null, r.aufDemRaster(ids, O), 'pc');
  assert.deepEqual(L.find((t) => t.i === 'o:v1')!.w, 3, 'ein Ordner liegt wie eine App-Kachel');
  assert.deepEqual(r.rasterLesen(JSON.stringify(r.zumSpeichern(L, [], true, O2)))!.ordner, O2);
});

test('Bietertextergänzung: im Langtext, im Ausdruck und in GAEB (TextComplement) hin und zurück', async () => {
  const t = await import('../src/kern/textergaenzung');
  const g = await import('../src/module/ava/gaeb');
  const lang = 'Wärmedämmverbundsystem\nAngeboten: [[Bieter: Fabrikat | Sto Therm Classic]]\nFarbton: [[Bieter: Farbton]]';
  assert.deepEqual(t.ergaenzungen(lang).map((e) => [e.art, e.frage, e.wert]), [['bieter', 'Fabrikat', 'Sto Therm Classic'], ['bieter', 'Farbton', '']]);
  assert.equal(t.ergaenzungBei(lang, lang.indexOf('Farbton]') + 2)?.frage, 'Farbton');
  assert.match(t.zumDrucken(lang), /Fabrikat: \.{20} \(Vorschlag: Sto Therm Classic oder gleichwertig\)/);
  const x = t.gaebText(lang);
  assert.ok(x.includes('<TextComplement Kind="Owner"><ComplCaption><span>Fabrikat: </span></ComplCaption><ComplBody><span>Sto Therm Classic oder gleichwertig</span></ComplBody></TextComplement><TextComplement Kind="Bidder"><ComplCaption><span>Angeboten: </span>'), 'Vorschlag als Feld des Büros, dahinter das Feld der Bieter:in');
  const datei = g.gaebSchreiben({ projekt: 'P', name: 'WDVS', nummer: '1' }, [{ oz: '01', art: 'titel', kurztext: 'Fassade', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '01.0010', art: 'normal', kurztext: 'WDVS', langtext: lang, menge: 100, einheit: 'm2', ep: null }], '83');
  assert.equal(g.gaebLesen(datei).posten[1]!.langtext, lang, 'GAEB hin und zurück: dieselben Felder');
  // Pflichtangabe (08.12.2026): ohne Vorschlag Pflicht; [[Bieter?: …]] freiwillig – im Ausdruck und in GAEB „(freiwillig)“, hin und zurück
  assert.equal(t.bieterFeld('Farbton', '', false), '[[Bieter?: Farbton]]');
  assert.equal(t.bieterFeld('Fabrikat', 'Sto', false), '[[Bieter: Fabrikat | Sto]]', 'mit Vorschlag gibt es kein „freiwillig“');
  const frei = 'Putz\n[[Bieter?: Farbton]] [[Bieter: Typ]]';
  assert.deepEqual(t.ergaenzungen(frei).map((e) => [e.frage, e.pflicht]), [['Farbton', false], ['Typ', true]]);
  assert.deepEqual(t.ergaenzungen(lang).map((e) => e.pflicht), [false, true], 'mit Vorschlag nie Pflicht');
  assert.match(t.zumDrucken(frei), /Farbton \(freiwillig\): \.{20} Typ: \.{20}/);
  assert.ok(t.gaebText(frei).includes('<ComplCaption><span>Farbton (freiwillig): </span></ComplCaption>'));
  const d2 = g.gaebSchreiben({ projekt: 'P', name: 'Putz', nummer: '2' }, [{ oz: '01', art: 'titel', kurztext: 'Putz', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '01.0010', art: 'normal', kurztext: 'Putz', langtext: frei, menge: 1, einheit: 'm2', ep: null }], '83');
  assert.equal(g.gaebLesen(d2).posten[1]!.langtext, frei, 'freiwilliges Feld übersteht GAEB');
});

test('LV: neuer Gliederungspunkt eine Ebene unter der markierten Zeile (wie bisher)', async () => {
  const b = await import('../src/module/ava/lvbaum');
  const z = (oz: string, art = 'normal') => ({ id: oz, werte: { oz, art } as Werte });
  const Z = b.lvZeilen([z('01', 'titel'), z('01.0010'), z('01.0020'), z('01.0030'), z('02', 'titel'), z('02.01', 'titel'), z('02.01.0010')]);
  const oz = (r: ReturnType<typeof b.gliederungEinfuegen>) => { assert.ok(typeof r !== 'string', String(r)); const n = b.nummerieren(r); return r.map((x) => `${x.id}→${n.get(x.id) ?? x.oz}`); };
  // zwei Positionen gewählt: sie kommen in den neuen Punkt hinter der übrigen
  assert.deepEqual(oz(b.gliederungEinfuegen(Z, 'N', '01.0010', ['01.0010', '01.0030'])), ['01→01', '01.0020→01.0010', 'N→01.01', '01.0010→01.01.0010', '01.0030→01.01.0020', '02→02', '02.01→02.01', '02.01.0010→02.01.0010']);
  // Titel mit nur Positionen markiert: sie wandern hinein
  assert.deepEqual(oz(b.gliederungEinfuegen(Z, 'N', '01', [])).slice(0, 3), ['01→01', 'N→01.01', '01.0010→01.01.0010']);
  // Titel mit Untertiteln: als letzter Punkt darin
  assert.deepEqual(oz(b.gliederungEinfuegen(Z, 'N', '02', [])).slice(-1), ['N→02.02']);
  // eine Position markiert: sie kommt in den neuen Punkt
  assert.deepEqual(oz(b.gliederungEinfuegen(Z, 'N', '01.0020', [])).slice(0, 5), ['01→01', '01.0010→01.0010', '01.0030→01.0020', 'N→01.01', '01.0020→01.01.0010']);
  // nichts markiert: oberste Ebene am Ende
  assert.deepEqual(oz(b.gliederungEinfuegen(Z, 'N', null, [])).slice(-1), ['N→03']);
  const tief = b.lvZeilen([z('01', 'titel'), z('01.01', 'titel'), z('01.01.01', 'titel'), z('01.01.01.01', 'titel'), z('01.01.01.01.0010')]);
  assert.equal(typeof b.gliederungEinfuegen(tief, 'N', '01.01.01.01', []), 'string', 'höchstens 4 Ebenen');
});

test('Aufmaß je Rechnung: Stand und Zuwachs, kumulierende Kette, Stundenlohn für sich', async () => {
  const m = await import('../src/module/ava/aufmass');
  // lfd: laufende Nummer im Auftrag in der Reihenfolge des Anlegens (seit 09.12.2026 statt des Rechnungsdatums)
  const r = (id: string, art: string, datum: string, status = 'offen', lfd = '') => ({ id, werte: { art, datum, status, lfd } as Werte });
  const z = (id: string, position: string, rechenweg: string, rechnung: string | null = null, basis: number | null = null) => ({ id, werte: { position, rechenweg, rechnung, basis } as Werte });
  const R = [r('ar1', 'abschlag', '2026-05-01', 'geprueft', '1'), r('ar2', 'abschlag', '2026-06-01', 'offen', '3'), r('st', 'stundenlohn', '2026-05-15', 'offen', '2')];
  // AR1: 10×12 aufgemessen und festgehalten; laufend: Stand 150 getippt (basis 120 → +30) und ein Zuwachs + 5
  const Z = [z('a', 'p1', 'Wand: 10*12', 'ar1'), z('b', 'p1', '150', null, 120), z('c', 'p1', '+ 5'), z('d', 'p2', '+ 2*3', 'st')];
  assert.deepEqual([...m.standAus(m.zeilenBis(Z, R, R[0]!))], [['p1', 120]], 'AR1: nur ihre Zeile');
  assert.deepEqual([...m.standAus(m.zeilenBis(Z, R, R[1]!))], [['p1', 155]], 'AR2: Stand mit den laufenden Zeilen');
  assert.equal(m.vorige(R, R[1]!)?.id, 'ar1', 'bis AR1');
  assert.deepEqual([...m.standAus(m.zeilenBis(Z, R, R[2]!))], [['p2', 6]], 'Stundenlohn: nur eigene Zeilen');
  assert.equal(m.aktuelleRechnung(R)?.id, 'st', 'offen und am ältesten: die Stundenlohnrechnung (vor AR2 angelegt)');
  assert.deepEqual(m.zeileAus('150', 120), { rechenweg: '150', basis: 120, beitrag: 30 });
  assert.deepEqual(m.zeileAus('+ 2,5*2', 120), { rechenweg: '+ 2,5*2', basis: null, beitrag: 5 });
  // die Regel aus dem Gespräch vom 09.12.2026: bisher 244,3 – Stand 300 ergibt +55,7, „+10“ den Stand 254,3, „−10“ den Stand 234,3
  assert.equal(m.zeileAus('300', 244.3)!.beitrag, 55.7);
  assert.equal(244.3 + m.zeileAus('+10', 244.3)!.beitrag, 254.3);
  assert.equal(Math.round((244.3 + m.zeileAus('-10', 244.3)!.beitrag) * 10) / 10, 234.3);
  assert.equal(m.zeileAus('− 10', 244.3)!.beitrag, -10, 'auch mit dem typografischen Minus');
  assert.equal(m.zeileAus('Achse D: -2*5', 0)!.beitrag, -10, 'Vorzeichen nach der Beschriftung');
  assert.equal(m.beitrag({ id: 'x', werte: { rechenweg: '-10', basis: 0 } }), -10, 'eine alte Stand-Zeile (mit basis) bleibt ein Stand');
  assert.equal(m.beitrag({ id: 'x', werte: { rechenweg: '-10', basis: 5 } }), -15);
  assert.equal(m.zeileAus('10*', 0), null, 'unlesbar');
  // anerkannter Anteil (09.12.2026): Grobinstallation 200 m zu 70 % = 140; der Rest später als Zuwachs zu 30 % = 60; Stand-Zeile: 200 zu 90 % bei 100 davor = +80
  { const an = (rechenweg: string, anteil: number | null, basis: number | null = null) => ({ id: 'x', werte: { position: 'p', rechenweg, anteil, basis } });
    assert.equal(m.beitrag(an('+ 200', 70)), 140); assert.equal(m.beitrag(an('+ 200', 30)), 60); assert.equal(m.beitrag(an('200', 90, 100)), 80);
    assert.equal(m.beitrag(an('+ 200', null)), 200, 'leer = 100 %'); assert.equal(m.beitrag(an('+ 200', 250)), 200, 'unsinniger Anteil zählt als ganz');
    assert.deepEqual([...m.standAus([an('+ 200', 70), an('+ 200', 30)])], [['p', 200]], 'zusammen die ganze Menge');
    assert.equal(m.anteilText(an('+ 200', 70)), ' · zu 70 %'); assert.equal(m.anteilText(an('+ 200', null)), ''); }
  assert.equal(m.pruefung(155, 155), 'stimmt'); assert.equal(m.pruefung(160, 155), 'abweichend'); assert.equal(m.pruefung(160, undefined), 'offen');
});

test('Rechnungen: Sperre der Kette, Namen, Prüffrist, freier Zahlbetrag, Freigabe-Tabellen', async () => {
  const m = await import('../src/module/ava/aufmass');
  const f = await import('../src/module/ava/freigabe');
  const { leiter } = await import('../src/module/ava/rechnung');
  const E = (id: string, werte: Werte) => ({ id, werte });
  const r1 = E('r1', { lv: 'l', art: 'abschlag', nummer: 'A1', datum: '2026-05-01', status: 'geprueft', geprueft: 1000 });
  const r2 = E('r2', { lv: 'l', art: 'abschlag', nummer: 'A2', datum: '2026-06-01', status: 'offen', betrag: 2000 });
  const sl = E('s1', { lv: 'l', art: 'stundenlohn', nummer: 'S1', datum: '2026-06-02', status: 'offen' });
  assert.match(m.neueGesperrt([r1, r2], 'abschlag')!, /2\. Abschlagsrechnung \(Nr\. A2\)/);
  assert.match(m.neueGesperrt([r1, r2], 'schluss')!, /Erst/);
  assert.equal(m.neueGesperrt([r1, r2], 'nachtrag'), null, 'eigene Kette');
  assert.equal(m.neueGesperrt([r1, r2], 'stundenlohn'), null); assert.equal(m.neueGesperrt([r1, r2], 'einzel'), null);
  assert.equal(m.ketteVon(E('e', { art: 'einzel' })), null); assert.equal(m.nachAufmass(E('e', { art: 'einzel' })), false, 'Einzelrechnung (ohne LV): Betrag oder Zeilen');
  assert.match(m.neueGesperrt([r1, E('sr', { art: 'schluss', status: 'geprueft' })], 'abschlag')!, /Schlussrechnung/);
  assert.equal(m.rechnungTitel(r2, [r1, r2, sl]), '2. Abschlagsrechnung'); assert.equal(m.rechnungTitel(sl, [r1, r2, sl]), '1. Stundenlohnrechnung');
  assert.equal(m.pruefFrist('2026-06-01', 'abschlag'), '2026-06-22'); assert.equal(m.pruefFrist('2026-06-01', 'schluss'), '2026-07-01'); assert.equal(m.pruefFrist('', 'x'), '');
  // freier Zahlbetrag ersetzt den rechnerischen – und zählt als „bisher“ für die nächste
  const h = E('r2', { ...r2.werte, zahlbetrag_hand: 500, hand_grund: 'Mängel' });
  const L = leiter([r1, h], 'r2', 0);
  assert.equal(L.find((z) => z.titel === 'Zahlbetrag netto rechnerisch')!.betrag, 950, '2.000 − 5 % − bisher 950');
  assert.equal(L.find((z) => z.titel.startsWith('Zahlbetrag netto frei festgesetzt – Mängel'))!.betrag, 500);
  const r3 = E('r3', { lv: 'l', art: 'abschlag', datum: '2026-07-01', status: 'offen', betrag: 3000 });
  assert.equal(leiter([r1, E('r2', { ...h.werte, status: 'geprueft', geprueft: 2000 }), r3], 'r3', 0).find((z) => z.titel === '− bisherige Zahlungen netto')!.betrag, -1450, 'bisher: 950 + frei 500');
  // Leistung nach Aufmaß × EP des Auftrags (offene Rechnung: laufende Zeilen), ohne Aufmaß: Zeilen von Hand
  const pos = [E('p1', { lv: 'l', oz: '01.0010', art: 'normal', kurztext: 'Wand', menge: 200, einheit: 'm²' }), E('p2', { lv: 'l', oz: '01.0020', art: 'normal', kurztext: 'Decke', menge: 80, einheit: 'm²' })];
  const ang = [E('a', { lv: 'l', beauftragt: true })], pr = [E('x1', { angebot: 'a', position: 'p1', ep: 7.5 }), E('x2', { angebot: 'a', position: 'p2', ep: 9 })];
  const am = [E('z1', { lv: 'l', position: 'p1', rechnung: 'r1', rechenweg: '100' }), E('z2', { lv: 'l', position: 'p1', rechenweg: '+ 50' }), E('z3', { lv: 'l', position: 'p2', rechenweg: '20', ort: 'Flur' })];
  const d = { lv: E('l', {}), rechnungen: [r1, r2, sl], positionen: pos, angebote: ang, preise: pr, aufmass: am, zeilen: [E('k', { rechnung: 's1', text: 'Facharbeiter', menge: 4, einheit: 'h', ep: 55 })] };
  const ep = f.epAus(ang, pr);
  assert.equal(f.leistungAus(d, r2, ep), 150 * 7.5 + 20 * 9);
  assert.equal(f.leistungAus(d, sl, ep), 220);
  const t = f.freigabeTabellen(d, r2, [E('m1', { rechnung: 'r2', position: 'p1', menge: 160 })]);
  const pb = t.pruefblatt[0]!.zeilen;
  assert.deepEqual(pb[0]!.zellen.slice(0, 7), ['01.0010', 'Wand', 'm²', '200', '100', '160', '150']); assert.equal(pb[0]!.art, 'hinweis', 'weicht von der Firma ab');
  assert.equal(pb.at(-1)!.zellen.at(-1), '1.305,00');
  assert.deepEqual(t.massen[0]!.zeilen.map((z) => z.zellen[3]), ['+ 50', '20'], 'nur die laufenden Zeilen der offenen Rechnung');
  assert.ok(t.zahlbetrag[0]!.zeilen.some((z) => /gefordert netto 2\.000,00 € – Kürzung/.test(z.zellen[0]!)));
});

test('Projekt nach Standort: Abstand in Metern', async () => {
  const { abstand } = await import('../src/server/wetter');
  const m = abstand(51.4556, 7.0116, 51.4556, 7.0260);   // Essen, rund 1 km nach Osten
  assert.ok(m > 950 && m < 1050, String(m));
  assert.equal(abstand(51, 7, 51, 7), 0);
});

test('LV als Excel: ausgeben und wieder einlesen, Titel ohne Menge, vorhandene OZ nicht doppelt', async () => {
  const x = await import('../src/module/ava/lvexcel');
  const E = (id: string, werte: Werte) => ({ id, werte });
  const pos = [E('t', { oz: '01', art: 'titel', kurztext: 'Innenwände' }), E('a', { oz: '01.0010', art: 'normal', kurztext: 'Wände', langtext: 'zweimal', menge: 200, einheit: 'm²', ep: 8 }), E('b', { oz: '01.0020', art: 'bedarf', kurztext: 'Risse', menge: 10, einheit: 'm', ep: 20 })];
  const t = x.lvAlsTabelle(pos);
  assert.deepEqual(t[0], x.EXCEL_KOPF);
  assert.deepEqual(t[2], ['01.0010', 'Normal', 'Wände', 'zweimal', 200, 'm²', 8, 1600]);
  assert.equal(t[3]![7], null, 'Bedarfsposition ohne GP');
  const s = t.map((z) => z.map((c) => (c == null ? '' : typeof c === 'number' ? String(c).replace('.', ',') : c)));
  const e = x.lvAusTabelle([['Leistungsverzeichnis'], ...s]);
  assert.equal(e.titel, 1); assert.equal(e.positionen, 2);
  assert.deepEqual(e.zeilen[2], { oz: '01.0020', art: 'bedarf', kurztext: 'Risse', langtext: '', menge: 10, einheit: 'm', ep: 20 });
  const ohneArt = x.lvAusTabelle([['Pos.', 'Bezeichnung', 'Menge', 'Einheit'], ['1', 'Rohbau', '', ''], ['1.10', 'Mauerwerk', '12,5', 'm³']], [E('v', { oz: '01.0010' })]);
  assert.equal(ohneArt.zeilen[0]!.art, 'titel', 'ohne Menge und Einheit: Titel');
  assert.deepEqual(ohneArt.doppelt, ['1.10'], '1.10 = 01.0010 schon da');
  assert.throws(() => x.lvAusTabelle([['a', 'b']]), /Kopfzeile/);
});

test('GAEB-Prüfhinweis: Tiefe der Positionen, höchstens 4 Ebenen, übersprungene Ebene', async () => {
  const { lvZeilen, gaebPruefung } = await import('../src/module/ava/lvbaum');
  const E = (id: string, oz: string, art = 'normal') => ({ id, werte: { oz, art } as Werte });
  assert.deepEqual(gaebPruefung(lvZeilen([E('t', '01', 'titel'), E('a', '01.0010'), E('b', '01.0020')])), []);
  const L = gaebPruefung(lvZeilen([E('t', '01', 'titel'), E('a', '01.0010'), E('b', '01.0020'), E('c', '0030')]));
  assert.equal(L.length, 1); assert.match(L[0]!, /1 Position steht auf einer anderen Gliederungstiefe als die übrigen \(0030\)/);
  assert.match(gaebPruefung(lvZeilen([E('t', '01', 'titel'), E('a', '01.02.0010')])).join(' '), /Übersprungene Gliederungsebene bei 01\.02\.0010/);
  assert.match(gaebPruefung(lvZeilen([E('1', '1', 'titel'), E('2', '1.1', 'titel'), E('3', '1.1.1', 'titel'), E('4', '1.1.1.1', 'titel'), E('5', '1.1.1.1.1', 'titel'), E('p', '1.1.1.1.1.10')])).join(' '), /Mehr als 4/);
});

test('Angebotsbesprechung: Klärungspunkte aus dem Preisspiegel', async () => {
  const { klaerungspunkte, ausDenDaten } = await import('../src/module/ava/besprechung');
  const E = (id: string, werte: Werte) => ({ id, werte });
  const pos = [E('t', { oz: '01', art: 'titel' }), E('a', { oz: '01.0010', art: 'normal', kurztext: 'Wände' }), E('b', { oz: '01.0020', art: 'bedarf', kurztext: 'Risse' }), E('c', { oz: '01.0030', art: 'normal', kurztext: 'Decke' })];
  const P: Record<string, number> = { 'x:a': 12, 'y:a': 8, 'z:a': 7, 'x:b': 20, 'y:b': 21, 'z:b': 19, 'y:c': 9 };
  const t = klaerungspunkte(pos, [E('x', {}), E('y', {}), E('z', {})], 'x', (a, q) => P[`${a}:${q}`] ?? null);
  assert.match(t, /Pos\. 01\.0010 Wände: EP 12,00 € – 33 % über dem Mittel \(9,00 €\)/);
  assert.match(t, /Pos\. 01\.0020 Risse: Bedarfsposition – wird sie beauftragt\? \(EP 20,00 €\)/);
  assert.match(t, /Ohne Preis: 01\.0030/);
  assert.equal(ausDenDaten({ klaerung: t }).klaerung, t);
});

test('Vergabenummer nach Schema', async () => {
  const { vergabenummer } = await import('../src/module/ava/rechnung');
  assert.equal(vergabenummer('', { projektnummer: 'A534', lv: '01', jahr: 2026 }), 'A534-01-2026');
  assert.equal(vergabenummer('{projekt}/{gewerk}-{lv}', { projektname: 'A534 Erweiterung Tierheim', lv: '01', gewerk: 'Rohbau' }), 'A534/Rohbau-01');
  assert.equal(vergabenummer('{projekt}-{gewerk}-{lv}', { projektnummer: 'M-001', lv: '034' }), 'M-001-034', 'leerer Platzhalter: kein doppelter Strich');
});

test('Skontofrist nach Zählart', async () => {
  const { fristEnde } = await import('../src/module/ava/rechnung');
  // Freitag 4.12.2026 + 10
  assert.equal(fristEnde('2026-12-04', 10, 'kt'), '2026-12-14');
  assert.equal(fristEnde('2026-12-04', 10, 'at'), '2026-12-18');
  assert.equal(fristEnde('2026-12-04', 10, 'wt'), '2026-12-16');
  assert.equal(fristEnde('2026-12-04', 2, 'wo'), '2026-12-18');
});

test('Vorbemerkung: Textzeile ohne Menge, auch in Excel', async () => {
  const { istText, istHinweis } = await import('../src/kern/lvarten');
  assert.ok(istText('vorbemerkung') && istHinweis('vorbemerkung') && istText('titel') && !istHinweis('titel') && !istText('normal'));
  const x = await import('../src/module/ava/lvexcel');
  const e = x.lvAusTabelle([['OZ', 'Art', 'Kurztext', 'Menge', 'EH', 'EP'], ['01', 'Titel', 'Rohbau', '', '', ''], ['', 'Vorbemerkung', 'Allgemeines', '5', 'St', '3'], ['01.0010', 'Normal', 'Mauerwerk', '10', 'm²', '50']]);
  const vb = e.zeilen.find((z) => z.art === 'vorbemerkung');
  assert.ok(vb); assert.equal(vb!.menge, null); assert.equal(e.positionen, 1);
});

test('Angebot aus Excel: EP je OZ, fremde OZ und Zeilen ohne Preis gezählt', async () => {
  const x = await import('../src/module/ava/lvexcel');
  const P = [{ id: 'p1', werte: { oz: '01.0010', art: 'normal' } }, { id: 'p2', werte: { oz: '01.0020', art: 'normal' } }, { id: 't', werte: { oz: '01', art: 'titel' } }] as never[];
  const e = x.preiseAusTabelle([['Angebot Firma X'], ['Pos.', 'Leistung', 'EP', 'GP'], ['01', 'Rohbau', '', ''], ['1.10', 'Mauerwerk', '12,50', '125,00'], ['01.0020', 'Putz', '', ''], ['02.0010', 'fremd', '3', '']], P);
  assert.deepEqual(e.preise, [{ position: 'p1', ep: 12.5 }]);
  assert.equal(e.ohnePreis, 1); assert.deepEqual(e.fremd, ['02.0010']);
});

test('Angebotsbesprechung abschließen: Firmenangaben und Ausführungszeit zurück', async () => {
  const b = await import('../src/module/ava/besprechung');
  assert.deepEqual(b.firmaLesen('GmbH, Sitz Essen, HRB 12345 AG Essen'), { hrb: 'HRB 12345 AG Essen', rechtsform: 'GmbH', sitz: 'Essen' });
  assert.equal(b.datumAus('KW 10/2027'), '2027-03-08'); assert.equal(b.datumAus('KW 10/2027', true), '2027-03-12');
  assert.equal(b.datumAus('ab 5.4.2027'), '2027-04-05');
  const z = b.rueckweg({ rechtsform: 'GmbH, Essen', mitarbeiter: 'ca. 12', beginn: 'KW 10/2027', fertig: '30.04.2027' },
    { id: 'k', werte: { name: 'Kunz', rechtsform: 'GmbH' } }, { id: 'l', werte: { nummer: '034', name: 'Maler', ausfuehrung_ende: '2027-04-30' } }, true);
  assert.deepEqual(z.map((x) => `${x.id}=${x.wert}`), ['kontakt.sitz=Essen', 'kontakt.mitarbeiter=12', 'lv.ausfuehrung_beginn=2027-03-08']);
  assert.equal(b.rueckweg({ beginn: 'KW 10/2027' }, undefined, { id: 'l', werte: {} }, false).length, 0);   // vor der Vergabe nichts ins LV
});

test('Abrechnung: welche Nachträge als Leistung zählen; Mehrmenge gelb/rot nach Einstellung', async () => {
  const f = await import('../src/module/ava/freigabe'), m = await import('../src/module/ava/aufmass');
  const N = [{ id: 'n1', werte: { stand: 'angemeldet' } }, { id: 'n2', werte: { stand: 'beauftragt' } }, { id: 'n3', werte: { stand: 'abgelehnt' } }];
  const P: { id: string; werte: Record<string, string> }[] = [{ id: 'a', werte: {} }, { id: 'b', werte: { nachtrag: 'n1' } }, { id: 'c', werte: { nachtrag: 'n2' } }, { id: 'd', werte: { nachtrag: 'n3' } }];
  assert.deepEqual(f.abrechenbar(P, N, false).map((x) => x.id), ['a', 'b', 'c']);
  assert.deepEqual(f.abrechenbar(P, N, true).map((x) => x.id), ['a', 'c']);
  assert.equal(m.mehrmenge(105, 100), 'gelb'); assert.equal(m.mehrmenge(111, 100), 'rot'); assert.equal(m.mehrmenge(100, 100), undefined);
  assert.equal(m.mehrmenge(105, 100, { aufmass_gelb_ab: 5 }), undefined); assert.equal(m.mehrmenge(121, 100, { aufmass_rot_ab: 25 }), 'gelb');
});

test('Türliste als Anlage zum LV: nur die Listen, aus denen Positionen stammen', async () => {
  const { tueranlage } = await import('../src/module/ava/tueranlage');
  type E = { id: string; werte: Record<string, string | number> };
  const P: E[] = [{ id: 'p1', werte: { quelle: 'L1|Türen|abc' } }, { id: 'p2', werte: {} }];
  const L: E[] = [{ id: 'L1', werte: { name: 'Türliste EG' } }, { id: 'L2', werte: { name: 'andere' } }];
  const T: E[] = [{ id: 't2', werte: { liste: 'L1', nr: 'T10', b: 885, h: 2010, anzahl: 1 } }, { id: 't1', werte: { liste: 'L1', nr: 'T2', b: 760, h: 2010 } }, { id: 't3', werte: { liste: 'L2', nr: 'X' } }];
  const a = tueranlage(P, L, T);
  assert.equal(a.length, 1); assert.equal(a[0]!.titel, 'Türliste EG');
  assert.deepEqual(a[0]!.zeilen.map((z) => z.zellen[0]), ['T2', 'T10']); assert.ok(a[0]!.zeilen[0]!.zellen.includes('760 × 2010'));
  assert.deepEqual(tueranlage([{ id: 'p', werte: {} }], L, T), []);
});

test('Adressen aufräumen: „Nicht ähnlich“ gemerkte Werte bilden keine Gruppe mehr', async () => {
  const w = await import('../src/module/adressen/werte');
  const W = [{ wert: 'Elektro', anzahl: 3 }, { wert: 'Elektroinstallation', anzahl: 1 }, { wert: 'Maler', anzahl: 2 }, { wert: 'maler', anzahl: 1 }];
  assert.equal(w.aehnlicheGruppen(W).length, 2);
  const g = w.aehnlicheGruppen(W, new Set(w.paareDer(['Elektro', 'Elektroinstallation'])));
  assert.deepEqual(g.map((x) => x.map((y) => y.wert)), [['Maler', 'maler']]);
});

test('Bauzeitenplan: Änderung am Master in die Kopien (nur wo die Kopie noch wie vorher ist), Pfeilwege', async () => {
  const { masterNachziehen } = await import('../src/module/bauzeitenplan/master');
  const v = [{ id: 'M', reihe: 1, ebene: 0, master: true }, { id: 'A', reihe: 2, ebene: 1 }, { id: 'K', reihe: 3, ebene: 0, kopieVon: 'M' }, { id: 'A2', reihe: 4, ebene: 1, kopieVon: 'A' },
    { id: 'K2', reihe: 5, ebene: 0, kopieVon: 'M' }, { id: 'A3', reihe: 6, ebene: 1, kopieVon: 'A' }];
  const werte: Record<string, Record<string, string | number>> = { M: { name: 'Haus 1' }, A: { dauer: 6 }, A2: { dauer: 5 }, A3: { dauer: 9 } };
  const u = { v: () => v, l: () => [], werte: (id: string) => werte[id], linkAlt: () => undefined, kopienDer: () => [], z: {}, neu: () => 'neu', autom: true };
  const r = masterNachziehen([{ objekt: 'vorgang', art: 'aendern', objektId: 'A', werte: { dauer: 6 } }], [{ objekt: 'vorgang', art: 'aendern', objektId: 'A', werte: { dauer: 5 } }], u);
  assert.ok(r); assert.equal(r!.kopien, 2); assert.equal(r!.mname, 'Haus 1');
  assert.deepEqual(r!.uebernehmen(), [{ objekt: 'vorgang', art: 'aendern', objektId: 'A2', werte: { dauer: 6 } }]);   // A3 von Hand geändert: bleibt
  assert.equal(masterNachziehen([{ objekt: 'vorgang', art: 'aendern', objektId: 'A', werte: { pct: 5 } }], [], u), null);
  // in einer Kopie geändert (16.12.2026): auf Nachfrage in den Master und die übrigen Kopien
  const rk = masterNachziehen([{ objekt: 'vorgang', art: 'aendern', objektId: 'A3', werte: { dauer: 9 } }], [{ objekt: 'vorgang', art: 'aendern', objektId: 'A3', werte: { dauer: 6 } }], u);
  assert.equal(rk?.gleich, true); assert.deepEqual(rk!.uebernehmen(), [{ objekt: 'vorgang', art: 'aendern', objektId: 'A', werte: { dauer: 9 } }]);   // A2 von Hand anders: bleibt
  // gleich aufgebaute Gruppen ohne Duplizieren (Gebäude, Geschosse, Wohnungen): gleiche Ebene, darunter dieselben Leistungen in derselben Folge
  const g = [{ id: 'H', reihe: 1, ebene: 0 }, { id: 'W1', reihe: 2, ebene: 1 }, { id: 'e1', reihe: 3, ebene: 2 }, { id: 'm1', reihe: 4, ebene: 2 },
    { id: 'W2', reihe: 5, ebene: 1 }, { id: 'e2', reihe: 6, ebene: 2 }, { id: 'm2', reihe: 7, ebene: 2 }, { id: 'W3', reihe: 8, ebene: 1 }, { id: 'e3', reihe: 9, ebene: 2 }];
  const gw: Record<string, Record<string, string | number>> = { H: { name: 'Haus' }, W1: { name: 'Wohnung 1' }, W2: { name: 'Wohnung 2' }, W3: { name: 'Wohnung 3' },
    e1: { name: 'Estrich', dauer: 3 }, m1: { name: 'Maler', dauer: 2 }, e2: { name: 'Estrich', dauer: 2 }, m2: { name: 'Maler', dauer: 2 }, e3: { name: 'Estrich', dauer: 2 } };
  const ug = { ...u, v: () => g, werte: (id: string) => gw[id] };
  const rg = masterNachziehen([{ objekt: 'vorgang', art: 'aendern', objektId: 'e1', werte: { dauer: 3 } }], [{ objekt: 'vorgang', art: 'aendern', objektId: 'e1', werte: { dauer: 2 } }], ug);
  assert.deepEqual([rg?.mname, rg?.kopien, rg?.gleich], ['Wohnung 1', 1, true]);   // Wohnung 3 ist anders aufgebaut
  assert.deepEqual(rg!.uebernehmen(), [{ objekt: 'vorgang', art: 'aendern', objektId: 'e2', werte: { dauer: 3 } }]);
  // auch ein umbenannter Eintrag: verglichen wird mit dem vorigen Namen; der Name der Gruppe selbst bleibt eigen
  gw.m1 = { name: 'Malerarbeiten', dauer: 2 };
  assert.deepEqual(masterNachziehen([{ objekt: 'vorgang', art: 'aendern', objektId: 'm1', werte: { name: 'Malerarbeiten' } }], [{ objekt: 'vorgang', art: 'aendern', objektId: 'm1', werte: { name: 'Maler' } }], ug)!.uebernehmen(),
    [{ objekt: 'vorgang', art: 'aendern', objektId: 'm2', werte: { name: 'Malerarbeiten' } }]);
  assert.equal(masterNachziehen([{ objekt: 'vorgang', art: 'aendern', objektId: 'W1', werte: { name: 'Whg. 1' } }], [{ objekt: 'vorgang', art: 'aendern', objektId: 'W1', werte: { name: 'Wohnung 1' } }], ug), null);
  const { pfeilWege } = await import('../src/module/bauzeitenplan/pfeile');
  const t = new Map([['a', { s: 0, f: 2, kritisch: true, abschnitte: [] }], ['b', { s: 2, f: 4, kritisch: true, abschnitte: [] }]]) as never;
  const p = pfeilWege([{ id: 'l', von: 'a', nach: 'b', art: 'ea', abstand: 0 }], t, new Map([['a', 0], ['b', 1]]), 'kritisch', null, { x: (w) => w * 10, xEnde: (_s, f) => f * 10, h: 30 });
  // direkter Anschluss (der Nachfolger beginnt, wo der Vorgänger endet): Der Pfeil läuft auf der Zeilengrenze um den Balken herum und kommt
  // von links an – nie durch den Balken des Nachfolgers (Meldung 22.12.2026; vorher lief er senkrecht durch den Balken und wieder zurück)
  assert.deepEqual(p, [{ id: 'l', d: 'M20,15 H27 V30 H8.8 V45 H20', spitze: 'M20,45 l-7,-4.5 v9 z', kritisch: true, zuMarkiert: '' }]);
  const weg = (art: string, ta: [number, number], tb: [number, number], za = 0, zb = 1) => { const x = pfeilWege([{ id: 'l', von: 'a', nach: 'b', art, abstand: 0 } as never],
    new Map([['a', { s: ta[0], f: ta[1], kritisch: false, abschnitte: [] }], ['b', { s: tb[0], f: tb[1], kritisch: false, abschnitte: [] }]]) as never, new Map([['a', za], ['b', zb]]), 'alle', null, { x: (w) => w * 10, xEnde: (_s, f) => f * 10, h: 30 })[0]!; return [x.d, x.spitze]; };
  // Ende–Anfang mit Luft: waagerecht hinüber und von oben in den Anfang des Balkens (bei einem Nachfolger darüber: von unten)
  assert.deepEqual(weg('ea', [0, 2], [4, 8]), ['M20,15 H46 V35', 'M46,35 l-4.5,-7 h9 z']);
  assert.deepEqual(weg('ea', [0, 2], [4, 8], 1, 0), ['M20,45 H46 V25', 'M46,25 l-4.5,7 h9 z']);
  // der Nachfolger liegt davor (negativer Abstand): außen herum über die Zeilengrenze
  assert.deepEqual(weg('ea', [3, 6], [1, 4]), ['M60,15 H67 V30 H-1.2 V45 H10', 'M10,45 l-7,-4.5 v9 z']);
  // Anfang–Anfang links herum, Ende–Ende rechts herum, Anfang–Ende über die Zeilengrenze – die Spitze zeigt in den Balken
  assert.deepEqual(weg('aa', [2, 5], [3, 6]), ['M20,15 H8.8 V45 H30', 'M30,45 l-7,-4.5 v9 z']);
  assert.deepEqual(weg('ee', [2, 5], [3, 7]), ['M50,15 H81.2 V45 H70', 'M70,45 l7,-4.5 v9 z']);
  assert.deepEqual(weg('ae', [5, 8], [1, 3]), ['M50,15 H43 V30 H41.2 V45 H30', 'M30,45 l7,-4.5 v9 z']);
  // zur gewählten Leistung: die Verknüpfung zu ihrem Vorgänger bzw. Nachfolger (wie bisher blau bzw. orange)
  const m = (id: string) => pfeilWege([{ id: 'l', von: 'a', nach: 'b', art: 'ea', abstand: 0 }], t, new Map([['a', 0], ['b', 1]]), 'alle', id, { x: (w) => w * 10, xEnde: (_s, f) => f * 10, h: 30 })[0]!.zuMarkiert;
  assert.equal(m('b'), 'vor'); assert.equal(m('a'), 'nach');
  assert.deepEqual(pfeilWege([{ id: 'l', von: 'a', nach: 'b', art: 'ea', abstand: 0 }], t, new Map([['a', 0], ['b', 1]]), 'keine', null, { x: (w) => w, xEnde: (_s, f) => f, h: 30 }), []);
});

test('Zuschlagsposition (Art Z): Satz in % auf die GP der gewählten Positionen – Schätzung, Angebot, GAEB hin und zurück', async () => {
  const r = await import('../src/module/ava/rechnung'), g = await import('../src/module/ava/gaeb');
  type E = { id: string; werte: Record<string, string | number | null> };
  const P: E[] = [{ id: 'a', werte: { oz: '01.0010', art: 'normal', menge: 10, ep: 100 } }, { id: 'b', werte: { oz: '01.0020', art: 'normal', menge: 2, ep: 50 } },
    { id: 'z', werte: { oz: '01.0030', art: 'zuschlag', ep: 10, zuschlag_auf: 'a,b' } }];
  assert.equal(r.summeGeschaetzt(P), 1100 + 110);   // 1000 + 100 + 10 % davon
  const w = r.wertung(P, [{ id: 'x', werte: {} }], (_a, q) => ({ a: 90, b: 40, z: 5 } as Record<string, number>)[q] ?? null);
  assert.equal(w[0]!.netto, 900 + 80 + 49);   // 5 % auf 980
  const x = g.gaebSchreiben({ projekt: 'A', name: 'M', nummer: '1' }, [{ oz: '01', art: 'titel', kurztext: 'T', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '01.0010', art: 'normal', kurztext: 'A', langtext: '', menge: 10, einheit: 'm2', ep: null }, { oz: '01.0020', art: 'normal', kurztext: 'B', langtext: '', menge: 2, einheit: 'St', ep: null },
    { oz: '01.0030', art: 'zuschlag', kurztext: 'Zuschlag Baustelleneinrichtung', langtext: '', menge: null, einheit: '%', ep: null, zuschlagAuf: ['01.0010'] }], '84', (oz) => (oz === '01.0030' ? 7.5 : 1));
  const z = g.gaebLesen(x).posten.find((y) => y.art === 'zuschlag')!;
  assert.equal(z.ep, 7.5); assert.equal(z.oz, '01.0030');
  assert.deepEqual(z.zuschlagAuf, [g.gaebLesen(x).posten.find((y) => y.oz === '01.0010')!.kennung]);
});

test('Versandstelle: Mitteilungen gleich, Erinnerungen einmal am Tag je Adresse gebündelt; Anrede', async () => {
  const v = await import('../src/module/verwaltung/versand');
  const N: { id: string; werte: Record<string, string> }[] = [
    { id: '1', werte: { stand: 'wartet', art: 'mitteilung', an: 'a@x.de', betreff: 'Angebot', text: 'T1' } },
    { id: '2', werte: { stand: 'wartet', art: 'erinnerung', an: 'b@x.de', betreff: 'Frist Mangel 1', text: 'M1' } },
    { id: '3', werte: { stand: 'wartet', art: 'erinnerung', an: 'B@x.de', betreff: 'Frist Mangel 2', text: 'M2' } },
    { id: '4', werte: { stand: 'wartet', art: 'erinnerung', an: 'c@x.de', betreff: 'später', faellig: '2026-12-31' } },
    { id: '5', werte: { stand: 'verschickt', art: 'mitteilung', an: 'd@x.de', betreff: 'alt' } },
  ];
  const frueh = new Date('2026-11-27T05:00:00Z'), spaeter = new Date('2026-11-27T07:30:00Z');   // 06:00 bzw. 08:30 in Berlin
  assert.deepEqual(v.pakete(N, frueh, {}).pakete.map((p) => p.ids), [['1']]);          // vor 07:00: nur die Mitteilung
  const r = v.pakete(N, spaeter, {});
  assert.equal(r.lauf, '2026-11-27');
  assert.deepEqual(r.pakete.map((p) => p.ids), [['1'], ['2', '3']]);
  assert.equal(r.pakete[1]!.betreff, '2 Erinnerungen aus dem Bauportal');
  assert.deepEqual(v.pakete(N, spaeter, { letzter: '2026-11-27' }).pakete.map((p) => p.ids), [['1']]);   // heute schon gebündelt
  assert.equal(v.anredeVon({ anrede: 'Frau', ansprechpartner: 'Erika Muster' }), 'Sehr geehrte Frau Muster,');
  assert.equal(v.anredeVon({ name: 'Muster GmbH' }), 'Sehr geehrte Damen und Herren,');
});

test('Notbremse, Benachrichtigungen aus und kein Stau: was nicht hinausgeht – mit Grund', async () => {
  const v = await import('../src/module/verwaltung/versand');
  const tag = '2026-12-02', o = (aus: string, stumm: string[] = []) => ({ aus, stumm: new Set(stumm), tag });
  const selbst = { id: '1', werte: { art: 'mitteilung', an: 'a@x.de' } }, erin = { id: '2', werte: { art: 'erinnerung', an: 'A@x.de ', faellig: '2026-12-01' } };
  const auto = { id: '3', werte: { art: 'mitteilung', automatisch: true, an: 'b@x.de' } }, alt = { id: '4', werte: { art: 'erinnerung', an: 'c@x.de', faellig: '2026-11-28' } };
  assert.equal(v.zurueckhalten(selbst, o('')), null); assert.equal(v.zurueckhalten(erin, o('')), null); assert.equal(v.zurueckhalten(auto, o('')), null);
  assert.match(v.zurueckhalten(alt, o(''))!, /Zu alt/, 'mehr als drei Tage nach dem Termin: nie nachträglich');
  assert.equal(v.zurueckhalten({ id: '5', werte: { ...alt.werte, faellig: '2026-11-29' } }, o('')), null, 'genau drei Tage: geht noch');
  assert.equal(v.zurueckhalten(selbst, o('benachrichtigungen')), null, 'was jemand selbst abschickt, geht');
  assert.match(v.zurueckhalten(erin, o('benachrichtigungen'))!, /Notbremse/); assert.match(v.zurueckhalten(auto, o('benachrichtigungen'))!, /Notbremse/);
  assert.match(v.zurueckhalten(selbst, o('alles'))!, /Mailversand ist aus/, 'gar nichts verschicken: auch Selbstgeschicktes');
  assert.match(v.zurueckhalten(erin, o('', ['a@x.de']))!, /abgeschaltet/, 'Empfänger:in stumm: Benachrichtigungen nicht');
  assert.equal(v.zurueckhalten({ id: '6', werte: { art: 'mitteilung', an: 'a@x.de' } }, o('', ['a@x.de'])), null, 'Selbstgeschicktes kommt trotzdem');
  assert.ok(v.stumm({ mails: 'aus' }, tag) && v.stumm({ mails: 'aus', mails_bis: '2026-12-02' }, tag) && !v.stumm({ mails: 'aus', mails_bis: '2026-12-01' }, tag) && !v.stumm({}, tag));
});

test('Versandstelle mit Notbremse: Benachrichtigungen „zurückgehalten“ mit Grund, Selbstgeschicktes wartet weiter', async () => {
  const { versandLauf } = await import('../src/server/versand');
  const { MAILSERVER_ID } = await import('../src/module/verwaltung/beipackzettel');
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    await tun(db, SYSTEM, { objekt: 'mailserver', art: 'aendern', objektId: MAILSERVER_ID, werte: { mail_aus: 'benachrichtigungen' } });
    const [m, e] = [randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'nachricht', art: 'anlegen', objektId: m, werte: { an: 'a@b.de', betreff: 'LV', art: 'mitteilung', stand: 'wartet' } });
    await tun(db, leitung, { objekt: 'nachricht', art: 'anlegen', objektId: e, werte: { an: 'a@b.de', betreff: 'Frist', art: 'erinnerung', stand: 'wartet', faellig: '2026-12-02' } });
    await versandLauf(db, register, 'produktion', new Date('2026-12-02T09:00:00Z'));
    const st = async (id: string) => (await db.query('select stand, fehler from o_nachricht where id = $1', [id])).rows[0];
    assert.equal((await st(e)).stand, 'zurueckgehalten'); assert.match((await st(e)).fehler, /Notbremse/);
    assert.equal((await st(m)).stand, 'wartet', 'Selbstgeschicktes: wartet (hier fehlt nur der Absender)');
  } finally { await weg(); }
});

test('Kennwort zurücksetzen: Der Link steht nur in der Mail – nicht im Postausgang, nicht im Protokoll; umgelenkt geht er trotzdem an die hinterlegte Adresse', async () => {
  const { versandLauf } = await import('../src/server/versand');
  const { MAILSERVER_ID } = await import('../src/module/verwaltung/beipackzettel');
  const { geheimnisSetzen } = await import('../src/server/ablage');
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'produktion' }), echt = globalThis.fetch;
  try {
    const { leitung, mit } = await leute(db);
    await tun(db, SYSTEM, { objekt: 'benutzer', art: 'aendern', objektId: leitung.id, werte: { email: 'leitung@b.de' } });
    await tun(db, SYSTEM, { objekt: 'mailserver', art: 'aendern', objektId: MAILSERVER_ID, werte: { art: 'm365app', absender: 'buero@b.de', m365_mandant: 'm', m365_app: 'a' } });
    await geheimnisSetzen(db, 'm365.geheimnis', 'g');
    assert.equal((await app.inject({ method: 'POST', url: '/api/kennwort/vergessen', payload: { wer: 'leitung' } })).statusCode, 200);
    const n = async () => (await db.query("select id, an, text, stand, fehler from o_nachricht where quelle = $1", [`kennwort|${leitung.id}`])).rows[0];
    const vorher = await n();
    assert.match(vorher.text, /nur in der Mail selbst/); assert.doesNotMatch(vorher.text, /kennwort=/);
    assert.equal((await db.query("select 1 from kern_befehl where werte::text like '%?kennwort=%'")).rowCount, 0, 'auch nicht im Protokoll');
    // jemand lenkt die wartende Nachricht um: Der Link geht trotzdem nur an die hinterlegte Adresse, ohne Kopie unter „Gesendet“
    await tun(db, mit, { objekt: 'nachricht', art: 'aendern', objektId: vorher.id, werte: { an: 'fremd@x.de', cc: 'fremd@x.de' } });
    const post: { url: string; body: string }[] = [];
    globalThis.fetch = (async (url: string, o: { body: string }) => { if (String(url).includes('/token')) return Response.json({ access_token: 't' }); post.push({ url: String(url), body: String(o.body) }); return new Response(null, { status: 202 }); }) as never;
    await versandLauf(db, register, 'produktion');
    globalThis.fetch = echt;
    assert.equal(post.length, 1); const m = JSON.parse(post[0]!.body);
    assert.equal(m.saveToSentItems, false); assert.deepEqual(m.message.toRecipients, [{ emailAddress: { address: 'leitung@b.de' } }]); assert.equal(m.message.ccRecipients, undefined);
    const schluessel = /\?kennwort=([\w-]+)/.exec(m.message.body.content)?.[1];
    assert.equal((await n()).stand, 'verschickt'); assert.equal((await db.query('select text from kern_mail_geheim')).rows[0].text, '', 'nach dem Versand geleert');
    assert.equal((await app.inject({ method: 'POST', url: '/api/kennwort/neu', payload: { schluessel, kennwort: 'ganz-neues-kennwort' } })).statusCode, 200, 'der Link aus der Mail gilt');
    // noch einmal auf „wartet“ gestellt: Der Link ist verbraucht, das steht da
    await tun(db, mit, { objekt: 'nachricht', art: 'aendern', objektId: vorher.id, werte: { stand: 'wartet' } });
    await versandLauf(db, register, 'produktion');
    assert.equal((await n()).stand, 'fehler'); assert.match((await n()).fehler, /gilt nicht mehr/);
  } finally { globalThis.fetch = echt; await app.close(); await weg(); }
});

test('Benachrichtigungen abschalten per Link (ohne Anmeldung): Seite, pausieren, One-Click, falscher Schlüssel', async () => {
  const { abschaltLink, abschaltTeile } = await import('../src/server/abmelden');
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  const vorher = process.env.BAUPORTAL_URL;
  try {
    const { mit } = await leute(db);
    delete process.env.BAUPORTAL_URL;
    assert.equal(await abschaltLink(db, mit.id), null, 'ohne Adresse des Bauportals kein Link');
    process.env.BAUPORTAL_URL = 'https://bp.test/';
    const l = (await abschaltLink(db, mit.id))!;
    assert.match(l, /^https:\/\/bp\.test\/api\/mails\/aus\/[\w-]+\.[\w-]+$/);
    const t = (await abschaltTeile(db, mit.id))!;
    assert.match(t.fuss, /Abschalten oder pausieren: https:\/\/bp\.test/); assert.equal(t.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    const url = new URL(l).pathname, w = async () => (await db.query('select mails, mails_bis from o_benutzer where id = $1', [mit.id])).rows[0];
    const g = await app.inject({ method: 'GET', url });
    assert.equal(g.statusCode, 200); assert.match(g.body, /Benachrichtigungen vom Bauportal/); assert.match(g.body, /sind an/);
    const form = (body: string) => app.inject({ method: 'POST', url, headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: body });
    let r = await form('wahl=woche');
    assert.equal(r.statusCode, 200); assert.equal((await w()).mails, 'aus'); assert.ok((await w()).mails_bis, 'pausiert bis');
    assert.match(r.body, /pausieren bis/);
    r = await form('wahl=an'); assert.equal((await w()).mails ?? '', ''); assert.ok(!(await w()).mails_bis);
    r = await form('List-Unsubscribe=One-Click'); assert.equal(r.statusCode, 200); assert.equal((await w()).mails, 'aus', 'One-Click des Mailprogramms: aus');
    assert.equal((await app.inject({ method: 'GET', url: url.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')) })).statusCode, 404, 'veränderter Schlüssel gilt nicht');
  } finally { if (vorher == null) delete process.env.BAUPORTAL_URL; else process.env.BAUPORTAL_URL = vorher; await app.close(); await weg(); }
});

test('Versand an Bieter:innen: Texte, wer vorab angehakt ist, Anhänge und X83 ohne Preise und Nachträge', async () => {
  const b = await import('../src/module/ava/bieterversand');
  const v = await import('../src/module/verwaltung/versand');
  const { lvAlsX83 } = await import('../src/module/ava/gaeb');
  const t = b.laufText('versand', { nummer: '03', name: 'Rohbau', abgabe: '2026-12-10', rueckmeldung_bis: '2026-12-01' }, { nummer: '24-07', name: 'Tierheim' }, { name: 'GK3' });
  assert.equal(t.betreff, 'Angebotsanfrage LV 03 Rohbau – 24-07 Tierheim');
  assert.ok(t.text.startsWith('{anrede}') && t.text.includes('bis 01.12.2026') && t.text.includes('bis 10.12.2026') && t.text.endsWith('{signatur}'));
  const A: { id: string; werte: Record<string, string> }[] = [{ id: 'a', werte: {} }, { id: 'b', werte: { angeschrieben: '2026-11-20' } }, { id: 'c', werte: { angeschrieben: '2026-11-20', rueckmeldung: 'gibt_nicht_ab' } },
    { id: 'd', werte: { angeschrieben: '2026-11-20', eingang: '2026-11-25' } }, { id: 'e', werte: { angeschrieben: '2026-11-20', rueckmeldung: 'will_abgeben' } }];
  assert.deepEqual(b.vorab('versand', A).map((x) => x.id), ['a']);
  assert.deepEqual(b.vorab('erinnerung', A).map((x) => x.id), ['b']);
  assert.deepEqual(b.vorab('nachversand', A).map((x) => x.id), ['b', 'd', 'e']);
  const anh = v.anhaengeVon({ anhaenge: 'druck|ava.lv|L1\nx83|L1\ndokument|D1\nunsinn|x' });
  assert.deepEqual(anh, [{ art: 'druck', ausdruck: 'ava.lv', id: 'L1' }, { art: 'x83', id: 'L1' }, { art: 'dokument', id: 'D1' }]);
  assert.equal(anh.map(v.anhangText).join('\n'), 'druck|ava.lv|L1\nx83|L1\ndokument|D1');
  assert.deepEqual(v.pakete([{ id: '1', werte: { an: 'a@b.de', stand: 'wartet', art: 'mitteilung', anhaenge: 'x83|L1' } }], new Date(), {}).pakete[0]!.anhaenge, [{ art: 'x83', id: 'L1' }]);
  const x = lvAlsX83({ nummer: '03', name: 'Rohbau' }, [{ id: 'p2', werte: { oz: '01.0020', kurztext: 'Mauerwerk', menge: 10, einheit: 'm²', ep: 50 } },
    { id: 'p1', werte: { oz: '01.0010', kurztext: 'Aushub', menge: 5, einheit: 'm³', ep: 20 } }, { id: 'n', werte: { oz: '01.0030', kurztext: 'Nachtrag', nachtrag: true } }], 'Tierheim');
  assert.equal(x.name, '03 Rohbau.X83');
  assert.ok(x.xml.indexOf('Aushub') < x.xml.indexOf('Mauerwerk') && !x.xml.includes('Nachtrag') && !x.xml.includes('<UP>'));
});

test('Versandstelle: Anhänge entstehen mit den Rechten der Person, die die Nachricht angelegt hat', async () => {
  const { anhaengeBauen, anlegerVon } = await import('../src/server/versand');
  const { db, weg } = await frischeDb();
  try {
    const { leitung, mit } = await leute(db);
    const [p, lv, n] = [randomUUID(), randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A', nummer: '24-07' } });
    await tun(db, leitung, { objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: p, nummer: '03', name: 'Rohbau' } });
    await tun(db, leitung, { objekt: 'lv_position', art: 'anlegen', werte: { lv, projekt: p, oz: '01.0010', kurztext: 'Aushub', menge: 5, einheit: 'm³' } });
    await tun(db, leitung, { objekt: 'nachricht', art: 'anlegen', objektId: n, werte: { an: 'a@b.de', betreff: 'Anfrage', text: 'x', art: 'mitteilung', stand: 'wartet', anhaenge: `x83|${lv}` } });
    const wer = await anlegerVon(db, n);
    assert.equal(wer?.id, leitung.id);
    const [x] = await anhaengeBauen(db, register, wer!, [{ art: 'x83', id: lv }]);
    assert.equal(x!.filename, '03 Rohbau.X83');
    assert.ok(String(x!.content).includes('Aushub') && String(x!.content).includes('24-07 Haus A'));
    await assert.rejects(anhaengeBauen(db, register, mit, [{ art: 'x83', id: lv }]), /gibt es nicht/, 'wer das LV nicht sieht, kann es nicht anhängen');
    // ein abgelegtes Dokument geht im Original mit (Speicher des Bauportals), nur für die, die es sehen dürfen
    const dok = randomUUID(), { mkdirSync, writeFileSync } = await import('node:fs');
    mkdirSync(path.join(process.env.DATEN_PFAD!, 'originale', p), { recursive: true });
    writeFileSync(path.join(process.env.DATEN_PFAD!, 'originale', p, 'abc-Detail.pdf'), '%PDF-1.4 Detail');
    await tun(db, leitung, { objekt: 'dokument', art: 'anlegen', objektId: dok, werte: { projekt: p, name: 'Detail.pdf', ort: 'bauportal', pfad: 'abc-Detail.pdf', bezug_objekt: 'lv', bezug: lv } });
    const [d] = await anhaengeBauen(db, register, wer!, [{ art: 'dokument', id: dok }]);
    assert.deepEqual([d!.filename, String(d!.content), d!.contentType], ['Detail.pdf', '%PDF-1.4 Detail', 'application/pdf']);
    await assert.rejects(anhaengeBauen(db, register, mit, [{ art: 'dokument', id: dok }]), /gibt es nicht/);
  } finally { await weg(); }
});

test('Ausschreibung: Volltextsuche – alle Worte in OZ, Kurz- oder Langtext; Treffer je LV', async () => {
  const s = await import('../src/module/ava/suche');
  const w = s.suchworte('  Putz  innen ');
  assert.ok(s.passt({ oz: '02.0010', kurztext: 'Innenputz', langtext: 'Kalkputz Q2' }, w));
  assert.ok(!s.passt({ kurztext: 'Außenputz' }, w));
  assert.ok(!s.passt({ kurztext: 'x' }, []), 'leere Suche trifft nichts');
  const P = [{ id: '1', werte: { lv: 'B', kurztext: 'Innenputz' } }, { id: '2', werte: { lv: 'A', kurztext: 'Putz innen' } }, { id: '3', werte: { lv: 'A', kurztext: 'Innenputz' } }, { id: '4', werte: { lv: 'C', kurztext: 'Estrich' } }];
  assert.deepEqual(s.trefferJeLv(P, w, [{ id: 'A' }, { id: 'B' }, { id: 'C' }]).map((t) => [t.lv, t.anzahl]), [['A', 2], ['B', 1]]);
});

test('LV-Überblick: Stufe, Inhalt und Hinweise nur bei Fehlendem oder naher Frist', async () => {
  const { lvLage } = await import('../src/module/ava/lvlage');
  const P: { id: string; werte: Record<string, string | number | boolean> }[] = [{ id: 't', werte: { art: 'titel', oz: '01' } }, { id: '1', werte: { art: 'normal', ep: 10 } }, { id: '2', werte: { art: 'bedarf' } }, { id: '3', werte: { art: 'normal' } },
    { id: 'v', werte: { art: 'vorbemerkung' } }, { id: 'n', werte: { art: 'normal', nachtrag: true } }];
  const A: { id: string; werte: Record<string, string> }[] = [{ id: 'a', werte: { angeschrieben: '2026-11-20' } }, { id: 'b', werte: { angeschrieben: '2026-11-20', eingang: '2026-11-26' } }];
  const l = lvLage({ abgabe: '2026-12-05' }, P, A, { vergeben: false, abgerechnet: 0, heute: '2026-11-27' });
  assert.equal(l.stufe, 1, 'Angebot da: Vergabe');
  assert.deepEqual([l.positionen, l.bedarf, l.titel, l.vorbemerkungen, l.angeschrieben, l.angebote], [3, 1, 1, 1, 2, 1]);
  assert.deepEqual(l.warnungen, ['Abgabe am 05.12.2026 · 1 ohne Rückmeldung', '1 Position ohne Preis']);
  const v = lvLage({ abgabe: '2027-02-01' }, P, A, { vergeben: true, abgerechnet: 0, heute: '2026-11-27' });
  assert.equal(v.stufe, 2); assert.deepEqual(v.warnungen, [], 'beauftragt und Frist weit: nichts Gelbes');
  assert.equal(lvLage({}, [], [], { vergeben: true, abgerechnet: 5, heute: '2026-11-27' }).stufe, 3);
});

test('LV-Gliederung: Gliederungspunkt eine Ebene höher oder tiefer, OZ danach neu', async () => {
  const { ebeneAendern, nummerieren, lvZeilen } = await import('../src/module/ava/lvbaum');
  const P = [['t1', '01', 'titel'], ['a', '01.0010', 'normal'], ['t2', '02', 'titel'], ['b', '02.0010', 'normal'], ['t3', '03', 'titel'], ['c', '03.0010', 'normal']]
    .map(([id, oz, art]) => ({ id: id!, werte: { oz: oz!, art: art! } }));
  const Z = lvZeilen(P);
  const tiefer = ebeneAendern(Z, 't2', 1)!;
  assert.deepEqual(Object.fromEntries(nummerieren(tiefer)), { t2: '01.01', b: '01.01.0010', t3: '02', c: '02.0010' });
  assert.equal(ebeneAendern(Z, 't1', 1), null, 'erster Punkt hat keinen davor');
  assert.equal(ebeneAendern(Z, 'a', 1), null, 'nur Gliederungspunkte');
  const neuZ = lvZeilen(P.map((x) => ({ ...x, werte: { ...x.werte, oz: nummerieren(tiefer).get(x.id) ?? x.werte.oz } })));
  // Unterpunkt 01.01 wieder hoch: hinter den Rest von 01 (Position a bleibt in 01)
  const hoch = ebeneAendern(neuZ, 't2', -1)!;
  assert.deepEqual(hoch.map((z) => z.id), ['t1', 'a', 't2', 'b', 't3', 'c']);
  assert.deepEqual(Object.fromEntries(nummerieren(hoch)), { t2: '02', b: '02.0010', t3: '03', c: '03.0010' });
  assert.equal(ebeneAendern(Z, 't1', -1), null, 'oberste Ebene');
});

test('Filter „enthält“ sucht im angezeigten Text (Name zur Kennung), Werte bleiben Kennungen', async () => {
  const f = await import('../src/kern/filterbedingung');
  const b = f.enthaeltDazu(f.LEER, 'gewerk', 'dachd');
  const titel = (_a: string, w: string) => ({ g1: 'Dachdecker', g2: 'Maler' } as Record<string, string>)[w] ?? w;
  assert.ok(f.erfuellt(b, () => ['g1'], titel));
  assert.ok(!f.erfuellt(b, () => ['g2'], titel));
  assert.ok(!f.erfuellt(b, () => ['g1']), 'ohne Titel nur die Kennung');
});

test('Erben: LV ← Projekt ← Büro – leer gilt die Ebene darüber, eigener Wert weicht ab; Druck und Rechnungen rechnen mit dem wirksamen Wert', async () => {
  const { wirksam, geerbt } = await import('../src/kern/erben');
  const { vertragsbedingungenText, bedingungenAus } = await import('../src/module/ava/rechnung');
  const lvM = register.modell('lv')!, projektM = register.modell('projekt')!, bueroM = register.modell('buero')!;
  // das Register hat Projekt und Büro um die Vorgaben ergänzt – mit denselben Namen, das Projekt erbt selbst vom Büro
  assert.ok(projektM.felder.some((f) => f.name === 'lv_vergabeart' && f.gruppe === 'Ausschreibung'));
  assert.ok(bueroM.felder.some((f) => f.name === 'lv_ve_prozent' && f.gruppe === 'Vorgaben für Ausschreibungen'));
  assert.equal(projektM.erben?.ebenen[0]?.objekt, 'buero');
  assert.ok(register.module.find((m) => m.id === 'projekte')!.objekte.find((o) => o.name === 'projekt')!.felder.some((f) => f.name === 'lv_vergabeart'), 'auch im Beipackzettel, den der Browser bekommt');
  // leer = geerbt (Anlegen setzt null, nicht die erste Option)
  const neu = pruefeWerte(lvM, { projekt: randomUUID(), name: 'Rohbau' }, true);
  assert.equal(neu.vergabeart, null); assert.equal(neu.nebenangebote, null);
  assert.equal(pruefeWerte(lvM, { vertragsart: '' }, false).vertragsart, null, 'leeren = zurück auf geerbt');
  const projekt = { lv_vertragsart: 'bgb', lv_strafe_prozent: 0.2 }, buero = { lv_vertragsart: 'vob', lv_ve_prozent: 5, lv_vb_energie: 'bauseits, kostenlos', lv_strafe_prozent: 0.3 };
  const w = wirksam(lvM, { ...neu, ve_prozent: 10 }, [projekt, buero]);
  assert.equal(w.werte.vertragsart, 'bgb'); assert.equal(w.herkunft.vertragsart, 0);
  assert.equal(w.werte.ve_prozent, 10); assert.equal(w.herkunft.ve_prozent, undefined, 'eigener Wert geht vor');
  assert.equal(w.werte.vb_energie, 'bauseits, kostenlos'); assert.equal(w.herkunft.vb_energie, 1);
  assert.equal(w.werte.strafe_prozent, 0.2, 'Projekt vor Büro');
  assert.equal(geerbt(lvM, lvM.felder.find((f) => f.name === 'name')!, [projekt, buero]), undefined, 'nur Felder mit „erbt“');
  assert.equal(bedingungenAus(w.werte).ve, 10);
  const t = vertragsbedingungenText(w.werte);
  assert.match(t.vertragsgrundlage!, /BGB/); assert.equal(t.energie, 'bauseits, kostenlos');
  assert.match(vertragsbedingungenText({ ma_prozent: 5 }).einbehalt!, /ablösbar/);
  assert.doesNotMatch(vertragsbedingungenText({ ma_prozent: 5, ma_abloesbar: false }).einbehalt!, /ablösbar/);
});

test('Nummerieren: Schema muss zum LV passen (Titelstufen, Titel je Stufe, Positionen je Titel), Beispiel wie bisher', async () => {
  const { maskePruefen, maskeBeispiel } = await import('../src/module/ava/lvbaum');
  const z = (id: string, ebene: number, titel: boolean, eltern: string | null) => ({ id, ebene, titel, oz: '', eltern });
  const zeilen = [z('t1', 0, true, null), z('t2', 1, true, 't1'), ...Array.from({ length: 12 }, (_, i) => z(`p${i}`, 2, false, 't2'))];
  assert.deepEqual(maskePruefen(zeilen, { titel: [2, 2], position: 4, schritt: 10 }), []);
  assert.match(maskePruefen(zeilen, { titel: [2], position: 4, schritt: 10 })[0]!, /2 Titelstufen/);
  assert.match(maskePruefen(zeilen, { titel: [2, 2], position: 2, schritt: 10 })[0]!, /12 Positionen/);
  assert.deepEqual(maskeBeispiel({ titel: [2, 2, 2, 2], position: 4, schritt: 10 }), { titel: ['01', '02', '03', '04'], positionen: ['0010', '0020', '0030'] });
});

test('Neue Position: direkt unter der markierten (Nachbarn rücken auf, wenn keine OZ frei ist), ohne Markierung ans Ende der Ebene', async () => {
  const { positionEinfuegen, lvZeilen } = await import('../src/module/ava/lvbaum');
  const m = { titel: [2], position: 4, schritt: 10 };
  const Z = lvZeilen([['t', '01', 'titel'], ['a', '01.0010', 'normal'], ['b', '01.0011', 'normal'], ['c', '01.0020', 'normal'], ['u', '02', 'titel']].map(([id, oz, art]) => ({ id: id!, werte: { oz: oz!, art: art! } })));
  const r = positionEinfuegen(Z, { nach: 'a' }, m, 'neu');
  assert.deepEqual(Object.fromEntries(r), { neu: '01.0020', b: '01.0030', c: '01.0040' }, 'kein Platz zwischen 0010 und 0011: neue an zweiter Stelle, danach rücken auf');
  assert.deepEqual(Object.fromEntries(positionEinfuegen(Z, { nach: 'b' }, m, 'neu')), { neu: '01.0015' }, 'Platz da: dazwischen, nichts rückt');
  assert.deepEqual(Object.fromEntries(positionEinfuegen(Z, { nach: 't' }, m, 'neu')), { neu: '01.0005' }, 'unter dem Titel: als erste darin');
  assert.deepEqual(Object.fromEntries(positionEinfuegen(Z, { amEnde: 't' }, m, 'neu')), { neu: '01.0030' }, 'ohne Markierung: ans Ende der Ebene');
  assert.deepEqual(Object.fromEntries(positionEinfuegen(Z, { amEnde: 'u' }, m, 'neu')), { neu: '02.0010' }, 'leerer Titel: erste darin');
});

test('Neuer Titel hinter einer Position: hinter deren Titel auf seiner Ebene, die Titel danach rücken mit allem darunter auf', async () => {
  const { einfuegeStelle, lvZeilen } = await import('../src/module/ava/lvbaum');
  const Z = lvZeilen([['t', '01', 'titel'], ['a', '01.0010', 'normal'], ['u', '02', 'titel'], ['b', '02.0010', 'normal']].map(([id, oz, art]) => ({ id: id!, werte: { oz: oz!, art: art! } })));
  assert.deepEqual(Object.fromEntries(einfuegeStelle(Z, 'a', true, { titel: [2], position: 4, schritt: 10 }, 'neu')), { neu: '02', u: '03', b: '03.0010' });
});

test('Projektdaten: Bauherr:in als Kontakt – Text aus der Übernahme wird einmal zugeordnet (vorhandener Kontakt oder neu)', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { bauherrZuordnen } = await import('../src/server/grundausstattung');
    const { admin } = await leute(db);
    const k = randomUUID(), p1 = randomUUID(), p2 = randomUUID();
    await tun(db, admin, { objekt: 'kontakt', art: 'anlegen', objektId: k, werte: { name: 'Stadt Essen', art: 'behoerde' } });
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p1, werte: { name: 'Tierheim', bauherr: 'stadt essen' } });
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p2, werte: { name: 'Haus A', bauherr: 'Familie  Muster' } });
    assert.equal(await bauherrZuordnen(db, register), 2);
    const p = (id: string) => db.query('select bauherrschaft, bauherr from o_projekt where id = $1', [id]).then((r) => r.rows[0]);
    assert.deepEqual(await p(p1), { bauherrschaft: k, bauherr: '' }, 'vorhandener Kontakt (Groß/klein egal)');
    const neu = (await p(p2)).bauherrschaft as string;
    assert.equal((await db.query('select name, art from o_kontakt where id = $1', [neu])).rows[0].name, 'Familie Muster', 'neuer Kontakt als Bauherr:in');
    assert.equal(await bauherrZuordnen(db, register), 0, 'nur einmal');
  } finally { await weg(); }
});

test('Neustart mit vorhandenen Daten: das Schema anlegen schreibt nie in die Tabellen (Rechte und Protokoll gelten)', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const p = randomUUID();
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus' } });
    const lv = randomUUID(), r1 = randomUUID(), r2 = randomUUID();
    await tun(db, admin, { objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: p, name: 'Rohbau', vertragsart: '' } });
    // Rechnungen von vor dem 09.12.2026 (ohne laufende Nummer): die Umstellung beim Start nummeriert sie – das lehnte die Rechteprüfung ab (v0.1.147)
    await tun(db, admin, { objekt: 'rechnung', art: 'anlegen', objektId: r1, werte: { projekt: p, lv, art: 'abschlag', datum: '2026-12-01' } });
    await tun(db, admin, { objekt: 'rechnung', art: 'anlegen', objektId: r2, werte: { projekt: p, lv, art: 'abschlag', datum: '2026-11-01' } });
    await db.query("begin; select set_config('bp.system', 'an', true); update o_rechnung set lfd = ''; commit");
    await schemaAnlegen(db, register);
    await grundausstattung(db, register);
    const lfd = async (id: string) => String((await db.query('select lfd from o_rechnung where id = $1', [id])).rows[0].lfd);
    assert.deepEqual([await lfd(r1), await lfd(r2)], ['1', '2'], 'Reihenfolge des Anlegens, nicht das Datum');
  } finally { await weg(); }
});

test('Nummern nach dem Zurückholen (29.12.2026): keine LV-Nr. doppelt, eine Rechnung steht wieder an ihrer Stelle', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db), [p, a, b, r1, r2] = Array.from({ length: 5 }, () => randomUUID()) as [string, string, string, string, string];
    const nr = async (objekt: string, feld: string, id: string) => String((await db.query(`select ${feld} as n from o_${objekt} where id = $1`, [id])).rows[0].n);
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus' } });
    await tun(db, admin, { objekt: 'lv', art: 'anlegen', objektId: a, werte: { projekt: p, name: 'Rohbau' } });
    await tun(db, admin, { objekt: 'lv', art: 'loeschen', objektId: a });
    await tun(db, admin, { objekt: 'lv', art: 'anlegen', objektId: b, werte: { projekt: p, name: 'Dach' } });
    assert.deepEqual([await nr('lv', 'nummer', a), await nr('lv', 'nummer', b)], ['01', '01']);
    await assert.rejects(tun(db, admin, { objekt: 'lv', art: 'wiederherstellen', objektId: a }), /LV-Nr\. 01 trägt inzwischen ein anderer Eintrag.*frei ist 02/);
    await tun(db, admin, { objekt: 'lv', objektId: b, werte: { nummer: '02' } });
    await tun(db, admin, { objekt: 'lv', art: 'wiederherstellen', objektId: a });
    await tun(db, admin, { objekt: 'rechnung', art: 'anlegen', objektId: r1, werte: { projekt: p, lv: a, art: 'abschlag' } });
    await tun(db, admin, { objekt: 'rechnung', art: 'loeschen', objektId: r1 });
    await tun(db, admin, { objekt: 'rechnung', art: 'anlegen', objektId: r2, werte: { projekt: p, lv: a, art: 'abschlag' } });
    await tun(db, admin, { objekt: 'rechnung', art: 'wiederherstellen', objektId: r1 });
    assert.deepEqual([await nr('rechnung', 'lfd', r1), await nr('rechnung', 'lfd', r2)], ['1', '2'], 'die Nummer im Papierkorb zählt mit');
  } finally { await weg(); }
});

test('Größe eigener Projekte (24.12.2026): kommt vom Server, je Projekt die gültige Version, nur was die Person sehen darf', async () => {
  const { projektgroessen } = await import('../src/server/gebaeudemodell');
  const { db, weg } = await frischeDb();
  try {
    const { admin, bau } = await leute(db);
    const p = randomUUID(), q = randomUUID();
    for (const [id, name] of [[p, 'Haus'], [q, 'Halle']] as const) await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: id, werte: { name } });
    const version = async (projekt: string, name: string, bgf: number) => { const v = randomUUID();
      await tun(db, admin, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt, bereich: 'gebaeudemodell', name } });
      await tun(db, admin, { objekt: 'gebaeude', art: 'anlegen', objektId: randomUUID(), werte: { projekt, version: v, name, nutzung: 'efh', bgf } }); return v; };
    await version(p, 'alt', 999); const neu = await version(p, 'neu', 200); await version(q, 'Halle', 200);
    await tun(db, admin, { objekt: 'version', art: 'aendern', objektId: neu, werte: { gueltig: true } });
    const alle = await projektgroessen(db, admin);
    assert.deepEqual(alle, { [p]: { art: 'efh', m2: 200, geschaetzt: false }, [q]: { art: 'efh', m2: 200, geschaetzt: false } });
    const mitglied = randomUUID(); await tun(db, admin, { objekt: 'projekt_mitglied', art: 'anlegen', objektId: mitglied, werte: { projekt: p, benutzer: bau.id } });
    assert.deepEqual(Object.keys(await projektgroessen(db, bau)), [p], 'nur die Projekte, in denen man mitarbeitet');
  } finally { await weg(); }
});

test('Baukosten ohne eigene Menge (24.12.2026): Was von Hand dastand, bleibt im festgehaltenen Stand und in der Notiz der Version', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const p = randomUUID(), g = randomUUID(), v = randomUUID(), b = randomUUID(), k = randomUUID(), a1 = randomUUID(), a2 = randomUUID();
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus' } });
    await tun(db, admin, { objekt: 'version', art: 'anlegen', objektId: g, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Entwurf' } });
    await tun(db, admin, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'baukosten', name: 'Schätzung', notiz: 'erster Wurf' } });
    await tun(db, admin, { objekt: 'bauteil', art: 'anlegen', objektId: b, werte: { projekt: p, version: g, name: 'Außenwand EG', menge: 100, einheit: 'm2' } });
    const stand = [{ schluessel: b, name: 'Außenwand EG', menge: 100 }, { schluessel: 'xl:1', name: 'Betrag', menge: 1 }];
    await tun(db, admin, { objekt: 'kostenermittlung', art: 'anlegen', objektId: k, werte: { projekt: p, version: v, stand: JSON.stringify(stand) } });
    await tun(db, admin, { objekt: 'kostenansatz', art: 'anlegen', objektId: a1, werte: { projekt: p, version: v, schluessel: b, ep: 50 } });
    await tun(db, admin, { objekt: 'kostenansatz', art: 'anlegen', objektId: a2, werte: { projekt: p, version: v, schluessel: 'xl:1' } });
    // so stand es vorher da: die Menge am Kostenansatz
    await db.query(`begin; select set_config('bp.system', 'an', true); alter table o_kostenansatz add column menge double precision;
      update o_kostenansatz set menge = 120.5 where id = '${a1}'; update o_kostenansatz set menge = 3 where id = '${a2}'; commit`);
    await schemaAnlegen(db, register);
    await schemaAnlegen(db, register);   // beim nächsten Start geschieht nichts mehr
    const eine = async (sql: string, id: string) => (await db.query(sql, [id])).rows[0];
    assert.deepEqual(JSON.parse((await eine('select stand from o_kostenermittlung where id = $1', k)).stand).map((z: { menge: number }) => z.menge), [120.5, 3]);
    assert.equal((await eine('select notiz from o_version where id = $1', v)).notiz, 'erster Wurf\nMenge von Hand in den Baukosten (bis 24.12.2026): Außenwand EG 120,5 statt 100 m2');
    assert.deepEqual([await eine('select ep, geloescht from o_kostenansatz where id = $1', a1), await eine('select ep, geloescht from o_kostenansatz where id = $1', a2)], [{ ep: 50, geloescht: false }, { ep: null, geloescht: true }]);
    assert.equal((await eine('select menge from o_bauteil where id = $1', b)).menge, 100, 'das Gebäudemodell bleibt, wie es ist');
  } finally { await weg(); }
});

test('Umstellung (24.12.2026): Die Antwortfelder des früheren Assistenten gehen, was jemand eingetragen hatte, steht in der Notiz des Gebäudes', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db), [p, v, g, leer, t] = Array.from({ length: 5 }, () => randomUUID()) as [string, string, string, string, string];
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus' } }); await tun(db, admin, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Entwurf' } });
    for (const [id, name] of [[g, 'Haus A'], [leer, 'Haus B']] as const) await tun(db, admin, { objekt: 'gebaeude', art: 'anlegen', objektId: id, werte: { projekt: p, version: v, name, tragwerk: 'massiv', ...(id === g ? { notiz: 'mit Garten' } : {}) } });
    await tun(db, admin, { objekt: 'gebaeudeteil', art: 'anlegen', objektId: t, werte: { projekt: p, version: v, gebaeude: g, name: 'Anbau', lage: 'anbau' } });
    await db.query(`begin; select set_config('bp.system', 'an', true); alter table o_gebaeude add column fassade text default '', add column bereiche text default '', add column anbau_flaeche double precision, add column aufzug boolean default false; alter table o_gebaeudeteil add column tragwerk text default '';
      update o_gebaeude set fassade = 'wdvs', bereiche = 'dach,fenster', anbau_flaeche = 24.5, aufzug = true, _stand = _stand || '{"fassade": {"seq": 1}}' where id = '${g}'; update o_gebaeudeteil set tragwerk = 'holzrahmen' where id = '${t}'; commit`);
    await schemaAnlegen(db, register); await schemaAnlegen(db, register);   // beim nächsten Start geschieht nichts mehr
    const eine = async (id: string) => (await db.query('select * from o_gebaeude where id = $1', [id])).rows[0];
    assert.equal((await eine(g)).notiz, 'mit Garten\nAngaben aus dem früheren Assistenten: Was wird im Bestand erneuert: Dach, Fenster, Außentüren · Aufzug: ja · Anbau: Wohn-/Nutzfläche in m²: 24,5 · Fassade: WDVS mit Putz\nAnbau: Tragwerk: Holzrahmenbau');
    assert.ok(!(await eine(leer)).notiz, 'nichts eingetragen: keine Notiz'); assert.ok(!('fassade' in (await eine(g))) && !('fassade' in (await eine(g))._stand)); assert.equal((await eine(g)).tragwerk, 'massiv', 'das Tragwerk gilt weiter für das ganze Haus');
  } finally { await weg(); }
});

test('Umstellung (27.12.2026): Die Art „eigenes neues Gebäude“ am Gebäudeteil geht, der Teil bleibt und die Notiz des Gebäudes sagt es', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db), [p, v, g, t, anbau] = Array.from({ length: 5 }, () => randomUUID()) as [string, string, string, string, string];
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Hof' } }); await tun(db, admin, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Entwurf' } });
    await tun(db, admin, { objekt: 'gebaeude', art: 'anlegen', objektId: g, werte: { projekt: p, version: v, name: 'Vorderhaus', notiz: 'mit Garten' } });
    for (const [id, name, lage] of [[t, 'Remise', ''], [anbau, 'Anbau', 'anbau']] as const) await tun(db, admin, { objekt: 'gebaeudeteil', art: 'anlegen', objektId: id, werte: { projekt: p, version: v, gebaeude: g, name, lage } });
    await assert.rejects(tun(db, admin, { objekt: 'gebaeudeteil', art: 'aendern', objektId: t, werte: { lage: 'neu' } }));
    await db.query(`begin; select set_config('bp.system', 'an', true); update o_gebaeudeteil set lage = 'neu' where id = '${t}'; commit`);
    await schemaAnlegen(db, register); await schemaAnlegen(db, register);   // beim nächsten Start geschieht nichts mehr
    const teile = (await db.query('select name, lage, geloescht from o_gebaeudeteil order by name')).rows;
    assert.deepEqual(teile.map((x) => [x.name, x.lage, x.geloescht]), [['Anbau', 'anbau', false], ['Remise', '', false]]);
    assert.match((await db.query('select notiz from o_gebaeude where id = $1', [g])).rows[0].notiz, /^mit Garten\nRemise: war bis 27\.12\.2026 als „eigenes neues Gebäude“ eingetragen\.[^\n]*$/);
  } finally { await weg(); }
});

test('Erledigt am (06.12.2026): beim Abhaken heute, ein mitgebrachtes Datum gilt; Erledigtes von früher ohne Datum bekommt es beim Start aus dem Protokoll', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const a = randomUUID(), b = randomUUID(), c = randomUUID(), heute = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Berlin' });
    await tun(db, admin, { objekt: 'aufgabe', art: 'anlegen', objektId: a, werte: { titel: 'abgehakt' } });
    await tun(db, admin, { objekt: 'aufgabe', art: 'aendern', objektId: a, werte: { erledigt: true } });
    await tun(db, admin, { objekt: 'aufgabe', art: 'anlegen', objektId: b, werte: { titel: 'früher erledigt', erledigt: true, erledigt_am: '2026-11-30' } });
    await tun(db, admin, { objekt: 'aufgabe', art: 'anlegen', objektId: c, werte: { titel: 'alt, ohne Datum', erledigt: true, erledigt_am: '' } });
    const am = async (id: string) => String((await db.query('select erledigt_am from o_aufgabe where id = $1', [id])).rows[0].erledigt_am ?? '');
    assert.equal(await am(a), heute, 'Haken an: heute');
    assert.equal(await am(b), '2026-11-30', 'mitgebrachtes Datum gilt');
    assert.equal(await am(c), '', 'wie früher: ohne Datum');
    await grundausstattung(db, register);
    assert.equal(await am(c), heute, 'beim Start aus dem Protokoll nachgetragen');
    assert.equal(await am(b), '2026-11-30', 'vorhandenes Datum bleibt');
  } finally { await weg(); }
});

test('Datum: tippen wie man schreibt (27.11.2026, 27.11., +2w, heute), Vorschläge rechnen ab einem anderen Feld, Monatsende bleibt im Monat', async () => {
  const { datumAusText, datumPlus, datumText } = await import('../src/kern/datum');
  const heute = new Date(2026, 10, 27);
  assert.equal(datumAusText('27.11.2026', heute), '2026-11-27');
  assert.equal(datumAusText('3.1.27', heute), '2027-01-03');
  assert.equal(datumAusText('24.12.', heute), '2026-12-24');
  assert.deepEqual(['12.1.', '5.6.', '1.5.'].map((t) => datumAusText(t, heute)), ['2027-01-12', '2026-06-05', '2027-05-01'], 'ohne Jahr: der nächstliegende');
  assert.equal(datumAusText('28.12.', new Date(2027, 0, 3)), '2026-12-28');
  assert.equal(datumAusText('29.2.', heute), null);
  assert.equal(datumAusText('+2w', heute), '2026-12-11');
  assert.equal(datumAusText('heute', heute), '2026-11-27');
  assert.equal(datumAusText('2026-02-30', heute), null, 'kein gültiger Tag');
  assert.equal(datumAusText('', heute), '');
  assert.equal(datumPlus('2027-01-31', { monate: 1 }), '2027-02-28');
  assert.equal(datumText('2026-11-27'), '27.11.2026');
  assert.equal(pruefeWerte(register.modell('lv')!, { abgabe: '2026-12-10' }, false).abgabe, '2026-12-10');
  assert.throws(() => pruefeWerte(register.modell('lv')!, { abgabe: '10.12.2026' }, false), 'gespeichert wird JJJJ-MM-TT – umwandeln tut das Eingabefeld');
});

test('Bauzeitenplan: Teil einer unterbrochenen Leistung einzeln ziehen – verschieben, Anfang, Ende; die anderen Teile bleiben stehen', async () => {
  const { teilAendern } = await import('../src/module/bauzeitenplan/bearbeiten');
  const ab = [{ dauer: 5, pause: 0 }, { dauer: 3, pause: 4 }, { dauer: 2, pause: 3 }];
  assert.deepEqual(teilAendern(ab, 1, 'schieben', 2), { abschnitte: [{ dauer: 5, pause: 0 }, { dauer: 3, pause: 6 }, { dauer: 2, pause: 1 }], anfang: 0 });
  assert.deepEqual(teilAendern(ab, 0, 'schieben', 1), { abschnitte: [{ dauer: 5, pause: 0 }, { dauer: 3, pause: 3 }, { dauer: 2, pause: 3 }], anfang: 1 }, 'erster Teil: der Anfang wandert');
  assert.deepEqual(teilAendern(ab, 1, 'anfang', -2), { abschnitte: [{ dauer: 5, pause: 0 }, { dauer: 5, pause: 2 }, { dauer: 2, pause: 3 }], anfang: 0 });
  assert.deepEqual(teilAendern(ab, 2, 'ende', 4), { abschnitte: [{ dauer: 5, pause: 0 }, { dauer: 3, pause: 4 }, { dauer: 6, pause: 3 }], anfang: 0 });
  assert.equal(typeof teilAendern(ab, 1, 'schieben', 3), 'string', 'Teile würden sich berühren');
  assert.equal(typeof teilAendern(ab, 2, 'anfang', 2), 'string', 'kein Teil ohne Tag');
});

test('Türliste prüfen: doppelte Nummer, fehlende Maße, Absturzsicherung, Brandschutztür ohne Türschließer, 2. Rettungsweg – Maße in m oder mm', async () => {
  const { tuerPruefen } = await import('../src/module/ava/tuerpruefung');
  const zeilen: Werte[] = [
    { nr: 'T01', art: 'Innentür', raumname: 'Flur', b: 885, h: 2135, din: 'DIN L' },
    { nr: 'T01', art: 'Brandschutztür', raumname: 'Technik', b: 1.01, h: 2.135, din: 'DIN R', brand: 'T30', ausstattung: 'licht' },
    { nr: 'F01', art: 'Fenster', geschoss: 'OG', raumname: 'Bad', b: 0.8, h: 1.0, bruestung: 0.6, bem: 'zweiter Rettungsweg' },
    { nr: 'F02', art: 'Fenster', raumname: 'Küche', geschoss: 'EG', b: 1.26, h: 1.38, bruestung: 0.9 },
  ];
  const t = (i: number) => tuerPruefen(zeilen[i]!, zeilen).map((b) => `${b.stufe === 'warnung' ? '⚠' : 'ℹ'} ${b.text}`);
  assert.ok(t(0).includes('⚠ Nr. T01 kommt mehrfach vor'));
  assert.ok(t(1).some((x) => /T30: .*Obentürschließer fehlt/.test(x)) && t(1).some((x) => /Brandschutzverglasung/.test(x)));
  assert.ok(t(2).some((x) => /Absturzsicherung prüfen/.test(x)) && t(2).some((x) => /2\. Rettungsweg: 0,80 × 1,00 m/.test(x)));
  assert.deepEqual(t(3), [], 'ein vollständiges Fenster im EG ist plausibel');
  assert.ok(tuerPruefen({ nr: 'T09', art: 'Innentür', raumname: 'WC' }, []).some((b) => b.text === 'Breite oder Höhe fehlt'));
});

test('Türliste ins LV wie bisher: Obertitel über den Gruppen, ausführlicher Langtext ohne Systembeschreibung, links/rechts zusammen', async () => {
  const { tuerenInsLv, insLvArt } = await import('../src/module/ava/tueren');
  const T = [{ id: '1', werte: { liste: 'L', nr: 'T01', art: 'Innentür', din: 'DIN L', b: 885, h: 2135 } as Werte }, { id: '2', werte: { liste: 'L', nr: 'T02', art: 'Innentür', din: 'DIN R', b: 885, h: 2135 } as Werte }];
  const art = insLvArt({ lv_text: 'lang', obertitel: 'Türen Haus B', din_zusammen: true });
  const p = tuerenInsLv(T, 'L', art);
  assert.deepEqual(p.map((z) => [z.schluessel.split('|').length, z.art]), [[1, 'titel'], [2, 'titel'], [3, 'normal']], 'Obertitel (Schlüssel = Liste), darunter die Gruppe, eine Position für L und R');
  assert.equal(p[0]!.kurztext, 'Türen Haus B');
  assert.ok(!p.some((z) => z.art === 'hinweis') && /885 × 2135/.test(p[2]!.kurztext) && p[2]!.menge === 2, 'ausführlich: ohne Systembeschreibung, Maße im Kurztext');
  assert.equal(tuerenInsLv(T, 'L', insLvArt({})).filter((z) => z.art === 'normal').length, 2, 'ab Werk: links und rechts getrennt');
});

test('Text ↔ Wert wie in Excel: Auswahl nach Titel, DIN L aus „L“, Ja/Nein aus „x“, Mehrfach aus Stichwörtern, Zahl mit Komma; Reihe zählt hoch; Zwischenablage mit Tabulatoren', async () => {
  const { wertAusText, reiheFortsetzen, tabellenText, alsTabellenText } = await import('../src/kern/werttext');
  const f = (name: string) => register.modell('tuer')!.felder.find((x) => x.name === name)!;
  assert.equal(wertAusText(f('din'), 'l'), 'DIN L');
  assert.equal(wertAusText(f('art'), 'innentür'), 'Innentür');
  assert.equal(wertAusText(f('art'), 'Sonderbau'), 'Sonderbau', 'eigene Werte erlaubt');
  assert.equal(wertAusText(f('b'), '1.260,5'), 1260.5);
  assert.equal(wertAusText(f('b'), 'abc'), undefined, 'passt nicht');
  assert.equal(wertAusText(f('ausstattung'), 'Lichtausschnitt, Obentür'), 'licht,otsch');
  assert.deepEqual(reiheFortsetzen(['T 07'], 3), ['T 08', 'T 09', 'T 10']);
  assert.deepEqual(reiheFortsetzen(['2', '4'], 2), ['6', '8']);
  assert.deepEqual(reiheFortsetzen(['Flur'], 2), ['Flur', 'Flur']);
  assert.deepEqual(tabellenText('a\tb\n"c\nd"\te\n'), [['a', 'b'], ['c\nd', 'e']]);
  assert.equal(alsTabellenText([['a', 'x\ty']]), 'a\t"x\ty"');
});

test('Ablageordner: immer nur ein Vorschlag – fest in der Verwaltung vor gemerkter Wahl im Projekt vor Büro vor ab Werk (wie A481); Platzhalter', async () => {
  const { ablageordner, ordnerEinsetzen, wahlBezug } = await import('../src/kern/ablageordner');
  const rolle = register.ablagerolle('rechnungspruefung')!;
  const p = { projekt: 'A481', firma: 'Müller/Söhne GmbH', datum: '2026-11-27' };
  assert.deepEqual(ablageordner(rolle, {}, p), { ordner: 'A481 4. Durchführung/Rechnungsprüfung/Müller-Söhne GmbH', herkunft: 'werk', muster: rolle.ordner }, 'ab Werk wie A481, „/“ im Namen wird „-“');
  assert.equal(ablageordner(rolle, { regel: { ordner: 'Rechnungen/{firma}', fest: false } }, p).herkunft, 'buero');
  assert.deepEqual(ablageordner(rolle, { regel: { ordner: 'Rechnungen/{firma}', fest: false }, wahl: 'Sonder/Müller' }, p).ordner, 'Sonder/Müller', 'gemerkte Wahl des Projekts schlägt die Vorgabe des Büros');
  assert.deepEqual(ablageordner(rolle, { regel: { ordner: 'Rechnungen/{firma}', fest: true }, wahl: 'Sonder/Müller' }, p).herkunft, 'fest', 'fest in der Verwaltung schlägt alles');
  assert.equal(ablageordner(rolle, { regel: { ordner: '  ', fest: true } }, p).herkunft, 'werk', 'leer eingestellt: ab Werk');
  assert.equal(ordnerEinsetzen('{projekt} 2. Ausschreibung/Angebote/Angebote {gewerk}', { projekt: 'A481' }), 'A481 2. Ausschreibung/Angebote/Angebote', 'fehlender Platzhalter fällt samt Leerzeichen weg');
  assert.equal(wahlBezug(rolle.ordner, { firma: 'k1', gewerk: 'Maler' }), 'k1', 'gemerkt je Firma');
  assert.equal(wahlBezug(register.ablagerolle('angebote')!.ordner, { firma: 'k1', gewerk: 'Maler' }), 'Maler', 'gemerkt je Gewerk');
  // jede Dokumentart und jeder ablegende Ausdruck nennt eine Rolle; die geprüfte Rechnung ersetzt ihre ältere Fassung
  for (const d of register.module.flatMap((m) => m.dokumentarten ?? [])) assert.ok(register.ablagerolle(d.rolle), d.art);
  const freigabe = register.ausdrucke.find((a) => a.id === 'ava.freigabe')!;
  assert.ok(freigabe.rolle === 'rechnungspruefung' && freigabe.ersetzen);
  assert.deepEqual(['stundenlohn', 'abnahme', 'fachunternehmer', 'pruefbericht', 'bescheid', 'protokoll', 'bauvertrag', 'honorar', 'kva', 'lieferschein', 'skizze']
    .filter((a) => !register.module.some((m) => m.dokumentarten?.some((d) => d.art === a))), [], 'die elf neuen Arten aus A481 (E2)');
});

test('Bieter-Wahl: Gewerk der Firma passt zum VOB/C-Namen über Wortstämme (Dachdecker ↔ Dachdeckungsarbeiten, Sanitär ↔ Wasser)', async () => {
  const { gewerkPasst } = await import('../src/module/ava/gewerkpasst');
  assert.ok(gewerkPasst('Dachdecker', 'Dachdeckungs- und Dachabdichtungsarbeiten'));
  assert.ok(gewerkPasst('Fliesenleger', 'Fliesen- und Plattenarbeiten'));
  assert.ok(gewerkPasst('Heizung/Sanitär', 'Gas-, Wasser- und Entwässerungsanlagen innerhalb von Gebäuden'));
  assert.ok(gewerkPasst('Rohbau', 'Mauerarbeiten') && gewerkPasst('Schreiner', 'Tischlerarbeiten'));
  assert.ok(!gewerkPasst('Maler', 'Dachdeckungs- und Dachabdichtungsarbeiten') && !gewerkPasst('Tischler', 'Metallbauarbeiten') && !gewerkPasst('', 'Mauerarbeiten'));
});

test('LV: was zur Summe zählt – Bedarf nur „mit Gesamtpreis“, entfallene nie; derselbe Merktext im Ausdruck', async () => {
  const { zaehltZurSumme, merktext } = await import('../src/kern/lvarten');
  assert.ok(zaehltZurSumme({ art: 'normal' }) && zaehltZurSumme({ art: 'pauschal' }) && zaehltZurSumme({}));
  assert.ok(!zaehltZurSumme({ art: 'bedarf' }) && zaehltZurSumme({ art: 'bedarf', mit_gp: true }));
  assert.ok(!zaehltZurSumme({ art: 'alternativ', mit_gp: true }) && !zaehltZurSumme({ art: 'normal', entfaellt: true }) && !zaehltZurSumme({ art: 'titel' }));
  assert.equal(merktext({ art: 'bedarf', mit_gp: true }), 'Bedarfsposition – mit Gesamtpreis');
  assert.equal(merktext({ art: 'normal', entfaellt: true }), 'Position entfällt');
});

test('LV aus einer Datei: Zeilen, Positionsblöcke mit Menge und Preisen, Titel, Kopfzeilen fallen weg, Preise nach OZ zuordnen', async () => {
  const { zeilenAus, lvAusZeilen, gliederung, alsTabelle, zahlAus } = await import('../src/module/ava/lvlesen');
  const { lvAusTabelle, preiseAusTabelle } = await import('../src/module/ava/lvexcel');
  // Seite aus Zeilen „Spalten“ wie im Dokument: OZ links (x 0.08), Text ab 0.18, Menge/EH/Preise rechts
  const seite = (zeilen: [number, string][][]) => ({ bild: null, woerter: zeilen.flatMap((z, k) => z.map(([x, t]) => [x, 0.05 + k * 0.02, x + 0.05, 0.062 + k * 0.02, t] as [number, number, number, number, string])) });
  const kopf: [number, string][] = [[0.08, 'Muster'], [0.2, 'GmbH'], [0.7, 'Leistungsverzeichnis']];
  const s1 = seite([kopf,
    [[0.08, '01'], [0.18, 'Erdarbeiten']],
    [[0.08, '01.0010'], [0.18, 'Oberboden'], [0.28, 'abtragen'], [0.5, '120,00'], [0.56, 'm2'], [0.7, '4,50'], [0.85, '540,00']],
    [[0.18, 'Dicke'], [0.24, '20'], [0.28, 'cm,'], [0.32, 'seitlich'], [0.4, 'lagern']],
    [[0.08, '01.0020'], [0.18, 'Baugrube'], [0.3, 'ausheben'], [0.5, '1.250,5'], [0.58, 'm³']],
    [[0.18, 'Übertrag'], [0.85, '540,00']]]);
  const s2 = seite([kopf, [[0.08, '02'], [0.18, 'Mauerarbeiten']], [[0.08, '02.0010'], [0.18, 'Wand'], [0.24, '24'], [0.3, 'cm'], [0.5, '3'], [0.55, 'Stk']]]);
  const s3 = seite([kopf, [[0.08, '02.0020'], [0.18, 'Sturz'], [0.5, '1'], [0.55, 'psch']]]);
  const z = zeilenAus([s1, s2, s3]);
  assert.equal(z[2]!.text, '01.0010 Oberboden abtragen 120,00 m2 4,50 540,00');
  const v = lvAusZeilen(z, 3);
  assert.deepEqual(v.map((x) => [x.art, x.oz, x.kurztext]), [['titel', '01', 'Erdarbeiten'], ['normal', '01.0010', 'Oberboden abtragen'], ['normal', '01.0020', 'Baugrube ausheben'],
    ['titel', '02', 'Mauerarbeiten'], ['normal', '02.0010', 'Wand 24 cm'], ['normal', '02.0020', 'Sturz']]);
  assert.deepEqual([v[1]!.menge, v[1]!.einheit, v[1]!.ep, v[1]!.gp, v[1]!.langtext], [120, 'm²', 4.5, 540, 'Dicke 20 cm, seitlich lagern']);
  assert.deepEqual([v[2]!.menge, v[2]!.einheit, v[5]!.einheit], [1250.5, 'm³', 'psch']);
  assert.ok(!v.some((x) => /Muster|Übertrag/.test(x.kurztext + x.langtext)), 'Kopfzeile und Übertrag fallen weg');
  assert.deepEqual(gliederung(v).map((g) => g.eltern), [null, 0, 0, null, 3, 3]);
  // weiter wie beim Excel-Einlesen: dieselbe Tabelle, derselbe Weg
  const lv = lvAusTabelle(alsTabelle(v, { mengen: true, preise: true }), [{ id: 'x', werte: { oz: '02.0020' } }]);
  assert.deepEqual([lv.titel, lv.positionen, lv.doppelt], [2, 3, ['02.0020']]);
  assert.deepEqual([lv.zeilen[1]!.menge, lv.zeilen[1]!.einheit, lv.zeilen[1]!.ep, lv.zeilen[1]!.langtext, lv.zeilen[0]!.art], [120, 'm²', 4.5, 'Dicke 20 cm, seitlich lagern', 'titel']);
  assert.equal(lvAusTabelle(alsTabelle(v, { mengen: false, preise: false })).zeilen[1]!.menge, null);
  assert.deepEqual(preiseAusTabelle(alsTabelle(v, { mengen: false, preise: true }), [{ id: 'a', werte: { oz: '1.10', art: 'normal' } }, { id: 'b', werte: { oz: '02.0010', art: 'normal' } }]).preise, [{ position: 'a', ep: 4.5 }]);
  assert.deepEqual([zahlAus('1.234,56'), zahlAus('12,5'), zahlAus('120'), zahlAus('abc')], [1234.56, 12.5, 120, null]);
});

test('Angebot aus PDF wie bisher: Spaltenköpfe, Menge vor dem Text, OZ „01. .1“, Summenzeilen der Titel, % als Pauschale, Einheit im Langtext bleibt', async () => {
  const { zeilenAus, lvAusZeilen } = await import('../src/module/ava/lvlesen');
  // Wörter einer Zeile an x-Stellen (Anteil der Breite), je Zeile 0,018 tiefer
  const seite = (zeilen: [number, string][][]) => ({ bild: null, woerter: zeilen.flatMap((z, k) => z.map(([x, t]) => [x, 0.2 + k * 0.018, x + t.length * 0.007, 0.21 + k * 0.018, t] as [number, number, number, number, string])) });
  // Firmenangebot: „Pos. · Menge · Bezeichnung · Einzelpreis · Gesamtpreis“ – Menge mit Einheit links vom Text, € in eigener Spalte
  const a = seite([
    [[0.05, 'Pos.'], [0.2, 'Menge'], [0.33, 'Bezeichnung'], [0.72, 'Einzelpreis'], [0.86, 'Gesamtpreis']],
    [[0.05, '1'], [0.33, 'Abflussleitung'], [0.43, 'und'], [0.46, 'Zubehör']],
    [[0.05, '1.1'], [0.2, '2,00'], [0.25, 'Stck'], [0.33, 'Siphon'], [0.39, 'HL'], [0.42, '400'], [0.74, '73,22'], [0.79, '€'], [0.88, '146,44'], [0.94, '€']],
    [[0.05, '1.2'], [0.19, '100,00'], [0.25, '%'], [0.33, 'Pauschale'], [0.41, 'für'], [0.44, 'Formstücke'], [0.88, '361,30'], [0.94, '€']],
    [[0.33, 'ab'], [0.35, 'Pos.'], [0.39, '1.1']],
    [[0.05, '1'], [0.33, 'Abflussleitung'], [0.43, 'und'], [0.46, 'Zubehör'], [0.88, '507,74'], [0.94, '€']],
    [[0.62, 'Summe'], [0.88, '507,74'], [0.94, '€']],
    [[0.33, '19'], [0.35, '%'], [0.37, 'MwSt'], [0.88, '96,47']]]);
  const v = lvAusZeilen(zeilenAus([a]), 1);
  assert.deepEqual(v.map((x) => [x.art, x.oz, x.kurztext, x.menge, x.einheit, x.ep, x.gp]), [
    ['titel', '1', 'Abflussleitung und Zubehör', null, '', null, null],
    ['normal', '1.1', 'Siphon HL 400', 2, 'St', 73.22, 146.44],
    ['normal', '1.2', 'Pauschale für Formstücke', 1, 'psch', 361.3, 361.3]], 'Summenzeile des Titels und MwSt fallen weg, „400“ bleibt im Text');
  assert.equal(v[2]!.langtext, 'ab Pos. 1.1');
  // AVA-Ausdruck der Firma: „Position · Text · Menge Einh · Einzelpreis · Gesamtpreis“, OZ in Teilen „01.“ „.1“
  const b = seite([
    [[0.05, 'Position'], [0.15, 'Text'], [0.6, 'Menge'], [0.66, 'Einh'], [0.73, 'Einzelpreis'], [0.86, 'Gesamtpreis']],
    [[0.05, '01'], [0.15, 'Abbrucharbeiten']],
    [[0.05, '01.'], [0.075, '.1'], [0.15, 'Wärmedämm-Verbundsystem'], [0.63, '410'], [0.66, 'm²'], [0.76, '86,00'], [0.81, '€'], [0.88, '35.260,00'], [0.95, '€']],
    [[0.15, 'Gebäudehöhe'], [0.24, ':'], [0.26, 'bis'], [0.29, '10'], [0.31, 'm']],
    [[0.05, '01.'], [0.075, '.2'], [0.15, 'Schutzfolie'], [0.63, '1'], [0.66, 'm2'], [0.76, '4,80'], [0.81, '€'], [0.88, 'N.E.P.']],
    [[0.15, 'Summe'], [0.2, '01'], [0.88, '35.260,00'], [0.95, '€']]]);
  const w = lvAusZeilen(zeilenAus([b]), 1);
  assert.deepEqual(w.map((x) => [x.art, x.oz, x.kurztext, x.menge, x.einheit, x.ep, x.gp]), [
    ['titel', '01', 'Abbrucharbeiten', null, '', null, null],
    ['normal', '01.1', 'Wärmedämm-Verbundsystem', 410, 'm²', 86, 35260],
    ['normal', '01.2', 'Schutzfolie', 1, 'm²', 4.8, null]]);
  assert.equal(w[1]!.langtext, 'Gebäudehöhe : bis 10 m', 'Einheit mitten im Langtext bleibt Text');
  // Fehler 09.12.2026 (Angebot Wigger): eine Zeile nur aus Randtext links der OZ-Spalte – übersprungen, kein Absturz
  const c = seite([
    [[0.1, 'Position'], [0.2, 'Text'], [0.6, 'Menge'], [0.66, 'Einh'], [0.73, 'Einzelpreis'], [0.86, 'Gesamtpreis']],
    [[0.1, '01.1'], [0.2, 'Fenster'], [0.63, '2'], [0.66, 'Stk'], [0.76, '500,00'], [0.88, '1.000,00']],
    [[0.01, 'Kom.'], [0.04, '109705']],
    [[0.1, '01.2'], [0.2, 'Haustür'], [0.63, '1'], [0.66, 'Stk'], [0.76, '3.000,00'], [0.88, '3.000,00']]]);
  assert.deepEqual(lvAusZeilen(zeilenAus([c]), 1).filter((x) => x.art === 'normal').map((x) => x.oz), ['01.1', '01.2']);
});

test('Freie Firmenangebote (17.12.2026, Aufbau wie Gertz, Exner, Wilhelmi – Positionen erfunden): Massen-Spalte, Zwischenüberschrift als Hinweis, alternativ/optional, Pauschale ohne Menge, Gerüst-Einheiten, „… als:“', async () => {
  const { zeilenAus, lvAusZeilen, alsTabelle } = await import('../src/module/ava/lvlesen');
  const { lvAusTabelle } = await import('../src/module/ava/lvexcel');
  // Zeilen mit eigenem Abstand: [y, [[x, Text] …]] – Überschriften stehen abgesetzt
  const seite = (zeilen: [number, [number, string][]][]) => ({ bild: null, woerter: zeilen.flatMap(([y, z]) => z.map(([x, t]) => [x, y, x + t.length * 0.007, y + 0.012, t] as [number, number, number, number, string])) });
  const a = seite([
    [0.20, [[0.08, 'Pos.'], [0.16, 'Massen'], [0.27, 'Leistungsbeschreibung'], [0.74, 'EP'], [0.88, 'Gesamt']]],
    [0.24, [[0.08, '01'], [0.27, 'Baustelle'], [0.34, 'einrichten'], [0.88, '400,00'], [0.94, '€']]],
    [0.27, [[0.27, 'Arbeiten'], [0.33, 'im'], [0.35, 'Keller:']]],
    [0.30, [[0.08, '02'], [0.16, '10,00'], [0.21, 'm²'], [0.27, 'Putz'], [0.31, 'abschlagen'], [0.74, '20,00'], [0.78, '€'], [0.88, '200,00'], [0.94, '€']]],
    [0.315, [[0.27, 'und'], [0.30, 'entsorgen']]],
    [0.33, [[0.08, '03'], [0.16, '10,00'], [0.21, 'm²'], [0.27, 'Putz'], [0.31, 'neu'], [0.74, '30,00'], [0.78, '€'], [0.88, 'alternativ']]],
    [0.345, [[0.08, '04'], [0.27, 'System'], [0.32, 'Muster'], [0.88, '900,00'], [0.94, '€']]],
    [0.36, [[0.27, 'bestehend'], [0.33, 'aus:']]]]);
  const v = lvAusZeilen(zeilenAus([a]), 1);
  assert.deepEqual(v.map((x) => [x.art, x.oz, x.kurztext, x.menge, x.einheit, x.ep, x.gp]), [
    ['normal', '01', 'Baustelle einrichten', 1, 'psch', 400, 400],
    ['hinweis', '01a', 'Arbeiten im Keller', null, '', null, null],
    ['normal', '02', 'Putz abschlagen', 10, 'm²', 20, 200],
    ['alternativ', '03', 'Putz neu', 10, 'm²', 30, null],
    ['normal', '04', 'System Muster', 1, 'psch', 900, 900]], 'Massen-Spalte, Überschrift mit Abstand als Hinweis, „bestehend aus:“ ohne Abstand bleibt Text');
  assert.equal(v[2]!.langtext, 'und entsorgen');
  const t = lvAusTabelle(alsTabelle(v, { mengen: true, preise: true }));
  assert.deepEqual(t.zeilen.map((z) => z.art), ['normal', 'hinweis', 'normal', 'alternativ', 'normal'], 'Hinweis und Wahl kommen so ins LV');
  // AVA-Ausdruck mit „Optional“ und Gerüst-Einheit, Stunden als „Stunde(n)“, Firmen-Langtext „… verlegen als:“
  const b = seite([
    [0.20, [[0.05, 'Position'], [0.15, 'Text'], [0.6, 'Menge'], [0.66, 'Einh'], [0.73, 'Einzelpreis'], [0.86, 'Gesamtpreis']]],
    [0.23, [[0.05, '01.1'], [0.15, 'Gerüst'], [0.19, 'vorhalten'], [0.6, '100,00'], [0.66, 'm²Wo'], [0.76, '0,30'], [0.88, '30,00']]],
    [0.25, [[0.05, '01.2'], [0.15, 'Meister'], [0.6, '1,00'], [0.66, 'h'], [0.76, '60,00'], [0.88, 'Optional']]],
    [0.27, [[0.05, '01.3'], [0.15, 'Monteur'], [0.6, '4,00'], [0.64, 'Stunde(n)'], [0.76, '50,00'], [0.88, '200,00']]],
    [0.29, [[0.05, '01.4'], [0.15, 'Mantelleitung'], [0.26, 'liefern'], [0.6, '10,00'], [0.66, 'm'], [0.76, '3,00'], [0.88, '30,00']]],
    [0.305, [[0.15, 'und'], [0.18, 'verlegen'], [0.24, 'als:']]],
    [0.32, [[0.15, 'NYM-J'], [0.2, '3x1,5']]]]);
  const w = lvAusZeilen(zeilenAus([b]), 1);
  assert.deepEqual(w.map((x) => [x.art, x.oz, x.kurztext, x.menge, x.einheit, x.ep, x.gp]), [
    ['normal', '01.1', 'Gerüst vorhalten', 100, 'm²Wo', 0.3, 30],
    ['bedarf', '01.2', 'Meister', 1, 'h', 60, null],
    ['normal', '01.3', 'Monteur', 4, 'h', 50, 200],
    ['normal', '01.4', 'NYM-J 3x1,5', 10, 'm', 3, 30]]);
  assert.equal(w[3]!.langtext, 'Mantelleitung liefern\nund verlegen als:\nNYM-J 3x1,5', 'der ganze Text bleibt im Langtext');
});

test('Angebot prüfen (17.12.2026, Befunde wie bei Gertz, Assenmacher, Wilhelmi – Positionen erfunden): Rechenfehler, Betrag ohne Menge doppelt, Summe, Bedingungen, Alternative in Klammern', async () => {
  const { angebotPruefen } = await import('../src/module/ava/angebotpruefen');
  const { zeilenAus, lvAusZeilen } = await import('../src/module/ava/lvlesen');
  const p = (art: string, oz: string, menge: number | null, ep: number | null, gp: number | null, kurztext = 'Arbeit ' + oz) =>
    ({ art, oz, kurztext, langtext: '', menge, einheit: menge === null ? '' : 'm²', ep, gp, zeilen: [] }) as import('../src/module/ava/lvlesen').Vorschlag;
  const v = [p('titel', '01', null, null, null), p('normal', '01.1', 10, 20, 210), p('normal', '01.2', 2, 50, 100), p('normal', '01.3', null, null, 100, 'Pauschal'),
    p('normal', '01.4', 1, null, null), p('normal', '01.5', 3, 10, 30, 'Fenster'), p('normal', '01.6', 3, 10, 30, 'Fenster'), p('alternativ', '01.7', 1, 99, 99)];
  const b = angebotPruefen(v, ['Summe netto 480,00 €', 'Die Abrechnung erfolgt nach tatsächlichem Aufwand.', 'Vor Arbeitsbeginn sind 30% fällig.', 'zahlbar innerhalb 8 Tagen ohne Abzug']);
  assert.deepEqual(b.map((x) => [x.art, x.oz]), [['rechnung', '01.1'], ['preis', '01.3'], ['preis', '01.4'], ['doppelt', '01.3'], ['summe', null],
    ['bedingung', null], ['bedingung', null], ['bedingung', null]], 'gleiche Fenster sind kein Befund, die Alternative zählt nicht zur Summe');
  assert.match(b[4]!.text, /470,00 €.*480,00 €/);
  assert.deepEqual(b.slice(5).map((x) => x.text.split(':')[0]), ['Abrechnung nach Aufwand', 'Vorauszahlung oder Anzahlung', 'kein Skonto (ohne Abzug)']);
  assert.deepEqual(angebotPruefen(v.slice(1, 3), ['Gesamtsumme 368,90 €']).filter((x) => x.art === 'summe'), [], 'die Summe brutto (× 1,19) ist kein Befund');
  // Gesamtpreis in Klammern = Alternative; eine Artikelnummer in Klammern am Zeilenende nicht
  const w = (x: number, y: number, t: string) => [x, y, x + t.length * 0.007, y + 0.012, t] as [number, number, number, number, string];
  const s = { bild: null, woerter: [w(0.08, 0.2, 'Pos.'), w(0.2, 0.2, 'Beschreibung'), w(0.6, 0.2, 'Menge'), w(0.73, 0.2, 'Preis'), w(0.86, 0.2, 'Gesamt'),
    w(0.08, 0.24, '1'), w(0.2, 0.24, 'Fenster'), w(0.26, 0.24, '(101.291)'), w(0.6, 0.24, '1,00'), w(0.65, 0.24, 'St'), w(0.73, 0.24, '500,00'), w(0.86, 0.24, '500,00'),
    w(0.08, 0.28, '2'), w(0.2, 0.28, 'Fenster'), w(0.26, 0.28, 'Holz'), w(0.6, 0.28, '1,00'), w(0.65, 0.28, 'St'), w(0.73, 0.28, '600,00'), w(0.86, 0.28, '(600,00)')] };
  assert.deepEqual(lvAusZeilen(zeilenAus([s]), 1).map((x) => [x.art, x.oz, x.gp]), [['normal', '1', 500], ['alternativ', '2', 600]]);
});

test('Angebot einlesen als Kette: neues LV aus dem Angebot, fehlende Positionen dazu, nur LV-Vorlage, Preise ersetzen', async () => {
  const { angebotEinlesen, vorschau } = await import('../src/module/ava/angebotimport');
  const tab = [['OZ', 'Art', 'Kurztext', 'Langtext', 'Menge', 'EH', 'EP'], ['01', 'Titel', 'Abbruch', '', '', '', ''], ['01.1', 'Normal', 'Schiefer abbrechen', 'inkl. Entsorgung', '280', 'm²', '48'], ['01.2', 'Normal', 'Untergrund', '', '430', 'm²', '3,5']];
  let n = 0; const id = () => `k${++n}`;
  // kein LV: es entsteht aus dem Angebot, die Preise gehen ins Angebot (nicht als Schätzpreis ins LV)
  const a = angebotEinlesen(tab, { projekt: 'p', lv: { id: 'L', neu: { name: 'WDVS', nummer: '03', gewerk: null } }, positionen: true, angebot: { bieter: 'F', vorhanden: null, eingang: '2026-12-01' } }, [], [], id);
  assert.deepEqual(a.befehle.map((b) => `${b.objekt}:${b.art}`), ['lv:anlegen', 'lv_position:anlegen', 'lv_position:anlegen', 'lv_position:anlegen', 'angebot:anlegen', 'angebot_preis:anlegen', 'angebot_preis:anlegen']);
  assert.deepEqual([a.befehle[0]!.werte!.status, a.befehle[2]!.werte!.ep, a.befehle[2]!.werte!.langtext, a.neuePositionen, a.titel, a.preise], ['angebote', null, 'inkl. Entsorgung', 2, 1, 2]);
  assert.deepEqual(a.befehle.slice(5).map((b) => [b.werte!.position, b.werte!.ep]), [[a.befehle[2]!.objektId, 48], [a.befehle[3]!.objektId, 3.5]], 'Preise an den neuen Positionen');
  // LV mit einer der Positionen: nur die fehlende kommt dazu, der Preis der vorhandenen wird ersetzt
  const da = [{ id: 'q1', werte: { oz: '1.1', art: 'normal' } }, { id: 't1', werte: { oz: '01', art: 'titel' } }];
  assert.deepEqual(vorschau(tab, da), { fehlen: 1, titelFehlen: 0, passend: 1, summe: 14945, fehlendOz: ['01.2'] });
  const b = angebotEinlesen(tab, { projekt: 'p', lv: { id: 'L2' }, positionen: true, angebot: { bieter: 'F', vorhanden: 'A', eingang: '' } }, da, [{ id: 'pr1', position: 'q1' }], id);
  assert.deepEqual(b.befehle.map((x) => `${x.objekt}:${x.art}`), ['lv_position:anlegen', 'angebot_preis:aendern', 'angebot_preis:anlegen']);
  assert.deepEqual([b.befehle[1]!.objektId, b.befehle[1]!.werte!.ep], ['pr1', 48]);
  // gleich vergeben (16.12.2026): LV vergeben, Angebot beauftragt, im Prüfschritt geänderte Preise je OZ
  const g = angebotEinlesen(tab, { projekt: 'p', lv: { id: 'L3', neu: { name: 'WDVS', nummer: '04', gewerk: null } }, positionen: true, angebot: { bieter: 'F', vorhanden: null, eingang: '2026-12-16' }, vergeben: { datum: '2026-12-16', ep: { '01.2': 3.2 } } }, [], [], id);
  const ga = g.befehle.find((x) => x.objekt === 'angebot')!;
  assert.deepEqual([g.befehle[0]!.werte!.status, ga.werte!.beauftragt, ga.werte!.auftragsdatum], ['vergeben', true, '2026-12-16']);
  assert.deepEqual(g.befehle.filter((x) => x.objekt === 'angebot_preis').map((x) => x.werte!.ep), [48, 3.2]);
  const { preisZeilen } = await import('../src/module/ava/angebotimport');
  assert.deepEqual(preisZeilen(tab).map((z) => [z.oz, z.ep]), [['01.1', 48], ['01.2', 3.5]]);
  // ohne „fehlende Positionen“: nur die passenden Preise, der Rest wird genannt
  const c = angebotEinlesen(tab, { projekt: 'p', lv: { id: 'L2' }, positionen: false, angebot: { bieter: 'F', vorhanden: 'A', eingang: '' } }, da, [], id);
  assert.deepEqual([c.befehle.length, c.ohneOz], [1, ['01.2']]);
  // nur LV-Vorlage: kein Angebot, die Preise der Firma als Schätzpreis
  const d = angebotEinlesen(tab, { projekt: 'p', lv: { id: 'L3', neu: { name: 'Vorlage', nummer: '04', gewerk: null } }, positionen: true, angebot: null }, [], [], id);
  assert.deepEqual([d.befehle[0]!.werte!.status, d.befehle[2]!.werte!.ep, d.befehle.some((x) => x.objekt === 'angebot')], ['bearbeitung', 48, false]);
});

test('Ausschreibung: mehrere LVs in einer Mail ({lv}, Fristen je LV) und Protokoll im Ordner suchen', async () => {
  const { sammelText, sammelWerte } = await import('../src/module/ava/bieterversand');
  const t = sammelText({ nummer: 'M-1', name: 'Wohnhaus' }, { name: 'GK3' });
  assert.match(t.text, /\{lv\}/); assert.match(t.text, /\{abgabe\}/); assert.match(t.text, /Wohnhaus/); assert.match(t.text, /\{signatur\}/);
  const w = sammelWerte([{ nummer: '01', name: 'Rohbau', abgabe: '2026-12-10', rueckmeldung_bis: '2026-12-01' }, { nummer: '02', name: 'Abbruch', abgabe: '2026-12-14', rueckmeldung_bis: '2026-12-01' }]);
  assert.equal(w.lv, 'LV 01 Rohbau und LV 02 Abbruch');
  assert.equal(w.rueckmeldung, '01.12.2026');
  assert.equal(w.abgabe, '10.12.2026 (LV 01 Rohbau) und 14.12.2026 (LV 02 Abbruch)');
  const { protokollSuchen } = await import('../src/module/ava/protokollsuche');
  const f = protokollSuchen([
    { pfad: '04 Ausschreibung/Maler/Angebotsbesprechung Farben Abel.pdf', geaendert: '2026-11-20' },
    { pfad: '04 Ausschreibung/Maler/Protokoll Farben Abel.pdf', geaendert: '2026-11-21' },
    { pfad: '04 Ausschreibung/Maler/Angebotsbesprechung Farben Abel.docx', geaendert: '2026-11-22' },
    { pfad: 'Fotos/IMG_1.jpg', geaendert: '2026-11-23' }], 'Farben Abel GmbH', 'Malerarbeiten');
  assert.deepEqual(f.map((x) => x.name), ['Angebotsbesprechung Farben Abel.pdf', 'Protokoll Farben Abel.pdf']);
});

test('Bautagebuch: Tätigkeit für eine von Hand eingetragene Firma und ein neuer Bericht', async () => {
  const { taetigkeitVorschlag } = await import('../src/module/bautagebuch/soll');
  assert.equal(taetigkeitVorschlag(null, '2026-11-28', 'x', 'Maler', 'Farben Abel'), 'Malerarbeiten');
  assert.equal(taetigkeitVorschlag(null, '2026-11-28', 'x', '', 'Elektro Kunz GmbH'), 'Elektroinstallation');
  assert.equal(taetigkeitVorschlag(null, '2026-11-28', 'x', 'Glaser', 'Müller'), 'Glaserarbeiten');
  assert.equal(taetigkeitVorschlag(null, '2026-11-28', 'x', '', 'Müller'), '');
  const { neuerBericht } = await import('../src/module/bautagebuch/beipackzettel');
  const n = neuerBericht([{ werte: { nummer: 3 } }, { werte: { nummer: 7 } }], 'ich');
  assert.equal(n.nummer, 8); assert.equal(n.bauleitung, 'ich'); assert.match(String(n.datum), /^\d{4}-\d\d-\d\d$/);
});

test('Bautagebuch: Erinnerung zur Frist wartet im Postausgang und folgt dem Eintrag', async () => {
  const { db, weg } = await frischeDb();
  try {
    const l = await leute(db);
    await tun(db, SYSTEM, { objekt: 'benutzer', art: 'aendern', objektId: l.mit.id, werte: { email: 'mit@buero.de' } });
    const p = randomUUID(), b = randomUUID(), e = randomUUID();
    await tun(db, l.leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { nummer: 'P-7', name: 'Halle' } });
    for (const x of [l.mit, l.bau]) await tun(db, l.leitung, { objekt: 'projekt_mitglied', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, benutzer: x.id } });
    await tun(db, l.mit, { objekt: 'tagesbericht', art: 'anlegen', objektId: b, werte: { projekt: p, nummer: 4, datum: '2026-11-20' } });
    await tun(db, l.mit, { objekt: 'bericht_eintrag', art: 'anlegen', objektId: e, werte: { projekt: p, bericht: b, art: 'mangel', text: 'Fuge offen\nAchse 3', frist: '2026-12-01' } });
    const n = async () => (await db.query("select an, faellig, stand, betreff, text, art from o_nachricht where quelle = $1 and not geloescht order by faellig", [`bericht_eintrag|${e}`])).rows;
    let r = await n();
    assert.equal(r.length, 1); assert.equal(r[0].an, 'mit@buero.de'); assert.equal(r[0].faellig, '2026-12-01'); assert.equal(r[0].stand, 'wartet'); assert.equal(r[0].art, 'erinnerung');
    assert.match(r[0].betreff, /Mangel „Fuge offen“/); assert.match(r[0].text, /P-7 Halle – Mangel: Fuge offen\nFrist 01\.12\.2026 · aus dem Bautagebuch Nr\. 4 vom 20\.11\.2026/);
    await tun(db, l.mit, { objekt: 'bericht_eintrag', art: 'aendern', objektId: e, werte: { frist: '2026-12-03' } });
    r = await n(); assert.equal(r.length, 1); assert.equal(r[0].faellig, '2026-12-03', 'neue Frist: dieselbe Erinnerung, neuer Tag');
    await tun(db, l.mit, { objekt: 'bericht_eintrag', art: 'aendern', objektId: e, werte: { erledigt: true } });
    r = await n(); assert.equal(r.length, 0, 'erledigt: Erinnerung gelöscht (sammelt sich nicht an)');
    await tun(db, l.mit, { objekt: 'bericht_eintrag', art: 'aendern', objektId: e, werte: { text: 'Fuge offen, Achse 3' } });
    assert.equal((await n()).length, 0, 'Textänderung legt keine neue an');
    await tun(db, l.mit, { objekt: 'bericht_eintrag', art: 'aendern', objektId: e, werte: { erledigt: false } });
    r = await n(); assert.equal(r.filter((x) => x.stand === 'wartet').length, 1, 'wieder offen: neue Erinnerung');
    await tun(db, l.bau, { objekt: 'bericht_eintrag', art: 'loeschen', objektId: e });
    assert.equal((await n()).length, 0, 'gelöscht: Erinnerung mit gelöscht');
    const ohne = randomUUID();
    await tun(db, l.bau, { objekt: 'bericht_eintrag', art: 'anlegen', objektId: ohne, werte: { projekt: p, bericht: b, art: 'aufgabe', text: 'Plan schicken', frist: '2026-12-02' } });
    assert.equal((await db.query('select 1 from o_nachricht where quelle = $1', [`bericht_eintrag|${ohne}`])).rowCount, 0, 'ohne E-Mail-Adresse keine Erinnerung');
    // Einstellung „an mich und die Bauleitung des Projekts“ (Mein Konto): auch die Mitglieder des Projekts
    await tun(db, SYSTEM, { objekt: 'benutzer', art: 'aendern', objektId: l.mit.id, werte: { erinnerung: 'bauleitung' } });
    await tun(db, SYSTEM, { objekt: 'benutzer', art: 'aendern', objektId: l.bau.id, werte: { email: 'bau@buero.de' } });
    const zwei = randomUUID();
    await tun(db, l.mit, { objekt: 'bericht_eintrag', art: 'anlegen', objektId: zwei, werte: { projekt: p, bericht: b, art: 'weisung', text: 'Gerüst umbauen', frist: '2026-12-04' } });
    assert.deepEqual((await db.query("select an from o_nachricht where quelle = $1 and stand = 'wartet' order by an", [`bericht_eintrag|${zwei}`])).rows.map((z) => z.an), ['bau@buero.de', 'mit@buero.de']);
  } finally { await weg(); }
});

test('Nachtrag mit Prüfablauf: Fristen warten als Erinnerung und fallen mit der Stufe weg', async () => {
  const { db, weg } = await frischeDb();
  try {
    const l = await leute(db);
    await tun(db, SYSTEM, { objekt: 'benutzer', art: 'aendern', objektId: l.leitung.id, werte: { email: 'leitung@buero.de' } });
    const p = randomUUID(), lv = randomUUID(), nt = randomUUID();
    await tun(db, l.leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { nummer: 'P-8', name: 'Schule' } });
    await tun(db, l.leitung, { objekt: 'lv', art: 'anlegen', objektId: lv, werte: { projekt: p, nummer: '034', name: 'Maler' } });
    await tun(db, l.leitung, { objekt: 'nachtrag', art: 'anlegen', objektId: nt, werte: { projekt: p, lv, nummer: 'N1', name: 'Spachteln', stand: 'angemeldet', frist_angebot: '2026-12-05', frist_bauherr: '2026-12-20' } });
    const n = async (f: string) => (await db.query("select an, faellig, stand, betreff, text from o_nachricht where quelle = $1 and not geloescht", [`nachtrag|${nt}|${f}`])).rows;
    let a = await n('frist_angebot');
    assert.equal(a.length, 1); assert.equal(a[0].an, 'leitung@buero.de'); assert.equal(a[0].faellig, '2026-12-05'); assert.equal(a[0].stand, 'wartet');
    assert.match(a[0].text, /P-8 Schule – 034 Maler – Nachtrag N1 Spachteln/);
    assert.equal((await n('frist_bauherr')).length, 1);
    assert.equal((await n('frist_pruefung')).length, 0, 'ohne Frist keine Erinnerung');
    await tun(db, l.leitung, { objekt: 'nachtrag', art: 'aendern', objektId: nt, werte: { stand: 'angeboten' } });
    a = await n('frist_angebot'); assert.equal(a.length, 0, 'Angebot liegt vor: Frist erledigt, Erinnerung gelöscht');
    assert.equal((await n('frist_bauherr'))[0].stand, 'wartet');
    await tun(db, l.leitung, { objekt: 'nachtrag', art: 'loeschen', objektId: nt });
    assert.equal((await n('frist_bauherr')).length, 0, 'gelöscht: Erinnerung mit gelöscht');
  } finally { await weg(); }
});

test('Benutzer aus Microsoft 365: App des Büros als Anwendung, alle Seiten, ohne Berechtigung eine klare Auskunft', async () => {
  const { m365Konten } = await import('../src/server/m365benutzer');
  const { db, weg } = await frischeDb();
  try {
    await leute(db);
    await tun(db, SYSTEM, { objekt: 'mailserver', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000e0a11', werte: { art: 'm365', m365_mandant: 'gk3.de', m365_app: 'app-1' } });
    await geheimnisSetzen(db, 'm365.geheimnis', 'g');
    const aufrufe: string[] = [];
    const holen: typeof fetch = async (url, o) => {
      const u = String(url); aufrufe.push(u + ' ' + String(o?.body ?? ''));
      if (u.includes('/token')) return new Response(JSON.stringify({ access_token: 'AT' }), { status: 200 });
      if (u.includes('seite2')) return new Response(JSON.stringify({ value: [{ id: '2', displayName: 'Zoe Zweite', userPrincipalName: 'zoe@gk3.de', userType: 'Member' }] }), { status: 200 });
      return new Response(JSON.stringify({ value: [{ id: '1', displayName: 'Max Muster', mail: 'max@gk3.de', userPrincipalName: 'max@gk3.de', userType: 'Member' }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/users?seite2' }), { status: 200 });
    };
    const k = await m365Konten(db, register, holen);
    assert.deepEqual(k.map((x) => x.anmeldename), ['max', 'zoe'], 'beide Seiten');
    assert.ok(aufrufe[0]!.includes('grant_type=client_credentials') && aufrufe[0]!.includes(encodeURIComponent('https://graph.microsoft.com/.default')), 'als Anwendung: ' + aufrufe[0]);
    await assert.rejects(m365Konten(db, register, async (url) => (String(url).includes('/token') ? new Response(JSON.stringify({ access_token: 'AT' })) : new Response('{}', { status: 403 }))), /User\.Read\.All/);
  } finally { await weg(); }
});

test('Postfächer: Microsoft 365 (Anmeldung, Graph), eigenes Postfach nur für die Inhaber:in, Bündeln je Postfach', async () => {
  const { anmeldeAdresse, tokenHolen, sender, BUERO } = await import('../src/server/postfach');
  const u = new URL(anmeldeAdresse({ mandant: 'gk3.de', id: 'app-1' }, 'https://bp.test/api/postfach/m365/zurueck', 'zustand1'));
  assert.equal(u.host, 'login.microsoftonline.com'); assert.equal(u.searchParams.get('client_id'), 'app-1'); assert.equal(u.searchParams.get('state'), 'zustand1');
  assert.match(String(u.searchParams.get('scope')), /offline_access .*Mail\.Send/);
  const aufrufe: { url: string; body: string }[] = [];
  const falsch: typeof fetch = async (url, o) => {
    aufrufe.push({ url: String(url), body: String(o?.body ?? '') });
    if (String(url).includes('/token')) return new Response(JSON.stringify({ access_token: 'AT', refresh_token: 'RT2' }), { status: 200 });
    return new Response('', { status: 202 });
  };
  assert.equal((await tokenHolen({ mandant: 'm', id: 'a', geheimnis: 'g' }, { grant_type: 'refresh_token', refresh_token: 'RT' }, falsch)).access_token, 'AT');
  await assert.rejects(tokenHolen({ mandant: 'm', id: 'a', geheimnis: 'g' }, {}, async () => new Response(JSON.stringify({ error_description: 'AADSTS70000: abgelaufen' }), { status: 400 })), /abgelaufen/);
  const { db, weg } = await frischeDb();
  try {
    const l = await leute(db);
    await tun(db, SYSTEM, { objekt: 'mailserver', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000e0a11', werte: { art: 'm365', absender: 'buero@gk3.de', absender_name: 'GK3', m365_mandant: 'gk3.de', m365_app: 'app-1' } });
    await geheimnisSetzen(db, 'm365.geheimnis', 'g'); await geheimnisSetzen(db, 'mail.m365', 'RT');
    const s = await sender(db, register, BUERO, falsch);
    await s.senden({ to: 'kunz@firma.de', subject: 'Plan Ä', text: 'Hallo' });
    const graph = aufrufe.find((x) => x.url.endsWith('/v1.0/me/sendMail'))!;
    { const roh = Buffer.from(graph.body, 'base64').toString(); assert.ok(/^To: kunz@firma\.de/m.test(roh) && /^Subject: /m.test(roh) && roh.includes('Hallo') && /From: GK3 <buero@gk3\.de>/.test(roh), roh.slice(0, 300)); }
    assert.equal(await geheimnisLesen(db, 'mail.m365'), 'RT2', 'erneuerte Anmeldung wird gespeichert');
    // eigenes Postfach: nur die Inhaberin schreibt darüber
    const pf = randomUUID();
    await tun(db, SYSTEM, { objekt: 'postfach', art: 'anlegen', objektId: pf, werte: { inhaber: l.mit.id, absender: 'mit@gk3.de' } });
    const n = (wer: Absender) => tun(db, wer, { objekt: 'nachricht', art: 'anlegen', objektId: randomUUID(), werte: { an: 'x@y.de', betreff: 'B', postfach: pf, stand: 'wartet', art: 'mitteilung' } });
    await n(l.mit);
    await assert.rejects(n(l.bau), /Inhaber/);
  } finally { await weg(); }
  const { pakete } = await import('../src/module/verwaltung/versand');
  const w = (an: string, postfach: string) => ({ id: randomUUID(), werte: { an, postfach, art: 'erinnerung', stand: 'wartet', betreff: 'E', text: 't' } });
  const p = pakete([w('a@b.de', ''), w('a@b.de', ''), w('a@b.de', 'pf1')], new Date('2026-11-28T10:00:00Z'), { buendeln: 'sofort' }).pakete;
  assert.deepEqual(p.map((x) => [x.an, x.postfach, x.ids.length]).sort(), [['a@b.de', '', 2], ['a@b.de', 'pf1', 1]]);
});

test('Was ist neu: Einträge gültig (App und Ansicht gibt es), Neues je Person, erstes Mal nur 14 Tage', async () => {
  const { NEUIGKEITEN, neuFuer, neuesteZeit } = await import('../src/kern/neuigkeiten');
  assert.equal(new Set(NEUIGKEITEN.map((n) => n.id)).size, NEUIGKEITEN.length, 'Kennungen eindeutig');
  for (const n of NEUIGKEITEN) {
    assert.match(n.zeit, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, n.id);
    if (n.app) { const m = register.module.find((x) => x.id === n.app); assert.ok(m, `${n.id}: App ${n.app}`); if (n.ansicht) assert.ok(m!.ansichten.some((a) => a.id === n.ansicht), `${n.id}: Ansicht ${n.ansicht}`); }
    else assert.ok(!n.ansicht, n.id);
  }
  const L = [{ id: 'a', zeit: '2026-11-01T10:00', titel: 'a', text: '' }, { id: 'b', zeit: '2026-11-27T10:00', titel: 'b', text: '' }, { id: 'c', zeit: '2026-11-28T09:00', titel: 'c', text: '' }];
  const jetzt = new Date('2026-11-28T12:00:00Z');
  assert.deepEqual(neuFuer(L, '', jetzt).map((n) => n.id), ['b', 'c'], 'erstes Mal: nur die letzten 14 Tage');
  assert.deepEqual(neuFuer(L, '2026-11-27T10:00', jetzt).map((n) => n.id), ['c'], 'danach: was nach dem Gesehenen kam');
  assert.equal(neuesteZeit(L), '2026-11-28T09:00');
});

test('Büronetz: Adressen und CIDR-Bereiche (Handy-Anmeldung)', async () => {
  const { imNetz, netzeLesen } = await import('../src/kern/netz');
  const a = '192.168.131.0/24, 10.0.0.5\n172.16.0.0/12';
  assert.equal(imNetz('192.168.131.77', a), true);
  assert.equal(imNetz('::ffff:192.168.131.1', a), true);
  assert.equal(imNetz('192.168.132.1', a), false);
  assert.equal(imNetz('10.0.0.5', a), true);
  assert.equal(imNetz('10.0.0.6', a), false);
  assert.equal(imNetz('172.31.255.1', a), true);
  assert.equal(imNetz('2001:db8::1', a), false, 'IPv6 gehört nie dazu');
  assert.equal(imNetz('192.168.131.7', ''), false, 'leer: kein Büronetz');
  assert.deepEqual(netzeLesen('192.168.1.0/33 abc 1.2.3.4').fehler, ['192.168.1.0/33', 'abc']);
});


test('Skizze: Striche lesen, als SVG zeichnen und an ihren Anker im Ausdruck setzen', async () => {
  const { strichLesen, skizzenEinsetzen } = await import('../src/kern/skizze');
  assert.equal(strichLesen({ punkte: 'kaputt' }), null);
  assert.equal(strichLesen({ punkte: '[]' }), null);
  const s = strichLesen({ form: 'stift', farbe: 'red;x', punkte: '[[0,0],[5,2],["a",1]]' })!;
  assert.deepEqual(s.punkte, [[0, 0], [5, 2]]);
  assert.equal(s.farbe, '#e0322b', 'unbekannte Farbe wird zur ersten');
  const t = strichLesen({ form: 'text', farbe: '#111111', punkte: '[[1,1]]', text: '<b>' })!;
  const html = '<div data-stelle="kopf">K</div><table><tr data-ziel="lv_position:7"><td>P</td></tr></table>';
  const neu = skizzenEinsetzen(html, [{ anker: 'ziel:lv_position:7', strich: s }, { anker: 'ziel:lv_position:7', strich: t }, { anker: 'ziel:fehlt:1', strich: s }]);
  assert.match(neu, /<tr data-ziel="lv_position:7" data-skizze><svg class="skizze"/);
  assert.equal((neu.match(/<svg/g) ?? []).length, 1, 'je Anker ein SVG, fehlende Anker fallen weg');
  assert.match(neu, /&lt;b&gt;/);
  assert.match(neu, /<div data-stelle="kopf">K<\/div>/);
});

test('Skizze auf PDF-Seiten: Punkte der Anzeige auf die (auch gedrehte) Seite, Formen als Linien', async () => {
  const { aufSeite, strichLinien } = await import('../src/kern/skizze');
  const box = { x: 0, y: 0, breite: 600, hoehe: 400 };
  assert.deepEqual(aufSeite([0, 0], box, 0), [0, 400], 'oben links');
  assert.deepEqual(aufSeite([1000, 0], box, 0), [600, 400]);
  // gedreht um 90°: angezeigt ist die Seite 400 breit; oben links der Anzeige ist unten links der Seite
  assert.deepEqual(aufSeite([0, 0], box, 90), [0, 0]);
  assert.deepEqual(aufSeite([1000, 0], box, 90), [0, 400]);
  assert.deepEqual(aufSeite([0, 0], box, 270), [600, 400]);
  assert.deepEqual(aufSeite([0, 0], box, 180), [600, 0]);
  assert.deepEqual(aufSeite([0, 0], { ...box, x: 10, y: 20 }, 0), [10, 420], 'CropBox mit Versatz');
  const k = strichLinien({ form: 'kreis', farbe: '#111111', punkte: [[0, 0], [10, 20]] }, 1)[0]!;
  assert.equal(k.length, 49); assert.deepEqual(k[0], [10, 10]);
  assert.equal(strichLinien({ form: 'haken', farbe: '#111111', punkte: [[5, 5]] }, 1)[0]!.length, 3);
});

test('Druckwerk: Papier A4/A3 hoch/quer – eingestellt, nach dem Inhalt (Preisspiegel immer quer, A4 bis 8 Bieter:innen, darüber A3) oder ab Werk', async () => {
  const { papier, papierNachInhalt } = await import('../src/kern/druck');
  const { DRUCKQUELLEN } = await import('../src/module/druckquellen');
  const a = { id: 'x', titel: 'Preisspiegel', objekt: 'lv', dateiname: '', fuss: '', bloecke: [{ id: 'p', art: 'berechnet', quelle: 'ava.preisspiegel', titel: 'P' }] } as never;
  const tab = (n: number) => [{ spalten: Array.from({ length: 4 + 2 * n }, () => ({ titel: '' })), zeilen: [] }];   // je Bieter:in EP und GP
  const d = (n: number) => ({ berechnet: () => tab(n) }) as never;
  assert.equal(papier(a, {}).titel, 'A4 hoch');
  assert.equal(papierNachInhalt(a, {}, d(4), DRUCKQUELLEN), 'quer');
  assert.equal(papierNachInhalt(a, {}, d(8), DRUCKQUELLEN), 'quer');
  assert.equal(papierNachInhalt(a, {}, d(9), DRUCKQUELLEN), 'a3quer');
  assert.equal(papierNachInhalt(a, {}, d(16), DRUCKQUELLEN), 'a3quer');
  assert.equal(papierNachInhalt(a, { 'p.papier.aus': 'ja' }, d(9), DRUCKQUELLEN), undefined, 'abgeschaltet');
  assert.equal(papier(a, {}, { papier: 'a3quer' } as never).breite, 420);
  assert.equal(papier(a, { 'seite.format': 'quer' }, { papier: 'a3quer' } as never).titel, 'A4 quer', 'eingestellt geht vor');
});

test('Posteingang: eigenes Postfach (Microsoft 365) lesen, zuordnen, Prüfpflicht als Aufgabe, nur einmal', async () => {
  const { abrufen } = await import('../src/server/eingang');
  const { db, weg } = await frischeDb();
  try {
    const l = await leute(db);
    await tun(db, SYSTEM, { objekt: 'mailserver', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000e0a11', werte: { m365_mandant: 'gk3.de', m365_app: 'app-1' } });
    await geheimnisSetzen(db, 'm365.geheimnis', 'g');
    const pf = randomUUID();
    await tun(db, SYSTEM, { objekt: 'postfach', art: 'anlegen', objektId: pf, werte: { inhaber: l.bau.id, absender: 'bau@gk3.de', art: 'm365' } });
    await geheimnisSetzen(db, `postfach.${pf}.m365`, 'RT');
    const p = randomUUID(), k = randomUUID();
    await tun(db, SYSTEM, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Erweiterung Tierheim', nummer: 'A481', strasse: 'Grillostraße 24', ort: 'Essen', status: 'aktiv' } });
    await tun(db, SYSTEM, { objekt: 'projekt_mitglied', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, benutzer: l.bau.id } });
    await tun(db, SYSTEM, { objekt: 'kontakt', art: 'anlegen', objektId: k, werte: { name: 'Dachbau Krüger GmbH', email: 'info@dachbau-krueger.de' } });
    await tun(db, SYSTEM, { objekt: 'projekt_kontakt', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, kontakt: k } });
    // Bauherr:in am Projekt, die Adresse nur als Kontaktweg (so legt sie die Übernahme an) – zählt auch (11.12.2026)
    const bh = randomUUID();
    await tun(db, SYSTEM, { objekt: 'kontakt', art: 'anlegen', objektId: bh, werte: { name: 'Familie Sommer' } });
    await tun(db, SYSTEM, { objekt: 'kontaktweg', art: 'anlegen', objektId: randomUUID(), werte: { kontakt: bh, art: 'email', wert: 'sommer.privat@gmx.de' } });
    await tun(db, SYSTEM, { objekt: 'projekt', art: 'aendern', objektId: p, werte: { bauherrschaft: bh } });
    const jetzt = new Date().toISOString();
    const m = (id: string, von: string, betreff: string, cc = false) => ({ id, subject: betreff, from: { emailAddress: { address: von, name: von.split('@')[0] } },
      toRecipients: cc ? [{ emailAddress: { address: 'x@y.de' } }] : [{ emailAddress: { address: 'bau@gk3.de' } }], ccRecipients: cc ? [{ emailAddress: { address: 'bau@gk3.de' } }] : [],
      receivedDateTime: jetzt, bodyPreview: 'Text', body: { content: 'Text' }, hasAttachments: false, webLink: `https://outlook.office.com/${id}` });
    const graph: typeof fetch = async (url) => {
      if (String(url).includes('/token')) return new Response(JSON.stringify({ access_token: 'AT' }), { status: 200 });
      if (String(url).includes('/mailFolders/inbox/messages')) return new Response(JSON.stringify({ value: [
        m('1', 'info@dachbau-krueger.de', 'Abschlagsrechnung Nr. 3'), m('2', 'werbung@shop.de', 'Angebot der Woche'), m('3', 'info@dachbau-krueger.de', 'Kopie zur Kenntnis', true),
        m('4', 'a@b.de', 'A481 Baubesprechung am Donnerstag'), m('5', 'bau@gk3.de', 'selbst geschickt A481'), m('7', 'sommer.privat@gmx.de', 'Frage zu den Fliesen'),
        // vom Bauportal selbst verschickt (Kennzeichnung X-Bauportal) – kommt nicht als Eingang herein (Fehler 10.12.2026: Kreislauf aus Mitteilungen)
        { ...m('6', 'mail@gk3.de', 'Neue Aufgabe: Rechnung A481 prüfen'), internetMessageHeaders: [{ name: 'X-Bauportal', value: '1' }] }] }), { status: 200 });
      return new Response('{}', { status: 404 });
    };
    // im Bauportal schon gelesen, bevor sie einem Projekt zugeordnet wurde (gelesen unabhängig vom Mailserver, 11.12.2026)
    await db.query("insert into kern_mail_gelesen (benutzer, mail_id) values ($1, 'm:4')", [l.bau.id]);
    const r = await abrufen(db, register, { id: l.bau.id }, graph);
    assert.deepEqual([r.neu, r.fehler], [3, []]);
    assert.deepEqual((await db.query('select betreff, gelesen from o_eingang where benutzer = $1 and not geloescht order by betreff', [l.bau.id])).rows.map((x) => x.gelesen === true), [true, false, false]);
    const e = (await db.query('select betreff, projekt, art, grund, aufgabe, link from o_eingang where benutzer = $1 and not geloescht order by betreff', [l.bau.id])).rows;
    assert.deepEqual(e.map((x) => [x.betreff, x.projekt, x.art]), [['A481 Baubesprechung am Donnerstag', p, 'Termin'], ['Abschlagsrechnung Nr. 3', p, 'Rechnung'], ['Frage zu den Fliesen', p, e[2]!.art]]);
    assert.equal(e[2].grund, 'Absender: Familie Sommer');
    assert.equal(e[1].grund, 'Absender: Dachbau Krüger GmbH');
    // Prüfpflicht als Vorschlag, nicht als eigene To-do (Wunsch 10.12.2026): keine Aufgabe angelegt
    assert.equal(e[1].aufgabe, null);
    assert.equal(Number((await db.query('select count(*) from o_aufgabe where not geloescht')).rows[0].count), 0);
    assert.equal((await abrufen(db, register, { id: l.bau.id }, graph)).neu, 0, 'derselbe Abruf noch einmal: nichts doppelt');
    // Mailliste (11.12.2026): das Projekt jeder Mail nach den heutigen Regeln, auch ohne Eintrag – z. B. die selbst geschickte mit der Projektnummer
    { const { projekteZuMails } = await import('../src/server/eingang');
      const roh = { id: 'm:x', postfach: 'bau@gk3.de', von: 'bau@gk3.de', vonName: '', an: [], cc: [], betreff: 'WG: A 481 Dachfläche', zeit: jetzt, vorschau: '', suchtext: '', anhaenge: [], link: '' };
      const ohne = { ...roh, id: 'm:y', betreff: 'Newsletter', von: 'x@shop.de' };
      const zu = await projekteZuMails(db, { id: l.bau.id }, [roh, ohne]);
      assert.deepEqual([zu.get('m:x')?.projekt, zu.get('m:x')?.grund, zu.has('m:y')], [p, 'Projektnummer A481', false]); }
    // Posteingang prüfen (Wunsch 10.12.2026): je Mail der Grund, warum sie nicht im Widget steht – angelegt wird dabei nichts
    const pr = await abrufen(db, register, { id: l.bau.id }, graph, { tage: 7, nurSehen: true });
    const st = Object.fromEntries((pr.bericht ?? []).map((x) => [x.betreff, x.stand]));
    assert.deepEqual([st['Abschlagsrechnung Nr. 3'], st['Angebot der Woche'], st['Kopie zur Kenntnis'], st['selbst geschickt A481'], st['Neue Aufgabe: Rechnung A481 prüfen']], ['da', 'ohne_projekt', 'kopie', 'selbst', 'selbst']);
    assert.equal(pr.neu, 0);
    // nachholen: verpasste Mails eines Zeitraums – was schon da ist, kommt nicht doppelt
    const weg = (await db.query('select id from o_eingang where benutzer = $1 and betreff = $2 and not geloescht', [l.bau.id, 'A481 Baubesprechung am Donnerstag'])).rows[0];
    await tun(db, SYSTEM, { objekt: 'eingang', art: 'loeschen', objektId: String(weg.id) });
    assert.equal((await abrufen(db, register, { id: l.bau.id }, graph, { tage: 7 })).neu, 1, 'Zeitraum neu einlesen holt die fehlende Mail');
    // Fehler 10.12.2026: Büroleitung und Administrator:innen sehen alle Projekte, sind aber nie Mitglied – ihre Mails zu Projekten kommen trotzdem
    const pf2 = randomUUID();
    await tun(db, SYSTEM, { objekt: 'postfach', art: 'anlegen', objektId: pf2, werte: { inhaber: l.leitung.id, absender: 'leitung@gk3.de', art: 'm365' } });
    await geheimnisSetzen(db, `postfach.${pf2}.m365`, 'RT');
    await abrufen(db, register, { id: l.leitung.id }, graph);   // dieselben Testmails (an bau@ gerichtet) – für die Büroleitung zählt hier nur, dass die zum Projekt ankommen
    const el = (await db.query('select betreff from o_eingang where benutzer = $1 and projekt = $2 and not geloescht', [l.leitung.id, p])).rows.map((x) => x.betreff);
    assert.ok(el.includes('Abschlagsrechnung Nr. 3') && el.includes('A481 Baubesprechung am Donnerstag'), 'Büroleitung ohne Mitgliedschaft: die Mails zum Projekt kommen – ' + el.join(' | '));
    // ohne Microsoft-Zustimmung zum Lesen: klare Auskunft
    const nein: typeof fetch = async (url) => (String(url).includes('/token') ? new Response(JSON.stringify({ access_token: 'AT' }), { status: 200 }) : new Response('', { status: 403 }));
    assert.match((await abrufen(db, register, { id: l.bau.id }, nein)).fehler[0] ?? '', /neu „Mit Microsoft anmelden“/);
  } finally { await weg(); }
});

test('Posteingang über die App des Büros (09.12.2026, wie bisher): eigenes Postfach aus dem Konto und zugewiesene gemeinsame, ohne Anmeldung', async () => {
  const { abrufen } = await import('../src/server/eingang');
  const { db, weg } = await frischeDb();
  try {
    const l = await leute(db);
    await tun(db, SYSTEM, { objekt: 'mailserver', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000e0a11', werte: { m365_mandant: 'gk3.de', m365_app: 'app-1', eingang_app: true } });
    await geheimnisSetzen(db, 'm365.geheimnis', 'g');
    await tun(db, SYSTEM, { objekt: 'benutzer', art: 'aendern', objektId: l.bau.id, werte: { email: 'Bau@gk3.de' } });
    await tun(db, SYSTEM, { objekt: 'gemeinsames_postfach', art: 'anlegen', objektId: randomUUID(), werte: { adresse: 'rechnungen@gk3.de', name: 'Rechnungen', fuer: l.bau.id } });
    await tun(db, SYSTEM, { objekt: 'gemeinsames_postfach', art: 'anlegen', objektId: randomUUID(), werte: { adresse: 'privat@gk3.de', fuer: '' } });
    const p = randomUUID();
    await tun(db, SYSTEM, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Erweiterung Tierheim', nummer: 'A481', strasse: 'Grillostraße 24', ort: 'Essen', status: 'aktiv' } });
    await tun(db, SYSTEM, { objekt: 'projekt_mitglied', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, benutzer: l.bau.id } });
    const jetzt = new Date().toISOString(), gefragt: string[] = [], token: string[] = [];
    const m = (id: string, an: string, betreff: string) => ({ id, subject: betreff, from: { emailAddress: { address: 'a@b.de', name: 'a' } }, toRecipients: [{ emailAddress: { address: an } }], ccRecipients: [],
      receivedDateTime: jetzt, bodyPreview: 'Text', body: { content: 'Text' }, hasAttachments: false, webLink: '' });
    const graph: typeof fetch = async (url, init) => {
      const u = String(url);
      if (u.includes('/token')) { token.push(String(init?.body ?? '')); return new Response(JSON.stringify({ access_token: 'AT' }), { status: 200 }); }
      const wer = /\/v1\.0\/(users\/[^/]+|me)\/mailFolders\/inbox\/messages/.exec(u)?.[1];
      if (!wer) return new Response('{}', { status: 404 });
      gefragt.push(decodeURIComponent(wer));
      return new Response(JSON.stringify({ value: wer.includes('rechnungen') ? [m('r1', 'rechnungen@gk3.de', 'A481 Rechnung Dachdecker')] : [m('e1', 'bau@gk3.de', 'A481 Termin Baubesprechung')] }), { status: 200 });
    };
    const r = await abrufen(db, register, { id: l.bau.id }, graph);
    assert.deepEqual(r.fehler, []);
    assert.deepEqual(gefragt.sort(), ['users/bau@gk3.de', 'users/rechnungen@gk3.de'], 'eigenes aus dem Konto und das zugewiesene – nicht das nicht zugewiesene, nie /me');
    assert.ok(token.every((t) => t.includes('client_credentials')), 'als App angemeldet, keine Anmeldung einer Person');
    assert.deepEqual((await db.query('select betreff, postfach from o_eingang where benutzer = $1 and not geloescht order by betreff', [l.bau.id])).rows.map((x) => [x.betreff, x.postfach]),
      [['A481 Rechnung Dachdecker', 'rechnungen@gk3.de'], ['A481 Termin Baubesprechung', 'bau@gk3.de']]);
    // wer selbst ein Postfach eingerichtet hat (Mein Konto), liest weiter dieses – nicht zusätzlich über die App
    const pf = randomUUID();
    await tun(db, SYSTEM, { objekt: 'postfach', art: 'anlegen', objektId: pf, werte: { inhaber: l.bau.id, absender: 'bau@gk3.de', art: 'm365' } });
    await geheimnisSetzen(db, `postfach.${pf}.m365`, 'RT'); gefragt.length = 0;
    await abrufen(db, register, { id: l.bau.id }, graph);
    assert.deepEqual(gefragt.sort(), ['me', 'users/rechnungen@gk3.de']);
  } finally { await weg(); }
});

test('Vordrucke aus dem Netz: erster Abgleich legt still an, danach neu und neue Fassung', async () => {
  const { vordruckeAbgleichen } = await import('../src/server/bauantrag');
  const { readFileSync } = await import('node:fs');
  const pdf = readFileSync(new URL('./daten/anlage_i_2.pdf', import.meta.url)), pdf2 = Buffer.concat([pdf, Buffer.from('\n%anders')]);
  let seite = '<a href="/f/a1.pdf">Anlage I-1 Bauantrag</a><a href="/f/a2.pdf">Anlage I-2 vereinfacht</a><a href="/f/a3.pdf">Anlage I-3 Freistellung</a>';
  let pdfs: Record<string, Buffer> = { a1: pdf, a2: pdf, a3: pdf };
  const netz: typeof fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('.pdf')) { const k = u.split('/').pop()!.replace('.pdf', ''); return pdfs[k] ? new Response(new Uint8Array(pdfs[k])) : new Response('', { status: 404 }); }
    return new Response(seite);
  };
  let gestoert = true;
  const dienst = createServer((_req, res) => { res.statusCode = gestoert ? 503 : 200; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(gestoert ? { fehler: 'gestört' } : { felder: [{ name: 'Bauherr' }], seiten: [[595, 842]] })); });
  await new Promise<void>((r) => dienst.listen(0, '127.0.0.1', r));
  const dienstVorher = process.env.DATEIDIENST_URL; process.env.DATEIDIENST_URL = `http://127.0.0.1:${(dienst.address() as { port: number }).port}`;
  const { db, weg } = await frischeDb();
  try {
    const r0 = await vordruckeAbgleichen(db, register, netz, false);
    assert.match(r0.fehler, /gestört/);
    assert.equal((await db.query("select count(*)::int as n from o_vordruck where url <> ''")).rows[0].n, 0, 'Dateidienst gestört: nichts ohne Felder gespeichert');
    gestoert = false;
    const r1 = await vordruckeAbgleichen(db, register, netz, false);
    // früher ohne Felder gespeichert: der nächste Abgleich holt sie nach, ohne den Vordruck als geändert zu melden
    await tun(db, SYSTEM, { objekt: 'vordruck', art: 'aendern', objektId: String((await db.query("select id from o_vordruck where nr = 'I/1' and not geloescht")).rows[0].id), werte: { felder: '[]', seiten: '[]' } });
    assert.deepEqual((await vordruckeAbgleichen(db, register, netz, false)).geaendert, []);
    assert.match((await db.query("select felder from o_vordruck where nr = 'I/1' and not geloescht")).rows[0].felder, /Bauherr/);
    const v = async () => (await db.query("select nr, abgleich from o_vordruck where land = 'Nordrhein-Westfalen' and not geloescht order by nr")).rows.map((x) => [x.nr, x.abgleich]);
    assert.equal(r1.fehler, '', r1.fehler);
    assert.deepEqual(await v(), [['I/1', 'aktuell'], ['I/2', 'aktuell'], ['I/3', 'aktuell']], 'erster Abgleich: still');
    seite += '<a href="/f/a4.pdf">Anlage I-4 Werbeanlage</a>'; pdfs = { ...pdfs, a2: pdf2, a4: pdf };
    const r2 = await vordruckeAbgleichen(db, register, netz, false);
    assert.deepEqual([r2.neu, r2.geaendert], [['I/4'], []], 'gleiche Adresse: unverändert, ohne neues Laden');
    seite = seite.replace('/f/a2.pdf', '/f/a2n.pdf'); pdfs = { ...pdfs, a2n: pdf2 };
    const r3 = await vordruckeAbgleichen(db, register, netz, false);
    assert.deepEqual(r3.geaendert, ['I/2']);
    assert.deepEqual(await v(), [['I/1', 'aktuell'], ['I/2', 'geaendert'], ['I/3', 'aktuell'], ['I/4', 'neu']]);
    const r4 = await vordruckeAbgleichen(db, register, async () => new Response('<p>Seite umgebaut</p>'), false);
    assert.match(r4.fehler, /keine Vordrucke/);
    // große Vordrucke: Formularfelder über 20 000 Zeichen werden gespeichert (vorher „Höchstens 20000 Zeichen“)
    const { pruefeWerte } = await import('../src/kern/modell');
    const vm = register.modell('vordruck')!, gross = JSON.stringify(Array.from({ length: 900 }, (_, i) => ({ name: `Feld ${i} mit langem Namen`, typ: 'text', rect: [1, 2, 3, 4] })));
    assert.ok(gross.length > 20000 && pruefeWerte(vm, { titel: 'X', felder: gross }, false).felder === gross, 'Formularfelder dürfen lang sein');
    assert.throws(() => pruefeWerte(register.modell('bauantrag')!, { notiz: 'x'.repeat(20001) }, false), /Höchstens 20000 Zeichen/, 'sonst bleibt die Grenze');
    // eigene Adresse aus dem Büro; Weiterleitungen werden einzeln verfolgt
    const { BAUANTRAG_EINSTELLUNG_ID } = await import('../src/module/bauantrag/beipackzettel');
    assert.equal((await db.query('select count(*)::int as n from o_bauantrag_einstellung')).rows[0].n, 1, 'App-Einstellung ab Werk einmal da');
    await tun(db, (await leute(db)).leitung, { objekt: 'bauantrag_einstellung', art: 'aendern', objektId: BAUANTRAG_EINSTELLUNG_ID, werte: { vordrucke_quelle: 'https://beispiel.test/formulare' } });
    const gefragt: string[] = [];
    const umgeleitet: typeof fetch = async (url, o) => {
      const u = String(url); gefragt.push(u);
      if (u === 'https://beispiel.test/formulare') { assert.equal(o?.redirect, 'manual'); return new Response('', { status: 302, headers: { location: '/neu' } }); }
      return netz(url, o);
    };
    assert.equal((await vordruckeAbgleichen(db, register, umgeleitet, false)).fehler, '');
    assert.deepEqual(gefragt.slice(0, 2), ['https://beispiel.test/formulare', 'https://beispiel.test/neu'], 'eingestellte Adresse, Weiterleitung selbst gefolgt');
  } finally { await weg(); dienst.close(); if (dienstVorher === undefined) delete process.env.DATEIDIENST_URL; else process.env.DATEIDIENST_URL = dienstVorher; }
});

test('Bauzeitenplan: zugeklappte Gruppe in der Farbe der Gewerke (wie bisher)', async () => {
  const { gruppenFarbe, gewerkFarbe } = await import('../src/module/bauzeitenplan/plan');
  const z = (id: string, ebene: number, w: Record<string, unknown> = {}) => ({ id, werte: { ebene, ...w } });
  const reihe = [z('g', 0), z('a', 1, { gewerk: 'Maler', dauer: 3, fortschritt: 100 }), z('b', 1, { gewerk: 'Fliesen', dauer: 10 }), z('h', 0, { gewerk: 'Dach' }), z('c', 1, { dauer: 2 }), z('i', 0), z('d', 1, { dauer: 4 })];
  const g = gruppenFarbe(reihe, 0)!;
  assert.equal(g.farbe, gewerkFarbe('Fliesen'), 'das Gewerk mit den meisten Arbeitstagen');
  assert.equal(Math.round(g.fortschritt), 23, 'Fortschritt nach Dauer gemittelt');
  assert.equal(gruppenFarbe(reihe, 3)!.farbe, gewerkFarbe('Dach'), 'Gruppe eines Gewerks: seine Farbe');
  assert.equal(gruppenFarbe(reihe, 5), null, 'nichts Farbiges darunter: grau');
  assert.equal(gruppenFarbe([z('g', 0, { farbe: '#123456' }), z('a', 1, { gewerk: 'Maler', dauer: 1 })], 0)!.farbe, '#123456', 'eigene Farbe zuerst');
  assert.equal(gruppenFarbe([z('g', 0), z('a', 1, { gewerk: 'Maler', dauer: 1 })], 0, { Maler: '#abcdef' })!.farbe, '#abcdef', 'gewählte Gewerkfarbe');
});

test('Umkreis um die Baustelle: Entfernung, „30 km“, Filter', async () => {
  const { km, umkreisAus, ortSchluessel } = await import('../src/kern/umkreis');
  const { erfuellt, umkreisDazu, satz, LEER } = await import('../src/kern/filterbedingung');
  const essen = { lat: 51.4556, lon: 7.0116 }, bochum = { lat: 51.4818, lon: 7.2162 }, berlin = { lat: 52.52, lon: 13.405 };
  assert.ok(Math.abs(km(essen, bochum) - 14.4) < 1 && Math.abs(km(essen, berlin) - 453) < 5, `${km(essen, bochum)} / ${km(essen, berlin)}`);
  assert.deepEqual(['30 km', '30km', ' 5 KM ', 'im Umkreis von 12 km', '+10km', '+ 10 km', 'im Umkreis 7', '30', '45127', 'km', '0 km', '2000 km'].map((t) => umkreisAus(t)?.km ?? null), [30, 30, 5, 12, 10, 10, 7, null, null, null, null, null]);
  assert.deepEqual(['Essen + 50 km', 'Bochum +30km', '44787 Bochum + 5 km', '+10km'].map(umkreisAus), [{ km: 50, um: 'Essen' }, { km: 30, um: 'Bochum' }, { km: 5, um: '44787 Bochum' }, { km: 10, um: '' }]);
  assert.equal(ortSchluessel(' 45127 ', 'Essen  '), '45127 Essen');
  const b = umkreisDazu(LEER, 'f:ort', { km: 20, um: '' });
  assert.equal(erfuellt(b, () => ['Bochum'], undefined, () => 14), true);
  assert.equal(erfuellt(b, () => ['Berlin'], undefined, () => 420), false);
  assert.equal(erfuellt(b, () => ['?'], undefined, () => null), false, 'unbekannter Ort: nicht im Umkreis');
  assert.equal(umkreisDazu(b, 'f:ort', { km: 50, um: '' }).gruppen[0]!.werte.length, 1, 'ein neuer Umkreis ersetzt den alten');
  // um einen genannten Ort: die Mitte geht mit an die Entfernung
  const c = umkreisDazu(LEER, 'f:ort', { km: 30, um: 'Bochum' });
  assert.equal(erfuellt(c, () => ['Essen'], undefined, (_a, um) => (um === 'Bochum' ? 14 : 999)), true);
  assert.equal(satz(c, () => 'Ort'), 'Ort: im Umkreis von 30 km um Bochum');
  assert.equal(satz(b, () => 'Ort'), 'Ort: im Umkreis von 20 km um die Baustelle');
});

test('Übertrag auf Folgeseiten (28.12.2026): Das Skript für das PDF bindet nichts ein – was von außen käme, gäbe es im Druckdienst nicht', async () => {
  const { readFileSync } = await import('node:fs');
  assert.doesNotMatch(readFileSync(new URL('../src/kern/uebertrag.ts', import.meta.url), 'utf8'), /^import (?!type )/m);
});

test('Übertrag mit Briefbogen: die erste Seite rechnet mit den Rändern des Briefbogens, auf allen Seiten jede', async () => {
  const { uebertragMasse } = await import('../src/kern/druck');
  const a = register.module.find((m) => m.id === 'ava')!.ausdrucke!.find((x) => x.id === 'ava.lv')!;
  const ohne = uebertragMasse(a, {});
  assert.equal(ohne.ersteHoeheMm, undefined);
  const erste = uebertragMasse(a, {}, undefined, { oben: 60, unten: 30, alle: false });
  assert.equal(erste.ersteHoeheMm, 297 - 90);
  assert.equal(erste.hoeheMm, ohne.hoeheMm);
  const alle = uebertragMasse(a, {}, undefined, { oben: 60, unten: 30, alle: true });
  assert.equal(alle.hoeheMm, 297 - 90);
  assert.equal(alle.ersteHoeheMm, undefined);
});

test('Nur für eine Person (eigenFeld): schreibt das Programm für sie (genehmigter Urlaub), bekommt nur sie den Befehl – andere dürfen nicht', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { mit, bau } = await leute(db);
    const t = randomUUID();
    await tun(db, { ...SYSTEM, name: 'Leitung (Urlaubsantrag)' }, { objekt: 'zeit_tag', art: 'anlegen', objektId: t, werte: { benutzer: mit.id, tag: '2026-12-22', abw: 'urlaub' } });
    assert.ok((await befehleSeit(db, mit, 0)).some((b) => b.objektId === t), 'die Person bekommt ihn');
    assert.ok(!(await befehleSeit(db, bau, 0)).some((b) => b.objektId === t), 'andere nicht');
    await assert.rejects(tun(db, bau, { objekt: 'zeit_tag', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: mit.id, tag: '2026-12-23', abw: 'urlaub' } }));
  } finally { await weg(); }
});

test('PDF-Editor: Schlüssel je Plan und Person, Striche lesen/anlegen/löschen, nur eigene löschen, fremde Seite und falscher Schlüssel', async () => {
  const { sitzungAnlegen } = await import('../src/server/anmeldung');
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    const { leitung, mit } = await leute(db);
    const p = randomUUID();
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus A', ordner: 'Haus A' } });
    const cookie = `bp_sitzung=${await sitzungAnlegen(db, leitung.id)}`;
    const oeffnen = (pfad: string) => app.inject({ method: 'GET', url: `/api/pdfeditor/oeffnen?projekt=${p}&pfad=${encodeURIComponent(pfad)}`, headers: { cookie } });
    assert.equal((await oeffnen('Pläne/Liste.xlsx')).statusCode, 415, 'nur PDF');
    assert.equal((await oeffnen('../geheim.pdf')).statusCode, 400, 'kein Weg aus dem Projektordner');
    assert.equal((await app.inject({ method: 'GET', url: `/api/pdfeditor/oeffnen?projekt=${p}&pfad=a.pdf` })).statusCode, 401, 'nur angemeldet');
    const r = await oeffnen('Pläne/Grundriss EG.pdf');
    assert.equal(r.statusCode, 200);
    const link = (r.json() as { link: string }).link;
    assert.match(link, /^pdfeditor:\/\/open\?u=/);
    const adresse = new URL(new URL(link).searchParams.get('u')!), basis = adresse.pathname + adresse.search;
    const mitId = (u: string, id: string) => u.replace('?', `/${id}?`);
    const d = (await app.inject({ method: 'GET', url: basis })).json() as { name: string; wer: string; pdf: string; striche: string };
    assert.equal(d.name, 'Grundriss EG.pdf'); assert.equal(d.wer, leitung.name); assert.equal(d.striche, basis.replace('?', '/striche?'));
    const neu = await app.inject({ method: 'POST', url: d.striche, payload: { anker: 'ziel:seite:1', form: 'wolke', farbe: '#e0322b', punkte: [[10.04, 20], [300, 400]] } });
    assert.equal(neu.statusCode, 200);
    const eigen = (neu.json() as { id: string }).id;
    assert.equal((await app.inject({ method: 'POST', url: d.striche, payload: { anker: 'ziel:seite:1', form: 'bild', punkte: [[1, 1], [2, 2]] } })).statusCode, 409, 'Bild ohne PNG abgelehnt');
    // Foto, Stempel, Unterschrift aus dem Editor (04.12.2026): PNG als Base64, zurück über /bild/<Kennung>
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
    const bildNeu = await app.inject({ method: 'POST', url: d.striche, payload: { anker: 'ziel:seite:1', form: 'bild', farbe: '#111111', punkte: [[10, 10], [80, 40]], png: png.toString('base64') } });
    assert.equal(bildNeu.statusCode, 200, 'Bild aus dem Editor angenommen');
    const bildStrich = ((await app.inject({ method: 'GET', url: d.striche })).json() as { striche: { id: string; werte: Record<string, unknown> }[] }).striche.find((s) => s.id === (bildNeu.json() as { id: string }).id)!;
    assert.equal(bildStrich.werte.form, 'bild');
    const bildZurueck = await app.inject({ method: 'GET', url: mitId(basis.replace('?', '/bild?'), String(bildStrich.werte.bild)) });
    assert.ok(bildZurueck.statusCode === 200 && Buffer.compare(bildZurueck.rawPayload, png) === 0, 'dasselbe PNG zurück');
    assert.equal((await app.inject({ method: 'DELETE', url: mitId(d.striche, bildStrich.id) })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: d.striche, payload: { anker: 'druck:x', form: 'stift', punkte: [[1, 1]] } })).statusCode, 400, 'nur Seiten eines PDFs');
    // ein Strich einer Kollegin auf demselben Plan
    const fremd = randomUUID();
    await tun(db, leitung, { objekt: 'skizzenstrich', art: 'anlegen', objektId: fremd, werte: { projekt: p, ziel: 'datei:Pläne/Grundriss EG.pdf', anker: 'ziel:seite:2', form: 'text', farbe: '#1d6fd6', punkte: '[[5,5]]', text: 'Maß?', von: mit.id, zeit: '2026-12-03T09:00:00Z' } });
    const liste = (await app.inject({ method: 'GET', url: d.striche })).json() as { striche: { id: string; eigen: boolean; von: string; werte: Record<string, unknown> }[] };
    assert.deepEqual(liste.striche.map((s) => [s.id, s.eigen, s.von]), [[fremd, false, mit.name], [eigen, true, leitung.name]]);
    assert.equal(liste.striche[1]!.werte.punkte, '[[10,20],[300,400]]', 'gerundet wie im Bauportal');
    const proto = (await db.query("select benutzer_id, herkunft from kern_befehl where objekt_id = $1", [eigen])).rows[0];
    assert.equal(proto.benutzer_id, leitung.id, 'angelegt als die Person (Rechte der Datenbank)'); assert.equal(proto.herkunft, 'pdfeditor');
    assert.equal((await app.inject({ method: 'DELETE', url: mitId(d.striche, fremd) })).statusCode, 403, 'fremde Striche bleiben');
    assert.equal((await app.inject({ method: 'DELETE', url: mitId(d.striche, eigen) })).statusCode, 200);
    assert.equal((await app.inject({ method: 'DELETE', url: mitId(d.striche, eigen) })).statusCode, 200, 'schon weg: kein Fehler');
    assert.deepEqual(((await app.inject({ method: 'GET', url: d.striche })).json() as { striche: { id: string }[] }).striche.map((s) => s.id), [fremd]);
    assert.equal((await app.inject({ method: 'GET', url: basis.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')) })).statusCode, 404, 'veränderter Schlüssel gilt nicht');
  } finally { await app.close(); await weg(); }
});

test('GAEB DA 2000 (P83/P84): Schlüsselwörter, OZ nach LVGlied, RTF-Texte, Windows-1252', async () => {
  const g = await import('../src/module/ava/gaeb');
  const rtf = (t: string) => `{\\rtf1\\ansi\\deff0{\\fonttbl\\f0\\fmodern Courier New;}\n${t}\\par}`;
  const p83 = `#begin[GAEB]0
#begin[GAEBInfo]1
[Version]1.2[end]
[Zeichensatz]ANSI[end]
#end[GAEBInfo]
#begin[PrjInfo]
[NamePrj]A481[end]
[BezPrj]Tierheim Essen[end]
#end[PrjInfo]
#begin[Vergabe]
[DP]83[end]
#begin[LV]
#begin[LVInfo]
[Name]034[end]
[Bez]Malerarbeiten[end]
#begin[LVGlied]
[Typ]LVStufe[end]
[Laenge]2[end]
#end[LVGlied]
#begin[LVGlied]
[Typ]Position[end]
[Laenge]4[end]
#end[LVGlied]
#begin[LVGlied]
[Typ]Index[end]
[Laenge]1[end]
#end[LVGlied]
#end[LVInfo]
#begin[Hinweis]
#begin[Beschreibung]
[Langtext]${rtf('Vorbemerkungen\\par Alle Wei\\\'dfe Fl\\\'e4chen')}[end]
#end[Beschreibung]
#end[Hinweis]
#begin[LVBereich]5
[OZ]01[end]
[Bez]Innenwände[end]
#begin[Position]6
[OZ]010010[end]
[Menge]200,000[end]
[ME]m2[end]
#begin[Beschreibung]
[Kurztext]${rtf('Wände streichen')}[end]
[Langtext]${rtf('Dispersionsfarbe, {\\b zweimal}\\par Weiß \\{matt\\}')}[end]
#end[Beschreibung]
#end[Position]
#begin[Position]
[OZ]010020[end]
[Bedarf]E[end]
[Menge]10[end]
[ME]m[end]
#begin[Beschreibung]
[Kurztext]Risse schließen[end]
#end[Beschreibung]
#end[Position]
#end[LVBereich]
#end[LV]
#end[Vergabe]
#end[GAEB]98|306`;
  const lv = g.gaebLesen(g.gaebDekodieren(new Uint8Array(Buffer.from(p83, 'latin1'))));
  assert.equal(lv.dp, '83'); assert.equal(lv.name, 'Malerarbeiten'); assert.equal(lv.projekt, 'A481 Tierheim Essen');
  assert.deepEqual(lv.posten.map((x) => [x.oz, x.art, x.kurztext, x.menge, x.einheit]), [
    ['0~a', 'hinweis', 'Vorbemerkungen', null, ''], ['01', 'titel', 'Innenwände', null, ''], ['01.0010', 'normal', 'Wände streichen', 200, 'm2'], ['01.0020', 'bedarf', 'Risse schließen', 10, 'm']]);
  assert.equal(lv.posten[0]!.langtext, 'Vorbemerkungen\nAlle Weiße Flächen', 'RTF: \\par als Zeile, \\\'xx als Windows-1252');
  assert.equal(lv.posten[2]!.langtext, 'Dispersionsfarbe, zweimal\nWeiß {matt}', 'RTF: Gruppen und maskierte Klammern');
  const p84 = p83.replace('[DP]83[end]', '[DP]84[end]\n#begin[AN]\n[Name1]Maler Müller GmbH[end]\n#end[AN]').replace('[OZ]010010[end]', '[OZ]010010[end]\n[EP]7,50[end]\n[GB]1500,00[end]');
  const a = g.gaebLesen(g.gaebDekodieren(new Uint8Array(Buffer.from(p84, 'latin1'))));
  assert.equal(a.dp, '84'); assert.equal(a.bieter, 'Maler Müller GmbH');
  assert.deepEqual(a.posten.filter((x) => x.ep != null).map((x) => [x.oz, x.ep]), [['01.0010', 7.5]], 'P84: Einheitspreis an der Position');
  assert.equal(g.rtfText('{\\rtf1{\\fonttbl\\f0 Arial;}\\uc1\\u8364?uro\\par}'), '€uro', 'RTF: Unicode mit Ersatzzeichen');
  // eingerückte Datei (Mosaik, 17.12.2026): die Einrückung vor den Folgezeilen eines Langtexts gehört nicht zum Text
  const ein = p84.replace('[Kurztext]Risse schließen[end]', '[Langtext]Risse schließen\n      Breite\t:\tbis 2 mm[end]\n      [Kurztext]Risse schließen[end]');
  assert.equal(g.gaebLesen(g.gaebDekodieren(new Uint8Array(Buffer.from(ein, 'latin1')))).posten[3]!.langtext, 'Risse schließen\nBreite\t:\tbis 2 mm');
});

test('Wärmeschutz: Musteraufbauten wie bisher – Reihenfolge im Gebäudemodell', async () => {
  const m = await import('../src/module/waermeschutz/muster');
  assert.equal(m.MUSTER.length, 317, 'die 225 Muster des bisherigen Bauportals und 92 mit den Dämmstoffen vom Dezember 2026'); assert.equal(new Set(m.MUSTER.map((x) => x.name)).size, 317, 'jeder Name einmal');
  const wand = m.MUSTER.find((x) => x.name === 'KS 17,5 + WDVS EPS 035 16 cm')!, boden = m.MUSTER.find((x) => x.typ === 'bodenplatte')!;
  assert.deepEqual(m.aufbauSchichten(wand).map((x) => x.b), ['putz_wdvs', 'eps_035', 'ks_1800', 'putz_kalkgips'], 'Wand: außen → innen');
  assert.equal(m.aufbauSchichten(boden)[0]!.b, 'fliesen', 'Bodenplatte: oben → unten bleibt');
  assert.deepEqual(m.musterBaustoffe(m.MUSTER.find((x) => x.name === 'Fachwerk mit Lehmausfachung 14 (Bestand)')!), ['putz_lehm', 'lehmstein', 'holz_laub', 'putz_kalk'], 'Gefach-Baustoff gehört dazu');
});

test('PDF-Editor verbinden: Prüfzahl, Schlüssel genau einmal, nur Editor-Wege, Projekte, Plan öffnen, Einladungen, Trennen', async () => {
  const { sitzungAnlegen } = await import('../src/server/anmeldung');
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    const { leitung, mit } = await leute(db);
    const p = randomUUID();
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus B', nummer: '2026-07', ordner: 'Haus B' } });
    const cookie = `bp_sitzung=${await sitzungAnlegen(db, leitung.id)}`;
    // Editor holt einen Vorgang, im Browser bestätigt die angemeldete Person
    const v = (await app.inject({ method: 'POST', url: '/pdfeditor/verbinden', payload: { name: 'Büro-PC' } })).json() as { code: string; pruefzahl: string; adresse: string };
    assert.match(v.pruefzahl, /^\d{6}$/); assert.match(v.adresse, /\/\?pdfeditor=/);
    assert.deepEqual((await app.inject({ method: 'GET', url: `/pdfeditor/verbinden/${v.code}` })).json(), { fertig: false });
    assert.equal((await app.inject({ method: 'GET', url: `/api/pdfeditor/verbinden/${v.code}` })).statusCode, 401, 'Bestätigen nur angemeldet');
    const info = (await app.inject({ method: 'GET', url: `/api/pdfeditor/verbinden/${v.code}`, headers: { cookie } })).json() as { pruefzahl: string; name: string };
    assert.equal(info.pruefzahl, v.pruefzahl, 'beide Seiten zeigen dieselbe Prüfzahl'); assert.equal(info.name, 'Büro-PC');
    assert.equal((await app.inject({ method: 'POST', url: `/api/pdfeditor/verbinden/${v.code}`, headers: { cookie }, payload: {} })).statusCode, 200);
    const fertig = (await app.inject({ method: 'GET', url: `/pdfeditor/verbinden/${v.code}` })).json() as { fertig: boolean; token: string; wer: string };
    assert.equal(fertig.fertig, true); assert.equal(fertig.wer, leitung.name);
    assert.equal((await app.inject({ method: 'GET', url: `/pdfeditor/verbinden/${v.code}` })).statusCode, 404, 'Schlüssel kommt nur einmal');
    const auth = { authorization: `Bearer ${fertig.token}` };
    // der Schlüssel gilt nur für die Editor-Wege
    assert.equal((await app.inject({ method: 'GET', url: '/api/schnappschuss', headers: auth })).statusCode, 401, 'keine übrige Schnittstelle');
    assert.equal((await app.inject({ method: 'GET', url: '/pdfeditor/konto' })).statusCode, 401);
    assert.deepEqual((await app.inject({ method: 'GET', url: '/pdfeditor/konto', headers: auth })).json(), { wer: leitung.name });
    const projekte = ((await app.inject({ method: 'GET', url: '/pdfeditor/konto/projekte', headers: auth })).json() as { projekte: { id: string; nummer: string }[] }).projekte;
    assert.ok(projekte.some((x) => x.id === p && x.nummer === '2026-07'));
    // Pläne wie in „Pläne“: neuester Stand zuerst, ältere dahinter, PDFs ohne Plannummer und Fotos nicht (gespeicherte Dateiliste)
    await tun(db, SYSTEM, { objekt: 'ablage', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000ab1a6', werte: { freigabe: '//srv/projekte' } });
    const datei = (pfad: string, geaendert = '2026-11-01T10:00:00') => ({ pfad, geaendert, groesse: 100 });
    await db.query('insert into kern_ordnerliste (ordner, stand, daten) values ($1, now(), $2)', ['Haus B', JSON.stringify({ dateien: [
      datei('9. Pläne/A526 5.1.1.2 Grundriss EG.pdf'), datei('9. Pläne/A526 5.1.1.2 INDEX B Grundriss EG neu.pdf', '2026-11-20T10:00:00'),
      datei('9. Pläne/A526 ELT 5.1.1.3 Elektro OG.pdf'), datei('9. Pläne/Baustelleneinrichtung.pdf'), datei('Fotos/A526 5.1.9.9 Foto.pdf')] })]);
    const plR = await app.inject({ method: 'GET', url: `/pdfeditor/konto/plaene?projekt=${p}`, headers: auth }); assert.equal(plR.statusCode, 200, plR.body);
    const pl = (plR.json() as { plaene: { nr: string; staende: { index: string; pfad: string }[] }[] }).plaene;
    assert.deepEqual(pl.map((x) => [x.nr, x.staende.map((st) => st.index)]).sort(), [['5.1.1.2', ['B', '']], ['5.1.1.3', ['']]]);
    assert.equal(pl.find((x) => x.nr === '5.1.1.2')!.staende[0]!.pfad, '9. Pläne/A526 5.1.1.2 INDEX B Grundriss EG neu.pdf');
    // Word/Excel mit Bauportal Office (05.12.2026): derselbe Weg wie in „Dateien“ – hier ist Office nicht eingerichtet, eine PDF nie Office
    const of = await app.inject({ method: 'POST', url: '/pdfeditor/konto/office', headers: auth, payload: { projekt: p, pfad: 'Pläne/Kosten.xlsx' } });
    assert.equal(of.statusCode, 409, of.body); assert.match(of.json().fehler, /nicht eingerichtet/);
    assert.equal((await app.inject({ method: 'POST', url: '/pdfeditor/konto/office', payload: { projekt: p, pfad: 'Pläne/Kosten.xlsx' } })).statusCode, 401, 'nur mit dem Schlüssel des Editors');
    // ＋ Neu (07.12.2026): derselbe Weg wie in „Dateien“ – hier ohne Dateidienst, also bis zur Ablage; ohne Schlüssel des Editors nichts
    for (const [m, u, payload] of [['GET', '/pdfeditor/konto/office/vorlagen', undefined], ['POST', '/pdfeditor/konto/office/neu', { projekt: p, ordner: 'Pläne', art: 'xlsx', name: 'Mengen' }]] as const) {
      const r = await app.inject({ method: m, url: u, headers: auth, payload });
      assert.equal(r.statusCode, 424, r.body); assert.match(r.json().fehler, /Dateidienst/);
      assert.equal((await app.inject({ method: m, url: u, payload })).statusCode, 401, u);
    }
    assert.equal((await app.inject({ method: 'POST', url: '/pdfeditor/konto/office/neu', headers: auth, payload: { art: 'xlsx' } })).statusCode, 400, 'ohne Projekt');
    // Plan öffnen: dieselbe Adresse wie beim Knopf, Striche kommen unter der Person an
    const o = (await app.inject({ method: 'POST', url: '/pdfeditor/konto/oeffnen', headers: auth, payload: { projekt: p, pfad: 'Pläne/Ansicht Nord.pdf' } })).json() as { adresse: string };
    const a = new URL(o.adresse), d = (await app.inject({ method: 'GET', url: a.pathname + a.search })).json() as { name: string; striche: string };
    assert.equal(d.name, 'Ansicht Nord.pdf');
    const s = (await app.inject({ method: 'POST', url: d.striche, payload: { anker: 'ziel:seite:1', form: 'haken', farbe: '#2b8a3e', punkte: [[500, 500]] } })).json() as { id: string };
    const z = (await db.query('select von, ziel, projekt from o_skizzenstrich where id = $1', [s.id])).rows[0];
    assert.deepEqual([z.von, z.ziel, z.projekt], [leitung.id, 'datei:Pläne/Ansicht Nord.pdf', p], 'im Protokoll der Planliste („markiert“) unter der Person');
    // Einladung zum Skizzieren von einer Kollegin → Hinweis im Editor, nach dem Öffnen erledigt
    const cookieMit = `bp_sitzung=${await sitzungAnlegen(db, mit.id)}`;
    assert.equal((await app.inject({ method: 'POST', url: '/api/skizze/einladen', headers: { cookie: cookieMit }, payload: { an: [leitung.id], ziel: 'datei:Pläne/Ansicht Nord.pdf', projekt: p, name: 'Ansicht Nord' } })).statusCode, 200);
    const ein = ((await app.inject({ method: 'GET', url: '/pdfeditor/konto/einladungen', headers: auth })).json() as { einladungen: { id: string; pfad: string; von: string; projekt: string }[] }).einladungen;
    assert.equal(ein.length, 1); assert.deepEqual([ein[0]!.pfad, ein[0]!.von, ein[0]!.projekt], ['Pläne/Ansicht Nord.pdf', mit.name, p]);
    assert.equal((await app.inject({ method: 'POST', url: `/pdfeditor/konto/einladungen/${ein[0]!.id}/erledigt`, headers: auth, payload: {} })).statusCode, 200);
    assert.equal(((await app.inject({ method: 'GET', url: '/pdfeditor/konto/einladungen', headers: auth })).json() as { einladungen: unknown[] }).einladungen.length, 0);
    // aus dem Editor einladen (Wunsch 04.12.2026): dieselbe Einladung wie auf der Webseite, die Kollegin sieht sie
    const dd = (await app.inject({ method: 'GET', url: a.pathname + a.search })).json() as { kollegen: string; einladen: string };
    const kol = ((await app.inject({ method: 'GET', url: dd.kollegen })).json() as { kollegen: { id: string; name: string }[] }).kollegen;
    assert.ok(kol.some((k) => k.id === mit.id) && !kol.some((k) => k.id === leitung.id), 'Kolleg:innen ohne mich');
    assert.deepEqual((await app.inject({ method: 'POST', url: dd.einladen, payload: { an: [mit.id] } })).json(), { eingeladen: 1 });
    const zuMir = (await db.query('select von, ziel, projekt from o_skizze_einladung where an = $1 and not geloescht', [mit.id])).rows;
    assert.deepEqual(zuMir.map((x) => [x.von, x.ziel, x.projekt]), [[leitung.id, 'datei:Pläne/Ansicht Nord.pdf', p]]);
    assert.equal((await app.inject({ method: 'POST', url: dd.einladen + 'x', payload: { an: [mit.id] } })).statusCode, 404, 'falscher Schlüssel');
    // Zusammenarbeit (Randleiste im Editor): ich dabei (Editor fragt Striche ab), die Kollegin eingeladen, Link für den Browser
    const dr = (await app.inject({ method: 'GET', url: a.pathname + a.search })).json() as { runde: string; striche: string };
    await app.inject({ method: 'GET', url: dr.striche });
    const ru = (await app.inject({ method: 'GET', url: dr.runde })).json() as { leute: { id: string; stand: string; ich: boolean }[]; link: string };
    assert.deepEqual(ru.leute.map((x) => [x.id, x.stand, x.ich]), [[leitung.id, 'dabei', true], [mit.id, 'eingeladen', false]]);
    assert.match(ru.link, /\?skizze=datei%3APl%C3%A4ne%2FAnsicht%20Nord\.pdf&projekt=/);
    // eigene Datei vom Rechner teilen (Wunsch 04.12.2026): als Dokument im Projekt (Testserver: im Speicher des Bauportals), gleicher Inhalt nur einmal
    const pdf = Buffer.from('%PDF-1.4\n% Probe\n%%EOF\n'), jpg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const teilen = () => app.inject({ method: 'POST', url: '/pdfeditor/konto/teilen', headers: auth, payload: { projekt: p, name: 'Skizze Treppe.pdf', inhalt: pdf.toString('base64'), vorschau: jpg.toString('base64') } });
    const t1 = await teilen(); assert.equal(t1.statusCode, 200, t1.body);
    const u1 = new URL((t1.json() as { adresse: string }).adresse), u2 = new URL(((await teilen()).json() as { adresse: string }).adresse);
    const g1 = (await app.inject({ method: 'GET', url: u1.pathname + u1.search })).json() as { name: string; pdf: string; einladen: string };
    const g2 = (await app.inject({ method: 'GET', url: u2.pathname + u2.search })).json() as { name: string };
    assert.equal(g1.name, 'Skizze Treppe.pdf');
    assert.equal(u1.searchParams.get('t') === u2.searchParams.get('t'), false); assert.equal(g2.name, g1.name);
    assert.equal((await db.query("select count(*)::int as n from o_dokument where projekt = $1 and name = 'Skizze Treppe.pdf'", [p])).rows[0].n, 1, 'gleicher Inhalt: ein Dokument');
    const inh = await app.inject({ method: 'GET', url: g1.pdf }); assert.equal(inh.statusCode, 200, inh.body); assert.deepEqual(inh.rawPayload, pdf, 'dieselbe Datei');
    assert.deepEqual((await app.inject({ method: 'POST', url: g1.einladen, payload: { an: [mit.id] } })).json(), { eingeladen: 1 });
    const dokZiel = (await db.query("select ziel from o_skizze_einladung where an = $1 and ziel like 'datei:dokument/%' and not geloescht", [mit.id])).rows.map((x) => String(x.ziel));
    assert.equal(dokZiel.length, 1);
    // die Kollegin öffnet dieselbe Datei (gleicher Weg wie aus dem Hinweis im Editor)
    await tun(db, leitung, { objekt: 'projekt_mitglied', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, benutzer: mit.id } });   // sehen darf das Projekt, wer dazugehört (Rechte der Datenbank)
    const fmR = await app.inject({ method: 'GET', url: `/api/pdfeditor/oeffnen?projekt=${p}&pfad=${encodeURIComponent(dokZiel[0]!.slice(6))}`, headers: { cookie: cookieMit } }); assert.equal(fmR.statusCode, 200, fmR.body);
    const fuerMit = fmR.json() as { link: string };
    const um = new URL(decodeURIComponent(fuerMit.link.split('u=')[1]!));
    const dm = (await app.inject({ method: 'GET', url: um.pathname + um.search })).json() as { pdf: string };
    assert.deepEqual((await app.inject({ method: 'GET', url: dm.pdf })).rawPayload, pdf);
    assert.equal((await app.inject({ method: 'POST', url: '/pdfeditor/konto/teilen', headers: auth, payload: { projekt: p, name: 'x.pdf', inhalt: Buffer.from('kein pdf').toString('base64') } })).statusCode, 409, 'nur PDF');
    // unter Mein Konto sichtbar und trennbar – danach gilt der Schlüssel nicht mehr
    const ger = (await app.inject({ method: 'GET', url: '/api/pdfeditor/geraete', headers: { cookie } })).json() as { id: string; name: string }[];
    assert.deepEqual(ger.map((g) => g.name), ['Büro-PC']);
    assert.equal((await app.inject({ method: 'GET', url: `/api/pdfeditor/geraete?benutzer=${leitung.id}`, headers: { cookie: cookieMit } })).statusCode, 409, 'fremde Geräte nur mit Recht (Ablehnung)');
    assert.equal((await app.inject({ method: 'POST', url: '/api/pdfeditor/geraet/trennen', headers: { cookie }, payload: { id: ger[0]!.id } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/pdfeditor/konto', headers: auth })).statusCode, 401, 'getrennt');
  } finally { await app.close(); await weg(); }
});

// Papierkorb (Entscheidung 04.12.2026): nach der Frist (Vorgabe 30 Tage, im Büro einstellbar, 0 = nie) endgültig – Zeile und Befehle
import { papierkorbLeeren, papierkorbTage } from '../src/server/papierkorb';
import { BUERO_ID as BUERO_ID_PK } from '../src/module/verwaltung/beipackzettel';
/** Die Häufigkeiten aus dem Katalog „Baualtersklassen“ – dieselbe Datei wie im Katalog-Kanal. */
const HAEUFIG = haeufig.eintraege.map((e) => e.werte as Werte), HK = haeufigkeitenAus(HAEUFIG);
test('Papierkorb: nach 30 Tagen endgültig gelöscht, einstellbar, 0 = nie, nur Gelöschtes', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const alt = randomUUID(), neu = randomUUID(), bleibt = randomUUID();
    for (const id of [alt, neu, bleibt]) await befehlAusfuehren(db, register, admin, bef({ art: 'anlegen', objektId: id, werte: { name: 'K ' + id.slice(0, 4) } }));
    await tun(db, admin, { art: 'loeschen', objektId: alt }); await tun(db, admin, { art: 'loeschen', objektId: neu });
    await db.query("update kern_befehl set zeit = now() - interval '31 days' where objekt_id = $1", [alt]);
    assert.equal(await papierkorbTage(db), 30);
    await tun(db, admin, { objekt: 'buero', objektId: BUERO_ID_PK, werte: { papierkorb_tage: 0 } });
    assert.equal(await papierkorbLeeren(db, register), 0, '0: nie');
    await tun(db, admin, { objekt: 'buero', objektId: BUERO_ID_PK, werte: { papierkorb_tage: null } });
    assert.equal(await papierkorbLeeren(db, register), 1);
    const da = async (id: string) => [(await db.query('select count(*)::int as n from o_kontakt where id = $1', [id])).rows[0].n, (await db.query('select count(*)::int as n from kern_befehl where objekt_id = $1', [id])).rows[0].n];
    assert.deepEqual(await da(alt), [0, 0], 'über 30 Tage: Zeile und Befehle weg');
    assert.deepEqual((await da(neu))[0], 1, 'erst gestern gelöscht: bleibt im Papierkorb');
    assert.deepEqual((await da(bleibt))[0], 1, 'nicht gelöscht: bleibt');
    await db.query("update kern_befehl set zeit = now() - interval '10 days' where objekt_id = $1", [neu]);
    await tun(db, admin, { objekt: 'buero', objektId: BUERO_ID_PK, werte: { papierkorb_tage: 7 } });
    assert.equal(await papierkorbLeeren(db, register), 1, 'eingestellt 7 Tage');
  } finally { await weg(); }
});

test('Papierkorb: ein Schritt heißt nach dem Ganzen, nicht nach einem Teil davon (29.12.2026)', async () => {
  const { kopfVon } = await import('../src/kern/papierkorb');
  const zu = (o: string) => ({ lv: ['projekt'], lv_position: ['projekt', 'lv'], angebot: ['projekt', 'lv'], angebot_preis: ['projekt', 'angebot', 'lv_position'], beleg: ['projekt'] })[o] ?? [];
  const kopf = (...arten: string[]) => kopfVon(arten.map((objekt, i) => ({ objekt, i })), zu);
  assert.deepEqual(kopf('lv', 'lv_position', 'angebot', 'angebot_preis', 'angebot_preis'), { objekt: 'lv', i: 0 });
  assert.deepEqual(kopf('projekt', 'beleg', 'lv', 'lv_position'), { objekt: 'projekt', i: 0 });
  assert.deepEqual(kopf('beleg', 'beleg'), { objekt: 'beleg', i: 1 }, 'lauter gleiche: was zuerst gelöscht wurde');
});

test('Papierkorb: ein großer Schritt steht vollständig da – sonst käme ein LV mit seinen Preisen nur zum Teil zurück (29.12.2026)', async () => {
  const { db, weg } = await frischeDb();
  const { papierkorbRouten } = await import('../src/server/papierkorb'), { default: fastify } = await import('fastify'), app = fastify();
  try {
    const { admin } = await leute(db);
    app.decorateRequest('benutzer', null);
    papierkorbRouten(app, { db, register, nurAngemeldet: async (req) => { (req as unknown as { benutzer: Absender }).benutzer = admin; } });
    const loeschen = (n: number, name: string) => alsBenutzer(db, admin, async (c) => {
      const ids = (await c.query("insert into o_kontakt (id, name) select gen_random_uuid(), $2 || ' ' || i from generate_series(1, $1::int) i returning id", [n, name])).rows.map((x) => x.id as string);
      await c.query('update o_kontakt set geloescht = true where id = any($1)', [ids]);
      await c.query("insert into kern_befehl (id, benutzer_id, benutzer_name, objekt, art, objekt_id) select gen_random_uuid(), $1, $2, 'kontakt', 'loeschen', k from unnest($3::uuid[]) k", [admin.id, admin.name, ids]);
    });
    await loeschen(3, 'Alt'); await loeschen(5100, 'Groß'); await loeschen(2, 'Neu');
    const r = (await app.inject({ method: 'GET', url: '/api/papierkorb' })).json() as { schritte: { eintraege: unknown[] }[] };
    assert.deepEqual(r.schritte.map((s) => s.eintraege.length), [2, 5100], 'die jüngsten Schritte, jeder ganz');
  } finally { await app.close(); await weg(); }
});

test('Personen mit Teams (05.12.2026): Personen, Teams, Ausnahmen – die eine Stelle, die daraus Personen macht', async () => {
  const k = await import('../src/kern/personen');
  const team = (id: string) => (id === 'tA' ? { leitung: 'u1', mitglieder: 'u2,u3' } : undefined);
  assert.deepEqual(k.personenVon('u9,t:tA,-u2', team).sort(), ['u1', 'u3', 'u9']);
  assert.deepEqual(k.personenTeile('u9,t:tA,-u2,-t:tB'), { personen: ['u9'], teams: ['tA'], ohne: ['u2'], ohneTeams: ['tB'] });
  assert.deepEqual(k.personenVon('', team), []);
  assert.deepEqual(k.personenVon('u1,u3,u9,-t:tA', team), ['u9'], 'NICHT Team: seine Leute fallen heraus');
});

test('LV-Nummern je Projekt eindeutig („1“ = „01“), leer angelegt die nächste freie (wie bisher, 15.11.2026)', async () => {
  const { naechsteLaufnummer, naechsterName, ohneNullen } = await import('../src/kern/modell');
  assert.equal(naechsteLaufnummer(['01', '3', 'A', null]), '04');
  assert.equal(naechsteLaufnummer([]), '01');
  assert.deepEqual([naechsterName('Anbau', ['Anbau']), naechsterName('Anbau', ['Anbau 2', 'Garage']), naechsterName('Anbau', ['Anbau 3']), naechsterName('', ['3', '2026-12-28'])], ['Anbau 2', 'Anbau 3', 'Anbau 4', '4']);
  assert.equal(ohneNullen(' 007a '), '7A');
  assert.equal(ohneNullen('0'), '0');
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const p1 = randomUUID(), p2 = randomUUID();
    for (const p of [p1, p2]) await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'P ' + p.slice(0, 4) } });
    const lv = async (projekt: string, nummer: string) => { const id = randomUUID(); await tun(db, admin, { objekt: 'lv', art: 'anlegen', objektId: id, werte: { projekt, name: 'LV', nummer } }); return id; };
    const nr = async (id: string) => (await db.query('select nummer from o_lv where id = $1', [id])).rows[0]?.nummer;
    const a = await lv(p1, '01');
    await assert.rejects(lv(p1, '1'), Eingabefehler, '„1“ gibt es als „01“ schon');
    await lv(p2, '01');   // anderes Projekt: frei
    const leer = await lv(p1, '');
    assert.equal(await nr(leer), '02', 'leer: die nächste freie');
    await assert.rejects(tun(db, admin, { objekt: 'lv', objektId: leer, werte: { nummer: '001' } }), Eingabefehler);
    await tun(db, admin, { objekt: 'lv', objektId: a, werte: { nummer: '05' } });
    assert.equal(await nr(await lv(p1, '')), '06');
  } finally { await weg(); }
});

test('Rüge: die Fotos der übernommenen Mängel als Anlage im Ausdruck (wie bisher), abwählbar als Teil', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const wer = { ...leitung, anmeldename: leitung.name, rolle: rolleId('bueroleitung'), admin: false };
    const [p, b, m1, m2, f1, v] = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Rügehaus' } });
    await tun(db, leitung, { objekt: 'tagesbericht', art: 'anlegen', objektId: b, werte: { projekt: p, nummer: 1, datum: '2026-12-01' } });
    await tun(db, leitung, { objekt: 'bericht_eintrag', art: 'anlegen', objektId: m1, werte: { projekt: p, bericht: b, art: 'mangel', text: 'Riss', reihe: 1 } });
    await tun(db, leitung, { objekt: 'bericht_eintrag', art: 'anlegen', objektId: m2, werte: { projekt: p, bericht: b, art: 'mangel', text: 'anderer Mangel', reihe: 2 } });
    await tun(db, leitung, { objekt: 'foto', art: 'anlegen', objektId: f1, werte: { projekt: p, bericht: b, eintrag: m1, name: 'riss.jpg', beschriftung: 'Riss an der Ecke' } });
    await tun(db, leitung, { objekt: 'foto', art: 'anlegen', werte: { projekt: p, bericht: b, eintrag: m2, name: 'anders.jpg', beschriftung: 'Gehört nicht dazu' } as never });
    await tun(db, leitung, { objekt: 'postvorgang', art: 'anlegen', objektId: v, werte: { projekt: p, art: 'ruege4', betreff: 'Mängel', maengel: m1 } });
    const s = await seiteBauen(db, register, wer, 'post.vorgang', v);
    assert.ok(s.html.includes('Anlage – Fotos zu den Mängeln') && s.html.includes('Riss an der Ecke') && !s.html.includes('Gehört nicht dazu'), 'nur die Fotos der Mängel der Rüge');
    const ohne = await seiteBauen(db, register, wer, 'post.vorgang', v, ['Fotos zu den Mängeln']);
    assert.ok(!ohne.html.includes('Riss an der Ecke'), 'Teil „Fotos zu den Mängeln“ abgewählt');
  } finally { await weg(); }
});

test('Notfallzugang: Kennwort aus dem Stack (NOTFALL_ANMELDENAME / NOTFALL_KENNWORT)', async () => {
  const { db, weg } = await frischeDb();
  try {
    await ersteinrichtung(db, register, { name: 'Erika', anmeldename: 'erika', kennwort: 'altes-kennwort-123' });
    assert.equal(await notfallzugang(db, register, undefined, undefined), null, 'ohne Variablen passiert nichts');
    assert.match(String(await notfallzugang(db, register, undefined, 'neues-kennwort-123')), /gesetzt/);
    assert.ok(await anmelden(db, 'erika', 'neues-kennwort-123'), 'die einzige Administrator:in mit neuem Kennwort');
    assert.equal(await anmelden(db, 'erika', 'altes-kennwort-123'), null);
    await notfallzugang(db, register, 'Notfall', 'noch-ein-kennwort-1');
    const n = await anmelden(db, 'notfall', 'noch-ein-kennwort-1');
    assert.ok(n?.admin, 'neues Konto als Administrator:in');
    assert.match(String(await notfallzugang(db, register, undefined, 'drittes-kennwort-1')), /mehrere/, 'zwei Administrator:innen: Name nötig');
    await assert.rejects(notfallzugang(db, register, 'notfall', 'kurz'), 'zu kurzes Kennwort wird abgelehnt');
    await notfallzugang(db, register, 'buero', 'start-kennwort-123', true);
    const b = await anmelden(db, 'buero', 'start-kennwort-123');
    assert.equal((await db.query('select vorlaeufig from kern_kennwort where benutzer_id = $1', [b!.id])).rows[0].vorlaeufig, true, 'Startkennwort eines neuen Büros: erst ein eigenes vergeben');
  } finally { await weg(); }
});

test('Ersteinrichtung aus der Umgebung (Deploy-Automatik „Neues Büro“): nur leere Felder', async () => {
  const { db, weg } = await frischeDb();
  try {
    assert.deepEqual(await einrichtungAusUmgebung(db, register, {}), [], 'ohne Variablen passiert nichts');
    const z = await einrichtungAusUmgebung(db, register, { BUERO_NAME: 'Planwerk Müller', BUERO_KURZNAME: 'PWM',
      SICHERUNG_FREIGABE: '\\\\nas\\sicherung', SICHERUNG_BENUTZER: 'backup', SICHERUNG_KENNWORT: 'geheim-123' });
    assert.equal(z.length, 3, z.join(' | '));
    const b = (await db.query('select name, kurzname from o_buero')).rows[0];
    assert.deepEqual([b.name, b.kurzname], ['Planwerk Müller', 'PWM']);
    const s = (await db.query('select an, freigabe, benutzer from o_sicherungsziel')).rows[0];
    assert.deepEqual([s.an, s.freigabe, s.benutzer], [true, '\\\\nas\\sicherung', 'backup']);
    assert.equal(await geheimnisLesen(db, 'sicherungsziel.kennwort'), 'geheim-123');
    assert.deepEqual(await einrichtungAusUmgebung(db, register, { BUERO_NAME: 'Anders', SICHERUNG_FREIGABE: '\\\\x\\y' }), [], 'Eingetragenes bleibt');
    assert.equal((await db.query('select name from o_buero')).rows[0].name, 'Planwerk Müller');
    await einrichtungAusUmgebung(db, register, { BUERO_MUSTERPROJEKT: '1' });
    assert.equal((await db.query("select count(*)::int as n from o_projekt where name = 'Musterprojekt Wohnhaus'")).rows[0].n, 1, 'Musterprojekt angelegt');
    await einrichtungAusUmgebung(db, register, { BUERO_MUSTERPROJEKT: '1' });
    assert.equal((await db.query('select count(*)::int as n from o_projekt')).rows[0].n, 1, 'nur einmal – nicht, wenn es schon Projekte gibt');
  } finally { await weg(); }
});

test('Freigabe Bauzeitenplan: mehrere Gewerke; alte Freigaben mit einem Gewerk gelten weiter', async () => {
  const f = await import('../src/module/projekte/freigabe');
  assert.deepEqual(f.freigabeOptionen({ optionen: '{"gewerk":"Elektro","fortschritt":false}' }), { fortschritt: false, meilensteine: true, gewerke: ['Elektro'] });
  assert.deepEqual(f.freigabeOptionen({ optionen: '{"gewerke":["Rohbau","Elektro"]}' }).gewerke, ['Rohbau', 'Elektro']);
  assert.deepEqual(f.freigabeOptionen({ optionen: '' }).gewerke, []);
  const z = (id: string, gewerk: string, gruppe = false) => ({ id, gewerk, ebene: 1, dauer: 2, fortschritt: 50, termin: { gruppe } });
  const plan = { zeilen: [z('g', '', true), z('a', 'Rohbau'), z('b', 'Elektro'), z('c', 'Maler')], links: [{ von: 'a', nach: 'b' }, { von: 'b', nach: 'c' }] } as never;
  const nur = f.planFuerPartner(plan, { fortschritt: true, meilensteine: true, gewerke: ['Rohbau', 'Elektro'] });
  assert.deepEqual(nur.zeilen.map((x) => [x.id, x.ebene]), [['a', 0], ['b', 0]]);
  assert.equal(nur.links.length, 1);
  assert.equal(f.planFuerPartner(plan, f.OPTIONEN_AB_WERK).zeilen.length, 4, 'keins gewählt: alle');
});

test('Türbauer: Normmaß nach DIN 18101 aus dem Rohbaumaß, zwei Bauer, Zubehör als eigene Positionen, Ansicht', async () => {
  const b = await import('../src/module/ava/tuerbau');
  const { tuerenInsLv, ausfuehrung } = await import('../src/module/ava/tueren');
  // Wandöffnung 885 × 2130 → Baurichtmaß 875 × 2125, Türblatt gefälzt 860 × 2110, Zargenfalz 841 × 2108, lichter Durchgang 811 × 2093
  assert.deepEqual(b.normmass(885, 2130), { brm: { b: 875, h: 2125 }, wand: { b: 885, h: 2130 }, blatt: { b: 860, h: 2110 }, falz: { b: 841, h: 2108 }, licht: { b: 811, h: 2093 }, abweichung: { b: 0, h: 0 }, passt: true });
  assert.deepEqual(b.normmass(0.885, 2.005, '1-flg.', 'stumpf')!.blatt, { b: 834, h: 1972 }, 'Maße in m, stumpfes Türblatt');
  assert.deepEqual([b.normmass(950, 2130)!.brm.b, b.normmass(950, 2130)!.abweichung.b, b.normmass(950, 2130)!.passt], [875, 65, false], 'Öffnung zwischen zwei Normbreiten: die kleinere, mit Abweichung');
  assert.equal(b.normmass(882, 2128)!.passt, true, '5 mm Luft');
  assert.equal(b.normmass(1760, 2130, '2-flg.')!.brm.b, 1750, 'zweiflügelig: eigene Reihe');
  assert.equal(b.normmass(500, 2130), null, 'kleiner als jede Normtür');
  assert.equal(b.normText(b.normmass(885, 2130)!), 'Baurichtmaß 875 × 2125 mm (DIN 18101), Türblatt gefälzt 860 × 2110 mm');
  assert.deepEqual(['Innentür', 'Brandschutztür', 'Haustür', 'Nebeneingangstür', 'Außentür', 'Fenster', ''].map(b.bauerVon), ['innen', 'innen', 'aussen', 'aussen', 'aussen', null, 'innen']);
  assert.equal(b.maulweite(0.145), 145); assert.equal(b.maulweite(14.5), 145); assert.equal(b.maulweite(145), 145);
  // Wahl: Feld der Liste bzw. Türbau mit den passenden Häkchen
  const la = b.SCHRITTE.innen.find((s) => s.k === 'licht')!.felder[0]!;
  const w1 = b.wahlSetzen({ ausstattung: 'stopper' }, la, 'din');
  assert.deepEqual(w1, { tuerbau: '{"la":"din"}', ausstattung: 'stopper,licht' });
  assert.deepEqual(b.wahlSetzen({ ...w1 }, la, ''), { tuerbau: null, ausstattung: 'stopper' }, 'Wahl zurückgenommen: Feld leer, Häkchen weg');
  assert.equal(b.wertVon({}, b.SCHRITTE.innen.find((s) => s.k === 'blatt')!.felder[0]!), 'gefaelzt', 'gefälzt ist die Vorgabe');
  assert.deepEqual(b.tuerbauZeilen({ tuerbau: '{"kante":"stumpf","la":"din","oberlicht":true,"seitenteil":"links"}' }), ['Kante: stumpf einschlagend', 'Lichtausschnitt: DIN-Lichtausschnitt', 'Seitenteil: links, verglast', 'Oberlicht: verglast']);
  // LV: gleiche Tür mit und ohne Obentürschließer = eine Position; Zubehör je Art eine Position mit Menge und Einbauposition
  const tuer = (id: string, w: Record<string, unknown>) => ({ id, werte: { liste: 'L', art: 'Innentür', din: 'DIN L', b: 885, h: 2130, zarge: 'Holz-Umfassungszarge', ...w } as Werte });
  const T = [tuer('1', { nr: 'T01', ausstattung: 'otsch,stopper', tuerbau: '{"la":"din"}' }), tuer('2', { nr: 'T02', ausstattung: 'stopper', tuerbau: '{"la":"din"}', anzahl: 2 }), tuer('3', { nr: 'T03', art: 'Haustür', b: 1135, h: 2260, ausstattung: 'eoeff', tuerbau: '{"seitenteil":"rechts"}' })];
  assert.equal(ausfuehrung(T[0]!.werte), ausfuehrung(T[1]!.werte), 'Zubehör zählt nicht zur Ausführung');
  const plan = tuerenInsLv(T, 'L', { lang: true });
  assert.deepEqual(plan.map((z) => [z.art, z.kurztext, z.menge]), [['titel', 'Außentüren', null], ['normal', 'Haustür 1135 × 2260', 1], ['normal', 'Elektrischer Türöffner', 1],
    ['titel', 'Innentüren', null], ['normal', 'Innentür 885 × 2130', 3], ['normal', 'Obentürschließer', 1], ['normal', 'Türstopper', 3]]);
  const innen = plan.find((z) => z.kurztext === 'Innentür 885 × 2130')!;
  assert.match(innen.langtext, /Baurichtmaß 875 × 2125 mm \(DIN 18101\), Türblatt gefälzt 860 × 2110 mm\nAusführung nach Ansicht \(von der Bandseite gesehen\)\.\nLichtausschnitt: DIN-Lichtausschnitt/);
  assert.ok(innen.skizzeMass?.startsWith('<svg') && innen.skizzeMass.includes('DIN L') && innen.massVorgabe === true && innen.skizze?.startsWith('<svg') && !innen.skizze.includes('DIN L'), 'Ansicht der Tür in der Position: mit Maßen (Vorgabe) und ohne');
  assert.match(plan.find((z) => z.kurztext === 'Türstopper')!.langtext, /Einbauposition: T01, T02$/);
  const haus = plan.find((z) => z.kurztext.startsWith('Haustür'))!;
  assert.ok(/Feld 2 Festverglasung/.test(haus.langtext) && !/DIN 18101/.test(haus.langtext), 'Außentür: Seitenteil als Feld des Aufbaus, kein Normmaß nach DIN 18101 – ' + haus.langtext);
  // Ansicht: zweiflügelig zeichnet zwei Blätter, Schiebetür ohne Bänder
  const blaetter = (svg: string) => (svg.match(/stroke-width="1.1"/g) ?? []).length;
  assert.equal(blaetter(b.tuerSvg({ art: 'Innentür', b: 885, h: 2130 })), 1);
  assert.equal(blaetter(b.tuerSvg({ art: 'Innentür', flg: '2-flg.', b: 1760, h: 2130 })), 2);
  assert.ok(!b.tuerSvg({ art: 'Schiebetür', flg: 'Schiebetür', b: 885, h: 2130 }).includes('fill="#666"'), 'Schiebetür ohne Bänder');
});

test('Urlaubsantrag: Über den eigenen entscheidet jemand anderes – auch nicht über „Rückgängig“', async () => {
  const { db, weg } = await frischeDb();
  const app = await baueServer({ db, register, version: 'v-test', umgebung: 'test' });
  try {
    const { mit } = await leute(db), { kennwortSetzen } = await import('../src/server/anmeldung');
    await kennwortSetzen(db, mit.id, 'ein-langes-kennwort');
    const c = (await app.inject({ method: 'POST', url: '/api/anmelden', payload: { anmeldename: 'mit', kennwort: 'ein-langes-kennwort' } })).cookies[0]!;
    const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload, cookies: { [c.name]: c.value } });
    const status = async (id: string) => (await db.query('select status, geloescht from o_zeit_antrag where id = $1', [id])).rows[0];
    const r = (await post('/api/zeiten/abwesenheit/eintragen', { von: '2027-03-01', bis: '2027-03-02', art: 'urlaub' })).json() as { beantragt: boolean; rueck: string };
    const id = String((await db.query('select id from o_zeit_antrag where benutzer = $1', [mit.id])).rows[0].id);
    const selbst = (werte: Record<string, string | boolean>) => tun(db, mit, { objekt: 'zeit_antrag', art: 'aendern', objektId: id, werte });
    await assert.rejects(selbst({ status: 'genehmigt' }), /jemand anderes/);
    await assert.rejects(tun(db, mit, { objekt: 'zeit_antrag', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: mit.id, von: '2027-04-01', bis: '2027-04-02', art: 'urlaub', status: 'genehmigt' } }), /jemand anderes/);
    // der frühere Weg: „Rückgängig“ mit selbst geschriebenen Schritten
    assert.equal((await post('/api/zeiten/abwesenheit/zurueck', { benutzer: mit.id, schritte: [{ objekt: 'zeit_antrag', id, art: 'aendern', werte: { status: 'genehmigt' } }] })).statusCode, 409);
    assert.equal((await status(id)).status, 'offen');
    await selbst({ status: 'zurueckgezogen' }); await selbst({ status: 'offen' });
    // genehmigt: selbst nur noch um Rückzug bitten
    await tun(db, SYSTEM, { objekt: 'zeit_antrag', art: 'aendern', objektId: id, werte: { status: 'genehmigt' } });
    await assert.rejects(selbst({ status: 'offen' }), /jemand anderes/); await assert.rejects(selbst({ bis: '2027-03-09' }), /jemand anderes/); await selbst({ rueckzug: true });
    // Rückgängig wie gedacht: einmal
    assert.equal((await post('/api/zeiten/abwesenheit/zurueck', { rueck: r.rueck })).statusCode, 200); assert.equal((await status(id)).geloescht, true);
    assert.equal((await post('/api/zeiten/abwesenheit/zurueck', { rueck: r.rueck })).statusCode, 409);
  } finally { await app.close(); await weg(); }
});

test('Druckwerk: Urlaubsantrag – Angaben, Entscheidung, Unterschriften; druckt die Person selbst', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { mit, gast } = await leute(db);
    const als = (w: Absender, rolle: string) => ({ ...w, anmeldename: w.name, rolle: rolleId(rolle), admin: rolle === 'admin' });
    const a = randomUUID();
    await tun(db, mit, { objekt: 'zeit_antrag', art: 'anlegen', objektId: a, werte: { benutzer: mit.id, von: '2026-12-21', bis: '2026-12-31', art: 'urlaub', tage: 6, vertretung: 'leitung', status: 'offen' } });
    const s = await seiteBauen(db, register, als(mit, 'mitarbeiter'), 'zeiten.antrag', a);
    for (const t of ['>Urlaubsantrag</h1>', '<dd>Urlaub</dd>', '21.12.2026', '31.12.2026', '<dd>6</dd>', '<dd>beantragt</dd>', 'Antragsteller:in', 'Vorgesetzte:r']) assert.ok(s.html.includes(t), t);
    assert.ok(s.name.startsWith('Urlaubsantrag mit'), s.name);
    await assert.rejects(seiteBauen(db, register, als(gast, 'gast'), 'zeiten.antrag', a), Ablehnung, 'fremder Antrag: kein Ausdruck');
  } finally { await weg(); }
});

test('Druckwerk: Stundennachweis – Tage des Monats mit Arbeitszeit, Stunden je Projekt; nur die eigenen', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { mit, gast } = await leute(db);
    const als = (w: Absender, rolle: string) => ({ ...w, anmeldename: w.name, rolle: rolleId(rolle), admin: rolle === 'admin' });
    const t1 = randomUUID(), t2 = randomUUID();
    await tun(db, mit, { objekt: 'zeit_tag', art: 'anlegen', objektId: t1, werte: { benutzer: mit.id, tag: '2026-11-03', kommen: '08:00', gehen: '16:30', pause: 30, bestaetigt: '2026-11-03' } });
    await tun(db, mit, { objekt: 'zeit_tag', art: 'anlegen', objektId: t2, werte: { benutzer: mit.id, tag: '2026-11-04', abw: 'urlaub' } });
    await tun(db, mit, { objekt: 'zeit_tag', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: mit.id, tag: '2026-12-01', kommen: '07:00', gehen: '18:00', bestaetigt: '2026-12-01' } });
    await tun(db, mit, { objekt: 'zeit_eintrag', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: mit.id, tag: '2026-11-03', von: '08:00', bis: '12:00', art: 'lph5' } });
    const s = await seiteBauen(db, register, als(mit, 'mitarbeiter'), 'zeiten.nachweis', t2);
    for (const t of ['>Stundennachweis</h1>', 'November 2026', '03.11.2026', '8:00', 'Urlaub', 'ohne Projekt', '4:00', 'Mitarbeiter:in']) assert.ok(s.html.includes(t), t);
    assert.ok(!s.html.includes('01.12.2026'), 'nur der Monat des gedruckten Tags');
    await assert.rejects(seiteBauen(db, register, als(gast, 'gast'), 'zeiten.nachweis', t2), Ablehnung, 'fremder Tag: kein Ausdruck');
  } finally { await weg(); }
});

test('Karte: Felder mit kartenZuerst vorn (Adressen: „Art“ ganz oben wie bisher), die Tabelle behält die Reihenfolge', () => {
  assert.deepEqual(kartenFolge([{ n: 'a' }, { n: 'b', kartenZuerst: true }, { n: 'c' }]).map((f) => f.n), ['b', 'a', 'c']);
  const k = register.modell('kontakt')!;
  assert.deepEqual(kartenFolge(k.felder).slice(0, 2).map((f) => f.name), ['art', 'name']);
  assert.equal(k.felder[0]!.name, 'name', 'in der Tabelle bleibt der Name vorn');
});

test('LV: gleiche OZ auch mit anderen Nullen erkennen (09.12.2026)', async () => {
  const { lvZeilen, doppelteOz, ozSchluessel } = await import('../src/module/ava/lvbaum');
  assert.equal(ozSchluessel('01.0010'), ozSchluessel('1.10'));
  const z = lvZeilen([{ id: 'a', werte: { oz: '01', art: 'titel' } }, { id: 'b', werte: { oz: '1', art: 'titel' } }, { id: 'c', werte: { oz: '01.0010' } }, { id: 'd', werte: { oz: '02.0010' } }]);
  assert.deepEqual(doppelteOz(z).map((x) => x.id).sort(), ['a', 'b']);
});

test('Umzug aus der alten Datenbank: Pläne (Einstellungen, Planordner, Gewerke von Hand, Planversandliste)', async () => {
  const { altBereichVon } = await import('../src/server/altdb');
  await import('../src/server/altplaene');
  const { PLAN_EINSTELLUNG_ID } = await import('../src/module/dateien/beipackzettel');
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const pid = randomUUID();
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { name: 'Haus A' } });
    await alsBenutzer(db, SYSTEM, (c) => c.query("update o_projekt set kennung = 'alt:projekt:7' where id = $1", [pid]));
    await tun(db, admin, { objekt: 'benutzer', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Matthias Knauff', anmeldename: 'mk', rolle: rolleId('admin') } });
    const alt: Record<string, unknown[]> = {
      tabellen: ['bp_store', 'planversand', 'users'].map((t) => ({ t })),
      users: [],
      store: [{ key: 'plaene', data: JSON.stringify({ phasen: { 5: 'Ausführung' }, stellen: ['phase', 'lfd'], max_mb: 30 }) },
        { key: 'plaene:7', data: JSON.stringify({ aus: ['Fotos'], zuordnung: { '|ELT|5.1': 'Elektro' } }) },
        { key: 'plaene:stand:7', data: '{}' }, { key: 'plaene:99', data: '{}' }],
      planversand: [{ id: 3, project_id: 7, datum: '2026-11-30T10:00:00', absender: 'Matthias Knauff', art: 'direkt',
        empfaenger: JSON.stringify([{ name: 'Elektro Muster', email: 'e@m.de' }]), plaene: JSON.stringify([{ nr: '5.1', index: 'b', titel: 'Grundriss EG', name: '5.1b Grundriss EG.pdf', kennung: 'ELT', cad: [] }]), betreff: 'Pläne Haus A' }],
    };
    const lesen = async (sql: string, werte?: unknown[]) => (sql.includes('information_schema') ? alt.tabellen : sql.includes('from users') ? alt.users
      : sql.includes('from bp_store') ? (alt.store as { key: string }[]).filter((x) => new RegExp('^' + String(werte![0]).replace('%', '.*') + '$').test(x.key)) : sql.includes('from planversand') ? alt.planversand : []) as never;
    const plan = await alsBenutzer(db, admin, (c) => altBereichVon('plaene')!.planen(lesen, c, register, db));
    await vorgangAusfuehren(db, register, admin, plan.liste);
    const s = (await schnappschuss(db, register, admin)).objekte;
    const e = s.plan_einstellung!.find((x) => x.id === PLAN_EINSTELLUNG_ID)!.werte;
    assert.deepEqual([e.phasen, e.stellen, e.max_mb], ['5 = Ausführung', 'phase, lfd', 30]);
    assert.deepEqual(s.plan_projekt!.map((x) => [x.werte.projekt, x.werte.aus, x.werte.aus_eigen]), [[pid, 'Fotos', true]]);
    assert.deepEqual(s.plan_gewerk!.map((x) => [x.werte.plan, x.werte.gewerk]), [['|ELT|5.1', 'Elektro']]);
    const v = s.planversand![0]!.werte;
    assert.deepEqual([v.datum, v.empfaenger, v.plaene, v.dateien, v.betreff], ['2026-11-30', 'Elektro Muster <e@m.de>', '– ELT 5.1 Index b Grundriss EG – [5.1b Grundriss EG.pdf]', '5.1b Grundriss EG.pdf', 'Pläne Haus A']);
    assert.ok(v.von, 'Absender über den Namen gefunden');
    assert.match(plan.hinweise.join(' '), /1 Einträge/);
    const nochmal = await alsBenutzer(db, admin, (c) => altBereichVon('plaene')!.planen(lesen, c, register, db));
    assert.equal(nochmal.liste.length, 0, 'noch einmal: nichts doppelt');
  } finally { await weg(); }
});

test('Umzug aus der alten Datenbank: AVA mit Aufmaß und Rechnungen', async () => {
  const { altBereichVon } = await import('../src/server/altdb');
  await import('../src/server/altava');
  const { beitrag } = await import('../src/module/ava/aufmass');
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const pid = randomUUID(), fid = randomUUID();
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { name: 'Haus A', kennung: 'alt:projekt:7' } });
    await tun(db, admin, { objekt: 'kontakt', art: 'anlegen', objektId: fid, werte: { name: 'Bau GmbH', kennung: 'alt:kontakt:4' } });
    const alt: Record<string, unknown[]> = {
      tabellen: ['ava_lv', 'ava_angebot', 'ava_aufmass', 'ava_rechnung'].map((t) => ({ t })),
      ava_lv: [{ id: 2, project_id: 7, nr: '01', name: 'Rohbau', status: 'vergeben', data: JSON.stringify({ items: [{ id: 'p1', typ: 'pos', oz: '01.0010', kurz: 'Mauerwerk', menge: 100, einheit: 'm2' }] }),
        vergabe: JSON.stringify({ angebot_id: 9, datum: '2026-10-01' }) }],
      ava_angebot: [{ id: 9, lv_id: 2, contact_id: 4, preise: JSON.stringify({ p1: 50 }) }],
      ava_rechnung: [{ id: 5, lv_id: 2, nr: 1, art: 'abschlag', datum: '2026-11-02', eingang: '2026-11-03', re_nr: 'R-77', gefordert: 2600, status: 'geprueft',
        data: JSON.stringify({ firma_mengen: { p1: 52 }, bezahlt: '2026-11-20', gezahlt: 2900 }), notiz: 'ok' },
      { id: 6, lv_id: 2, nr: 2, art: 'regie', gefordert: 300, status: 'offen', data: JSON.stringify({ zeilen: [{ text: 'Helfer', menge: 4, einheit: 'h', ep: 45 }] }) }],
      ava_aufmass: [{ id: 1, lv_id: 2, pos_id: 'p1', datum: '2026-11-01', ort: 'EG', formel: '10*5', menge: 50, rechnung_id: 5 },
        { id: 2, lv_id: 2, pos_id: 'p1', datum: '2026-11-05', ort: 'OG', formel: 'kaputt(', menge: 3.5, rechnung_id: null }],
    };
    const lesen = async (sql: string) => { const t = /from (\w+)/.exec(sql)![1]!; return (t === 'information_schema' ? alt.tabellen : alt[t] ?? []) as never; };
    const plan = await alsBenutzer(db, admin, (c) => altBereichVon('ava')!.planen(lesen, c, register, db));
    await vorgangAusfuehren(db, register, admin, plan.liste);
    const s = (await schnappschuss(db, register, admin)).objekte;
    const re = s.rechnung!.sort((x, y) => String(x.werte.lfd).localeCompare(String(y.werte.lfd)));
    assert.deepEqual(re.map((r) => [r.werte.art, r.werte.nummer, r.werte.status, r.werte.firma, r.werte.betrag]), [['abschlag', 'R-77', 'bezahlt', fid, 2600], ['stundenlohn', '', 'offen', fid, 300]]);
    assert.deepEqual(s.rechnungsmenge!.map((m) => [m.werte.rechnung, m.werte.menge]), [[re[0]!.id, 52]]);
    assert.deepEqual(s.rechnungszeile!.map((z) => [z.werte.rechnung, z.werte.text, z.werte.ep]), [[re[1]!.id, 'Helfer', 45]]);
    const am = s.aufmass!.sort((x, y) => String(x.werte.ort).localeCompare(String(y.werte.ort)));
    assert.deepEqual(am.map((z) => [z.werte.ort, z.werte.rechenweg, z.werte.rechnung ?? null, beitrag(z)]), [['EG', '+ 10*5', re[0]!.id, 50], ['OG', '+ 3,5', null, 3.5]]);
    assert.equal((await alsBenutzer(db, admin, (c) => altBereichVon('ava')!.planen(lesen, c, register, db))).liste.length, 0, 'noch einmal: nichts doppelt');
  } finally { await weg(); }
});

test('Umzug aus der alten Datenbank: Personal und Zeiten', async () => {
  const { altBereichVon } = await import('../src/server/altdb');
  await import('../src/server/altpersonal');
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const anna = randomUUID(), chef = randomUUID(), pid = randomUUID();
    await tun(db, admin, { objekt: 'benutzer', art: 'anlegen', objektId: anna, werte: { name: 'Anna Bau', anmeldename: 'anna', rolle: rolleId('mitarbeiter') } });
    await tun(db, admin, { objekt: 'benutzer', art: 'anlegen', objektId: chef, werte: { name: 'Chef', anmeldename: 'chef', rolle: rolleId('bueroleitung') } });
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { name: 'Haus A', kennung: 'alt:projekt:7' } });
    await tun(db, admin, { objekt: 'zeit_person', art: 'anlegen', objektId: randomUUID(), werte: { benutzer: anna, soll_woche: 40 } });
    const alt: Record<string, unknown[]> = {
      tabellen: ['settings', 'users', 'personal_person', 'personal_frist', 'zeit_person', 'zeit_tag', 'zeit_eintrag', 'zeit_antrag'].map((t) => ({ t })),
      settings: [{ key: 'personal_gehalt_feld', value: '1' }],
      users: [{ id: 1, name: 'Anna Bau', vorgesetzter: 2 }, { id: 2, name: 'Chef' }, { id: 3, name: 'admin' }],
      personal_person: [{ user_id: 1, eintritt: '2020-01-01', telefon: '0201 1', gehalt: '3.500,00 €', daten: JSON.stringify({ taetigkeit: 'Bauleiterin', iban: 'DE00', urlaub_uebertrag: 3 }), personal: 1 },
        { user_id: 3, personal: 0, daten: '{}' }],
      personal_frist: [{ id: 1, user_id: 1, titel: 'Ersthelferin', bis: '2027-03-01', intervall: 24, vorab: 30 }],
      zeit_person: [{ user_id: 1, soll_woche: 32, tage: '0123', urlaub: 30, saldo_start: 5, ab: '2026-01-01', aus: 0 }],
      zeit_tag: [{ user_id: 1, tag: '2026-12-01', kommen: '08:00', gehen: '16:00', pause: 30, abw: '', bestaetigt: '2026-12-02', ignor: '[]' }],
      zeit_eintrag: [{ id: 9, user_id: 1, tag: '2026-12-01', von: '08:00', bis: '12:00', project_id: 7, art: 'lph8', quelle: 'hand', fahrt: '' }, { id: 10, user_id: 3, tag: '2026-12-01', von: '1', bis: '2' }],
      zeit_antrag: [{ id: 4, user_id: 1, von: '2026-12-22', bis: '2026-12-31', art: 'urlaub', tage: 6, status: 'genehmigt', entschieden_von: 'Chef' }],
    };
    const lesen = async (sql: string) => { const t = /from (\w+)/.exec(sql)![1]!; return (t === 'information_schema' ? alt.tabellen : alt[t] ?? []) as never; };
    const plan = await alsBenutzer(db, admin, (c) => altBereichVon('personal')!.planen(lesen, c, register, db));
    await vorgangAusfuehren(db, register, admin, plan.liste);
    await plan.danach!();
    const s = (await schnappschuss(db, register, admin)).objekte;
    const p = s.personal_person!.map((x) => x.werte).filter((w) => w.benutzer === anna);   // je Konto legt das Bauportal ggf. selbst eine Akte an – die wird weitergeführt
    assert.deepEqual(p.map((w) => [w.benutzer, w.eintritt, w.tel_privat, w.gehalt, w.taetigkeit, w.vorgesetzt, w.iban]), [[anna, '2020-01-01', '0201 1', 3500, 'Bauleiterin', chef, undefined]]);
    assert.equal(await geheimnisLesen(db, `personal:${anna}:iban`), 'DE00', 'IBAN verschlüsselt im Geheimnisspeicher');
    assert.equal(s.personal_frist!.length, 1);
    assert.deepEqual(s.zeit_person!.map((x) => [x.werte.benutzer, x.werte.soll_woche, x.werte.tage, x.werte.uebertrag]), [[anna, 40, '0,1,2,3', 3]], 'das vorhandene Modell weitergeführt – von Hand Eingetragenes bleibt');
    const sys = (await schnappschuss(db, register, SYSTEM)).objekte;   // Zeiten gehören der Person – die Verwaltung sieht nur die eigenen
    assert.deepEqual(sys.zeit_eintrag!.filter((x) => x.werte.benutzer === anna).map((x) => [x.werte.von, x.werte.projekt, x.werte.art]), [['08:00', pid, 'lph8']]);
    assert.deepEqual(sys.zeit_tag!.map((x) => [x.werte.kommen, x.werte.pause]), [['08:00', 30]]);
    assert.deepEqual(sys.zeit_antrag!.map((x) => [x.werte.status, x.werte.tage]), [['genehmigt', 6]]);
    const nochmal = await alsBenutzer(db, admin, (c) => altBereichVon('personal')!.planen(lesen, c, register, db));
    assert.deepEqual(Object.values(nochmal.je).map((z) => z.neu + z.geaendert), Object.values(nochmal.je).map(() => 0), 'noch einmal: nichts doppelt');
  } finally { await weg(); }
});

test('Umzug aus der alten Datenbank: Honorar', async () => {
  const { altBereichVon } = await import('../src/server/altdb');
  await import('../src/server/althonorar');
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const pid = randomUUID(), bh = randomUUID();
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { name: 'Haus A', kennung: 'alt:projekt:7' } });
    await tun(db, admin, { objekt: 'kontakt', art: 'anlegen', objektId: bh, werte: { name: 'Familie Muster' } });
    const auftrag = { id: 3, project_id: 7, name: 'LPh 1–8', art: 'hoai', status: 'beauftragt', kosten: 400000, zone: 3, satz: 0, umbau: 0, einheit: 15,
      lph: JSON.stringify({ lph1: { an: true, p: 2 } }), nk: JSON.stringify({ art: 'pauschal', p: 4 }), auftraggeber: 'Familie Muster', datum: '2026-05-01',
      ablauf: JSON.stringify({ anfrage: { von: 'Tel.', weg: 'telefon' }, vertrag: { datum: '2026-05-10', bh: true, ort: 'irgendwo' } }) };
    const alt: Record<string, unknown[]> = {
      tabellen: ['honorar_auftrag', 'honorar_version', 'honorar_rechnung', 'honorar_nk', 'honorar_fremd', 'honorar_fremd_re', 'honorar_ueberschlag', 'bp_store'].map((t) => ({ t })),
      honorar_auftrag: [auftrag],
      honorar_version: [{ id: 1, project_id: 7, auftrag_id: 3, name: 'Angebot 1', gilt: true, daten: JSON.stringify([{ ...auftrag, nk: { art: 'pauschal', p: 5 } }]), erstellt: '2026-04-20 10:00:00' }],
      honorar_rechnung: [{ id: 8, auftrag_id: 3, art: 'abschlag', nr: '2026-001', datum: '2026-06-01', status: 'bezahlt', betrag: 10000, mwst: 1900, brutto: 11900, stand: '{}', empfaenger: 'Familie Muster' }],
      honorar_nk: [{ id: 2, auftrag_id: 3, datum: '2026-06-02', art: 'plot', text: 'Pläne', betrag: 80 }],
      honorar_fremd: [{ id: 4, auftrag_id: 3, firma: 'Statik Nord', leistung: 'Tragwerksplanung', beauftragt: 'buero', weiter: 'zuschlag', zuschlag_p: 5 }],
      honorar_fremd_re: [{ id: 5, fremd_id: 4, nr: 'S-1', datum: '2026-06-03', netto: 2000, status: 'freigegeben', weiter: true, re_id: 8 }],
      honorar_ueberschlag: [{ id: 6, wofuer: 'Anbau Schmidt', kosten: 100000, zone: 3, nk: 5, erstellt: '2026-07-01 09:00:00' }],
      bp_store: [{ key: 'honorar:modus:7', data: '"auftrag"' }],
    };
    const lesen = async (sql: string) => { const t = /from (\w+)/.exec(sql)![1]!; return (t === 'information_schema' ? alt.tabellen : alt[t] ?? []) as never; };
    const plan = await alsBenutzer(db, admin, (c) => altBereichVon('honorar')!.planen(lesen, c, register, db));
    await vorgangAusfuehren(db, register, admin, plan.liste);
    const s = (await schnappschuss(db, register, admin)).objekte;
    const a = s.honorar_auftrag!.find((x) => x.werte.name === 'LPh 1–8')!;
    assert.deepEqual([a.werte.status, a.werte.nk_p, a.werte.auftraggeber, a.werte.anfrage_weg, a.werte.vertrag_bh, a.werte.vertrag_ort ?? ''], ['beauftragt', 4, bh, 'telefon', true, '']);
    const v = s.honorar_version![0]!.werte;
    assert.deepEqual([v.auftrag, v.gilt, JSON.parse(String(v.stand)).nk_p], [a.id, true, 5]);
    const re = s.honorar_rechnung![0]!;
    assert.deepEqual([re.werte.status, re.werte.brutto, re.werte.empfaenger], ['bezahlt', 11900, bh]);
    assert.deepEqual(s.honorar_fremd_re!.map((x) => [x.werte.re, x.werte.status]), [[re.id, 'freigegeben']]);
    assert.equal(s.honorar_nk!.length, 1); assert.equal(s.honorar_ueberschlag!.length, 1); assert.equal(s.honorar_projekt!.length, 1);
    assert.equal((await alsBenutzer(db, admin, (c) => altBereichVon('honorar')!.planen(lesen, c, register, db))).liste.length, 0, 'noch einmal: nichts doppelt');
  } finally { await weg(); }
});

test('Umzug aus der alten Datenbank: Bauanträge als Versionen', async () => {
  const { altBereichVon } = await import('../src/server/altdb');
  await import('../src/server/altbauantrag');
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const pid = randomUUID();
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { name: 'Haus A', kennung: 'alt:projekt:7' } });
    const alt: Record<string, unknown[]> = {
      tabellen: [{ t: 'bauantrag' }],
      bauantrag: [{ id: 1, project_id: 7, name: 'Hauptantrag', verfahren: 'baugenehmigung', land: 'NW', status: 'eingereicht',
        daten: JSON.stringify({ bezeichnung: 'Neubau EFH', art: 'Errichtung', rohbau: '300.000', unbekannt: 1, ev_wahl: 'quatsch',
          _einreichungen: [{ weg: 'papier', datum: '2026-09-01', aktenzeichen: 'AZ-1', von: 'x' }] }),
        bauvorlagen: JSON.stringify({ lageplan: { status: 'nachgereicht', bis: '2026-10-01', notiz: 'Vermesser' }, gibtsnicht: { status: 'da' } }) },
      { id: 2, project_id: 7, name: 'Tektur', status: 'entwurf', land: 'NW', daten: JSON.stringify({ _version: { bezug: 'aenderung', ursprung: 1, aenderung: 'Gaube' } }), bauvorlagen: '{}' }],
    };
    const lesen = async (sql: string) => { const t = /from (\w+)/.exec(sql)![1]!; return (t === 'information_schema' ? alt.tabellen : alt[t] ?? []) as never; };
    const plan = await alsBenutzer(db, admin, (c) => altBereichVon('bauantrag')!.planen(lesen, c, register, db));
    await vorgangAusfuehren(db, register, admin, plan.liste);
    const s = (await schnappschuss(db, register, admin)).objekte;
    const v = s.version!.filter((x) => x.werte.bereich === 'bauantrag');
    assert.deepEqual(v.map((x) => x.werte.name).sort(), ['Hauptantrag', 'Tektur']);
    assert.equal(v.filter((x) => x.werte.gueltig).length, 1, 'je Projekt gilt ein Antrag');
    const haupt = s.bauantrag!.find((x) => x.werte.bezeichnung === 'Neubau EFH')!.werte, tektur = s.bauantrag!.find((x) => x.werte.bezug === 'aenderung')!.werte;
    assert.deepEqual([haupt.stand, haupt.bundesland, haupt.rohbau, haupt.art], ['eingereicht', 'Nordrhein-Westfalen', 300000, 'Errichtung'], 'unbekannte Wahl „quatsch“ fällt weg');
    assert.equal(tektur.ursprung, v.find((x) => x.werte.name === 'Hauptantrag')!.id);
    assert.equal(s.einreichung!.length, 1);
    assert.equal(s.bauvorlage!.length, 1, 'nur bekannte Bauvorlagen mit Stand');
    assert.equal((await alsBenutzer(db, admin, (c) => altBereichVon('bauantrag')!.planen(lesen, c, register, db))).liste.length, 0, 'noch einmal: nichts doppelt');
  } finally { await weg(); }
});

test('Umzug aus der alten Datenbank: Wärmeschutz – Nachweise als Versionen, Schichten als Aufbau im Gebäudemodell, Katalog, eigene Baustoffe (17.12.2026)', async () => {
  const { altBereichVon } = await import('../src/server/altdb');
  await import('../src/server/altwaermeschutz');
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    const pid = randomUUID(), ks = randomUUID();
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { name: 'Haus A', kennung: 'alt:projekt:7' } });
    await tun(db, admin, { objekt: 'baustoff', art: 'anlegen', objektId: ks, werte: { name: 'Kalksandstein 1800', lambda: 0.99, rho: 1800, mu: 15, c: 1000, kennung: 'bs-ks_1800' } });
    // bisher innen → außen: Putz, KS, eigene Dämmung, Putz
    const S = [{ m: 'putz_kalkgips', d: 1, name: 'Innenputz' }, { m: 'ks_1800', d: 17.5 }, { m: 'eigen_daemm', d: 16 }, { m: 'eigen', d: 0.8, lam: 0.7, name: 'Außenputz' }];
    const alt: Record<string, unknown[]> = {
      tabellen: [{ t: 'ws_nachweis' }, { t: 'ws_katalog' }, { t: 'ws_baustoff' }],
      ws_baustoff: [{ id: 1, schluessel: 'eigen_daemm', kat: 'Dämmstoffe', name: 'Hersteller-EPS 032', lambda: 0.032, rho: 20, mu: 50, c: 1500, art: '', holz: '', herkunft: 'eigen' }],
      ws_nachweis: [{ id: 3, project_id: 7, name: 'Nachweis Sanierung', data: JSON.stringify({ grundlagen: { vorhaben: 'aenderung', zone: '19', notiz: 'Erste Fassung', unbekannt: 'x' },
        bauteile: [{ id: 'b1', kurz: 'AW 1', name: 'Außenwand Nord', typ: 'wand', massnahme: '1a', flaeche: 42, schichten: S }, { id: 'f1', name: 'Fenster', typ: 'fenster', uw: 0.95 }] }) }],
      ws_katalog: [{ id: 5, name: 'Wand WDVS', typ: 'wand', schichten: JSON.stringify(S) }],
    };
    const lesen = async (sql: string) => { const t = /from (\w+)/.exec(sql)![1]!; return (t === 'information_schema' ? alt.tabellen : alt[t] ?? []) as never; };
    const plan = await alsBenutzer(db, admin, (c) => altBereichVon('waermeschutz')!.planen(lesen, c, register, db));
    await vorgangAusfuehren(db, register, admin, plan.liste, true);   // so übernimmt es /api/uebernehmen (Übernahme aus dem alten Bauportal)
    const o = (await schnappschuss(db, register, admin)).objekte;
    const v = o.version!.filter((x) => x.werte.bereich === 'waermeschutz');
    assert.deepEqual(v.map((x) => x.werte.name), ['Nachweis Sanierung']);
    assert.equal(o.version!.filter((x) => x.werte.bereich === 'gebaeudemodell').length, 1, 'ohne Gebäudemodell: eine Version dafür');
    assert.deepEqual([o.ws_nachweis![0]!.werte.vorhaben, o.ws_nachweis![0]!.werte.notiz], ['aenderung', 'Erste Fassung']);
    const aw = o.ws_bauteil!.find((b) => b.werte.kurz === 'AW 1')!, fe = o.ws_bauteil!.find((b) => b.werte.typ === 'fenster')!;
    assert.deepEqual([aw.werte.massnahme, aw.werte.flaeche, fe.werte.uw, fe.werte.aufbau], ['1a', 42, 0.95, null]);
    const lagen = o.aufbau_schicht!.filter((x) => x.werte.aufbau === aw.werte.aufbau).sort((x, y) => Number(x.werte.reihe) - Number(y.werte.reihe));
    const eps = o.baustoff!.find((x) => x.werte.kennung === 'bs-eigen_daemm')!;
    assert.deepEqual(lagen.map((x) => [x.werte.material, x.werte.dicke]), [['Außenputz', 0.8], ['Hersteller-EPS 032', 16], ['Kalksandstein 1800', 17.5], ['Innenputz', 1]], 'außen → innen wie im Plan');
    assert.deepEqual([lagen[1]!.werte.baustoff, lagen[2]!.werte.baustoff, lagen[0]!.werte.lambda], [eps.id, ks, 0.7], 'eigener und eingebauter Baustoff, λ von Hand');
    const k = JSON.parse(String(o.ws_katalog![0]!.werte.schichten));
    assert.deepEqual(k.map((x: { material: string }) => x.material), ['Außenputz', 'Hersteller-EPS 032', 'Kalksandstein 1800', 'Innenputz']);
    { const l2 = (await alsBenutzer(db, admin, (c) => altBereichVon('waermeschutz')!.planen(lesen, c, register, db))).liste; assert.equal(l2.length, 0, 'noch einmal: nichts doppelt ' + JSON.stringify(l2)); }
  } finally { await weg(); }
});

test('Umzug aus der alten Datenbank: Baukosten – Kostenermittlungen als Versionen, Stand der Bauteile, Excel-Liste, Preise von Hand (17.12.2026)', async () => {
  const { altBereichVon } = await import('../src/server/altdb');
  await import('../src/server/altbaukosten');
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db);
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: randomUUID(), werte: { name: 'Haus A', kennung: 'alt:projekt:7' } });
    const alt: Record<string, unknown[]> = {
      tabellen: [{ t: 'bk_projects' }],
      bk_projects: [
        { id: 1, project_id: 7, name: 'Kostenschätzung', stufe: 'schaetzung', data: JSON.stringify({ risiko: 5, nk: 20, mwst: 19, notes: 'grob',
          bauteile: [{ id: 'w1', kg: '331', name: 'Außenwand KS', menge: 120, einheit: 'm²', ep: 95, ep_von: 80, ep_bis: 110, quelle: 'ifc' }, { id: 'f1', kg: '334', name: 'Fenster', menge: 12, einheit: 'St', ep: 800 }],
          preise: { w1: 100 }, mengen: { f1: 14 } }) },
        { id: 2, project_id: 7, name: 'Liste Kollegen', stufe: 'berechnung', data: JSON.stringify({ nk_fest: 30000,
          excel: { datei: 'kosten.xls', zeilen: [{ id: 'xl:1', kg: '444', kg_alt: '441', name: 'Starkstrom', name_alt: 'Hochspannung', betrag: 12000 }], befunde: [{ art: 'umgesetzt', kg: '444', text: '441 → 444' }], liste: ['441'], namen_alt: { 441: 'Hochspannung' } },
          preise: { 'xl:1': 12500 } }) }],
    };
    const lesen = async (sql: string) => { const t = /from (\w+)/.exec(sql)![1]!; return (t === 'information_schema' ? alt.tabellen : alt[t] ?? []) as never; };
    const plan = await alsBenutzer(db, admin, (c) => altBereichVon('baukosten')!.planen(lesen, c, register, db));
    await vorgangAusfuehren(db, register, admin, plan.liste);
    const o = (await schnappschuss(db, register, admin)).objekte;
    assert.deepEqual(o.version!.filter((x) => x.werte.bereich === 'baukosten').map((x) => x.werte.name).sort(), ['Kostenschätzung', 'Liste Kollegen']);
    const k1 = o.kostenermittlung!.find((x) => x.werte.stufe === 'schaetzung')!, k2 = o.kostenermittlung!.find((x) => x.werte.stufe === 'berechnung')!;
    const st = JSON.parse(String(k1.werte.stand));
    assert.deepEqual(st.map((z: { schluessel: string; art: string; menge: number; ep: number }) => [z.schluessel, z.art, z.menge, z.ep]), [['alt:w1', 'aussenwand', 120, 95], ['alt:f1', 'fenster', 14, 800]], 'eine Menge von Hand steht im festgehaltenen Stand');
    assert.deepEqual([k1.werte.risiko, k1.werte.nk, k1.werte.notiz, k2.werte.nk_fest], [5, 20, 'grob', 30000]);
    assert.equal(JSON.parse(String(k2.werte.excel)).war['xl:1'], '441', 'Excel: alte Kostengruppe „war …“');
    const an = o.kostenansatz!.map((x) => [x.werte.schluessel, x.werte.ep]).sort();
    assert.deepEqual(an, [['alt:w1', 100], ['xl:1', 12500]]);
    { const l2 = (await alsBenutzer(db, admin, (c) => altBereichVon('baukosten')!.planen(lesen, c, register, db))).liste; assert.equal(l2.length, 0, 'noch einmal: nichts doppelt ' + JSON.stringify(l2)); }
  } finally { await weg(); }
});

test('Umzug aus der alten Datenbank: Projektdaten und Beteiligte', async () => {
  const { altBereichVon } = await import('../src/server/altdb');
  await import('../src/server/altprojektdaten');
  const { db, weg } = await frischeDb();
  try {
    const { admin, bau } = await leute(db);
    const pid = randomUUID(), bh = randomUUID(), statik = randomUUID();
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: pid, werte: { name: 'Haus A', kennung: 'alt:projekt:7', ort: 'Essen' } });
    await tun(db, admin, { objekt: 'kontakt', art: 'anlegen', objektId: bh, werte: { name: 'Familie Muster', kennung: 'alt:kontakt:1' } });
    await tun(db, admin, { objekt: 'kontakt', art: 'anlegen', objektId: statik, werte: { name: 'Statik Nord' } });
    const alt: Record<string, unknown[]> = { tabellen: [{ t: 'bp_store' }, { t: 'projects' }, { t: 'users' }],
      users: [{ id: 5, name: 'bau' }], projects: [{ id: 7, leaders: '[5, 99]' }],
      bp_store: [{ key: 'projektdaten:7', data: JSON.stringify({ bauherr: 'Familie Muster', bauherr_kid: 1, budget: '450.000', gemarkung: 'Rüttenscheid', flur: '3', gebiet: 'Wohngebiet (WA)',
        baubeginn: '2027-03-01', tragwerk: 'Statik Nord', sigeko: 'Unbekannt GmbH', ort: 'falsch' }) }, { key: 'projektdaten:99', data: '{}' }] };
    const lesen = async (sql: string) => { const t = /from (\w+)/.exec(sql)![1]!; return (t === 'information_schema' ? alt.tabellen : alt[t] ?? []) as never; };
    const plan = await alsBenutzer(db, admin, (c) => altBereichVon('projektdaten')!.planen(lesen, c, register, db));
    await vorgangAusfuehren(db, register, admin, plan.liste);
    const s = (await schnappschuss(db, register, admin)).objekte;
    const p = s.projekt!.find((x) => x.id === pid)!.werte;
    assert.deepEqual([p.name, p.ort, p.bauherrschaft, p.kostenrahmen, p.gemarkung, p.baubeginn], ['Haus A', 'Essen', bh, 450000, 'Rüttenscheid', '2027-03-01']);
    assert.deepEqual(s.projekt_kontakt!.filter((x) => x.werte.projekt === pid && x.werte.aufgabe === 'Tragwerksplanung').map((x) => x.werte.kontakt), [statik]);
    assert.match(plan.hinweise.join(' '), /1 Projekte gibt es hier/);
    assert.deepEqual(s.projekt_mitglied!.filter((x) => x.werte.projekt === pid).map((x) => x.werte.benutzer), [bau.id], 'Projektleitung → Mitglied (unbekannte bleiben weg)');
    assert.match(plan.hinweise.join(' '), /1 Projektleitungen gehören zu Benutzer:innen/);
    assert.equal((await alsBenutzer(db, admin, (c) => altBereichVon('projektdaten')!.planen(lesen, c, register, db))).liste.length, 0, 'noch einmal: nichts doppelt');
  } finally { await weg(); }
});

test('GAEB: X31 Mengenermittlung, X89 Rechnung, X81/X82 aus dem LV, Mengen der Firma zur Rechnung (Firmenseite)', async () => {
  const g = await import('../src/module/ava/gaeb');
  const a = await import('../src/module/ava/aufmasslesen');
  const ri = await import('../src/module/ava/rechnungimport');
  const pa = await import('../src/server/partnerauftrag');
  const x31 = `<?xml version="1.0" encoding="UTF-8"?><GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA31/3.2"><QtyDeterm><DP>31</DP><BoQ><BoQBody>
    <BoQCtgy RNoPart="01"><BoQBody><Itemlist>
      <Item RNoPart="0010"><QtyDeterm><Qty>12.500</Qty><QDetermItem><QTakeoff Row="01 2,5*5"/></QDetermItem></QtyDeterm></Item>
      <Item RNoPart="0020"><QtyDeterm><Qty>4</Qty><QDetermItem><QTakeoff Row="a"/></QDetermItem><QDetermItem><QTakeoff Row="b"/></QDetermItem></QtyDeterm></Item>
      <Item RNoPart="0099"><QtyDeterm><Qty>1</Qty></QtyDeterm></Item>
    </Itemlist></BoQBody></BoQCtgy></BoQBody></BoQ></QtyDeterm></GAEB>`;
  const m = g.gaebMengen(x31);
  assert.equal(m.dp, '31'); assert.equal(m.ansaetze, 3);
  assert.deepEqual(m.paare, [{ oz: '01.0010', menge: 12.5 }, { oz: '01.0020', menge: 4 }, { oz: '01.0099', menge: 1 }]);
  assert.throws(() => g.gaebLesen(x31), /Mengenermittlung \(GAEB X31\)/);
  const pos = [{ id: 'p1', werte: { oz: '1.10' } }, { id: 'p2', werte: { oz: '01.0020' } }];
  const l = a.aufmassAusGaeb(x31, pos);
  assert.match(l.gelesen, /X31 \(Mengenermittlung\).*3 Aufmaßzeilen/);
  assert.deepEqual(l.treffer.map((t) => [t.position, t.menge]), [['p1', 12.5], ['p2', 4]]);
  assert.deepEqual(l.fremd, ['01.0099']);
  // X89: dieselbe Gliederung wie X86, Menge und EP der Firma
  const posten = [{ oz: '01', art: 'titel' as const, kurztext: 'Rohbau', langtext: '', menge: null, einheit: '', ep: null },
    { oz: '01.0010', art: 'normal' as const, kurztext: 'Mauerwerk', langtext: '', menge: 20, einheit: 'm2', ep: null }];
  const x89 = g.gaebSchreiben({ projekt: 'P', name: 'Rohbau', nummer: '1' }, posten, '86', () => 50).replace(/DA86/, 'DA89').replace('<DP>86</DP>', '<DP>89</DP>');
  const r = ri.rechnungAusGaeb(x89);
  assert.deepEqual(r.r.zeilen, [{ oz: '01.0010', kurztext: 'Mauerwerk', menge: 20, einheit: 'm2', ep: 50, gp: 1000 }]);
  assert.equal(r.r.netto, 1000); assert.deepEqual(r.titel.map((t) => t.oz), ['01']);
  assert.throws(() => ri.rechnungAusGaeb(g.gaebSchreiben({ projekt: 'P', name: 'R', nummer: '1' }, posten, '83')), /keine Rechnung/);
  assert.deepEqual(g.gaebMengen(x89).paare, [{ oz: '01.0010', menge: 20 }]);
  // X81 ohne Preise, X82 mit den geschätzten EP; Nachträge gehören nicht dazu
  const lvPos: { id: string; werte: Werte }[] = [{ id: 't', werte: { oz: '01', art: 'titel', kurztext: 'Rohbau' } }, { id: 'q', werte: { oz: '01.0010', art: 'normal', kurztext: 'Mauerwerk', menge: 20, einheit: 'm2', ep: 48 } },
    { id: 'n', werte: { oz: '01.0020', art: 'normal', kurztext: 'Nachtrag', menge: 1, einheit: 'St', ep: 9, nachtrag: 'N1' } }];
  const ep = (q: { werte: Werte }) => (q.werte.ep == null ? null : Number(q.werte.ep));
  const x81 = g.lvAlsPlanung({ name: 'Rohbau', nummer: '1' }, lvPos, 'P', '81', ep), x82 = g.lvAlsPlanung({ name: 'Rohbau', nummer: '1' }, lvPos, 'P', '82', ep);
  assert.match(x81.name, /\.X81$/); assert.match(x82.name, /\.X82$/);
  assert.equal(g.gaebLesen(x81.xml).dp, '81'); assert.ok(!x81.xml.includes('<UP>'));
  const l82 = g.gaebLesen(x82.xml);
  assert.equal(l82.dp, '82'); assert.deepEqual(l82.posten.filter((x) => x.art !== 'titel').map((x) => [x.oz, x.ep]), [['01.0010', 48]]);
  // Firmenseite: angehängte X31 – ihre Mengen gelten vor dem Formular, auch wenn dort nichts steht
  assert.equal(pa.gaebAnlage(new TextEncoder().encode(x81.xml)), null);
  const paare = pa.gaebAnlage(new TextEncoder().encode(x31))!;
  const lage = { positionen: [{ id: 'p1', w: { oz: '01.0010', art: 'normal', menge: 20 } }, { id: 'p2', w: { oz: '01.0020', art: 'normal', menge: 5 } }] } as unknown as Parameters<typeof pa.ausFormular>[0];
  const felder: Record<string, string> = { nummer: 'R-1', datum: '2026-12-10', m_p2: '3' };
  const f = pa.ausFormular(lage, { p1: 10, p2: 100 }, (n) => felder[n] ?? '', paare);
  assert.equal(f.fehler, null);
  assert.deepEqual(f.r.mengen, { p1: 12.5, p2: 4 }); assert.equal(f.r.betrag, 525);
});

test('Mails sofort: Abo bei Microsoft 365 anlegen und verlängern, perApp-Postfach als Anwendung, sonst null', async () => {
  const { mailAbo, perApp } = await import('../src/server/postfach');
  const { letzterTermin } = await import('../src/module/post/eingang');
  const { db, weg } = await frischeDb();
  try {
    await leute(db);
    await tun(db, SYSTEM, { objekt: 'mailserver', art: 'aendern', objektId: '00000000-0000-4000-8000-0000000e0a11', werte: { art: 'm365', m365_mandant: 'gk3.de', m365_app: 'app-1' } });
    await geheimnisSetzen(db, 'm365.geheimnis', 'g');
    const aufrufe: { u: string; m: string; b: string }[] = [];
    const holen: typeof fetch = async (url, o) => {
      const u = String(url); aufrufe.push({ u, m: String(o?.method ?? 'GET'), b: String(o?.body ?? '') });
      if (u.includes('/token')) return new Response(JSON.stringify({ access_token: 'AT' }), { status: 200 });
      if (u.endsWith('/subscriptions/alt')) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify({ id: 'abo-1', expirationDateTime: '2026-12-13T10:00:00Z' }), { status: 201 });
    };
    const bis = new Date('2026-12-13T10:00:00Z');
    const a = await mailAbo(db, register, perApp('Max@gk3.de'), { url: 'https://bauportal.gk3-architektur.de/api/mail/push', geheim: 'g1', bis }, holen);
    assert.deepEqual(a, { id: 'abo-1', bis: '2026-12-13T10:00:00Z' });
    const neu = aufrufe.find((x) => x.u.endsWith('/v1.0/subscriptions'))!;
    const b = JSON.parse(neu.b);
    assert.deepEqual([neu.m, b.changeType, b.resource, b.clientState, b.notificationUrl], ['POST', 'created', "users/max%40gk3.de/mailFolders('inbox')/messages", 'g1', 'https://bauportal.gk3-architektur.de/api/mail/push']);
    // verlängern; ist das Abo bei Microsoft weg (404), wird ein neues angelegt
    aufrufe.length = 0;
    await mailAbo(db, register, perApp('max@gk3.de'), { id: 'abo-1', url: 'x', geheim: 'g1', bis }, holen);
    assert.equal(aufrufe.find((x) => x.u.includes('/subscriptions/abo-1'))?.m, 'PATCH');
    aufrufe.length = 0;
    await mailAbo(db, register, perApp('max@gk3.de'), { id: 'alt', url: 'x', geheim: 'g1', bis }, holen);
    assert.ok(aufrufe.some((x) => x.u.endsWith('/v1.0/subscriptions') && x.m === 'POST'), 'abgelaufen: neu angelegt');
    // Postfach ohne Microsoft (IMAP): kein Abo – dort bleibt es beim Lesen alle fünf Minuten
    const pf = randomUUID(), l = (await db.query("select id from o_benutzer limit 1")).rows[0].id;
    await tun(db, SYSTEM, { objekt: 'postfach', art: 'anlegen', objektId: pf, werte: { inhaber: l, absender: 'a@b.de', host: 'mail.b.de' } });   // ohne Art: Mailserver (IMAP/SMTP)
    assert.equal(await mailAbo(db, register, pf, { url: 'x', geheim: 'g', bis }, holen), null);
    assert.equal(letzterTermin('sofort', '08:00', '2026-11-30T14:12'), '2026-11-30T14:10', 'sofort: als Rückfall alle fünf Minuten');
  } finally { await weg(); }
});

test('Testprojekt A777 (11.12.2026): alle Befehle gehen durch – sechs LVs, 16 Bieter:innen, Preise, Rechnungen, Bautagebuch, Terminplan; kein zweites Mal', async () => {
  const { testprojektAnlegen } = await import('../src/server/testprojekt');
  const { db, weg } = await frischeDb();
  try {
    const l = await leute(db);
    const r = await testprojektAnlegen(db, register, l.admin);
    assert.equal(r.lvs, 6);
    const n = async (t: string) => Number((await db.query(`select count(*) from ${t} where projekt = $1 and not geloescht`, [r.projekt])).rows[0].count);
    assert.equal(await n('o_lv'), 6);
    assert.equal(Number((await db.query("select count(*) from o_angebot a join o_lv l on l.id = a.lv where l.projekt = $1 and l.nummer = '03' and not a.geloescht", [r.projekt])).rows[0].count), 16);
    assert.ok(await n('o_angebot_preis') > 300 && await n('o_rechnung') === 3 && await n('o_tagesbericht') === 5 && await n('o_vorgang') === 12);
    assert.equal(Number((await db.query("select count(*) from o_angebot where projekt = $1 and beauftragt and not geloescht", [r.projekt])).rows[0].count), 2);
    await assert.rejects(testprojektAnlegen(db, register, l.admin), /gibt es schon/);
  } finally { await weg(); }
});

test('Anschreiben an Bieter:innen: Anrede aus der gewählten Ansprechperson (geprüft 12.12.2026)', async () => {
  const { anredeFuer } = await import('../src/module/ava/bieterversand');
  assert.equal(anredeFuer({ name: 'Anna Kaya', anrede: 'Frau', titel: '', email: '', funktion: '' }), 'Sehr geehrte Frau Kaya,');
  assert.equal(anredeFuer({ name: 'Ralf Meier', anrede: 'Herr', titel: 'Dr.', email: '', funktion: '' }), 'Sehr geehrter Herr Dr. Meier,');
  assert.equal(anredeFuer(undefined), 'Sehr geehrte Damen und Herren,', 'Firma allgemein');
});

test('Datum: Kalendertag eines Zeitpunkts in Berlin (nach Mitternacht nicht der UTC-Vortag), zeitBerlin ohne „Invalid Date“', async () => {
  const { tagVonZeit, zeitBerlin } = await import('../src/kern/datum');
  assert.equal(tagVonZeit('2026-12-19T23:20:00.000Z'), '2026-12-20', 'Winter: 0:20 Uhr in Berlin');
  assert.equal(tagVonZeit('2026-06-30T22:30:00Z'), '2026-07-01', 'Sommer: 0:30 Uhr in Berlin');
  assert.equal(tagVonZeit('2026-12-19T23:20:00+01:00'), '2026-12-19', 'mit Zonenangabe Berlin');
  assert.equal(tagVonZeit('2026-12-19T23:20'), '2026-12-19', 'Ortszeit ohne Zone bleibt');
  assert.equal(tagVonZeit('2026-12-19'), '2026-12-19', 'reines Datum bleibt');
  assert.equal(zeitBerlin(''), '');
  assert.equal(zeitBerlin('kein Datum'), '');
  assert.match(zeitBerlin('2026-12-19T23:20:00Z'), /^20\.12\.26, 00:20$/);
});

test('Baukasten: gleichartige Schichten behalten Baustoff, λ und Dicke aus dem Wärmeschutz (20.12.2026)', async () => {
  const { waermeBehalten } = await import('../src/module/gebaeudemodell/baukasten');
  const neu = [{ material: 'Außenputz: Leichtputz 2 cm' }, { material: 'Mauerwerk: Hlz 36,5' }, { material: 'Innenputz: Gipsputz' }, { material: 'Anstrich: Silikat' }];
  const alt: Record<string, string | number | null>[] = [{ material: 'Mauerwerk 36,5', dicke: 36.5, lambda: 0.08, baustoff: 'b1' }, { material: 'Innenputz 1,5', dicke: 1.5, baustoff: 'b2', lambda: null }, { material: 'Außenputz 2', dicke: 2, baustoff: 'b3' }];
  const r = waermeBehalten(neu, alt);
  assert.deepEqual(r.map((x) => x.baustoff ?? null), ['b3', 'b1', 'b2', null]);
  assert.equal(r[1]!.lambda, 0.08); assert.equal(r[1]!.dicke, 36.5); assert.equal(r[1]!.material, 'Mauerwerk: Hlz 36,5', 'Material kommt aus der Vorlage');
  assert.equal('lambda' in r[2]!, false, 'leere Angaben bleiben leer');
  assert.deepEqual(waermeBehalten([{ material: 'Mauerwerk: A' }, { material: 'Mauerwerk: B' }], [{ material: 'Mauerwerk', baustoff: 'x' }]).map((x) => x.baustoff ?? null), ['x', null], 'jede alte Schicht nur einmal');
});

test('Gebäudewissen: Angaben mit Beleg an Gebäude und Bauteil, Wohnungen als Zonen, Maßnahme mit Bereich; ein unlesbarer Umriss wird abgelehnt', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const [p, v, g, w1, w2, m, wand, eg, iwu, ort, akte] = Array.from({ length: 11 }, () => randomUUID()) as [string, string, string, string, string, string, string, string, string, string, string];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus W' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
    const z = { projekt: p, version: v };
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: g, werte: { ...z, name: 'Wohnhaus' } });
    await tun(db, leitung, { objekt: 'geschoss', art: 'anlegen', objektId: eg, werte: { ...z, gebaeude: g, name: 'EG', ebene: 0 } });
    for (const [id, name] of [[w1, 'Wohnung 1'], [w2, 'Wohnung 2']] as const) await tun(db, leitung, { objekt: 'zone', art: 'anlegen', objektId: id, werte: { ...z, gebaeude: g, name, geschoss: eg } });
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: wand, werte: { ...z, name: 'Außenwand Nord', art: 'aussenwand', geschoss: eg } });
    // drei Belege: die Häufigkeit im Bestand (C), der Ortstermin (A), die Bauakte (B)
    for (const [id, quelle, methode, stufe] of [[iwu, 'IWU 2016', 'statistik', 'C'], [ort, 'Ortstermin 14.12.', 'gemessen', 'A'], [akte, 'Bauakte', 'plan', 'B']] as const)
      await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: id, werte: { projekt: p, quelle, methode, stufe } });
    const angabe = (werte: Werte) => tun(db, leitung, { objekt: 'angabe', art: 'anlegen', werte: { ...z, gebaeude: g, zustand: 'bestand', ...werte } });
    // zwei Angaben zur selben Eigenschaft: die Häufigkeit und was vor Ort gesehen wurde – beide bleiben stehen, die belegte gilt
    await angabe({ eigenschaft: 'bauart', wort: 'zweischalig', beleg: iwu, gewicht: 0.56 });
    await angabe({ eigenschaft: 'bauart', wort: 'einschalig', beleg: ort });
    await angabe({ eigenschaft: 'dicke_cm', zahl: 36.5, einheit: 'cm', beleg: akte });
    // an einem Bauteil: Die Nordwand ist anders als das Haus – die Aussage hängt an ihr
    await angabe({ eigenschaft: 'dicke_cm', zahl: 30, einheit: 'cm', beleg: ort, traeger: wand, traeger_art: 'bauteil' });
    await assert.rejects(angabe({ eigenschaft: 'stein', wort: 'Hohlblock' }), Eingabefehler, 'keine Aussage ohne Beleg');
    // der Speicher prüft: genau ein Wert; der Beleg ist einer dieses Projekts; den Träger gibt es, er ist, was er sein soll, und lebt in dieser Version
    await assert.rejects(angabe({ eigenschaft: 'stein', beleg: ort }), /genau einen Wert/);
    await assert.rejects(angabe({ eigenschaft: 'stein', wort: 'Hohlblock', zahl: 3, beleg: ort }), /genau einen Wert/);
    await assert.rejects(angabe({ eigenschaft: 'stein', wort: 'Hohlblock', beleg: randomUUID() }), /Den Beleg gibt es nicht/);
    await assert.rejects(angabe({ eigenschaft: 'stein', wort: 'Hohlblock', beleg: ort, traeger: randomUUID(), traeger_art: 'bauteil' }), /Den Baustein gibt es nicht/);
    await assert.rejects(angabe({ eigenschaft: 'stein', wort: 'Hohlblock', beleg: ort, traeger: wand, traeger_art: 'raum' }), /Den Baustein gibt es nicht/);
    await assert.rejects(angabe({ eigenschaft: 'stein', wort: 'Hohlblock', beleg: ort, traeger: wand }), /gehören zusammen/);
    const zeilen = (await db.query('select * from o_angabe where version = $1 and not geloescht', [v])).rows.map((r) => ({ id: r.id as string, werte: { ...r, zahl: r.zahl == null ? null : Number(r.zahl), gewicht: r.gewicht == null ? null : Number(r.gewicht) } }));
    const belege = belegeAusZeilen((await db.query('select * from o_beleg where projekt = $1 and not geloescht', [p])).rows.map((r) => ({ id: r.id as string, werte: r as Werte })));
    const aussagen = aussagenAusZeilen(zeilen, belege).filter((x) => x.quelle !== 'Angabe in der Prüfung');   // ohne das, was beim Anlegen der Bausteine gesagt wurde
    assert.equal(aussagen.length, 4);
    assert.equal(geltung(aussagen, g, 'bauart', 'bestand').gilt?.wert, 'einschalig');
    assert.deepEqual([geltung(aussagen, g, 'dicke_cm', 'bestand').gilt?.wert, geltung(aussagen, g, 'dicke_cm', 'bestand').gilt?.quelle], [36.5, 'Bauakte']);
    assert.equal(geltung(aussagen, wand, 'dicke_cm', 'bestand').gilt?.wert, 30);
    // die Maßnahme fasst nur die beiden Wohnungen an; ein Raum gehört zu seiner Wohnung
    await tun(db, leitung, { objekt: 'massnahme', art: 'anlegen', objektId: m, werte: { ...z, gebaeude: g, name: 'Sanierung zweier Wohnungen', zonen: `${w1},${w2}` } });
    assert.equal((await db.query('select zonen from o_massnahme where id = $1', [m])).rows[0].zonen, `${w1},${w2}`);
    await tun(db, leitung, { objekt: 'raum', art: 'anlegen', werte: { ...z, geschoss: eg, name: 'Küche', zone: w1 } });
    assert.equal((await db.query('select zone from o_raum where version = $1', [v])).rows[0].zone, w1);
    // ein Umriss muss ein geschlossenes Vieleck sein – an der Wohnung wie am Geschoss
    await assert.rejects(tun(db, leitung, { objekt: 'zone', art: 'aendern', objektId: w1, werte: { umriss: 'POLYGON((0 0, 5 0, 5 4))' } }), /Umriss ist nicht lesbar/);
    await assert.rejects(tun(db, leitung, { objekt: 'geschoss', art: 'aendern', objektId: eg, werte: { umriss: 'irgendwas' } }), /Umriss ist nicht lesbar/);
    await tun(db, leitung, { objekt: 'geschoss', art: 'aendern', objektId: eg, werte: { umriss: rechteck(0, 0, 12, 8), unten: 0, oben: 2.8 } });
  } finally { await weg(); }
});

test('Gebäudewissen: aus den Umrissen rechnet die Datenbank, welche Wohnungen aneinander grenzen – nebeneinander und übereinander (PostGIS); Bereich und Beziehungen wandern in die Kopie einer Version', async (t) => {
  const { db, weg } = await frischeDb();
  try {
    if (!(await postgisDa(db))) { t.skip('PostGIS ist in dieser Datenbank nicht verfügbar'); return; }
    const { leitung } = await leute(db);
    const [p, v, g, a, b, c, d, x, y] = Array.from({ length: 9 }, () => randomUUID()) as [string, string, string, string, string, string, string, string, string];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus N' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
    const z = { projekt: p, version: v };
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: g, werte: { ...z, name: 'Wohnhaus' } });
    const wohnung = (id: string, name: string, umriss: string, unten: number) => tun(db, leitung, { objekt: 'zone', art: 'anlegen', objektId: id, werte: { ...z, gebaeude: g, name, umriss, unten, oben: unten + 2.8 } });
    // EG: links und rechts je eine Wohnung (gemeinsame Wand 8 m); OG: eine Wohnung über der linken; daneben, mit Abstand, ein Nebengebäude
    await wohnung(a, 'EG links', rechteck(0, 0, 6, 8), 0); await wohnung(b, 'EG rechts', rechteck(6, 0, 6, 8), 0);
    await wohnung(c, 'OG links', rechteck(0, 0, 6, 8), 2.8); await wohnung(d, 'Nebengebäude', rechteck(20, 0, 4, 4), 0);
    const lies = async (ver = v) => (await nachbarn(db, ver)).sort((r, s) => r.lage.localeCompare(s.lage) || r.mass - s.mass);
    assert.deepEqual(await lies(), [{ von: a, nach: c, lage: 'darueber', mass: 48 }, { von: [a, b].sort()[0], nach: [a, b].sort()[1], lage: 'seitlich', mass: 8 }]);
    // die rechte Wohnung wird kürzer: die gemeinsame Wand schrumpft; das Nebengebäude rückt an sie heran: neue Nachbarschaft
    await tun(db, leitung, { objekt: 'zone', art: 'aendern', objektId: b, werte: { umriss: rechteck(6, 0, 6, 5) } });
    await tun(db, leitung, { objekt: 'zone', art: 'aendern', objektId: d, werte: { umriss: rechteck(12, 0, 4, 4) } });
    assert.deepEqual((await lies()).map((r) => [r.lage, r.mass]), [['darueber', 48], ['seitlich', 4], ['seitlich', 5]]);
    // eine Maßnahme über zwei Wohnungen; ein Bauteil trägt ein anderes
    const mm = randomUUID(), v2 = randomUUID();
    await tun(db, leitung, { objekt: 'massnahme', art: 'anlegen', objektId: mm, werte: { ...z, gebaeude: g, name: 'Zwei Wohnungen', zonen: `${a},${c}` } });
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: x, werte: { ...z, name: 'Wand Achse B', art: 'innenwand' } });
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: y, werte: { ...z, name: 'Decke über EG', art: 'decke' } });
    // Beziehungen sind eigene Zeilen mit Beleg und Zustand: die Wand trägt die Decke (laut Statik), die Wand grenzt an die Außenluft, die Wand gehört zur Wohnung
    const statik = randomUUID();
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: statik, werte: { projekt: p, quelle: 'Statik, Positionsplan EG', methode: 'plan', stufe: 'B' } });
    const beziehung = (werte: Werte) => tun(db, leitung, { objekt: 'beziehung', art: 'anlegen', werte: { ...z, zustand: 'bestand', beleg: statik, ...werte } });
    await beziehung({ von: x, von_art: 'bauteil', art: 'traegt', nach: y, nach_art: 'bauteil' });
    await beziehung({ von: x, von_art: 'bauteil', art: 'grenzt_an', gegen: 'aussenluft' });
    // das Feld „Grenzt an“ am Bauteil ist daraus errechnet, mit dem Beleg der Beziehung
    assert.deepEqual((await db.query("select grenzt_an, _stand->'grenzt_an'->>'beleg' as beleg from o_bauteil where id = $1", [x])).rows, [{ grenzt_an: 'aussenluft', beleg: statik }]);
    await beziehung({ von: x, von_art: 'bauteil', art: 'gehoert_zu', nach: a, nach_art: 'zone' });
    await assert.rejects(beziehung({ von: x, von_art: 'bauteil', art: 'traegt' }), /braucht ihr anderes Ende/);
    await assert.rejects(beziehung({ von: x, von_art: 'bauteil', art: 'traegt', nach: y, nach_art: 'bauteil', gegen: 'erdreich' }), /nur bei „grenzt an“/);
    await assert.rejects(beziehung({ von: x, von_art: 'bauteil', art: 'traegt', nach: x, nach_art: 'bauteil' }), /nicht in Beziehung zu sich selbst/);
    await assert.rejects(beziehung({ von: x, von_art: 'bauteil', art: 'traegt', nach: y, nach_art: 'bauteil', beleg: null }), Eingabefehler, 'keine Beziehung ohne Beleg');
    await assert.rejects(beziehung({ von: randomUUID(), von_art: 'bauteil', art: 'traegt', nach: y, nach_art: 'bauteil' }), /Von: Den Baustein gibt es nicht/);
    // Kopie der Version: Die Nachbarschaft rechnet sich dort aus den kopierten Umrissen; Bereich und Beziehung zeigen auf die Kopien
    await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: v, projekt: p, name: 'Planung', versionId: v2 });
    assert.deepEqual((await lies(v2)).map((r) => [r.lage, r.mass]), [['darueber', 48], ['seitlich', 4], ['seitlich', 5]]);
    const ids = async (tabelle: string) => new Set((await db.query(`select id from ${tabelle} where version = $1`, [v2])).rows.map((r) => r.id as string));
    const zonen2 = await ids('o_zone'), bauteile2 = await ids('o_bauteil');
    const bereich2 = String((await db.query('select zonen from o_massnahme where version = $1', [v2])).rows[0].zonen).split(',');
    assert.ok(bereich2.length === 2 && bereich2.every((id) => zonen2.has(id)));
    const bez2 = (await db.query('select von, nach, art, gegen, beleg from o_beziehung where version = $1 and beleg = $2 order by art', [v2, statik])).rows as { von: string; nach: string | null; art: string; gegen: string; beleg: string }[];
    assert.deepEqual(bez2.map((r) => [r.art, r.gegen, r.beleg === statik]), [['gehoert_zu', '', true], ['grenzt_an', 'aussenluft', true], ['traegt', '', true]]);   // der Beleg bleibt der des Projekts
    const [zuWohnung, , traegt2] = bez2 as [typeof bez2[0], typeof bez2[0], typeof bez2[0]];
    assert.ok(bauteile2.has(traegt2.von) && bauteile2.has(traegt2.nach!) && traegt2.von !== x, 'beide Enden zeigen auf die Kopien der Bauteile');
    assert.ok(bauteile2.has(zuWohnung.von) && zonen2.has(zuWohnung.nach!), 'auch über Bausteine verschiedener Art hinweg');
    // ein Baustein geht: Die Löschkette kennt, was an ihm hängt – Aussagen und Beziehungen an beiden Enden
    const an = randomUUID();
    await tun(db, leitung, { objekt: 'angabe', art: 'anlegen', objektId: an, werte: { ...z, gebaeude: g, traeger: y, traeger_art: 'bauteil', eigenschaft: 'dicke_cm', zahl: 18, zustand: 'bestand', beleg: statik } });
    const zeilenVon = async (objekt: string) => (await db.query(`select * from o_${objekt} where version = $1 and not geloescht`, [v])).rows.map((r) => ({ id: r.id as string, werte: r as Werte }));
    const quelle = { modelle: register.alleModelle.filter((m) => ['bauteil', 'angabe', 'beziehung'].includes(m.name)), zeilen: () => [] as { id: string; werte: Werte }[], name: () => '' };
    const tabellen = Object.fromEntries(await Promise.all(quelle.modelle.map(async (m) => [m.name, await zeilenVon(m.name)] as const)));
    const kette = ketteVon({ ...quelle, zeilen: (o) => tabellen[o] ?? [] }, { objekt: 'bauteil', id: y });
    const haengtAnDecke = kette.unter([y]);
    assert.ok(haengtAnDecke.has(an) && [...haengtAnDecke].filter((id) => kette.objektVon(id) === 'beziehung').length === 1, 'an der Decke hängen ihre Aussage und die Beziehung „trägt“');
    // eine Wohnung entfällt: Ihre Nachbarschaften gibt es nicht mehr
    await tun(db, leitung, { objekt: 'zone', art: 'loeschen', objektId: b });
    assert.deepEqual((await lies()).map((r) => [r.lage, r.mass]), [['darueber', 48]]);
  } finally { await weg(); }
});

test('Gebäudewissen: die Felder eines Bausteins werden aus den Aussagen und Beziehungen errechnet, die an ihm hängen – mit dem Beleg der geltenden Aussage am Feld', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const [p, v, g, eg, wand, fenster, aufbauA, plan, ort, ki, iwu] = Array.from({ length: 11 }, () => randomUUID()) as [string, string, string, string, string, string, string, string, string, string, string];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus D' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
    const z = { projekt: p, version: v };
    const kg: Record<string, string> = {};
    for (const n of ['330', '331', '334']) { kg[n] = randomUUID(); await tun(db, leitung, { objekt: 'kostengruppe', art: 'anlegen', objektId: kg[n], werte: { nummer: n, name: 'KG ' + n } }); }
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: g, werte: { ...z, name: 'Wohnhaus' } });
    await tun(db, leitung, { objekt: 'geschoss', art: 'anlegen', objektId: eg, werte: { ...z, gebaeude: g, name: 'EG', ebene: 0 } });
    await tun(db, leitung, { objekt: 'aufbau', art: 'anlegen', objektId: aufbauA, werte: { ...z, name: 'Hochlochziegel 36,5 cm, verputzt' } });
    for (const [id, quelle, methode, stufe, mehr] of [[plan, 'Grundriss EG, Index C', 'plan', 'B', {}], [ort, 'Aufmaß 14.12.', 'gemessen', 'A', {}], [ki, 'Baubeschreibung, von der KI gelesen', 'plan', 'B', { von_ki: true }],
      [iwu, 'Bibliothek Baualtersklassen, Stand 12/2026', 'statistik', 'C', {}]] as const) await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: id, werte: { projekt: p, quelle, methode, stufe, ...mehr } });
    // die Bausteine sind nur der Gegenstand: dass es sie gibt, mit Bezeichnung und Kennung
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: wand, werte: { ...z, name: 'Außenwand Nord', kennung: 'plan:w1' } });
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: fenster, werte: { ...z, name: 'Fenster F1', kennung: 'plan:f1' } });
    type Z = Record<string, unknown> & { _stand: Record<string, { herkunft?: string; beleg?: string }> };
    const lies = async (id = wand) => (await db.query('select * from o_bauteil where id = $1', [id])).rows[0] as Z;
    const marke = (zeile: Z, feld: string) => [zeile._stand[feld]?.herkunft ?? null, zeile._stand[feld]?.beleg ?? null];
    const aussage = (eigenschaft: string, wert: string | number, beleg: string, mehr: Werte = {}): Partial<Befehl> => ({ objekt: 'angabe', art: 'anlegen', objektId: randomUUID(),
      werte: { ...z, gebaeude: g, traeger: wand, traeger_art: 'bauteil', eigenschaft, ...(typeof wert === 'number' ? { zahl: wert } : { wort: wert }), zustand: 'bestand', beleg, ...mehr } });
    const beziehung = (werte: Werte): Partial<Befehl> => ({ objekt: 'beziehung', art: 'anlegen', objektId: randomUUID(), werte: { ...z, von: wand, von_art: 'bauteil', zustand: 'bestand', beleg: plan, ...werte } });

    // 1) der Plan sagt in einem Vorgang, was die Wand ist: Die Felder entstehen einmal, am Ende, mit dem Beleg des Plans
    const mengePlan = aussage('menge', 42.5, plan);
    await vorgangAusfuehren(db, register, leitung, [aussage('art', 'aussenwand', plan), aussage('lage', 'aussen', plan), mengePlan, aussage('einheit', 'm2', plan), beziehung({ art: 'gehoert_zu', nach: eg, nach_art: 'geschoss' })].map(bef));
    let w = await lies();
    assert.deepEqual([w.art, w.lage, w.menge, w.einheit, w.geschoss], ['aussenwand', 'aussen', 42.5, 'm2', eg]);
    for (const feld of ['art', 'lage', 'menge', 'einheit', 'geschoss']) assert.deepEqual(marke(w, feld), ['aussage', plan], feld);
    assert.equal(w.kostengruppe, kg['330'], 'die Kostengruppe folgt den errechneten Werten (Regel des Gebäudemodells)');
    const folge = async () => (await db.query("select count(*)::int n from kern_befehl where objekt = 'bauteil' and objekt_id = $1 and herkunft = 'aussage'", [wand])).rows[0].n as number;
    assert.equal(await folge(), 1, 'ein Folgebefehl für alle Felder dieses Belegs');

    // die Maße stehen einzeln da, jedes aus seiner Aussage
    await vorgangAusfuehren(db, register, leitung, [aussage('laenge', 17, plan), aussage('hoehe', 2.75, plan), aussage('dicke', 36.5, ort), aussage('flaeche_brutto', 46.75, plan)].map(bef));
    w = await lies();
    assert.deepEqual([w.laenge, w.hoehe, w.dicke, w.flaeche_brutto, w.flaeche, marke(w, 'dicke')], [17, 2.75, 36.5, 46.75, null, ['aussage', ort]]);

    // 2) das Aufmaß (A) sagt etwas anderes als der Plan (B): Es gilt, mit seinem Beleg – die Aussage des Plans bleibt stehen
    const mengeOrt = aussage('menge', 44.1, ort);
    await tun(db, leitung, mengeOrt);
    w = await lies();
    assert.deepEqual([w.menge, marke(w, 'menge'), marke(w, 'art')], [44.1, ['aussage', ort], ['aussage', plan]]);
    assert.equal((await db.query("select count(*)::int n from o_angabe where traeger = $1 and eigenschaft = 'menge' and not geloescht", [wand])).rows[0].n, 2);

    // 3) ein Vorschlag der KI gilt nicht, bis ein Mensch ihn bestätigt – das Feld bleibt leer und zeigt auf nichts
    const tragend = aussage('tragend', 'ja', ki);
    await tun(db, leitung, tragend);
    w = await lies();
    assert.deepEqual([w.tragend, marke(w, 'tragend')], ['', ['aussage', null]]);
    await tun(db, leitung, { objekt: 'angabe', art: 'aendern', objektId: tragend.objektId!, werte: { bestaetigt: true } });
    w = await lies();
    assert.deepEqual([w.tragend, marke(w, 'tragend'), w.kostengruppe], ['ja', ['aussage', ki], kg['331']]);

    // 4) Annahmen aus der Bibliothek: zwei Möglichkeiten mit Häufigkeit – offen, das Feld bleibt leer; der Plan entscheidet
    await vorgangAusfuehren(db, register, leitung, [aussage('material', 'Hohlblock', iwu, { gewicht: 0.6 }), aussage('material', 'Vollziegel', iwu, { gewicht: 0.4 })].map(bef));
    assert.deepEqual([(await lies()).material, marke(await lies(), 'material')], ['', ['aussage', null]]);
    await tun(db, leitung, aussage('material', 'Hochlochziegel', plan));
    assert.deepEqual([(await lies()).material, marke(await lies(), 'material')], ['Hochlochziegel', ['aussage', plan]]);
    // dasselbe für eine Beziehung: Welchen Aufbau die Wand hat, sagt der Plan
    await tun(db, leitung, beziehung({ art: 'hat_aufbau', nach: aufbauA, nach_art: 'aufbau' }));
    assert.deepEqual([(await lies()).aufbau, marke(await lies(), 'aufbau')], [aufbauA, ['aussage', plan]]);

    // 5) das Fenster sitzt in der Wand: eine Beziehung, kein Feld von Hand
    await tun(db, leitung, beziehung({ von: fenster, art: 'sitzt_in', nach: wand, nach_art: 'bauteil' }));
    assert.deepEqual([(await lies(fenster)).wand, marke(await lies(fenster), 'wand')], [wand, ['aussage', plan]]);

    // 6) der Beleg des Aufmaßes wird herabgestuft (es war nur geschätzt): Es gilt wieder der Plan
    await tun(db, leitung, { objekt: 'beleg', art: 'aendern', objektId: ort, werte: { stufe: 'D', methode: 'annahme' } });
    w = await lies();
    assert.deepEqual([w.menge, marke(w, 'menge')], [42.5, ['aussage', plan]]);
    await tun(db, leitung, { objekt: 'beleg', art: 'aendern', objektId: ort, werte: { stufe: 'A', methode: 'gemessen' } });
    assert.equal((await lies()).menge, 44.1);

    // 7) eine Aussage geht: Es gilt, was noch dasteht; geht die letzte, ist das Feld leer
    await tun(db, leitung, { objekt: 'angabe', art: 'loeschen', objektId: mengeOrt.objektId! });
    assert.deepEqual([(await lies()).menge, marke(await lies(), 'menge')], [42.5, ['aussage', plan]]);
    await tun(db, leitung, { objekt: 'angabe', art: 'loeschen', objektId: mengePlan.objektId! });
    assert.deepEqual([(await lies()).menge, marke(await lies(), 'menge')], [null, ['aussage', null]]);
    await tun(db, leitung, { objekt: 'angabe', art: 'wiederherstellen', objektId: mengePlan.objektId! });
    assert.equal((await lies()).menge, 42.5);

    // 8) was nicht ins Feld passt, wird schon als Aussage abgelehnt
    await assert.rejects(tun(db, leitung, aussage('menge', 'viel', plan)), /„Menge“ ist eine Zahl/);
    await assert.rejects(tun(db, leitung, aussage('art', 'burgmauer', plan)), /Diesen Eintrag gibt es in der Auswahl nicht/);
    // … eine Eigenschaft, die kein Feld ist, bleibt eine Aussage (z. B. die Bauart)
    await tun(db, leitung, aussage('bauart', 'einschalig', ort));

    // 9) ein Baustein, über den nichts gesagt ist, bleibt, wie er ist (Werte von früher)
    const frei = randomUUID();
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', art: 'anlegen', objektId: frei, werte: { ...z, name: 'Innenwand', art: 'innenwand', menge: 9 } }]);
    await tun(db, leitung, { objekt: 'beziehung', art: 'anlegen', werte: { ...z, von: frei, von_art: 'bauteil', art: 'grenzt_an', gegen: 'unbeheizt', zustand: 'bestand', beleg: plan } });
    assert.deepEqual([(await lies(frei)).art, (await lies(frei)).menge, marke(await lies(frei), 'menge')], ['innenwand', 9, [null, null]]);

    // 9b) auch die Verbindungen, ohne die es einen Baustein nicht gibt, sind Beziehungen mit Beleg (Entscheidung 42): „Raum gehört zum Geschoss“.
    // Raum und Beziehung entstehen in einem Vorgang; das Pflichtfeld wird am Ende daraus errechnet und zeigt auf den Beleg des Plans.
    const og = randomUUID(), bad = randomUUID(), gehoert = randomUUID();
    await alleTun(db, leitung, ([{ objekt: 'geschoss', art: 'anlegen', objektId: og, werte: { ...z, name: 'OG', ebene: 1 } },
      beziehung({ von: og, von_art: 'geschoss', art: 'gehoert_zu', nach: g, nach_art: 'gebaeude' }),
      { objekt: 'raum', art: 'anlegen', objektId: bad, werte: { ...z, name: 'Bad' } },
      { ...beziehung({ von: bad, von_art: 'raum', art: 'gehoert_zu', nach: eg, nach_art: 'geschoss' }), objektId: gehoert }] as Partial<Befehl>[]), 'bestand');
    const zeile = async (objekt: string, id: string) => (await db.query(`select * from o_${objekt} where id = $1`, [id])).rows[0] as Z;
    assert.deepEqual([(await zeile('geschoss', og)).gebaeude, marke(await zeile('geschoss', og), 'gebaeude')], [g, ['aussage', plan]]);
    assert.deepEqual([(await zeile('raum', bad)).geschoss, marke(await zeile('raum', bad), 'geschoss')], [eg, ['aussage', plan]]);
    // das Aufmaß (A) stellt fest: Das Bad liegt im Obergeschoss – es gilt, die Aussage des Plans bleibt stehen
    await tun(db, leitung, beziehung({ von: bad, von_art: 'raum', art: 'gehoert_zu', nach: og, nach_art: 'geschoss', beleg: ort }));
    assert.deepEqual([(await zeile('raum', bad)).geschoss, marke(await zeile('raum', bad), 'geschoss')], [og, ['aussage', ort]]);
    // ohne Verbindung gibt es den Baustein nicht: ein Raum ohne Geschoss wird abgelehnt – ebenso, wenn die letzte Verbindung ginge
    await assert.rejects(tun(db, leitung, { objekt: 'raum', art: 'anlegen', werte: { ...z, name: 'Flur ohne Geschoss' } }), /Geschoss.*nicht leer/);
    const flur = randomUUID(), flurGehoert = randomUUID();
    await vorgangAusfuehren(db, register, leitung, ([{ objekt: 'raum', art: 'anlegen', objektId: flur, werte: { ...z, name: 'Flur' } },
      { ...beziehung({ von: flur, von_art: 'raum', art: 'gehoert_zu', nach: eg, nach_art: 'geschoss' }), objektId: flurGehoert }] as Partial<Befehl>[]).map(bef));
    await assert.rejects(tun(db, leitung, { objekt: 'beziehung', art: 'loeschen', objektId: flurGehoert }), /Geschoss.*nicht leer/);
    assert.equal((await zeile('raum', flur)).geschoss, eg);
    // vom Gerät: Befehle mit derselben Vorgangs-Kennung gelten zusammen (23.12.2026) – Raum und Verbindung kommen an; ohne die Kennung
    // wäre der Raum allein ein Vorgang und würde abgelehnt. Scheitert einer, gilt keiner; Rückgängig nimmt beide zusammen zurück.
    { const { befehleAnnehmen } = await import('../src/server/protokoll');
      const kueche = randomUUID(), kGehoert = randomUUID(), vorgang = randomUUID();
      const paar = (v?: string) => ([{ objekt: 'raum', art: 'anlegen', objektId: kueche, werte: { ...z, name: 'Küche' } },
        { ...beziehung({ von: kueche, von_art: 'raum', art: 'gehoert_zu', nach: eg, nach_art: 'geschoss' }), objektId: kGehoert }] as Partial<Befehl>[]).map((b) => ({ ...bef(b), ...(v ? { vorgang: v } : {}) }));
      const einzeln = await befehleAnnehmen(db, register, leitung, paar());
      assert.match(einzeln.ergebnis[0]!.fehler ?? '', /Geschoss.*nicht leer/);
      const kaputt = paar(vorgang); (kaputt[1]!.werte as Record<string, unknown>).nach = randomUUID();   // ein Geschoss, das es nicht gibt
      const k = await befehleAnnehmen(db, register, leitung, kaputt);
      assert.ok(k.ergebnis.length === 2 && k.ergebnis.every((e) => e.fehler) && !(await zeile('raum', kueche)), 'scheitert einer, gilt keiner');
      const gut = await befehleAnnehmen(db, register, leitung, paar(vorgang));
      assert.deepEqual([gut.ergebnis.map((e) => e.fehler), (await zeile('raum', kueche)).geschoss], [[undefined, undefined], eg]);
      const zurueck = ([{ objekt: 'beziehung', art: 'loeschen', objektId: kGehoert }, { objekt: 'raum', art: 'loeschen', objektId: kueche }] as Partial<Befehl>[]).map((b) => ({ ...bef(b), vorgang: 'r:' + vorgang }));
      assert.deepEqual((await befehleAnnehmen(db, register, leitung, zurueck)).ergebnis.map((e) => e.fehler), [undefined, undefined]);
      assert.equal((await zeile('raum', kueche)).geloescht, true);
      const wieder = ([{ objekt: 'raum', art: 'wiederherstellen', objektId: kueche }, { objekt: 'beziehung', art: 'wiederherstellen', objektId: kGehoert }] as Partial<Befehl>[]).map((b) => ({ ...bef(b), vorgang }));
      assert.deepEqual((await befehleAnnehmen(db, register, leitung, wieder)).ergebnis.map((e) => e.fehler), [undefined, undefined]);
      assert.deepEqual([(await zeile('raum', kueche)).geloescht, (await zeile('raum', kueche)).geschoss], [false, eg]); }
    // die Schicht gehört zu ihrem Aufbau – und wer den Wert selbst ins Feld schreibt, wird abgelehnt (Sperre, 27.12.2026)
    const schicht = randomUUID(), direkt = randomUUID();
    await alleTun(db, leitung, ([{ objekt: 'aufbau_schicht', art: 'anlegen', objektId: schicht, werte: { ...z, material: 'Kalkgipsputz', dicke: 1.5 } },
      beziehung({ von: schicht, von_art: 'aufbau_schicht', art: 'gehoert_zu', nach: aufbauA, nach_art: 'aufbau' })] as Partial<Befehl>[]), 'bestand');
    assert.deepEqual([(await zeile('aufbau_schicht', schicht)).aufbau, marke(await zeile('aufbau_schicht', schicht), 'aufbau')], [aufbauA, ['aussage', plan]]);
    { const { befehleAnnehmen } = await import('../src/server/protokoll');
      const einer = async (b: Partial<Befehl>) => (await befehleAnnehmen(db, register, leitung, [bef(b)])).ergebnis[0]!.fehler ?? '';
      assert.match(await einer({ objekt: 'raum', art: 'anlegen', objektId: direkt, werte: { ...z, name: 'Küche', geschoss: eg } }), /„Geschoss“ folgt aus den Aussagen/);
      assert.match(await einer({ objekt: 'bauteil', objektId: wand, werte: { menge: 1 }, herkunft: 'ifc', beleg: plan }), /„Menge“ folgt aus den Aussagen/, 'auch mit Beleg am Befehl');
      assert.match(await einer({ objekt: 'bauteil', objektId: wand, werte: { menge: null } }), /„Menge“ folgt aus den Aussagen/, 'leeren geht nur an der Aussage');
      // ein Wert von früher lässt sich leeren, Rückgängig holt ihn zurück – einen anderen nicht
      assert.equal(await einer({ objekt: 'bauteil', objektId: frei, werte: { menge: null } }), '');
      assert.match(await einer({ objekt: 'bauteil', objektId: frei, werte: { menge: 9 } }), /braucht einen Beleg/);
      assert.match(await einer({ objekt: 'bauteil', objektId: frei, werte: { menge: 10 }, vorgang: 'r:' + randomUUID() }), /braucht einen Beleg/);
      assert.equal(await einer({ objekt: 'bauteil', objektId: frei, werte: { menge: 9 }, vorgang: 'r:' + randomUUID() }), '');
      assert.equal((await lies(frei)).menge, 9); }
    await wieFrueher(db, leitung, [{ objekt: 'raum', art: 'anlegen', objektId: direkt, werte: { ...z, name: 'Küche', geschoss: eg } }]);
    assert.deepEqual([(await zeile('raum', direkt)).geschoss, marke(await zeile('raum', direkt), 'geschoss')], [eg, [null, null]]);

    // 9c) ein neuerer Stand derselben Quelle (Entscheidung 48): Index D löst Index C ab. Was D anders sagt, gilt – ohne Widerspruch; wozu D
    // nichts Neues sagt, das gilt weiter am Beleg von C. Ein dritter Stand E löst D ab: die Kette reicht bis C, auch wenn D hier nichts sagt.
    const cWand = randomUUID(), planC = randomUUID(), planD = randomUUID(), planE = randomUUID();
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: planC, werte: { projekt: p, quelle: 'Haus.ifc, Stand 1', methode: 'plan', stufe: 'B' } });
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: planD, werte: { projekt: p, quelle: 'Haus.ifc, Stand 2', methode: 'plan', stufe: 'B', loest_ab: planC } });
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: planE, werte: { projekt: p, quelle: 'Haus.ifc, Stand 3', methode: 'plan', stufe: 'B', loest_ab: planD } });
    await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: cWand, werte: { ...z, name: 'Innenwand Flur', kennung: 'plan:w9' } });
    const an = (eigenschaft: string, wert: string | number, beleg: string) => ({ ...aussage(eigenschaft, wert, beleg), werte: { ...aussage(eigenschaft, wert, beleg).werte, traeger: cWand } });
    await vorgangAusfuehren(db, register, leitung, ([an('menge', 12, planC), an('art', 'innenwand', planC), an('abmessung', '11,5 cm', planC)] as Partial<Befehl>[]).map(bef));
    await vorgangAusfuehren(db, register, leitung, ([an('menge', 14, planD)] as Partial<Befehl>[]).map(bef));
    assert.deepEqual([(await lies(cWand)).menge, marke(await lies(cWand), 'menge'), (await lies(cWand)).art, marke(await lies(cWand), 'art')], [14, ['aussage', planD], 'innenwand', ['aussage', planC]]);
    await tun(db, leitung, an('abmessung', '17,5 cm', planE));
    assert.deepEqual([(await lies(cWand)).abmessung, marke(await lies(cWand), 'abmessung'), (await lies(cWand)).menge], ['17,5 cm', ['aussage', planE], 14]);

    // 9d) Geräte laden das Gebäudemodell je Projekt (Entscheidung 41): Der Grundbestand kommt ohne Bausteine, Aussagen, Beziehungen und Belege;
    // der Bestand eines Projekts bringt genau sie – und der Strom nur, was für die geöffneten Projekte nach ihrem Stand kam.
    const grund = await schnappschuss(db, register, leitung, 'grund'), eins = await schnappschuss(db, register, leitung, { projekt: p });
    assert.deepEqual([grund.objekte.bauteil, grund.objekte.angabe, grund.objekte.beleg, !!grund.objekte.projekt?.length], [undefined, undefined, undefined, true]);
    assert.deepEqual([eins.objekte.projekt, eins.objekte.bauteil!.some((x) => x.id === wand), eins.objekte.beleg!.some((x) => x.id === plan), eins.objekte.angabe!.length > 0, eins.objekte.beziehung!.length > 0],
      [undefined, true, true, true, true]);
    assert.deepEqual((await schnappschuss(db, register, leitung, { projekt: randomUUID() })).objekte.bauteil, []);
    const bestand = (projekte: Record<string, number>) => ({ objekte: register.alleModelle.filter((m) => m.jeProjekt).map((m) => m.name), projekte });
    const zu = await befehleSeit(db, leitung, 0, 100000, bestand({}));
    assert.ok(zu.length > 0 && !zu.some((b) => ['bauteil', 'angabe', 'beziehung', 'beleg', 'raum', 'geschoss', 'gebaeude'].includes(b.objekt)), 'ohne geöffnetes Projekt kommt vom Gebäudemodell nichts');
    await tun(db, leitung, { objekt: 'bauteil', art: 'aendern', objektId: frei, werte: { name: 'Innenwand Küche' } });
    const nach = await befehleSeit(db, leitung, 0, 100000, bestand({ [p]: eins.stand }));
    assert.deepEqual(nach.filter((b) => b.objekt === 'bauteil').map((b) => [b.objektId, b.werte?.name]), [[frei, 'Innenwand Küche']]);   // nur, was nach dem Laden kam
    assert.ok(nach.length >= zu.length + 1);

    // 10) Kopie der Version: Felder, Belege an den Feldern, Aussagen und Beziehungen wandern mit; die Beziehungen zeigen auf die Kopien
    const v2 = randomUUID();
    await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: v, projekt: p, name: 'Planung', versionId: v2 });
    const w2 = (await db.query("select * from o_bauteil where version = $1 and kennung = 'plan:w1'", [v2])).rows[0] as Z, f2 = (await db.query("select * from o_bauteil where version = $1 and kennung = 'plan:f1'", [v2])).rows[0] as Z;
    const eg2 = (await db.query('select id from o_geschoss where version = $1', [v2])).rows[0].id as string, a2 = (await db.query('select id from o_aufbau where version = $1', [v2])).rows[0].id as string;
    assert.deepEqual([w2.art, w2.menge, w2.material, w2.tragend, w2.geschoss, w2.aufbau, f2.wand], ['aussenwand', 42.5, 'Hochlochziegel', 'ja', eg2, a2, w2.id]);
    assert.deepEqual([marke(w2, 'menge'), marke(w2, 'tragend'), marke(w2, 'aufbau')], [['aussage', plan], ['aussage', ki], ['aussage', plan]]);
    // in der Kopie weiter: eine neue Aussage dort ändert nur dort
    await tun(db, leitung, { ...aussage('menge', 50, ort), werte: { ...aussage('menge', 50, ort).werte, version: v2, gebaeude: (await db.query('select id from o_gebaeude where version = $1', [v2])).rows[0].id, traeger: w2.id as string } });
    assert.deepEqual([(await db.query('select menge from o_bauteil where id = $1', [w2.id])).rows[0].menge, (await lies()).menge], [50, 42.5]);
  } finally { await weg(); }
});

test('Bodenaufbau einer Wohnung (24.12.2026): Aus dem Vergleich von Bestand und Planung führt der Server Rückbau und Herstellen je Schicht als Leistungen nach – sie folgen Räumen, Aufbauten und Schichten und gehen, wenn sich nichts mehr ändert', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    for (const [code, v] of Object.entries({ ...rueckbauRaum, ...abbruchVorlagen })) await db.query("insert into kern_nachschlag (name, schluessel, reihe, pfad, werte, such) values ('bauteilvorlage', $1, 1, '{}', $2, to_tsvector(''))", [code, JSON.stringify({ code, aufbau: JSON.stringify(v) })]);
    const kg: Record<string, string> = {}; for (const n of ['353', '394']) { kg[n] = randomUUID(); await tun(db, leitung, { objekt: 'kostengruppe', art: 'anlegen', objektId: kg[n], werte: { nummer: n, name: 'KG ' + n } }); }
    const [p, v, g, eg, t, k, plan, wahl, flur, bad, zimmer] = Array.from({ length: 11 }, () => randomUUID()) as [string, string, string, string, string, string, string, string, string, string, string], z = { projekt: p, version: v };
    const viele = (b: Partial<Befehl>[]) => alleTun(db, leitung, b.map((x) => ({ art: 'anlegen' as const, objektId: randomUUID(), ...x })));
    await viele([{ objekt: 'projekt', objektId: p, werte: { name: 'Wohnung' } }, { objekt: 'version', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Umbau' } }, { objekt: 'gebaeude', objektId: g, werte: { ...z, name: 'Haus' } },
      { objekt: 'geschoss', objektId: eg, werte: { ...z, gebaeude: g, name: 'EG', ebene: 0 } }, { objekt: 'beleg', objektId: plan, werte: { projekt: p, quelle: 'Bestandsplan', methode: 'plan', stufe: 'B' } }, { objekt: 'beleg', objektId: wahl, werte: { projekt: p, quelle: 'Entwurf', methode: 'entscheidung', stufe: 'B' } },
      { objekt: 'aufbau', objektId: t, werte: { ...z, name: 'Teppich auf Estrich' } }, { objekt: 'aufbau', objektId: k, werte: { ...z, name: 'Parkett auf Estrich' } },
      ...bodenTeppich.map((w, i) => ({ objekt: 'aufbau_schicht', werte: { ...z, aufbau: t, reihe: i + 1, ...w } })), ...bodenParkett.map((w, i) => ({ objekt: 'aufbau_schicht', werte: { ...z, aufbau: k, reihe: i + 1, ...w } }))]);
    const raum = (id: string, name: string, flaeche: number, da: boolean): Partial<Befehl>[] => [{ objekt: 'raum', objektId: id, werte: { ...z, geschoss: eg, name, flaeche }, beleg: plan },
      ...(da ? [{ objekt: 'angabe', werte: { ...z, traeger: id, traeger_art: 'raum', eigenschaft: 'gibt_es', wort: 'ja', zustand: 'bestand', beleg: plan } }] : [])];
    const boden = (r: string, aufbau: string, zustand: string, id = randomUUID()): Partial<Befehl> => ({ objekt: 'beziehung', objektId: id, werte: { ...z, von: r, von_art: 'raum', art: 'hat_aufbau', nach: aufbau, nach_art: 'aufbau', rolle: 'boden', zustand, beleg: zustand === 'bestand' ? plan : wahl } });
    const geplant = randomUUID();
    await viele([...raum(flur, 'Flur', 8, true), ...raum(bad, 'Zimmer 1', 12.5, true), ...raum(zimmer, 'Anbau', 10, false), boden(flur, t, 'bestand'), boden(bad, t, 'bestand'), boden(zimmer, k, 'ziel')]);
    type Z = Record<string, unknown> & { id: string };
    const lies = async () => ({ l: (await db.query("select * from o_leistung where version = $1 and not geloescht order by kennung", [v])).rows as Z[], a: (await db.query("select * from o_aufbau where version = $1 and not geloescht and kennung like 'raumbuch:%' order by kennung", [v])).rows as Z[],
      s: (await db.query("select s.* from o_aufbau_schicht s join o_aufbau a on a.id = s.aufbau where a.version = $1 and a.kennung like 'raumbuch:%' and not s.geloescht order by a.kennung, s.reihe", [v])).rows as Z[], b: (await db.query("select * from o_bauteil where version = $1 and not geloescht and kennung like 'raumbuch:%' order by kennung", [v])).rows as Z[] });
    // solange im Bestand liegt, was auch geplant ist (es erbt), ist nichts zu tun – der neue Anbau steht wie bisher in seiner Sammelzeile
    assert.deepEqual([(await lies()).l.length, (await lies()).b.map((x) => x.zustand ?? '').sort()], [0, ['', 'bestand']]);

    // 1) geplant: Parkett in Flur und Zimmer 1. Der Estrich bleibt – zurück geht der Teppich, neu kommen Parkett und Sockelleiste; der Anbau hat denselben Boden ganz neu
    await viele([boden(flur, k, 'ziel', geplant), boden(bad, k, 'ziel')]);
    let m = await lies();
    const kurz = (x: Z) => String(x.kennung).replaceAll(t, 't').replaceAll(k, 'k').replace('raumbuch:boden:', '');
    assert.deepEqual(m.l.map((x) => [kurz(x), x.art, Number(x.menge), x.rechenweg, x.kostengruppe]).sort(), [['neu>k:herstellen', 'herstellen', 10, 'Anbau 10 m²', kg['353']], ['t>k:herstellen', 'herstellen', 20.5, 'Flur 8 m² + Zimmer 1 12,5 m²', kg['353']], ['t>k:rueckbau', 'rueckbau', 20.5, 'Flur 8 m² + Zimmer 1 12,5 m²', kg['394']]]);
    const l = (k2: string) => m.l.find((x) => kurz(x) === k2)!, schichten = (x: Z) => m.s.filter((y) => y.aufbau === x.aufbau).map((y) => y.teile || null);
    assert.equal(l('neu>k:herstellen').aufbau, k, 'ganz neu: die Leistung hat den geplanten Aufbau selbst');
    assert.deepEqual([schichten(l('t>k:herstellen')), schichten(l('t>k:rueckbau'))], [['[["PARKETT",1]]', '[["SOCKELEI",1]]'], ['[["RTEPPICH",1],["CONTAINER",0.02]]', null]]);
    assert.deepEqual([m.b.find((x) => x.id === l('t>k:rueckbau').bauteil)?.zustand, m.b.find((x) => x.id === l('t>k:herstellen').bauteil)?.zustand ?? '', String(l('t>k:rueckbau').raeume).split(',').sort(), l('neu>k:herstellen').raum], ['abbruch', '', [flur, bad].sort(), zimmer]);
    // Im Flur soll auch der Estrich neu, obwohl er gleich geplant ist (Entscheidung 24.12.2026): gesagt am Raum – dort eine eigene Leistung, im Zimmer bleibt es, wie es war
    { const neu = randomUUID(); await viele([{ objekt: 'angabe', objektId: neu, werte: { ...z, traeger: flur, traeger_art: 'raum', eigenschaft: 'schicht_boden:estrich', wort: 'erneuern', zustand: 'ziel', beleg: wahl } }]);
      m = await lies(); assert.deepEqual(m.l.filter((x) => x.art === 'rueckbau').map((x) => [kurz(x), Number(x.menge), m.s.filter((y) => y.aufbau === x.aufbau).some((y) => /RESTRICH/.test(String(y.teile)))]).sort(), [['t>k:rueckbau', 12.5, false], ['t>k~estrich+:rueckbau', 8, true]]);
      await tun(db, leitung, { objekt: 'angabe', art: 'loeschen', objektId: neu }); m = await lies(); assert.deepEqual(m.l.filter((x) => x.art === 'rueckbau').map((x) => [kurz(x), Number(x.menge)]), [['t>k:rueckbau', 20.5]]); }
    assert.equal((l('t>k:rueckbau')._stand as Record<string, { beleg?: string }>).menge?.beleg, plan, 'die Menge kommt aus den Flächen im Plan');

    // 1b) was abgebrochen wird: je Bauteil sein Rückbau als Leistung, gleiche Türen mit einem Aufbau – und in den Kosten zählt nur die Leistung, nicht das alte Bauteil
    { const [t1, t2, w] = [randomUUID(), randomUUID(), randomUUID()], weg2 = async () => (await db.query("select l.*, (select json_agg(s.teile order by s.reihe) from o_aufbau_schicht s where s.aufbau = l.aufbau and not s.geloescht) as positionen from o_leistung l where version = $1 and not geloescht and kennung like 'abbruch:%' order by name", [v])).rows as Z[];
      await viele([{ objekt: 'bauteil', objektId: t1, beleg: plan, werte: { ...z, name: 'Tür 1', art: 'tuer', lage: 'innen', menge: 1, einheit: 'stk', zustand: 'abbruch' } }, { objekt: 'bauteil', objektId: t2, beleg: plan, werte: { ...z, name: 'Tür 2', art: 'tuer', lage: 'innen', menge: 1, einheit: 'stk', zustand: 'abbruch' } },
        { objekt: 'bauteil', objektId: w, beleg: plan, werte: { ...z, name: 'Wand Flur', art: 'innenwand', material: 'Kalksandstein', dicke: 11.5, menge: 9, einheit: 'm2', zustand: 'abbruch' } }]);
      let a = await weg2();
      assert.deepEqual(a.map((x) => [x.name, x.art, Number(x.menge), x.einheit, x.bauteil, x.kostengruppe, x.positionen]), [['Tür 1 – zurückbauen', 'rueckbau', 1, 'stk', t1, kg['394'], ['[["ATUER",1]]']], ['Tür 2 – zurückbauen', 'rueckbau', 1, 'stk', t2, kg['394'], ['[["ATUER",1]]']], ['Wand Flur – zurückbauen', 'rueckbau', 9, 'm2', w, kg['394'], ['[["AMW11",1]]']]]);
      assert.ok(a[0]!.aufbau === a[1]!.aufbau && a[0]!.aufbau !== a[2]!.aufbau);
      // die Wand bleibt doch: ihr Rückbau geht · eine Tür wird gelöscht · die andere bekommt einen Aufbau aus einer Rückbau-Vorlage: Dann rechnet das Bauteil selbst
      const eigen = randomUUID();
      await viele([{ objekt: 'aufbau', objektId: eigen, werte: { ...z, name: 'Tür ausbauen', vorlage: '394.15' } }]);
      await viele([{ objekt: 'bauteil', art: 'aendern', objektId: w, werte: { zustand: 'bestand' } }, { objekt: 'bauteil', art: 'loeschen', objektId: t1 }, { objekt: 'bauteil', art: 'aendern', objektId: t2, werte: { aufbau: eigen } }]);
      a = await weg2(); assert.deepEqual([a.length, (await db.query("select count(*)::int n from o_aufbau where version = $1 and not geloescht and kennung like 'abbruch:%'", [v])).rows[0].n], [0, 0]); }

    // 2) jemand stellt fest: Der Estrich ist 8 statt 5 cm dick – ein anderer als der geplante. Er geht mit seiner Dämmschicht; es bleibt nichts
    const estrich = (await db.query("select id from o_aufbau_schicht where aufbau = $1 and material like 'Estrich%'", [t])).rows[0].id as string;
    await tun(db, leitung, { objekt: 'aufbau_schicht', art: 'aendern', objektId: estrich, werte: { material: 'Estrich: Zementestrich 80 mm', dicke: 8 } });
    m = await lies();
    assert.deepEqual([l('t>k:herstellen').aufbau, schichten(l('t>k:rueckbau')).map((x) => JSON.parse(String(x ?? '[]')).map((y: [string, number]) => y[0]))], [k, [['RESTRICH10', 'CONTAINER'], ['RTEPPICH'], []]]);
    assert.equal(m.a.length, 1, 'der Aufbau mit den einzelnen Positionen zum Herstellen ist weg');

    // 3) der Flur behält doch den Teppich: Die Leistungen gelten nur noch für Zimmer 1 · 4) auch dort: nichts mehr zu tun, alles geht
    await tun(db, leitung, { objekt: 'beziehung', art: 'loeschen', objektId: geplant });
    m = await lies();
    assert.deepEqual([Number(l('t>k:rueckbau').menge), l('t>k:rueckbau').raum], [12.5, bad]);
    await tun(db, leitung, { objekt: 'beziehung', art: 'loeschen', objektId: (await db.query("select id from o_beziehung where von = $1 and zustand = 'ziel' and not geloescht and art = 'hat_aufbau'", [bad])).rows[0].id as string });
    m = await lies();
    assert.deepEqual([m.l.length, m.a.length, m.s.length, m.b.map((x) => x.zustand ?? '').sort()], [0, 0, 0, ['', 'bestand']]);
  } finally { await weg(); }
});

test('Ein neuer Katalog und ein neues Programm stoßen eine Neuberechnung an: was das Programm in den Gebäudemodellen führt, folgt – einmal, als ein Vorgang des Systems; was der frühere Assistent geschätzt hat, geht', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const katalog = async (name: string, eintraege: Werte[]) => { await db.query('delete from kern_nachschlag where name = $1', [name]);
      for (const [i, w] of eintraege.entries()) await db.query("insert into kern_nachschlag (name, schluessel, reihe, pfad, werte, such) values ($1, $2, $3, '{}', $4, to_tsvector(''))", [name, String(w.code), i, JSON.stringify(w)]); };
    const einspielen = (id: string) => db.query("insert into kern_katalog (id, version, stand) values ($1, 1, '2026') on conflict (id) do update set version = kern_katalog.version + 1, eingespielt = clock_timestamp()", [id]);
    const aussen = (dicke: number): Werte[] => Object.entries(reich).map(([bauart, r], i) => ({ code: `B${i}`, bauteil: 'Außenwand', bauart, aufbau: JSON.stringify(r).replaceAll('"d":2,', `"d":${dicke},`) }));
    await katalog('bauteilvorlage', [{ code: VORLAGE_WDVS, aufbau: JSON.stringify(vorlageWdvs) }, { code: VORLAGE_RUECKBAU, aufbau: JSON.stringify(vorlageRueckbau) }]);
    await katalog('haeufigkeit', HAEUFIG);
    await katalog('bestandsaufbau', aussen(2));
    await katalog('position', positionsnummern({ wdvs: vorlageWdvs, rueckbauFassade: vorlageRueckbau }).map((code, i): Werte => ({ code, kurz: `Position ${code}`, grundtext: /^WDVS/.test(code) ? 'Dämmplatten aus EPS WLS 032' : code === DACH_AUSSEN.daemmung ? 'Aufsparrendämmung aus PIR, WLS 023' : '', einheit: 'm2', ep_von: 8 + i, ep_mittel: 10 + i, ep_bis: 13 + i, stunden: 0.2, genauigkeit: 'A' })));
    for (const [kennung, w] of Object.entries({ vz: stoff('Vollziegel', 0.81), hb: stoff('Hohlblock', 0.5), ks: stoff('Kalksand-Lochstein', 0.56), verblender: stoff('Verblender', 0.96), ...RECHENWERTE })) await tun(db, leitung, { objekt: 'baustoff', art: 'anlegen', werte: { ...w, kennung } });
    const haus = async (name: string) => {
      const [p, v, g, beleg] = Array.from({ length: 4 }, () => randomUUID()) as [string, string, string, string], z = { projekt: p, version: v };
      await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name } }); await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
      await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: g, werte: { ...z, name, nutzung: 'efh', wohnflaeche: 180, geschosszahl: 2, dach_oben: 'nichts', dachform: 'flach', keller: 'ohne' } });
      await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt: p, quelle: 'Test', methode: 'plan', stufe: 'B' } });
      await vorgangAusfuehren(db, register, leitung, Object.entries({ baujahr: '1958–1968', bauart: 'einschalig', wandbaustoff: 'Hohlblock', dicke_cm: 30, gedaemmt: 'nein' }).map(([eigenschaft, w]) => bef({ objekt: 'angabe', art: 'anlegen', objektId: randomUUID(), werte: { ...z, gebaeude: g, eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand: 'bestand', beleg } })));
      return v;
    };
    const eins = await haus('Haus 1'), zwei = await haus('Haus 2');
    const putz = async (v: string) => Number((await db.query("select s.dicke from o_aufbau_schicht s join o_aufbau a on a.id = s.aufbau where a.version = $1 and a.kennung = 'gw:wand:bestand' and s.kennung = 'aussenputz' and not s.geloescht", [v])).rows[0]?.dicke);
    assert.deepEqual([await putz(eins), await putz(zwei)], [2, 2]);
    // Was der frühere Assistent geschätzt hat, steht in Haus 1 noch da (Kennung „assistent:…“, Marke „geschätzt“): eine Wand und ihr Aufbau, unberührt;
    // ein Fenster, dessen Menge jemand selbst eingetragen hat, mit seinem Aufbau; ein Geschoss
    const [p1, g1] = (await db.query("select projekt, id from o_gebaeude where version = $1", [eins])).rows.map((r) => [r.projekt, r.id])[0] as [string, string], alt = { projekt: p1, version: eins };
    const [wand, fenster, wandAufbau, fensterAufbau, geschoss, schicht] = Array.from({ length: 6 }, () => randomUUID()) as string[];
    const an = (objekt: string, objektId: string, werte: Werte) => ({ id: randomUUID(), objekt, art: 'anlegen' as const, objektId, herkunft: 'geschaetzt', werte: { ...alt, ...werte } });
    await wieFrueher(db, { id: leitung.id, name: leitung.name }, [an('geschoss', geschoss!, { gebaeude: g1, name: 'Erdgeschoss (geschätzt)', ebene: 7, kennung: `assistent:${g1}:geschoss:7` }),
      an('aufbau', wandAufbau!, { name: 'Mauerwerk', kennung: `assistent:${g1}:aufbau:wand` }), an('aufbau_schicht', schicht!, { aufbau: wandAufbau!, reihe: 1, material: 'Mauerwerk', dicke: 24, kennung: `assistent:${g1}:schicht:wand:1` }),
      an('aufbau', fensterAufbau!, { name: 'Kunststofffenster', kennung: `assistent:${g1}:aufbau:fenster` }),
      an('bauteil', wand!, { name: 'Außenwand', art: 'aussenwand', menge: 90, einheit: 'm2', aufbau: wandAufbau!, kennung: `assistent:${g1}:aussenwand:0` }),
      an('bauteil', fenster!, { name: 'Fenster', art: 'fenster', menge: 20, einheit: 'm2', aufbau: fensterAufbau!, kennung: `assistent:${g1}:fenster:0` })]);
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', art: 'aendern', objektId: fenster!, werte: { menge: 18 } }]);
    const da = async () => (await Promise.all([['bauteil', wand], ['aufbau', wandAufbau], ['aufbau_schicht', schicht], ['bauteil', fenster], ['aufbau', fensterAufbau], ['geschoss', geschoss]].map(([o, id]) => db.query(`select geloescht from o_${o} where id = $1`, [id])))).map((r) => !r.rows[0].geloescht);
    let programm = 'v1';
    const gemeldet: string[] = [], rechnen = () => modelleNachrechnen(db, register, { programm, nachBefehlen: () => gemeldet.push('befehle'), fehler: (v, grund) => gemeldet.push(`${v}: ${String(grund)}`) });
    // ein neues Programm: beide Häuser werden gerechnet, das Geschätzte ohne Handgriff geht mit seinem Aufbau – danach ist nichts mehr zu tun
    assert.deepEqual([await rechnen(), gemeldet.splice(0), await da()], [2, ['befehle', 'befehle', 'befehle'], [false, false, false, true, true, true]]);
    assert.equal(await rechnen(), 0, 'dasselbe Programm, kein neuer Katalog: nichts zu rechnen');
    // zurückgeholt bleibt zurückgeholt, auch nach dem nächsten Update
    await tun(db, leitung, { objekt: 'aufbau', art: 'wiederherstellen', objektId: wandAufbau! }); await tun(db, leitung, { objekt: 'aufbau_schicht', art: 'wiederherstellen', objektId: schicht! }); await tun(db, leitung, { objekt: 'bauteil', art: 'wiederherstellen', objektId: wand! });
    programm = 'v2'; assert.deepEqual([await rechnen(), gemeldet.splice(0), await da()], [2, ['befehle', 'befehle'], [true, true, true, true, true, true]]);
    await einspielen('gewerke'); assert.equal(await rechnen(), 0, 'ein Katalog, aus dem im Gebäudemodell nichts folgt');
    // der neue Stand des Katalogs: ein dickerer Außenputz – beide Häuser folgen, ohne dass jemand etwas an ihnen ändert
    await katalog('bestandsaufbau', aussen(3)); await einspielen('bestandsaufbauten');
    const vorher = await db.query('select coalesce(max(seq), 0)::int s from kern_befehl');
    assert.deepEqual([await Promise.all([rechnen(), rechnen()]), gemeldet], [[2, 0], ['befehle', 'befehle']], 'zweimal angestoßen: einmal gerechnet');
    assert.deepEqual([await putz(eins), await putz(zwei)], [3, 3]);
    const neue = (await db.query('select distinct benutzer_name, herkunft from kern_befehl where seq > $1', [vorher.rows[0].s])).rows as { benutzer_name: string; herkunft: string }[];
    assert.ok(neue.length && neue.every((b) => b.benutzer_name === 'System' && b.herkunft === 'gebaeudewissen'), JSON.stringify(neue));
    assert.equal(await rechnen(), 0, 'gerechnet ist gemerkt');
    // Lässt sich das Haus gerade nicht rechnen (hier: ein Dämmstoff, den der Baukasten nicht hat), bleibt stehen, was da ist – mit dem Geschoss, in dem es steht (28.12.2026)
    const g2 = (await db.query('select id, projekt from o_gebaeude where version = $1', [zwei])).rows[0] as { id: string; projekt: string }, beleg2 = (await db.query("select id from o_beleg where projekt = $1 and quelle = 'Test'", [g2.projekt])).rows[0].id as string;
    const verloren = async () => (await db.query('select b.kennung from o_bauteil b join o_geschoss x on x.id = b.geschoss where b.version = $1 and not b.geloescht and x.geloescht', [zwei])).rows, geschosse = async () => Number((await db.query('select count(*) n from o_geschoss where version = $1 and not geloescht', [zwei])).rows[0].n);
    const sag = (eigenschaft: string, w: Werte) => tun(db, leitung, { objekt: 'angabe', art: 'anlegen', werte: { projekt: g2.projekt, version: zwei, gebaeude: g2.id, eigenschaft, zustand: 'ziel', beleg: beleg2, ...w } });
    assert.equal(await geschosse(), 2); await sag('daemmung_cm', { zahl: 14 }); await sag('fassade_daemmstoff', { wort: 'hanf' });
    await tun(db, leitung, { objekt: 'gebaeude', art: 'aendern', objektId: g2.id, werte: { geschosszahl: 1 } });
    assert.deepEqual([await verloren(), await geschosse()], [[], 2]);
    await sag('fassade_daemmstoff', { wort: 'eps' });
    assert.deepEqual([await verloren(), await geschosse()], [[], 1], 'sobald es sich wieder rechnen lässt, geht das Geschoss mit seinen Bauteilen');
  } finally { await weg(); }
});

test('Kostengruppen, die erst nach dem Gebäude eingespielt werden (27.12.2026): Beim Nachrechnen bekommen die Bauteile ihre Kostengruppe – eine von Hand geleerte bleibt leer', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const [p, v, wand, geleert, neu] = Array.from({ length: 5 }, () => randomUUID()) as [string, string, string, string, string], z = { projekt: p, version: v };
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus K' } }); await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Entwurf' } });
    const anlegen = (objektId: string) => tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId, werte: { ...z, name: 'Außenwand', art: 'aussenwand', lage: 'aussen', menge: 40, einheit: 'm2' } });
    await anlegen(wand); await anlegen(geleert);
    const kg = randomUUID(), gruppe = async (id: string) => (await db.query('select kostengruppe from o_bauteil where id = $1', [id])).rows[0].kostengruppe as string | null;
    await tun(db, leitung, { objekt: 'kostengruppe', art: 'anlegen', objektId: kg, werte: { nummer: '330', name: 'Außenwände' } });
    await tun(db, leitung, { objekt: 'bauteil', art: 'aendern', objektId: geleert, werte: { kostengruppe: kg } }); await tun(db, leitung, { objekt: 'bauteil', art: 'aendern', objektId: geleert, werte: { kostengruppe: null } });
    await anlegen(neu); assert.deepEqual([await gruppe(wand), await gruppe(geleert), await gruppe(neu)], [null, null, kg], 'neu angelegt bekommt ein Bauteil sie sofort, das frühere hat noch keine');
    assert.equal(await modelleNachrechnen(db, register, { programm: 'v1', nachBefehlen: () => undefined, fehler: (_v, grund) => { throw grund; } }), 1);
    assert.deepEqual([await gruppe(wand), await gruppe(geleert)], [kg, null]);
  } finally { await weg(); }
});

test('Leistung von Hand (28.12.2026): Sie bekommt die Kostengruppe ihrer Position und folgt ihr – von Hand gesetzt oder geleert bleibt sie; Außenanlagen erst mit der Positionsdatenbank nach DIN 276:2018', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const [p, v, m, b, zaun, maler, eigen] = Array.from({ length: 7 }, () => randomUUID()) as [string, string, string, string, string, string, string], z = { projekt: p, version: v };
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Zufahrt' } }); await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Entwurf' } });
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: b, werte: { projekt: p, quelle: 'Ortstermin', methode: 'gemessen', stufe: 'A' } });
    await tun(db, leitung, { objekt: 'massnahme', art: 'anlegen', objektId: m, werte: { ...z, name: 'Zaun und Anstrich' } });
    const kg: Record<string, string> = {}; for (const nummer of ['345', '531', '541']) await tun(db, leitung, { objekt: 'kostengruppe', art: 'anlegen', objektId: kg[nummer] = randomUUID(), werte: { nummer, name: `KG ${nummer}` } });
    const katalog = async (version: number, zaunKg: string) => { await db.query("delete from kern_nachschlag where name = 'position'");
      for (const [i, w] of [{ code: 'Z1', kg: zaunKg }, { code: 'M1', kg: '345' }].entries()) await db.query("insert into kern_nachschlag (name, schluessel, reihe, pfad, werte, such) values ('position', $1, $2, '{}', $3, to_tsvector(''))", [w.code, i, JSON.stringify(w)]);
      await db.query("insert into kern_katalog (id, version, stand) values ('positionen', $1, '2026-12') on conflict (id) do update set version = excluded.version, eingespielt = clock_timestamp()", [version]); };
    const gruppe = async (id: string) => (await db.query('select kostengruppe from o_leistung where id = $1', [id])).rows[0].kostengruppe as string | null;
    const anlegen = async (id: string, name: string, code: string) => { const a = randomUUID(); await tun(db, leitung, { objekt: 'aufbau', art: 'anlegen', objektId: a, werte: { ...z, name, art: 'sonstiges', einheit: 'm', teile: JSON.stringify([[code, 1]]) } });
      await tun(db, leitung, { objekt: 'leistung', art: 'anlegen', objektId: id, werte: { ...z, name, massnahme: m } });
      await tun(db, leitung, { objekt: 'beziehung', art: 'anlegen', objektId: randomUUID(), werte: { ...z, art: 'hat_aufbau', von: id, von_art: 'leistung', nach: a, nach_art: 'aufbau', beleg: b } }); };
    await katalog(11, '531'); await anlegen(zaun, 'Zaun', 'Z1'); await anlegen(maler, 'Anstrich', 'M1'); await anlegen(eigen, 'Anstrich 2', 'M1');
    assert.deepEqual([await gruppe(zaun), await gruppe(maler), await gruppe(eigen)], [null, kg['345'], kg['345']], 'der Zaun wartet auf den Katalog mit den heutigen Nummern');
    await tun(db, leitung, { objekt: 'leistung', art: 'aendern', objektId: eigen, werte: { kostengruppe: null } });
    await db.query("insert into kern_meta (schluessel, wert) values ('modelle.ohne_assistent', 'ja') on conflict do nothing");
    await tun(db, leitung, { objekt: 'angabe', art: 'anlegen', objektId: randomUUID(), werte: { ...z, traeger: zaun, traeger_art: 'leistung', eigenschaft: 'menge', zahl: 45, zustand: 'ziel', beleg: b } });
    await katalog(12, '541');
    await modelleNachrechnen(db, register, { programm: 'v1', nachBefehlen: () => undefined, fehler: (_v, grund) => { throw grund; } });
    assert.deepEqual([await gruppe(zaun), await gruppe(maler), await gruppe(eigen)], [kg['541'], kg['345'], null], 'nach dem Einspielen von selbst; die geleerte bleibt leer');
    await tun(db, leitung, { objekt: 'leistung', art: 'aendern', objektId: zaun, werte: { kostengruppe: kg['531']! } });
    await katalog(13, '541'); await modelleNachrechnen(db, register, { programm: 'v1', nachBefehlen: () => undefined, fehler: (_v, grund) => { throw grund; } });
    assert.equal(await gruppe(zaun), kg['531'], 'von Hand gesetzt bleibt');
  } finally { await weg(); }
});

test('Umstellung (28.12.2026): „Außenanlagen“ ist keine Maßnahme am Gebäude mehr – die übrigen bleiben, die Notiz sagt es', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { admin } = await leute(db), [p, v, g, h] = Array.from({ length: 4 }, () => randomUUID()) as [string, string, string, string];
    await tun(db, admin, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Hof' } }); await tun(db, admin, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Entwurf' } });
    for (const [id, name] of [[g, 'Haus'], [h, 'Scheune']] as const) await tun(db, admin, { objekt: 'gebaeude', art: 'anlegen', objektId: id, werte: { projekt: p, version: v, name, massnahme: 'umbau', notiz: 'mit Garten' } });
    await assert.rejects(tun(db, admin, { objekt: 'gebaeude', art: 'aendern', objektId: g, werte: { massnahme: 'aussenanlagen' } }));
    await db.query(`begin; select set_config('bp.system', 'an', true); update o_gebaeude set massnahme = 'umbau,aussenanlagen' where id = '${g}'; commit`);
    await schemaAnlegen(db, register); await schemaAnlegen(db, register);   // beim nächsten Start geschieht nichts mehr
    const zeilen = (await db.query('select name, massnahme, notiz from o_gebaeude order by name')).rows;
    assert.deepEqual(zeilen.map((x) => [x.name, x.massnahme]), [['Haus', 'umbau'], ['Scheune', 'umbau']]);
    assert.match(zeilen[0].notiz, /^mit Garten\nWar bis 28\.12\.2026 auch mit der Maßnahme „Außenanlagen“ eingetragen\.[^\n]*$/); assert.equal(zeilen[1].notiz, 'mit Garten');
  } finally { await weg(); }
});

test('Umgebung der Baustelle (Zensus 2022, 26.12.2026): Der Server holt den Auszug der Gitterzelle ans Projekt – einmal je Anschrift; die Annahme zur Heizung folgt ihm, die bisherige bleibt daneben stehen; ein neuer Katalog frischt die Auszüge auf', async () => {
  const { umgebungHolen, umgebungenAuffrischen } = await import('../src/server/zensus');
  const { umgebungLesen } = await import('../src/kern/zensus');
  const { db, weg } = await frischeDb();
  try {
    const { leitung } = await leute(db);
    const katalog = async (name: string, eintraege: Werte[]) => { await db.query('delete from kern_nachschlag where name = $1', [name]);
      for (const [i, w] of eintraege.entries()) await db.query("insert into kern_nachschlag (name, schluessel, reihe, pfad, werte, such) values ($1, $2, $3, '{}', $4, to_tsvector(''))", [name, String(w.code), i, JSON.stringify(w)]); };
    await katalog('bauteilvorlage', [{ code: VORLAGE_WDVS, aufbau: JSON.stringify(vorlageWdvs) }, { code: VORLAGE_RUECKBAU, aufbau: JSON.stringify(vorlageRueckbau) }]);
    await katalog('haeufigkeit', HAEUFIG);
    await katalog('bestandsaufbau', Object.entries(reich).map(([bauart, r], i) => ({ code: `B${i}`, bauteil: 'Außenwand', bauart, aufbau: JSON.stringify(r) })));
    await katalog('position', positionsnummern({ wdvs: vorlageWdvs, rueckbauFassade: vorlageRueckbau }).map((code, i): Werte => ({ code, kurz: `Position ${code}`, grundtext: /^WDVS/.test(code) ? 'Dämmplatten aus EPS WLS 032' : '', einheit: 'm2', ep_von: 8 + i, ep_mittel: 10 + i, ep_bis: 13 + i, stunden: 0.2, genauigkeit: 'A' })));
    for (const [kennung, w] of Object.entries({ vz: stoff('Vollziegel', 0.81), hb: stoff('Hohlblock', 0.5), ks: stoff('Kalksand-Lochstein', 0.56), verblender: stoff('Verblender', 0.96), ...RECHENWERTE })) await tun(db, leitung, { objekt: 'baustoff', art: 'anlegen', werte: { ...w, kennung } });
    const [p, v, g, beleg] = Array.from({ length: 4 }, () => randomUUID()) as [string, string, string, string], z = { projekt: p, version: v };
    // der Standort steht am Projekt (wie aus der Übernahme): Gesucht wird dann nichts – er liegt in der Zelle N3148E4111
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus Z', lat: 51.4068778, lon: 6.9908713 } }); await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: g, werte: { ...z, name: 'Haus Z', nutzung: 'efh', wohnflaeche: 180, geschosszahl: 2, dach_oben: 'nichts', dachform: 'flach', keller: 'ohne' } });
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt: p, quelle: 'Test', methode: 'plan', stufe: 'B' } });
    await vorgangAusfuehren(db, register, leitung, Object.entries({ baujahr: '1958–1968', bauart: 'einschalig', wandbaustoff: 'Hohlblock', dicke_cm: 30, gedaemmt: 'nein' }).map(([eigenschaft, w]) => bef({ objekt: 'angabe', art: 'anlegen', objektId: randomUUID(), werte: { ...z, gebaeude: g, eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand: 'bestand', beleg } })));
    // womit geheizt wird: je Beleg die Annahme „Fernwärme“ mit ihrem Gewicht
    const fernwaerme = async () => (await db.query("select b.quelle, a.gewicht::float8 as gewicht from o_angabe a join o_beleg b on b.id = a.beleg where a.gebaeude = $1 and a.eigenschaft = 'heizung' and a.wort = 'fernwaerme' and not a.geloescht order by a.id", [g])).rows as { quelle: string; gewicht: number }[];
    const umgebung = async () => (await db.query('select umgebung, _stand from o_projekt where id = $1', [p])).rows[0] as { umgebung: string | null; _stand: Record<string, { herkunft?: string }> };
    const vorher = await fernwaerme();
    assert.equal(vorher.length, 1); assert.match(vorher[0]!.quelle, /^IWU/); assert.ok(vorher[0]!.gewicht < 0.1);
    // ohne Katalog gibt es keine Umgebung – und nichts wird geschrieben
    assert.deepEqual(await umgebungHolen(db, register, leitung, p), { geholt: false, katalog: false });
    assert.equal((await umgebung()).umgebung ?? '', '');
    // der Katalog: ganz Deutschland und die Zelle – 40 Ein- und Zweifamilienhäuser der 1960er, 30 davon an der Fernwärme (erfundene Zahlen)
    await katalog('zensus', [{ code: 'DE', n: 1000, z: '300:667 310:167 320:166' }, { code: 'N3148E4111', n: 40, z: '300:10 307:30' }]);
    assert.deepEqual(await umgebungHolen(db, register, leitung, p), { geholt: true });
    const u = await umgebung();
    assert.deepEqual([umgebungLesen(u.umgebung)!.zelle, umgebungLesen(u.umgebung)!.fuer, umgebungLesen(u.umgebung)!.z, u._stand.umgebung?.herkunft], ['N3148E4111', '51.4068778,6.9908713', '300:10 307:30', 'zensus']);
    // die Annahme folgt der Umgebung; die bisherige steht daneben und zählt nicht mehr (ihr Beleg ist ein anderer)
    const nachher = await fernwaerme();
    assert.equal(nachher.length, 2);
    const neu = nachher.find((x) => /^Zensus 2022, Gitterzelle N 3148, E 4111: Energieträger der Heizung von 40 Ein- und Zweifamilienhäusern der Baujahre 1960 bis 1969/.test(x.quelle))!;
    assert.ok(Math.abs(neu.gewicht - 0.75) < 1e-9);
    // noch einmal gefragt: Zur selben Stelle steht der Auszug schon da
    assert.deepEqual(await umgebungHolen(db, register, leitung, p), { geholt: false });
    // ein neuer Stand des Katalogs: Die Auszüge werden aus ihrer Zelle neu gelesen, die Annahme folgt
    await katalog('zensus', [{ code: 'DE', n: 1000, z: '300:667 310:167 320:166' }, { code: 'N3148E4111', n: 40, z: '300:20 307:20' }]);
    assert.equal(await umgebungenAuffrischen(db, register), 1); assert.equal(await umgebungenAuffrischen(db, register), 0);
    assert.ok((await fernwaerme()).some((x) => Math.abs(x.gewicht - 0.5) < 1e-9));
    // wer das Projekt nicht sehen darf, bekommt nichts
    await assert.rejects(umgebungHolen(db, register, leitung, randomUUID()), /gibt es nicht/);
  } finally { await weg(); }
});

test('Gebäudewissen: der Server führt Bauteile, Aufbauten und Schichten des Gebäudemodells nach – einmal je Vorgang, mit dem fertigen Stand; von Hand Geändertes bleibt; die Kopie einer Version nimmt alles mit', async () => {
  const { db, weg } = await frischeDb();
  try {
    const { leitung, bau } = await leute(db);
    // Kataloge in der Art der echten (wie die Updates sie einspielen), mit erfundenen Preisen
    const vorlagen = { wdvs: vorlageWdvs, rueckbauFassade: vorlageRueckbau, fenstertausch: vorlageFenster, fensterausbau: vorlageFensterausbau };
    const katalog = async (name: string, eintraege: Werte[]) => { for (const [i, w] of eintraege.entries()) await db.query("insert into kern_nachschlag (name, schluessel, reihe, pfad, werte, such) values ($1, $2, $3, '{}', $4, to_tsvector(''))", [name, String(w.code), i, JSON.stringify(w)]); };
    const positionen = positionsnummern(vorlagen).map((code, i): Werte => ({ code, kurz: `Position ${code}`, grundtext: /^WDVS/.test(code) ? 'Dämmplatten aus EPS WLS 032' : code === DACH_AUSSEN.daemmung ? 'Aufsparrendämmung aus PIR, WLS 023' : '', einheit: 'm2', ep_von: 8 + i, ep_mittel: 10 + i, ep_bis: 13 + i, stunden: 0.2, genauigkeit: 'A' }));
    await katalog('bauteilvorlage', [{ code: VORLAGE_WDVS, aufbau: JSON.stringify(vorlageWdvs) }, { code: VORLAGE_RUECKBAU, aufbau: JSON.stringify(vorlageRueckbau) },
      { code: VORLAGE_FENSTER, aufbau: JSON.stringify(vorlageFenster) }, { code: VORLAGE_FENSTERAUSBAU, aufbau: JSON.stringify(vorlageFensterausbau) }]);
    await katalog('haeufigkeit', HAEUFIG);
    await katalog('bestandsaufbau', [...Object.entries(reich).map(([bauart, v], i) => ({ code: `B${i}`, bauteil: 'Außenwand', bauart, aufbau: JSON.stringify(v) })),
      ...Object.entries(fensterReich).map(([bauart, v], i) => ({ code: `F${i}`, bauteil: 'Fenster', bauart, aufbau: JSON.stringify(v) }))]);
    await katalog('position', positionen);
    const stoffe: Record<string, Werte> = { vz: stoff('Vollziegel', 0.81), hb: stoff('Hohlblock', 0.5), ks: stoff('Kalksand-Lochstein', 0.56), verblender: stoff('Verblender', 0.96), ...RECHENWERTE }, stoffId: Record<string, string> = {};
    for (const [kennung, w] of Object.entries(stoffe)) { stoffId[kennung] = randomUUID(); await tun(db, leitung, { objekt: 'baustoff', art: 'anlegen', objektId: stoffId[kennung], werte: { ...w, kennung } }); }
    const kg: Record<string, string> = {};
    for (const n of ['330', '334', '335', '353', '361', '363', '392', '394', '420']) { kg[n] = randomUUID(); await tun(db, leitung, { objekt: 'kostengruppe', art: 'anlegen', objektId: kg[n], werte: { nummer: n, name: 'KG ' + n } }); }

    const [p, v, g, beleg] = Array.from({ length: 4 }, () => randomUUID()) as [string, string, string, string];
    await tun(db, leitung, { objekt: 'projekt', art: 'anlegen', objektId: p, werte: { name: 'Haus G' } });
    await tun(db, leitung, { objekt: 'version', art: 'anlegen', objektId: v, werte: { projekt: p, bereich: 'gebaeudemodell', name: 'Bestand' } });
    const z = { projekt: p, version: v };
    await tun(db, leitung, { objekt: 'gebaeude', art: 'anlegen', objektId: g, werte: { ...z, name: 'Wohnhaus', nutzung: 'efh', wohnflaeche: 180, geschosszahl: 2, dach_oben: 'ausgebaut', dachform: 'sattel', keller: 'gemauert' } });
    type Z = Record<string, unknown> & { id: string; kennung: string };
    const gefuehrt = async (ver = v) => {
      const lies = async (t: string, wo: string) => (await db.query(`select * from ${t} where version = $1 and not geloescht and ${wo} order by kennung, id`, [ver])).rows as Z[];
      const aufbauten = await lies('o_aufbau', "kennung like 'gw:%'");
      return { bauteile: await lies('o_bauteil', "kennung like 'gw:%'"), leistungen: await lies('o_leistung', "kennung like 'gw:%'"), aufbauten, schichten: (await db.query('select * from o_aufbau_schicht where aufbau = any($1) and not geloescht order by aufbau, reihe', [aufbauten.map((x) => x.id)])).rows as Z[] };
    };
    const woher = (zeile: Z, feld: string) => (zeile._stand as Record<string, { herkunft?: string }>)[feld]?.herkunft;
    await tun(db, leitung, { objekt: 'beleg', art: 'anlegen', objektId: beleg, werte: { projekt: p, quelle: 'Test', methode: 'plan', stufe: 'B' } });
    const aussage = (eigenschaft: string, wert: string | number, zustand = 'bestand', mehr: Werte = {}): Partial<Befehl> => ({ objekt: 'angabe', art: 'anlegen', objektId: randomUUID(),
      werte: { ...z, gebaeude: g, eigenschaft, ...(typeof wert === 'number' ? { zahl: wert } : { wort: wert }), zustand, beleg, ...mehr } });
    assert.deepEqual((await gefuehrt()).bauteile, []);   // ohne Angaben zum Gebäude wird nichts geführt

    // 1) ein Vorgang mit acht Befehlen: Baujahr und was am Bestand feststeht – die Bauteile entstehen einmal, am Ende, aus dem fertigen Stand
    await vorgangAusfuehren(db, register, leitung, [aussage('baujahr', '1958–1968'),
      aussage('bauart', 'einschalig'), aussage('wandbaustoff', 'Hohlblock'), aussage('dicke_cm', 30), aussage('gedaemmt', 'nein'), aussage('drempel_m', 1), aussage('dach_gedaemmt', 'nein'), aussage('dachneigung', 35)].map(bef));
    let m = await gefuehrt();
    // die Fenster je Wand mit ihrem Aufbau: Verglasung und Rahmen sind offen – gezeigt wird der wahrscheinlichste, mit seinen Möglichkeiten
    const fensterHeute = m.bauteile.filter((b) => /^gw:fenster\..+:bestand$/.test(b.kennung));
    assert.ok(fensterHeute.length === 3 && fensterHeute.every((b) => b.art === 'fenster' && b.lage === 'aussen' && Number(b.menge) > 0 && b.aufbau === m.aufbauten.find((a) => a.kennung === 'gw:fenster:bestand')!.id));
    assert.match(String(m.aufbauten.find((a) => a.kennung === 'gw:fenster:bestand')!.moeglich), /"u":\[1\.6,/);
    const waende = m.bauteile.filter((b) => /^gw:wand\..+:bestand$/.test(b.kennung));
    assert.equal(waende.length, 3);                                                    // zwei Geschosse und das Dachgeschoss
    assert.deepEqual(m.bauteile.map((b) => b.kennung).filter((k) => ![...waende, ...fensterHeute].some((w) => w.kennung === k)), ['gw:dach:bestand', 'gw:decke.-1:bestand', 'gw:decke.0:bestand', 'gw:decke.1:bestand', 'gw:heizung:bestand']);   // über Keller, Erd- und Obergeschoss je eine Decke
    assert.ok(m.bauteile.every((b) => b.zustand === 'bestand' && b.gebaeude === g && Number(b.menge) > 0));
    assert.deepEqual(m.aufbauten.map((a) => [a.kennung, a.name, a.gebaeude]), [['gw:dach:bestand', 'Dach im Bestand: Luft, ungedämmt', g], ['gw:fenster:bestand', 'Fenster im Bestand: Holzfenster', g], ['gw:heizung:bestand', 'Heizung im Bestand: Gaskessel (Zentralheizung)', g], ['gw:wand:bestand', 'Außenwand im Bestand: Hohlblock 30 cm', g]]);
    // die Heizung: Technik als eigene Bauteilart, angenommen – mit ihren Möglichkeiten
    const heizung = m.bauteile.find((b) => b.kennung === 'gw:heizung:bestand')!; assert.deepEqual([heizung.art, heizung.einheit, Number(heizung.menge), heizung.kostengruppe], ['heizung', 'stk', 1, kg['420']]);
    assert.match(String(m.aufbauten.find((a) => a.kennung === 'gw:heizung:bestand')!.moeglich), /Ölkessel \(Zentralheizung\)/);
    const wandHeute = m.aufbauten.find((a) => a.kennung === 'gw:wand:bestand')!;
    assert.ok(waende.every((b) => b.aufbau === wandHeute.id && b.kostengruppe === kg['330']));   // die Kostengruppe im Bestand folgt Art und Lage (Regel des Gebäudemodells)
    assert.deepEqual(m.schichten.filter((x) => x.aufbau === wandHeute.id).map((x) => [x.kennung, Number(x.dicke), x.baustoff, x.teile || null]), [['aussenputz', 2, stoffId[KALKZEMENT], null], ['trag', 30, stoffId.hb, null], ['innenputz', 1.5, stoffId[BAUSTOFF.innenputz], null]]);
    // im Protokoll: jede Zeile einmal angelegt, nichts gelöscht – die Regel schlug achtmal an und lief einmal. Dazu je einmal der Beleg des Aufbaus: an den
    // drei Wänden, den Fenstern darin, der Heizung und an ihren Bezeichnungen, und der Beleg der Fläche (Flächenschätzverfahren) an Wänden, Fenstern, Decken und Dach
    // (ein Befehl trägt einen Beleg) – und seit 27.12.2026 der Beleg des Aufbaus an jeder seiner Schichten
    const befehle = async (objekt: string, ver = v) => Object.fromEntries((await db.query(`select b.art, count(*)::int n from kern_befehl b join o_${objekt} o on o.id = b.objekt_id where b.objekt = $1 and b.herkunft = 'gebaeudewissen' and o.version = $2 group by b.art`, [objekt, ver])).rows.map((r) => [r.art, r.n]));
    assert.deepEqual([await befehle('bauteil'), await befehle('aufbau'), await befehle('aufbau_schicht')], [{ anlegen: 11, aendern: 18 }, { anlegen: 4, aendern: 4 }, { anlegen: 8, aendern: 8 }]);
    // geführt ist jedes Feld, das der Generator geschrieben hat – auch ein leeres; die Kostengruppe im Bestand führt er nicht
    const dach = m.bauteile.find((b) => b.kennung === 'gw:dach:bestand')!;
    assert.deepEqual([dach.aufbau, woher(dach, 'aufbau'), woher(dach, 'menge'), woher(dach, 'kennung'), woher(dach, 'kostengruppe')], [m.aufbauten.find((a) => a.kennung === 'gw:dach:bestand')!.id, 'gebaeudewissen', 'gebaeudewissen', 'gebaeudewissen', undefined]);

    // die Annahmen aus den Bibliotheken stehen als Aussagen am Gebäude, jede Gruppe mit dem Beleg ihrer Bibliothek (Entscheidung 38): die Häufigkeiten
    // der Bauzeit (Außenwand, Dach) und was der Katalog für die Bauzeit kennt. Drempelhöhe und Neigung hat jemand gesagt – dazu folgt keine Annahme.
    const annahmen = async (ver = v) => (await db.query(`select a.id, a.eigenschaft, a.gewicht, a.traeger, a.beleg, b.kennung, b.stufe, b.methode, b.quelle from o_angabe a join o_beleg b on b.id = a.beleg
      where a.version = $1 and not a.geloescht and b.kennung like 'bibliothek:%' order by a.id`, [ver])).rows as { id: string; eigenschaft: string; gewicht: number | null; traeger: string | null; beleg: string; kennung: string; stufe: string; methode: string; quelle: string }[];
    const an1 = await annahmen();
    assert.deepEqual([...new Set(an1.map((x) => `${x.stufe} ${x.methode}`))].sort(), ['C statistik', 'D annahme']);
    assert.ok(an1.length > 10 && an1.every((x) => x.traeger === null) && !an1.some((x) => x.eigenschaft === 'drempel_m' || x.eigenschaft === 'dachneigung'));
    assert.ok(Math.abs(an1.filter((x) => x.eigenschaft === 'bauart').reduce((summe, x) => summe + Number(x.gewicht), 0) - 1) < 1e-9);
    assert.ok(an1.some((x) => x.eigenschaft === 'dach_gedaemmt') && an1.some((x) => x.stufe === 'D' && /Bestandsaufbauten/.test(x.quelle)));
    assert.equal(new Set(an1.map((x) => x.beleg)).size, new Set(an1.map((x) => x.kennung)).size);   // je Bibliothek und Inhalt ein Beleg

    // die Prüffälle über alle Häuser (27.12.2026): was hier festgestellt ist, gegen die Annahmen – nur Projekte, die die Person sehen darf
    const { pruefungUeberAlle } = await import('../src/server/gebaeudewissen');
    const ueberAlle = await pruefungUeberAlle(db, leitung), fall = (e: string) => ueberAlle.je.find((x) => x.eigenschaft === e);
    assert.deepEqual([ueberAlle.haeuser, fall('bauart')?.haeuser, fall('bauart')?.treffer?.urteil, fall('dach_gedaemmt')?.faelle], [1, 1, 'wenige', 1]);
    assert.ok(fall('bauart')!.treffer!.erwartet > 0.3 && fall('bauart')!.treffer!.erwartet < 1 && !fall('baujahr'), 'das Baujahr war nie angenommen');
    assert.deepEqual(await pruefungUeberAlle(db, bau), { haeuser: 0, je: [] }, 'wer in keinem Projekt mitarbeitet, sieht keine Zahlen');

    // 2) das Ziel: 16 cm auf die Wand, das Dach von außen – je Wand eine Zeile für das Neue (KG 335), Gerüst, Fensterbänke, Dach mit Fang
    const zielWand = aussage('daemmung_cm', 16, 'ziel'), zielDach = aussage('dach_verfahren', 'aussen', 'ziel');
    await tun(db, leitung, zielWand); await tun(db, leitung, zielDach);
    m = await gefuehrt();
    const nach = (rx: RegExp) => m.bauteile.filter((b) => rx.test(b.kennung));
    // das geplante Bauteil ist der körperliche Teil; die Kostengruppe 335 steht an der Leistung „herstellen“ (Plan-Dokument, Punkt 21)
    assert.deepEqual(nach(/^gw:wand\..+:ziel$/).map((b) => b.zustand ?? ''), ['', '', '']);
    const herstellen = () => m.leistungen.filter((l) => l.art === 'herstellen');
    assert.deepEqual(herstellen().filter((l) => /^gw:wand\./.test(String(l.kennung))).map((l) => [l.kostengruppe, m.bauteile.find((b) => b.id === l.bauteil)?.kennung === String(l.kennung).replace(':herstellen', ':ziel'), Number(l.menge) > 0]), [[kg['335'], true, true], [kg['335'], true, true], [kg['335'], true, true]]);
    assert.deepEqual(herstellen().find((l) => l.kennung === 'gw:dach:herstellen')?.kostengruppe, kg['363']);
    // Gerüst, Fensterbänke und Dachfang stehen als Leistungen (Plan-Dokument, Punkt 9): Kostengruppe an der Leistung, ihre Position als Aufbau,
    // der Dachfang mit dem Dach als Bauteil, aus dem seine Menge kommt – keine Bauteile mehr
    assert.deepEqual(['gw:geruest', 'gw:fensterbank', 'gw:dach:fang'].map((k) => m.leistungen.find((l) => l.kennung === k)?.kostengruppe), [kg['392'], kg['334'], kg['392']]);
    assert.deepEqual(m.leistungen.filter((l) => l.art !== 'herstellen').map((l) => [l.kennung, l.art, m.aufbauten.find((a) => a.id === l.aufbau)?.kennung, m.bauteile.find((b) => b.id === l.bauteil)?.kennung ?? null, woher(l, 'menge')]),
      [['gw:dach:fang', 'geruest', 'gw:dach:fang', 'gw:dach:bestand', 'gebaeudewissen'], ['gw:dach:rueckbau', 'rueckbau', 'gw:dach:rueckbau', 'gw:dach:bestand', 'gebaeudewissen'], ['gw:fensterbank', 'anschluss', 'gw:fensterbank', null, 'gebaeudewissen'], ['gw:geruest', 'geruest', 'gw:geruest', null, 'gebaeudewissen'], ['gw:leibung', 'anschluss', 'gw:leibung', null, 'gebaeudewissen']]);
    assert.ok(!m.bauteile.some((b) => /^gw:(geruest|fensterbank|dach:fang)$/.test(String(b.kennung))));
    assert.deepEqual(m.leistungen.filter((l) => l.art !== 'herstellen').map((l) => l.teil), ['dach', 'dach', 'aussenwand', 'aussenwand', 'aussenwand']);   // an welchem Teil der Hülle – danach findet sie den Bereich einer Maßnahme
    // „wird ersetzt durch“ (Plan-Dokument): das geplante Bauteil steht neben dem Bestand, verbunden für den geplanten Zustand – mit dem Beleg
    // der Aussage, aus der die Änderung folgt (Entscheidung 23.12.2026)
    const ersetzt = async () => (await db.query("select von, nach, zustand, beleg from o_beziehung where version = $1 and art = 'ersetzt' and not geloescht", [v])).rows as Z[];
    const kennungVon = (id: unknown) => m.bauteile.find((b) => b.id === id)?.kennung;
    assert.deepEqual((await ersetzt()).map((e) => [kennungVon(e.von), kennungVon(e.nach), e.zustand, e.beleg]).sort(), [...nach(/^gw:wand\..+:ziel$/).map((b) => [String(b.kennung).replace(/:ziel$/, ':bestand'), b.kennung, 'ziel', beleg]), ['gw:dach:bestand', 'gw:dach:ziel', 'ziel', beleg]].sort());
    assert.deepEqual(m.aufbauten.map((a) => a.kennung), ['gw:dach:bestand', 'gw:dach:fang', 'gw:dach:rueckbau', 'gw:dach:ziel', 'gw:fenster:bestand', 'gw:fensterbank', 'gw:geruest', 'gw:heizung:bestand', 'gw:leibung', 'gw:wand:bestand', 'gw:wand:ziel']);
    const zielAufbau = () => m.aufbauten.find((a) => a.kennung === 'gw:wand:ziel')!, daemmung = () => m.schichten.find((x) => x.aufbau === zielAufbau().id && x.kennung === 'wdvs:Dämmung')!;
    assert.deepEqual([Number(daemmung().dicke), daemmung().teile], [16, '[["WDVS16",1]]']);
    // die Kostenberechnung rechnet auf diesen Bauteilen dasselbe wie das Gebäudewissen (Menge × Preis des Aufbaus aus der Positionsdatenbank)
    const E = (zeilen: Z[]) => zeilen.map((x) => ({ id: x.id, werte: x as Werte }));
    // … mit derselben Umrechnung der Katalogpreise auf heute und die Region (hier: 25 % über dem Katalog)
    const heute = () => 1.25;
    // Bauteile und Leistungen: Beide tragen Menge und Aufbau mit Positionen (Leistungen in der Gestalt eines Bauteils, wie Kosten und Ausschreibung sie lesen)
    const kostenImModell = () => modellZeilen(postenAus(E(m.bauteile), E(m.leistungen)), Object.fromEntries(E(m.aufbauten).map((a) => [a.id, a])), E(m.schichten), Object.fromEntries(Object.entries(kg).map(([nummer, id]) => [id, { id, werte: { nummer } }])),
      Object.fromEntries(positionen.map((w) => [String(w.code), w])), heute).reduce((summe, x) => summe + x.menge * (x.ep ?? 0), 0);
    const gerechnet = async (ver = v) => {
      const zeilen = (await db.query('select * from o_angabe where version = $1 and not geloescht', [ver])).rows.map((r) => ({ id: r.id as string, werte: r as Werte }));
      const belege = belegeAusZeilen((await db.query('select * from o_beleg where projekt = $1 and not geloescht', [p])).rows.map((r) => ({ id: r.id as string, werte: r as Werte })));
      const gw = (await db.query('select * from o_gebaeude where version = $1', [ver])).rows[0] as Werte;
      const k = katalogAus({ positionen: positionenAus(positionen, heute), vorlagen, bestand: { wand: reich, fenster: fensterReich }, haeufigkeiten: HK, baustoffe: stoffe as never }, bauzeit('1958–1968'))!;
      // gerechnet wird mit dem, was gespeichert ist – auch die Annahmen aus den Bibliotheken stehen als Aussagen am Gebäude (der Server hat sie nachgeführt)
      const haus = hausAus(gw, String(gw.id), zeilen.filter((z) => z.werte.gebaeude === gw.id && !z.werte.traeger), belege, k.bestand, HK)!;
      assert.deepEqual(haus.fehlend, []);
      return durchstich(haus.elemente, haus.aussagen, k, {}, 'kosten', VARIANTEN).wahrscheinlichste!.kosten.mittel;
    };
    const soll = await gerechnet();
    assert.ok(soll > 10000 && Math.abs(kostenImModell() - soll) < soll * 2e-3, `${kostenImModell()} im Modell, ${soll} gerechnet`);

    // 3) jemand ändert an einer geführten Zeile die Menge von Hand; danach wird es 18 statt 16 cm: Die Schicht folgt, die Menge von Hand bleibt, keine Zeile entsteht neu
    const vonHand = nach(/^gw:wand\..+:ziel$/)[0]!, idsVorher = m.bauteile.map((b) => b.id).sort();
    // was das Programm führt, lässt sich nicht mehr von Hand überschreiben (Punkt 40, Sperre 27.12.2026) – was früher so eingetragen wurde, bleibt
    await assert.rejects(tun(db, leitung, { objekt: 'bauteil', art: 'aendern', objektId: vonHand.id, werte: { menge: 77 } }), /rechnet das Bauportal hier selbst/);
    await wieFrueher(db, leitung, [{ objekt: 'bauteil', art: 'aendern', objektId: vonHand.id, werte: { menge: 77 } }]);
    await tun(db, leitung, { objekt: 'angabe', art: 'aendern', objektId: zielWand.objektId!, werte: { zahl: 18 } });
    m = await gefuehrt();
    assert.deepEqual([Number(daemmung().dicke), daemmung().teile], [18, '[["WDVS18",1]]']);
    assert.deepEqual(m.bauteile.map((b) => b.id).sort(), idsVorher);
    const hand = () => m.bauteile.find((b) => b.kennung === vonHand.kennung)!;
    assert.deepEqual([Number(hand().menge), woher(hand(), 'menge'), woher(hand(), 'name')], [77, undefined, 'gebaeudewissen']);

    // andere Bauzeit: Ihre Annahmen kommen daneben, die bisherigen bleiben stehen und zählen nicht mehr – nichts wird gelöscht.
    // Zurück zur ersten Bauzeit gelten die alten wieder, und nichts entsteht neu; das Modell steht wie vorher.
    assert.equal((await annahmen()).length, an1.length);                                // das Ziel und die Hand-Änderung haben an den Annahmen nichts geändert
    const baujahrId = (await db.query("select id from o_angabe where version = $1 and eigenschaft = 'baujahr' and not geloescht", [v])).rows[0].id as string;
    const stand = async () => JSON.stringify([(await gefuehrt()).bauteile.map((b) => [b.kennung, Number(b.menge), b.aufbau]), (await gefuehrt()).schichten.map((x) => [x.kennung, Number(x.dicke)])]);
    const vorDemWechsel = await stand();
    await tun(db, leitung, { objekt: 'angabe', art: 'aendern', objektId: baujahrId, werte: { wort: '1979–1983' } });
    const an2 = await annahmen();
    assert.ok(an2.length > an1.length && an1.every((x) => an2.some((y) => y.id === x.id)));
    assert.ok(new Set(an2.map((x) => x.kennung)).size > new Set(an1.map((x) => x.kennung)).size);
    await tun(db, leitung, { objekt: 'angabe', art: 'aendern', objektId: baujahrId, werte: { wort: '1958–1968' } });
    assert.deepEqual((await annahmen()).map((x) => x.id), an2.map((x) => x.id));
    assert.equal(await stand(), vorDemWechsel);
    m = await gefuehrt();

    // 4) Kopie der Version: Alles Geführte wandert mit (auch die Menge von Hand), zeigt auf das Gebäude der Kopie und wird dort nicht noch einmal angelegt
    const v2 = randomUUID();
    await versionKopieren(db, register, leitung, { vorgang: randomUUID(), quelle: v, projekt: p, name: 'Variante', versionId: v2 });
    const g2 = (await db.query('select id from o_gebaeude where version = $1', [v2])).rows[0].id as string;
    const kopie = await gefuehrt(v2);
    assert.deepEqual([kopie.bauteile.map((b) => b.kennung), kopie.aufbauten.map((a) => a.kennung), kopie.schichten.length], [m.bauteile.map((b) => b.kennung), m.aufbauten.map((a) => a.kennung), m.schichten.length]);
    assert.ok(g2 !== g && kopie.bauteile.every((b) => b.gebaeude === g2) && kopie.aufbauten.every((a) => a.gebaeude === g2));
    // auch die Geschosse – jedes einmal, und die Bauteile der Kopie stehen in denen der Kopie
    { const gs = async (ver: string) => (await db.query('select id, kennung, gebaeude from o_geschoss where version = $1 and not geloescht order by ebene', [ver])).rows as Z[], a = await gs(v), b = await gs(v2);
      assert.deepEqual(b.map((x) => [x.kennung, x.gebaeude]), a.map((x) => [x.kennung, g2])); assert.equal(b.length, 4);
      const ort = (l: Z[], teile: Z[]) => teile.map((t) => l.find((x) => x.id === t.geschoss)?.kennung ?? null); assert.deepEqual(ort(b, kopie.bauteile), ort(a, m.bauteile)); }
    const hand2 = kopie.bauteile.find((b) => b.kennung === vonHand.kennung)!;
    assert.deepEqual([Number(hand2.menge), woher(hand2, 'menge'), woher(hand2, 'name')], [77, undefined, 'gebaeudewissen']);
    // die Kopie legt die Zeilen an (ohne Herkunft) und setzt ihre Herkunft je Zeile mit einer Änderung, dazu eine je Beleg (am Aufbau, an seinen Schichten und an den Wänden,
    // die ihn haben) – der Generator selbst hatte danach nichts zu tun
    const aenderungen = (zeilen: Z[]) => zeilen.reduce((n, z) => n + 1 + new Set(Object.values(z._stand as Record<string, { beleg?: string }>).flatMap((x) => x.beleg ?? [])).size, 0);
    assert.deepEqual([await befehle('bauteil', v2), await befehle('aufbau', v2), await befehle('aufbau_schicht', v2)], [{ aendern: aenderungen(kopie.bauteile) }, { aendern: aenderungen(kopie.aufbauten) }, { aendern: aenderungen(kopie.schichten) }]);
    assert.deepEqual([aenderungen(kopie.bauteile), aenderungen(kopie.aufbauten)], [kopie.bauteile.length + 25, kopie.aufbauten.length + 6]);
    // auch die Annahmen sind mitgewandert – mit denselben Belegen (die gehören zum Projekt, nicht zur Version); in der Kopie entsteht keine neu
    const kopiert = await annahmen(v2);
    assert.deepEqual([kopiert.length, [...new Set(kopiert.map((x) => x.beleg))].sort()], [an2.length, [...new Set(an2.map((x) => x.beleg))].sort()]);
    // in der Kopie weiterplanen: 20 cm dort, 18 cm bleiben im Original
    const zielWand2 = (await db.query("select id from o_angabe where version = $1 and eigenschaft = 'daemmung_cm' and zustand = 'ziel'", [v2])).rows[0].id as string;
    await tun(db, leitung, { objekt: 'angabe', art: 'aendern', objektId: zielWand2, werte: { zahl: 20 } });
    const dicke = async (ver: string) => { const x = await gefuehrt(ver), a = x.aufbauten.find((y) => y.kennung === 'gw:wand:ziel')!; return Number(x.schichten.find((y) => y.aufbau === a.id && y.kennung === 'wdvs:Dämmung')!.dicke); };
    assert.deepEqual([await dicke(v), await dicke(v2)], [18, 20]);
    assert.equal((await annahmen(v2)).length, an2.length);

    // 5) lässt sich das Gebäude gerade nicht rechnen (die Größe fehlt), bleibt stehen, was da ist – bis es wieder geht
    await tun(db, leitung, { objekt: 'gebaeude', art: 'aendern', objektId: g, werte: { wohnflaeche: null } });
    assert.deepEqual((await gefuehrt()).bauteile.map((b) => b.id).sort(), idsVorher);
    await tun(db, leitung, { objekt: 'gebaeude', art: 'aendern', objektId: g, werte: { wohnflaeche: 240 } });
    m = await gefuehrt();
    assert.ok(Number(m.bauteile.find((b) => b.kennung === 'gw:dach:bestand')!.menge) > Number(dach.menge));   // größeres Haus, größeres Dach
    assert.equal(Number(hand().menge), 77);

    // 5a) die Geschosse (24.12.2026; Konzept: „Gebäude besteht aus Geschossen, ein Geschoss enthält Räume und Bauteile“): aus den Angaben geführt, jedes
    //     geführte Bauteil steht in seinem. Ein eigenes derselben Ebene (Plan, Hand) löst das geführte ab; was zu ihm niemand sagt, ergänzt die Schätzung.
    { type G = Z & { ebene: unknown }; const gsJetzt = async () => (await db.query('select * from o_geschoss where version = $1 and not geloescht order by ebene, id', [v])).rows as G[];
      let gs = await gsJetzt();
      assert.deepEqual(gs.map((x) => [Number(x.ebene), x.name, x.kennung, x.zustand, x.gebaeude]), [[-1, 'Keller', 'gw:geschoss:-1', 'bestand', g], [0, 'Erdgeschoss', 'gw:geschoss:0', 'bestand', g], [1, '1. Obergeschoss', 'gw:geschoss:1', 'bestand', g], [2, 'Dachgeschoss', 'gw:geschoss:2', 'bestand', g]]);
      assert.ok(gs.every((x) => Number(x.hoehe) > 2 && Number(x.flaeche) > 50) && Number(gs[3]!.flaeche) < Number(gs[2]!.flaeche));
      const in_ = (k: string) => gs.find((x) => x.id === m.bauteile.find((b) => b.kennung === k)?.geschoss)?.name ?? null;
      assert.deepEqual([...new Set(m.bauteile.map((b) => String(b.kennung).replace(/:(bestand|ziel)$/, '')))].map((k) => [k, in_(`${k}:bestand`)]).sort(), [['gw:dach', null], ['gw:decke.-1', 'Keller'], ['gw:decke.0', 'Erdgeschoss'], ['gw:decke.1', '1. Obergeschoss'], ['gw:fenster.geschoss:0', 'Erdgeschoss'], ['gw:fenster.geschoss:1', '1. Obergeschoss'], ['gw:fenster.geschoss:2', 'Dachgeschoss'], ['gw:heizung', null],
        ['gw:wand.geschoss:0', 'Erdgeschoss'], ['gw:wand.geschoss:1', '1. Obergeschoss'], ['gw:wand.geschoss:2', 'Dachgeschoss']]);
      // ein Raum hängt am geführten Obergeschoss, das Erdgeschoss kommt aus einem Plan
      const raum = randomUUID(), eg = randomUUID(), og = gs[2]!.id, idEg = gs[1]!.id;
      await tun(db, leitung, { objekt: 'raum', art: 'anlegen', objektId: raum, werte: { ...z, geschoss: og, name: 'Schlafen' } });
      await tun(db, leitung, { objekt: 'geschoss', art: 'anlegen', objektId: eg, herkunft: 'ifc', beleg, werte: { ...z, name: 'EG', ebene: 0, hoehe: 3.1, gebaeude: g } });
      gs = await gsJetzt(); m = await gefuehrt();
      const neu = gs.find((x) => x.id === eg)!;
      assert.deepEqual([gs.some((x) => x.id === idEg), gs.length, Number(neu.hoehe), woher(neu, 'hoehe'), Number(neu.flaeche) > 50, woher(neu, 'flaeche'), m.bauteile.find((b) => b.kennung === 'gw:wand.geschoss:0:bestand')?.geschoss], [false, 4, 3.1, 'aussage', true, 'gebaeudewissen', eg]);
      // zählt es nicht mehr zum Haus, geht, was die Schätzung ergänzt hat (28.12.2026: es blieb stehen); was jemand gesagt hat, bleibt
      const egAls = async (name: string, ebene: number) => { await tun(db, leitung, { objekt: 'geschoss', art: 'aendern', objektId: eg, werte: { name, ebene } }); const x = (await gsJetzt()).find((y) => y.id === eg)!; return [Number(x.hoehe), x.flaeche == null]; };
      assert.deepEqual(await egAls('Technik', 9), [3.1, true]); assert.deepEqual(await egAls('EG', 0), [3.1, false]);
      // nur ein Geschoss: Das Obergeschoss folgt nicht mehr aus den Angaben – es bleibt, solange der Raum daran hängt
      await tun(db, leitung, { objekt: 'gebaeude', art: 'aendern', objektId: g, werte: { geschosszahl: 1 } });
      gs = await gsJetzt(); assert.deepEqual(gs.map((x) => [x.name, x.id === og]), [['Keller', false], ['EG', false], ['Dachgeschoss', true]], 'dieselbe Ebene, jetzt das Dachgeschoss');
      await tun(db, leitung, { objekt: 'gebaeude', art: 'aendern', objektId: g, werte: { dach_oben: 'kalt' } });
      gs = await gsJetzt(); assert.ok(gs.some((x) => x.id === og), 'am Geschoss hängt ein Raum: es bleibt');
      // … das Dach gibt es auch über dem kalten Dachraum und als Flachdach – gerechnet wird damit nicht, es steht ohne Aufbau da
      const dachJetzt = async () => { m = await gefuehrt(); return m.bauteile.filter((b) => b.art === 'dach').map((b) => [b.kennung, b.name, b.zustand, b.aufbau, Number(b.menge) > 60]); };
      assert.deepEqual(await dachJetzt(), [['gw:dach:bestand', 'Dach', 'bestand', null, true]]); assert.ok(m.bauteile.some((b) => b.kennung === 'gw:decke_oben:bestand'));
      await tun(db, leitung, { objekt: 'gebaeude', art: 'aendern', objektId: g, werte: { dach_oben: 'nichts', dachform: 'flach' } });
      assert.deepEqual(await dachJetzt(), [['gw:dach:bestand', 'Flachdach', 'bestand', null, true]]);
      await tun(db, leitung, { objekt: 'gebaeude', art: 'aendern', objektId: g, werte: { dachform: 'sattel' } });
      // wer nur den Raum löscht (Löschassistent, „nur dieser“), lässt seine Beziehung zum Geschoss stehen: Sie hält es nicht fest
      await tun(db, leitung, { objekt: 'beziehung', art: 'anlegen', objektId: randomUUID(), werte: { ...z, von: raum, von_art: 'raum', art: 'gehoert_zu', nach: og, nach_art: 'geschoss', zustand: 'bestand', beleg } });
      await tun(db, leitung, { objekt: 'raum', art: 'loeschen', objektId: raum });
      assert.deepEqual((await gsJetzt()).map((x) => x.name), ['Keller', 'EG'], 'ohne den Raum geht auch das Geschoss');
      await tun(db, leitung, { objekt: 'gebaeude', art: 'aendern', objektId: g, werte: { geschosszahl: 2, dach_oben: 'ausgebaut' } });
      await tun(db, leitung, { objekt: 'geschoss', art: 'loeschen', objektId: eg });
      gs = await gsJetzt(); m = await gefuehrt();
      assert.deepEqual(gs.map((x) => x.kennung), ['gw:geschoss:-1', 'gw:geschoss:0', 'gw:geschoss:1', 'gw:geschoss:2'], 'geht das eigene, steht das geführte wieder da'); }

    // 5b) ein Plan bringt die Außenwand des Erdgeschosses (24.12.2026; Konzept: der Grundriss ersetzt die geschätzte Geometrie – ein Bauteil gibt es
    //     einmal): Der Generator führt dort keine eigene Wand mehr; das Geplante tritt neben die Wand aus dem Plan, mit ihrer Fläche, verbunden
    //     über „wird ersetzt durch“. Geht die Wand aus dem Plan wieder, steht die geschätzte wieder da.
    { const eg = randomUUID(), pw = randomUUID(), bestandVorher = nach(/^gw:wand\..+:bestand$/).map((b) => b.kennung);
      await tun(db, leitung, { objekt: 'geschoss', art: 'anlegen', objektId: eg, herkunft: 'ifc', beleg, werte: { projekt: p, version: v, name: 'EG', ebene: 0, gebaeude: g } });
      await tun(db, leitung, { objekt: 'bauteil', art: 'anlegen', objektId: pw, herkunft: 'ifc', beleg, werte: { projekt: p, version: v, kennung: 'ifc-wand-1', name: 'Außenwand Süd (Plan)', art: 'aussenwand', lage: 'aussen', geschoss: eg, flaeche: 50, menge: 50, einheit: 'm2', zustand: 'bestand' } });
      // zeigt die Quelle nur einen Teil, zählt die Wand mit ihrer Fläche, und der Rest des Geschosses bleibt als geschätzte Wand daneben
      m = await gefuehrt();
      assert.deepEqual([m.bauteile.filter((b) => String(b.kennung).includes(':ziel:')).map((b) => Number(b.menge)), nach(/^gw:wand\..+:bestand$/).length], [[50], bestandVorher.length]);
      await tun(db, leitung, { objekt: 'beleg', art: 'aendern', objektId: beleg, werte: { umfang: 'ganz' } });
      m = await gefuehrt();
      const geplant = m.bauteile.filter((b) => String(b.kennung).endsWith(':ziel:' + pw));
      assert.deepEqual([geplant.length, Number(geplant[0]?.menge), m.leistungen.find((l) => l.bauteil === geplant[0]?.id && l.art === 'herstellen')?.kostengruppe, nach(/^gw:wand\..+:bestand$/).length], [1, 50, kg['335'], bestandVorher.length - 1], 'das Geplante hängt an der Wand aus dem Plan; ihre geschätzte Schwester gibt es nicht mehr');
      assert.ok(/^Außenwand Süd \(Plan\): /.test(String(geplant[0]!.name)));
      // die Menge kommt aus der Wand des Plans: Ihr Beleg steht am geplanten Bauteil und an der Leistung – an den übrigen Wänden der des Flächenschätzverfahrens
      const belegAn = (z: Z | undefined) => (z?._stand as Record<string, { beleg?: string }>)?.menge?.beleg ?? null;
      assert.deepEqual([belegAn(geplant[0]), belegAn(m.leistungen.find((l) => l.bauteil === geplant[0]!.id)), (await db.query('select stufe, quelle from o_beleg where id = $1', [belegAn(m.bauteile.find((b) => /^gw:wand\..+:ziel$/.test(String(b.kennung))))])).rows[0]], [beleg, beleg, { stufe: 'C', quelle: QUELLE_FLAECHEN }]);
      assert.deepEqual((await ersetzt()).filter((e) => e.nach === geplant[0]!.id).map((e) => [e.von, e.zustand, e.beleg]), [[pw, 'ziel', beleg]]);
      // der Plan zeigt keine Schichten: Die Wand hat den für das Baujahr üblichen Aufbau, als Annahme mit deren Beleg – bis der Plan oder jemand selbst einen nennt
      { const wand = async () => (await db.query('select aufbau, _stand from o_bauteil where id = $1', [pw])).rows[0] as Z, verbunden = async () => (await db.query("select nach, beleg, zustand from o_beziehung where von = $1 and art = 'hat_aufbau' and not geloescht", [pw])).rows as Z[];
        const ueblich = m.aufbauten.find((a) => a.kennung === 'gw:wand:bestand')!, da = await wand(), z = await verbunden();
        assert.deepEqual([da.aufbau, z.length, z[0]!.nach, z[0]!.zustand, (da._stand as Record<string, { beleg?: string }>).aufbau?.beleg === z[0]!.beleg], [ueblich.id, 1, ueblich.id, 'bestand', true]);
        const eigen = randomUUID(), bez = randomUUID();
        await alleTun(db, leitung, ([{ objekt: 'aufbau', art: 'anlegen', objektId: eigen, werte: { projekt: p, version: v, name: 'Bruchstein 60 cm', art: 'aussenwand', einheit: 'm2' } },
          { objekt: 'beziehung', art: 'anlegen', objektId: bez, werte: { projekt: p, version: v, von: pw, von_art: 'bauteil', art: 'hat_aufbau', nach: eigen, nach_art: 'aufbau', zustand: 'bestand', beleg } }] as Partial<Befehl>[]), 'bestand');
        assert.deepEqual([(await verbunden()).map((x) => x.nach), (await wand()).aufbau], [[ueblich.id, eigen].filter((x) => x === eigen), eigen]);
        await tun(db, leitung, { objekt: 'beziehung', art: 'loeschen', objektId: bez }); assert.equal((await wand()).aufbau, ueblich.id); }
      // offener Aufbau: die Möglichkeiten stehen am Aufbau der Wand im Bestand, der schwächste Beleg seiner Eingänge an ihm und an den Bauteilen, die ihn haben
      { const { moeglichLesen } = await import('../src/module/gebaeudewissen/generator');
        const auf = m.aufbauten.find((a) => a.kennung === 'gw:wand:bestand')!, feldBeleg = (z: Z | undefined, f: string) => (z?._stand as Record<string, { beleg?: string }>)?.[f]?.beleg ?? null;
        const moeglich = moeglichLesen(auf.moeglich), name = feldBeleg(auf, 'name'), wand = m.bauteile.find((b) => /^gw:wand\..+:bestand$/.test(String(b.kennung)));
        assert.ok(name && feldBeleg(wand, 'aufbau') === name && (!moeglich || String(auf.name).endsWith(moeglich.wahl[0]![0]))); }
      // eine Zeile von früher kennt ein neues Feld noch nicht (nie geschrieben): Der Generator füllt es beim nächsten Nachführen – was jemand geschrieben hat, bleibt
      await alsBenutzer(db, SYSTEM, (c) => c.query("update o_aufbau set art = '', _stand = _stand - 'art' where version = $1 and kennung = 'gw:wand:bestand'", [v]));
      await tun(db, leitung, { objekt: 'bauteil', art: 'loeschen', objektId: pw });
      m = await gefuehrt();
      assert.equal(m.aufbauten.find((a) => a.kennung === 'gw:wand:bestand')!.art, 'aussenwand');
      assert.deepEqual([m.bauteile.filter((b) => String(b.kennung).includes(':ziel:')).length, nach(/^gw:wand\..+:bestand$/).map((b) => b.kennung)], [0, bestandVorher]);
      assert.equal((await ersetzt()).filter((e) => e.von === pw).length, 0); }

    // 5c) Fenster tauschen (24.12.2026): je Wand das neue neben dem alten, Einbau in Kostengruppe 334, Ausbau in 394 – mit dem Beleg der Entscheidung verbunden.
    //     Ein Fenster aus dem Plan steht für sich da: Das neue übernimmt seine Maße und sein Geschoss.
    { const wahl = aussage('fenster', 'Kunststoff', 'ziel'); await tun(db, leitung, wahl);
      m = await gefuehrt();
      const f = (rx: RegExp) => m.leistungen.filter((l) => rx.test(String(l.kennung)));
      assert.deepEqual([nach(/^gw:fenster\..+:ziel$/).length, f(/^gw:fenster\..+:herstellen$/).map((l) => l.kostengruppe), f(/^gw:fenster\..+:rueckbau$/).map((l) => l.kostengruppe)], [3, [kg['334'], kg['334'], kg['334']], [kg['394'], kg['394'], kg['394']]]);
      const fv = (await ersetzt()).filter((e) => String(kennungVon(e.von)).startsWith('gw:fenster.'));
      assert.deepEqual([fv.length, fv.every((e) => e.beleg === beleg && kennungVon(e.nach) === String(kennungVon(e.von)).replace(':bestand', ':ziel'))], [3, true]);
      // ersetzt: Das alte Fenster gibt es geplant ausdrücklich nicht mehr – als Aussage mit dem Beleg der Entscheidung; die gedämmte Wand bleibt
      const gehtWeg = async () => (await db.query("select a.traeger, a.beleg, b.kennung, b.zustand from o_angabe a join o_bauteil b on b.id = a.traeger where a.version = $1 and not a.geloescht and a.eigenschaft = 'gibt_es' and a.wort = 'nein' and a.zustand = 'ziel' order by b.kennung", [v])).rows as Z[];
      assert.deepEqual((await gehtWeg()).map((x) => [String(x.kennung).replace(/\..+:/, ':'), x.zustand, x.beleg === beleg]), [0, 1, 2].map(() => ['gw:fenster:bestand', 'abbruch', true]));
      const eg = randomUUID(), pw = randomUUID(), pf = randomUUID();
      await alleTun(db, leitung, ([
        { objekt: 'geschoss', art: 'anlegen', objektId: eg, herkunft: 'ifc', beleg, werte: { projekt: p, version: v, name: 'EG', ebene: 0, gebaeude: g } },
        { objekt: 'bauteil', art: 'anlegen', objektId: pw, herkunft: 'ifc', beleg, werte: { projekt: p, version: v, kennung: 'ifc-wand-2', name: 'Außenwand (Plan)', art: 'aussenwand', lage: 'aussen', geschoss: eg, flaeche: 80, menge: 80, einheit: 'm2', zustand: 'bestand' } },
        { objekt: 'bauteil', art: 'anlegen', objektId: pf, herkunft: 'ifc', beleg, werte: { projekt: p, version: v, kennung: 'ifc-fenster-1', name: 'Fenster Küche', art: 'fenster', lage: 'aussen', geschoss: eg, laenge: 1.25, hoehe: 1.6, menge: 1, einheit: 'stk', wand: pw, zustand: 'bestand' } }] as Partial<Befehl>[]), 'bestand');
      m = await gefuehrt();
      const neu = m.bauteile.find((b) => b.kennung === `gw:fenster.eg:ziel:${pf}`) ?? m.bauteile.find((b) => String(b.kennung).endsWith(`:ziel:${pf}`))!;
      assert.deepEqual([neu.geschoss, neu.laenge, neu.hoehe, Number(neu.menge), neu.wand, nach(/^gw:fenster\..+:bestand$/).length, (await ersetzt()).find((e) => e.nach === neu.id)?.von], [eg, 1.25, 1.6, 2, pw, 2, pf]);
      assert.equal(m.leistungen.find((l) => String(l.kennung).endsWith(`:rueckbau:${pf}`))!.bauteil, pf);
      // auch das Fenster aus dem Plan entfällt – sein Ausbau steht einmal da, nicht noch einmal als Abbruch
      assert.deepEqual([(await gehtWeg()).find((x) => x.traeger === pf)?.zustand, (await db.query('select count(*)::int n from o_leistung where version = $1 and bauteil = $2 and not geloescht', [v, pf])).rows[0].n], ['abbruch', 1]);
      // zurück: ohne die Bauteile aus dem Plan und ohne die Entscheidung steht alles wie vorher
      for (const objektId of [pf, pw]) await tun(db, leitung, { objekt: 'bauteil', art: 'loeschen', objektId });
      await tun(db, leitung, { objekt: 'angabe', art: 'loeschen', objektId: wahl.objektId! });
      m = await gefuehrt();
      assert.deepEqual([nach(/^gw:fenster\./).map((b) => String(b.kennung).endsWith(':bestand')), m.leistungen.filter((l) => String(l.kennung).startsWith('gw:fenster.')).length, m.aufbauten.some((a) => a.kennung === 'gw:fenster:ziel')], [[true, true, true], 0, false]);
      assert.deepEqual([(await gehtWeg()).length, nach(/^gw:fenster\..+:bestand$/).every((b) => b.zustand === 'bestand')], [0, true]); }

    // 6) die Dämmung der Wand wird zurückgenommen: Was dafür im Modell stand, geht – Bestand und Dach bleiben
    await tun(db, leitung, { objekt: 'angabe', art: 'loeschen', objektId: zielWand.objektId! });
    m = await gefuehrt();
    assert.deepEqual([nach(/:ziel$/).map((b) => b.kennung), m.leistungen.map((l) => l.kennung), nach(/:bestand$/).length], [['gw:dach:ziel'], ['gw:dach:fang', 'gw:dach:herstellen', 'gw:dach:rueckbau'], 11]);   // im Bestand: drei Wände, ihre Fenster, drei Decken, das Dach, die Heizung
    assert.deepEqual((await ersetzt()).map((e) => kennungVon(e.von)), ['gw:dach:bestand']);   // die Verbindungen der Wände gehen mit ihrer Dämmung
    assert.deepEqual(m.aufbauten.map((a) => a.kennung), ['gw:dach:bestand', 'gw:dach:fang', 'gw:dach:rueckbau', 'gw:dach:ziel', 'gw:fenster:bestand', 'gw:heizung:bestand', 'gw:wand:bestand']);
    assert.equal((await db.query("select count(*)::int n from o_aufbau_schicht s join o_aufbau a on a.id = s.aufbau where a.version = $1 and a.kennung = 'gw:wand:ziel' and not s.geloescht", [v])).rows[0].n, 0);

    // 7) gibt es das Gebäude nicht mehr, geht alles, was aus seinen Angaben geführt wurde – die Kopie der Version bleibt, wie sie ist
    await tun(db, leitung, { objekt: 'gebaeude', art: 'loeschen', objektId: g });
    m = await gefuehrt();
    assert.deepEqual([m.bauteile.length, m.leistungen.length, m.aufbauten.length, m.schichten.length], [0, 0, 0, 0]);
    assert.equal((await gefuehrt(v2)).bauteile.length, kopie.bauteile.length);
    // 8) sagt niemand mehr etwas zum Gebäude, gehen auch seine Geschosse – das, an dem ein Raum hängt, bleibt und ist mit der nächsten Angabe wieder dasselbe
    { const gs = async () => (await db.query('select id, kennung from o_geschoss where version = $1 and not geloescht order by ebene', [v2])).rows as Z[], og = (await gs()).find((x) => x.kennung === 'gw:geschoss:1')!.id;
      await tun(db, leitung, { objekt: 'raum', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, version: v2, geschoss: og, name: 'Bad' } });
      const gesagt = (await db.query("select a.id from o_angabe a join o_beleg b on b.id = a.beleg where a.version = $1 and not a.geloescht and coalesce(b.kennung, '') not like 'bibliothek:%'", [v2])).rows as { id: string }[];
      await vorgangAusfuehren(db, register, leitung, gesagt.map((x) => bef({ objekt: 'angabe', art: 'loeschen', objektId: x.id })));
      assert.deepEqual([(await gs()).map((x) => x.id), (await gefuehrt(v2)).bauteile.length], [[og], 0]);
      await tun(db, leitung, { objekt: 'angabe', art: 'anlegen', objektId: randomUUID(), werte: { projekt: p, version: v2, gebaeude: g2, eigenschaft: 'baujahr', wort: '1958–1968', zustand: 'bestand', beleg } });
      const wieder = await gs(); assert.deepEqual([wieder.map((x) => x.kennung), wieder[2]!.id], [['gw:geschoss:-1', 'gw:geschoss:0', 'gw:geschoss:1', 'gw:geschoss:2'], og]); }
  } finally { await weg(); }
});

test('Eine Rundung (28.12.2026): die halbe Stelle weg von null, auch wo der Rechner sie knapp darunter hält', async () => {
  const { rund2, rundAuf } = await import('../src/kern/werttext');
  assert.deepEqual([rund2(0.35 * 0.5), rund2(1.005), rund2(-0.125), rund2(8.375), rundAuf(0.0005, 3), Object.is(rund2(-0.001), 0)], [0.18, 1.01, -0.13, 8.38, 0.001, true]);
  // gegen die exakte Rechnung in ganzen Zahlen: Mengen mit zwei und drei Stellen
  let falsch = 0;
  for (let i = 0; i < 200_000; i++) {
    const s = i % 2 ? 3 : 2, m = (i * 7919) % 10 ** (3 + (i % 4)), e = (i * 104729) % 10 ** (3 + (i % 5)), q = 10n ** BigInt(s);
    if (rund2((m / 10 ** s) * (e / 100)) !== Number((BigInt(m) * BigInt(e) * 2n + q) / (2n * q)) / 100) falsch++;
  }
  assert.equal(falsch, 0);
});

test('Rechenleiter: Minderzahlung bei § 13b UStG holt die nächste Rechnung ganz nach; Sicherheit und Nachlass in € zählen nach der Reihe der Rechnungen', async () => {
  const { leiter, sicherheitStand } = await import('../src/module/ava/rechnung');
  const { lvZahlenAus } = await import('../src/module/ava/zahlen');
  const R: { id: string; werte: Werte }[] = [{ id: 'a', werte: { art: 'abschlag', lfd: 1, datum: '2026-05-10', status: 'bezahlt', geprueft: 1000, gezahlt: 900, ust_13b: true } },
    { id: 'b', werte: { art: 'abschlag', lfd: 2, datum: '2026-05-02', status: 'geprueft', geprueft: 3000, ust_13b: true } }];
  assert.equal(leiter(R, 'b', { nachlass: 0, ve: 0 }).find((z) => z.titel === 'Zahlbetrag netto')!.betrag, 3000 - 900, 'gezahlt sind 900 – nicht 1.000 minus 100/1,19');
  // die zweite Rechnung trägt das frühere Datum: Es zählt die laufende Nummer
  assert.equal(sicherheitStand(R, { nachlass: 0, ve: 5 }).einbehalten, 150);
  const z = lvZahlenAus({ positionen: [{ id: 'p', werte: { oz: '01.0010', art: 'normal', menge: 100, einheit: 'm2' } }],
    angebote: [{ id: 'x', werte: { bieter: 'f', beauftragt: true, nachlass: 2, nachlass_eur: 100 } }], preise: [{ id: 'y', werte: { angebot: 'x', position: 'p', ep: 100 } }], nachtraege: [], aufmass: [],
    rechnungen: [{ id: 'r', werte: { art: 'schluss', lfd: 1, status: 'geprueft', geprueft: 10000 } }] });
  assert.deepEqual([z.stand.aktuell, z.abgerechnet], [9700, 9700], 'ganz abgerechnet: nichts mehr offen');
});

test('Preisspiegel, Angebots-LV und Nachtrag im Ausdruck: Zuschlagsposition mit ihrem Betrag, auch in den Titelsummen', async () => {
  const { preisspiegelTabelle, angebotsLvTabelle, nachtragsTabelle } = await import('../src/module/ava/lvdruck');
  const P: { id: string; werte: Werte }[] = [{ id: 't', werte: { oz: '01', art: 'titel', kurztext: 'Dach' } }, { id: 'a', werte: { oz: '01.0010', art: 'normal', menge: 10, einheit: 'm2', ep: 20 } },
    { id: 'z', werte: { oz: '01.0020', art: 'zuschlag', kurztext: 'Zuschlag', zuschlag_auf: 'a', ep: 5 } }];
  const A = [{ id: 'x', werte: { bieter: 'f' } }], pr = [{ id: '1', werte: { angebot: 'x', position: 'a', ep: 30 } }, { id: '2', werte: { angebot: 'x', position: 'z', ep: 10 } }];
  const z = preisspiegelTabelle(P, A, pr, () => 'F', { schaetzung: true })[0]!.zeilen.map((y) => y.zellen);
  assert.deepEqual(z.find((y) => y[0] === '01.0020')!.slice(2), ['auf 1 Pos.', '%', '10,00', '30,00', '5,00', '10,00']);
  assert.deepEqual(z.find((y) => String(y[1]).startsWith('Summe Dach'))!.slice(4), ['', '330,00', '', '210,00']);
  assert.equal(angebotsLvTabelle(P, A[0]!, pr)[0]!.zeilen.find((y) => y.zellen[0] === '01.0020')!.zellen[5], '30,00');
  assert.equal(nachtragsTabelle(P)[0]!.zeilen.at(-1)!.zellen[5], '210,00');
});

test('GAEB hin und zurück: Bedarf mit Gesamtpreis, Stundenlohn, entfällt, Schwerpunkt und Pauschale ohne Menge kommen wieder an – die Summe bleibt dieselbe', async () => {
  const g = await import('../src/module/ava/gaeb');
  const { summeGeschaetzt } = await import('../src/module/ava/rechnung');
  const P: { id: string; werte: Werte }[] = [{ id: 't', werte: { oz: '01', art: 'titel', kurztext: 'Dach' } }, ...([
    { art: 'normal', menge: 12.345, ep: 9.99, schwerpunkt: true }, { art: 'bedarf', menge: 3, ep: 50, mit_gp: true }, { art: 'bedarf', menge: 4, ep: 60 }, { art: 'alternativ', menge: 5, ep: 70 },
    { art: 'pauschal', menge: null, ep: 800 }, { art: 'stundenlohn', menge: 10, ep: 65 }, { art: 'normal', menge: 7, ep: 10, entfaellt: true }] as Werte[]).map((w, i) => ({ id: `p${i}`, werte: { oz: `01.00${i + 1}0`, kurztext: `Position ${i + 1}`, einheit: 'St', ...w } }))];
  const x = g.lvAlsPlanung({ name: 'Dach', nummer: '1' }, P, 'P', '82', (q) => Number(q.werte.ep)), d = g.gaebLesen(x.xml);
  const zurueck = d.posten.map((y) => ({ id: y.kennung, werte: { oz: y.oz, art: y.art, menge: y.menge, ep: y.ep, mit_gp: y.mitGp === true, entfaellt: y.entfaellt === true, schwerpunkt: y.schwerpunkt === true } }));
  assert.deepEqual(zurueck.slice(1).map((y) => [y.werte.art, y.werte.mit_gp, y.werte.entfaellt, y.werte.schwerpunkt]), [['normal', false, false, true], ['bedarf', true, false, false], ['bedarf', false, false, false],
    ['alternativ', false, false, false], ['pauschal', false, false, false], ['stundenlohn', false, false, false], ['normal', false, true, false]]);
  assert.equal(summeGeschaetzt(zurueck), summeGeschaetzt(P)); assert.equal(summeGeschaetzt(P), 123.33 + 150 + 800 + 650);
  // Preis mit drei Stellen (28.12.2026): stand in der Datei auf zwei gerundet – 0,125 € je kg wurden 0,13
  const K = [{ id: 'k', werte: { oz: '01.0010', art: 'normal', kurztext: 'Stahl', einheit: 'kg', menge: 1000, ep: 0.125 } as Werte }], y = g.lvAlsPlanung({ name: 'Stahl', nummer: '2' }, K, 'P', '82', (q) => Number(q.werte.ep));
  assert.equal(g.gaebLesen(y.xml).posten[0]!.ep, 0.125); assert.match(y.xml, /<UPFracDig>3<\/UPFracDig>/); assert.doesNotMatch(x.xml, /UPFracDig/);
  const { epText } = await import('../src/kern/werttext');
  assert.deepEqual([0.125, 1.005, 9.9, 0.3, null].map((n) => epText(n)), ['0,125', '1,005', '9,90', '0,30', '']);
});
