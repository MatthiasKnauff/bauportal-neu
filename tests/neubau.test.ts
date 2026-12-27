// Der Neubau im Gebäudewissen: aus Flächenprogramm und Geschossen das Haus mit seinen Wegen, Entscheidungen, Kosten, und was davon ins Gebäudemodell geht.
// Vorlagen und Preise sind erfunden: je Vorlage eine Schicht mit einer Position zum Preis 1 – so lässt sich nachrechnen, was gerechnet wird.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { Werte } from '../src/kern/modell';
import { haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import type { BelegDaten } from '../src/module/gebaeudewissen/aussagen';
import { zusammenlegen } from '../src/module/gebaeudewissen/faelle';
import { moeglichLesen, sollAus } from '../src/module/gebaeudewissen/generator';
import { BANK_BREIT, BANK_SCHMAL, GERUEST, OGD, annahmeWerte, annahmenAus, eigeneZeilen, faelleAus, hausAus, katalogAus, vorlagenAus, vorlagenNummern, type KatPos, type Neubaustand } from '../src/module/gebaeudewissen/haus';
import { NEUBAU_VORLAGEN, istNeubau, ohneNeubaukosten, programmFlaeche, programmLesen } from '../src/module/gebaeudewissen/neubau';
import { eigeneArten } from '../src/module/gebaeudewissen/plan';
import { durchstich, merker } from '../src/module/gebaeudewissen/wand';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { RECHENWERTE, vorlageRueckbau, vorlageWdvs } from './wissendaten';

const HK = haeufigkeitenAus((haeufig as { eintraege: { werte: Werte }[] }).eintraege.map((x) => x.werte));
const EINHEIT: Record<string, string> = { '334.10': 'St', '344.01': 'St', '344.02': 'St', '344.05': 'St', '351.06': 'St', '351.07': 'St', '363.21': 'm' };
const einheit = (v: string) => EINHEIT[v] ?? (/^4(1|21|31|44.06|46|5)/.test(v) || v === '444.06' ? 'St' : 'm²');
const o = (k: string, t: string, code: string, std = false) => ({ k, t, teile: [[code, 1]] as [string, number][], ...(std ? { std } : {}) });
/** Vorlagen, an denen etwas nach dem Haus gewählt wird, haben die Worte des Baukastens; alle übrigen eine Schicht. */
const besonders: Record<string, { name: string; optionen: ReturnType<typeof o>[] }[]> = {
  '421.01': [{ name: 'Wärmepumpe', optionen: [o('8', 'Monoblock 8 kW (A2/W35)', 'WP8', true), o('12', 'Monoblock 12 kW (A2/W35)', 'WP12'), o('25', 'Monoblock 25 kW (A2/W35)', 'WP25')] }],
  '421.03': [{ name: 'WP + Sonden', optionen: [o('9', 'Sole-WP 9 kW mit Sonden', 'SO9', true)] }], '421.07': [{ name: 'Station', optionen: [o('30', 'Station 30 kW', 'FW30', true)] }], '421.06': [{ name: 'Kessel', optionen: [o('25', 'Pelletkessel 25 kW', 'PK25', true)] }],
  '431.01': [{ name: 'Gerät', optionen: [o('a', 'Lüftungsgerät (Wohnung bis ca. 90 m²)', 'LG90', true), o('b', 'Lüftungsgerät (Wohnung bis ca. 150 m²)', 'LG150')] }],
  '444.01': [{ name: 'Verteilung', optionen: [o('a', 'Unterverteilung je Wohnung bis 85 m²', 'UV85', true), o('b', 'Unterverteilung je Wohnung bis 130 m²', 'UV130')] }], '444.06': [{ name: 'Zählerschrank', optionen: [o('a', 'Zählerschrank 2 Zählerplätze (EFH)', 'ZS2', true), o('b', 'Zählerschrank 8 Zählerplätze (MFH)', 'ZS8')] }],
  '456.01': [{ name: 'Ausstattung', optionen: [o('a', '3 Rauchwarnmelder Einzelgerät', 'RM3', true), o('b', '5 Rauchwarnmelder Einzelgerät', 'RM5'), o('c', '7 Rauchwarnmelder Einzelgerät', 'RM7')] }],
  '324.01': [{ name: 'Estrich', optionen: [o('a', 'Zementestrich 50 mm', 'ZE', true), o('b', 'Zement-Heizestrich 50 mm über Rohr', 'HE')] }], '422.03': [{ name: 'System', optionen: [o('a', 'Heizkörper-Zweirohrsystem MSV', 'HK', true), o('b', 'Zuleitungen zu Heizkreisverteilern (FBH)', 'FB')] }],
  '391.07': [{ name: 'Projekt', optionen: [o('a', 'EFH, BGF 250 m²', 'BEE', true), o('b', 'MFH, BGF 1.500 m²', 'BEM')] }], '412.15': [{ name: 'Fliesen', optionen: [o('a', 'ohne Fliesen', 'BO', true), o('b', 'Abdichtung, Wandfliesen 20 m²', 'BF')] }],
  '331.01': [{ name: 'Tragschicht', optionen: [o('a', 'KS 17,5', 'KS17', true)] }, { name: 'Wärmedämmung außen', optionen: [o('16', 'WDVS EPS 032, 16 cm', 'EPS16', true), o('12', 'WDVS EPS 032, 12 cm', 'EPS12')] }],
  '335.14': [{ name: 'Sockeldämmung', optionen: [o('12', 'Sockeldämmung XPS 12 cm', 'XPS12', true), o('16', 'Sockeldämmung XPS 16 cm', 'XPS16'), o('p', 'ohne Dämmung, Zementsockelputz', 'SP')] }],
  '331.02': [{ name: 'Tragschicht', optionen: [o('a', 'Planziegel 36,5 cm', 'PZ36', true), o('b', 'Planziegel 42,5 cm', 'PZ42')] }],
};
const vorlagen = vorlagenAus([{ code: '335.01', aufbau: JSON.stringify(vorlageWdvs) }, { code: '394.07', aufbau: JSON.stringify(vorlageRueckbau) }, ...NEUBAU_VORLAGEN.map((code) => ({ code, name: `Vorlage ${code} je ${einheit(code)}`, einheit: einheit(code), aufbau: JSON.stringify({ fest: [], schichten: besonders[code] ?? [{ name: 'Schicht', optionen: [o('', `Schicht ${code}`, `P${code}`, true)] }] }) }))] as Werte[], NEUBAU_VORLAGEN).vorlagen!;
const codes = [GERUEST, BANK_SCHMAL, BANK_BREIT, ...Object.values(OGD), ...Object.values(vorlagen.bau!).flatMap((v) => v.daten.schichten.flatMap((s) => s.optionen.flatMap((x) => x.teile.map(([c]) => c))))];
/** Preise: jede Position 1 €; `teurer` sagt, was mehr kostet. */
const katalog = (teurer: Record<string, number> = {}) => katalogAus({ positionen: new Map(codes.map((code): [string, KatPos] => { const p = teurer[code] ?? 1; return [code, { code, kurz: code, einheit: 'm²', von: p, mittel: p, bis: p, stunden: 0.1, genauigkeit: 'A' }]; })), vorlagen, bestand: { wand: {} }, haeufigkeiten: HK, baustoffe: RECHENWERTE }, null, {}, true)!;
const programm = (...z: [number, number, number][]) => JSON.stringify(z.map(([zimmer, anzahl, flaeche]) => ({ was: 'Wohnung', zimmer, anzahl, flaeche })));
const mfh: Werte = { nutzung: 'mfh', massnahme: 'neubau', geschosszahl: 3, programm: programm([3, 4, 75], [2, 2, 55]), nachbarn: 'frei' };
/** Alles, was für ein Haus zu rechnen ist – die Annahmen stehen schon als Zeilen da, wie der Server sie führt. */
function haus(g: Werte, gesagt: [string, string][] = [], k = katalog(), neu: Neubaustand = {}) {
  const belege = new Map<string, BelegDaten>([['E', { stufe: 'B', quelle: 'Entscheidung' }]]), zeilen = gesagt.map(([eigenschaft, wort]) => ({ id: randomUUID() as string, werte: { gebaeude: 'H', eigenschaft, wort, zustand: 'ziel', beleg: 'E' } as Werte })), eigen = eigeneZeilen(zeilen, belege);
  for (const gr of annahmenAus(g, 'H', eigen, null, HK)) { belege.set(gr.kennung, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung }); for (const x of gr.aussagen) zeilen.push({ id: randomUUID(), werte: annahmeWerte('H', x, gr.kennung) }); }
  const faelle = faelleAus(g, eigen, false, HK).map((f) => { const h = hausAus(g, 'H', zeilen, belege, null, HK, undefined, f.wahl, { vorlagen: vorlagen.bau, ...neu })!; assert.deepEqual(h.fehlend, [], 'alle Annahmen stehen da'); return { ...f, haus: h, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256) }; });
  return { faelle, h: faelle[0]!.haus, d: zusammenlegen(faelle, 'H', 'kosten'), belege };
}
const stoffe = { baustoffId: () => null, lambda: () => null };

