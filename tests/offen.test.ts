// „Alles offen“: eine Liste aus Aufgaben, Bautagebuch, Terminen, Verzug, Fristen und Erinnerungen – nach Zeit gegliedert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allesOffen, naechste, nachZeit, passtFilter } from '../src/module/post/offen';

const z = (id: string, werte: Record<string, unknown>) => ({ id, werte: werte as never });

test('Alles offen: Quellen, Rügen ersetzen Termin und Verzug, Gliederung', () => {
  const heute = '2026-11-30';   // Montag
  const q = {
    ich: { id: 'ich', email: 'Ich@Buero.de' }, heute,
    aufgaben: [z('a1', { titel: 'Statik nachfordern', personen: 'ich', von: 'ich', faellig: '2026-12-02' }),
      z('a2', { titel: 'Plan prüfen', personen: 'kollege', von: 'ich' }),
      z('a3', { titel: 'Fremd', personen: 'kollege', von: 'kollege' }),
      z('a4', { titel: 'Erledigt', personen: 'ich', erledigt: true }),
      z('a5', { titel: 'Von Kollegin\nzweite Zeile', personen: 'ich', von: 'kollege', faellig: '2026-11-20' })],
    eintraege: [z('m1', { art: 'mangel', text: 'Riss Wand', firma: 'f1', projekt: 'p', frist: '2026-11-30' }),
      z('m2', { art: 'mangel', text: 'erledigt', erledigt: true, projekt: 'p' }),
      z('w1', { art: 'weisung', text: 'Baustelle sichern', projekt: 'p' }),
      z('n1', { art: 'anwesend', nicht_da: true, firma: 'f1', bericht: 'b1', projekt: 'p' }),
      z('n2', { art: 'anwesend', nicht_da: true, firma: 'f1', bericht: 'b2', projekt: 'p' }),
      z('n3', { art: 'anwesend', nicht_da: true, firma: 'f2', bericht: 'b1', projekt: 'p' })],
    berichte: { b1: z('b1', { datum: '2026-11-10' }), b2: z('b2', { datum: '2026-11-25' }) },
    vorgaenge: [z('r1', { art: 'terminruege', firma: 'f2', projekt: 'p', datum: '2026-11-12', frist: '2026-12-20', betreff: 'Terminrüge' }),
      z('r2', { art: 'terminruege', firma: 'f1', projekt: 'p', datum: '2026-11-15', erledigt: true, frist: '2026-11-29' })],
    nachrichten: [z('e1', { art: 'erinnerung', stand: 'wartet', an: 'ich@buero.de', betreff: 'Erinnerung: Abnahme', faellig: '2026-12-10T08:00' }),
      z('e2', { art: 'erinnerung', stand: 'gesendet', an: 'ich@buero.de', betreff: 'alt' }),
      z('e3', { art: 'erinnerung', stand: 'wartet', an: 'andere@buero.de', betreff: 'nicht meins' }),
      z('e4', { art: 'erinnerung', stand: 'wartet', an: 'ich@buero.de', betreff: 'Frist Mangel', quelle: 'bericht_eintrag|m1' })],
    verzug: [{ projekt: 'p', firma: 'f1', leistung: 'Mauern', id: 'v1', verzug: 6 }, { projekt: 'p', firma: 'f1', leistung: 'Decke', id: 'v2', verzug: 8 },
      { projekt: 'p', firma: 'f2', leistung: 'Putz', id: 'v3', verzug: 9 }, { projekt: 'p', firma: 'f3', leistung: 'Estrich', id: 'v4', verzug: 2 }],
    name: (o: string, id: string) => `${o}:${id}`,
  };
  const L = allesOffen(q);
  const k = (key: string) => L.find((x) => x.key === key);
  assert.equal(k('a:a1')?.art, 'aufgabe');
  assert.equal(k('a:a2')?.art, 'warte');
  assert.ok(!k('a:a3') && !k('a:a4'));
  assert.equal(k('a:a5')?.titel, 'Von Kollegin');
  assert.match(k('a:a5')!.text, /von benutzer:kollege/);
  assert.equal(k('b:m1')?.art, 'mangel'); assert.ok(!k('b:m2'));
  assert.match(k('b:w1')!.text, /ohne Frist/);
  // f1: Rüge vom 15.11. erledigt → nur der Ausfall danach zählt; f2: Rüge läuft → kein Termin, kein Verzug
  assert.equal(k('t:p|f1')?.titel, 'kontakt:f1 – 1 Tag nicht da');
  assert.equal(k('t:p|f1')?.faellig, '2026-11-25');
  assert.ok(!k('t:p|f2') && !k('v:p|f2'));
  assert.equal(k('v:p|f1')?.titel, 'kontakt:f1 – ca. 8 AT im Verzug');
  assert.equal(k('v:p|f1')?.firma, 'f1');
  assert.ok(!k('v:p|f3'));   // unter der Rügeschwelle
  assert.equal(k('f:r1')?.art, 'frist'); assert.ok(!k('f:r2'));
  assert.equal(k('e:e1')?.titel, 'Abnahme'); assert.equal(k('e:e1')?.faellig, '2026-12-10'); assert.ok(!k('e:e2') && !k('e:e3') && !k('e:e4'));
  assert.ok(!L.filter((x) => passtFilter(x, 'alle')).some((x) => x.art === 'warte'));
  const g = nachZeit(L.filter((x) => passtFilter(x, 'alle')), heute);
  assert.deepEqual(g.map((x) => x.titel), ['Überfällig', 'Heute', 'Diese Woche', 'Später', 'Ohne Datum']);
  assert.ok(g[0]!.rot);
  assert.deepEqual(g[2]!.punkte.map((x) => x.key), ['a:a1']);   // bis Sonntag 06.12.
  assert.deepEqual(naechste(L, heute, 2).map((x) => x.key), ['a:a5', 't:p|f1']);
  // Einstellungen: ohne Termine, Verzug erst ab 9 AT
  const R = allesOffen({ ...q, regeln: { termine: false, verzug: true, verzugAb: 9 } });
  assert.ok(!R.some((x) => x.art === 'termin') && !R.some((x) => x.key === 'v:p|f1'));
  assert.ok(!allesOffen({ ...q, regeln: { termine: true, verzug: false, verzugAb: 0 } }).some((x) => x.art === 'verzug'));
});

