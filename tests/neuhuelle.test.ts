// Die Hülle eines Neubaus: aus den Querschnitten der Vorlagen werden Bauteile, daraus U-Werte und der Wärmeverlust – die Zahlen sind von Hand nachgerechnet.
// Vorlagen sind erfunden, die Rechenwerte stehen in den Baustoffen daneben.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import type { Werte } from '../src/kern/modell';
import { ausVorlage, vorlageLesen, type Holz, type Querlage } from '../src/module/gebaeudemodell/baukasten';
import type { BelegDaten } from '../src/module/gebaeudewissen/aussagen';
import { zusammenlegen } from '../src/module/gebaeudewissen/faelle';
import { rangliste } from '../src/module/gebaeudewissen/fragen';
import { sollAus } from '../src/module/gebaeudewissen/generator';
import { haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import { mitPlan, vorlageZumPlan, vorlagenOhneAufbau, vorlagenZurDecke, type Kandidat } from '../src/module/gebaeudemodell/vorlagenwahl';
import { BANK_BREIT, BANK_SCHMAL, GERUEST, OGD, annahmeWerte, annahmenAus, eigeneZeilen, faelleAus, hausAus, katalogAus, vorlagenAus, type KatPos } from '../src/module/gebaeudewissen/haus';
import { NEUBAU_VORLAGEN } from '../src/module/gebaeudewissen/neubau';
import { huellverlust, neuhuelle, querschnitt } from '../src/module/gebaeudewissen/neuhuelle';
import { durchstich } from '../src/module/gebaeudewissen/wand';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { RECHENWERTE, vorlageRueckbau, vorlageWdvs } from './wissendaten';

const HK = haeufigkeitenAus((haeufig as { eintraege: { werte: Werte }[] }).eintraege.map((x) => x.werte)), stoff = (lambda: number) => ({ name: 'x', lambda, rho: 0, mu: 1, c: 1000 });
const BAUSTOFFE = { ...RECHENWERTE, ks: stoff(1.1), eps: stoff(0.035), putz: stoff(0.7), holz: stoff(0.13), mw: stoff(0.035), beton: stoff(2.3), gkb: stoff(0.25), estrich: stoff(1.4) };
interface O { k: string; t: string; lagen?: Querlage[]; holz?: Holz; uw?: number; std?: boolean }
const s = (name: string, o: number | undefined, ...optionen: O[]) => ({ name, ...(o == null ? {} : { o }), optionen: optionen.map((x, i) => ({ ...x, teile: [[`${name}${x.k}`, 1]], ...(i ? {} : { std: true }) })) });
/** Die Vorlagen der Hülle mit Querschnitt; alle übrigen haben eine Schicht ohne. */
const QUER: Record<string, ReturnType<typeof s>[]> = {
  '331.01': [s('Tragschicht', 50, { k: 'a', t: 'KS 17,5', lagen: [{ s: 'ks', d: 17.5 }] }), s('Dämmung', 30, { k: '16', t: 'EPS 032, 16 cm', lagen: [{ s: 'eps', d: 16, l: 0.032 }] }, { k: '20', t: 'EPS 032, 20 cm', lagen: [{ s: 'eps', d: 20, l: 0.032 }] }), s('Innenseite', 80, { k: 'a', t: 'Gipsputz', lagen: [{ s: 'putz', d: 1 }] })],
  '331.02': [s('Tragschicht', 50, { k: 'a', t: 'KS 24', lagen: [{ s: 'ks', d: 24 }] })],
  '334.01': [s('Fenster', undefined, { k: 'a', t: 'Kunststoff', uw: 0.95 })], '334.02': [s('Fenster', undefined, { k: 'a', t: 'Holz', uw: 0.8 })], '334.10': [s('Haustür', undefined, { k: 'a', t: 'Haustür', uw: 1.1 })],
  '361.02': [s('Sparren', 45, { k: 'a', t: 'Sparren 8/18', holz: { s: 'holz', b: 8, a: 80, h: 18 } })], '361.01': [s('Sparren', 45, { k: 'a', t: 'Sparren 8/24', holz: { s: 'holz', b: 8, a: 80, h: 24 } })],
  '363.01': [s('Deckung', 5, { k: 'a', t: 'Ziegel', lagen: [] })], '363.02': [s('Deckung', 5, { k: 'a', t: 'Biber', lagen: [] })], '363.03': [s('Deckung', 5, { k: 'a', t: 'Blech', lagen: [] })],
  '364.03': [s('Paket', 50, { k: 'a', t: 'zwischen den Sparren 24 cm', lagen: [{ s: 'mw', d: 24, zwischen: true, o: 45, t: 'Mineralwolle 24 cm' }, { s: 'gkb', d: 1.25, o: 80, t: 'Gipsplatte' }] })],
  '322.04': [s('Dämmung unter Platte', 20, { k: 'a', t: 'XPS 10', lagen: [{ s: 'eps', d: 10 }] }, { k: 'g', t: 'Schaumglasschotter' }), s('Platte', 40, { k: 'a', t: 'Beton 20', lagen: [{ s: 'beton', d: 20 }] })],
  '324.01': [s('Dämmung', 50, { k: 'a', t: 'EPS 6', lagen: [{ s: 'eps', d: 6 }] }), s('Estrich', 60, { k: 'a', t: 'Zementestrich 50 mm', lagen: [{ s: 'estrich', d: 5 }] }, { k: 'b', t: 'Zement-Heizestrich 50 mm über Rohr', lagen: [{ s: 'estrich', d: 5 }] })],
};
// die Teile, die sich nach dem Haus richten, brauchen die Worte des Baukastens – hier genügt je Regel eine passende Option
const NACH_HAUS: Record<string, [string, string]> = { '391.07': ['Projekt', 'EFH'], '421.01': ['Wärmepumpe', '30 kW'], '421.03': ['WP + Sonden', '30 kW'], '421.07': ['Station', '30 kW'], '421.06': ['Kessel', '30 kW'], '431.01': ['Gerät', 'Wohnung bis ca. 400 m²'], '444.01': ['Verteilung', 'bis 400 m²'], '444.06': ['Zählerschrank', '8 Zählerplätze'],
  '456.01': ['Ausstattung', '7 Rauchwarnmelder Einzelgerät'], '412.15': ['Fliesen', 'Wandfliesen 20 m²'] };
const sonst = (v: string) => (NACH_HAUS[v] ? [s(NACH_HAUS[v]![0], undefined, { k: 'a', t: NACH_HAUS[v]![1] })] : v === '422.03' ? [s('System', undefined, { k: 'a', t: 'Heizkörper-Zweirohrsystem MSV' }, { k: 'b', t: 'FBH' })] : [s('Schicht', undefined, { k: 'a', t: `Schicht ${v}` })]);
const bau = (quer: Record<string, ReturnType<typeof s>[]>) => vorlagenAus([{ code: '335.01', aufbau: JSON.stringify(vorlageWdvs) }, { code: '394.07', aufbau: JSON.stringify(vorlageRueckbau) }, ...NEUBAU_VORLAGEN.map((code) => ({ code, name: `Vorlage ${code}`, einheit: 'm²', aufbau: JSON.stringify({ fest: [], schichten: quer[code] ?? sonst(code) }) }))] as Werte[], NEUBAU_VORLAGEN).vorlagen!;
const katalog = (vorlagen: ReturnType<typeof bau>) => { const codes = [GERUEST, BANK_SCHMAL, BANK_BREIT, ...Object.values(OGD), ...Object.values(vorlagen.bau!).flatMap((v) => v.daten.schichten.flatMap((x) => x.optionen.flatMap((y) => y.teile.map(([c]) => c))))];
  return katalogAus({ positionen: new Map(codes.map((code): [string, KatPos] => [code, { code, kurz: code, einheit: 'm²', von: 1, mittel: 1, bis: 1, stunden: 0.1, genauigkeit: 'A' }])), vorlagen, bestand: { wand: {} }, haeufigkeiten: HK, baustoffe: BAUSTOFFE }, null, {}, true)!; };
const efh: Werte = { nutzung: 'efh', massnahme: 'neubau', geschosszahl: 1, programm: JSON.stringify([{ was: 'Haus', zimmer: 5, anzahl: 1, flaeche: 140 }]), nachbarn: 'frei' };
function haus(gesagt: [string, string][] = [], quer = QUER) {
  const vorlagen = bau(quer), k = katalog(vorlagen), belege = new Map<string, BelegDaten>([['E', { stufe: 'B', quelle: 'Entscheidung' }]]), zeilen = gesagt.map(([eigenschaft, wort]) => ({ id: randomUUID() as string, werte: { gebaeude: 'H', eigenschaft, wort, zustand: 'ziel', beleg: 'E' } as Werte })), eigen = eigeneZeilen(zeilen, belege);
  for (const gr of annahmenAus(efh, 'H', eigen, null, HK)) { belege.set(gr.kennung, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung }); for (const x of gr.aussagen) zeilen.push({ id: randomUUID(), werte: annahmeWerte('H', x, gr.kennung) }); }
  const faelle = faelleAus(efh, eigen, false, HK).map((f) => { const h = hausAus(efh, 'H', zeilen, belege, null, HK, undefined, f.wahl, { vorlagen: vorlagen.bau })!; return { ...f, h, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256) }; });
  return { h: faelle[0]!.h, d: zusammenlegen(faelle, 'H', 'kosten'), k };
}
const GESTALT: [string, string][] = [['dach_oben', 'ausgebaut'], ['unter_eg', 'kein_keller']], nah = (a: number | null | undefined, b: number, was = '') => assert.ok(a != null && Math.abs(a - b) < 0.0006, `${was} ${a} statt ${b}`);

