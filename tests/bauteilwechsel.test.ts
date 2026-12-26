// Was sich an einer Wand ändert, die bleibt: Bestandsplan und Planung Schicht für Schicht verglichen (26.12.2026).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Werte } from '../src/kern/modell';
import { bauteilwechsel, neueAussendaemmung, wechselHerstellen, wechselRueckbau } from '../src/module/gebaeudewissen/bauteilwechsel';

const auf = (...l: [string, number | null, boolean?][]) => ({ name: 'Wand', fest: [], schichten: l.map(([material, dicke, mit], i) => ({ id: `s${i}`, werte: { material, dicke, reihe: i + 1, ...(mit ? { teile: '[["P",1]]' } : {}) } as Werte })) });
const kurz = (a: ReturnType<typeof auf>, b: ReturnType<typeof auf>) => { const w = bauteilwechsel(a, b), t = (l: typeof w.kommt) => l.map((s) => String(s.werte.material)); return [t(w.geht), t(w.kommt), w.ganz]; };
const heute = auf(['Außenputz', 2], ['Mauerwerk', 36.5], ['Innenputz', 1.5]);

test('Bauteilwechsel: gedämmt wird außen – die Wand bleibt, der alte Putz geht, wenn die Planung ihn nicht mehr zeigt', () => {
  assert.deepEqual(kurz(heute, auf(['Oberputz', 1], ['EPS 035', 16], ['Außenputz', 2], ['Mauerwerk', 36.5], ['Innenputz', 1.5])), [[], ['Oberputz', 'EPS 035'], false]);
  assert.deepEqual(kurz(heute, auf(['Oberputz', 1], ['EPS 035', 16], ['Mauerwerk', 36.5], ['Innenputz', 1.5])), [['Außenputz'], ['Oberputz', 'EPS 035'], false]);
  // mit Vorlage aus dem Baukasten heißt dieselbe Wand anders
  assert.deepEqual(kurz(heute, auf(['Wärmedämmung außen: WDVS EPS 035, 16 cm', 16, true], ['Tragschicht: Kalksand-Plansteine d = 36,5 cm', 36.5, true], ['Innenseite: Gipsputz 15 mm', 1.5, true])), [['Außenputz'], ['Wärmedämmung außen: WDVS EPS 035, 16 cm'], false]);
  assert.deepEqual(kurz(heute, heute), [[], [], false]);
});
test('Bauteilwechsel: Was vor einer geänderten Schicht liegt, geht mit; ist nichts gleich, wird die Wand ersetzt', () => {
  const alt = auf(['Oberputz', 1], ['EPS 035', 6], ['Kalksandstein', 24], ['Innenputz', 1.5]);
  assert.deepEqual(kurz(alt, auf(['Oberputz', 1], ['EPS 035', 16], ['Kalksandstein', 24], ['Innenputz', 1.5])), [['Oberputz', 'EPS 035'], ['Oberputz', 'EPS 035'], false]);
  assert.deepEqual(kurz(alt, auf(['Oberputz', 1], ['EPS 035', 6], ['Kalksandstein', 24], ['Holzfaser', 6], ['Lehmputz', 1.5])), [['Innenputz'], ['Holzfaser', 'Lehmputz'], false]);
  assert.deepEqual(kurz(alt, auf(['Stahlbeton', 20])).at(-1), true);
  // ein anderer Stein ist nicht dieselbe Wand
  assert.equal(bauteilwechsel(auf(['Porenbeton', 24]), auf(['Kalksandstein', 24])).ganz, true);
});
test('Bauteilwechsel: Rückbau mit der Variante für das alte WDVS, Herstellen nennt auch, was noch keine Position hat', () => {
  const o = (k: string, deckt: string[], material: string, bis: number) => ({ k, t: k, std: true, teile: [[k, 1]] as [string, number][], deckt, material, bis });
  const fassade = { code: '394.07', fest: [], schichten: [{ name: 'Fassade', optionen: [o('EPS10', ['wdvs_daemmung', 'wdvs_putz'], 'eps', 10), o('EPS20', ['wdvs_daemmung', 'wdvs_putz'], 'eps', 20)] }] }, putz = { code: '394.10', fest: [], schichten: [{ name: 'Putz', optionen: [{ k: 'AP', t: 'Außenputz', std: true, teile: [['AP', 1]] as [string, number][], deckt: ['aussenputz'] }] }] };
  const V = [putz, fassade] as unknown as Parameters<typeof wechselRueckbau>[3], alt = auf(['Oberputz', 1], ['EPS 035', 12], ['Kalksandstein', 24]), w = bauteilwechsel(alt, auf(['Klinkerriemchen', 1.5], ['Kalksandstein', 24]));
  assert.deepEqual(wechselRueckbau({ art: 'aussenwand', einheit: 'm2' }, alt, w, V).map((x) => x.teile), [[['EPS20', 1]]]);
  assert.deepEqual(wechselHerstellen(w), [{ stelle: 'neu0', text: 'Klinkerriemchen', teile: [] }]);
  assert.deepEqual(wechselRueckbau({ art: 'aussenwand', einheit: 'm2' }, heute, bauteilwechsel(heute, auf(['EPS 035', 16], ['Mauerwerk', 36.5], ['Innenputz', 1.5])), V).map((x) => x.teile), [[['AP', 1]]]);
});
test('Bauteilwechsel: neue Dämmung außen – ihre Dicke bestimmt die Fensterbänke; Dämmung innen und eine ersetzte Wand brauchen keine', () => {
  const cm = (nach: ReturnType<typeof auf>, von = heute) => neueAussendaemmung(nach, bauteilwechsel(von, nach));
  assert.equal(cm(auf(['Oberputz', 1], ['EPS 035', 16], ['Außenputz', 2], ['Mauerwerk', 36.5], ['Innenputz', 1.5])), 16);
  assert.equal(cm(auf(['Außenputz', 2], ['Mauerwerk', 36.5], ['Holzfaser', 6], ['Lehmputz', 1.5])), 0);
  assert.equal(cm(auf(['EPS 035', 16], ['Stahlbeton', 20])), 0);
  assert.equal(cm(heute), 0);
});