test('Aufgabe: für wen, Erinnerung zur Fälligkeit, Mitteilung', async () => {
  const { aufgabeErinnerung, aufgabeFuer, aufgabeMitteilung } = await import('../src/module/post/aufgabe');
  assert.deepEqual(aufgabeFuer({ personen: 'a,b', von: 'c' }), ['a', 'b']);
  assert.deepEqual(aufgabeFuer({ personen: '', von: 'c' }), ['c']);
  assert.equal(aufgabeErinnerung({ titel: 'X' }, ''), null);
  assert.equal(aufgabeErinnerung({ titel: 'X', faellig: '2026-12-01', erledigt: true }, ''), null);
  const e = aufgabeErinnerung({ titel: 'Statik nachfordern', faellig: '2026-12-01', notiz: 'Büro Meier' }, 'A48 Tierheim')!;
  assert.equal(e.faellig, '2026-12-01'); assert.equal(e.betreff, 'Aufgabe fällig: Statik nachfordern');
  assert.equal(e.text, 'A48 Tierheim – Statik nachfordern\nFällig am 01.12.2026\nBüro Meier');
  assert.match(aufgabeMitteilung({ titel: 'Bemusterung' }, 'A48', 'Matthias').text, /^Matthias hat dir eine Aufgabe gegeben \(A48\):\nBemusterung\n/);
});

