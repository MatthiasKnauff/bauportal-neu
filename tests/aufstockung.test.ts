// Die Aufstockung eines Hauses im Bestand (anbau.ts; Entscheidungen von Matthias, 26.12.2026): neue Geschosse auf der Grundfläche des Hauses, das alte Dach wird
// abgebrochen, Treppe, Treppenöffnung und Notdach lassen sich abschalten, die Statik ist ein eigener Betrag. Vorlagen und Preise sind erfunden (je Position 1).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { Werte } from '../src/kern/modell';
import type { BelegDaten } from '../src/module/gebaeudewissen/aussagen';
import { ANBAU_VORLAGEN, STATIK, istAufstockung, ohneHinfaelliges, teilAlsNeubau, type Anbau } from '../src/module/gebaeudewissen/anbau';
import { STATIK_LV, mitNeuenGeschossen, ohneAltesDach } from '../src/module/gebaeudewissen/anbau';
import { bauteileInsLv } from '../src/module/ava/modellplan';
import { geometrie, sollAus } from '../src/module/gebaeudewissen/generator';
import { BANK_BREIT, BANK_SCHMAL, GERUEST, HAUSMASS, OGD, annahmeWerte, annahmenAus, eigeneZeilen, hausAus, katalogAus, vorlagenAus, type KatPos } from '../src/module/gebaeudewissen/haus';
import { bauzeit, haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import { durchstich } from '../src/module/gebaeudewissen/wand';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { RECHENWERTE, reich, stoff, vorlageRueckbau, vorlageWdvs } from './wissendaten';

const HK = haeufigkeitenAus((haeufig as { eintraege: { werte: Werte }[] }).eintraege.map((x) => x.werte));
const o = (t: string, code: string, std = false) => ({ k: t, t, teile: [[code, 1]] as [string, number][], ...(std ? { std } : {}) });
const besonders: Record<string, { name: string; optionen: ReturnType<typeof o>[] }[]> = { '391.07': [{ name: 'Projekt', optionen: [o('EFH, BGF 250 m²', 'BEE', true), o('Anbau/Umbau, BGF 120 m²', 'BEA')] }],
  '422.03': [{ name: 'System', optionen: [o('Heizkörper-Zweirohrsystem MSV', 'HK', true), o('Zuleitungen (FBH)', 'FB')] }, { name: 'Brandschutz', optionen: [o('EFH ohne', 'B0', true)] }], '444.01': [{ name: 'Verteilung', optionen: [o('Unterverteilung je Wohnung bis 130 m²', 'UV', true)] }], '412.15': [{ name: 'Fliesen', optionen: [o('Wandfliesen 20 m²', 'BF', true)] }],
  '394.06': [{ name: 'Deckung', optionen: [o('Ton-/Betondachsteine mit Lattung', 'ZIEGEL', true), o('Flachdachaufbau bis 15 cm bis Rohdecke', 'FLACH15'), o('Flachdachaufbau bis 30 cm bis Rohdecke', 'FLACH30')] }, { name: 'Dämmung', optionen: [{ k: '', t: '', teile: [], std: true }, o('Mineralwolle neu (nach 2000) bis 20 cm ausbauen', 'MW')] }],
  '394.09': [{ name: 'Durchbruch', optionen: [o('Wanddurchbruch', 'WD', true), o('Deckenöffnung Stahlbeton bis 20 cm, bis 2 m²', 'DD')] }], '394.01': [{ name: 'Wand', optionen: [o('Ziegel/KS bis 11,5 cm', 'W11', true), o('Ziegel/KS bis 24 cm', 'W24')] }] };
const vorlagen = vorlagenAus([{ code: '335.01', aufbau: JSON.stringify(vorlageWdvs) }, { code: '394.07', aufbau: JSON.stringify(vorlageRueckbau) }, ...ANBAU_VORLAGEN.map((code) => ({ code, name: `Vorlage ${code}`, einheit: 'm²', aufbau: JSON.stringify({ fest: [], schichten: besonders[code] ?? [{ name: 'Schicht', optionen: [o(`Schicht ${code}`, `P${code}`, true)] }] }) }))] as Werte[], ANBAU_VORLAGEN).vorlagen!;
const codes = [GERUEST, BANK_SCHMAL, BANK_BREIT, ...Object.values(OGD), ...[vorlageWdvs, vorlageRueckbau].flatMap((v) => [...v.fest.map(([c]) => c), ...v.schichten.flatMap((s) => s.optionen.flatMap((x) => x.teile.map(([c]) => c)))]), ...Object.values(vorlagen.bau!).flatMap((v) => v.daten.schichten.flatMap((s) => s.optionen.flatMap((x) => x.teile.map(([c]) => c))))];
const katalog = katalogAus({ positionen: new Map(codes.map((code): [string, KatPos] => [code, { code, kurz: code, lambda: 0.032, einheit: 'm²', von: 1, mittel: 1, bis: 1, stunden: 0.1, genauigkeit: 'A' }])), vorlagen, bestand: { wand: reich }, haeufigkeiten: HK, baustoffe: { ...RECHENWERTE, hb: stoff('Hohlblock', 0.7), ks: stoff('Kalksandstein', 0.7), verblender: stoff('Verblender', 0.9) } }, bauzeit('1958–1968'))!;
const teil: Werte = { lage: 'aufstockung', name: 'Aufstockung', geschosszahl: 1, dach_oben: 'nichts', dachform: 'flach' };
type Sagt = [string, string | number, ('bestand' | 'ziel')?];
function rechne(haus: Werte, t: Werte | null, amTeil: Sagt[] = [], amHaus: Sagt[] = []) {
  const belege = new Map<string, BelegDaten>([['E', { stufe: 'B', quelle: 'Entscheidung' }]]);
  const zeile = (kopf: Werte) => ([eigenschaft, w, zustand = 'ziel']: Sagt) => ({ id: randomUUID() as string, werte: { ...kopf, eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg: 'E' } as Werte });
  const hier = ([['baujahr', '1958–1968', 'bestand'], ...amHaus] as Sagt[]).map(zeile({ gebaeude: 'H' })), dort = amTeil.map(zeile({ traeger: 'T', traeger_art: 'gebaeudeteil' })), anbauten: Anbau[] = t ? [{ id: 'T', name: String(t.name), beleg: 'E', werte: t, zeilen: dort }] : [];
  const merke = (id: string, l: ReturnType<typeof annahmenAus>, zeilen: typeof hier, anbau = false) => { for (const gr of l) { belege.set(gr.kennung, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung }); for (const x of gr.aussagen) zeilen.push({ id: randomUUID(), werte: annahmeWerte(id, x, gr.kennung, anbau) }); } };
  merke('H', annahmenAus(haus, 'H', ohneHinfaelliges(eigeneZeilen(hier, belege), anbauten), katalog.bestand, HK), hier);
  if (t) merke('T', annahmenAus(teilAlsNeubau(haus, t, eigeneZeilen(dort, belege)), 'T', eigeneZeilen(dort, belege), null, HK), dort, true);
  const h = hausAus(haus, 'H', hier, belege, katalog.bestand, HK, undefined, undefined, { vorlagen: vorlagen.bau, anbauten })!, d = durchstich(h.elemente, h.aussagen, katalog, {}, 'kosten', 256);
  return { h, d, soll: sollAus('G', d.bauteile, { baustoffId: () => null, lambda: () => null }, h.planTeile, d.bestand, h.flaechenBeleg, h.aufgestockt), form: geometrie('G', h) };
}
type R = ReturnType<typeof rechne>;
const bild = (r: R, element: string) => r.d.bauteile.find((b) => b.element === `neu.${element}@T`)?.neu, stuecke = (r: R, element: string) => (bild(r, element)?.stuecke ?? []).map((s) => [s.vorlage, Math.round(s.mengen.reduce((n, m) => n + m.menge, 0) * 10) / 10]);
const kalt: Werte = { nutzung: 'efh', geschosszahl: 1, grundflaeche: 80, dach_oben: 'kalt', dachform: 'sattel', nachbarn: 'frei', keller: 'ohne' };