test('Neubau: erst das Flächenprogramm macht aus der Angabe „Neubau“ ein Haus des Assistenten', () => {
  assert.equal(istNeubau(mfh), true); assert.equal(istNeubau({ ...mfh, massnahme: ['neubau', 'anbau'] as never }), true);
  assert.equal(istNeubau({ ...mfh, programm: '' }), false, 'ein Neubau aus einem früheren Projekt hat seine Bauteile schon'); assert.equal(istNeubau({ ...mfh, massnahme: 'umbau' }), false); assert.equal(istNeubau({ ...mfh, nutzung: 'wohnung' }), false);
  assert.equal(programmFlaeche(programmLesen(mfh.programm)), 410); assert.deepEqual(programmLesen('kein JSON'), []); assert.ok(vorlagenNummern(NEUBAU_VORLAGEN).includes('331.01') && !vorlagenNummern().includes('331.01'));
});

test('Neubau: Dach und Keller sind Fälle mit gleichem Gewicht, bis sie entschieden sind; der Bestand ist leer', () => {
  const { faelle, h, d } = haus(mfh); assert.equal(faelle.length, 6); assert.ok(faelle.every((f) => Math.abs(f.gewicht - 1 / 6) < 1e-9));
  assert.deepEqual(h.geschosse.map((x) => [x.ebene, x.neu]), [[0, true], [1, true], [2, true], [3, true]]); assert.equal(h.dachHeute, null); assert.ok(h.elemente.every((e) => e.art === 'huelle' || e.art === 'neu'));
  assert.ok(d.offen.some((x) => x.name === 'H.unter_eg') && d.offen.some((x) => x.name === 'H.ziel_neu_aussenwand')); assert.equal(d.offen.some((x) => x.name === 'H.ziel_neu_geruest'), false, 'wo es nur einen Weg gibt, ist nichts zu entscheiden');
  const e = haus(mfh, [['dach_oben', 'nichts'], ['unter_eg', 'keller_kalt']]); assert.equal(e.faelle.length, 1); assert.deepEqual(e.h.geschosse.map((x) => x.ebene), [-1, 0, 1, 2]); assert.ok(e.h.elemente.some((x) => x.id === 'neu.kellerwand') && e.h.elemente.some((x) => x.id === 'neu.flachdach') && !e.h.elemente.some((x) => x.id === 'neu.dachdeckung'));
  // steht es am Gebäude, ist auch das gesagt
  assert.equal(haus({ ...mfh, keller: 'ohne', dach_oben: 'ausgebaut' }).faelle.length, 1);
});

