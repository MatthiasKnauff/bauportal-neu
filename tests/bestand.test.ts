// Assistent im Bestand (Entscheidungen 21.12.2026): Hülle bleibt ohne Kosten, erneuert wird auf der sanierten Fläche, Rückbau automatisch,
// Kosten je Wohnung wählbar, Anbau als eigener kleiner Neubau mit Anschluss an den Bestand
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gilt } from '../src/kern/modell';
import { gebaeude } from '../src/module/gebaeudemodell/beipackzettel';
import { schaetzen, type Schaetzung } from '../src/module/gebaeudemodell/schaetzung';
import { hausGesamt } from '../src/module/gebaeudemodell/hausregeln';

const lauf = (a: Record<string, unknown>) => { const s = schaetzen(a as never) as Schaetzung; return hausGesamt(s, a as never); };
const zeile = (h: ReturnType<typeof lauf>['h'], k: string) => h.teile.find((t) => t.schluessel === `haus:${k}`);

test('Kernsanierung von 2 der 6 Wohnungen: Ausbau auf 144 m², Entkernung, kein Gerüst, keine Baugrube, Hülle als Bestand', () => {
  const { s, h } = lauf({ nutzung: 'mfh', massnahme: 'kernsanierung', wohnflaeche: 450, einheiten: 6, geschosszahl: 3, keller: 'gemauert', saniert_flaechen: '72, 72' });
  assert.equal(zeile(h, 'entkernung')?.menge, 180);   // 144 / 0,8
  assert.equal(zeile(h, 'bad')?.menge, 2);
  assert.ok(zeile(h, 'boeden') && zeile(h, 'elektro') && zeile(h, 'deckenputz'), 'Böden, Elektro, Decken ab Werk');
  assert.equal(zeile(h, 'deckenputz')?.menge, 144);
  for (const k of ['geruest', 'baugrube', 'wasseranschluss', 'zaehler', 'waermeerzeuger', 'rueckbau_boden']) assert.equal(zeile(h, k), undefined, k);
  assert.ok(zeile(h, 'entsorgung')!.menge > 0, 'Abbruchabfälle');
  const hülle = s.bauteile.filter((b) => b.art === 'aussenwand' || b.art === 'dach');
  assert.ok(hülle.length && hülle.every((b) => h.bestand.includes(b.schluessel) && !h.vorlagen[b.schluessel]), 'Hülle: Bestand ohne Vorlage');
});

test('ohne Kernsanierung: Rückbau nur, was erneuert wird; Dach erneuern bringt Rückbau, Deckung und Gerüst', () => {
  const { h } = lauf({ nutzung: 'efh', massnahme: 'umbau', wohnflaeche: 140, geschosszahl: 2, bereiche: 'boeden,dach' });
  assert.equal(zeile(h, 'rueckbau_boden')?.menge, 140);
  assert.ok(zeile(h, 'rueckbau_dach') && zeile(h, 'dachdeckung') && zeile(h, 'geruest'));
  assert.equal(zeile(h, 'rueckbau_tga'), undefined); assert.equal(zeile(h, 'bad'), undefined);
});

test('Kosten je Wohnung: eigene Zeilen je Wohnung, das Haus betreffende einmal', () => {
  const { h } = lauf({ nutzung: 'mfh', massnahme: 'kernsanierung', wohnflaeche: 450, einheiten: 6, geschosszahl: 3, saniert_flaechen: '72, 68', je_wohnung: true, bereiche: 'baeder,elektro,boeden,waende,fenster' });
  assert.equal(zeile(h, 'w1:bad')?.menge, 1); assert.equal(zeile(h, 'w2:bad')?.menge, 1);
  assert.match(zeile(h, 'w2:deckenputz')!.name, /^Wohnung 2 \(68 m²\): Decken/);
  assert.equal(zeile(h, 'w2:deckenputz')?.menge, 68);
  assert.ok(zeile(h, 'geruest') && !zeile(h, 'w1:geruest'), 'Gerüst für die Fenster einmal fürs Haus');
});

