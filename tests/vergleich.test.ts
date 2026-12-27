// Zustandsvergleich auf Bauteilvorlagen – mit erfundenen Vorlagen (keine Katalog- oder Kundendaten).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leistungen, vergleiche, vergleicheLagen, type Aufbauzustand, type Bauteilvergleich, type Lage } from '../src/module/gebaeudewissen/vergleich';
import type { VorlageDaten } from '../src/module/gebaeudemodell/baukasten';

/** Alles, was zurückzubauen ist */
const rueckbauten = (v: Bauteilvergleich) => v.schichten.flatMap((s) => (s.rueckbau ? [s.rueckbau] : []));
const wand: VorlageDaten = {
  fest: [['G.1', 1]],
  schichten: [
    { name: 'Außenputz', optionen: [{ k: 'KZ', t: 'Kalkzementputz', teile: [['P.1', 1]] }, { k: 'Si', t: 'Silikonharzputz', teile: [['P.2', 1]] }] },
    { name: 'Dämmung', optionen: [{ k: '', t: 'ohne', teile: [] }, { k: '14', t: 'EPS 14 cm', teile: [['D.14', 1], ['D.Z', 0.1]] }, { k: '20', t: 'EPS 20 cm', teile: [['D.20', 1], ['D.Z', 0.1]] }] },
    { name: 'Tragschicht', optionen: [{ k: 'Mw', t: 'Mauerwerk 30', teile: [['M.30', 1]] }] },
    { name: 'Innenputz', optionen: [{ k: 'Gi', t: 'Gipsputz', teile: [['I.1', 1]] }] },
  ],
};
const fenster: VorlageDaten = { fest: [['F.A', 1]], schichten: [{ name: 'Fenster', optionen: [{ k: '2', t: 'Zweifachverglasung', teile: [['F.2', 1]] }, { k: '3', t: 'Dreifachverglasung', teile: [['F.3', 1]] }] }] };
const z = (vorlage: string, daten: VorlageDaten, wahl: number[]): Aufbauzustand => ({ vorlage, daten, wahl });

test('Vergleich: Gleicher Aufbau in Bestand und Ziel – nichts zu tun', () => {
  const v = vergleiche(z('W', wand, [0, 0, 0, 0]), z('W', wand, [0, 0, 0, 0]));
  assert.equal(v.bauteil, 'bleibt');
  assert.deepEqual(leistungen(v), []);
  assert.deepEqual(rueckbauten(v), []);
});

test('Vergleich: Dämmung kommt dazu, Putz wird ersetzt – Mauerwerk und Innenputz bleiben', () => {
  const v = vergleiche(z('W', wand, [0, 0, 0, 0]), z('W', wand, [1, 1, 0, 0]));
  assert.equal(v.bauteil, 'geaendert');
  assert.deepEqual(v.schichten.map((s) => s.aenderung), ['ersetzt', 'neu', 'bleibt', 'bleibt']);
  assert.deepEqual(leistungen(v), [['P.2', 1], ['D.14', 1], ['D.Z', 0.1]]);
  assert.deepEqual(rueckbauten(v), [{ schicht: 'Außenputz', variante: 'Kalkzementputz' }]);
  assert.deepEqual(v.fest, [], 'feste Positionen der Vorlage nur bei neuem oder ganz ersetztem Bauteil');
});

test('Vergleich: Vorhandene Dämmung wird durch dickere ersetzt – die alte muss weg', () => {
  const v = vergleiche(z('W', wand, [1, 1, 0, 0]), z('W', wand, [1, 2, 0, 0]));
  assert.deepEqual(v.schichten.map((s) => s.aenderung), ['erneuert', 'ersetzt', 'bleibt', 'bleibt'], 'der Putz davor muss mit weg und wieder neu');
  assert.equal(v.schichten[0]!.wegen, 'Dämmung');
  assert.deepEqual(rueckbauten(v), [{ schicht: 'Außenputz', variante: 'Silikonharzputz' }, { schicht: 'Dämmung', variante: 'EPS 14 cm' }]);
  assert.deepEqual(leistungen(v), [['P.2', 1], ['D.20', 1], ['D.Z', 0.1]]);
  const ohne = vergleiche(z('W', wand, [1, 1, 0, 0]), z('W', wand, [1, 2, 0, 0]), { ohne: ['Außenputz'] });
  assert.deepEqual(ohne.schichten.map((s) => s.aenderung), ['bleibt', 'ersetzt', 'bleibt', 'bleibt'], 'der Bearbeiter kann die Schicht herausnehmen');
  const innen = vergleiche(z('W', wand, [1, 1, 0, 0]), z('W', wand, [1, 2, 0, 0]), { seite: 'innen' });
  assert.deepEqual(innen.schichten.map((s) => s.aenderung), ['bleibt', 'ersetzt', 'erneuert', 'erneuert'], 'von innen gearbeitet: alles davor');
});

test('Vergleich: Dämmung entfällt ersatzlos', () => {
  const v = vergleiche(z('W', wand, [0, 1, 0, 0]), z('W', wand, [0, 0, 0, 0]));
  assert.equal(v.schichten[0]!.aenderung, 'erneuert');
  assert.deepEqual(v.schichten[1], { id: 'W:1', schicht: 'Dämmung', aenderung: 'entfaellt', bestand: 'EPS 14 cm', ziel: '', leisten: [], rueckbau: { schicht: 'Dämmung', variante: 'EPS 14 cm' } });
});

