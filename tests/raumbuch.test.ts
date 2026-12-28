// Raumbuch (Boden, Wand, Decke je Raum → Bauteile) und Grundriss (Flächen ohne Raum, Punkt im Vieleck): die reinen Rechnungen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RAUMBUCH, raumart, raumbuchBauteile, raumFlaeche, vorschlag } from '../src/module/gebaeudemodell/raumbuch';
import { abgleich } from '../src/kern/abgleich';
import type { Werte } from '../src/kern/modell';
import { gebaeudemodell } from '../src/module/gebaeudemodell/beipackzettel';
import { raumleistungLesen, raumleistungen, wechsel, type Vergleichsaufbau } from '../src/module/gebaeudewissen/raumvergleich';
import { postenAus } from '../src/module/baukosten/rechnen';
import { abbruchVon } from '../src/module/gebaeudewissen/abbruch';
import { abbruchVorlagen, bodenFliese, bodenParkett, bodenTeppich, rueckbauRaum } from './wissendaten';
import { imVieleck, ohneRaumLesen, punktLesen } from '../src/module/gebaeudemodell/grundriss';

test('Raumart und Vorschlag aus dem Namen (wie bisher)', () => {
  assert.equal(raumart('Bad OG'), 'Bad/WC');
  assert.equal(raumart('Küche'), 'Küche');
  assert.equal(raumart('Abstellraum'), 'Keller/Technik');
  assert.equal(raumart('Raum'), 'Raum');
  assert.deepEqual(vorschlag('Bad'), { boden: '353.09', wand: '345.02', decke: '354.01', fliesen: 'raumhoch' });
  assert.equal(vorschlag('Gäste-WC').fliesen, '120');   // WC: Fliesen bis 1,20 m
});

test('Fläche je Teil: Wand = Umfang × Höhe, Fliesen anteilig', () => {
  const r = { flaeche: 12, umfang: 14, hoehe: 2.5 };
  assert.equal(raumFlaeche(r, 'boden'), 12);
  assert.equal(raumFlaeche(r, 'wand'), 35);
  assert.equal(raumFlaeche({ ...r, fliesen: '120' }, 'wand'), 14 * 1.2);
  assert.equal(raumFlaeche({ ...r, fliesen: 'spritz' }, 'wand'), 4);
  assert.equal(raumFlaeche({ flaeche: 12 }, 'wand'), null);   // ohne Umfang keine Wandfläche
});

test('Bauteile aus dem Raumbuch: je Teil und Aufbau eine Zeile, Abgleich nur mit dem Nötigen', () => {
  const raeume: { werte: Werte }[] = [{ werte: { nummer: 'EG.02', flaeche: 10, boden: 'a1', decke: 'd1' } }, { werte: { nummer: 'EG.01', flaeche: 5.5, boden: 'a1', wand: 'w1', hoehe: 2.5 } }];
  const soll = raumbuchBauteile(raeume, (id) => ({ a1: 'Parkett', d1: 'Putz', w1: 'Fliesen' })[id] ?? '');
  assert.deepEqual(soll.map((s) => [s.kennung, s.werte.name, s.werte.menge, s.werte.abmessung]), [
    ['raumbuch:boden:a1', 'Böden: Parkett', 15.5, 'EG.01, EG.02'],
    ['raumbuch:decke:d1', 'Decken: Putz', 10, 'EG.02'],
    ['raumbuch:wand:w1', 'Wände: Fliesen', 0, 'EG.01 (1 ohne Umfang)'],
  ]);
  const vorhanden = [{ id: 'x', werte: { kennung: 'raumbuch:boden:a1', ...soll[0]!.werte, menge: 9 } }, { id: 'y', werte: { kennung: 'raumbuch:boden:alt' } }, { id: 'z', werte: { kennung: 'ifc-wand' } }];
  // abgeglichen wird mit den Zeilen aus dem Raumbuch (so liest sie der Server) – was nicht von dort stammt, bleibt
  const d = abgleich(soll, vorhanden.filter((z) => z.werte.kennung.startsWith(RAUMBUCH)));
  assert.deepEqual(d.aendern, [{ id: 'x', werte: { menge: 15.5 } }]);
  assert.deepEqual(d.loeschen, ['y']);
  assert.equal(d.anlegen.length, 2);
});