test('Wiki: Prüfung gilt für die Fassung, Titel aus dem Text', async () => {
  const { fassung, titelAus, wikiStand } = await import('../src/module/wiki/wiki');
  const e = { id: 'e', werte: { titel: 'A', text: 'Text  eins' } };
  assert.equal(fassung(e.werte), fassung({ titel: 'A ', text: 'Text eins' }));
  assert.deepEqual(wikiStand(e, []), { geprueft: false, frueher: false });
  const p = [{ werte: { eintrag: 'e', fassung: fassung(e.werte), von: 'u', am: '2026-11-30' } }];
  assert.equal(wikiStand(e, p).geprueft, true);
  assert.deepEqual(wikiStand({ id: 'e', werte: { titel: 'A', text: 'Text zwei' } }, p), { geprueft: false, frueher: true });
  assert.equal(titelAus('Bodentiefe Fenster brauchen eine Abdichtung. Sonst Wasser.'), 'Bodentiefe Fenster brauchen eine Abdichtung.');
});

test('Alles offen: Rechnungen in Prüfung, Nachträge ohne Entscheidung, Wiki zu prüfen', () => {
  const q = { ich: { id: 'ich', email: 'ich@buero.de' }, heute: '2026-11-30', aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], verzug: [], name: (_o: string, id: string) => id,
    rechnungen: [z('r1', { projekt: 'p', firma: 'f1', nummer: 'A-3', art: 'abschlag', eingang: '2026-11-20', status: 'offen', lv: 'lv1' }),
      z('r2', { projekt: 'p', art: 'schluss', eingang: '2026-11-01', status: 'geprueft' }), z('r3', { projekt: 'p', art: 'schluss', status: 'offen' })],
    nachtraege: [z('n1', { projekt: 'p', lv: 'lv1', nummer: 'N1', name: 'Mehrmengen', stand: 'angeboten', frist_angebot: '2026-11-01', frist_pruefung: '2026-12-04' }),
      z('n2', { projekt: 'p', name: 'Zulage', stand: 'beauftragt' })],
    wiki: [{ id: 'w1', titel: 'Abdichtung' }],
    nachrichten: [z('e1', { art: 'erinnerung', stand: 'wartet', an: 'ich@buero.de', quelle: 'nachtrag|n1|frist_pruefung', betreff: 'Erinnerung: N1', faellig: '2026-12-04' })] };
  const p = allesOffen(q);
  const r = p.filter((x) => x.art === 'rechnung');
  assert.deepEqual(r.map((x) => [x.ziel.id, x.faellig]), [['r1', '2026-12-11'], ['r3', '']]);
  const n = p.filter((x) => x.art === 'nachtrag');
  assert.equal(n.length, 1); assert.equal(n[0]!.faellig, '2026-12-04'); assert.match(n[0]!.titel, /N1 Mehrmengen – Nachtrag prüfen/);
  assert.equal(p.filter((x) => x.art === 'erinnerung').length, 0);   // Erinnerung zur Frist des Nachtrags steht dort schon
  assert.equal(p.filter((x) => x.art === 'wiki').length, 1);
});

test('Alles offen: Mails stehen die eingestellten Tage, mit Aufgabe nicht doppelt', () => {
  const q = { ich: { id: 'ich', email: '' }, heute: '2026-11-30', aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], verzug: [], nachrichten: [], name: (_o: string, id: string) => id,
    mails: [z('m1', { betreff: 'Frage zum Dach', von_name: 'Krüger', zeit: '2026-11-30T07:00:00Z', art: 'Nachricht', projekt: 'p' }),
      z('m2', { betreff: 'AR 3', zeit: '2026-11-30T07:00:00Z', art: 'Rechnung', aufgabe: 'a1' }),
      z('m3', { betreff: 'alt', zeit: '2026-11-26T07:00:00Z', art: 'Nachricht' }),
      z('m4', { betreff: 'erledigt', zeit: '2026-11-30T07:00:00Z', erledigt: true })], mailTage: 1 };
  const m = allesOffen(q).filter((x) => x.art === 'mail');
  assert.deepEqual(m.map((x) => x.ziel.id), ['m1']);
  assert.equal(m[0]!.text, 'Krüger');
  assert.equal(allesOffen({ ...q, mailTage: 3 }).filter((x) => x.art === 'mail').length, 2);   // Do → Mo, Di, Mi (ohne Wochenende)
});
