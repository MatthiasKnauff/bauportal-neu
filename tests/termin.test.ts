import { test } from 'node:test';
import assert from 'node:assert/strict';
import { terminEinladung } from '../src/kern/termin';
import { anhaengeVon, anhangText } from '../src/module/verwaltung/versand';

const grund = { uid: 'aufgabe-1-a@bauportal', titel: 'Aufgabe: Statik nachfordern', von: { name: 'GK3', adresse: 'mail@buero.de' }, an: { name: 'mk@buero.de', adresse: 'mk@buero.de' }, jetzt: new Date('2026-12-05T09:00:00Z') };

test('Kalendereinladung: ganztags für eine Fälligkeit, ohne Zeitzone und ohne Erinnerung', () => {
  const t = terminEinladung({ ...grund, datum: '2026-12-31', text: 'Zeile 1\nZeile 2; mit, Zeichen' });
  assert.match(t, /METHOD:REQUEST/);
  assert.match(t, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  assert.doesNotMatch(t, /VTIMEZONE|VALARM/);
  assert.match(t, /DESCRIPTION:Zeile 1\\nZeile 2\\; mit\\, Zeichen/);
  assert.match(t.replace(/\r\n /g, ''), /ATTENDEE;CN=mk@buero.de;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:mk@buero.de/);
  assert.ok(t.endsWith('END:VCALENDAR\r\n'));
});

test('Kalendereinladung: Frist mit Uhrzeit – 30 Minuten, Zeitzone Berlin, Erinnerung vorher; lange Zeilen gefaltet', () => {
  const t = terminEinladung({ ...grund, datum: '2026-12-31', uhrzeit: '23:45', titel: `Frist: ${'Ä'.repeat(60)}` });
  assert.match(t, /DTSTART;TZID=Europe\/Berlin:20261231T234500\r\nDTEND;TZID=Europe\/Berlin:20270101T001500/);
  assert.match(t, /BEGIN:VTIMEZONE/); assert.match(t, /TRIGGER:-PT15M/);
  for (const z of t.split('\r\n')) assert.ok(new TextEncoder().encode(z).length <= 75, z);
});

test('Anhang „termin“ als Text und zurück', () => {
  const a = { art: 'termin' as const, objekt: 'bericht_eintrag', id: 'x1' };
  assert.equal(anhangText(a), 'termin|bericht_eintrag|x1');
  assert.deepEqual(anhaengeVon({ anhaenge: anhangText(a) }), [a]);
});

test('Einladung: Name mit Komma in Anführungszeichen, lange Zeilen nie mitten in einem Zeichen', () => {
  const t = terminEinladung({ ...grund, datum: '2026-12-31', titel: 'x' + '🏠ä'.repeat(60), von: { name: 'GK3, Büro "Essen": Post', adresse: 'post@buero.de' } });
  assert.match(t.replace(/\r\n /g, ''), /ORGANIZER;CN="GK3, Büro  ?Essen ?: Post":mailto:post@buero\.de/);
  for (const z of t.split('\r\n')) { assert.ok(Buffer.byteLength(z) <= 75, z); assert.ok(!Buffer.from(z).toString().includes('\ufffd')); }
  assert.ok(t.replace(/\r\n /g, '').includes('🏠ä'.repeat(60)));
});
