// Der Innenausbau im Bestand (innen.ts): Räume aus zwei Angaben, was in einer Wohnung neu wird, seine Mengen, und was davon ins Gebäudemodell geht.
// Vorlagen und Preise sind erfunden: je Vorlage eine Schicht mit einer Position zum Preis 1 – so lässt sich nachrechnen, was gerechnet wird.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Werte } from '../src/kern/modell';
import type { Aussage } from '../src/module/gebaeudewissen/aussagen';
import { sollAus } from '../src/module/gebaeudewissen/generator';
import { BANK_BREIT, BANK_SCHMAL, GERUEST, OGD, katalogAus, vorlagenAus, vorlagenNummern, type KatPos } from '../src/module/gebaeudewissen/haus';
import { haeufigkeitenAus } from '../src/module/gebaeudewissen/haeufigkeiten';
import { BLEIBT, INNEN_VORLAGEN, VORHABEN, innenAus, innenElemente, innenteile, istInnen, raeumeVorschlag, umfangAus, type Innenstand } from '../src/module/gebaeudewissen/innen';
import { raumleistungen, type Raumstand } from '../src/module/gebaeudewissen/raumvergleich';
import { durchstich } from '../src/module/gebaeudewissen/wand';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };
import { RECHENWERTE, rueckbauRaum, vorlageRueckbau, vorlageWdvs } from './wissendaten';

const HK = haeufigkeitenAus((haeufig as { eintraege: { werte: Werte }[] }).eintraege.map((x) => x.werte));
const o = (k: string, t: string, code: string, std = false) => ({ k, t, teile: [[code, 1]] as [string, number][], ...(std ? { std } : {}) });
const besonders: Record<string, { name: string; optionen: ReturnType<typeof o>[] }[]> = {
  '353.02': [{ name: 'Estrich', optionen: [o('ze', 'Zementestrich 50 mm', 'ZE', true)] }, { name: 'Parkett', optionen: [o('fe', 'Fertigparkett', 'FP', true), o('ma', 'Massivparkett', 'MP')] }],
  '394.03': [{ name: 'Belag', optionen: [o('fl', 'Fliesenbelag mit Mörtelbett', 'RF', true), o('te', 'Teppich bzw. PVC verklebt', 'RT')] }, { name: 'Estrich', optionen: [o('', 'Estrich verbleibt', 'E0', true), o('6', 'Estrich bis 6 cm mit Dämmschicht', 'E6')] }],
  '394.08': [{ name: 'Elektro', optionen: [o('e', 'Elektroinstallation zurückbauen', 'RE', true), o('n', 'Elektro verbleibt', 'E0')] }, { name: 'Sanitär', optionen: [o('', '–', 'E0', true), o('s', 'Sanitärobjekte und Leitungen demontieren', 'RS')] }],
  '412.21': [{ name: 'Neues Objekt', optionen: [o('wc', 'Wand-WC Standard', 'WC', true), o('hw', 'Handwaschbecken 45 cm', 'HW')] }],
  '444.03': [{ name: 'Verteilung', optionen: [o('60', 'Unterverteilung je Wohnung bis 60 m²', 'UV60', true), o('85', 'Unterverteilung je Wohnung bis 85 m²', 'UV85')] }],
  '344.13': [{ name: 'Maßnahme', optionen: [o('b', 'neues Türblatt CPL weiß', 'TB', true), o('e', 'alte Tür mit Zarge ausbauen, neues Türelement', 'TE')] }],
  '345.02': [{ name: 'Abdichtung', optionen: [o('', 'ohne Abdichtung', 'E0', true), o('v', 'Verbundabdichtung flüssig', 'VA')] }],
};
const vorlagen = vorlagenAus([{ code: '335.01', aufbau: JSON.stringify(vorlageWdvs) }, { code: '394.07', aufbau: JSON.stringify(vorlageRueckbau) }, ...INNEN_VORLAGEN.map((code) => ({ code, name: `Vorlage ${code}`, einheit: /^(344|412|423|394\.15)/.test(code) ? 'St' : 'm²', aufbau: JSON.stringify({ fest: code === '345.01' ? [['EINBAU', 1]] : [], schichten: besonders[code] ?? [{ name: 'Schicht', optionen: [o('', `Schicht ${code}`, `P${code}`, true)] }] }) }))] as Werte[], INNEN_VORLAGEN).vorlagen!;
const codes = [GERUEST, BANK_SCHMAL, BANK_BREIT, 'EINBAU', ...Object.values(OGD), ...Object.values(vorlagen.bau!).flatMap((v) => v.daten.schichten.flatMap((s) => s.optionen.flatMap((x) => x.teile.map(([c]) => c))))];
const katalog = katalogAus({ positionen: new Map(codes.map((code): [string, KatPos] => [code, { code, kurz: code, einheit: 'm²', von: 1, mittel: code === 'E0' ? 0 : 1, bis: 1, stunden: 0.1, genauigkeit: 'A' }])), vorlagen, bestand: { wand: {} }, haeufigkeiten: HK, baustoffe: RECHENWERTE }, null, {}, true)!;