test('Neubau: U-Werte der Hülle aus den Schichten – Wand, Fenster, Haustür, Dach mit Sparren, Boden aus Platte und Fußboden', () => {
  const { d } = haus([...GESTALT, ['neu_aussenwand', '331.01'], ['neu_dachtragwerk', '361.02']]), l = d.neuhuelle(null), je = new Map(l.map((x) => [x.id, x])); assert.deepEqual(l.map((x) => [x.id, x.typ, x.ref]), [['wand', 'wand', 0.28], ['fenster', 'fenster', 1.3], ['tuer', 'tuer', 1.8], ['oben', 'steildach', 0.2], ['unten', 'bodenplatte', 0.35]]);
  // 0,13 + 0,01/0,7 + 0,175/1,1 + 0,16/0,032 + 0,04
  nah(je.get('wand')!.u, 1 / (0.17 + 0.01 / 0.7 + 0.175 / 1.1 + 5), 'Wand'); assert.deepEqual(je.get('wand')!.lagen.map((x) => x.text), ['EPS 032, 16 cm', 'KS 17,5', 'Gipsputz'], 'von außen nach innen');
  assert.equal(je.get('fenster')!.u, 0.95); assert.deepEqual([je.get('tuer')!.u, je.get('tuer')!.flaeche], [1.1, null]);
  // Dach: 24 cm passen nicht zwischen 18 cm hohe Sparren – gerechnet mit 18; Holzanteil 8/80 = 0,1; Mittel aus oberem und unterem Grenzwert (DIN EN ISO 6946)
  const rest = 0.1 + 0.04 + 0.0125 / 0.25, oben = 1 / (0.9 / (rest + 0.18 / 0.035) + 0.1 / (rest + 0.18 / 0.13)), unten = rest + 1 / (0.9 / (0.18 / 0.035) + 0.1 / (0.18 / 0.13)); nah(je.get('oben')!.u, 2 / (oben + unten), 'Dach'); assert.match(je.get('oben')!.hinweis!, /24 cm.*18 cm/);
  // Boden: 0,17 + 0,05/1,4 + 0,06/0,035 + 0,2/2,3 + 0,1/0,035 + 0
  nah(je.get('unten')!.u, 1 / (0.17 + 0.05 / 1.4 + 0.06 / 0.035 + 0.2 / 2.3 + 0.1 / 0.035), 'Boden');
  const v = huellverlust(l); assert.ok(Math.abs(v.haus - l.reduce((x, t) => x + (t.flaeche ?? 0) * t.u!, 0)) < 1e-9 && v.referenz > v.haus);
  assert.ok(Math.abs(je.get('oben')!.flaeche! - d.bauteile.find((b) => b.element === 'neu.dachinnen')!.neu!.stuecke[0]!.mengen[0]!.menge) < 1e-9, 'die Dachfläche ohne Überstand');
});

