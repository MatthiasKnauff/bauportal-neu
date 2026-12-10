// Ablage aufräumen: Auswertung ohne Dateiserver (module/dateien/ablagepruefung.ts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auswerten, gleicheGroesse, haupt, norm, schluessel, type Datei } from '../src/module/dateien/ablagepruefung';

const d = (pfad: string, groesse = 10, geaendert = '2026-01-01T00:00:00'): Datei => ({ pfad, groesse, geaendert });

test('Ablage aufräumen: Kürzel, Namen, Schlüssel', () => {
  assert.equal(haupt('A450.7 Kordts'), 'A450');
  assert.equal(haupt('2026-11-12 Foto'), '');
  assert.equal(haupt('EG Grundriss'), '');
  assert.equal(norm('A483 8.Fotos+Bautagebuch'), '8fotosbautagebuch');
  assert.equal(schluessel('doppelt', ['b', 'a']), schluessel('doppelt', ['a', 'b']));
  assert.match(schluessel('leer', ['x']), /^leer:[0-9a-f]{16}$/);
});

test('Ablage aufräumen: alle Arten von Funden', () => {
  const dateien = [
    d('A100 Haus/A100 Pläne/A100 Grundriss.pdf', 500, '2026-01-01'), d('A200 Halle/Kopie/A100 Grundriss.pdf', 500, '2026-03-01'),   // doppelt + am falschen Ort
    d('A100 Haus/Fotos/a.jpg'), d('A100 Haus/Fotos/b.jpg', 11), d('A100 Haus/Fotos/c.jpg', 12),
    d('A100 Haus/Fotos Kopie/a.jpg'), d('A100 Haus/Fotos Kopie/b.jpg', 11), d('A100 Haus/Fotos Kopie/c.jpg', 12),   // gleicher Inhalt
    d('A100 Haus/A100 8. Bautagebuch/Bericht_old1.pdf', 7),
    d('A100 Haus/A100 2. Pläne/Grundriss_old.pdf', 7), d('A100 Haus/A100 2. Pläne/Schnitt.pdf.old2', 7),   // alte Stände: _old, _old1, .old2
    d('A999 Alt/x.txt', 3), d('Muster Wohnhaus/plan.pdf', 4), d('A100 Haus/_Papierkorb/weg.pdf', 500),
  ];
  const ordner = ['A100 Haus', 'A100 Haus/A100 Pläne', 'A100 Haus/Pläne', 'A100 Haus/Fotos', 'A100 Haus/Fotos Kopie', 'A100 Haus/A100 8. Bautagebuch',
    'A100 Haus/Leer', 'A100 Haus/Leer/Tiefer', 'A100 Haus/9. Abrechnung', 'A100 Haus/Unterlagen/Unterlagen', 'A200 Halle', 'A200 Halle/Kopie', 'A999 Alt', 'Muster Wohnhaus'];
  const summen = new Map(gleicheGroesse(dateien).flat().map((x) => [x.pfad, `s${x.groesse}`]));
  const a = auswerten({ dateien, ordner, summen, vorlage: ['A000 Vorlage/A000 9. Abrechnung'],
    projekte: [{ nummer: 'A100', name: 'Haus' }, { nummer: 'A200', name: 'Halle' }, { nummer: 'A300', name: 'Muster Wohnhaus' }, { nummer: 'A400', name: 'Archiv', archiviert: true }] });
  const g = a.funde.doppelt.find((f) => f.titel.startsWith('A100 Grundriss.pdf'))!;
  assert.ok(g, 'doppelte Datei gefunden');
  assert.equal(g.zeilen[0]!.pfad, 'A100 Haus/A100 Pläne/A100 Grundriss.pdf', 'die im eigenen Projekt ist vermutlich richtig');
  assert.equal(g.zeilen[1]!.hinweis, 'anderes Projekt');
  assert.ok(!a.funde.doppelt.some((f) => f.zeilen.some((z) => z.pfad.includes('_Papierkorb'))), 'Papierkorb zählt nicht');
  assert.ok(a.funde.ordner.some((f) => f.zeilen.map((z) => z.pfad).join() === 'A100 Haus/A100 Pläne,A100 Haus/Pläne'), 'gleicher Name bis auf Kürzel');
  assert.ok(a.funde.ordner.some((f) => /gleicher Inhalt an 2 Stellen/.test(f.titel)), 'gleicher Inhalt');
  assert.ok(a.funde.ordner.some((f) => f.titel === 'Unterlagen im gleichnamigen Ordner'));
  assert.ok(a.funde.ort.some((f) => f.zeilen[0]!.pfad === 'A200 Halle/Kopie/A100 Grundriss.pdf' && /A100/.test(f.text)), 'fremdes Kürzel');
  assert.deepEqual(a.funde.verwaist.map((f) => f.text).sort(), ['Projekt im Bauportal ohne Ordner auf dem Dateiserver', 'Projektordner ohne Projekt im Bauportal']);
  assert.ok(a.funde.verwaist.some((f) => f.titel === 'A300 Muster Wohnhaus'), 'Projekt ohne Ordner (archivierte nicht)');
  // Wunsch 10.12.2026: ein Ordner ohne Projekt lässt sich als „kein Projekt“ ausblenden – der Fund nennt dafür den Ordner
  assert.ok(a.funde.verwaist.filter((f) => f.text === 'Projektordner ohne Projekt im Bauportal').every((f) => f.ohneProjekt === f.titel), 'verwaister Ordner trägt seinen Namen');
  assert.ok(a.funde.verwaist.filter((f) => f.text !== 'Projektordner ohne Projekt im Bauportal').every((f) => !f.ohneProjekt), 'Projekt ohne Ordner: kein Ordner zum Ausblenden');
  assert.equal(a.funde.ohne_nr[0]!.text, 'vermutlich A300 Muster Wohnhaus');
  assert.deepEqual(a.funde.alt.map((f) => f.titel).sort(), ['Bericht_old1.pdf', 'Grundriss_old.pdf', 'Schnitt.pdf.old2'], 'alte Stände: immer zum Löschen vorgeschlagen');
  assert.ok(a.funde.alt.every((f) => /Papierkorb/.test(f.rat ?? '')));
  assert.deepEqual(a.funde.leer.map((f) => f.zeilen[0]!.pfad), ['A100 Haus/Leer', 'A100 Haus/Pläne', 'A100 Haus/Unterlagen/Unterlagen'], 'nur der oberste leere („Tiefer“ nicht), Ordner der Vorlage („9. Abrechnung“) nicht');
  const mitOrdner = auswerten({ dateien, ordner, summen, vorlage: [], projekte: [{ nummer: 'B1', name: 'Anderes', ordner: 'A999 Alt' }] });
  assert.ok(!mitOrdner.funde.verwaist.some((f) => f.titel === 'A999 Alt'), 'am Projekt eingetragener Ordner ist nicht verwaist');
  assert.ok(!mitOrdner.funde.verwaist.some((f) => /B1/.test(f.titel)), 'Projekt mit eingetragenem Ordner hat einen');
  const nur = auswerten({ dateien, ordner, summen, vorlage: [], projekte: [], nurEiner: true });
  assert.equal(nur.anzahl.verwaist + nur.anzahl.ohne_nr, 0, 'nur ein Projekt: keine Aussagen über die erste Ebene');
  const S = '_Bauportal Datensicherung';
  const mitSicherung = auswerten({ dateien: [...dateien, { pfad: `${S}/bauportal-1.zip`, groesse: 5, geaendert: '' }, { pfad: `${S}/bauportal-2.zip`, groesse: 5, geaendert: '' }],
    ordner: [...ordner, S], summen: new Map([...summen, [`${S}/bauportal-1.zip`, 'x'], [`${S}/bauportal-2.zip`, 'x']]), vorlage: [], projekte: [], eigene: [S] });
  assert.ok(!JSON.stringify(mitSicherung.funde).includes(S), 'Ordner der Datensicherung: kein Fund (06.12.2026)');
});

