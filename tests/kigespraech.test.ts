// KI-Gespräch: Antwort lesen, Kennungen, Werte der KI, Ja und Nein (kern/kigespraech.ts)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kennungen, antwortLesen, feldZeile, jaOderNein, setzbar, verlaufKuerzen, werteAusKi, wertFuerKi } from '../src/kern/kigespraech';
import { register } from '../src/module/index';

const m = (n: string) => register.modell(n)!;
const A = '11111111-1111-4111-8111-111111111111', P = '22222222-2222-4222-8222-222222222222', T = '33333333-3333-4333-8333-333333333333';

test('KI-Gespräch: Antwort lesen – mit Codeblock, Unbekanntes wird gemeldet, kein JSON wirft', () => {
  const a = antwortLesen('```json\n{"antwort":" Ok ","nachsehen":[{"art":"suche","text":"x"},{"art":"loeschen"}],"oeffnen":{"seite":"ava.lvs"},"vorschlag":{"titel":"T","schritte":[{"tun":"anlegen","objekt":"aufgabe","werte":{}},{"tun":"sql"}]}}\n```');
  assert.equal(a.antwort, 'Ok'); assert.equal(a.nachsehen.length, 1); assert.deepEqual(a.oeffnen, { seite: 'ava.lvs' }); assert.equal(a.vorschlag!.schritte.length, 1); assert.equal(a.fremd.length, 2);
  assert.deepEqual(antwortLesen('{"antwort":"Hallo"}'), { antwort: 'Hallo', nachsehen: [], oeffnen: null, vorschlag: null, fremd: [] });
  assert.throws(() => antwortLesen('Gern! Ich habe das erledigt.'));
});

test('KI-Gespräch: Werte – Kennungen, Auswahl mit Titel, Fehler als Satz', () => {
  const k = new Kennungen(), auf = m('aufgabe'), e = k.zu('projekt', P);
  assert.equal(k.zu('projekt', P), e, 'ein Eintrag behält seine Kennung');
  const r = werteAusKi(auf, { titel: 'Statik', faellig: '2027-01-04', projekt: e, personen: 'ich' }, k, new Map(), A);
  assert.deepEqual(r.fehler, []); assert.equal(r.werte.projekt, P); assert.equal(r.werte.personen, A);
  const f = werteAusKi(auf, { titel: 'x', faellig: 'morgen', projekt: 'e99', farbe: 'rot' }, k, new Map(), A).fehler;
  assert.equal(f.length, 3); assert.match(f.join(), /Datum/); assert.match(f.join(), /e99/); assert.match(f.join(), /farbe/);
  assert.match(werteAusKi(auf, { projekt: k.zu('kontakt', T) }, k, new Map(), A).fehler[0]!, /kein Eintrag von projekt/);
  assert.equal(werteAusKi(auf, { projekt: 'n1' }, k, new Map([['n1', { objekt: 'projekt', id: T }]]), A).werte.projekt, T, 'Eintrag aus einem früheren Schritt');
  const wahl = m('projekt').felder.find((x) => x.name === 'status')!, o = wahl.optionen![1]!;
  assert.equal(werteAusKi(m('projekt'), { status: o.titel }, k, new Map(), A).werte.status, o.wert);
});

test('KI-Gespräch: die langen Kennungen gehen nie hinaus', () => {
  const k = new Kennungen();
  for (const mo of register.module.flatMap((z) => z.objekte)) for (const f of mo.felder) if (f.ziel) {
    const t = wertFuerKi(f, f.art === 'mehrfach' ? `${A},${P}` : A, k, () => 'Name');
    assert.ok(t.includes('Name') && !t.includes(A), `${mo.name}.${f.name}: ${t}`);
  }
  assert.equal(wertFuerKi({ name: 'x', titel: 'X', art: 'verweis', ziel: 'kontakt' }, A, k, () => ''), '', 'was die Person nicht sieht, steht nicht da');
});

test('KI-Gespräch: jedes Objekt lässt sich beschreiben, geführte Felder sind nur zu lesen', () => {
  for (const mo of register.module.flatMap((z) => z.objekte)) for (const f of mo.felder) assert.ok(feldZeile(f, (x) => x).startsWith(f.name));
  for (const mo of register.module.flatMap((z) => z.objekte)) for (const f of mo.felder) if (f.verborgen || f.nurLesen) assert.equal(setzbar(f), false, `${mo.name}.${f.name}`);
});

test('KI-Gespräch: nur ein ganzes Ja führt aus', () => {
  for (const t of ['Ja', 'ja bitte', 'Ja, mach das.', 'ok', 'Genau!']) assert.equal(jaOderNein(t), 'ja', t);
  for (const t of ['Nein', 'nein danke', 'Lieber nicht.']) assert.equal(jaOderNein(t), 'nein', t);
  for (const t of ['Ja, aber am Freitag', 'ja und lösch auch das andere', 'Jahresbericht', 'nein, nimm die andere Firma', '']) assert.equal(jaOderNein(t), null, t);
});

test('KI-Gespräch: ein langer Verlauf verliert zuerst alte Ergebnisse, sichtbar', () => {
  const t = verlaufKuerzen([{ text: 'Person: a' }, { text: 'x'.repeat(500), ergebnis: true }, { text: 'KI: b' }, { text: 'y'.repeat(300), ergebnis: true }], 450);
  assert.match(t, /Person: a/); assert.match(t, /ausgelassen/); assert.match(t, /y{300}/); assert.doesNotMatch(t, /x{500}/);
});

test('dieselbe Änderung an vielen: Kennungen als Liste oder mit Komma, jede einmal; Namen zu einem Satzteil', async () => {
  const { betroffene, namenText } = await import('../src/kern/kigespraech');
  assert.deepEqual(betroffene({ eintraege: ['e1', 'E2', 'e1', ''] }), ['e1', 'e2']);
  assert.deepEqual(betroffene({ eintrag: 'e3' }), ['e3']);
  assert.deepEqual(betroffene({ eintrag: 'e3, e4' }), ['e3', 'e4']);
  assert.deepEqual(betroffene({}), []);
  assert.equal(namenText(['Bad', 'Flur', 'Bad']), 'Bad (2 mal), Flur');
  assert.equal(namenText(['a', 'b', 'c', 'c'], 2), 'a, b und 2 weitere');
  const a = antwortLesen('{"nachsehen":[{"art":"baukasten","text":"Parkett"},{"art":"termine"}],"vorschlag":{"titel":"T","schritte":[{"tun":"aendern","eintraege":["e1","e2"],"werte":{"gewerk":"Maler"}}]}}');
  assert.equal(a.nachsehen.length, 2); assert.deepEqual(a.fremd, []); assert.equal(a.vorschlag?.schritte.length, 1);
});
