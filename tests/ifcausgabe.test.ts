// Das Gebäudemodell als IFC ausgeben: was in einem Zustand dasteht, jedes Bauteil einmal, je Schicht bleibt oder neu, je Wert seine Herkunft
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Werte } from '../src/kern/modell';
import { ifcModell, staendeVon, type IfcQuelle } from '../src/module/gebaeudemodell/ifcausgabe';

type Z = { id: string; werte: Werte; beleg?: Record<string, string>; herkunft?: Record<string, string> };
const MODELL: Record<string, Z[]> = {
  gebaeude: [{ id: 'h', werte: { name: 'Wohnhaus', kennung: '0abc' } }, { id: 'h2', werte: { name: 'Garage ohne Geschoss' } }],
  geschoss: [
    { id: 'eg', werte: { name: 'EG', gebaeude: 'h', ebene: 0, hoehe: 2.9, flaeche: 96, zustand: 'bestand' } }, { id: 'kg', werte: { name: 'Keller', gebaeude: 'h', ebene: -1, hoehe: 2.4, flaeche: 96, zustand: 'bestand' } },
    { id: 'og', werte: { name: 'OG', gebaeude: 'h', ebene: 1, hoehe: 2.8, flaeche: 96, zustand: '' } }],
  zone: [{ id: 'w1', werte: { name: 'Wohnung 1', gebaeude: 'h' } }],
  raum: [{ id: 'r1', werte: { name: 'Bad', nummer: '1', geschoss: 'eg', zone: 'w1', flaeche: 6, hoehe: 2.5, umfang: 10, zustand: 'bestand' }, beleg: { flaeche: 'plan', umfang: 'schaetzung' }, herkunft: { name: 'ifc' } }],
  aufbau: [{ id: 'alt', werte: { name: 'Ziegel verputzt' } }, { id: 'neu', werte: { name: 'Ziegel mit WDVS', vorlage: '335.01' } }, { id: 'boden', werte: { name: 'Fliese' } }],
  aufbau_schicht: [
    { id: 's2', werte: { aufbau: 'alt', reihe: 2, material: 'Ziegel', dicke: 30 } }, { id: 's1', werte: { aufbau: 'alt', reihe: 1, material: 'Außenputz', dicke: 2 } }, { id: 's3', werte: { aufbau: 'alt', reihe: 3, material: 'Innenputz', dicke: 1.5 } },
    { id: 'n1', werte: { aufbau: 'neu', reihe: 1, material: 'Oberputz', dicke: 1 } }, { id: 'n2', werte: { aufbau: 'neu', reihe: 2, material: 'Mineralwolle', dicke: 16, lambda: 0.035 } }, { id: 'n3', werte: { aufbau: 'neu', reihe: 3, material: 'Ziegel', dicke: 30 } }, { id: 'n4', werte: { aufbau: 'neu', reihe: 4, material: 'Innenputz', dicke: 1.5 } },
    { id: 'b1', werte: { aufbau: 'boden', reihe: 1, material: 'Fliese', dicke: 1, gefach_baustoff: 'holz', gefach_breite: 8, gefach_abstand: 62.5 } }],
  bauteil: [
    { id: 'aw', werte: { name: 'Außenwand Nord', kennung: '2O2Fr$t4X7Zf8NOew3FNr2', art: 'aussenwand', geschoss: 'eg', menge: 40, einheit: 'm2', aufbau: 'alt', zustand: 'bestand' }, beleg: { menge: 'plan', aufbau: 'plan' }, herkunft: { name: 'ifc' } },
    { id: 'awz', werte: { name: 'Außenwand gedämmt', kennung: 'gw:wand.eg:ziel:x', art: 'aussenwand', geschoss: 'eg', menge: 40, einheit: 'm2', aufbau: 'neu', zustand: '' }, beleg: { menge: 'plan', aufbau: 'entscheidung' } },
    { id: 'fe', werte: { name: 'Fenster', kennung: '1xS3BCk291UvhgP2dvNsgp', art: 'fenster', geschoss: 'eg', menge: 1, einheit: 'stk', zustand: 'abbruch' } }, { id: 'fen', werte: { name: 'Fenster neu', kennung: 'gw:fenster:ziel:x', art: 'fenster', geschoss: 'eg', menge: 1, einheit: 'stk', zustand: '' } },
    { id: 'og1', werte: { name: 'Außenwand OG', kennung: 'gw:wand.og:ziel', art: 'aussenwand', geschoss: 'og', menge: 100, einheit: 'm2', aufbau: 'neu', zustand: '' }, herkunft: { menge: 'gebaeudewissen' } }, { id: 'de', werte: { name: 'Decke OG', kennung: 'gw:decke.og', art: 'decke', geschoss: 'og', menge: 96, einheit: 'm2', dicke: 18, zustand: '' } },
    { id: 'rb', werte: { name: 'Sammelzeile', kennung: 'raumbuch:boden:boden', art: 'bodenbelag', menge: 6, zustand: '' } }],
  beziehung: [{ id: 'e1', werte: { art: 'ersetzt', von: 'aw', nach: 'awz' } }, { id: 'e2', werte: { art: 'ersetzt', von: 'fe', nach: 'fen' } }],
};
const BELEGE: Record<string, { stufe: 'A' | 'B' | 'C' | 'D'; quelle: string }> = { plan: { stufe: 'B', quelle: 'haus.ifc' }, schaetzung: { stufe: 'D', quelle: 'Annahme' }, entscheidung: { stufe: 'B', quelle: 'Entscheidung der Planung' } };
const quelle = (grundlage: Set<string> = new Set()): IfcQuelle => ({ projekt: 'A1 Haus', alle: (o) => MODELL[o] ?? [], flaechen: () => [{ teil: 'boden', titel: 'Boden', im: 'neu', aufbau: 'boden', beleg: 'entscheidung' }], beleg: (id) => BELEGE[id], baustoff: () => 'Nadelholz', kostengruppe: () => '331', uwert: () => 0.2, grundlage });

