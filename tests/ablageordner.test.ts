import { test } from 'node:test';
import assert from 'node:assert/strict';
import { festerTeil, ordnerUmbenennung, projektEinsetzen } from '../src/kern/ablageordner';


test('Ablageordner umbenannt: der vorhandene Ordner in den Projekten lässt sich mitnehmen', () => {
  assert.equal(festerTeil('07 Rechnungen/{firma}/{datum}'), '07 Rechnungen');
  assert.equal(festerTeil('{lv}/Angebote'), '');
  assert.deepEqual(ordnerUmbenennung('07 Rechnungen/{firma}', '07 Abrechnung/{firma}'), { von: '07 Rechnungen', name: '07 Abrechnung' });
  assert.deepEqual(ordnerUmbenennung('05 Ausschreibung/Angebote', '05 Ausschreibung/Angebote eingegangen'), { von: '05 Ausschreibung/Angebote', name: 'Angebote eingegangen' });
  assert.equal(ordnerUmbenennung('05 Ausschreibung/Angebote', '06 Vergabe/Angebote'), null, 'anderer Platz: nur künftig');
  assert.equal(ordnerUmbenennung('07 Rechnungen', '07 Rechnungen/{firma}'), null, 'gleicher fester Teil');
  assert.equal(ordnerUmbenennung('{lv}', '{lv} neu'), null, 'ohne festen Teil');
  assert.equal(ordnerUmbenennung('A', 'B:C'), null, 'unzulässiger Name');
  // Platzhalter des Projekts (wie ab Werk: „{projekt} 5. Protokolle“)
  assert.equal(projektEinsetzen('{projekt} 4. Durchführung/{firma}', { projekt: 'A481' }), 'A481 4. Durchführung/{firma}');
  assert.deepEqual(ordnerUmbenennung('{projekt} 5. Protokolle', '{projekt} 5. Besprechungen', { projekt: 'A481' }), { von: 'A481 5. Protokolle', name: 'A481 5. Besprechungen' });
  assert.equal(ordnerUmbenennung('{projekt} 5. Protokolle', '{projekt} 5. Besprechungen'), null, 'ohne Projektnummer: kein fester Teil');
});

test('Vorhandene Ordner wiederfinden: Projektnummer vorn, Groß/klein und Satzzeichen zählen nicht; Neues erst darunter', async () => {
  const { vorhandenenOrdnerFinden: f } = await import('../src/kern/ablageordner');
  const da = ['A481 2. Ausschreibung', 'A481 2. Ausschreibung/A481 Angebote', 'A481 2. Ausschreibung/A481 Angebote/A481 Angebote Aussenanlagen', 'A481 8. Fotos + Bautagebuch'];
  assert.equal(f('A481 2. Ausschreibung/Angebote/Angebote Außenanlagen/Göntgen', da, 'A481'), 'A481 2. Ausschreibung/A481 Angebote/A481 Angebote Aussenanlagen/Göntgen');
  assert.equal(f('A481 8. Fotos + Bautagebuch/Fotos/2026-12-07 Bericht 3', da, 'A481'), 'A481 8. Fotos + Bautagebuch/Fotos/2026-12-07 Bericht 3');
  assert.equal(f('A481 2. ausschreibung', da, 'A481'), 'A481 2. Ausschreibung');
  assert.equal(f('Eingang', da, 'A481'), 'Eingang');
  // Ordner aus der Projektvorlage, noch mit „A000“ vorn (08.12.2026): dieselben Ordner – kein zweites „A477 2. Ausschreibung“ daneben
  const vorlage = ['A000 2. Ausschreibung', 'A000 2. Ausschreibung/A000 Angebote', 'A000 2. Ausschreibung/A000 Leistungsverzeichnisse', 'A000 3. Aufträge -Bauverträge'];
  assert.equal(f('A477 2. Ausschreibung/Leistungsverzeichnisse/LV/Fotos', vorlage, 'A477'), 'A000 2. Ausschreibung/A000 Leistungsverzeichnisse/LV/Fotos');
});

test('Schalter „Projektnummer verwenden“: aus (Vorgabe) heißt ein Projekt nur nach seinem Namen; {projekt} im Ordner ist dann das erste Wort des Namens', async () => {
  const { projektTitel, projektNummer, projektnummerVerwenden, mitProjektnummer } = await import('../src/kern/werttext');
  const { ordnerEinsetzen, projektKuerzel } = await import('../src/kern/ablageordner');
  const p = { nummer: 'A477', name: 'Merziger Aue 1' };
  assert.equal(mitProjektnummer(), false, 'Vorgabe: aus');
  assert.equal(projektTitel(p), 'Merziger Aue 1'); assert.equal(projektTitel({ nummer: 'A477', name: '' }), 'A477', 'ohne Namen bleibt die Nummer');
  assert.equal(projektNummer(p), '');
  // Wunsch 15.12.2026: ohne Projektnummer das erste Wort des Namens – in der Regel die Nummer, nur nicht als solche eingetragen
  assert.equal(projektKuerzel({ nummer: 'A477', name: 'B12 Merziger Aue 1' }), 'B12');
  assert.equal(ordnerEinsetzen('{projekt} 2. Ausschreibung/LV {gewerk}', { projekt: projektKuerzel({ name: 'A480 Beckerfelder Straße' }), gewerk: 'Fenster' }), 'A480 2. Ausschreibung/LV Fenster');
  assert.equal(projektKuerzel({ name: '' }), '', 'ohne Namen nichts');
  projektnummerVerwenden(true);
  try {
    assert.equal(projektTitel(p), 'A477 Merziger Aue 1'); assert.equal(projektTitel(p, ' · '), 'A477 · Merziger Aue 1'); assert.equal(projektNummer(p), 'A477');
    assert.equal(ordnerEinsetzen('{projekt} 2. Ausschreibung', { projekt: projektKuerzel(p) }), 'A477 2. Ausschreibung');
    assert.equal(projektKuerzel({ nummer: '', name: 'C7 Haus' }), 'C7', 'Schalter an, aber keine Nummer: erstes Wort');
  } finally { projektnummerVerwenden(false); }
});

test('Ähnliche Ordner vor dem Anlegen (15.12.2026): Schreibweise, Nummer vorn, enthalten, Tippfehler', async () => {
  const { aehnlicheOrdner } = await import('../src/kern/ablageordner');
  const da = ['A481 4. Durchführung', 'Gesprächsnotizen', 'Angebote Vermesser', 'Fotos'];
  assert.deepEqual(aehnlicheOrdner('gesprächsnotizen', da, 'A481'), ['Gesprächsnotizen']);
  assert.deepEqual(aehnlicheOrdner('Durchfuehrung', da, 'A481'), ['A481 4. Durchführung']);
  assert.deepEqual(aehnlicheOrdner('Vermesser', da, 'A481'), ['Angebote Vermesser']);
  assert.deepEqual(aehnlicheOrdner('Gesprächsnotizn', da, 'A481'), ['Gesprächsnotizen']);
  assert.deepEqual(aehnlicheOrdner('Statik', da, 'A481'), []);
  assert.deepEqual(aehnlicheOrdner('Foto', da, 'A481'), ['Fotos'], 'Fotos/Foto: enthalten');
});