test('Neubau: die Kosten sind Menge mal Preis aus den Vorlagen, eine Entscheidung macht die Spanne enger', () => {
  const fest: [string, string][] = [['dach_oben', 'ausgebaut'], ['unter_eg', 'kein_keller']], { d } = haus(mfh, fest);
  // Flächenschätzverfahren: 410 m² in 3 + 0,75 Geschossen → 109,33 m² je Geschoss, Fassade 0,66 · 109,33 + 50 = 122,16 m², Fenster 0,2 · 410 m², Boden 1,33 · 109,33 m²
  const wand = d.bauteile.find((b) => b.element === 'neu.aussenwand')!.neu!.stuecke[0]!, summe = wand.mengen.reduce((s, m) => s + m.menge, 0); assert.ok(Math.abs(summe - (122.16 * 3.75 - 82)) < 0.1, String(summe));
  assert.ok(Math.abs(d.bauteile.find((b) => b.element === 'neu.platte')!.neu!.stuecke[0]!.mengen[0]!.menge - 145.41) < 0.05);
  // Innenwände: Kennwert 0,66 m² je m² Brutto-Grundfläche, 3,75 Geschosse zu 145,41 m²
  { const m = d.bauteile.find((b) => b.element === 'neu.innenwand')!.neu!.stuecke[0]!.mengen; assert.ok(Math.abs(m.reduce((s, x) => s + x.menge, 0) - 0.66 * 145.41 * 3.75) < 0.3); assert.ok(m.every((x) => x.aus === 'innenwand')); }
  // ein teurer Weg der Außenwand: Die Folge ist genau der Mehrpreis mal Fläche – das WDVS kostet mit seiner Mauer 2 € je m², im Streifen des Sockels tritt dessen Dämmung an die Stelle der Fassadendämmung
  const teuer = haus(mfh, fest, katalog({ 'P331.03': 101 })).d, f = teuer.rueckfragen.find((x) => x.name === 'H.ziel_neu_aussenwand')!, folge = (w: string) => f.folgen.find((x) => x.wert === w)!.mittel;
  assert.ok(Math.abs(folge('331.03') - folge('331.01') - 99 * summe) < 0.01); assert.equal(teuer.rueckfragen[0]!.name, 'H.ziel_neu_aussenwand', 'was am meisten ändert, steht vorn');
  const gewaehlt = haus(mfh, [...fest, ['neu_aussenwand', '331.03']], katalog({ 'P331.03': 101 })).d, b = gewaehlt.bauteile.find((x) => x.element === 'neu.aussenwand')!.neu!;
  assert.ok(gewaehlt.kosten!.bis - gewaehlt.kosten!.von < teuer.kosten!.bis - teuer.kosten!.von); assert.deepEqual([b.stuecke[0]!.vorlage, b.offen, b.stufe, b.beleg], ['331.03', [], 'B', 'E']);
  // eine Entscheidung für einen Weg, den es hier nicht gibt, zählt nicht: Stahlbeton mit WDVS steht beim Einfamilienhaus nicht zur Wahl
  const efh = haus({ ...mfh, nutzung: 'efh', geschosszahl: 2, programm: programm([5, 1, 150]) }, [...fest, ['neu_aussenwand', '331.04']]).d; assert.ok(efh.kosten && efh.offen.some((x) => x.name === 'H.ziel_neu_aussenwand'));
});

