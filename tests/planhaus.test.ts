// Was ein Plan des ganzen Gebäudes über das Haus sagt (25.12.2026): Geschosse, Grundfläche, Dach, Keller – nur, was sich eindeutig ergibt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hausLesen, type PlanHaus } from '../src/module/gebaeudewissen/planhaus';
import { faelleAus, gebaeudeMitAussagen, hausAus } from '../src/module/gebaeudewissen/haus';
import { bauzeit, haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import { HAUSMASS } from '../src/module/gebaeudewissen/hausmass';
import type { BelegDaten } from '../src/module/gebaeudewissen/aussagen';
import type { Werte } from '../src/kern/modell';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
const HK = haeufigkeitenAus(haeufig.eintraege.map((e) => e.werte as Werte));

/** Ein Haus aus Geschossen: Name, Ebene, Umriss (0: keine Wände), Räume, Wandfläche; dazu Dachflächen als [Neigung, Richtung]. */
function haus(geschosse: [name: string, ebene: number, flaeche: number, raeume: number, wand?: number][], dach: [number, number | null][] = [], mehr: PlanHaus['bauteile'] = []): PlanHaus {
  return { geschosse: geschosse.map(([name, ebene, flaeche]) => ({ kennung: name, name, ebene, flaeche: flaeche || null })), raeume: geschosse.flatMap(([name, , , n]) => Array.from({ length: n }, () => ({ geschoss: name }))),
    bauteile: [...geschosse.flatMap(([name, , flaeche, , wand]) => (flaeche ? [{ art: 'aussenwand', geschoss: name, menge: wand ?? 100 }] : [])), ...dach.map(([neigung, richtung]) => ({ art: 'dach', geschoss: null, menge: 60, neigung, richtung })), ...mehr] };
}
const SATTEL: [number, number][] = [[35, 270], [35, 90]];

test('Plan des ganzen Hauses: volle Geschosse, Grundfläche, kaltes Dach, Keller', () => {
  assert.deepEqual(hausLesen(haus([['KG', -1, 89, 4], ['EG', 0, 89.25, 5], ['OG', 1, 89, 5], ['DG', 2, 0, 0]], SATTEL)), { [HAUSMASS.grund]: 89.25, keller_da: 'ja', geschosszahl: 2, dach_oben: 'kalt', dachform: 'sattel' });
  // Räume unter dem Dach: ausgebaut; Wände ohne Räume, während die übrigen Geschosse Räume haben: kalt; hat der Plan gar keine Räume, sagt er dazu nichts
  assert.deepEqual(hausLesen(haus([['EG', 0, 90, 5], ['DG', 1, 90, 3, 40]], SATTEL)), { [HAUSMASS.grund]: 90, geschosszahl: 1, dach_oben: 'ausgebaut', dachform: 'sattel' });
  assert.equal(hausLesen(haus([['EG', 0, 90, 5], ['Dachgeschoss', 1, 90, 0, 40]], SATTEL)).dach_oben, 'kalt');
  assert.equal(hausLesen(haus([['EG', 0, 90, 0], ['Dachgeschoss', 1, 90, 0, 40]], SATTEL)).dach_oben, undefined);
  // ohne Keller, mit Bodenplatte; ohne Bodenplatte bleibt offen, was darunter liegt
  assert.equal(hausLesen(haus([['EG', 0, 90, 5]], SATTEL, [{ art: 'bodenplatte', geschoss: 'EG', menge: 90 }])).unter_eg, 'kein_keller');
  assert.deepEqual(Object.keys(hausLesen(haus([['EG', 0, 90, 5]], SATTEL))).filter((k) => /keller|unter/.test(k)), []);
});

test('Plan des ganzen Hauses: was nicht eindeutig ist, bleibt offen', () => {
  // flaches Dach; ein flach geneigtes sagt nichts; die Formen
  assert.deepEqual(hausLesen(haus([['EG', 0, 90, 5], ['1. OG', 1, 90, 5]], [[0, null]])), { [HAUSMASS.grund]: 90, geschosszahl: 2, dach_oben: 'nichts', dachform: 'flach' });
  assert.deepEqual(hausLesen(haus([['EG', 0, 90, 5]], [[10, 90]])), { [HAUSMASS.grund]: 90, geschosszahl: 1 });
  assert.equal(hausLesen(haus([['EG', 0, 90, 5]], [[20, 90]])).dachform, 'pult'); assert.equal(hausLesen(haus([['EG', 0, 90, 5]], SATTEL)).dach_oben, 'kalt'); assert.equal(hausLesen(haus([['EG', 0, 90, 0]], SATTEL)).dach_oben, undefined);   // ohne Räume im Plan sagt ihr Fehlen nichts
  assert.equal(hausLesen(haus([['EG', 0, 90, 5]], [[35, 0], [35, 90], [35, 180], [35, 270]])).dachform, 'walm');
  assert.equal(hausLesen(haus([['EG', 0, 90, 5]], [[35, 0], [35, 90]])).dachform, undefined);
  // das oberste Geschoss ist kleiner (Staffel?) oder hat viel weniger Wand (unter dem Dach?): Ob es ein volles ist, sagt der Plan nicht
  assert.deepEqual(hausLesen(haus([['EG', 0, 90, 5], ['1. OG', 1, 60, 3]], [[0, null]])), { [HAUSMASS.grund]: 90 });
  assert.equal(hausLesen(haus([['EG', 0, 90, 5], ['1. OG', 1, 90, 3, 45]], SATTEL)).geschosszahl, undefined);
  // ein Geschoss fehlt, oder es gibt eines doppelt (zwei Bauteile nebeneinander): keine Aussage zum Haus
  assert.deepEqual(hausLesen(haus([['EG', 0, 90, 5], ['2. OG', 2, 90, 5]], SATTEL)), {}); assert.deepEqual(hausLesen(haus([['EG', 0, 90, 5], ['EG Anbau', 0, 40, 2]], SATTEL)), {});
  assert.deepEqual(hausLesen(haus([])), {});
});

test('Was der Plan zum Haus sagt, geht in die Rechnung: Geschosse, Größe, weniger mögliche Fälle', () => {
  const zeile = (eigenschaft: string, w: number | string, beleg = 'plan') => ({ id: `${eigenschaft}-${beleg}`, werte: { gebaeude: 'h', eigenschaft, zustand: 'bestand', beleg, ...(typeof w === 'number' ? { zahl: w } : { wort: w }) } as Werte });
  const belege = new Map<string, BelegDaten>([['plan', { stufe: 'B', quelle: 'haus.ifc', kennung: 'ifc:1' }], ['hand', { stufe: 'B', quelle: 'Angabe im Bauportal' }]]);
  const jahr = zeile('baujahr', 1961, 'hand'), g = { nutzung: 'mfh', name: 'Haus' } as Werte, ausPlan = Object.entries(hausLesen(haus([['KG', -1, 89, 4], ['EG', 0, 89, 5], ['OG', 1, 89, 5], ['DG', 2, 0, 0]], SATTEL))).map(([e, w]) => zeile(e, w as number | string));
  // ohne den Plan reicht es nicht für eine Schätzung – mit ihm sind Größe und Geschosse bekannt
  assert.equal(hausAus(g, 'h', [jahr], belege, null, HK), null); assert.ok(hausAus(g, 'h', [jahr, ...ausPlan], belege, null, HK));
  // Dach gesagt, Keller vorhanden: offen bleibt nur, ob er beheizt ist
  assert.ok(bauzeit(1961)); const faelle = faelleAus(g, [jahr, ...ausPlan], true, HK);
  assert.deepEqual(faelle.map((f) => f.wahl.unter_eg).sort(), ['keller_kalt', 'keller_warm']); assert.ok(faelle.every((f) => !f.wahl.dach_oben));
  assert.ok(faelleAus(g, [jahr], true, HK).some((f) => f.wahl.unter_eg === 'kein_keller'));
  // wer das Haus im Ganzen beschreibt, liest dasselbe
  assert.deepEqual([gebaeudeMitAussagen(g, [jahr, ...ausPlan], belege, 'ziel')].map((x) => [x.geschosszahl, x.dach_oben, x.keller]), [[2, 'kalt', 'vorhanden']]);
});