const zeile = (id: string, werte: Werte) => ({ id, werte });
const raum = (id: string, name: string, flaeche: number, mehr: Werte = {}) => zeile(id, { name, flaeche, umfang: 10, hoehe: 2.5, geschoss: 'eg', zone: 'w1', zustand: 'bestand', ...mehr });
const raeume = [raum('flur', 'Flur', 8), raum('wohnen', 'Wohnzimmer', 22), raum('bad', 'Bad', 6), raum('wc', 'WC', 2), raum('zimmer', 'Zimmer 1', 12, { zone: 'w2' })];
const ziel = (element: string, eigenschaft: string, wert: string, beleg = 'E'): Aussage => ({ id: `${element}.${eigenschaft}`, element, eigenschaft, wert, stufe: 'B', quelle: 'Entscheidung', zustand: 'ziel', beleg });
const stand = (aussagen: Aussage[], flaechen: Parameters<typeof innenAus>[1]['flaechen'] = [], r = raeume): Innenstand => innenAus('H', { raeume: r, zonen: [zeile('w1', { name: 'EG links' }), zeile('w2', { name: 'EG rechts' })], geschosse: [zeile('eg', { name: 'EG' })], aussagen, flaechen });
const rechne = (s: Innenstand) => { const { elemente, aussagen } = innenElemente('H', s, vorlagen.bau), d = durchstich([{ id: 'H', art: 'huelle', name: 'Haus' }, ...elemente], aussagen, katalog, {}, 'kosten', 256); return { elemente, d, soll: sollAus('G', d.bauteile, { baustoffId: () => null, lambda: () => null }) }; };
const mengen = (x: ReturnType<typeof rechne>, element: string) => Object.fromEntries((x.d.bauteile.find((b) => b.element === element)?.neu?.stuecke ?? []).map((s) => [s.vorlage + (s.mengen[0]!.koerper?.includes('becken') ? 'b' : ''), Math.round(s.mengen.reduce((n, m) => n + m.menge, 0) * 10) / 10]));

test('Räume aus Fläche und Zahl der Zimmer: zusammen genau die Fläche, im Haus auf die Geschosse verteilt', () => {
  const w = raeumeVorschlag(75, 3, [{ id: 'eg', anteil: 1 }]); assert.deepEqual(w.map((r) => r.name), ['Flur', 'Küche', 'Wohnzimmer', 'Bad', 'Zimmer 1', 'Zimmer 2']); assert.equal(Math.round(w.reduce((s, r) => s + r.flaeche, 0) * 10) / 10, 75);
  const h = raeumeVorschlag(140, 5, [{ id: 'eg', anteil: 80 }, { id: 'og', anteil: 80 }]), je = (g: string) => h.filter((r) => r.geschoss === g).map((r) => r.name);
  assert.deepEqual([je('eg'), je('og')], [['Flur', 'Küche', 'Wohnzimmer', 'WC'], ['Flur oben', 'Bad', 'Zimmer 1', 'Zimmer 2', 'Zimmer 3', 'Zimmer 4']]); assert.equal(Math.round(h.reduce((s, r) => s + r.flaeche, 0)), 140); assert.ok(h.every((r) => r.flaeche > 0));
  assert.equal(umfangAus(20), 18);   // 5 m × 4 m
  assert.ok(vorlagenNummern(INNEN_VORLAGEN).includes('353.10'));
});