test('IFC-Ausgabe, geplant: eine gedämmte Wand ist eine Wand – der Körper des Bestands mit dem neuen Aufbau, je Schicht bleibt oder neu', () => {
  const m = ifcModell(quelle(new Set(['plan'])), 'ziel'), je = new Map(m.bauteile.map((b) => [b.id, b]));
  assert.deepEqual([...je.keys()].sort(), ['aw', 'de', 'fe', 'fen', 'og1'], 'ohne die Sammelzeile des Raumbuchs, die Wand einmal');
  const w = je.get('aw')!;
  assert.deepEqual([w.kennung, w.name, w.status, w.zustand, w.aufbau, w.nameSetzen, w.schichtenAusDatei, w.mengeAusDatei], ['2O2Fr$t4X7Zf8NOew3FNr2', 'Außenwand Nord', 'EXISTING', 'bleibt, neuer Aufbau', 'Ziegel mit WDVS', false, false, true]);
  assert.deepEqual(w.schichten.map((s) => [s.material, s.status]), [['Oberputz', 'NEW'], ['Mineralwolle', 'NEW'], ['Ziegel', 'EXISTING'], ['Innenputz', 'EXISTING']]);
  assert.equal(w.herkunft['Menge'], 'B – aus Plänen oder Unterlagen übernommen · haus.ifc');
  assert.deepEqual([je.get('fe')!.status, je.get('fen')!.status, je.get('fen')!.statt], ['DEMOLISH', 'NEW', 'fe'], 'ein Fenster wird wirklich ersetzt: beide stehen da, das neue an der Stelle des alten');
});
test('IFC-Ausgabe: Am geführten Aufbau ist neu, was hergestellt wird – die alte Wand bleibt, auch wenn sie im Plan anders heißt', () => {
  const vorher = MODELL.aufbau, s = MODELL.aufbau_schicht;
  MODELL.aufbau = vorher!.map((a) => (a.id === 'neu' ? { ...a, werte: { ...a.werte, kennung: 'gw:aufbau:x' } } : a));
  MODELL.aufbau_schicht = s!.map((x) => (x.id === 'n3' ? { ...x, werte: { ...x.werte, material: 'Mauerwerk: Porenbeton 24 cm', dicke: 24 } } : ['n1', 'n2'].includes(x.id) ? { ...x, werte: { ...x.werte, teile: JSON.stringify([['12.01', 1]]) } } : x));
  try { assert.deepEqual(ifcModell(quelle(), 'ziel').bauteile.find((b) => b.id === 'aw')!.schichten.map((x) => x.status), ['NEW', 'NEW', 'EXISTING', 'EXISTING']); } finally { MODELL.aufbau = vorher!; MODELL.aufbau_schicht = s!; }
});
test('IFC-Ausgabe, Bestand heute: nur, was jetzt dasteht, mit seinem heutigen Aufbau', () => {
  const m = ifcModell(quelle(new Set(['plan'])), 'bestand');
  assert.deepEqual(m.bauteile.map((b) => [b.id, b.status, b.aufbau]), [['aw', 'EXISTING', 'Ziegel verputzt'], ['fe', 'EXISTING', '']]);
  assert.deepEqual(m.bauteile[0]!.schichten.map((s) => s.material), ['Außenputz', 'Ziegel', 'Innenputz'], 'in ihrer Reihenfolge'); assert.equal(m.bauteile[0]!.schichtenAusDatei, true, 'der Aufbau kommt aus der Datei, die Grundlage ist – dort bleibt er stehen');
  assert.deepEqual(m.geschosse.map((g) => [g.name, g.unten]), [['Keller', -2.4], ['EG', 0]]);
});
test('IFC-Ausgabe ohne Plan: angenommene Körper mit der Dicke des Aufbaus, die Wand endet unter der Decke; geschätzte Mengen ohne Quelle sind Stufe D', () => {
  const m = ifcModell(quelle(), 'ziel'), og = m.bauteile.find((b) => b.id === 'og1')!, de = m.bauteile.find((b) => b.id === 'de')!;
  assert.deepEqual([og.form!.art, og.form!.x, og.form!.y, og.form!.z, og.form!.d, Math.round(og.form!.h * 100) / 100], ['ring', 12, 8, 2.9, 0.485, 2.62]);
  assert.deepEqual([de.form!.art, Math.round(de.form!.z * 100) / 100, de.form!.d], ['decke', 5.7, 0.18]);
  assert.equal(m.bauteile.find((b) => b.id === 'aw')!.form, undefined, 'was im Plan steht, bekommt keinen angenommenen Körper');
  assert.match(og.herkunft['Menge']!, /^D – geschätzt oder unbekannt · eigener Richtwert/);
});
test('IFC-Ausgabe: Ein Anbau steht als eigener Körper neben dem angenommenen Haus – neben einem Haus aus dem Plan bekommt er keinen, weil niemand weiß, wo er steht', () => {
  const vorher = MODELL.bauteil, teil = (id: string, kennung: string, art: string, menge: number): Z => ({ id, werte: { name: id, kennung, art, geschoss: 'eg', menge, einheit: 'm2', aufbau: 'neu', zustand: '' } }), anbau = [teil('anw', 'gw:neu.wand.0@T:ziel', 'aussenwand', 30), teil('anp', 'gw:neu.platte@T:ziel', 'bodenplatte', 24), teil('and', 'gw:neu.dach@T:ziel', 'dach', 24)];
  const form = (l: Z[]) => { MODELL.bauteil = l; try { return ['anw', 'anp', 'and', 'hw'].map((id) => ifcModell(quelle(), 'ziel').bauteile.find((b) => b.id === id)?.form); } finally { MODELL.bauteil = vorher!; } };
  const [w, p, d, h] = form([teil('hw', 'gw:wand.eg:bestand', 'aussenwand', 100), ...anbau]);
  assert.deepEqual([w!.x, w!.y, w!.dy, w!.offen, w!.d, p!.art, d!.dy, h!.x, h!.dy, h!.offen], [6, 4, 6, 'vorn', 0.485, 'platte', 6, 12, undefined, undefined]);
  assert.deepEqual(form([...vorher!, ...anbau]), [undefined, undefined, undefined, undefined]);
});
test('IFC-Ausgabe: Räume mit ihren Flächen, Wohnungen als Zonen, Herkunft je Maß; Gebäude ohne Geschosse bleiben weg', () => {
  const m = ifcModell(quelle(), 'ziel'), r = m.raeume[0]!;
  assert.deepEqual([r.name, r.status, r.nameSetzen, r.herkunft['Fläche in m²'], r.herkunft['Umfang in m']], ['Bad', 'EXISTING', false, 'B – aus Plänen oder Unterlagen übernommen · haus.ifc', 'D – geschätzt oder unbekannt · Annahme']);
  assert.deepEqual(r.flaechen.map((f) => [f.titel, f.status, f.flaeche, f.schichten[0]!.gefach]), [['Boden', 'NEW', 6, 'Nadelholz, 8 cm alle 62,5 cm']]);
  assert.deepEqual(m.wohnungen, [{ id: 'w1', name: 'Wohnung 1', raeume: ['r1'] }]); assert.deepEqual(m.gebaeude.map((g) => g.name), ['Wohnhaus']);
  assert.deepEqual([...staendeVon('b3', [{ id: 'b3', werte: { loest_ab: 'b2' } }, { id: 'b2', werte: { loest_ab: 'b1' } }, { id: 'b1', werte: {} }])], ['b3', 'b2', 'b1']);
});