test('Grundriss: Flächen ohne Raum, Punkt, Punkt im Vieleck', () => {
  assert.deepEqual(ohneRaumLesen('[{"k":"a","p":[1,2],"art":"schacht"},{"x":1}]'), [{ k: 'a', p: [1, 2], art: 'schacht' }]);
  assert.deepEqual(ohneRaumLesen('kaputt'), []);
  assert.deepEqual(punktLesen('1.5,2'), [1.5, 2]);
  assert.equal(punktLesen(''), null);
  const u = [[0, 0], [4, 0], [4, 3], [0, 3]];
  assert.ok(imVieleck([1, 1], u) && !imVieleck([5, 1], u));
});

test('Raumbuch je Zustand (Entscheidung 23.12.2026): was bleibt, ist Bestand; geplant anders als im Bestand ist neu, der bisherige Aufbau Abbruch', () => {
  const raum = (nummer: string, flaeche: number, teile?: Record<string, { bestand: string | null; ziel: string | null }>, feld: Record<string, string> = {}) => ({ werte: { nummer, flaeche, hoehe: 2.5, umfang: 10, ...feld }, ...(teile ? { teile } : {}) });
  const soll = raumbuchBauteile([
    raum('1.01', 4.8, { boden: { bestand: 'alt', ziel: 'neu' }, decke: { bestand: 'putz', ziel: 'putz' } }, { zustand: 'bestand' }),   // Bad (gibt es im Bestand): neuer Boden, Decke bleibt
    raum('1.02', 3.9, { boden: { bestand: null, ziel: 'neu' }, decke: { bestand: null, ziel: 'putz' } }),      // Bad 2: nur geplant
    raum('1.03', 12, undefined, { boden: 'neu' }),                                                              // von früher: nur das Feld – zählt als neu
    // der Zustand des Raums selbst (aus „gibt es“, 23.12.2026): Ein Raum, den es geplant nicht mehr gibt, verliert seinen Bestand;
    // ein Raum, zu dem „gibt es“ nicht gesagt ist, zählt als neu – dort entfällt nichts
    raum('1.04', 5, { boden: { bestand: 'alt', ziel: 'alt' }, decke: { bestand: 'putz', ziel: 'putz' } }, { zustand: 'abbruch' }),
    raum('1.05', 2, { boden: { bestand: 'alt', ziel: 'neu' } }),
  ], (id) => ({ alt: 'Fliese im Mörtelbett', neu: 'Fliese auf Abdichtung', putz: 'Putz, Anstrich' })[id] ?? '');
  assert.deepEqual(soll.map((z) => [z.kennung, z.werte.zustand, z.werte.menge, z.werte.abmessung]), [
    [`${RAUMBUCH}boden:alt:abbruch`, 'abbruch', 9.8, '1.01, 1.04'],
    [`${RAUMBUCH}boden:neu`, '', 22.7, '1.01, 1.02, 1.03, 1.05'],
    [`${RAUMBUCH}decke:putz`, '', 3.9, '1.02'],
    [`${RAUMBUCH}decke:putz:abbruch`, 'abbruch', 5, '1.04'],
    [`${RAUMBUCH}decke:putz:bestand`, 'bestand', 4.8, '1.01'],
  ]);
});

