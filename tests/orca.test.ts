import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orcaPreis, orcaText, orcaUmsetzen, type OrcaLvZeile, type OrcaPreis } from '../src/module/ava/orca';

// erfundene Daten in der Form der ORCA-Tabellen (keine echte Projektdatei im Repo)
const z = (id: number, idParent: number, Nr: number, Art: string, Bez: string, mehr: Partial<OrcaLvZeile> = {}): OrcaLvZeile =>
  ({ id, idParent, Nr, Level: 0, OZ: '', Art, Bez, LTextID: null, Menge: null, Eh: null, PosArt1: 0, PosArt2: 0, ...mehr });
/** LT-Feld wie in ORCA: 14 Bytes Kopf, Zahl der Zeichen, 2 Bytes, Text in UTF-16, danach Formatierung */
const lt = (s: string) => { const b = Buffer.alloc(18 + 2 * s.length + 8); b[0] = 0xb1; b[1] = 0x04; b.writeUInt16LE(s.length, 14); b.writeUInt16LE(2, 16); b.write(s, 18, 'utf16le'); return b; };

test('ORCA: Langtext aus dem LT-Feld (UTF-16, Umbrüche, Tabulatoren)', () => {
  assert.equal(orcaText(lt('Mauerwerk abbrechen\x0bDicke\t:\t24 cm\n')), 'Mauerwerk abbrechen\nDicke : 24 cm');
  assert.equal(orcaText(null), '');
  assert.equal(orcaText(Buffer.alloc(10)), '');
});

/** LT-Feld mit einem Byte je Zeichen (Art 0, Windows-1252) – so steht es in vielen echten Dateien */
const lt1 = (s: string) => { const t = Buffer.from(s, 'latin1'); const b = Buffer.alloc(18 + t.length + 8); b[0] = 0xb1; b[1] = 0x04; b.writeUInt16LE(t.length, 14); b.writeUInt16LE(0, 16); t.copy(b, 18); return b; };
test('ORCA: Langtext mit einem Byte je Zeichen, weiche Trennstriche, eingebettetes Objekt, Text ohne Vorspann (Fehler 15.12.2026)', () => {
  const s = orcaText(lt1('Ober\x1fboden abtragen, Gr\xf6\xdfe 30 mm\n\x01\nLiefern'));
  assert.equal(s, 'Oberboden abtragen, Größe 30 mm\n\nLiefern');
  assert.ok(!/[\x00-\x08\x0e-\x1f]/.test(s), 'keine Steuerzeichen – sonst lehnt die Datenbank den Text ab');
  assert.equal(orcaText(Buffer.from('Rockwool Rohrschale\n80 mm', 'latin1')), 'Rockwool Rohrschale\n80 mm', 'ohne Vorspann: der Text selbst');
});

