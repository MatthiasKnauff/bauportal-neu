// Wiki in den Apps: Hinweise nur aus geprüften Einträgen, Wortteile zählen („Kellerabdichtung“ ↔ „Abdichtung“), frühere Mängel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fruehereMaengel, punkte, wikiHinweise, worte } from '../src/module/wiki/hinweise';
import { fassung } from '../src/module/wiki/wiki';

const z = (id: string, werte: Record<string, unknown>) => ({ id, werte: werte as never });

test('Wiki-Hinweise: geprüft, Wortteile, Stichwörter doppelt', () => {
  assert.equal(punkte(worte('Abdichtung'), worte('Kellerabdichtung')), 2);
  assert.equal(punkte(worte('Putz'), worte('Innenputz')), 0);   // unter 5 Buchstaben kein Wortteil
  const e1 = z('e1', { titel: 'Kellerabdichtung bei drückendem Wasser', text: 'Immer WU prüfen.', stichworte: 'Abdichtung, Keller', kapitel: 'Ausführung' });
  const e2 = z('e2', { titel: 'Fenster vor Putz einbauen', text: 'Anschlussfugen.', stichworte: 'Fenster' });
  const e3 = z('e3', { titel: 'Abdichtung Balkon', text: 'ungeprüft', stichworte: 'Abdichtung' });
  const pr = [{ werte: { eintrag: 'e1', fassung: fassung(e1.werte), am: '2026-11-01' } as never }, { werte: { eintrag: 'e2', fassung: fassung(e2.werte), am: '2026-11-01' } as never },
    { werte: { eintrag: 'e3', fassung: 'alt', am: '2026-11-01' } as never }];
  const h = wikiHinweise([e1, e2, e3], pr, ['Abdichtungsarbeiten', 'Bauwerksabdichtung Keller']);
  assert.deepEqual(h.map((x) => x.id), ['e1']);   // e3 nicht geprüft (Fassung geändert), e2 passt nicht
  assert.deepEqual(wikiHinweise([e1, e2], pr, ['liefern und einbauen']), []);   // Füllwörter zählen nicht
});

test('Frühere Mängel: passend, beste und neueste zuerst', () => {
  const b = { b1: z('b1', { datum: '2026-05-02', nummer: 7 }), b2: z('b2', { datum: '2026-09-10', nummer: 12 }) };
  const e = [z('m1', { art: 'mangel', text: 'Abdichtung am Sockel undicht', bericht: 'b1', projekt: 'p1' }),
    z('m2', { art: 'mangel', text: 'Sockelabdichtung fehlt', bericht: 'b2', projekt: 'p1' }),
    z('n1', { art: 'notiz', text: 'Abdichtung besprochen', bericht: 'b2', projekt: 'p1' }),
    z('m3', { art: 'mangel', text: 'Fliesen hohl', bericht: 'b2', projekt: 'p1' })];
  const m = fruehereMaengel(e, b, () => 'Tierheim', 'Abdichtung Sockel');
  assert.deepEqual(m.map((x) => x.id), ['m1', 'm2']);
  assert.equal(m[0]!.bericht, '7'); assert.equal(m[0]!.projekt, 'Tierheim');
});