test('Neubau: unter einem kalten Dach grenzt die oberste Decke, über einem Keller seine Decke – jede aus Rohdecke und Dämmung', () => {
  const decke = { '351.02': [s('Decke', 40, { k: 'a', t: 'Beton 18', lagen: [{ s: 'beton', d: 18 }] })], '354.01': [s('Putz', 30, { k: 'a', t: 'Gipsputz', lagen: [{ s: 'putz', d: 1 }] })], '354.07': [s('Dämmung', 20, { k: 'a', t: 'EPS 10', lagen: [{ s: 'eps', d: 10 }] })], '353.05': [s('Dämmung', 50, { k: 'a', t: 'EPS 4', lagen: [{ s: 'eps', d: 4 }] })] };
  const l = haus([['dach_oben', 'kalt'], ['unter_eg', 'keller_kalt'], ['neu_decke', '351.02'], ['neu_waermeverteilung', 'fbh']], { ...QUER, ...decke }).d.neuhuelle(null), je = new Map(l.map((x) => [x.id, x]));
  // oberste Decke: 24 cm Mineralwolle auf der Decke, wie im Bestand
  assert.equal(je.get('oben')!.typ, 'ogd'); nah(je.get('oben')!.u, 1 / (0.2 + 0.01 / 0.7 + 0.18 / 2.3 + 0.24 / 0.035), 'oberste Decke'); assert.deepEqual(je.get('oben')!.lagen.map((x) => x.stoff), ['bs-mw_035', 'beton', 'putz']);
  assert.equal(je.get('unten')!.typ, 'kellerdecke'); nah(je.get('unten')!.u, 1 / (0.34 + 0.04 / 0.035 + 0.18 / 2.3 + 0.01 / 0.7 + 0.1 / 0.035), 'Kellerdecke');
});