test('Aufstockung: ein Geschoss auf der Grundfläche des Hauses – ohne Baugrube, Bodenplatte und Haustür, mit Wänden ringsum', () => {
  assert.equal(istAufstockung(teil), true); assert.equal(istAufstockung({ ...teil, geschosszahl: null }), false, 'eine aus dem Terminplan ohne Angaben bleibt, wie sie ist');
  const r = rechne(kalt, teil), a = r.h.aufgestockt!; assert.deepEqual(r.h.fehlend, [], 'alle Annahmen sind gespeichert – der Server rechnet sie ohne das Haus darunter');
  assert.equal(a.ab, 1); assert.deepEqual(a.geschosse.map((x) => [x.ebene, x.name, x.flaeche, x.neu]), [[1, '1. Obergeschoss', 80, true]]);
  for (const t of ['baugrube', 'platte', 'haustuer', 'heizung', 'kellerwand']) assert.equal(bild(r, t), undefined, t);
  const wand = stuecke(r, 'aussenwand')[0]![1] as number, fenster = stuecke(r, 'fenster')[0]![1] as number, breite = Math.sqrt(80 / 1.5); assert.ok(Math.abs(wand + fenster - 5 * breite * a.geschosse[0]!.hoehe) < 0.5, 'vier Seiten');
  assert.ok(r.soll.bauteile.some((b) => b.kennung === 'gw:neu.wand.1@T:ziel' && b.ebene === 1 && b.werte.name === 'Außenwand 1. Obergeschoss · Aufstockung')); assert.equal(stuecke(r, 'sanitaer').length, 0, 'ohne Raum „Bad“ kein Bad');
  const gross = rechne(kalt, teil, [[HAUSMASS.grund, 60]]); assert.equal(gross.h.aufgestockt!.geschosse[0]!.flaeche, 60); assert.equal(gross.h.aufgestockt!.geschosse[0]!.beleg, 'E');
  const eins = rechne({ ...kalt, nachbarn: 'zwei' }, teil); assert.ok((stuecke(eins, 'aussenwand')[0]![1] as number) < wand * 0.8, 'zu den Nachbarhäusern hat sie keine Außenwand');
});

