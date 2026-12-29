// Baukosten (wie bisher „Kosten aus Bauteilen“): Kostenzeilen aus dem LV-Plan des Modells, Summen mit Zuschlägen, DIN 276, Genauigkeit, Mittelabfluss.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Werte } from '../src/kern/modell';
import { kostenTabelle } from '../src/module/baukosten/excel';
import { mitZuschlaegen, vergleichswerte } from '../src/module/baukosten/kennwerte';
import { ansaetzeAus, bereichVon, einstellungen, genau, kostenzeilen, mittelabfluss, modellZeilen, rechnen, standGeaendert, standLesen } from '../src/module/baukosten/rechnen';

const bauteile: { id: string; werte: Werte }[] = [
  { id: 'b1', werte: { name: 'Außenwand EG', menge: 100, einheit: 'm2', aufbau: 'a1', kostengruppe: 'k331', kennung: 'IFC1' } },
  { id: 'b2', werte: { name: 'Dach', menge: 10, einheit: 'm2', aufbau: 'a2' } },
  { id: 'b3', werte: { name: 'Wand ohne Aufbau', menge: 5, einheit: 'm2' } },
];
const aufbauten = { a1: { id: 'a1', werte: { name: 'AW Mauerwerk', vorlage: '331.02', teile: JSON.stringify([['P3', 1]]) } }, a2: { id: 'a2', werte: { name: 'Flachdach' } } };
const schichten: { id: string; werte: Werte }[] = [{ id: 's1', werte: { aufbau: 'a1', teile: JSON.stringify([['P1', 1]]) } }, { id: 's2', werte: { aufbau: 'a2', material: 'Folie' } }];
const kgs = { k331: { id: 'k331', werte: { nummer: '331' } } };
const pos = { P1: { ep_von: 80, ep_mittel: 100, ep_bis: 130 }, P3: { ep_von: 10, ep_mittel: 20, ep_bis: 30 } };

test('Kostenzeilen wie bisher: je Bauteil Menge × Preis des Aufbaus (× Faktor), Spanne, KG, Element; Ansätze von Hand; ohne Aufbau offen', () => {
  const z = kostenzeilen(modellZeilen(bauteile, aufbauten, schichten, kgs, pos, () => 1.1), { b2: { ep: 50 } });
  assert.equal(z.length, 3);
  assert.deepEqual([z[0]!.kg, z[0]!.aufbau, z[0]!.element, z[0]!.ep, z[0]!.epVon, z[0]!.epBis, z[0]!.menge, z[0]!.betrag, z[0]!.quelle, z[0]!.einheit],
    ['331', 'AW Mauerwerk', '331.02', 132, 99, 176, 100, 13200, 'ifc', 'm²']);
  assert.deepEqual([z[1]!.ep, z[1]!.handEp, z[1]!.betrag, z[1]!.quelle, z[1]!.kg], [50, true, 500, 'hand', '']);
  assert.deepEqual([z[2]!.ep, z[2]!.betrag, z[2]!.aufbau], [null, 0, '']);
  // ein Bauteil, das aus dem Gebäudewissen geführt wird (es zeigt auf sein Element): Seine Größe ist dort geschätzt – es zählt nicht als Aufmaß aus dem Plan
  assert.equal(modellZeilen([{ id: 'b4', werte: { name: 'Außenwand EG: Dämmung', menge: 80, einheit: 'm2', aufbau: 'a1', kennung: 'gw:wand.eg:ziel', element: 'h1' } }], aufbauten, schichten, kgs, pos, () => 1)[0]!.quelle, 'wissen');
});

