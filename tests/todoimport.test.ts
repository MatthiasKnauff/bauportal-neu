import { test } from 'node:test';
import assert from 'node:assert/strict';
import { istAufzaehlung, listeAlsTabelle, textAbsaetze } from '../src/kern/listendatei';
import { projektZuText, todoAusZeile } from '../src/module/post/todoimport';

const P = [{ id: 'p1', nummer: 'A100', name: 'Musterweg' }, { id: 'p2', nummer: 'A100.2', name: 'Anbau' }, { id: 'p3', nummer: 'B7', name: 'Rathausplatz' }];

test('To-do-Liste: Überschrift mit Projektnummer = Projekt, Punkte = To-dos, Absatz dazwischen = Notiz, [x] = erledigt', () => {
  const text = 'A100 Musterweg\n- Angebot anfordern\n- Statik prüfen\nliegt beim Prüfer\nA100.2 Anbau\n- [x] Termin vereinbart\nNotizen ohne Projekt\n- Zaun klären';
  assert.ok(istAufzaehlung(text));
  const gruppe = (t: string) => !!projektZuText(t, P);
  const t = listeAlsTabelle(textAbsaetze(text), gruppe);
  assert.deepEqual(t.kopf, ['Gruppe', 'Eintrag', 'Notiz', 'Erledigt']);
  assert.deepEqual(t.zeilen, [
    ['A100 Musterweg', 'Angebot anfordern', '', ''],
    ['A100 Musterweg', 'Statik prüfen', 'liegt beim Prüfer', ''],
    ['A100.2 Anbau', 'Termin vereinbart', 'Notizen ohne Projekt', 'x'],
    ['A100.2 Anbau', 'Zaun klären', '', ''],
  ]);
});

test('Projekt zum Text: längste passende Nummer, nicht mitten in einer anderen Nummer, sonst der Name', () => {
  assert.equal(projektZuText('A100 Musterweg', P), 'p1');
  assert.equal(projektZuText('A100.2 Anbau', P), 'p2');
  assert.equal(projektZuText('A1001 Woanders', P), null);
  assert.equal(projektZuText('Sanierung Rathausplatz', P), 'p3');
  assert.deepEqual(todoAusZeile({ projekt_text: 'Unbekannt GmbH', titel: 'Anrufen', notiz: 'morgen' }, P, null), { titel: 'Anrufen', projekt: null, notiz: 'Unbekannt GmbH\nmorgen' });
  assert.deepEqual(todoAusZeile({ projekt_text: 'B7 Rathaus', titel: 'Anrufen' }, P, 'p1'), { titel: 'Anrufen', projekt: 'p3', notiz: null });
});