test('Wand gefliest und übrige Wand sind zwei Flächen (Entscheidung 23.12.2026): Fliesen bis 1,20 m – der Rest hat seinen eigenen Aufbau', () => {
  const bad = { nummer: '1.01', flaeche: 4.8, hoehe: 2.5, umfang: 10, fliesen: '120' };
  assert.deepEqual([raumFlaeche(bad, 'wand'), raumFlaeche(bad, 'wand_rest'), raumFlaeche({ ...bad, fliesen: '' }, 'wand_rest'), raumFlaeche({ ...bad, fliesen: 'spritz' }, 'wand_rest'), raumFlaeche({ ...bad, umfang: null }, 'wand_rest')], [12, 13, 0, 21, null]);
  const soll = raumbuchBauteile([{ werte: { ...bad, zustand: 'bestand' }, teile: { wand: { bestand: null, ziel: 'fliese' }, wand_rest: { bestand: 'putz', ziel: 'putz' } } },
    { werte: { ...bad, nummer: '1.02', fliesen: '' }, teile: { wand: { bestand: null, ziel: 'fliese' }, wand_rest: { bestand: null, ziel: 'putz' } } }], (id) => id);
  assert.deepEqual(soll.map((z) => [z.kennung, z.werte.name, z.werte.zustand, z.werte.menge, z.werte.abmessung]), [
    [`${RAUMBUCH}wand_rest:putz:bestand`, 'Wände, übrige: putz', 'bestand', 13, '1.01'],   // im ganz gefliesten Raum 1.02 gibt es keine übrige Wand
    [`${RAUMBUCH}wand:fliese`, 'Wände: fliese', '', 37, '1.01, 1.02'],
  ]);
});

test('Raumbuch: je Sammelzeile die Belege ihrer Eingänge – daraus der schwächste an Menge und Aufbau (Entscheidung 23.12.2026)', () => {
  const soll = raumbuchBauteile([
    { werte: { nummer: '1', flaeche: 10, hoehe: 2.5, umfang: 12, zustand: 'bestand', fliesen: '120' }, beleg: { flaeche: 'aufmass', hoehe: 'plan', umfang: 'aufmass', fliesen: 'foto' },
      teile: { boden: { bestand: 'alt', ziel: 'neu', belege: { bestand: 'aufmass', ziel: 'entwurf' } }, wand: { bestand: 'putz', ziel: 'putz', belege: { bestand: 'foto', ziel: 'foto' } } } },
    { werte: { nummer: '2', flaeche: 5, zustand: '' }, beleg: { flaeche: 'plan' }, teile: { boden: { bestand: null, ziel: 'neu', belege: { bestand: null, ziel: 'entwurf' } } } },
    { werte: { nummer: '3', flaeche: 7, boden: 'frueher' } },                                                       // Werte von früher: ohne Beleg
    { werte: { nummer: '4', zustand: '' }, teile: { decke: { bestand: null, ziel: 'neu', belege: { bestand: null, ziel: 'entwurf' } } } },   // keine Fläche: die Menge ist unvollständig
  ], (id) => id);
  assert.deepEqual(Object.fromEntries(soll.map((z) => [z.kennung.replace(RAUMBUCH, ''), [z.eingaenge.menge, z.eingaenge.aufbau]])), {
    'boden:alt:abbruch': [['aufmass'], ['aufmass']], 'boden:neu': [['aufmass', 'plan'], ['entwurf', 'entwurf']], 'boden:frueher': [[null], [null]],
    'wand:putz:bestand': [['aufmass', 'plan', 'foto'], ['foto']], 'decke:neu': [[null], ['entwurf']] });
});