test('ORCA: Gewerke mit Titeln, Positionen, Hinweistexten, Bedarf und den Preisen der Angebote', () => {
  const lv = [z(1, -1, 1, '0', ''), z(2, 0, 1, '1', 'Rohbauarbeiten', { OZ: '13' }), z(3, 2, 2, '2', 'Mauerarbeiten', { OZ: '02' }), z(4, 2, 1, '2', 'Abbruch', { OZ: '01' }),
    z(5, 4, 1, 'P', 'Wand abbrechen', { OZ: '1 ', LTextID: 50, Menge: 8.5, Eh: 'm²' }), z(6, 4, 2, 'P', 'Stundenlohn', { PosArt1: 4 }),
    z(7, 3, 1, 'P', 'Sturz', { OZ: '1', Menge: 2, Eh: 'Stk', PosArt2: -1 }), z(8, 0, 2, '1', 'Gerüst', { OZ: '03' })];
  const preise: OrcaPreis[] = [
    { IDParent: 2, Nr: 1, Bem: 'Firma A', Datum: new Date('2026-04-14T00:00:00Z'), Flags: 16, EP: '900', GP: '900' },
    { IDParent: 2, Nr: 2, Bem: 'Firma B', Datum: '2026-04-20', Flags: 8, EP: '700', GP: '700' },
    { IDParent: 2, Nr: -1, Bem: '', Datum: null, Flags: 0, EP: '800', GP: '800' },
    { IDParent: 5, Nr: 1, Bem: '', Datum: null, Flags: 0, EP: '60.5', GP: '514.25' }, { IDParent: 5, Nr: 2, Bem: '', Datum: null, Flags: 0, EP: '40', GP: '340' },
    { IDParent: 5, Nr: -2, Bem: '', Datum: null, Flags: 0, EP: '40', GP: '340' }, { IDParent: 7, Nr: 2, Bem: '', Datum: null, Flags: 0, EP: '0', GP: '0' },
  ];
  const p = orcaUmsetzen(lv, preise, new Map([[50, 'Wand abbrechen\nca. 24 cm']]), 'A1 · Test');
  assert.deepEqual(p.gewerke.map((g) => g.name), ['Rohbauarbeiten', 'Gerüst']);
  const g = p.gewerke[0]!;
  assert.deepEqual(g.bieter, [{ nr: 1, name: 'Firma A', datum: '2026-04-14', summe: 900, guenstig: false }, { nr: 2, name: 'Firma B', datum: '2026-04-20', summe: 700, guenstig: true }]);
  // Reihenfolge nach Nr (Abbruch vor Mauerarbeiten), Gliederung über die laufende OZ; Hinweise ohne Nummer an der Zeile davor
  assert.deepEqual(g.zeilen.map((x) => [x.oz, x.ozOrca, x.art, x.kurztext]), [
    ['0001', '01', 'titel', 'Abbruch'], ['0001.0001', '1', 'normal', 'Wand abbrechen'], ['0001.0001~a', '', 'hinweis', 'Stundenlohn'],
    ['0002', '02', 'titel', 'Mauerarbeiten'], ['0002.0001', '1', 'bedarf', 'Sturz']]);
  const wand = g.zeilen[1]!;
  assert.equal(wand.langtext, 'Wand abbrechen\nca. 24 cm');
  assert.deepEqual([wand.menge, wand.einheit, wand.preise], [8.5, 'm²', { 1: 60.5, 2: 40 }], 'nur die Preise der Bieter:innen, nicht die Auswertung (Nr < 0)');
  assert.equal(orcaPreis(wand, 2), 40);
  assert.equal(orcaPreis(wand, 'mittel'), 50.25);
  assert.equal(orcaPreis(wand, 'aus'), null);
  assert.equal(orcaPreis(g.zeilen[4]!, 2), null, 'Preis 0: kein Schätzpreis');
  assert.equal(g.zeilen[2]!.menge, null, 'Hinweistext ohne Menge');
});

test('ORCA: Kurztext aus der ersten nicht leeren Zeile, leere Hinweiszeilen fallen weg (16.12.2026: „Kurztext darf nicht leer sein“)', () => {
  const lv = [z(1, -1, 1, '0', ''), z(2, 0, 1, '1', 'Abbruch', { OZ: '00' }), z(3, 2, 1, 'P', '', { OZ: '1', LTextID: 60, Menge: 2, Eh: 'm²' }),
    z(4, 2, 2, 'T', '', {}), z(5, 2, 3, 'P', '', { OZ: '3', Menge: 1, Eh: 'Stk' })];
  const g = orcaUmsetzen(lv, [], new Map([[60, '\n\n  Wand abbrechen\nca. 24 cm']]), 'A1').gewerke[0]!;
  assert.deepEqual(g.zeilen.map((x) => [x.art, x.kurztext]), [['normal', 'Wand abbrechen'], ['normal', 'Position 3 (ohne Text in ORCA)']]);
});

test('ORCA: Hinweise einer Ebene mit Untertiteln stehen davor (wie GAEB, Entscheidung 16.12.2026)', () => {
  // im Titel 01: Untertitel A, Hinweis, Untertitel B – ORCA mischt; eingelesen kommt der Hinweis vor die Untertitel
  const lv = [z(1, -1, 1, '0', ''), z(2, 0, 1, '1', 'Rohbau', { OZ: '13' }), z(3, 2, 1, '2', 'Titel 01', { OZ: '01' }),
    z(4, 3, 1, '3', 'Untertitel A', { OZ: '01.01' }), z(5, 3, 2, 'T', 'Wichtiger Hinweis'), z(6, 3, 3, '3', 'Untertitel B', { OZ: '01.02' }),
    z(7, 4, 1, 'P', 'Pos A', { Menge: 1, Eh: 'm' }), z(8, 6, 1, 'P', 'Pos B', { Menge: 1, Eh: 'm' })];
  const g = orcaUmsetzen(lv, [], new Map(), 'Test').gewerke[0]!;
  assert.deepEqual(g.zeilen.map((x) => `${x.oz} ${x.kurztext}`), ['0001 Titel 01', '0001.0~a Wichtiger Hinweis', '0001.0001 Untertitel A', '0001.0001.0001 Pos A', '0001.0002 Untertitel B', '0001.0002.0001 Pos B']);
});
