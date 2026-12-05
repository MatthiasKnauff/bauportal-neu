// Textvorlagen für Mails (wie bisher „📋 Vorlage“): einsetzen und aus dem Geschriebenen speichern.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTVORLAGEN_AB_WERK, alsVorlage, vorlageEinsetzen } from '../src/module/verwaltung/versand';

test('Einsetzen ersetzt Projekt, Frist und Person – Anrede und Firma bleiben für jede Empfänger:in', () => {
  const t = vorlageEinsetzen('{anrede} {firma}: {projekt} bis {frist}, {ich}', { projekt: 'Tierheim', frist: '12.12.2026', ich: 'Matthias Knauff' });
  assert.equal(t, '{anrede} {firma}: Tierheim bis 12.12.2026, Matthias Knauff');
});

test('Speichern macht den Projektnamen wieder zum Platzhalter', () => {
  assert.equal(alsVorlage('Unterlagen – Tierheim Essen', 'Tierheim Essen'), 'Unterlagen – {projekt}');
  assert.equal(alsVorlage('ohne Projekt', ''), 'ohne Projekt');
});

test('Ab Werk vier Vorlagen wie bisher, jede mit Anrede und Unterschrift', () => {
  assert.equal(TEXTVORLAGEN_AB_WERK.length, 4);
  for (const v of TEXTVORLAGEN_AB_WERK) { assert.ok(v.text.startsWith('{anrede}')); assert.ok(v.text.endsWith('{ich}')); }
});