const alsAufbau = (name: string, zeilen: Werte[]): Vergleichsaufbau => ({ name, fest: [], schichten: zeilen.map((werte, i) => ({ id: `${name}${i}`, werte: { ...werte, reihe: i + 1 } })) });
test('Bodenaufbau: Rückbau und Herstellen je Schicht (24.12.2026) – was gleich bleibt, kostet nichts; was vor einer geänderten Schicht liegt, geht mit; was nicht erkannt wird, steht ohne Position da', () => {
  const V = Object.values(rueckbauRaum), je = (x: { teile: [string, number][] }[]) => x.flatMap((y) => y.teile.map(([c, m]) => `${c}×${m}`));
  const teppich = alsAufbau('Teppich', bodenTeppich), parkett = alsAufbau('Parkett', bodenParkett), fliese = alsAufbau('Fliese', bodenFliese);
  // Belagwechsel auf demselben Estrich: der Estrich und seine Dämmung bleiben; der Container fällt für den ganzen Rückbau einmal an
  const a = wechsel('boden', teppich, parkett, V);
  assert.deepEqual([je(a.herstellen!), je(a.rueckbau), a.rueckbau.map((x) => x.stelle)], [['PARKETT×1', 'SOCKELEI×1'], ['RTEPPICH×1', 'CONTAINER×0.02'], ['bodenbelag', 'sockelleiste']]);
  assert.deepEqual(a.rueckbau[1], { stelle: 'sockelleiste', text: 'Rückbau: Sockel Sockelleiste Kunststoff 60 mm', teile: [] });   // dafür hat dieser Katalog keine Variante
  // anderer Estrich: Sein Abbruch nimmt die Dämmschicht mit, auch wenn sie gleich geplant ist – dann bleibt nichts, der ganze Aufbau ist neu
  const b = wechsel('boden', fliese, parkett, V);
  assert.deepEqual([b.herstellen, je(b.rueckbau)], [null, ['RESTRICH10×1', 'CONTAINER×0.02', 'RFLIESE×1']]);
  // derselbe Belag auf neuem Estrich: „erneuert“ – er liegt davor, muss weg und wieder neu; die Bitumenbahn darunter bleibt
  const bahn = { material: 'Abdichtung: Bitumenbahn', teile: '[["BAHN",1]]' };
  const c = wechsel('boden', alsAufbau('Fliese', [bahn, ...bodenFliese]), alsAufbau('Fliese auf ZE 50', [bahn, bodenFliese[0]!, bodenParkett[1]!, bodenFliese[2]!]), V);
  assert.deepEqual([je(c.herstellen!), je(c.rueckbau)], [['TSD×1', 'ZE50×1', 'FLIESE×1'], ['RESTRICH10×1', 'CONTAINER×0.02', 'RFLIESE×1']]);
  // der Raum geht: alles zurück · ohne Schichten: als Ganzes, ohne Position · der geplante Aufbau führt seinen Rückbau selbst mit: keiner dazu
  assert.deepEqual([je(wechsel('boden', fliese, null, V).rueckbau), ((x) => [x.herstellen, x.rueckbau])(wechsel('boden', alsAufbau('alter Boden', []), parkett, V)), wechsel('boden', fliese, alsAufbau('erneuern', [{ material: 'Rückbau: Bodenfliesen abschlagen', teile: '[["X",1]]' }, bodenParkett[2]!]), V).rueckbau],
    [['RESTRICH10×1', 'CONTAINER×0.02', 'RFLIESE×1'], [null, [{ stelle: 'ganz', text: 'Rückbau: alter Boden', teile: [] }]], []]);
  // Wand: Der Anstrich hat keinen eigenen Rückbau; ändert sich der Putz darunter, wird er mit erneuert. Die Grundierung gehört zu dem, was darauf kommt
  const wand = (putz: string, farbe: string) => alsAufbau(putz, [{ material: 'Untergrund: Grundierung', teile: '[["GRUND",1]]' }, { material: `Putz: ${putz}`, teile: `[["${putz}",1]]` }, { material: `Oberfläche: ${farbe}`, teile: `[["${farbe}",1]]` }]);
  const w = wechsel('wand', wand('Gipsputz', 'Anstrich'), wand('Kalkputz', 'Anstrich'), V), f = wechsel('wand', wand('Gipsputz', 'Anstrich'), wand('Gipsputz', 'Silikatanstrich'), V);
  assert.deepEqual([w.herstellen, je(w.rueckbau), je(f.herstellen!), f.rueckbau], [null, ['RPUTZ×1', 'GIPS×0.018'], ['Silikatanstrich×1'], []]);
  assert.deepEqual(je(wechsel('wand', wand('Gipsputz', 'Raufaser, Anstrich'), wand('Gipsputz', 'Anstrich'), V).rueckbau), ['RTAPETE×1']);
});

