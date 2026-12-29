// Berechnungen zum Bauantrag (21.12.2026): BRI, WoFlV, Vollgeschoss nach § 2 Abs. 6 BauO NRW 2018, GRZ/GFZ, Stellplätze, Regen – erfundenes Haus
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anrechnung, bri, modelldaten, nutzung, regen, stellplaetze, vollgeschoss, wohnflaeche, type Modelldaten } from '../src/module/bauantrag/berechnungen';

const d: Modelldaten = {
  projekt: { flaeche: 600, versiegelt: 60, stellplaetze: 2, regen_volumen: 3000, regen_abfluss: 0.4 },
  gebaeude: [{ id: 'g', name: 'Haus', einheiten: 1, bri: 900 }],
  geschosse: [{ id: 'kg', gebaeude: 'g', name: 'KG', ebene: -1, hoehe: 2.5, flaeche: 100 }, { id: 'eg', gebaeude: 'g', name: 'EG', ebene: 0, hoehe: 3, flaeche: 100 },
    { id: 'dg', gebaeude: 'g', name: 'DG', ebene: 1, hoehe: 4, flaeche: 100, flaeche_230: 70 }],
  raeume: [{ id: 'r1', geschoss: 'eg', name: 'Wohnen', flaeche: 40 }, { id: 'r2', geschoss: 'eg', name: 'Terrasse', flaeche: 20 }, { id: 'r3', geschoss: 'kg', name: 'Hobby', flaeche: 30 },
    { id: 'r4', geschoss: 'dg', name: 'Schlafen', flaeche: 30, flaeche_schraege: 10, flaeche_niedrig: 4 }, { id: 'r5', geschoss: 'kg', name: 'Büro', woflv: 'voll', flaeche: 12 }],
};
const letzte = (b: { zeilen: { zellen: string[] }[] }) => b.zeilen[b.zeilen.length - 1]!.zellen;

test('BRI: Fläche × Höhe je Geschoss, Abweichung zur Angabe am Gebäude als Hinweis', () => {
  const b = bri(d); assert.equal(letzte(b)[3], '950,00'); assert.match(b.hinweise[0]!, /900,00 m³.*950,00 m³/);
});
test('WoFlV: Terrasse ein Viertel, Keller Zubehör (außer gewählt), Dachschräge halb / unter 1 m nicht', () => {
  assert.equal(anrechnung({ name: 'Terrasse' }, d.geschosse[1]).faktor, 0.25);
  assert.equal(anrechnung({ name: 'Hobby' }, d.geschosse[0]).faktor, 0);
  assert.equal(anrechnung({ name: 'Heizung' }, d.geschosse[1]).faktor, 0);
  const w = wohnflaeche(d); // Wohnen 40 + Terrasse 5 + Büro 12 + Schlafen (16 voll + 10 halb) 21 = 78; Zubehör Hobby 30
  assert.equal(letzte(w)[4], '78,00'); assert.equal(letzte(w)[3], 'Zubehör 30,00');
});
test('Vollgeschoss: DG mit 70 m² ≥ 2,30 m ist kein Vollgeschoss (¾ von 100 = 75), EG schon, KG nie', () => {
  assert.equal(vollgeschoss(d.geschosse[2]!, d.geschosse[1]).ist, false);
  assert.equal(vollgeschoss({ ...d.geschosse[2]!, flaeche_230: 76 }, d.geschosse[1]).ist, true);
  assert.equal(vollgeschoss(d.geschosse[1]!, d.geschosse[0]).ist, true);
  assert.equal(vollgeschoss(d.geschosse[0]!, undefined).text, 'Kellergeschoss');
  const nz = nutzung(d); const gf = nz.zeilen.find((z) => z.zellen[0]!.startsWith('Geschossfläche'))!, gfz = nz.zeilen.find((z) => z.zellen[0]!.startsWith('Geschossflächenzahl'))!, grz = nz.zeilen.find((z) => z.zellen[0] === 'Grundflächenzahl GRZ')!;
  assert.equal(gf.zellen[1], '100,00'); assert.equal(gf.zellen[2], '1'); assert.equal(gfz.zellen[1], '0,167'); assert.equal(grz.zellen[1], '0,167');
  assert.equal(nz.zeilen.find((z) => z.zellen[0]!.startsWith('GRZ mit'))!.zellen[1], '0,267');
});
test('Stellplätze und Regen', () => {
  const st = stellplaetze(d); assert.equal(st.zeilen.find((z) => z.zellen[0] === 'Notwendige Stellplätze')!.zellen[1], '1'); assert.match(st.zeilen[st.zeilen.length - 1]!.zellen[0]!, /gedeckt/);
  const r = regen(d); assert.equal(r.zeilen.find((z) => z.zellen[0] === 'Versiegelte Fläche')!.zellen[1], '160,00');
  assert.equal(r.zeilen.find((z) => z.zellen[0]!.startsWith('Rückhaltung gefordert'))!.zellen[1], '2.400,00'); assert.match(r.zeilen.find((z) => z.art === 'hinweis')!.zellen[0]!, /eingehalten/);
  assert.match(regen({ ...d, projekt: { ...d.projekt, regen_volumen: 1000 } }).zeilen.find((z) => z.art === 'hinweis')!.zellen[0]!, /reichen nicht/);
});