test('Wohnung: Was ihr gesagt ist, geht vor dem Geschoss und dem Haus – „bleibt“ nimmt sie aus', () => {
  const s = stand([ziel('H', 'innen_boden', 'belag'), ziel('w1', 'innen_boden', '353.02'), ziel('H', 'innen_elektro', 'neu'), ziel('w2', 'innen_elektro', BLEIBT)]), x = rechne(s);
  assert.deepEqual(x.elemente.map((e) => e.id), ['neu.innen.boden.w1', 'neu.innen.boden.haus', 'neu.innen.elektro.haus']); assert.ok(x.elemente.every((e) => istInnen(e.id)));
  assert.deepEqual(mengen(x, 'neu.innen.boden.w1'), { '353.02': 30, '394.03': 30 }, 'Flur und Wohnzimmer – Bad und WC gehören zu „Bad und WC“'); assert.deepEqual(mengen(x, 'neu.innen.boden.haus'), { '353.10': 12 }); assert.deepEqual(mengen(x, 'neu.innen.elektro.haus'), { '444.03': 38 });
  assert.equal(x.elemente[0]!.name, 'Böden · EG links');
});

test('Bad und WC: Bad komplett, im WC die Objekte einzeln, Fliesen raumhoch, Rückbau dazu', () => {
  const x = rechne(stand([ziel('w1', 'innen_bad', 'neu')]));
  assert.deepEqual(mengen(x, 'neu.innen.bad.w1'), { '353.09': 8, '394.03': 8, '345.02': 50, '394.11': 50, '412.15': 1, '412.21': 1, '412.21b': 1, '394.08': 8 });
  const s = x.d.bauteile[0]!.neu!.stuecke, texte = (v: string) => s.filter((y) => y.vorlage === v).map((y) => y.schichten.map((l) => l.text).join(' / '));
  assert.deepEqual(texte('412.21'), ['Wand-WC Standard', 'Handwaschbecken 45 cm']); assert.deepEqual(texte('394.03'), ['Fliesenbelag mit Mörtelbett / Estrich bis 6 cm mit Dämmschicht']); assert.deepEqual(texte('394.08'), ['Elektro verbleibt / Sanitärobjekte und Leitungen demontieren']);
  assert.equal(innenteile({ id: 'w1', name: '' }, stand([]).raeume.filter((r) => r.name === 'Flur')).some((t) => t.teil === 'bad'), false, 'ohne Bad gibt es nichts zu wählen');
});

test('Heute bekannt oder am Raum selbst gewählt: kein angenommener Rückbau, keine zweite Wahl', () => {
  const x = rechne(stand([ziel('w1', 'innen_boden', '353.02')], [{ raum: 'flur', rolle: 'boden', zustand: 'bestand', gefuehrt: false }, { raum: 'wohnen', rolle: 'boden', zustand: 'ziel', gefuehrt: false }]));
  assert.deepEqual(mengen(x, 'neu.innen.boden.w1'), { '353.02': 8 }, 'der Flur kommt neu, sein Rückbau folgt aus dem Vergleich; im Wohnzimmer gilt, was dort gesagt ist');
  assert.deepEqual(x.soll.raumflaechen.map((f) => f.raum), ['flur']);
  // was das Programm selbst geschrieben hat, zählt nicht als gesagt
  assert.deepEqual(rechne(stand([ziel('w1', 'innen_boden', '353.02')], [{ raum: 'flur', rolle: 'boden', zustand: 'ziel', gefuehrt: true }])).soll.raumflaechen.map((f) => f.raum), ['flur', 'wohnen']);
  // ein Raum, den es geplant nicht mehr gibt, wird nicht erneuert; ohne Umfang fehlt die Wand
  const r = [raum('a', 'Zimmer 1', 10, { zustand: 'abbruch' }), raum('b', 'Zimmer 2', 10, { umfang: null })]; assert.deepEqual(mengen(rechne(stand([ziel('w1', 'innen_boden', '353.02'), ziel('w1', 'innen_wand', '345.01')], [], r)), 'neu.innen.boden.w1'), { '353.02': 10, '394.03': 10 }); assert.equal(rechne(stand([ziel('w1', 'innen_wand', '345.01')], [], r)).elemente.length, 0);
});