test('Ablage aufräumen: Zeitraum (06.12.2026)', async () => {
  const { seitAus, zeitVon } = await import('../src/module/dateien/ablagepruefung');
  const jetzt = Date.parse('2026-12-06T12:00:00Z');
  assert.equal(seitAus('woche', '', jetzt), '2026-11-29T12:00:00.000Z');
  assert.equal(seitAus('alles', ''), '');
  assert.equal(seitAus('frei', ''), null, 'frei ohne Datum');
  assert.ok(seitAus('frei', '2026-12-01'));
  assert.equal(zeitVon({ geaendert: '2020-01-01T00:00:00', erstellt: '2026-12-05T10:00:00Z' }), Date.parse('2026-12-05T10:00:00Z'), 'Kopie: Erstellzeit zählt');
  const alt = '2025-01-01T00:00:00Z', neu = '2026-12-06T10:00:00Z', seit = '2026-12-05T12:00:00Z';
  const dateien = [d('A1 X/a.pdf', 5, alt), { pfad: 'A1 X/b.pdf', groesse: 5, geaendert: alt, erstellt: neu }, d('A1 X/c.pdf', 7, alt), d('A1 X/d.pdf', 7, alt)];
  assert.deepEqual(gleicheGroesse(dateien, seit).flat().map((x) => x.pfad), ['A1 X/a.pdf', 'A1 X/b.pdf'], 'nur Größen mit einer jüngeren Datei');
  const summen = new Map(dateien.map((x) => [x.pfad, `s${x.groesse}`]));
  const a = auswerten({ dateien, ordner: ['A1 X', 'A1 X/Leer neu', 'A1 X/Leer alt'], summen, vorlage: [], projekte: [{ nummer: 'A1', name: 'X' }, { nummer: 'A2', name: 'Ohne' }],
    ordnerzeit: { 'A1 X/Leer neu': neu, 'A1 X/Leer alt': alt }, seit });
  assert.equal(a.anzahl.doppelt, 1, 'alte Kopien fallen weg');
  assert.equal(a.funde.doppelt[0]!.zeilen[0]!.pfad, 'A1 X/a.pdf', 'das Original ist die ältere');
  assert.deepEqual(a.funde.leer.map((f) => [f.zeilen[0]!.pfad, f.zeilen[0]!.geaendert]), [['A1 X/Leer neu', new Date(neu).toISOString()]], 'nur der neue leere Ordner, mit Datum');
  assert.equal(a.anzahl.verwaist, 0, 'Projekt ohne Ordner hat kein Datum');
  assert.equal(auswerten({ dateien, ordner: ['A1 X'], summen, vorlage: [], projekte: [] }).anzahl.doppelt, 2, 'ohne Zeitraum alles');
});