test('Aufstockung: Das alte Dach wird abgebrochen – Deckung, Dachstuhl und Giebel; der Rückbau hängt an den Bauteilen von heute', () => {
  const r = rechne(kalt, teil), ab = stuecke(r, 'dachabbruch'); assert.deepEqual(ab.map(([v]) => v), ['394.06', '394.17', '394.01']); assert.equal(ab[0]![1], ab[1]![1]);
  assert.deepEqual(bild(r, 'dachabbruch')!.stuecke.map((s) => s.schichten[0]!.text), ['Ton-/Betondachsteine mit Lattung', 'Schicht 394.17', 'Ziegel/KS bis 24 cm']);
  const dach = r.form.find((b) => b.kennung === 'gw:dach:bestand')!; assert.equal(dach.werte.zustand, 'abbruch'); assert.equal(r.soll.bauteile.find((b) => b.kennung === 'gw:wand.giebel:bestand')!.werte.zustand, 'abbruch');
  const weg = r.soll.leistungen.filter((l) => l.werte.art === 'rueckbau'); assert.deepEqual([...new Set(weg.map((l) => l.bauteil))], ['gw:dach:bestand', 'gw:wand.giebel:bestand']); assert.ok(weg.every((l) => l.kg === '394' && l.werte.teil === 'dach'));
  const decke = r.soll.bauteile.find((b) => b.kennung === 'gw:decke_oben:bestand')!; assert.equal(decke.werte.zustand, 'bestand', 'die Decke bleibt'); assert.equal(decke.werte.grenzt_an, 'beheizt');
  assert.equal(new Set(r.soll.leistungen.map((l) => l.kennung)).size, r.soll.leistungen.length);
});

test('Aufstockung: ein bewohntes Dachgeschoss geht mit – seine Wände, seine Fenster, entkernt; eine Treppe dorthin gibt es schon', () => {
  const r = rechne({ ...kalt, dach_oben: 'ausgebaut' }, { ...teil, geschosszahl: 2 }), a = r.h.aufgestockt!; assert.equal(a.dachgeschoss, true); assert.equal(a.ab, 1); assert.deepEqual(a.geschosse.map((x) => x.ebene), [1, 2]); assert.equal(a.geschosse[0]!.flaeche, 80, 'so groß wie das volle Geschoss, nicht wie das Dachgeschoss');
  assert.deepEqual(stuecke(r, 'dachabbruch').map(([v]) => v), ['394.06', '394.17', '394.01', '394.04']); assert.equal(stuecke(r, 'treppe')[0]![1], 1); assert.equal(bild(r, 'durchbruch'), undefined);
  assert.ok([...a.geht].includes('wand.geschoss:1')); assert.equal(r.soll.bauteile.find((b) => b.kennung === 'gw:wand.geschoss:1:bestand')!.werte.zustand, 'abbruch');
});

