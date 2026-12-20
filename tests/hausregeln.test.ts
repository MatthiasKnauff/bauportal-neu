import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schaetzen, type Schaetzung } from '../src/module/gebaeudemodell/schaetzung';
import { hausregeln, reichtFuer } from '../src/module/gebaeudemodell/hausregeln';

const efh = { massnahme: 'neubau', nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, keller: 'wu', dach_oben: 'ausgebaut', dachform: 'sattel', tragwerk: 'massiv', fassade: 'wdvs', fenster: 'kunststoff', heizung: 'wp_luft', waermeverteilung: 'fbh', bodenbelag: 'parkett', baeder: 2, wc: 1 };

test('Hausregeln: aus den Antworten entsteht das ganze Haus – jede Kostengruppe der 2. Ebene von 310 bis 450 ist belegt', () => {
  const s = schaetzen(efh) as Schaetzung;
  const h = hausregeln(s, efh);
  const codes = new Set(h.teile.map((t) => t.vorlage));
  for (const c of ['311.01', '311.04', '334.10', '338.12', '336.01', '345.01', '345.02', '353.05', '353.09', '354.01', '344.01', '351.06', '363.01', '363.04', '391.07', '392.02', '412.15', '412.16', '421.01', '423.03', '444.01', '456.01'])
    assert.ok(codes.has(c), `${c} fehlt`);
  const kg2 = new Set([...h.teile.map((t) => t.kg), ...Object.values(h.vorlagen).map((c) => c.slice(0, 3))].map((k) => k.slice(0, 2)));
  for (const k of ['31', '32', '33', '34', '35', '36', '39', '41', '42', '43', '44', '45']) assert.ok(kg2.has(k), `KG ${k}0 fehlt`);
  // Vorlagen der geschätzten Bauteile: WDVS auf Mauerwerk, Keller als weiße Wanne, Bodenplatte des Kellers
  const art = (a: string, keller = false) => s.bauteile.find((b) => b.art === a && b.name.startsWith('Kellerwand') === keller)!.schluessel;
  assert.equal(h.vorlagen[art('aussenwand')], '331.01');
  assert.equal(h.vorlagen[art('aussenwand', true)], '331.09');
  assert.equal(h.vorlagen[art('bodenplatte')], '322.05');
  // Mengen: 2 Bäder + 1 WC, Bodenfläche ohne Nassräume, Fußbodenheizung über die ganze Wohnfläche, Heizestrich mit Parkett
  assert.equal(h.teile.find((t) => t.vorlage === '412.15')!.menge, 2);
  assert.equal(h.teile.find((t) => t.vorlage === '353.09')!.menge, 16.5);
  assert.equal(h.teile.find((t) => t.vorlage === '353.05')!.menge, 140 - 16.5);
  assert.equal(h.teile.find((t) => t.vorlage === '423.03')!.menge, 140);
  assert.ok(h.teile.find((t) => t.vorlage === '353.05')!.wahl!.Belag!.test('Parkett verklebt'));
  // Keine Dränage bei weißer Wanne; kein WDVS doppelt, weil die Wand-Vorlage es schon enthält
  assert.ok(!codes.has('326.01') && !codes.has('335.01'));
  assert.ok(h.teile.every((t) => t.menge > 0 && ['m2', 'm3', 'm', 'stk', 'psch'].includes(t.einheit)));
});

test('Hausregeln: fehlende Antworten nehmen die Vorgabe und stehen als Annahme da; Außenanlagen und Erschließung nur auf Wunsch', () => {
  const a = { nutzung: 'efh', wohnflaeche: 120 };
  const s = schaetzen(a) as Schaetzung;
  const h = hausregeln(s, a);
  assert.ok(h.annahmen.some((x) => x.startsWith('Wärmeerzeuger offen')));
  assert.ok(h.annahmen.some((x) => x.startsWith('Anzahl der Bäder offen')));
  assert.ok(h.teile.some((t) => t.vorlage === '421.01') && h.teile.some((t) => t.vorlage === '322.01' || Object.values(h.vorlagen).includes('322.01')));
  assert.ok(!h.teile.some((t) => t.kg === '500' || t.kg === '220'));
  const mit = hausregeln(s, { ...a, aussenanlagen: 'ja', erschliessung: 'ja' });
  assert.deepEqual(mit.teile.filter((t) => !t.vorlage).map((t) => t.kg).sort(), ['220', '500']);
});

test('Hausregeln im Bestand: nur was die Fragen zum Keller sagen, kein ganzes Haus', () => {
  const a = { massnahme: 'kernsanierung', nutzung: 'efh', wohnflaeche: 120, keller: 'gemauert', bestandskeller: 'beides' };
  const h = hausregeln(schaetzen(a) as Schaetzung, a);
  assert.deepEqual(h.teile.map((t) => t.vorlage).sort(), ['331.18', '336.06']);
});

test('Leiste im Assistenten: wozu die Angaben reichen – ohne Größe alles rot, mit allem grün', () => {
  assert.ok(reichtFuer({}).every((r) => r.stand === 'rot'));
  const r = reichtFuer({ nutzung: 'efh', wohnflaeche: 140 });
  assert.equal(r.find((x) => x.titel === 'Kostenrahmen')!.stand, 'gruen');
  assert.equal(r.find((x) => x.titel === 'Kostenberechnung')!.stand, 'gelb');
  assert.ok(r.find((x) => x.titel === 'Kostenberechnung')!.fehlt.includes('Bäder'));
  assert.equal(reichtFuer(efh).find((x) => x.titel === 'Kostenberechnung')!.stand, 'gruen');
});