test('Neubau: der Wärmeverlust reiht Entscheidungen nach U-Wert mal Fläche und nennt je Weg den des ganzen Hauses', () => {
  const { d } = haus(GESTALT), sockel = huellverlust(d.neuhuelle(null)).haus, f = rangliste(d, ['waerme']), wand = f.find((x) => x.eigenschaft === 'ziel_neu_aussenwand')!;
  assert.equal(f[0]!.eigenschaft, 'ziel_neu_aussenwand', 'die ungedämmte Wand ändert am meisten'); assert.ok(wand.anteil > 0.9);
  const mit = (wert: string) => huellverlust(d.neuhuelle(null, { name: 'H.ziel_neu_aussenwand', wert })).haus, folge = (wert: string) => wand.folgen.find((x) => x.wert === wert)!.mittel;
  assert.ok(Math.abs(folge('331.02') - folge('331.01') - (mit('331.02') - mit('331.01'))) < 1e-6); assert.ok(mit('331.02') > 2 * mit('331.01')); assert.ok(Math.abs(mit('331.01') - sockel) < 1e-9, 'gezeigt wird der erste Weg');
  // Vorlagen, die keinen Querschnitt nennen (hier 331.03): der U-Wert bleibt offen, der Verlust unverändert – geraten wird nichts
  assert.equal(d.neuhuelle(null, { name: 'H.ziel_neu_aussenwand', wert: '331.03' })[0]!.u, null);
  // was keine Grenze ist, ändert nichts
  assert.equal(f.find((x) => x.eigenschaft === 'ziel_neu_innenwand')!.anteil, 0);
});

test('Neubau: ohne Querschnitte im Baukasten (vor Fassung 4) gibt es keine U-Werte, ein fehlender Rechenwert steht beim Namen da', () => {
  const alt = haus([...GESTALT, ['neu_aussenwand', '331.01']], { '334.01': QUER['334.01']! }).d.neuhuelle(null); assert.equal(alt.find((x) => x.id === 'wand')!.u, null); assert.deepEqual(alt.find((x) => x.id === 'wand')!.fehlt, ['Vorlage 331.01']);
  const l = haus([...GESTALT, ['neu_schichten_322.04', 'g|a']]).d.neuhuelle(null).find((x) => x.id === 'unten')!; assert.equal(l.u, null); assert.deepEqual(l.fehlt, ['Schaumglasschotter']);
});

test('Neubau im Gebäudemodell: das Bauteil trägt Schichten mit Dicke, Baustoff, Rechenwert und Sparren – der U-Wert der Fenster steht am Aufbau', () => {
  const { h, d } = haus([...GESTALT, ['neu_aussenwand', '331.01']]), soll = sollAus('H', d.bauteile, { baustoffId: (x) => `id-${x}`, lambda: () => null }, h.planTeile, d.bestand, h.flaechenBeleg), auf = (kennung: string) => { const b = soll.bauteile.find((x) => x.kennung === kennung)!; return soll.aufbauten.find((x) => x.kennung === b.aufbau)!; };
  assert.deepEqual(auf('gw:neu.wand.0:ziel').schichten.map((x) => [x.werte.reihe, x.werte.material, x.werte.dicke, x.werte.baustoff, x.werte.lambda]), [[1, 'Dämmung: EPS 032, 16 cm', 16, 'id-eps', 0.032], [2, 'Tragschicht: KS 17,5', 17.5, 'id-ks', null], [3, 'Innenseite: Gipsputz', 1, 'id-putz', null]]);
  const dach = auf('gw:neu.dach:ziel').schichten; assert.deepEqual(dach.map((x) => [x.werte.material, x.werte.dicke, x.werte.gefach_baustoff, x.werte.gefach_breite, x.werte.gefach_abstand]), [['Deckung: Ziegel', null, null, null, null], ['Sparren: Sparren 8/18', null, null, null, null], ['Paket: Mineralwolle 24 cm', 18, 'id-holz', 8, 80], ['Paket: Gipsplatte', 1.25, null, null, null]]);
  assert.equal(new Set(dach.map((x) => x.kennung)).size, dach.length); assert.deepEqual(auf('gw:neu.platte:ziel').schichten.map((x) => x.werte.material), ['Platte: Beton 20', 'Dämmung unter Platte: XPS 10'], 'Böden von oben nach unten');
  assert.equal(auf('gw:neu.fenster.0:ziel').werte.u_wert, 0.95); assert.equal(auf('gw:neu.haustuer:ziel').werte.u_wert, 1.1);
});