test('Vergleich: Andere Vorlage – das Bauteil wird ganz ersetzt', () => {
  const alt: VorlageDaten = { fest: [], schichten: [{ name: 'Fenster', optionen: [{ k: 'H', t: 'Holzfenster einfach', teile: [['F.H', 1]] }] }] };
  const v = vergleiche(z('F-alt', alt, [0]), z('F', fenster, [1]));
  assert.equal(v.bauteil, 'ersetzt');
  assert.deepEqual(leistungen(v), [['F.A', 1], ['F.3', 1]]);
  assert.deepEqual(rueckbauten(v), [{ schicht: 'Fenster', variante: 'Holzfenster einfach' }]);
});

test('Vergleich: Ohne Bestand ist alles neu (Neubau, Ausbau), ohne Ziel entfällt alles (Abbruch)', () => {
  const neu = vergleiche(null, z('W', wand, [1, 2, 0, 0]));
  assert.equal(neu.bauteil, 'neu');
  assert.deepEqual(leistungen(neu), [['G.1', 1], ['P.2', 1], ['D.20', 1], ['D.Z', 0.1], ['M.30', 1], ['I.1', 1]]);
  assert.deepEqual(rueckbauten(neu), []);
  const weg = vergleiche(z('W', wand, [0, 0, 0, 0]), null);
  assert.equal(weg.bauteil, 'entfaellt');
  assert.deepEqual(leistungen(weg), []);
  assert.equal(rueckbauten(weg).length, 3, 'drei vorhandene Schichten – „ohne“ zählt nicht');
});

test('Vergleich: Stimmigkeit – mehr Unterschied führt nie zu weniger Leistung', () => {
  const b = z('W', wand, [0, 0, 0, 0]);
  const wenig = leistungen(vergleiche(b, z('W', wand, [0, 1, 0, 0]))).length;
  const mehr = leistungen(vergleiche(b, z('W', wand, [1, 1, 0, 0]))).length;
  assert.ok(mehr >= wenig);
});

// Der Bestand steht nicht im Katalog: Schichten aus dem, was über das Haus bekannt ist; das Ziel behält sie und nimmt Neues aus einer Vorlage.
const alt = (id: string, name: string, text: string, mehr: Partial<Lage> = {}): Lage => ({ id, name, text, teile: [], ...mehr });
const putz = alt('aussenputz', 'Außenputz', 'Kalkzementputz, alt'), mauer = alt('trag', 'Tragschicht', 'Vollziegel 30 cm'), innen = alt('innenputz', 'Innenputz', 'Kalkputz, alt');

test('Vergleich: WDVS auf verputztem Altbau – der Bestand bleibt, das Neue kommt aus der Vorlage', () => {
  const neu: Lage[] = [{ id: 'wdvs:Oberfläche', name: 'Oberfläche', text: 'Silikonharzputz', teile: [], schicht: true }, { id: 'wdvs:Dämmung', name: 'Dämmung', text: 'EPS 16 cm', teile: [['D.16', 1]] },
    { id: 'wdvs:Untergrund', name: 'Untergrund', text: 'Altputz prüfen und grundieren', teile: [['U.1', 1]] }];
  const v = vergleicheLagen([putz, mauer, innen], [...neu, putz, mauer, innen]);
  assert.equal(v.bauteil, 'geaendert');
  assert.deepEqual(v.schichten.map((s) => [s.schicht, s.aenderung]), [['Oberfläche', 'neu'], ['Dämmung', 'neu'], ['Untergrund', 'neu'], ['Außenputz', 'bleibt'], ['Tragschicht', 'bleibt'], ['Innenputz', 'bleibt']]);
  assert.deepEqual(leistungen(v), [['D.16', 1], ['U.1', 1]]);
  assert.deepEqual(rueckbauten(v), [], 'außen aufgesetzt – nichts muss weg');
});

test('Vergleich: Altes WDVS geht, neues kommt – zurückzubauen sind Dämmung und ihr Putz, das Mauerwerk bleibt', () => {
  const wdvsAlt = alt('daemmung', 'Wärmedämmung außen', 'WDVS, 6 cm'), wdvsPutz = alt('wdvsputz', 'Außenputz', 'Putz des WDVS');
  const v = vergleicheLagen([wdvsPutz, wdvsAlt, putz, mauer, innen], [{ id: 'wdvs:Dämmung', name: 'Dämmung', text: 'EPS 16 cm', teile: [['D.16', 1]] }, putz, mauer, innen]);
  assert.deepEqual(v.schichten.map((s) => s.aenderung), ['neu', 'entfaellt', 'entfaellt', 'bleibt', 'bleibt', 'bleibt']);
  assert.deepEqual(rueckbauten(v).map((r) => r.variante), ['Putz des WDVS', 'WDVS, 6 cm']);
});

test('Vergleich: Kerndämmung einblasen – der Verblender bleibt zu, die Luftschicht braucht keinen Rückbau', () => {
  const verblender = alt('verblender', 'Vormauerschale', 'Verblender 11,5 cm'), luft = alt('kern', 'Luftschicht', 'Luftschicht 6 cm', { hohl: true, schicht: true });
  const kern: Lage = { id: 'kern', name: 'Kerndämmung', text: 'Einblasdämmung 6 cm', teile: [['K.6', 1]], frei: true };
  const v = vergleicheLagen([verblender, luft, mauer, innen], [verblender, kern, mauer, innen]);
  assert.deepEqual(v.schichten.map((s) => s.aenderung), ['bleibt', 'ersetzt', 'bleibt', 'bleibt']);
  assert.deepEqual(rueckbauten(v), []);
  // ohne „frei“ (Dämmplatten statt Einblasen) müsste der Verblender weg und wieder her
  const platten = vergleicheLagen([verblender, luft, mauer, innen], [verblender, { ...kern, frei: false }, mauer, innen]);
  assert.equal(platten.schichten[0]!.aenderung, 'erneuert');
});