test('Arbeit am Bestand (24.12.2026): Wer nur streicht oder den alten Putz ausbessert, schlägt ihn nicht ab – was der geplante Aufbau nicht nennt, bleibt; eine Schicht ohne Positionen ist an ihrem Wortlaut zu erkennen', () => {
  const V = Object.values(rueckbauRaum), putz = alsAufbau('Innenputz', [{ material: 'Untergrund: Grundierung' }, { material: 'Putz: Gipsputz 10 mm' }, { material: 'Oberfläche: Raufaser, Anstrich' }]), kurz = (x: ReturnType<typeof wechsel>) => [x.herstellen, x.rueckbau, x.schichten.filter((s) => s.was === 'bleibt').map((s) => s.stelle)];
  for (const nach of [alsAufbau('Wandanstrich erneuern', [{ material: 'Untergrund: Tiefgrund, lösemittelfreie Grundierung', teile: '[["T",1]]' }, { material: 'Anstrich: Dispersionsanstrich', teile: '[["A",1]]' }]), { name: 'Dispersionsanstrich zweimal', fest: [['A', 1]] as [string, number][], schichten: [] }])
    assert.deepEqual(kurz(wechsel('wand', putz, nach, V)), [null, [], ['untergrund', 'innenputz', 'tapete']].map((x, i) => (i === 2 && nach.schichten.length ? ['innenputz', 'tapete'] : x)), nach.name);
  assert.deepEqual(kurz(wechsel('wand', putz, alsAufbau('Putz instandsetzen', [{ material: 'Putz: Altputz in Teilflächen ausbessern', teile: '[["P",1]]' }, { material: 'Anstrich: Dispersionsanstrich', teile: '[["A",1]]' }]), V)).slice(0, 2), [null, []]);
  // ein neuer Putz ist keine Arbeit am alten: Der geht
  assert.equal(wechsel('wand', putz, alsAufbau('neu', [{ material: 'Putz: Kalkputz 15 mm', teile: '[["K",1]]' }, { material: 'Oberfläche: Anstrich', teile: '[["A",1]]' }]), V).rueckbau.length, 2);
  // heute von Hand eingetragen, ohne Positionen: gleicher Wortlaut, dieselbe Schicht
  const w = wechsel('boden', alsAufbau('von Hand', [{ material: 'Zementestrich 50 mm' }, { material: 'Teppichfliesen' }]), alsAufbau('Parkett', bodenParkett.slice(1, 3)), V);
  assert.deepEqual([w.schichten.map((s) => s.was), w.herstellen?.map((x) => x.stelle), w.rueckbau.map((x) => x.stelle)], [['bleibt', 'ersetzt'], ['bodenbelag'], ['bodenbelag']]);
});

