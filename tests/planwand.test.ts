// Was ein Plan über die Außenwand sagt (24.12.2026): nur Eindeutiges von selbst – alles Übrige bleibt offen und wird gefragt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bauteil as bauteilModell } from '../src/module/gebaeudemodell/beipackzettel';
import { beziehungenAlsAussagen, wieHeute } from '../src/module/gebaeudewissen/darstellung';
import { bestandFuer, faelleAus, hausAus } from '../src/module/gebaeudewissen/haus';
import { bauzeit, haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { planmasse, planSchichten } from '../src/module/gebaeudewissen/plan';
import { anEigeneWand, dachHuelleLesen, dachLesen, huelleLesen, stoffeZu, wandLesen } from '../src/module/gebaeudewissen/planwand';
import { aussagenAusZeilen, geltung, type BelegDaten } from '../src/module/gebaeudewissen/aussagen';
import type { Werte } from '../src/kern/modell';
import { reich } from './wissendaten';
const HK = haeufigkeitenAus(haeufig.eintraege.map((e) => e.werte as Werte));

const s = (...l: [string, number | null][]) => l.map(([material, dicke]) => ({ material, dicke, beleg: 'ifc' })), arten = (jahr: number) => bestandFuer({ wand: reich }, bauzeit(jahr)!)!.wand;

test('Wand aus dem Plan: Bauart, Baustoff, Dicke und Dämmung – nur, was die Schichten eindeutig sagen', () => {
  const a = arten(1935);
  assert.deepEqual(wandLesen(s(['Außenputz', 2], ['Mauerwerk Vollziegel', 36.5], ['Innenputz', 1.5]), a), { bauart: 'einschalig', wandbaustoff: 'Vollziegel', dicke_cm: 36.5, gedaemmt: 'nein' });
  // „Mauerwerk“ sagt nicht, woraus – die Dicke schon; Abkürzungen gelten wie ausgeschrieben
  assert.deepEqual(wandLesen(s(['Außenputz', 2], ['Mauerwerk', 36.5], ['Innenputz', 1.5]), a), { bauart: 'einschalig', dicke_cm: 36.5, gedaemmt: 'nein' });
  assert.deepEqual(wandLesen(s(['Außenputz', 2], ['Mauerwerk Mz', 24]), a), { bauart: 'einschalig', wandbaustoff: 'Vollziegel', dicke_cm: 24, gedaemmt: 'nein' });
  // nur der Stein gezeichnet: ob gedämmt ist, sagt der Plan nicht
  assert.deepEqual(wandLesen(s(['Mauerwerk', 24]), a), { bauart: 'einschalig', dicke_cm: 24 });
  // außen Dämmung: schon gedämmt, mit ihrer Dicke; innen gedämmt: dazu sagt die Frage nichts
  assert.deepEqual(wandLesen(s(['Oberputz', 0.5], ['Dämmung EPS', 12], ['Mauerwerk', 24], ['Innenputz', 1.5]), a), { bauart: 'einschalig', dicke_cm: 24, gedaemmt: 'ja', daemmung_cm: 12 });
  assert.deepEqual(wandLesen(s(['Außenputz', 2], ['Mauerwerk', 24], ['Mineralwolle', 8], ['Gipskarton', 1.25]), a), { bauart: 'einschalig', dicke_cm: 24 });
  // ein Baustoff, den es in der Bauzeit noch nicht gab, ist nicht eindeutig
  assert.equal(wandLesen(s(['Außenputz', 2], ['Hohlblock', 24]), a).wandbaustoff, undefined); assert.equal(wandLesen(s(['Außenputz', 2], ['Hohlblock', 24]), arten(1955)).wandbaustoff, 'Hohlblock');
  // zwei Schalen
  assert.deepEqual(wandLesen(s(['Klinker', 11.5], ['Luftschicht', 6], ['Mauerwerk Vollziegel', 24], ['Innenputz', 1.5]), a), { bauart: 'zweischalig', wandbaustoff: 'Vollziegel', zwischenraum: 'Luftschicht', gedaemmt: 'nein', luftschicht_cm: 6 });
  assert.deepEqual(wandLesen(s(['Verblender', 11.5], ['Kerndämmung', 3], ['KS-Lochstein', 24]), arten(1972)), { bauart: 'zweischalig', zwischenraum: 'Kerndämmung 3 cm' });
  assert.deepEqual(wandLesen(s(['Verblender', 11.5], ['Kerndämmung', 10], ['Mauerwerk', 24]), arten(1972)), { bauart: 'zweischalig' });   // so dick führt sie der Katalog nicht
  assert.deepEqual(wandLesen(s(['Fachwerkwand mit Ausfachung', 16]), a), { bauart: 'fachwerk' });
  // nichts davon: Beton, etwas Unbekanntes in der Wand, zwei Steine ohne etwas dazwischen
  for (const x of [s(['Stahlbeton', 20], ['Innenputz', 1]), s(['Außenputz', 2], ['Schicht 7', 5], ['Mauerwerk', 24]), s(['Mauerwerk', 11.5], ['Mauerwerk', 24]), s(['Klinker', 11.5]), s()]) assert.deepEqual(wandLesen(x, a), {});
});

test('Wand aus dem Plan: Für die ganze Hülle gilt, worin alle Außenwände übereinstimmen', () => {
  const a = arten(1935), w = (name: string, flaeche: number, ...l: [string, number | null][]) => ({ name, flaeche, schichten: s(...l) });
  const nord = w('Nord', 20, ['Außenputz', 2], ['Vollziegel', 36.5]), sued = w('Süd', 30, ['Außenputz', 2], ['Vollziegel', 24]);
  const r = huelleLesen([nord, sued], a);
  assert.deepEqual(r.werte, { bauart: 'einschalig', wandbaustoff: 'Vollziegel', gedaemmt: 'nein' }); assert.deepEqual(r.texte, [{ text: 'Außenputz 2 cm · Vollziegel 24 cm', waende: ['Süd'] }, { text: 'Außenputz 2 cm · Vollziegel 36,5 cm', waende: ['Nord'] }]);
  // eine Wand ohne Schichten, eine mit anderer Bauart: Dann sagt der Plan für die Hülle nichts – im Wortlaut steht er bei der Frage
  assert.deepEqual([huelleLesen([nord, w('West', 9)], a).werte, huelleLesen([nord, w('West', 9, ['Klinker', 11.5], ['Luft', 4], ['Vollziegel', 24])], a).werte], [{}, {}]);
  assert.equal(huelleLesen([nord, w('West', 9)], a).texte.length, 1);
});

test('Wand aus dem Plan: Die Aussagen tragen den Beleg des Plans und lösen die Häufigkeiten ab; was jemand vor Ort gesehen hat, geht vor', () => {
  const g: Werte = { nutzung: 'mfh', wohnflaeche: 240, geschosszahl: 2, dach_oben: 'nichts', dachform: 'flach', keller: 'ohne', nachbarn: 'frei' };
  const belege = new Map<string, BelegDaten>([['ifc', { stufe: 'B', quelle: 'haus.ifc', umfang: 'ganz' }], ['hand', { stufe: 'A', quelle: 'Ortstermin' }]]);
  const zeile = (id: string, eigenschaft: string, w: Werte, beleg = 'hand') => ({ id, werte: { gebaeude: 'H', eigenschaft, zustand: 'bestand', beleg, ...w } });
  const z = [zeile('b', 'baujahr', { zahl: 1935 })], wand = (id: string, geschoss: string) => ({ id, werte: { art: 'aussenwand', geschoss, name: id, flaeche: 80, zustand: 'bestand', einheit: 'm2' }, beleg: { flaeche: 'ifc' },
    schichten: planSchichten([['Innenputz', 1.5, 3], ['Außenputz', 2, 1], ['Vollziegel', 36.5, 2]].map(([material, dicke, reihe]) => ({ werte: { material, dicke, reihe } as Werte, beleg: { material: 'ifc' } }))) });
  const plan = planmasse([wand('w1', 'eg'), wand('w2', 'og')], [{ id: 'eg', werte: { ebene: 0 } }, { id: 'og', werte: { ebene: 1 } }], new Set(['ifc'])), bib = bestandFuer({ wand: reich }, bauzeit(1935)!)!;
  const gilt = (zeilen: typeof z, eig: string) => { const h = hausAus(g, 'H', zeilen, belege, bib, HK, plan, faelleAus(g, zeilen, false, HK)[0]!.wahl)!; return geltung(h.aussagen, 'H', eig, 'bestand').gilt; };
  assert.deepEqual(['bauart', 'wandbaustoff', 'dicke_cm', 'gedaemmt'].map((e) => { const x = gilt(z, e); return [x?.wert, x?.stufe, x?.beleg]; }), [['einschalig', 'B', 'ifc'], ['Vollziegel', 'B', 'ifc'], [36.5, 'B', 'ifc'], ['nein', 'B', 'ifc']]);
  assert.deepEqual([gilt([...z, zeile('d', 'gedaemmt', { wort: 'ja' })], 'gedaemmt')?.wert, gilt([...z, zeile('d', 'gedaemmt', { wort: 'ja' })], 'bauart')?.wert], ['ja', 'einschalig']);
  // zeigt der Plan nur einen Teil des Hauses, sagt er über die ganze Hülle nichts
  assert.equal(planmasse([wand('w1', 'eg')], [{ id: 'eg', werte: { ebene: 0 } }], new Set()).waende, undefined);
});

test('Wand aus dem Plan im geplanten Zustand: Welcher Rechenwert gilt, wo er keinen Baustoff nennt – und wann das Neue an ihre Schichten kommt', () => {
  const lage = (id: string, text: string, stoff?: string, teile: [string, number][] = []) => ({ id, name: text, text, teile, schicht: true, ...(stoff ? { stoff } : {}) }) as Parameters<typeof stoffeZu>[1][number];
  const heute = [lage('aussenputz', 'Kalkputz 2 cm', 'bs-kalk'), lage('trag', 'Vollziegel 36,5 cm', 'bs-vz'), lage('innenputz', 'Gipsputz 1,5 cm', 'bs-gips')];
  const stoffe = (...l: [string, number | null][]) => stoffeZu(s(...l), heute);
  assert.deepEqual(stoffe(['Außenputz', 2], ['Mauerwerk 24 cm', 24], ['Innenputz', 1.5]), ['bs-kalk', 'bs-vz', 'bs-gips']);
  assert.deepEqual(stoffe(['Mauerwerk Vollziegel', 24], ['Dämmputz', 4]), ['bs-vz', undefined]);
  assert.deepEqual(stoffe(['Außenputz', 2], ['Porenbeton', 30]), ['bs-kalk', undefined], 'der Plan nennt einen anderen Stein: kein geratener Rechenwert');
  assert.deepEqual(stoffe(['Stahlbeton', 20]), [undefined]);
  const wdvs = lage('wdvs', 'WDVS 16 cm', 'bs-eps', [['P', 1]]), plan = s(['Außenputz', 2], ['Mauerwerk', 24]);
  assert.deepEqual(anEigeneWand(plan, heute, [wdvs, ...heute])!.davor.map((l) => l.id), ['wdvs']); assert.deepEqual(anEigeneWand(plan, heute, [...heute, wdvs])!.dahinter.map((l) => l.id), ['wdvs']);
  // etwas geht (Putz ab), etwas kommt dazwischen, oder der Plan zeigt schon eine Dämmung, von der die Rechnung nichts weiß
  // die alte Dämmung geht mit ihrem Putz: Aus dem Plan bleibt, was dahinter liegt
  const alt = [lage('wdvsputz', 'Oberputz des WDVS'), lage('daemmung', 'WDVS, Dämmung 6 cm'), ...heute], gezeigt = s(['Oberputz', 0.5], ['Dämmung', 6], ['Außenputz', 2], ['Mauerwerk', 24]);
  assert.deepEqual([anEigeneWand(gezeigt, alt, [wdvs, ...heute])!.ab, anEigeneWand(plan, heute, [wdvs, ...heute])!.ab, anEigeneWand(plan, alt, [wdvs, ...heute])], [2, 0, null]);
  assert.deepEqual([anEigeneWand(plan, heute, [wdvs, ...heute.slice(1)]), anEigeneWand(plan, heute, [heute[0]!, wdvs, ...heute.slice(1)]), anEigeneWand(s(['Mineralwolle', 8], ['Mauerwerk', 24]), heute, [wdvs, ...heute])], [null, null, null]);
});

test('Dach aus dem Plan (25.12.2026): Dämmung und ihre Dicke, gleich in welcher Reihenfolge; ungedämmt nur, wenn der ganze Aufbau dasteht; Unbekanntes sagt nichts', () => {
  assert.deepEqual(dachLesen(s(['Betondachstein', 5], ['Lattung', 5], ['Unterspannbahn', 0.1], ['Mineralwolle zwischen den Sparren', 12], ['Gipskarton', 1.25])), { dach_gedaemmt: 'ja', dach_daemmung_cm: 12 });
  assert.deepEqual(dachLesen(s(['Gipskartonplatte', 1.25], ['Untersparrendämmung', 4], ['Zwischensparrendämmung', 16], ['Dachziegel', 5])), { dach_gedaemmt: 'ja', dach_daemmung_cm: 20 });
  assert.deepEqual(dachLesen(s(['Dämmung', null], ['Dachziegel', 5])), { dach_gedaemmt: 'ja' });
  assert.deepEqual(dachLesen(s(['Dachziegel', 5], ['Lattung', 5], ['Sparren', 16], ['Holzverkleidung', 2])), { dach_gedaemmt: 'nein' });
  for (const x of [s(['Dachziegel', 5], ['Sparren', 16]), s(['Dachhaut', 20]), s(['Schicht 3', 12], ['Mineralwolle', 12]), s()]) assert.deepEqual(dachLesen(x), {});
  // beide Dachflächen müssen dasselbe sagen
  const w = (name: string, ...l: [string, number | null][]) => ({ name, flaeche: 50, schichten: s(...l) });
  assert.deepEqual([dachHuelleLesen([w('Süd', ['Dachziegel', 5], ['Mineralwolle', 12]), w('Nord', ['Dachziegel', 5], ['Mineralwolle', 16])]).werte, dachHuelleLesen([w('Süd', ['Mineralwolle', 12]), w('Nord')]).werte], [{ dach_gedaemmt: 'ja' }, {}]);
});

test('Dach aus dem Plan: Die Aussage hängt mit dem Beleg des Plans am Haus, wenn das Dachgeschoss ausgebaut ist – unter einem kalten Dach nicht', () => {
  const g: Werte = { nutzung: 'efh', wohnflaeche: 160, geschosszahl: 1, dachform: 'sattel', keller: 'ohne', nachbarn: 'frei' }, belege = new Map<string, BelegDaten>([['ifc', { stufe: 'B', quelle: 'haus.ifc', umfang: 'ganz' }]]);
  const zeilen = [{ id: 'b', werte: { gebaeude: 'H', eigenschaft: 'baujahr', zustand: 'bestand', beleg: 'ifc', zahl: 1975 } as Werte }], dach = (id: string) => ({ id, werte: { art: 'dach', name: id, menge: 60, zustand: 'bestand', einheit: 'm2' }, beleg: { menge: 'ifc' }, schichten: s(['Dachziegel', 5], ['Mineralwolle', 10], ['Gipskarton', 1.25]) });
  const plan = planmasse([dach('d1'), dach('d2')], [], new Set(['ifc'])), bib = bestandFuer({ wand: reich }, bauzeit(1975)!)!;
  const von = (oben: string) => { const h = hausAus({ ...g, dach_oben: oben }, 'H', zeilen, belege, bib, HK, plan)!; return [...['dach_gedaemmt', 'dach_daemmung_cm'].map((e) => { const x = h.aussagen.find((y) => y.element === 'H' && y.eigenschaft === e && y.beleg === 'ifc'); return [x?.wert, x?.stufe]; }), h.dachImPlan.map((x) => x.text)]; };
  assert.deepEqual([von('ausgebaut'), von('kalt')], [[['ja', 'B'], [10, 'B'], ['Dachziegel 5 cm · Mineralwolle 10 cm · Gipskarton 1,3 cm']], [[undefined, undefined], [undefined, undefined], []]]);
  assert.equal(planmasse([dach('d1')], [], new Set()).dachflaechen, undefined);   // ein Teilplan sagt nichts über das ganze Dach
});

test('Der Rechenwert einer Schicht aus dem Plan: Führt der Katalog zwei Steine zusammen („Hohlblock oder Hochlochziegel“), genügt im Plan einer davon (26.12.2026)', () => {
  const heute = [{ id: 'trag', name: 'Mauerwerk', text: 'Hohlblock oder Hochlochziegel 36,5 cm', stoff: 'hb', teile: [] }] as unknown as Parameters<typeof stoffeZu>[1], zu = (material: string) => stoffeZu([{ material, dicke: 36.5, beleg: null }], heute);
  assert.deepEqual([zu('Mauerwerk Hohlblock'), zu('Hochlochziegel'), zu('Mauerwerk'), zu('Kalksandstein')], [['hb'], ['hb'], ['hb'], [undefined]]);
});

test('Kerndämmung an einer Wand aus dem Plan (26.12.2026): Die gezeichnete Luftschicht wird in ihrer Dicke ausgeblasen, die übrigen Schichten bleiben die des Plans', () => {
  const lage = (id: string, text: string, mehr = {}) => ({ id, name: text, text, teile: [], schicht: true, ...mehr }) as unknown as Parameters<typeof stoffeZu>[1][number];
  const heute = [lage('verblender', 'Klinker 11,5 cm'), lage('kern', 'Luftschicht 6 cm', { hohl: true, d: 0.06 }), lage('trag', 'Vollziegel 24 cm')];
  const danach = [heute[0]!, lage('kern', 'Kerndämmung 6 cm, eingeblasen', { teile: [['K', 1]], art: 'kerndaemmung', frei: true, d: 0.06 }), heute[2]!], wdvs = lage('wdvs', 'WDVS', { teile: [['P', 1]] });
  const plan = (cm: number) => s(['Klinker', 11.5], ['Luftschicht', cm], ['Mauerwerk', 24]), an = anEigeneWand(plan(7.5), heute, [wdvs, ...danach])!;
  assert.deepEqual([an.davor.map((l) => l.id), an.kernStelle, an.kern!.d, an.kern!.text, an.ab], [['wdvs'], 1, 0.075, 'Kerndämmung 7,5 cm, eingeblasen', 0]);
  // zu schmal, oder der Plan zeigt keine Luftschicht: Es gilt der Aufbau für das ganze Haus
  assert.equal(anEigeneWand(plan(3), heute, danach), null); assert.equal(anEigeneWand(s(['Klinker', 11.5], ['Mauerwerk', 24]), heute, danach), null);
});

test('Bestand und Planung an derselben Wand (26.12.2026): Wer den Bestand rechnet, bekommt Fläche und Aufbau von heute mit dem Beleg des Bestandsplans', () => {
  const belege = new Map<string, BelegDaten>([['alt', { stufe: 'B', quelle: 'Bestand.ifc' }], ['neu', { stufe: 'B', quelle: 'Planung.ifc' }]]);
  const an = (id: string, zustand: string, beleg: string, zahl: number, eigenschaft = 'menge') => ({ id, werte: { traeger: 'w', traeger_art: 'bauteil', eigenschaft, zahl, zustand, beleg } }), auf = (id: string, zustand: string, beleg: string, nach: string) => ({ id, werte: { von: 'w', von_art: 'bauteil', art: 'hat_aufbau', nach, nach_art: 'aufbau', zustand, beleg } });
  const alle = [...aussagenAusZeilen([an('1', 'bestand', 'alt', 20), an('2', 'ziel', 'neu', 24)], belege), ...beziehungenAlsAussagen(bauteilModell, [auf('3', 'bestand', 'alt', 'ohne'), auf('4', 'ziel', 'neu', 'mit-daemmung')], belege)];
  const wand = { id: 'w', werte: { name: 'AW', menge: 24, aufbau: 'mit-daemmung' } as Werte, beleg: { menge: 'neu', aufbau: 'neu' } }, [heute] = wieHeute(bauteilModell, [wand], alle);
  assert.deepEqual([heute!.werte.menge, heute!.werte.aufbau, heute!.werte.name, heute!.beleg], [20, 'ohne', 'AW', { menge: 'alt', aufbau: 'alt' }]);
  assert.equal(wieHeute(bauteilModell, [wand], alle.filter((x) => x.zustand === 'bestand'))[0], wand, 'ohne Planung: unverändert');
});
