// Der Anbau an ein Haus im Bestand (anbau.ts): ein Gebäudeteil mit seinen Räumen, gebaut wie ein Neubau, gerechnet zusammen mit dem Haus.
// Vorlagen und Preise sind erfunden: je Vorlage eine Schicht mit einer Position zum Preis 1.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { bgfAus } from '../src/module/gebaeudemodell/kosten';
import { anbauFlaeche } from '../src/module/gebaeudewissen/anbau';
import type { Werte } from '../src/kern/modell';
import type { BelegDaten } from '../src/module/gebaeudewissen/aussagen';
import { ANBAU_VORLAGEN, alsNeubau, anbauLesen, imHaus, istAnbau, istAnbauElement } from '../src/module/gebaeudewissen/anbau';
import { sollAus } from '../src/module/gebaeudewissen/generator';
import { BANK_BREIT, BANK_SCHMAL, GERUEST, OGD, annahmeWerte, annahmenAus, eigeneZeilen, hausAus, katalogAus, vorlagenAus, type KatPos } from '../src/module/gebaeudewissen/haus';
import { haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import { istNeubau } from '../src/module/gebaeudewissen/neubau';
import { durchstich } from '../src/module/gebaeudewissen/wand';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { RECHENWERTE, vorlageRueckbau, vorlageWdvs } from './wissendaten';

const HK = haeufigkeitenAus((haeufig as { eintraege: { werte: Werte }[] }).eintraege.map((x) => x.werte));
const o = (t: string, code: string, std = false) => ({ k: t, t, teile: [[code, 1]] as [string, number][], ...(std ? { std } : {}) });
const besonders: Record<string, { name: string; optionen: ReturnType<typeof o>[] }[]> = { '391.07': [{ name: 'Projekt', optionen: [o('EFH, BGF 250 m²', 'BEE', true), o('Anbau/Umbau, BGF 120 m²', 'BEA')] }], '324.01': [{ name: 'Estrich', optionen: [o('Zementestrich 50 mm', 'ZE', true), o('Zement-Heizestrich 50 mm', 'HE')] }],
  '422.03': [{ name: 'System', optionen: [o('Heizkörper-Zweirohrsystem MSV', 'HK', true), o('Zuleitungen (FBH)', 'FB')] }, { name: 'Brandschutz', optionen: [o('EFH ohne', 'B0', true)] }], '444.01': [{ name: 'Verteilung', optionen: [o('Unterverteilung je Wohnung bis 60 m²', 'UV', true)] }], '412.15': [{ name: 'Fliesen', optionen: [o('ohne Fliesen', 'BO', true), o('Wandfliesen 20 m²', 'BF')] }] };
const einheit = (v: string) => (/^(334\.1[07]|344|351\.0[67]|4(1|21|31|44\.06|46|5))/.test(v) ? 'St' : /^363\.2/.test(v) ? 'm' : 'm²');
const vorlagen = vorlagenAus([{ code: '335.01', aufbau: JSON.stringify(vorlageWdvs) }, { code: '394.07', aufbau: JSON.stringify(vorlageRueckbau) }, ...ANBAU_VORLAGEN.map((code) => ({ code, name: `Vorlage ${code}`, einheit: einheit(code), aufbau: JSON.stringify({ fest: [], schichten: besonders[code] ?? [{ name: 'Schicht', optionen: [o(`Schicht ${code}`, `P${code}`, true)] }] }) }))] as Werte[], ANBAU_VORLAGEN).vorlagen!;
const codes = [GERUEST, BANK_SCHMAL, BANK_BREIT, ...Object.values(OGD), ...Object.values(vorlagen.bau!).flatMap((v) => v.daten.schichten.flatMap((s) => s.optionen.flatMap((x) => x.teile.map(([c]) => c))))];
const katalog = katalogAus({ positionen: new Map(codes.map((code): [string, KatPos] => [code, { code, kurz: code, einheit: 'm²', von: 1, mittel: 1, bis: 1, stunden: 0.1, genauigkeit: 'A' }])), vorlagen, bestand: { wand: {} }, haeufigkeiten: HK, baustoffe: RECHENWERTE }, null, {}, true)!;
const haus: Werte = { nutzung: 'efh', geschosszahl: 2, grundflaeche: 80 };
const teil: Werte = { lage: 'anbau', name: 'Anbau', geschosszahl: 1, dach_oben: 'nichts', dachform: 'flach', programm: JSON.stringify([{ was: 'Wohnzimmer', zimmer: 0, anzahl: 1, flaeche: 30 }, { was: 'Bad', zimmer: 0, anzahl: 1, flaeche: 8 }]) };
function rechne(t: Werte, gesagt: [string, string][] = [], id = 'T') {
  const n = alsNeubau(haus, t), belege = new Map<string, BelegDaten>([['E', { stufe: 'B', quelle: 'Entscheidung' }]]), zeilen = gesagt.map(([eigenschaft, wort]) => ({ id: randomUUID() as string, werte: { traeger: id, traeger_art: 'gebaeudeteil', eigenschaft, wort, zustand: 'ziel', beleg: 'E' } as Werte }));
  for (const gr of annahmenAus(n, id, eigeneZeilen(zeilen, belege), null, HK)) { belege.set(gr.kennung, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung }); for (const x of gr.aussagen) zeilen.push({ id: randomUUID(), werte: annahmeWerte(id, x, gr.kennung, true) }); }
  const h = hausAus(n, id, zeilen, belege, null, HK, undefined, undefined, { vorlagen: vorlagen.bau })!, x = imHaus('H', { id, name: String(t.name) }, h), d = durchstich([{ id: 'H', art: 'huelle', name: 'Haus' }, ...x.elemente], x.aussagen, katalog, {}, 'kosten', 256);
  return { zeilen, h, x, d, soll: sollAus('G', d.bauteile, { baustoffId: () => null, lambda: () => null }) };
}
const menge = (r: ReturnType<typeof rechne>, element: string) => (r.d.bauteile.find((b) => b.element === `neu.${element}@T`)?.neu?.stuecke ?? []).map((s) => [s.vorlage, Math.round(s.mengen.reduce((n, m) => n + m.menge, 0) * 10) / 10]);