test('Schichten einzeln gewählt (Entscheidung 24.12.2026): eine gleiche Schicht erneuern nimmt mit, was davor liegt; eine mitgenommene stehen lassen; Räume mit anderer Wahl sind eine eigene Leistung', () => {
  const V = Object.values(rueckbauRaum), je = (x: { teile: [string, number][] }[] | null) => x?.flatMap((y) => y.teile.map(([c]) => c)) ?? null, stand = (x: ReturnType<typeof wechsel>) => x.schichten.map((s) => `${s.stelle} ${s.was}${s.wegen ? ` (${s.wegen})` : ''}${s.waehlbar ? '' : ' !'}`);
  const teppich = alsAufbau('Teppich', bodenTeppich), parkett = alsAufbau('Parkett', bodenParkett), fliese = alsAufbau('Fliese', bodenFliese);
  // Belagwechsel, der Estrich gleich: Er bleibt – bis jemand sagt, dass er erneuert wird; dann geht seine Dämmschicht mit
  const ohne = wechsel('boden', teppich, parkett, V), mit = wechsel('boden', teppich, parkett, V, { estrich: 'erneuern' });
  assert.deepEqual(stand(ohne), ['trittschalldaemmung bleibt', 'estrich bleibt', 'bodenbelag ersetzt !', 'sockelleiste ersetzt !']);
  assert.deepEqual([stand(mit), mit.herstellen, je(mit.rueckbau)?.includes('RESTRICH10') || je(mit.rueckbau)?.some((c) => c.startsWith('RESTRICH'))], [['trittschalldaemmung erneuert (Estrich)', 'estrich erneuert', 'bodenbelag ersetzt !', 'sockelleiste ersetzt !'], null, true]);
  // … und die Dämmschicht darunter trotzdem stehen lassen
  const halb = wechsel('boden', teppich, parkett, V, { estrich: 'erneuern', trittschalldaemmung: 'bleibt' });
  assert.deepEqual([stand(halb)[0], je(halb.herstellen)?.includes('TSD')], ['trittschalldaemmung bleibt', false]);
  // derselbe Boden in beiden Zuständen, der Belag soll neu: nur er
  const gleich = wechsel('boden', parkett, parkett, V, { bodenbelag: 'erneuern' }); assert.deepEqual([stand(gleich), je(gleich.herstellen), je(gleich.rueckbau)], [['trittschalldaemmung bleibt', 'estrich bleibt', 'bodenbelag erneuert', 'sockelleiste erneuert (Parkett)'], ['PARKETT', 'SOCKELEI'], ['RFLIESE', 'CONTAINER']]);
  assert.ok(!stand(wechsel('boden', fliese, parkett, V)).some((x) => /bleibt/.test(x)));
  // zwei Räume, gleicher Wechsel, in einem der Estrich neu: zwei Paare von Leistungen – die Kennung bleibt lesbar
  const aufbauten: Record<string, Vergleichsaufbau> = { t: teppich, p: parkett }, raum = (id: string, von: string, nach: string, wahl?: Record<string, 'erneuern' | 'bleibt'>) => ({ id, werte: { nummer: id, flaeche: 10, zustand: 'bestand' }, teile: { boden: { bestand: von, ziel: nach, belege: { bestand: null, ziel: null } } }, ...(wahl ? { wahl: { boden: wahl } } : {}) });
  const l = raumleistungen([raum('1', 't', 'p'), raum('2', 't', 'p', { estrich: 'erneuern' }), raum('3', 'p', 'p', { bodenbelag: 'erneuern' }), raum('4', 'p', 'p', { estrich: 'bleibt' })], (id) => aufbauten[id], V);
  assert.deepEqual(l.filter((x) => x.art === 'rueckbau').map((x) => [x.kennung.replace(RAUMBUCH, ''), x.raeume, x.an.replace(RAUMBUCH, '')]), [['boden:p>p~bodenbelag+:rueckbau', ['3'], 'boden:p:bestand'], ['boden:t>p:rueckbau', ['1'], 'boden:t:abbruch'], ['boden:t>p~estrich+:rueckbau', ['2'], 'boden:t:abbruch']]);
  assert.deepEqual(l.map((x) => raumleistungLesen(x.kennung)?.teil), l.map(() => 'boden')); assert.deepEqual(raumleistungLesen(l.find((x) => x.raeume[0] === '2')!.kennung), { teil: 'boden', von: 't', nach: 'p' });
});