test('Umbau mit Anbau: Anbau als eigener Neubau-Teil (Geschoss, Bodenplatte, Dach) mit Anschluss, ohne Hausanschlüsse', () => {
  const { s, h } = lauf({ nutzung: 'efh', massnahme: 'umbau,anbau', wohnflaeche: 140, geschosszahl: 2, keller: 'gemauert', anbau_flaeche: 45, anbau_geschosse: 1, anbau_keller: 'ohne', anbau_dachform: 'flach' });
  assert.ok(s.geschosse.some((g) => g.name === 'Anbau – Erdgeschoss'));
  const platte = s.bauteile.find((b) => b.schluessel.startsWith('anbau:') && b.art === 'bodenplatte')!;
  assert.equal(h.vorlagen[platte.schluessel], '322.04', 'Bodenplatte ohne Keller');
  assert.equal(h.vorlagen[s.bauteile.find((b) => b.schluessel.startsWith('anbau:') && b.art === 'dach')!.schluessel], '361.04', 'Flachdach');
  assert.ok(zeile(h, 'anbau:durchbruch') && zeile(h, 'anbau:abbruch_anschluss'), 'Anschluss an den Bestand');
  for (const k of ['anbau:wasseranschluss', 'anbau:zaehler', 'anbau:waermeerzeuger', 'anbau:haustuer']) assert.equal(zeile(h, k), undefined, k);
  assert.ok(!h.bestand.some((k) => k.startsWith('anbau:')), 'der Anbau ist neu, kein Bestand');
});

test('Neubau bleibt, wie er war', () => {
  const { h } = lauf({ nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2 });
  assert.equal(h.bestand.length, 0); assert.ok(zeile(h, 'baugrube') && zeile(h, 'geruest') && zeile(h, 'waermeerzeuger'));
});

// Kellerfrage (Wunsch 21.12.2026): nur wenn der Keller erneuert wird – im Schritt „Dach und Keller“; ohne „Keller“ zählt eine frühere Antwort nicht
test('Bestand: Kellerfrage nur mit „Keller“ unter „Was wird erneuert?“', () => {
  const f = gebaeude.felder.find((x) => x.name === 'bestandskeller')!;
  assert.equal(gilt(f, { massnahme: 'kernsanierung', bereiche: 'baeder,elektro' }, gebaeude), false);
  assert.equal(gilt(f, { massnahme: 'kernsanierung', bereiche: 'baeder,keller' }, gebaeude), true);
  const a = { nutzung: 'efh', wohnflaeche: 140, massnahme: 'umbau', bereiche: 'boeden', keller: 'gemauert', bestandskeller: 'beides' };
  assert.ok(!lauf(a).h.teile.some((t) => /keller/.test(t.schluessel)), 'ohne „Keller“ keine Kellerposten');
  assert.ok(zeile(lauf({ ...a, bereiche: 'boeden,keller' }).h, 'kellerabdichtung'), 'mit „Keller“ die Abdichtung');
});

// Zustand am Bauteil (21.12.2026): Bestand steht im Modell, kostet aber nichts und kommt nicht ins LV (vorher nur „(Bestand)“ im Namen –
// die Kostenberechnung zählte die Wand als Bauteil ohne Preis und schlug „Preis eintragen“ vor)
import { modellZeilen } from '../src/module/baukosten/rechnen';
import { bauteileInsLv } from '../src/module/ava/modellplan';
test('Bauteil im Bestand: keine Kostenzeile, keine LV-Position', () => {
  const B = [{ id: 'b1', werte: { name: 'Außenwand', art: 'aussenwand', menge: 50, einheit: 'm2', aufbau: 'a1', zustand: 'bestand' } },
    { id: 'b2', werte: { name: 'Innenwand neu', art: 'innenwand', menge: 20, einheit: 'm2', aufbau: 'a1' } }];
  const A = { a1: { id: 'a1', werte: { name: 'Mauerwerk' } } };
  assert.deepEqual(modellZeilen(B as never, A as never, [], {}, {}, () => 1).map((z) => z.schluessel), ['b2']);
  assert.ok(!bauteileInsLv(B as never, A as never, [], {}).some((z) => z.herkunft.includes('b1')), 'Bestand nicht im LV');
});