test('Baukasten von Hand: eine Option mit einer Lage bringt Dicke, Baustoff, Rechenwert und Holz mit', () => {
  const v = vorlageLesen(JSON.stringify({ schichten: [...QUER['331.01']!, s('Ständer', 50, { k: 'a', t: 'Ständer 6/16', lagen: [{ s: 'mw', d: 16, holz: { s: 'holz', b: 6, a: 62.5 } }] })] })), z = ausVorlage({ code: 'x', einheit: 'm²' }, v, [0, 1, 0, 0], (x) => `id-${x}`).schichten;
  assert.deepEqual(z.map((x) => [x.dicke, x.baustoff, x.lambda ?? null, x.gefach_breite ?? null]), [[17.5, 'id-ks', null, null], [20, 'id-eps', 0.032, null], [1, 'id-putz', null, null], [16, 'id-mw', null, 6]]);
  // zwei Hölzer liegen kreuzweise, eine Deckenbekleidung unter einem Dach innen
  const q = querschnitt([{ vorlage: '361.03', schichten: [{ id: 'b', name: 'Balken', text: 'Balken', teile: [], schicht: true, quer: { stelle: 45, lagen: [] } }] }, { vorlage: '354.08', schichten: [{ id: 'g', name: 'Bekleidung', text: 'GKB', teile: [], schicht: true, quer: { stelle: 30, lagen: [{ s: 'gkb', d: 1.25 }] } }] }])!; assert.deepEqual(q.lagen.map((x) => x.id), ['b', 'g']);
  assert.equal(neuhuelle(katalog(bau(QUER)), []).length, 0);
});

test('Vorlage zu einem Aufbau aus dem Plan (Entscheidung vom 25.12.2026): nach Baustoff und Dicke, lieber keine als eine falsche', () => {
  const o = (k: string, t: string, lagen: Querlage[], std = false) => ({ k, t, teile: [[`p.${k}`, 1]] as [string, number][], lagen, ...(std ? { std } : {}) });
  const wdvs: Kandidat = { code: '331.01', name: 'AW Mauerwerk + WDVS', einheit: 'm²', daten: { fest: [], schichten: [
    { name: 'Tragschicht', o: 50, optionen: [o('KS 17,5', 'Kalksand-Plansteine d = 17,5 cm', [{ s: 'bs-ks_1800', d: 17.5 }], true), o('KS 24', 'Kalksand-Plansteine d = 24 cm', [{ s: 'bs-ks_1800', d: 24 }])] },
    { name: 'Wärmedämmung außen', o: 30, optionen: [o('EPS 16', 'WDVS EPS, 16 cm', [{ s: 'bs-eps_035', d: 16 }], true), o('EPS 20', 'WDVS EPS, 20 cm', [{ s: 'bs-eps_035', d: 20 }])] },
    { name: 'Innenseite', o: 80, optionen: [o('Gipsputz', 'Gipsputz 15 mm', [{ s: 'bs-putz_kalkgips', d: 1.5 }], true)] }] } };
  const flach: Kandidat = { code: '363.15', name: 'Flachdach', einheit: 'm²', daten: { fest: [], schichten: [{ name: 'Dämmung', o: 45, optionen: [o('MW 20', 'Mineralwolle 20 cm', [{ s: 'bs-mw_035', d: 20 }], true)] }, { name: 'Abdichtung', o: 10, optionen: [o('PYE', 'Bitumenabdichtung', [{ s: 'bs-bitumen_bahn', d: 0.8 }], true)] }] } };
  const plan = [{ material: 'Außenputz', dicke: 1.5 }, { material: 'EPS 035', dicke: 20 }, { material: 'Kalksandstein', dicke: 24 }, { material: 'Gipsputz', dicke: 1.5 }], v = vorlageZumPlan(plan, [wdvs])!;
  assert.deepEqual([v.code, v.wahl, v.eindeutig, v.nichtInVorlage], ['331.01', [1, 1, 0], true, ['Außenputz 1,5 cm']]);
  // die Dicke aus dem Plan bleibt, auch wo die Option eine andere hat; was die Vorlage nicht kennt, bleibt ohne Positionen stehen
  const knapp = [plan[0]!, { material: 'EPS 035', dicke: 18 }, plan[2]!, plan[3]!], k = vorlageZumPlan(knapp, [wdvs])!, { schichten } = ausVorlage({ code: '331.01', einheit: 'm²' }, wdvs.daten, k.wahl);
  const aus = mitPlan(schichten, wdvs.daten, knapp, k);
  assert.deepEqual(aus.map((w) => [w.material, w.dicke, !!w.teile]), [['Außenputz', 1.5, false], ['Wärmedämmung außen: WDVS EPS, 20 cm', 18, true], ['Tragschicht: Kalksand-Plansteine d = 24 cm', 24, true], ['Innenseite: Gipsputz 15 mm', 1.5, true]], 'von außen nach innen, wie im Plan');
  // ein anderer Dämmstoff ist nicht dasselbe (26.12.2026): Gibt es ihn in der Vorlage, wird er genommen; gibt es ihn nicht, ist der Vorschlag nicht eindeutig
  const mw = plan.map((x, i) => (i === 1 ? { material: 'Mineralwolle WDVS', dicke: 20 } : x)), mitMw: Kandidat = { ...wdvs, daten: { ...wdvs.daten, schichten: wdvs.daten.schichten.map((x, i) => (i === 1 ? { ...x, optionen: [...x.optionen, o('MW 20', 'WDVS Mineralwolle 035, 20 cm', [{ s: 'bs-mw_fassade_035', d: 20 }])] } : x)) } };
  assert.deepEqual([vorlageZumPlan(mw, [wdvs])!.eindeutig, vorlageZumPlan(mw, [mitMw])!.eindeutig, vorlageZumPlan(mw, [mitMw])!.wahl], [false, true, [1, 2, 0]]);
  // zeigt der Plan keine Dämmung unter der Platte, gilt die Variante ohne – nicht die übliche mit XPS
  const platte: Kandidat = { code: '322.04', name: 'Bodenplatte', einheit: 'm²', daten: { fest: [], schichten: [{ name: 'Dämmung unter Platte', o: 20, optionen: [o('XPS 10', 'XPS 10 cm', [{ s: 'bs-xps_035', d: 10 }], true), o('PE-Folie', 'ohne Dämmung, PE-Folie', [])] }, { name: 'Platte', o: 40, optionen: [o('BP 20', 'Stahlbeton 20 cm', [{ s: 'bs-beton_stb1', d: 20 }], true)] }] } };
  const bp = vorlageZumPlan([{ material: 'Stahlbeton', dicke: 20 }], [platte])!; assert.deepEqual([bp.wahl, Math.round(bp.anteil * 100), bp.eindeutig], [[1, 0], 100, false]);
  // kein Vorschlag: „Mauerwerk“ nennt keinen Stein, ein Ziegeldach ist kein abgedichtetes Flachdach, ein Estrich fehlt der Vorlage
  assert.equal(vorlageZumPlan([{ material: 'Mauerwerk', dicke: 24 }, { material: 'Putz', dicke: 1.5 }], [wdvs]), null);
  assert.equal(vorlageZumPlan([{ material: 'Dachziegel', dicke: 2 }, { material: 'Mineralwolle', dicke: 20 }], [flach]), null);
  assert.equal(vorlageZumPlan([{ material: 'Zementestrich', dicke: 6 }, { material: 'Kalksandstein', dicke: 24 }], [wdvs]), null);
});

