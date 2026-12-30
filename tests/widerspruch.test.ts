// Widersprüche und Lücken zum Haus (module/gebaeudewissen/widerspruch.ts, unterlagen.ts) – gerechnet, nicht von der KI.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { BelegDaten } from '../src/module/gebaeudewissen/aussagen';
import { fehlendeAngaben, ueblichFrage } from '../src/module/gebaeudewissen/unterlagen';
import { widersprueche } from '../src/module/gebaeudewissen/widerspruch';

const belege = new Map<string, BelegDaten>([['mail', { stufe: 'B', quelle: 'Mail' }], ['akte', { stufe: 'B', quelle: 'Bauakte' }], ['mass', { stufe: 'A', quelle: 'Aufmaß' }], ['neu', { stufe: 'B', quelle: 'Bauakte neu', loestAb: ['akte'] }], ['schaetzung', { stufe: 'D', quelle: 'geschätzt' }], ['bib', { stufe: 'C', quelle: 'IWU', kennung: 'bibliothek:x' }]]);
const zeile = (id: string, eigenschaft: string, zahl: number, beleg: string, seq: number, zustand = 'bestand') => ({ id, seq, werte: { gebaeude: 'g', eigenschaft, zahl, beleg, zustand } });

test('zwei gleich gut belegte Quellen sagen Verschiedenes: Die jüngere gilt und steht vorn', () => {
  const l = widersprueche([zeile('1', 'baujahr', 1958, 'akte', 1), zeile('2', 'baujahr', 1962, 'mail', 2)], belege);
  assert.deepEqual(l.map((x) => [x.eigenschaft, x.zustand, x.aussagen.map((a) => a.wert)]), [['baujahr', 'bestand', [1962, 1958]]]);
});
test('kein Widerspruch: gleicher Wert, stärkerer Beleg, neuer Stand derselben Quelle, Annahme, anderer Zustand, zwei Schätzungen', () => {
  const nichts = (...z: ReturnType<typeof zeile>[]) => assert.deepEqual(widersprueche(z, belege), []);
  nichts(zeile('1', 'baujahr', 1958, 'akte', 1), zeile('2', 'baujahr', 1958, 'mail', 2));
  nichts(zeile('1', 'dicke_cm', 24, 'akte', 1), zeile('2', 'dicke_cm', 30, 'mass', 2));
  nichts(zeile('1', 'dicke_cm', 24, 'akte', 1), zeile('2', 'dicke_cm', 30, 'neu', 2));
  nichts(zeile('1', 'dicke_cm', 24, 'akte', 1), zeile('2', 'dicke_cm', 30, 'bib', 2));
  nichts(zeile('1', 'daemmung_cm', 4, 'akte', 1), zeile('2', 'daemmung_cm', 16, 'mail', 2, 'ziel'));
  nichts(zeile('1', 'dicke_cm', 24, 'schaetzung', 1), zeile('2', 'dicke_cm', 30, 'schaetzung', 2));
});
test('was fehlt: alles Ungesagte – die Dämmdicke nur, wo gedämmt ist', () => {
  const offen = fehlendeAngaben(new Map<string, unknown>([['baujahr', 1958], ['gedaemmt', 'nein'], ['dach_gedaemmt', 'ja']]));
  assert.ok(offen.includes('verglasung') && offen.includes('heizung') && offen.includes('bauart') && offen.includes('dach_daemmung_cm'));
  assert.ok(!offen.includes('baujahr') && !offen.includes('daemmung_cm') && !offen.includes('kd_daemmung_cm') && offen.includes('kd_gedaemmt'));
});
test('die Frage ans Internet nennt nur Frage, Gebäudeart, Bauzeit, Land und Antworten', () => {
  assert.equal(ueblichFrage({ frage: 'Woraus ist die Kellerdecke?', antworten: ['Stahlbeton', 'Kappendecke'], bauzeit: '1958', art: 'Einfamilienhaus', land: 'Nordrhein-Westfalen' }), 'Frage: Woraus ist die Kellerdecke?\nGebäudeart: Einfamilienhaus\nBauzeit: 1958\nBundesland: Nordrhein-Westfalen\nMögliche Antworten: Stahlbeton; Kappendecke');
  assert.ok(!/Bundesland|Gebäudeart/.test(ueblichFrage({ frage: 'x', antworten: ['a'], bauzeit: '1958' })));
});