test('Leistungen aus dem Raumvergleich: Räume mit demselben Wechsel sind eine Leistung; hat nur einer einen Bestand, steht das Herstellen für alle da; die Sammelzeile „Abbruch“ kostet nicht wie neu', () => {
  const V = Object.values(rueckbauRaum), aufbauten: Record<string, Vergleichsaufbau> = { t: alsAufbau('Teppich', bodenTeppich), p: alsAufbau('Parkett', bodenParkett) };
  const raum = (id: string, flaeche: number | null, bestand: string | null, ziel: string | null, zustand = 'bestand') => ({ id, werte: { nummer: id, flaeche, zustand }, teile: { boden: { bestand, ziel, belege: { bestand: null, ziel: null } } }, beleg: { flaeche: `b${id}` } });
  const l = raumleistungen([raum('2', 8, 't', 'p'), raum('1', 12.5, 't', 'p'), raum('3', 10, null, 'p', ''), raum('4', 6, 'p', 'p'), raum('5', 4, 't', 't', 'abbruch')], (id) => aufbauten[id], V);
  assert.deepEqual(l.map((x) => [x.kennung, x.art, x.kg, x.menge, x.an, x.ganz, x.raeume, x.rechenweg]), [
    [`${RAUMBUCH}boden:neu>p:herstellen`, 'herstellen', '353', 10, `${RAUMBUCH}boden:p`, 'p', ['3'], '3 10 m²'],
    [`${RAUMBUCH}boden:t>p:herstellen`, 'herstellen', '353', 20.5, `${RAUMBUCH}boden:p`, null, ['1', '2'], '1 12,5 m² + 2 8 m²'],
    [`${RAUMBUCH}boden:t>p:rueckbau`, 'rueckbau', '394', 20.5, `${RAUMBUCH}boden:t:abbruch`, null, ['1', '2'], '1 12,5 m² + 2 8 m²'],
    [`${RAUMBUCH}boden:t>weg:rueckbau`, 'rueckbau', '394', 4, `${RAUMBUCH}boden:t:abbruch`, null, ['5'], '5 4 m²'],
  ]);
  assert.deepEqual([l[1]!.belege.sort(), l[1]!.name, l[2]!.name], [['b1', 'b2'], 'Böden: Parkett – herstellen, ein Teil bleibt', 'Böden: Teppich – zurückbauen']);
  // je Maßnahme getrennt: Raum 1 gehört über seine Wohnung zur ersten, Raum 2 zu keiner – die Leistungen folgen dem Bereich
  const m = raumleistungen([raum('2', 8, 't', 'p'), { ...raum('1', 12.5, 't', 'p'), werte: { nummer: '1', flaeche: 12.5, zustand: 'bestand', zone: 'whg' } }], (id) => aufbauten[id], V, [{ id: 'm1', werte: { name: 'Wohnung 1', zonen: 'whg' } }, { id: 'm2', werte: { name: 'Zweite', raeume: '1' } }]);
  assert.deepEqual(m.filter((x) => x.art === 'rueckbau').map((x) => [x.kennung.replace(RAUMBUCH, ''), x.menge, x.raeume]), [['boden:t>p:rueckbau', 8, ['2']], ['boden:t>p@m1:rueckbau', 12.5, ['1']]]);
  // ohne Bestand (Neubau) keine Leistungen: Die Sammelzeile trägt den ganzen Aufbau wie bisher
  assert.deepEqual(raumleistungen([raum('3', 10, null, 'p', '')], (id) => aufbauten[id], V), []);
  // Kosten und LV: die Sammelzeilen zählen nicht noch einmal – weder die neue (steht als Leistung da) noch die entfallende
  const z = (id: string, werte: Werte) => ({ id, werte });
  const posten = postenAus([z('neu', { kennung: `${RAUMBUCH}boden:p`, zustand: '', art: 'bodenbelag' }), z('weg', { kennung: `${RAUMBUCH}boden:t:abbruch`, zustand: 'abbruch' }), z('frei', { kennung: `${RAUMBUCH}decke:d`, zustand: '' }), z('hand', { zustand: 'abbruch' })],
    [z('l1', { art: 'herstellen', bauteil: 'neu', menge: 20.5 }), z('l2', { art: 'rueckbau', bauteil: 'weg', menge: 20.5 }), z('l3', { art: 'herstellen', bauteil: 'neu', menge: 0 })]);
  assert.deepEqual(posten.map((x) => [x.id, x.werte.art ?? null]), [['frei', null], ['hand', null], ['l1', 'bodenbelag'], ['l2', 'sonstiges']]);
});

