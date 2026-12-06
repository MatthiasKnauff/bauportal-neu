// Rüge aus dem Suchfeld: Befehlswort, Firma, Sache, Projekt, VOB/B nach Abnahme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bezugSatz, erkennen, mangeltext, mitBezug, ruegeText, ruegeVorschlaege } from '../src/module/post/ruegesuche';

const z = (id: string, werte: Record<string, unknown>) => ({ id, werte: werte as never });

test('Rüge aus dem Suchfeld', () => {
  assert.deepEqual(erkennen('Mängelrüge an Assenmacher wegen Wasserschaden'), { art: 'mangel', worte: ['assenmacher', 'wasserschaden'] });
  assert.equal(erkennen('verzug Müller').art, 'termin');
  assert.equal(erkennen('Assenmacher Wasserschaden').art, null);
  const d = {
    kontakte: [z('k1', { name: 'Assenmacher Bau GmbH' }), z('k2', { name: 'Müller Elektro' })],
    eintraege: [z('m1', { art: 'mangel', firma: 'k1', projekt: 'p1', text: 'Wasserschaden im Keller' }), z('m2', { art: 'mangel', firma: 'k1', projekt: 'p1', text: 'Riss' }),
      z('m3', { art: 'mangel', firma: 'k1', projekt: 'p2', text: 'Putz fehlt', erledigt: false })],
    abnahmen: [z('a1', { firma: 'k1', projekt: 'p2', inhalt_fest: true, abnahme_am: '2026-10-01' })],
    vorgaenge: [z('v1', { art: 'gespraech', firma: 'k1', projekt: 'p2', datum: '2026-11-01', betreff: 'AW: Feuchte Wand', text: 'Sehr geehrte Damen und Herren, die Wand im Bad ist nach dem Regen feucht geworden.' })],
    nachrichten: [], projekte: { p1: 'Wohnhaus', p2: 'Tierheim' }, aktuell: 'p2',
  };
  const L = ruegeVorschlaege('mängelrüge wasserschaden assenmacher', d);
  assert.equal(L[0]!.projekt, 'p1'); assert.equal(L[0]!.art, 'ruege4'); assert.deepEqual(L[0]!.maengel, ['Wasserschaden im Keller']); assert.equal(L[0]!.maengelIds.length, 1, 'die Kennung des Mangels für die Fotos');
  assert.equal(ruegeText(L[0]!), '1. Wasserschaden im Keller');
  const t = L.find((x) => x.projekt === 'p2')!;
  assert.equal(t.art, 'ruege13'); assert.match(t.hinweise[0]!, /Abnahme am 01\.10\.2026/); assert.equal(ruegeText(t), '1. Wasserschaden');
  const f = ruegeVorschlaege('rüge feucht assen', d).find((x) => x.projekt === 'p2')!;
  assert.equal(f.quelle, 'Feuchte Wand: die Wand im Bad ist nach dem Regen feucht geworden.');
  // woher die Zeile stammt (wie bisher): der Satz in der Einleitung, der Vorgang mit seinen PDFs als Anlage
  assert.deepEqual(f.bezug, { id: 'v1', datum: '2026-11-01', schreiben: false });
  assert.equal(mitBezug('wurden die Mängel festgestellt. Gemäß § 4', f.bezug), 'wurden die Mängel festgestellt. Auf die Mängel hatten wir Sie bereits am 01.11.2026 hingewiesen. Gemäß § 4');
  assert.equal(bezugSatz({ id: 'r', datum: '2026-11-02', schreiben: true }), 'Wie Ihnen bereits mit Schreiben vom 02.11.2026 mitgeteilt, bestehen die Mängel weiterhin.');
  assert.equal(mitBezug('Text', { id: 'r', datum: 'kaputt', schreiben: true }), 'Text', 'ohne gültiges Datum kein Bezug');
  // eine gesendete Mail eines Vorgangs bezieht sich auf diesen Vorgang
  const m = ruegeVorschlaege('rüge fenster assen', { ...d, vorgaenge: [...d.vorgaenge, z('v2', { art: 'ruege4', firma: 'k9', projekt: 'p2', datum: '2026-11-05' })],
    nachrichten: [z('n1', { kontakt: 'k1', projekt: 'p2', verschickt_am: '2026-11-06 10:00', betreff: 'Fenster undicht', quelle: 'postvorgang|v2' })] }).find((x) => x.projekt === 'p2')!;
  assert.deepEqual(m.bezug, { id: 'v2', datum: '2026-11-05', schreiben: true });
  assert.equal(ruegeVorschlaege('terminrüge müller', { ...d, aktuell: 'p1' })[0]!.art, 'terminruege');
  assert.deepEqual(ruegeVorschlaege('rüge unbekannt', d), []);
  assert.equal(mangeltext('RE: Fenster', 'Hallo, kurz.', 'fenster'), 'Fenster');
});
