// Angaben des LV-Deckblatts vor dem Versand (Wunsch 15.12.2026): abgelesen am Ausdruck „ava.lv“, fehlende mit dem, was das LV erbt
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deckblattAngaben, fehlendeAngaben } from '../src/kern/deckblatt';
import { ava, lv } from '../src/module/ava/beipackzettel';
import { projekt } from '../src/module/projekte/beipackzettel';
import { projektnummerVerwenden } from '../src/kern/werttext';

projektnummerVerwenden(true);   // die ersten Prüfungen mit Projektnummer (Büro-Schalter an)

const A = ava.ausdrucke!.find((a) => a.id === 'ava.lv')!;

test('Deckblatt des LV: die Felder der Deckblätter (bis „u2“), ohne Büro, Alternativen zusammen', () => {
  const g = deckblattAngaben(A, lv, projekt);
  const namen = g.map((x) => (x.amProjekt ? `projekt.${x.feld}` : x.feld));
  for (const n of ['vergabenummer', 'abgabe', 'abgabe_zeit', 'eroeffnung', 'bindefrist', 'vergabeart', 'ausfuehrung_beginn', 'ausfuehrung_ende', 'vertragsart', 'abgabeort', 'austauschformat',
    'projekt.nummer', 'projekt.strasse', 'projekt.bauherrschaft']) assert.ok(namen.includes(n), n);
  assert.ok(!namen.some((n) => n.startsWith('buero')), 'nichts vom Büro');
  assert.ok(!namen.includes('vorbemerkungen'), 'nichts nach den Deckblättern (Vorbemerkungen)');
  assert.ok(namen.includes('vertragsart') && namen.includes('gewaehrleistung_jahre') && namen.includes('vb_zahlungsfrist'), 'Seite 2: die nötigen Vertragsbedingungen (15.12.2026)');
  assert.ok(!namen.includes('strafe_prozent'), 'leer heißt „keine Vertragsstrafe“ – muss nicht da sein');
  assert.deepEqual(g.find((x) => x.feld === 'bauherrschaft')!.oder, ['projekt.bauherrschaft', 'projekt.bauherr']);
});

test('Fehlende Angaben: leer in allen Alternativen', () => {
  const g = deckblattAngaben(A, lv, projekt);
  const f = fehlendeAngaben(g, { abgabe: '2026-12-20', gewerk: 'x' }, { nummer: 'A1', bauherr: 'Familie Muster' });
  const n = f.map((x) => (x.amProjekt ? `projekt.${x.feld}` : x.feld));
  assert.ok(!n.includes('abgabe') && !n.includes('projekt.bauherrschaft') && !n.includes('projekt.nummer'), 'vorhandene (auch über die Alternative) fehlen nicht');
  assert.ok(n.includes('bindefrist') && n.includes('eroeffnung') && n.includes('nummer'), 'leere fehlen (auch die Nummer des LV)');
});

test('Ohne „Projektnummer verwenden“ fragt der Assistent nicht nach der Projektnummer (16.12.2026)', async () => {
  const { projektnummerVerwenden, mitProjektnummer } = await import('../src/kern/werttext');
  const vorher = mitProjektnummer();
  try {
    projektnummerVerwenden(false);
    assert.ok(!deckblattAngaben(A, lv, projekt).some((x) => x.amProjekt && x.feld === 'nummer'));
    projektnummerVerwenden(true);
    assert.ok(deckblattAngaben(A, lv, projekt).some((x) => x.amProjekt && x.feld === 'nummer'));
  } finally { projektnummerVerwenden(vorher); }
});