test('Neubau: der Sockel hängt am Weg der Außenwand – ohne Keller ihr unterster Streifen, mit Keller darunter, beim Klinker keiner', () => {
  const gestalt = (keller: string): [string, string][] => [['dach_oben', 'ausgebaut'], ['unter_eg', keller]], EG = 122.16, hoch = (h: ReturnType<typeof haus>['h']) => h.geschosse.find((x) => x.ebene === 0)!.hoehe;
  const wand = (weg: string, keller = 'kein_keller', dazu: [string, string][] = []) => { const x = haus(mfh, [...gestalt(keller), ['neu_aussenwand', weg], ...dazu]), b = x.d.bauteile.find((y) => y.element === 'neu.aussenwand')!, code = (c: string) => b.teile.filter((t) => t.preis.code === c).reduce((s, t) => s + t.menge, 0); return { ...x, b, code }; };
  const a = wand('331.01'), m2 = (EG / hoch(a.h)) * 0.6; assert.ok(Math.abs(a.code('XPS16') - m2) < 0.01, 'so dick wie die Fassade'); assert.ok(Math.abs(a.code('KS17') - a.code('EPS16') - m2) < 0.01, 'dort kommt keine Fassadendämmung hin, die Mauer geht durch');
  assert.ok(Math.abs(wand('331.01', 'kein_keller', [['neu_schichten_331.01', 'a|12']]).code('XPS12') - m2) < 0.01, 'nie dicker als die Fassade'); assert.equal(wand('331.03').b.neu!.stuecke.length, 1); assert.ok(Math.abs(wand('331.02').code('SP') - m2) < 0.01, 'monolithisch: nur Sockelputz');
  const k = wand('331.01', 'keller_kalt'); assert.ok(Math.abs(k.code('XPS16') - (EG / hoch(k.h)) * 0.6) < 0.01); assert.ok(Math.abs(k.code('KS17') - k.code('EPS16')) < 1e-9, 'über dem Keller kommt er dazu');
  // im Gebäudemodell: Die Wand behält ihre ganze Fläche und alle Schichten, was hinter dem Sockel zu leisten ist, steht für sich
  const soll = sollAus('H', a.d.bauteile, stoffe, a.h.planTeile, a.d.bestand, a.h.flaechenBeleg), bauteil = soll.bauteile.find((x) => x.kennung === 'gw:neu.wand.0:ziel')!, an = soll.leistungen.filter((l) => l.bauteil === bauteil.kennung), sockel = soll.leistungen.find((l) => l.kg === '335')!;
  assert.equal(an.length, 2); assert.ok(Math.abs(an.reduce((s, l) => s + Number(l.werte.menge), 0) - Number(bauteil.werte.menge)) < 0.02); assert.equal(soll.aufbauten.find((x) => x.kennung === bauteil.aufbau)!.schichten.length, 2);
  assert.deepEqual(an.map((l) => soll.aufbauten.find((x) => x.kennung === l.aufbau)!.schichten.length).sort(), [1, 2]); assert.deepEqual([sockel.bauteil, sockel.werte.teil, String(sockel.werte.name).includes('(angenommen)')], [null, 'aussenwand', true]);
  // steht die Außenwand schon als eigenes Bauteil da, gehört ihr Sockel zu ihr
  assert.ok(!haus(mfh, [], katalog(), { arten: new Set(['aussenwand']) }).h.elemente.some((e) => e.id === 'neu.aussenwand'));
});