test('Aufstockung: „ausgebaut“ unter einem Flachdach ist kein Dachgeschoss – kein volles Geschoss geht mit, jede Decke steht einmal da', () => {
  const r = rechne({ ...kalt, geschosszahl: 4, dach_oben: 'ausgebaut', dachform: 'flach' }, teil), kennungen = r.form.map((x) => x.kennung);
  assert.equal(r.h.aufgestockt!.ab, 4, 'die neuen Geschosse beginnen über dem obersten, nicht an seiner Stelle'); assert.equal(r.h.aufgestockt!.dachgeschoss, false);
  assert.deepEqual(kennungen, [...new Set(kennungen)], 'keine Kennung doppelt – sonst käme mit jeder Änderung eine Decke dazu'); assert.ok(kennungen.includes('gw:decke.3:bestand'));
});
test('Aufstockung: vom Flachdach geht der Aufbau, die Rohdecke bleibt; mit geneigtem Dach kommt eine Dämmung der neuen obersten Decke dazu', () => {
  const r = rechne({ ...kalt, dach_oben: 'nichts', dachform: 'flach' }, { ...teil, dach_oben: 'kalt', dachform: 'sattel' }); assert.deepEqual(bild(r, 'dachabbruch')!.stuecke.map((s) => s.schichten[0]!.text), ['Flachdachaufbau bis 15 cm bis Rohdecke']); assert.equal(stuecke(r, 'dachabbruch')[0]![1], 80);
  assert.deepEqual(r.form.filter((b) => b.werte.art === 'decke').map((b) => [b.kennung, b.werte.zustand, b.werte.menge]), [['gw:decke.0:bestand', 'bestand', 80]]); assert.ok(bild(r, 'dachtragwerk') && bild(r, 'oberste_decke') && !bild(r, 'flachdach'));
});

test('Aufstockung: Treppe, Öffnung und Notdach zählen von selbst mit und lassen sich abschalten; der Betrag für die Statik zählt als eigener Betrag', () => {
  const an = rechne(kalt, teil), aus = rechne(kalt, teil, [['neu_treppe', 'ohne'], ['neu_durchbruch', 'ohne'], ['neu_notdach', 'ohne']]); assert.deepEqual([stuecke(an, 'treppe')[0]![1], stuecke(an, 'durchbruch'), stuecke(an, 'notdach')], [1, [['394.09', 2]], [['398.02', 80]]]);
  assert.equal(bild(an, 'durchbruch')!.stuecke[0]!.schichten[0]!.text, 'Deckenöffnung Stahlbeton bis 20 cm, bis 2 m²'); assert.ok(!an.d.offen.some((x) => /notdach|durchbruch/.test(x.name)), 'keine offene Entscheidung');
  for (const t of ['treppe', 'durchbruch', 'notdach']) assert.deepEqual(stuecke(aus, t), [], t); assert.ok(Math.abs(an.d.kosten!.mitte - aus.d.kosten!.mitte - 83) < 1);
  const statik = rechne(kalt, teil, [[STATIK, 25000]]), l = statik.soll.leistungen.find((x) => x.kg === '395')!; assert.ok(Math.abs(statik.d.kosten!.mitte - an.d.kosten!.mitte - 25000) < 1); assert.deepEqual([l.aufbau, l.werte.betrag, l.werte.menge, l.werte.einheit], [null, 25000, 1, 'psch']);
});

test('Aufstockung: Was am alten Dach geplant war, ist hinfällig – oberste Decke, Dach, Ausbau und Giebel; die Fassade darunter bleibt gedämmt', () => {
  const ziele: Sagt[] = [['ogd_daemmung_cm', 24], ['dach_oben', 'ausgebaut'], ['daemmung_cm', 16]], ohne = rechne(kalt, null, [], [['ogd_daemmung_cm', 24], ['daemmung_cm', 16]]), mit = rechne(kalt, teil, [], ziele);
  assert.ok(ohne.soll.bauteile.some((b) => b.kennung === 'gw:decke_oben:ziel')); assert.ok(!mit.soll.bauteile.some((b) => /^gw:(decke_oben|dach):ziel/.test(b.kennung))); assert.ok(!mit.h.geschosse.some((x) => x.neu));
  assert.equal(mit.d.bauteile.find((b) => b.element === 'wand.giebel')!.ort?.id, 'altesdach'); assert.ok((stuecke(mit, 'geruest')[0]![1] as number) < (stuecke(rechne(kalt, teil), 'geruest')[0]![1] as number), 'am Haus steht schon ein Gerüst');
});