test('Anbau: ein Gebäudeteil mit Räumen – gebaut wie ein Neubau, aber ohne das, was das Haus schon hat', () => {
  assert.equal(istAnbau(teil), true); assert.equal(istAnbau({ ...teil, programm: '' }), false, 'ein Anbau aus dem Terminplan ohne Räume bleibt, wie er ist'); assert.equal(istAnbau({ ...teil, lage: 'aufstockung' }), false); assert.equal(istNeubau(alsNeubau(haus, teil)), true); assert.equal(istNeubau(haus), false);
  const r = rechne(teil), teile = r.x.elemente.map((e) => anbauLesen(e.id.slice(4)).name); assert.ok(r.x.elemente.every((e) => istAnbauElement(e.id) && e.teilVon === 'H'));
  for (const t of ['haustuer', 'heizung', 'lueftung', 'treppe', 'dachtragwerk', 'kellerwand']) assert.ok(!teile.includes(t), t); for (const t of ['platte', 'aussenwand', 'fenster', 'durchbruch', 'flachdach', 'waermeverteilung', 'sanitaer', 'elektro', 'innentuer']) assert.ok(teile.includes(t), t);
  assert.deepEqual(menge(r, 'durchbruch'), [['334.17', 1]]); assert.deepEqual(menge(r, 'sanitaer'), [['412.15', 1]], 'ein Bad, kein Hausanschluss'); assert.deepEqual(menge(r, 'innentuer'), [['344.01', 1], ['344.02', 1]]); assert.deepEqual(menge(r, 'elektro'), [['444.01', 38]], 'kein Zählerschrank, keine Erdung');
  assert.equal(r.d.bauteile.find((b) => b.element === 'neu.einrichtung@T')!.neu!.stuecke[0]!.schichten[0]!.text, 'Anbau/Umbau, BGF 120 m²');
  assert.ok(!rechne({ ...teil, programm: JSON.stringify([{ was: 'Büro', zimmer: 0, anzahl: 1, flaeche: 20 }]) }).x.elemente.some((e) => /sanitaer/.test(e.id)), 'ohne Bad und Küche kein Sanitär');
});