test('Neubau: Geräte nach der Größe des Hauses, gewählte Schichten gelten, was der Baukasten nicht hat, wird gemeldet', () => {
  const { d } = haus(mfh), text = (el: string, v: string) => d.bauteile.find((b) => b.element === el)!.neu!.stuecke.find((s) => s.vorlage === v)!.schichten.map((x) => x.text).join();
  assert.equal(text('neu.heizung', '421.01'), 'Monoblock 25 kW (A2/W35)', '410 m² × 45 W = 18,5 kW'); assert.equal(text('neu.lueftung', '431.01'), 'Lüftungsgerät (Wohnung bis ca. 90 m²)'); assert.equal(text('neu.elektro', '444.06'), 'Zählerschrank 8 Zählerplätze (MFH)');
  assert.equal(text('neu.waermeverteilung', '324.01'), 'Zement-Heizestrich 50 mm über Rohr', 'über der Fußbodenheizung liegt Heizestrich'); assert.equal(text('neu.einrichtung', '391.07'), 'MFH, BGF 1.500 m²');
  assert.ok(d.luecken.some((x) => /Vorlage 421\.03.*keine passende Größe/.test(x)) && d.nichtRechenbar > 0.2, 'die Sole-Wärmepumpe reicht nur bis 9 kW'); assert.equal(d.rueckfragen.find((x) => x.name === 'H.ziel_neu_heizung')!.folgen.some((x) => x.wert === '421.03'), false);
  const s = haus(mfh, [['neu_aussenwand', '331.02'], ['neu_schichten_331.02', 'b']]).d.bauteile.find((b) => b.element === 'neu.aussenwand')!.neu!.stuecke[0]!; assert.equal(s.schichten[0]!.text, 'Planziegel 42,5 cm');
  // ein Büro: ohne Technik und Türen, dafür Bodenbeläge zur Wahl
  const buero = haus({ nutzung: 'buero', massnahme: 'neubau', geschosszahl: 2, programm: programm([0, 10, 20]) }); assert.ok(buero.h.elemente.some((e) => e.id === 'neu.boden') && !buero.h.elemente.some((e) => ['neu.heizung', 'neu.elektro', 'neu.innentuer'].includes(e.id))); assert.equal(buero.h.flaechenBeleg.size, 0, 'für ein Büro gibt es kein Verfahren mit Quelle');
});