test('Summen: Unvorhergesehenes, Baunebenkosten in % oder fest, Umsatzsteuer, DIN 276', () => {
  const z = kostenzeilen(modellZeilen(bauteile, aufbauten, schichten, kgs, pos, () => 1), { b2: { ep: 50 } });
  const e = einstellungen({ be: 0, be_min: 0 });   // Baustelleneinrichtung als Zuschlag: eigener Test unten
  assert.deepEqual([e.stufe, e.risiko, e.nk, e.mwst], ['berechnung', 10, 20, 19]);
  const r = rechnen(z, e);
  assert.deepEqual([r.kg300, r.extra, r.risiko, r.nk, r.total], [12000, 500, 1250, 2750, 16500]);
  assert.equal(r.brutto, 19635);
  assert.deepEqual(r.kg2, { 330: 12000 });
  assert.deepEqual(r.kg1, { 300: 12000 });
  assert.equal(rechnen(z, einstellungen({ nk_fest: 1000, risiko: 0, be: 0, be_min: 0 })).total, 13500);
});

// Baustelleneinrichtung als Zuschlag (21.12.2026): 4 % von KG 300 + 400, mindestens 1.000 € – nur ohne Bauteil der KG 391 und nicht bei Excel-Listen
test('Baustelleneinrichtung: Zuschlag in % mit Mindestbetrag, nur ohne eigenes Bauteil', () => {
  const zeile = (kg: string, betrag: number, art = 'wand') => ({ schluessel: kg + betrag, art, kg, aufbau: '', element: '', name: '', einheit: 'psch', menge: 1, ep: betrag, epVon: null, epBis: null, quelle: 'hand' as const, epModell: betrag, handEp: false, betrag });
  const e = einstellungen({});
  assert.deepEqual([e.be, e.be_min], [4, 1000]);
  const r = rechnen([zeile('353', 60000), zeile('444', 40000)], e);
  assert.deepEqual([r.be, r.kg300, r.kg2['390'], r.bauwerk], [4000, 64000, 4000, 104000]);
  assert.equal(rechnen([zeile('353', 10000)], e).be, 1000, 'Mindestbetrag');
  assert.equal(rechnen([zeile('353', 60000), zeile('391', 2000)], e).be, 0, 'mit Bauteil der KG 391 kein Zuschlag');
  assert.equal(rechnen([zeile('353', 60000, 'excel')], e).be, 0, 'Excel-Kostenliste ohne Zuschlag');
});

test('Genauigkeit: Band um die Summe, Ampel nach dem Ziel der Stufe, Offenes in „besser“', () => {
  const z = kostenzeilen(modellZeilen(bauteile, aufbauten, schichten, kgs, pos, () => 1), {});
  const g = genau(z, 'schaetzung', 12000)!;
  assert.ok(g.unten < 12000 && g.oben > 12000);
  assert.equal(g.offen, 2);
  assert.match(g.besser[0]!, /„Dach“: Preis eintragen/);
  assert.match(g.besser[1]!, /„Wand ohne Aufbau“: Aufbau wählen/);
  assert.deepEqual(g.ziel, [30, 40]);
  assert.equal(g.ampel, g.plus <= 40 ? 'gelb' : 'rot', 'mit offenen Zeilen höchstens gelb (streng, 20.12.2026)');
  assert.equal(genau([], 'berechnung', 0), null);
});

test('Ein Preis der KI zählt so unsicher wie einer ohne Spanne, nicht wie ein eigener', () => {
  const basis = modellZeilen(bauteile, aufbauten, schichten, kgs, pos, () => 1), schluessel = basis.find((x) => x.ep != null)!.schluessel;
  const band = (herkunft?: Record<string, string>) => genau(kostenzeilen(basis, ansaetzeAus([{ werte: { schluessel, ep: 100 }, herkunft }])), 'schaetzung', 12000)!.teile.preise;
  assert.ok(band({ ep: 'ki' }) > band(), 'die Spanne wird weiter, nicht enger');
});

test('Mittelabfluss: Basis nach Tagen der Leistungen auf die Monate, mit Preissteigerung', () => {
  const m = mittelabfluss(6100, [{ name: 'A', anfang: '2027-01-01', ende: '2027-01-31' }, { name: 'B', anfang: '2027-02-01', ende: '2027-03-02' }], 0, '2026-12-01');
  assert.deepEqual(m.map((x) => [x.monat, x.betrag]), [['2027-01', 3100], ['2027-02', 2800], ['2027-03', 200]]);
  assert.equal(m.at(-1)!.kumuliert, 6100);
  const s = mittelabfluss(1000, [{ name: 'A', anfang: '2027-12-01', ende: '2027-12-31' }], 10, '2026-12-15');
  assert.ok(s[0]!.mitSteigerung > 1095 && s[0]!.mitSteigerung < 1105);
  assert.deepEqual(mittelabfluss(1000, [], 3, '2026-12-01'), []);
});