test('Ablage aufräumen neu (Mock 07.12.2026): nur geänderte Ordner, Empfehlungen mit Schritten, tiefe Suche', () => {
  const alt = '2025-01-01T00:00:00Z', neu = '2026-12-06T10:00:00Z', seit = '2026-12-01T00:00:00Z';
  const dateien = [
    d('A100 Haus/Pläne/GR.pdf', 50, alt), d('A100 Haus/Pläne/Kopie von GR.pdf', 50, neu),   // doppelt im selben Projekt
    d('A100 Haus/Protokolle/BB 14.pdf', 9, neu),   // tiefe Suche: gehört zu A200
    d('A100 Haus/2. Ausschreibung/Angebote/AR-3 Dach.pdf', 8, neu),   // tiefe Suche: Rechnung
    d('A100 Haus/8. Bautagebuch/Bericht_old1.pdf', 7, neu),
    d('A200 Halle/Pläne/x.pdf', 3, alt), d('A200 Halle/Leer/.keep', 0, alt),
  ];
  const ordner = ['A100 Haus', 'A100 Haus/Pläne', 'A100 Haus/Protokolle', 'A100 Haus/2. Ausschreibung', 'A100 Haus/2. Ausschreibung/Angebote', 'A100 Haus/4. Durchführung',
    'A100 Haus/4. Durchführung/Rechnungsprüfung', 'A100 Haus/8. Bautagebuch', 'A100 Haus/Neu leer', 'A200 Halle', 'A200 Halle/Pläne', 'A200 Halle/Protokolle', 'A200 Halle/Alt leer'];
  const summen = new Map([['A100 Haus/Pläne/GR.pdf', 's'], ['A100 Haus/Pläne/Kopie von GR.pdf', 's']]);
  const texte = new Map([['A100 Haus/Protokolle/BB 14.pdf', 'Protokoll Baubesprechung A200 Halle … A200 Halle, Seite 2'],
    ['A100 Haus/2. Ausschreibung/Angebote/AR-3 Dach.pdf', 'Dach Meier GmbH\nAbschlagsrechnung Nr. 3\nRechnungsnummer AR-3']]);
  const projekte = [{ nummer: 'A100', name: 'Haus' }, { nummer: 'A200', name: 'Halle' }];
  const a = auswerten({ dateien, ordner, summen, vorlage: [], projekte, seit, nurGeaendert: true, ordnerProjekt: { 'A100 Haus': 'p100', 'A200 Halle': 'p200' }, texte,
    ordnerzeit: { 'A100 Haus/Neu leer': neu, 'A200 Halle/Alt leer': neu } });
  assert.deepEqual(a.geaendert.map((g) => [g.ordner, g.dateien]), [['A100 Haus', 4]], 'nur A100 geändert');
  assert.equal(a.uebersprungen, 1, 'A200 übersprungen');
  assert.ok(!JSON.stringify(a.funde.leer).includes('A200'), 'im übersprungenen Ordner nichts gesucht');
  const dop = a.funde.doppelt[0]!;
  assert.deepEqual(dop.aktion, { art: 'loeschen', projekt: 'p100', pfade: ['Pläne/Kopie von GR.pdf'] }, 'Kopie in den Papierkorb');
  assert.match(dop.rat!, /Papierkorb.*GR\.pdf/);
  const fremd = a.funde.inhalt.find((f) => f.titel === 'BB 14.pdf')!;
  assert.ok(fremd.tief && /2× A200/.test(fremd.text), 'tiefe Suche: Projektnummer im Text');
  assert.deepEqual(fremd.aktion, { art: 'verschieben', projekt: 'p100', pfade: ['Protokolle/BB 14.pdf'], ziel: 'Protokolle', zielProjekt: 'p200' }, 'in denselben Unterordner bei A200');
  const re = a.funde.inhalt.find((f) => f.titel === 'AR-3 Dach.pdf')!;
  assert.deepEqual(re.aktion, { art: 'verschieben', projekt: 'p100', pfade: ['2. Ausschreibung/Angebote/AR-3 Dach.pdf'], ziel: '4. Durchführung/Rechnungsprüfung' }, 'Rechnung zur Rechnungsprüfung');
  assert.deepEqual(a.funde.leer.map((f) => f.aktion), [{ art: 'loeschen', projekt: 'p100', pfade: ['Neu leer'] }], 'leerer Ordner in den Papierkorb');
  assert.equal(a.geaendert[0]!.funde, a.funde.alt.length + a.funde.doppelt.length + a.funde.inhalt.length + a.funde.leer.length + a.funde.ordner.length + a.funde.ort.length, 'Funde je Ordner gezählt');
  const ohne = auswerten({ dateien, ordner, summen, vorlage: [], projekte, seit, nurGeaendert: false, ordnerzeit: { 'A100 Haus/Neu leer': neu, 'A200 Halle/Alt leer': neu } });
  assert.ok(ohne.funde.leer.some((f) => f.zeilen[0]!.pfad === 'A200 Halle/Alt leer'), 'ohne „nur geänderte“: auch A200 durchsucht');
  assert.ok(!ohne.funde.doppelt[0]!.aktion, 'ohne Projekt zum Ordner: kein Schritt, nur die Empfehlung');
});