test('Neubau: Ist ein Haus für jedes Gerät des Baukastens zu groß, fehlt dieser Posten mit Namen – das übrige Haus wird gerechnet', () => {
  const gross = { ...mfh, programm: programm([3, 16, 75]) }, e: [string, string][] = [['dach_oben', 'nichts'], ['unter_eg', 'keller_kalt']], { d } = haus(gross, e);
  assert.ok(d.kosten && d.kosten.mitte > 0, 'es gibt Kosten'); assert.equal(d.nichtRechenbar, 0); assert.ok(d.luecken.includes('Wärmeerzeuger: fehlt in den Kosten')); assert.ok(d.luecken.includes('Zählerschrank: fehlt in den Kosten'));
  const elektro = d.bauteile.find((b) => b.element === 'neu.elektro')!.neu!.stuecke.map((x) => x.vorlage); assert.ok(elektro.includes('444.01') && !elektro.includes('444.06'), 'die übrige Elektroinstallation zählt');
  // im kleinen Haus reicht ein Weg: dort bleibt der andere nicht wählbar, statt als Null zu zählen
  assert.equal(haus(mfh, e).d.luecken.some((x) => /fehlt in den Kosten/.test(x)), false);
  // fehlt dagegen eine ganze Vorlage, ist der Baukasten unvollständig – dann gibt es weiter keine Zahl
  const k = katalog(), ohne = { ...k, vorlagen: { ...k.vorlagen, bau: Object.fromEntries(Object.entries(k.vorlagen.bau!).filter(([c]) => c !== '444.06')) } }; assert.equal(haus(mfh, e, ohne).d.kosten, null);
});

test('Neubau: was als eigenes Bauteil dasteht, stellt das Programm nicht noch einmal daneben', () => {
  const zeile = (id: string, werte: Werte) => ({ id, werte }), geschosse = [zeile('g', { gebaeude: 'H' }), zeile('x', { gebaeude: 'X' })];
  const arten = eigeneArten([zeile('1', { art: 'aussenwand', zustand: '', geschoss: 'g' }), zeile('2', { art: 'dach', zustand: '', geschoss: 'x' }), zeile('3', { art: 'fenster', zustand: 'abbruch', geschoss: 'g' }), zeile('4', { art: 'decke', zustand: '', geschoss: 'g', kennung: 'gw:neu.decke.0:ziel' })], geschosse, 'H', false); assert.deepEqual([...arten], ['aussenwand']);
  const { h } = haus(mfh, [], katalog(), { arten }); assert.ok(!h.elemente.some((e) => e.id === 'neu.aussenwand') && h.elemente.some((e) => e.id === 'neu.fenster')); assert.ok(h.ausgelassen!.includes('Außenwand'));
});