test('Bauteile, von denen der Plan nur die Größe nennt: Fenster nach ihrer Größe, Türen nach ihrer Lage, das Dach nach dem, was darunter liegt', () => {
  const t = (werte: Werte) => ({ werte }), f = (laenge: number | null, hoehe: number | null, mehr: Werte = {}) => t({ art: 'fenster', lage: 'aussen', einheit: 'stk', laenge, hoehe, ...mehr });
  const teile = [f(1, 1), f(1.2, 1.4), f(1.3, 1.4), f(2, 1.4), f(1, 2.2), f(null, null), f(0.8, 0.6, { name: 'unten' }), t({ art: 'tuer', lage: 'aussen', einheit: 'stk' }), t({ art: 'tuer', lage: 'innen', einheit: 'stk', raum: 'Bad' }), t({ art: 'tuer', lage: 'innen', einheit: 'stk', raum: 'Badminton' }),
    t({ art: 'dach', einheit: 'm2', menge: 80 }), t({ art: 'aussenwand', einheit: 'm2' })];
  const o = { raumName: (z: { werte: Werte }) => String(z.werte.raum ?? ''), imKeller: (z: { werte: Werte }) => z.werte.name === 'unten' };
  const kurz = (dach: string | null) => Object.fromEntries(vorlagenOhneAufbau(teile, { ...o, dach }).map((g) => [g.codes.join('+'), g.teile.length]));
  // 1,0 m² klein; 1,68 und 1,82 m² mittel; 2,8 m² groß; 2,20 m hoch eine Fenstertür; ohne Maße kein Vorschlag
  assert.deepEqual(kurz('ausgebaut'), { '334.05': 1, '334.06': 2, '334.07': 1, '334.08': 1, '334.14': 1, '334.10': 1, '344.02': 1, '344.01': 1, '361.02+363.01+364.03': 1 });
  assert.equal(kurz('flach')['361.04+363.09'], 1); assert.equal(kurz('kalt')['361.02+363.01'], 1); assert.equal(kurz(null)['361.02+363.01'], 1);
});