test('Alter Stand: der Ordner „…_old1“ als Ganzes in den Papierkorb – auch wenn er lange vor dem Zeitraum entstand; ohne Projekt sagt der Rat, warum es keinen Knopf gibt', () => {
  const d = (pfad: string, groesse: number) => ({ pfad, name: pfad.split('/').at(-1)!, ordner: false, groesse, geaendert: '2026-11-19T07:39:00Z', kennung: pfad });
  const alt = 'A484 Haus/A484 8. Fotos + Bautagebuch/A484 Fotos/2026-11-19 Dachdecker_old1/2026-11-19_0739.jpg', neu = 'A484 Haus/A484 8. Fotos + Bautagebuch/A484 Fotos/2026-11-19 Dachdecker/2026-11-19_0739.jpg';
  const dateien = [d(alt, 9), d(neu, 9), { ...d('A484 Haus/Neu.pdf', 3), geaendert: '2026-12-07T10:00:00Z' }], ordner = ['A484 Haus', ...new Set(dateien.flatMap((x) => x.pfad.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))))];
  const summen = new Map(dateien.slice(0, 2).map((x) => [x.pfad, 's']));
  const ohne = auswerten({ dateien, ordner, summen, vorlage: [], projekte: [] });
  assert.equal(ohne.funde.doppelt.length, 0, 'die Kopie im alten Stand ist kein eigener Fund „doppelt“');
  assert.equal(ohne.funde.alt.length, 1); assert.equal(ohne.funde.alt[0]!.aktion, undefined); assert.match(ohne.funde.alt[0]!.rat!, /gehört zu keinem Projekt im Bauportal/);
  const mit = auswerten({ dateien, ordner, summen, vorlage: [], seit: '2026-12-01T00:00:00Z', nurGeaendert: true, projekte: [{ nummer: 'A484', name: 'Haus', ordner: 'A484 Haus' }], ordnerProjekt: { 'A484 Haus': 'p484' } }).funde.alt;
  assert.deepEqual(mit.map((f) => f.aktion), [{ art: 'loeschen', projekt: 'p484', pfade: ['A484 8. Fotos + Bautagebuch/A484 Fotos/2026-11-19 Dachdecker_old1'] }]);
});