test('Neubau im Gebäudemodell: je Körper ein neues Bauteil, die Positionen tragen Leistungen – zusammen kosten sie, was der Assistent rechnet', () => {
  const preise = Object.fromEntries(codes.map((c, i) => [c, 1 + (i % 17)])), k = katalog(preise), { h, d, belege } = haus(mfh, [['neu_aussenwand', '331.01']], k), soll = sollAus('H', d.bauteile, stoffe, h.planTeile, d.bestand, h.flaechenBeleg);
  const auf = new Map(soll.aufbauten.map((x) => [x.kennung, x])), teile = new Map(soll.bauteile.map((x) => [x.kennung, x])); assert.equal(auf.size, soll.aufbauten.length); assert.equal(teile.size, soll.bauteile.length); assert.equal(new Set(soll.leistungen.map((x) => x.kennung)).size, soll.leistungen.length);
  assert.ok(soll.bauteile.every((b) => b.werte.zustand === '' && auf.has(b.aufbau!) && auf.get(b.aufbau!)!.schichten.every((s) => s.werte.teile === null)), 'die Bauteile sind neu und tragen keine Positionen'); assert.ok(soll.leistungen.every((l) => auf.has(l.aufbau!) && (!l.bauteil || teile.has(l.bauteil)) && /^\d{3}$/.test(l.kg!)));
  const kosten = soll.leistungen.reduce((s, l) => s + Number(l.werte.menge) * auf.get(l.aufbau!)!.schichten.flatMap((x) => JSON.parse(String(x.werte.teile ?? '[]')) as [string, number][]).reduce((x, [c, f]) => x + f * preise[c]!, 0), 0), gezeigt = d.bauteile.flatMap((b) => b.teile).reduce((s, t) => s + t.menge * t.preis.mittel, 0);
  assert.ok(Math.abs(kosten - gezeigt) / gezeigt < 1e-4, `${kosten} ${gezeigt}`);
  // Dach: Dachstuhl, Deckung und innere Bekleidung sind ein Bauteil mit einer Leistung je Vorlage – seine Größe ist die Fläche ohne Überstand
  const dach = teile.get('gw:neu.dach:ziel')!; assert.equal(soll.leistungen.filter((l) => l.bauteil === dach.kennung).length, 3); assert.ok(Number(dach.werte.menge) < Number(soll.leistungen.find((l) => l.kg === '361')!.werte.menge));
  const offen = moeglichLesen(auf.get(dach.aufbau!)!.werte.moeglich)!; assert.equal(offen.entscheidung, true); assert.ok(offen.wahl.some(([t]) => t === 'Dachdeckung: Vorlage 363.02'));
  // die entschiedene Wand trägt den Beleg der Entscheidung, ihre Menge den des Flächenschätzverfahrens (Stufe C); was offen ist, ist Stufe D
  const wand = teile.get('gw:neu.wand.0:ziel')!; assert.deepEqual([wand.ebene, wand.belege!.aufbau, belege.get(wand.belege!.menge!)!.stufe, auf.get(wand.aufbau!)!.werte.moeglich], [0, 'E', 'C', '']); assert.equal(belege.get(dach.belege!.aufbau!)!.stufe, 'D');
  assert.equal(soll.leistungen.find((l) => l.kg === '392')!.bauteil, null, 'das Gerüst hängt an keinem Bauteil');
});

test('Neubau: eine Entscheidung rechnet in unter 50 ms neu', () => {
  const k = katalog(), belege = new Map<string, BelegDaten>([['E', { stufe: 'B', quelle: 'Entscheidung' }]]), zeilen: { id: string; werte: Werte }[] = [], merk = new Map<string, ReturnType<typeof merker>>();
  for (const gr of annahmenAus(mfh, 'H', [], null, HK)) { belege.set(gr.kennung, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung }); for (const x of gr.aussagen) zeilen.push({ id: randomUUID(), werte: annahmeWerte('H', x, gr.kennung) }); }
  const lauf = (wahl: string) => { const z = [...zeilen, { id: 'w', werte: { gebaeude: 'H', eigenschaft: 'neu_fenster', wort: wahl, zustand: 'ziel', beleg: 'E' } as Werte }], eigen = eigeneZeilen(z, belege), t = performance.now();
    const f = faelleAus(mfh, eigen, false, HK).map((x) => { const h = hausAus(mfh, 'H', z, belege, null, HK, undefined, x.wahl, { vorlagen: vorlagen.bau })!, s = JSON.stringify(x.wahl); if (!merk.has(s)) merk.set(s, merker()); return { ...x, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256, merk.get(s)) }; }); const d = zusammenlegen(f, 'H', 'kosten'); void d.kosten; void d.rueckfragen; return performance.now() - t; };
  for (let i = 0; i < 6; i++) lauf('334.01'); const zeiten = ['334.02', '334.03', '334.01', '334.02', '334.03'].map(lauf).sort((a, b) => a - b); assert.ok(zeiten[2]! < 50, `${zeiten[2]!.toFixed(1)} ms`);
});

test('Kosten nennt der Neubau nur für Wohnhäuser (28.12.2026): Büro, Laden oder Halle bekämen sonst die Summe eines Wohnhauses', () => {
  const g = { massnahme: 'neubau', programm: JSON.stringify([{ was: 'Fläche', zimmer: 0, anzahl: 1, flaeche: 1300 }]) };
  assert.deepEqual(['efh', 'mfh', 'buero', 'handel', 'gewerbe', 'wohn_geschaeft', ''].map((nutzung) => ohneNeubaukosten({ ...g, nutzung })), [false, false, true, true, true, true, true]);
  assert.equal(ohneNeubaukosten({ nutzung: 'handel' }), false);   // im Bestand rechnet der Assistent nur, was sich an der Hülle ändert
});