test('Eine Decke, die der Plan mit Fußboden zeigt, bekommt je Teil eine Vorlage: Fußboden, Rohdecke, Unterseite (26.12.2026)', () => {
  const o = (k: string, t: string, lagen: Querlage[], std?: boolean) => ({ k, t, teile: [[`x${k}`, 1]] as [string, number][], lagen, ...(std ? { std: true } : {}) });
  const vorlage = (code: string, name: string, ...schichten: Kandidat['daten']['schichten']): Kandidat => ({ code, name, einheit: 'm²', daten: { fest: [], schichten } });
  const daemm = { name: 'Dämmung', o: 50, optionen: [o('EPS', 'EPS 40 mm + Trittschall 30 mm', [{ s: 'bs-eps_035', d: 4 }, { s: 'bs-trittschall_mw', d: 3 }], true)] }, estrich = { name: 'Estrich', o: 60, optionen: [o('CT', 'Zementestrich 50 mm', [{ s: 'bs-estrich_zement', d: 5 }], true), o('CTH', 'Heizestrich 65 mm', [{ s: 'bs-estrich_zement', d: 6.5 }])] };
  const V = [vorlage('351.02', 'StB-Decke', { name: 'Decke', o: 40, optionen: [o('18', 'd = 18 cm', [{ s: 'bs-beton_stb1', d: 18 }], true), o('20', 'd = 20 cm', [{ s: 'bs-beton_stb1', d: 20 }])] }),
    vorlage('353.01', 'Estrich + Fliesen', daemm, estrich, { name: 'Fliesen', o: 90, optionen: [o('F', 'Feinsteinzeug 30 × 60', [], true)] }), vorlage('353.02', 'Estrich + Parkett', daemm, estrich, { name: 'Parkett', o: 90, optionen: [o('P', 'Fertigparkett', [], true), o('Q', 'Fertigparkett 4 mm', [])] }),
    vorlage('354.01', 'Deckenputz', { name: 'Putz', o: 30, optionen: [o('G', 'Gipsputz 10 mm', [{ s: 'bs-putz_kalkgips', d: 1 }], true)] })];
  const plan = [{ material: 'Parkett', dicke: 1.5 }, { material: 'Zementestrich', dicke: 6 }, { material: 'Trittschalldämmung', dicke: 3 }, { material: 'EPS 035', dicke: 4 }, { material: 'Stahlbeton', dicke: 20 }, { material: 'Innenputz', dicke: 1 }];
  const kurz = (l: ReturnType<typeof vorlagenZurDecke>) => l?.map((t) => [t.code, t.wahl, t.stellen, t.eindeutig]);
  assert.deepEqual(kurz(vorlagenZurDecke(plan, V, 'decke')), [['353.02', [0, 0, 0], [0, 1, 2, 3], false], ['351.02', [1], [4], false], ['354.01', [0], [5], false]]);
  // umgekehrt gezeichnet dasselbe, ohne Belag die übliche Vorlage, mit Heizestrich dessen Option
  assert.deepEqual(vorlagenZurDecke([...plan].reverse(), V, 'decke')?.map((t) => t.code), ['354.01', '351.02', '353.02']);
  assert.deepEqual(vorlagenZurDecke(plan.slice(1).map((x, i) => (i ? x : { ...x, material: 'Heizestrich' })), V, 'decke')?.[0]!.wahl, [0, 1, 0]);
  // ohne Estrich ist es keine Decke mit Fußboden; eine dicke Schicht, die keine Vorlage kennt, lässt den Vorschlag ausfallen
  assert.equal(vorlagenZurDecke(plan.slice(4), V, 'decke'), null); assert.equal(vorlagenZurDecke([...plan, { material: 'Mineralwolle', dicke: 12 }], V, 'decke'), null);
});