test('Aufstockung im Bild (3D, IFC): heute das alte Dach ohne die neuen Geschosse, geplant die neuen ohne das alte Dach – ohne Aufstockung bleibt alles', () => {
  const g: { werte: Werte }[] = [{ werte: { name: 'Erdgeschoss', kennung: 'gw:geschoss:0' } }, { werte: { name: 'Dachgeschoss', kennung: 'gw:geschoss:1', zustand: 'abbruch' } }, { werte: { name: '1. Obergeschoss', kennung: 'gw:geschoss:1@t1' } }]; const b: { werte: Werte }[] = [{ werte: { kennung: 'gw:dach:bestand', zustand: 'abbruch' } }, { werte: { kennung: 'gw:neu.dach@t1:ziel' } }, { werte: { kennung: 'gw:neu.dach@anbau:ziel' } }];
  const heute = ohneAltesDach(g, b, true), danach = ohneAltesDach(g, b, false);
  assert.deepEqual(heute.geschosse.map((x) => x.werte.name), ['Erdgeschoss', 'Dachgeschoss']); assert.deepEqual(heute.bauteile.map((x) => x.werte.kennung), ['gw:dach:bestand', 'gw:neu.dach@anbau:ziel']);
  assert.deepEqual(danach.geschosse.map((x) => x.werte.name), ['Erdgeschoss', '1. Obergeschoss']); assert.deepEqual(danach.bauteile.map((x) => x.werte.kennung), ['gw:neu.dach@t1:ziel', 'gw:neu.dach@anbau:ziel']);
  assert.equal(ohneAltesDach(g.slice(0, 2), b, false).bauteile.length, 3);
});

test('Kostenrahmen und Bauantrag beschreiben das Haus mit den neuen Geschossen und dem neuen Dach – ein Plan, der sie schon zeigt, zählt sie nicht doppelt', () => {
  const t = [{ werte: { lage: 'aufstockung', geschosszahl: 1, dach_oben: 'nichts', dachform: 'flach' } as Werte }], g: Werte = { geschosszahl: 2, dach_oben: 'ausgebaut', dachform: 'sattel' };
  assert.deepEqual(mitNeuenGeschossen(g, 2, t), { geschosszahl: 3, dach_oben: 'nichts', dachform: 'flach' }); assert.equal(mitNeuenGeschossen({ ...g, geschosszahl: 3 }, 2, t).geschosszahl, 3); assert.equal(mitNeuenGeschossen(g, 2, []), g);
});

test('Statik im LV nur auf ausdrücklichen Wunsch: angehakt hat die Leistung einen Aufbau, im LV steht eine Position „1 psch“ mit dem eigenen Betrag', () => {
  const haus: Werte = { nutzung: 'efh', geschosszahl: 2, grundflaeche: 80, dach_oben: 'kalt', dachform: 'sattel', keller: 'ohne' }, teil: Werte = { name: 'Aufstockung', lage: 'aufstockung', geschosszahl: 1, dach_oben: 'nichts', dachform: 'flach', programm: '' };
  const von = (sagt: Sagt[]) => { const { soll } = rechne(haus, teil, sagt), l = soll.leistungen.find((x) => x.kg === '395')!; return { l, a: soll.aufbauten.find((x) => x.kennung === l.aufbau) }; };
  assert.equal(von([[STATIK, 25000]]).a, undefined);
  const { l, a } = von([[STATIK, 25000], [STATIK_LV, 'ja']]); assert.equal(a!.werte.name, 'Verstärkung am Haus laut Statik'); assert.equal(a!.schichten.length, 0);
  const lv = bauteileInsLv([{ id: 'l', werte: { ...l.werte, aufbau: 'a' } }], { a: { id: 'a', werte: a!.werte } }, [], {}, {}, () => null).filter((z) => z.art === 'normal'); assert.deepEqual(lv.map((z) => [z.kurztext, z.menge, z.einheit, z.ep]), [['Verstärkung am Haus laut Statik', 1, 'psch', 25000]]);
});