test('IFC ausgeben: Zur Wahl steht je Datei der neueste Stand, der in dieser Version eingelesen ist (25.12.2026) – der Beleg gehört dem Projekt', async () => {
  const { plaeneVon } = await import('../src/module/gebaeudemodell/ifcausgabe');
  const beleg = (id: string, loest_ab?: string) => ({ id, werte: { quelle: `${id}.ifc`, datum: '2026-12-25', kennung: `ifc:${id}`, ...(loest_ab ? { loest_ab } : {}) } }), sagt = (b: string, zustand = 'bestand') => ({ werte: { beleg: b, zustand } });
  const belege = [beleg('haus'), beleg('haus2', 'haus'), beleg('fremd', 'haus2'), beleg('anbau')];
  // „fremd“ löst „haus2“ ab, ist aber nur in einer anderen Version eingelesen: Hier ist „haus2“ der neueste Stand
  assert.deepEqual(plaeneVon(belege, [sagt('haus'), sagt('haus2'), sagt('anbau', 'ziel')]).map((x) => [x.id, x.quelle, x.zustand]), [['haus2', 'haus2.ifc', 'bestand'], ['anbau', 'anbau.ifc', 'ziel']]);
  assert.deepEqual(plaeneVon(belege, [sagt('haus')]).map((x) => x.id), ['haus']); assert.deepEqual(plaeneVon(belege, []), []);
});
test('IFC-Ausgabe: Leistungen stehen an dem Körper, an dem sie anfallen – ohne Preise; im Bestand heute gibt es keine', () => {
  MODELL.raum!.push({ id: 'r2', werte: { name: 'Flur', geschoss: 'eg', zustand: 'bestand' } });
  MODELL.leistung = [
    { id: 'l1', werte: { name: 'Fassade zurückbauen', art: 'rueckbau', bauteil: 'aw', menge: 40, einheit: 'm2', kostengruppe: 'k' }, beleg: { menge: 'plan' } }, { id: 'l2', werte: { name: 'WDVS', art: 'herstellen', bauteil: 'awz', menge: 40.5, einheit: 'm2' } },
    { id: 'l3', werte: { name: 'Fliesen ab', raeume: 'r1', menge: 6, einheit: 'm2' } }, { id: 'l4', werte: { name: 'Estrich', raeume: 'r1,r2', menge: 12, einheit: 'm2' } }, { id: 'l5', werte: { name: 'Verstärkung', betrag: 9000, menge: 1, einheit: 'psch', gebaeude: 'h' } }];
  try {
    const l = ifcModell(quelle(), 'ziel').leistungen;
    assert.deepEqual(l.map((x) => [x.an, x.id]), [['bauteil', 'aw'], ['bauteil', 'aw'], ['raum', 'r1'], ['gebaeude', 'h'], ['gebaeude', 'h']], 'das Neue an der gedämmten Wand steht an der Wand, die dasteht');
    assert.deepEqual(l.map((x) => x.text), ['40 m² · Zurückbauen · KG 331 · Menge: Belegstufe B', '40,5 m² · Herstellen', '6 m²', '12 m² · Räume: 1 Bad, Flur', '1 pauschal']);
    assert.deepEqual(ifcModell(quelle(), 'bestand').leistungen, []);
  } finally { delete MODELL.leistung; MODELL.raum!.pop(); }
});