test('Heute Schicht für Schicht bekannt: Der Assistent rechnet Rückbau und Herstellen wie das Raumbuch – was gleich bleibt, kostet nichts', () => {
  const V = { ...rueckbauRaum['394.03']!, code: '394.03' }, bau = { ...vorlagen.bau!, '394.03': { ...vorlagen.bau!['394.03']!, daten: V } }, k = { ...katalog, vorlagen: { ...katalog.vorlagen, bau }, preis: (code: string) => ({ code, kurz: code, einheit: 'm²', von: 1, mittel: 1, bis: 1, stunden: 0.1, genauigkeit: 'A' }) } as typeof katalog;
  const lage = (material: string, reihe: number) => ({ id: `s${reihe}`, werte: { material, reihe } }), teppich = { name: 'Teppich', fest: [], schichten: [lage('Estrich: Zementestrich 50 mm', 1), lage('Belag: Teppichfliesen', 2)] };
  const lauf = (heute: Raumstand) => { const s = innenAus('H', { raeume, zonen: [zeile('w1', { name: 'EG links' })], geschosse: [zeile('eg', { name: 'EG' })], aussagen: [ziel('w1', 'innen_boden', '353.02')], flaechen: [{ raum: 'flur', rolle: 'boden', zustand: 'bestand', gefuehrt: false }], heute: (r) => (r === 'flur' ? { boden: heute } : {}) }), { elemente, aussagen } = innenElemente('H', s, bau);
    const d = durchstich([{ id: 'H', art: 'huelle', name: 'Haus' }, ...elemente], aussagen, k, {}, 'kosten', 256), a = sollAus('G', d.bauteile, { baustoffId: () => null, lambda: () => null }).aufbauten.find((x) => x.kennung.startsWith('gw:innen:boden'))!;
    const nach = { name: String(a.werte.name), fest: [], schichten: a.schichten.map((x, i) => ({ id: `n${i}`, werte: x.werte })) }, m = d.bauteile[0]!.neu!.stuecke.flatMap((x) => x.mengen).find((x) => x.heute)!;
    // dasselbe, wie es der Server führt: die Leistungen des Raumbuchs für diesen Raum
    const raumbuch = raumleistungen([{ id: 'flur', werte: raeume[0]!.werte, teile: { boden: { bestand: 'alt', ziel: 'neu' } }, ...(heute.wahl ? { wahl: { boden: heute.wahl } } : {}) }], (id) => (id === 'alt' ? heute.von : nach), [V]).reduce((x, l) => x + l.menge * (l.ganz ? nach.schichten : []).concat().flatMap((y) => JSON.parse(String(y.werte.teile)) as [string, number][]).concat(l.schichten.flatMap((y) => y.teile)).reduce((y, [, f]) => y + f, 0), 0);
    return { mitte: Math.round(d.kosten!.mitte * 100) / 100, raumbuch: Math.round((raumbuch + 22 * (2 + 2.02)) * 100) / 100, leisten: m.leisten! }; };   // das Wohnzimmer: neuer Boden, Rückbau angenommen
  const a = lauf({ rolle: 'boden', von: teppich }); assert.equal(a.mitte, a.raumbuch); assert.equal(a.mitte, 104.6, '8 m² Belag neu und zurück, der Estrich bleibt'); assert.deepEqual([a.leisten.geht, a.leisten.bleibt, a.leisten.ohne], [['Teppichfliesen (Teppich, PVC)'], ['Zementestrich 50 mm'], []]);
  const b = lauf({ rolle: 'boden', von: teppich, wahl: { estrich: 'erneuern' } }); assert.equal(b.mitte, b.raumbuch); assert.ok(b.mitte > a.mitte); assert.deepEqual(b.leisten.bleibt, []);
  const c = lauf({ rolle: 'boden', von: { name: 'gleich', fest: [], schichten: [lage('Estrich: Zementestrich 50 mm', 1), lage('Parkett: Fertigparkett', 2)] } }); assert.deepEqual([c.mitte, c.raumbuch], [88.44, 88.44], 'gleich geplant: im Flur ist nichts zu tun');
  const u = lauf({ rolle: 'boden', von: { name: 'unklar', fest: [], schichten: [lage('Lehmschlag', 1)] } }); assert.equal(u.mitte, u.raumbuch); assert.deepEqual(u.leisten.ohne, ['Lehmschlag'], 'ohne Position: gesagt, nicht geraten');
});

