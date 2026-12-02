// Bautagebuch: Suche über alle Projekte, Frist mit Uhrzeit (Erinnerung genau dann, einzeln), Kontakte des Projekts aus den Berichten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ausschnitt, falten, suchen, treffer } from '../src/module/bautagebuch/suche';
import { erinnerungFuer } from '../src/module/bautagebuch/erinnerung';
import { pakete } from '../src/module/verwaltung/versand';

const z = (id: string, werte: Record<string, unknown>) => ({ id, werte: werte as never });

test('Suche: alle Wörter, Umlaute locker, Fundstelle markiert, über alle Projekte oder nur eines, Kontakte nur bei allen', () => {
  assert.equal(falten('Häser Éclair'), 'haser eclair');
  assert.equal(treffer(['Firma Häser', 'Riss im Treppenhaus'], ['haeser', 'riss']), 'Firma Häser');
  assert.equal(treffer(['Riss'], ['riss', 'wand']), null, 'alle Wörter müssen vorkommen');
  assert.deepEqual(ausschnitt('Großer Riss im Treppenhaus', ['riss']), [{ t: 'Großer ', m: false }, { t: 'Riss', m: true }, { t: ' im Treppenhaus', m: false }]);
  const d = {
    projekte: [z('p1', { name: 'Haus Kray', nummer: 'A490' }), z('p2', { name: 'Tierheim', nummer: 'A481' })],
    berichte: [z('b1', { projekt: 'p1', nummer: 3, datum: '2026-11-20', wetter: 'regen', bauleitung: 'u1' }), z('b2', { projekt: 'p2', nummer: 7, datum: '2026-11-28' })],
    eintraege: [z('e1', { projekt: 'p1', bericht: 'b1', art: 'mangel', text: 'Riss im Treppenhaus', firma: 'k1' }), z('e2', { projekt: 'p2', bericht: 'b2', art: 'weisung', text: 'Riss verpressen' })],
    fotos: [z('f1', { projekt: 'p2', bericht: 'b2', beschriftung: 'Riss Nordwand' })],
    kontakte: [z('k1', { name: 'Maurer Häser', gewerk: 'Rohbau' })],
    name: (o: string, id: string) => (o === 'kontakt' ? 'Maurer Häser' : o === 'benutzer' ? 'Bernd' : o === 'wetter' ? 'Regen' : o === 'projekt' ? (id === 'p1' ? 'A490 Haus Kray' : 'A481 Tierheim') : id),
  };
  const alle = suchen(d, 'riss');
  assert.deepEqual(alle.funde.map((f) => `${f.art}|${f.projekt}`), ['Weisung|A481 Tierheim', 'Foto|A481 Tierheim', 'Mangel|A490 Haus Kray'], 'neueste zuerst');
  assert.equal(alle.funde[2]!.bericht, 'Nr. 3 · 20.11.2026'); assert.equal(alle.funde[2]!.ziel.objekt, 'bericht_eintrag');
  assert.deepEqual(suchen(d, 'riss', 'p1').funde.map((f) => f.art), ['Mangel'], 'nur dieses Projekt');
  assert.deepEqual(suchen(d, 'haeser').funde.map((f) => f.art).sort(), ['Kontakt', 'Mangel'], 'Firma im Eintrag und Kontakt – Umlaut locker');
  assert.deepEqual(suchen(d, 'haeser', 'p1').funde.map((f) => f.art), ['Mangel'], 'mit Projekt keine Kontakte (wie bisher)');
  assert.deepEqual(suchen(d, 'bernd regen').funde.map((f) => f.art), ['Bericht'], 'Bericht: Bauleitung und Wetter');
  assert.deepEqual(suchen(d, '  ').funde, []);
});

test('Frist mit Uhrzeit: Text nennt sie, die Erinnerung geht genau dann und einzeln – ohne Uhrzeit mit der Sammelmail', () => {
  const e = erinnerungFuer({ art: 'mangel', text: 'Riss', frist: '2026-12-03', frist_uhrzeit: '9:30', erinnern: 'u1' }, 'A490', {})!;
  assert.equal(e.uhrzeit, '09:30'); assert.match(e.text, /Frist 03\.12\.2026 um 09:30 Uhr/);
  assert.equal(erinnerungFuer({ art: 'mangel', text: 'Riss', frist: '2026-12-03', erinnern: 'u1' }, '', {})!.uhrzeit, '');
  const N: { id: string; werte: Record<string, string> }[] = [{ id: 't', werte: { stand: 'wartet', art: 'erinnerung', an: 'a@x.de', betreff: 'mit Zeit', faellig: '2026-12-03', uhrzeit: '09:30' } },
    { id: 'o', werte: { stand: 'wartet', art: 'erinnerung', an: 'a@x.de', betreff: 'ohne Zeit', faellig: '2026-12-03' } }];
  const um = (hhmm: string) => new Date(`2026-12-03T${hhmm}:00+01:00`);
  assert.deepEqual(pakete(N, um('07:10'), {}).pakete.map((p) => p.ids), [['o']], '07:10: nur die Sammelmail (ohne Zeit)');
  assert.deepEqual(pakete(N, um('09:29'), { letzter: '2026-12-03' }).pakete.map((p) => p.ids), [], 'vor 09:30 nichts');
  assert.deepEqual(pakete(N, um('09:30'), { letzter: '2026-12-03' }).pakete.map((p) => p.ids), [['t']], 'um 09:30 die mit Uhrzeit, einzeln');
  assert.deepEqual(pakete([{ ...N[0]!, werte: { ...N[0]!.werte, faellig: '2026-12-02', uhrzeit: '18:00' } }], um('06:00'), {}).pakete.map((p) => p.ids), [['t']], 'Tag vorbei: gleich');
});
