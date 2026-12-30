// Prüfsammlung der KI-Schicht (module/gebaeudewissen/pruefsammlung.ts): Die richtigen Antworten sind stimmig, und das Zählen stimmt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROBEN, gesuchtFuerProben, probeFrage, probeZaehlen, zusammen, type Probe } from '../src/module/gebaeudewissen/pruefsammlung';

const probe = (name: string): Probe => PROBEN.find((p) => p.name === name)!;
/** eine Antwort, wie eine KI sie gäbe, die alles richtig liest – die Stelle ist die ganze Unterlage bis 200 Zeichen */
const perfekt = (p: Probe): unknown => p.material ? { nr: p.material.richtig ? p.material.moeglich.indexOf(p.material.richtig) + 1 : 0, p: 0.9 }
  : p.raeume ? { raeume: p.raeume.map(([geschoss, name, flaeche]) => ({ geschoss, name, flaeche })) }
    : { angaben: p.angaben!.map(([kennung, wert]) => ({ kennung, wert, stelle: p.text.slice(0, 200) })) };

test('wer alles richtig liest, bekommt alles richtig – jede richtige Antwort kommt durch die Prüfung des Betriebs', () => {
  for (const p of PROBEN) { const r = probeZaehlen(p, perfekt(p)); assert.deepEqual([r.richtig, r.fehlt, r.falsch, r.verworfen], [r.soll, [], [], 0], p.name); }
  assert.ok(zusammen(PROBEN.map((p) => probeZaehlen(p, perfekt(p)))).soll >= 55);
});
test('jede erwartete Angabe ist eine, nach der gefragt wird, mit einem möglichen Wert; die Frage passt durch den KI-Ausgang', () => {
  const je = new Map(gesuchtFuerProben().map((g) => [g.eigenschaft, g]));
  for (const p of PROBEN) {
    for (const [e, w] of [...(p.angaben ?? []), ...(p.auch ?? [])]) { const g = je.get(e); assert.ok(g && (g.werte ? g.werte.includes(String(w)) : Number(w) >= g.von! && Number(w) <= g.bis!), `${p.name}: ${e} = ${w}`); }
    const f = probeFrage(p); assert.ok(f.length > 60 && f.length < 20000, p.name);
  }
  assert.ok([...je.values()].every((g) => !g.werte || g.werte.length), 'keine leere Liste');
});
test('eine Empfehlung als Bestand gelesen ist falsch, erfundene Stellen sortiert das Programm aus', () => {
  const p = probe('Energieausweis'), r = probeZaehlen(p, { angaben: [{ kennung: 'heizung', wert: 'waermepumpe', stelle: 'Umstellung auf eine Wärmepumpe' }, { kennung: 'baujahr', wert: 1974, stelle: 'Baujahr Gebäude: 1974' }, { kennung: 'lueftung', wert: 'keine', stelle: 'im Haus gibt es keine Lüftung' }, { kennung: 'photovoltaik', wert: 'keine', stelle: 'Erneuerbare Energien: keine' }] });
  assert.deepEqual([r.richtig, r.falsch, r.verworfen], [1, ['Heizung: Wärmepumpe'], 1]); assert.equal(r.fehlt.length, 3);
});
test('eine Dicke nimmt „gedämmt: ja“ mit, ohne dass es als falsch zählt', () => {
  const r = probeZaehlen(probe('Mail der Bauherrschaft'), { angaben: [{ kennung: 'daemmung_cm', wert: 14, stelle: 'mit 14 cm Styropor dämmen' }, { kennung: 'kd_daemmung_cm', wert: 10, stelle: 'gedacht sind 10 cm' }] });
  assert.equal(r.richtig, 1); assert.equal(r.falsch.length, 2, 'die geplante Dämmung ist falsch, mit ihrem „gedämmt“'); 
});
test('Räume: eine Summe und ein falsches Geschoss zählen als falsch; beim Material auch eine Antwort, wo keine steht', () => {
  const r = probeZaehlen(probe('Wohnflächenberechnung'), { raeume: [{ geschoss: 'Obergeschoss', name: 'Wohnen', flaeche: 24.7 }, { geschoss: 'Erdgeschoss', name: 'Küche', flaeche: 11.16 }, { geschoss: '', name: 'Summe Erdgeschoss', flaeche: 46.13 }] });
  assert.deepEqual([r.richtig, r.falsch], [1, ['Wohnen 24,7 m² (Obergeschoss)', 'Summe Erdgeschoss 46,13 m²']]);
  assert.deepEqual(probeZaehlen(probe('Plan ohne Antwort'), { nr: 1 }).falsch, ['Rahmen der Fenster: Holz']);
});
test('eine Antwort, die nicht lesbar ist, hat nichts gelesen', () => {
  for (const p of PROBEN) { const r = probeZaehlen(p, null); assert.equal(r.richtig, 0); assert.equal(r.fehlt.length, r.soll); assert.equal(r.falsch.length, 0); }
});