test('Gebäudemodell: Boden, Wand, Decke hängen am Raum, Türen und Bad sind Bauteile, der Rückbau ist Leistung – gerechnet wird überall dasselbe', () => {
  const kern = VORHABEN.find((v) => v.wert === 'kern')!, x = rechne(stand([...Object.entries(kern.teile).map(([t, w]) => ziel('w1', `innen_${t}`, w!)), ziel('w1', 'innen_schichten_353.02', 'ze|ma')])), { aufbauten, bauteile, leistungen, raumflaechen } = x.soll;
  assert.equal(raumflaechen.length, 12, 'vier Räume mal Boden, Wand, Decke'); assert.ok(raumflaechen.every((f) => f.beleg === 'E' && aufbauten.some((a) => a.kennung === f.aufbau)));
  const parkett = aufbauten.find((a) => a.kennung.startsWith('gw:innen:boden:353.02'))!; assert.equal(parkett.werte.name, 'Vorlage 353.02 · Massivparkett'); assert.equal(parkett.werte.art, 'bodenbelag'); assert.deepEqual(parkett.schichten.map((s) => s.werte.material), ['Estrich: Zementestrich 50 mm', 'Parkett: Massivparkett']);
  const wand = aufbauten.find((a) => a.kennung.startsWith('gw:innen:wand:345.01'))!; assert.equal(wand.werte.teile, '[["EINBAU",1]]', 'was immer dazugehört, steht am Aufbau, nicht als Schicht'); assert.equal(wand.schichten.length, 1);
  assert.deepEqual(bauteile.map((b) => [b.werte.art, b.werte.menge]).sort(), [['elektro', 38], ['heizung', 3], ['sanitaer', 1], ['sanitaer', 1], ['sanitaer', 1], ['tuer', 3]].sort()); assert.ok(bauteile.every((b) => b.werte.geschoss === 'eg'));
  assert.deepEqual([...new Set(leistungen.filter((l) => l.werte.art === 'rueckbau').map((l) => l.kg))], ['394']); const orte = (v: string) => leistungen.find((l) => l.kennung.includes(`:${v}:`))!.werte.raeume; assert.deepEqual([orte('444.03'), orte('412.15'), orte('344.13'), orte('394.10')], ['flur,wohnen,bad,wc', 'bad', 'wohnen,bad,wc', 'flur,wohnen'], 'jede Leistung nennt die Räume, in denen gearbeitet wird'); assert.ok(!leistungen.some((l) => /353|345|354/.test(String(l.kg))), 'was an den Raumflächen herzustellen ist, führt das Raumbuch');
  // Summe im Assistenten = Aufbauten der Räume + Leistungen
  const preis = (teile: unknown) => (JSON.parse(String(teile || '[]')) as [string, number][]).reduce((s, [c, f]) => s + (c === 'E0' ? 0 : f), 0), je = (kennung: string | null) => { const a = aufbauten.find((y) => y.kennung === kennung)!; return preis(a.werte.teile) + a.schichten.reduce((s, y) => s + preis(y.werte.teile), 0); };
  const flaeche = (f: (typeof raumflaechen)[number]) => { const r = raeume.find((y) => y.id === f.raum)!.werte; return f.rolle === 'wand' ? Number(r.umfang) * Number(r.hoehe) : Number(r.flaeche); };
  const modell = raumflaechen.reduce((s, f) => s + flaeche(f) * je(f.aufbau), 0) + leistungen.reduce((s, l) => s + Number(l.werte.menge) * je(l.aufbau), 0); assert.ok(Math.abs(modell - x.d.kosten!.mitte) < 0.01, `${modell} = ${x.d.kosten!.mitte}`);
});