test('Anbau: An der Längsseite zum Haus hat er keine Außenwand, sein Flachdach schließt dort an', () => {
  const r = rechne(teil), wand = menge(r, 'aussenwand')[0]![1] as number, fenster = menge(r, 'fenster')[0]![1] as number, geschoss = r.h.geschosse[0]!, breite = Math.sqrt(geschoss.flaeche / 1.5), frei = 1.5 * breite + 2 * breite;
  assert.ok(Math.abs(wand + fenster - frei * geschoss.hoehe) < 0.3, `drei von vier Seiten: ${wand + fenster} = ${frei * geschoss.hoehe}`); assert.equal(menge(r, 'flachdach').at(-1)![0], '363.20'); assert.ok(Math.abs((menge(r, 'flachdach').at(-1)![1] as number) - 1.5 * breite) < 0.1);
});

test('Anbau: Entscheidungen hängen am Gebäudeteil; Bauteile und Leistungen tragen seine Kennung – zwei Anbauten kommen sich nicht in die Quere', () => {
  const r = rechne(teil, [['neu_aussenwand', '331.07']]), offen = r.d.offen.map((x) => x.name);
  assert.ok(offen.includes('H.ziel_neu_fenster@T') && !offen.includes('H.ziel_neu_aussenwand@T')); assert.ok(r.zeilen.every((z) => z.werte.traeger === 'T' && !z.werte.gebaeude && z.werte.zustand === 'ziel'));
  const wand = r.soll.bauteile.find((b) => b.kennung === 'gw:neu.wand.0@T:ziel')!; assert.equal(wand.werte.name, 'Außenwand Erdgeschoss · Anbau'); assert.equal(wand.belege?.aufbau, 'E'); assert.equal(wand.ebene, 0); assert.ok(r.soll.bauteile.every((b) => b.kennung.includes('@T:') && b.werte.zustand === ''));
  assert.ok(r.soll.leistungen.every((l) => l.kennung.includes('@T'))); assert.equal(r.soll.leistungen.filter((l) => !l.bauteil).length, 7, 'Baugrube, Sockel, Gerüst, Einrichtung, Reinigung, Öffnung, Dachanschluss hängen an keinem Bauteil');
  assert.equal(new Set(rechne(teil, [], 'T2').soll.bauteile.map((b) => b.kennung)).has('gw:neu.wand.0@T:ziel'), false);
});

test('Anbau: Was nicht zusammenpasst, ist keine Variante – auf Holzwänden liegt kein Dach aus Stahlbeton, und unter einem solchen Dach steht kein Holzrahmenbau', () => {
  const wege = (gesagt: [string, string][], t: string) => rechne(teil, gesagt).x.aussagen.filter((x) => x.eigenschaft === `neu_${t}@T`).map((x) => [x.wert, x.gewicht ?? 1]);
  assert.deepEqual(wege([], 'flachdach').map(([w]) => w), ['361.04', '361.07', '361.03']);
  const holz = wege([['neu_aussenwand', '331.07']], 'flachdach'); assert.deepEqual(holz, [['361.07', 0.5], ['361.03', 0.5]]); assert.equal(menge(rechne(teil, [['neu_aussenwand', '331.07']]), 'flachdach')[0]![0], '361.07');
  assert.ok(!wege([['neu_flachdach', '361.04']], 'aussenwand').some(([w]) => w === '331.07'));
  // wer beides so entschieden hat, bekommt es so
  assert.equal(menge(rechne(teil, [['neu_aussenwand', '331.07'], ['neu_flachdach', '361.04']]), 'flachdach')[0]![0], '361.04');
});

test('Brutto-Grundfläche: Ein Anbau zählt mit Bodenplatte mal Geschosse und gilt als geschätzt; eine eingetragene Fläche geht vor', () => {
  const t = [{ id: 'aaaa-1', werte: { lage: 'anbau', geschosszahl: 2, dach_oben: 'nichts', programm: JSON.stringify([{ was: 'Zimmer', zimmer: 0, anzahl: 1, flaeche: 30 }]) } as Werte }], b = [{ werte: { art: 'bodenplatte', menge: 25, kennung: 'gw:neu.platte@aaaa-1:ziel' } as Werte }, { werte: { art: 'bodenplatte', menge: 80, kennung: 'gw:neu.platte:ziel' } as Werte }];
  assert.equal(anbauFlaeche(t, b), 50); assert.equal(anbauFlaeche([], b), 0);
  assert.deepEqual(bgfAus({}, [{ werte: { flaeche: 80 } }], () => 'A', 50), { m2: 130, geschaetzt: true }); assert.deepEqual(bgfAus({ bgf: 200 }, [], () => 'A', 50), { m2: 200, geschaetzt: false });
});