test('Abbruch eines Bauteils (24.12.2026): Mauerwerk nach Dicke mit seinem Putz, Stahlbeton nach Volumen, Tür, Fenster nur mit Größe und Rahmen – was fehlt oder unbekannt ist, steht ohne Position da', () => {
  const V = Object.entries({ ...abbruchVorlagen, ...rueckbauRaum }).map(([code, v]) => ({ ...v, code }));
  const s = (...m: [string, number | null][]) => m.map(([material, dicke], i) => ({ id: `s${i}`, werte: { material, dicke, reihe: i + 1 } }));
  const je = (b: Werte, sch: ReturnType<typeof s> = []) => abbruchVon(b, sch, V).map((x) => (x.teile.length ? x.teile.map(([c, m]) => `${c}×${m}`).join('+') : x.text));
  assert.deepEqual(je({ art: 'innenwand', name: 'Wand', material: 'Kalksandstein', dicke: 11.5, einheit: 'm2' }), ['AMW11×1']);
  assert.deepEqual(je({ art: 'innenwand', name: 'Wand', einheit: 'm2' }, s(['Gipsputz', 1.5], ['Ziegel', 24], ['Gipsputz', 1.5])), ['AMW24×1'], 'der Abbruch nimmt den Putz mit');
  assert.deepEqual([je({ art: 'innenwand', name: 'Wand', material: 'Mauerwerk', einheit: 'm2' }), je({ art: 'innenwand', name: 'Wand', material: 'Mauerwerk', dicke: 50, einheit: 'm2' })], [['Rückbau: Mauerwerk'], ['Rückbau: Mauerwerk']], 'ohne Dicke oder dicker als jede Variante: keine Position');
  assert.deepEqual([je({ art: 'decke', name: 'Decke', einheit: 'm2' }, s(['Stahlbeton C25/30', 18])), je({ art: 'decke', name: 'Decke', einheit: 'm3' }, s(['Stahlbeton C25/30', 18]))], [['ASTB×0.18+BETON×0.45'], ['ASTB×1+BETON×2.5']]);
  assert.deepEqual([je({ art: 'tuer', name: 'T1', lage: 'innen', einheit: 'stk' }), je({ art: 'tuer', name: 'T2', lage: 'aussen', einheit: 'stk' }), je({ art: 'fenster', name: 'F1', einheit: 'm2', menge: 12 }), je({ art: 'treppe', name: 'Treppe' })], [['ATUER×1'], ['AHAUS×1'], ['Rückbau: F1'], ['Rückbau: Treppe']]);
  // eine Innentür ohne Angabe: Holztür mit Zarge, als Annahme gekennzeichnet; ist sie beschrieben, nicht
  assert.deepEqual(([{ name: 'T1' }, { name: 'T1', material: 'Holztür, furniert' }, { name: 'T1', abmessung: 'Stahlzarge' }] as Werte[]).map((w: Werte) => /\(angenommen\)/.test(abbruchVon({ art: 'tuer', lage: 'innen', einheit: 'stk', ...w }, [], V)[0]!.text)), [true, false, false]);
});

test('Jede Verbindung, aus der ein Feld errechnet wird, lässt sich auch speichern: Art, Rolle und Ziel stehen an der Beziehung zur Wahl', () => {
  const beziehung = gebaeudemodell.objekte.find((m) => m.name === 'beziehung')!, wahl = (name: string) => new Set(beziehung.felder.find((f) => f.name === name)!.optionen!.map((o) => o.wert));
  const arten = wahl('art'), rollen = wahl('rolle'), ziele = wahl('nach_art'), gegen = wahl('gegen'), von = wahl('von_art');
  for (const m of gebaeudemodell.objekte) for (const f of m.felder) {
    if (typeof f.errechnet !== 'object') continue;
    const wo = `${m.name}.${f.name}`;
    assert.ok(von.has(m.name), wo); assert.ok(arten.has(f.errechnet.beziehung), wo);
    assert.ok(rollen.has(f.errechnet.rolle ?? ''), `${wo}: Rolle ${f.errechnet.rolle}`);   // „Wand, übrige“ fehlte: Das Feld ließ sich nicht speichern
    if (f.art === 'verweis') assert.ok(ziele.has(f.ziel!), wo); else for (const o of f.optionen ?? []) assert.ok(gegen.has(o.wert), `${wo}: ${o.wert}`);
  }
});
