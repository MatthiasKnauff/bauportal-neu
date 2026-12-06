// Rüge aus dem Suchfeld: Befehlswort, Firma, Sache, Projekt, VOB/B nach Abnahme.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erkennen, mangeltext, ruegeText, ruegeVorschlaege } from '../src/module/post/ruegesuche';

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
  assert.equal(ruegeVorschlaege('terminrüge müller', { ...d, aktuell: 'p1' })[0]!.art, 'terminruege');
  assert.deepEqual(ruegeVorschlaege('rüge unbekannt', d), []);
  assert.equal(mangeltext('RE: Fenster', 'Hallo, kurz.', 'fenster'), 'Fenster');
});