test('Haus mit Anbau: eine Ebene ist ein Geschoss; Zeilen und Summen gehen auf; Abbruch zählt nicht (29.12.2026)', () => {
  const a: Modelldaten = { projekt: { flaeche: 600, stellplatz_je_we: 1.1, stellplaetze: 10 }, gebaeude: [{ id: 'g', name: 'Haus', einheiten: 10 }], raeume: [],
    geschosse: [{ id: 'a', gebaeude: 'g', name: 'EG', ebene: 0, hoehe: 2.875, flaeche: 100.004 }, { id: 'b', gebaeude: 'g', name: 'EG Anbau', ebene: 0, hoehe: 3, flaeche: 30 }, { id: 'c', gebaeude: 'g', name: 'OG', ebene: 1, hoehe: 3, flaeche: 95 }] };
  const gf = nutzung(a).zeilen;
  assert.deepEqual(gf.slice(0, 3).map((z) => z.zellen[2]), ['ja', 'ja', 'nein'], 'OG 95 m² gegen ¾ von 130 m²');
  assert.deepEqual(gf.find((z) => z.zellen[0]!.startsWith('Geschossfläche'))!.zellen.slice(1, 3), ['130,00', '1']);
  assert.deepEqual(bri(a).zeilen[0]!.zellen, ['EG', '100,00', '2,875', '287,50']);
  assert.equal(stellplaetze(a).zeilen[2]!.zellen[1], '11', '10 × 1,1 sind 11, nicht 12');
  assert.match(stellplaetze(a).zeilen.at(-1)!.zellen[0]!, /Es fehlt 1 Stellplatz\./);
  const je: Record<string, { id: string; werte: Record<string, string | number | boolean> }[]> = { projekt: [], beleg: [], raum: [], version: [{ id: 'v', werte: { bereich: 'gebaeudemodell' } }], gebaeude: [{ id: 'g', werte: { name: 'Haus' } }],
    geschoss: [{ id: 'x', werte: { gebaeude: 'g', name: 'Dachgeschoss alt', ebene: 1, zustand: 'abbruch' } }, { id: 'y', werte: { gebaeude: 'g', name: 'Aufstockung', ebene: 1 } }] };
  assert.deepEqual(modelldaten((o) => je[o] ?? [], 'p').geschosse.map((x) => x.name), ['Aufstockung']);
});

test('Nur belegte Maße: Was das Programm am Geschoss geschätzt hat, zählt nicht mit – belegte Flächen schon', () => {
  type Z = { id: string; werte: Record<string, string | number | boolean>; herkunft?: Record<string, string>; beleg?: Record<string, string> };
  const je: Record<string, Z[]> = {
    projekt: [{ id: 'p', werte: { flaeche: 600 } }], version: [{ id: 'v', werte: { bereich: 'gebaeudemodell', gueltig: true } }], gebaeude: [{ id: 'g', werte: { name: 'Haus' } }], raum: [],
    geschoss: [
      { id: 'eg', werte: { gebaeude: 'g', name: 'Erdgeschoss', ebene: 0, hoehe: 2.9, flaeche: 95 }, herkunft: { hoehe: 'gebaeudewissen', flaeche: 'gebaeudewissen', ebene: 'gebaeudewissen' } },
      { id: 'og', werte: { gebaeude: 'g', name: '1. OG', ebene: 1, hoehe: 3, flaeche: 100 }, herkunft: { hoehe: 'aussage', flaeche: 'gebaeudewissen' }, beleg: { hoehe: 'b1', flaeche: 'b2' } },
      // nach einem statistischen Verfahren angenommen (Stufe C): mit Quelle, aber nicht belegt
      { id: '2og', werte: { gebaeude: 'g', name: '2. OG', ebene: 2, hoehe: 3, flaeche: 100 }, herkunft: { hoehe: 'aussage', flaeche: 'gebaeudewissen' }, beleg: { hoehe: 'b1', flaeche: 'b3' } }],
    beleg: [{ id: 'b1', werte: { stufe: 'A' } }, { id: 'b2', werte: { stufe: 'B' } }, { id: 'b3', werte: { stufe: 'C' } }],
  };
  const d2 = modelldaten((objekt) => je[objekt] ?? [], 'p');
  assert.deepEqual(d2.geschosse.map((x) => [x.name, x.ebene, x.hoehe, x.flaeche]), [['Erdgeschoss', 0, undefined, undefined], ['1. OG', 1, 3, 100], ['2. OG', 2, 3, undefined]]);
  const b = bri(d2); assert.equal(letzte(b)[3], '300,00'); assert.match(b.hinweise.join(' '), /Erdgeschoss: Brutto-Grundfläche fehlt – zählt nicht mit/);
});