test('Holzbalkendecke mit Fußboden aus dem Plan: Balken mit Beplankung, Fußboden, Bekleidung darunter; die Balkenhöhe wird nicht zur Dämmdicke (27.12.2026)', () => {
  const o = (k: string, t: string, lagen: Querlage[], std?: boolean) => ({ k, t, teile: [[`x${k}`, 1]] as [string, number][], lagen, ...(std ? { std: true } : {}) });
  const vorlage = (code: string, name: string, ...schichten: Kandidat['daten']['schichten']): Kandidat => ({ code, name, einheit: 'm²', daten: { fest: [], schichten } });
  const zwischen = (b: number): Querlage[] => [{ s: 'bs-mw_035', d: 10, holz: { s: 'bs-holz_nadel', b, a: 62.5 } }];
  const V = [vorlage('351.02', 'StB-Decke', { name: 'Decke', o: 40, optionen: [o('18', 'd = 18 cm', [{ s: 'bs-beton_stb1', d: 18 }], true)] }),
    vorlage('351.04', 'Holzbalkendecke Neubau', { name: 'Balkenlage', o: 38, optionen: [o('20', 'KVH 100 × 200 mm, gedämmt', zwischen(10), true), o('24', 'KVH 120 × 240 mm, gedämmt', zwischen(12))] },
      { name: 'Beplankung', o: 42, optionen: [o('R', 'Rauspundboden 24 mm', [{ s: 'bs-schalung', d: 2.4 }], true), o('O', 'OSB/4-Platten 22 mm', [{ s: 'bs-osb', d: 2.2 }])] }),
    vorlage('353.02', 'Estrich + Parkett', { name: 'Dämmung', o: 50, optionen: [o('T', 'Trittschalldämmung 30 mm', [{ s: 'bs-trittschall_mw', d: 3 }], true)] }, { name: 'Estrich', o: 60, optionen: [o('CT', 'Zementestrich 50 mm', [{ s: 'bs-estrich_zement', d: 5 }], true)] }, { name: 'Parkett', o: 90, optionen: [o('P', 'Fertigparkett', [], true)] }),
    vorlage('354.02', 'Abgehängte GK-Decke', { name: 'Bekleidung', o: 30, optionen: [o('A', 'GKB 12,5 mm', [{ s: 'bs-gkb', d: 1.25 }], true)] }), vorlage('354.08', 'Holzbalkendecke unterseitig bekl.', { name: 'Bekleidung', o: 30, optionen: [o('B', 'Federschiene, 1 × 12,5 mm GKB', [{ s: 'bs-gkb', d: 1.25 }], true)] })];
  const plan = [{ material: 'Parkett', dicke: 1.5 }, { material: 'Zementestrich', dicke: 5 }, { material: 'Trittschalldämmung', dicke: 3 }, { material: 'OSB', dicke: 2.2 }, { material: 'Holzbalken', dicke: 24 }, { material: 'Lattung', dicke: 3 }, { material: 'Gipskarton', dicke: 1.25 }];
  const l = vorlagenZurDecke(plan, V, 'decke')!;
  assert.deepEqual(l.map((t) => [t.code, t.wahl, t.stellen, t.eindeutig]), [['353.02', [0, 0, 0], [0, 1, 2], false], ['351.04', [1, 1], [3, 4], false], ['354.08', [0], [5, 6], false]]);
  assert.deepEqual(l[2]!.nichtInVorlage, ['Lattung']); assert.deepEqual(vorlagenZurDecke([...plan].reverse(), V, 'decke')?.map((t) => t.code), ['354.08', '351.04', '353.02']);
  // übernommen: 10 cm Dämmung zwischen den Balken aus der Vorlage, der Rest der gezeichneten Höhe ist Luft – liegt oben, wenn der Plan oben anfängt
  const roh = V[1]!.daten, neu: Werte[] = [{ material: 'Beplankung: OSB/4-Platten 22 mm', dicke: 2.2 }, { material: 'Balkenlage: KVH 120 × 240 mm, gedämmt', dicke: 10, baustoff: 'mw', gefach_baustoff: 'holz', gefach_breite: 12, gefach_abstand: 62.5 }], stueck = l[1]!.stellen.map((j) => ({ ...plan[j]! }));
  assert.deepEqual(mitPlan(neu, roh, stueck, l[1]!, 'luft').map((w) => [w.material, w.dicke, w.baustoff ?? null, w.gefach_breite ?? null]), [['Beplankung: OSB/4-Platten 22 mm', 2.2, null, null], ['Luft zwischen den Balken', 14, 'luft', 12], ['Balkenlage: KVH 120 × 240 mm, gedämmt', 10, 'mw', 12]]);
  // sagt der Plan selbst, was zwischen den Balken liegt, gilt das
  assert.deepEqual(mitPlan(neu, roh, [stueck[0]!, { ...stueck[1]!, baustoff: 'zellulose', gefach_baustoff: 'holz' }], l[1]!, 'luft').map((w) => [w.dicke, w.baustoff ?? null]), [[2.2, null], [24, 'zellulose']]);
  // Beton auf Balken ist eine Verbunddecke, keine von beiden; ohne Bekleidung darunter bleibt es bei zwei Vorlagen
  assert.equal(vorlagenZurDecke([...plan.slice(0, 4), { material: 'Stahlbeton', dicke: 8 }, ...plan.slice(4)], V, 'decke'), null);
  assert.deepEqual(vorlagenZurDecke(plan.slice(0, 5), V, 'decke')?.map((t) => t.code), ['353.02', '351.04']);
});