test('Stand festhalten (wie bisher): lesen, Änderung im Modell erkennen; Bereiche nach Bauteilart', () => {
  const m = modellZeilen(bauteile, aufbauten, schichten, kgs, pos, () => 1);
  const st = standLesen(JSON.stringify(m))!;
  assert.equal(standGeaendert(st, m), false);
  assert.equal(standGeaendert(st, modellZeilen([{ ...bauteile[0]!, werte: { ...bauteile[0]!.werte, menge: 101 } }, ...bauteile.slice(1)], aufbauten, schichten, kgs, pos, () => 1)), true);
  assert.equal(standLesen(''), null);
  assert.equal(bereichVon({ ...m[0]!, art: 'aussenwand' }), 'Rohbau');
  assert.equal(bereichVon({ ...m[0]!, art: 'fenster' }), 'Öffnungen – Fenster und Türen');
  assert.equal(bereichVon({ ...m[0]!, art: '' }), 'Weitere');
});

test('Excel wie bisher: Kostengruppen 1./2./3. Ebene mit Summen, darunter die Bauteile, am Ende Zuschläge und Summen', () => {
  const c = rechnen(kostenzeilen(modellZeilen(bauteile, aufbauten, schichten, kgs, pos, () => 1), { b2: { ep: 50 } }), einstellungen({ be: 0, be_min: 0 }));
  const t = kostenTabelle(c, einstellungen({ be: 0, be_min: 0 }), (k) => ({ '300': 'Bauwerk', '330': 'Außenwände', '331': 'Tragende Außenwände' }[k] ?? ''), { projekt: 'M-1 Haus', stufe: 'Kostenberechnung', stand: '02.12.2026' });
  assert.deepEqual(t[0], ['KG', 'Bezeichnung', 'Menge', 'Einheit', 'EP in €', 'Betrag in €']);
  assert.deepEqual(t.slice(1, 5).map((z) => [z[0], z[1], z[5]]), [['300', 'Bauwerk', 12000], ['330', 'Außenwände', 12000], ['331', 'Tragende Außenwände', 12000], [null, 'Außenwand EG – AW Mauerwerk', 12000]]);
  assert.ok(t.some((z) => z[1] === 'Summe brutto' && z[5] === 19635));
  assert.ok(t.some((z) => z[1] === 'ohne Kostengruppe' && z[5] === 500));
});

test('Kennwerte aus eigenen Projekten: €/m² BGF, Mittel, Streuung, gleiche Gebäudeart bevorzugt', () => {
  const p = (name: string, art: string, bgf: number, bauwerk: number) => ({ projekt: name, name, art, bgf, bauwerk, stufe: 'feststellung' });
  const v = vergleichswerte([p('A', 'efh', 200, 400000), p('B', 'efh', 100, 220000), p('C', 'buero', 500, 1500000), p('D', 'efh', 0, 1)], 'efh')!;
  assert.equal(v.gleicheArt, true);
  assert.deepEqual(v.werte.map((x) => x.name), ['A', 'B']);
  assert.equal(v.mittel, 2100);
  assert.ok(Math.abs(v.s! - 141.42) < 0.01);
  assert.ok(v.von! < 2100 && v.bis! > 2100);
  const alle = vergleichswerte([p('A', 'efh', 200, 400000), p('C', 'buero', 500, 1500000)], 'efh')!;
  assert.equal(alle.gleicheArt, false); assert.equal(alle.n, 2);
  assert.equal(vergleichswerte([], 'efh'), null);
  assert.equal(Math.round(mitZuschlaegen(100000, { risiko: 10, nk: 20, nk_fest: null, mwst: 19 })), 157080);
});
