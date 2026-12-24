// Was ein Plan über die Außenwand sagt (24.12.2026): nur Eindeutiges von selbst – alles Übrige bleibt offen und wird gefragt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestandFuer, faelleAus, hausAus } from '../src/module/gebaeudewissen/haus';
import { bauzeit, haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { planmasse, planSchichten } from '../src/module/gebaeudewissen/plan';
import { huelleLesen, wandLesen } from '../src/module/gebaeudewissen/planwand';
import { geltung, type BelegDaten } from '../src/module/gebaeudewissen/aussagen';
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
  assert.deepEqual(wandLesen(s(['Klinker', 11.5], ['Luftschicht', 6], ['Mauerwerk Vollziegel', 24], ['Innenputz', 1.5]), a), { bauart: 'zweischalig', wandbaustoff: 'Vollziegel', zwischenraum: 'Luftschicht', gedaemmt: 'nein' });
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
