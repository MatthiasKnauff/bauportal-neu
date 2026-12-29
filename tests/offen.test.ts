import { planStandLesen, planStandText } from '../src/module/dateien/planname';
import type { Werte } from '../src/kern/modell';
// „Alles offen“: eine Liste aus Aufgaben, Bautagebuch, Terminen, Verzug, Fristen und Erinnerungen – nach Zeit gegliedert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allesOffen, naechste, nachZeit, passtFilter } from '../src/module/post/offen';

const z = (id: string, werte: Record<string, unknown>) => ({ id, werte: werte as never });

test('Alles offen: Quellen, Rügen ersetzen Termin und Verzug, Gliederung', async () => {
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
  // Zu-tun-Regeln: ohne Termine, Verzug erst ab 9 AT; Verzug aus
  const zt = await import('../src/module/post/zutun');
  const regel = (werte: Record<string, unknown>) => ({ id: String(werte.regel), werte: werte as Werte });
  const an = (punkte: typeof L, buero: ReturnType<typeof regel>[], eigene: ReturnType<typeof regel>[] = []) => zt.anwenden(punkte, zt.regelnFuer(buero, eigene), { ich: 'ich', heute, meine: () => true, zustand: [] });
  const R = an(allesOffen({ ...q, werte: { verzugAb: 9 } }), [regel({ regel: 'termine', an: false })]);
  assert.ok(!R.some((x) => x.art === 'termin') && !R.some((x) => x.key === 'v:p|f1'));
  assert.ok(!an(L, [regel({ regel: 'terminruege', an: false })]).some((x) => x.art === 'verzug'));
  assert.ok(an(L, [regel({ regel: 'terminruege', an: false })], [regel({ regel: 'terminruege', wie: 'liste' })]).some((x) => x.art === 'verzug'), 'eigenes „wie“ gilt auch, wenn das Büro sie aus hat');
  assert.ok(!an(L, [regel({ regel: 'terminruege', wie: 'aus' })], [regel({ regel: 'terminruege', wie: '', an: false })]).some((x) => x.art === 'verzug') && an(L, [regel({ regel: 'terminruege', wie: 'liste' })], [regel({ regel: 'terminruege', wie: '', an: false })]).some((x) => x.art === 'verzug'), 'eigenes „wie im Büro“ (wie leer) gilt, auch wenn das alte „an“ noch falsch steht');
  assert.ok(an(L, []).some((x) => x.key === 'a:a5'), 'eigene Aufgaben haben keine Regel – immer da');
});

test('Aufgabe: für wen, Erinnerung zur Fälligkeit, Mitteilung', async () => {
  const { aufgabeErinnerung, aufgabeFuer, aufgabeMitteilung } = await import('../src/module/post/aufgabe');
  assert.deepEqual(aufgabeFuer({ personen: 'a,b', von: 'c' }), ['a', 'b']);
  assert.deepEqual(aufgabeFuer({ personen: '', von: 'c' }), ['c']);
  assert.deepEqual(aufgabeFuer({ personen: 's:x', von: 'c' }), ['c'], 'nur „sieht es“: zuständig ist, wer es angelegt hat');
  assert.equal(aufgabeErinnerung({ titel: 'X' }, ''), null);
  assert.equal(aufgabeErinnerung({ titel: 'X', faellig: '2026-12-01', erledigt: true }, ''), null);
  assert.equal(aufgabeErinnerung({ titel: 'X', faellig: '2026-12-01', erinnerung: '1w' }, '')!.faellig, '2026-11-24', 'eine Woche vorher');
  assert.equal(aufgabeErinnerung({ titel: 'X', faellig: '2026-12-01', erinnerung: 'keine' }, ''), null, 'keine Erinnerung');
  assert.equal(aufgabeErinnerung({ titel: 'X', faellig: '2026-12-01' }, '')!.faellig, '2026-12-01', 'ab Werk am Tag');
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
  // Prüfpflicht als Vorschlag (Wunsch 10.12.2026): mit Frist ab Eingang, steht auch nach den eingestellten Tagen, bis erledigt oder herübergezogen
  const r = allesOffen({ ...q, mails: [z('m5', { betreff: 'AR 4', von_name: 'Krüger', zeit: '2026-11-20T09:00:00Z', art: 'Rechnung', projekt: 'p' })] }).filter((x) => x.art === 'mail');
  assert.equal(r.length, 1); assert.equal(r[0]!.faellig, '2026-12-11'); assert.match(r[0]!.titel, /^Rechnung von Krüger prüfen und freigeben: AR 4/);
});

test('Zu-tun-Regeln: Skonto, Vergabe vor Baubeginn, Firma fehlt, Tagesbericht fehlt; Tage vorher, meine Projekte, später/ausgeblendet', async () => {
  const { allesOffen, arbeitstageZwischen } = await import('../src/module/post/offen');
  const zt = await import('../src/module/post/zutun');
  const z = (id: string, w: Record<string, unknown>) => ({ id, werte: w as Werte });
  const heute = '2026-12-01';   // Dienstag
  const q = { ich: { id: 'ich', email: '' }, heute, aufgaben: [], eintraege: [], vorgaenge: [], nachrichten: [], verzug: [], name: (_o: string, id: string) => ({ g1: 'Rohbauarbeiten', k1: 'Bau GmbH' } as Record<string, string>)[id] ?? id,
    berichte: { b1: z('b1', { projekt: 'p', datum: '2026-11-25' }) },
    rechnungen: [z('r1', { projekt: 'p', lv: 'l1', firma: 'k1', nummer: '7', eingang: '2026-11-24', status: 'geprueft' }), z('r2', { projekt: 'p', lv: 'l1', eingang: '2026-11-24', bezahlt_am: '2026-11-30' })],
    angebote: [z('a1', { lv: 'l1', beauftragt: true, skonto: 3, skonto_tage: 10, skonto_art: 'kt' }), z('a2', { lv: 'l2', angeschrieben: '2026-11-20' })],
    lvs: [z('l1', { projekt: 'p', gewerk: 'g1', name: 'Rohbau', status: 'vergeben' }), z('l2', { projekt: 'p', name: 'Dach' })],
    leistungen: [{ projekt: 'p', id: 'v1', name: 'Mauern', gewerk: 'Rohbauarbeiten', firma: 'k1', anfang: '2026-12-20' }, { projekt: 'p', id: 'v2', name: 'Dachdecken', gewerk: 'Dach', firma: '', anfang: '2026-12-10' },
      { projekt: 'p', id: 'v3', name: 'Estrich', gewerk: 'Estrich', firma: '', anfang: '2027-03-01' }],
    laufend: [{ projekt: 'p', firma: 'k1' }],
    werte: { vergabeWochen: 6, firmaTage: 14, berichtTage: 3 } };
  const L = allesOffen(q), k = (key: string) => L.find((x) => x.key === key);
  assert.equal(k('s:r1')?.faellig, '2026-12-04', 'Skonto 10 Kalendertage ab Eingang'); assert.match(k('s:r1')!.titel, /Skonto 3 % – Bau GmbH Nr\. 7/); assert.ok(!k('s:r2'), 'bezahlt');
  assert.deepEqual(L.filter((x) => x.art === 'vergabe').map((x) => [x.titel, x.text]), [['Dach: vergeben vor Baubeginn 10.12.', 'LV versandt, noch nicht vergeben']], 'Rohbau ist vergeben, Estrich zu spät');
  assert.equal(allesOffen({ ...q, angebote: q.angebote.slice(0, 1) }).find((x) => x.art === 'vergabe')?.text, 'LV noch in Bearbeitung', 'an niemanden verschickt');
  assert.deepEqual(L.filter((x) => x.art === 'firma').map((x) => x.titel), ['Firma fehlt: Dachdecken']);
  assert.equal(arbeitstageZwischen('2026-11-25', heute), 4);
  assert.equal(k('h:p')?.titel, 'Tagesbericht fehlt seit 25.11.');
  assert.ok(!allesOffen({ ...q, werte: { ...q.werte, berichtTage: 5 } }).some((x) => x.art === 'bericht'), 'erst ab 5 Arbeitstagen');
  // Regeln anwenden: Skonto erst 3 Tage vorher, Vergabe/Firma/Tagesbericht ab Werk aus
  const rg = zt.regelnFuer([], []);
  const an = (o: { meine?: (p: string) => boolean; zustand?: ReturnType<typeof z>[]; rg?: typeof rg } = {}) => zt.anwenden(L, o.rg ?? rg, { ich: 'ich', heute, meine: o.meine ?? (() => true), zustand: o.zustand ?? [] });
  assert.ok(an().some((x) => x.key === 's:r1')); assert.ok(!an().some((x) => ['vergabe', 'firma', 'bericht'].includes(x.art)), 'ab Werk aus (wie bisher)');
  const rg2 = zt.regelnFuer([z('x', { regel: 'skonto', an: true, wert: 1 }), z('y', { regel: 'vergabe', an: true })], []);
  assert.ok(!an({ rg: rg2 }).some((x) => x.key === 's:r1'), 'Skonto erst 1 Tag vorher'); assert.ok(an({ rg: rg2 }).some((x) => x.art === 'vergabe'));
  // „Projekte“ der Regel gilt für Meldung und Mail (18.12.2026, ab Werk „meine“) – die Liste wählt ihre Projekte selbst
  assert.ok(an({ meine: () => false }).some((x) => x.key === 's:r1'), 'Liste: auch Projekte außerhalb von „meine“');
  { const p1 = L.find((x) => x.key === 's:r1')!, ohne = { ich: 'ich', heute, meine: () => false }, mit = { ich: 'ich', heute, meine: () => true };
    assert.equal(zt.punktWie(p1, rg, { stufe: () => '', uebernommen: new Set([p1.key]), kontext: ohne }), 'liste', 'ab Werk: nicht meine Projekte melden sich nicht');
    assert.notEqual(zt.punktWie(p1, rg, { stufe: () => '', uebernommen: new Set([p1.key]), kontext: mit }), 'liste', 'meine Projekte melden sich');
    const alle = zt.regelnFuer([z('x', { regel: 'skonto', projekte: 'alle' })], []);
    assert.notEqual(zt.punktWie(p1, alle, { stufe: () => '', uebernommen: new Set([p1.key]), kontext: ohne }), 'liste', '„alle, die ich sehe“: meldet sich überall'); }
  assert.ok(!an({ zustand: [z('t', { key: 's:r1', bis: '2026-12-02' })] }).some((x) => x.key === 's:r1'), 'später: bis morgen weg');
  assert.ok(an({ zustand: [z('t', { key: 's:r1', bis: heute })] }).some((x) => x.key === 's:r1'), 'ab dem Tag wieder da');
  assert.ok(!an({ zustand: [z('t', { key: 's:r1', aus: true })] }).some((x) => x.key === 's:r1'), 'ausgeblendet');
  const nurFuer = zt.regelnFuer([z('x', { regel: 'skonto', fuer: 'andere' })], []);
  assert.ok(!an({ rg: nurFuer }).some((x) => x.key === 's:r1'), 'nur für andere');
  assert.equal(zt.spaeterBis(heute, 'montag'), '2026-12-07'); assert.equal(zt.spaeterBis(heute, 'morgen'), '2026-12-02');
});

test('Leistungen im Verzug (Ende vorbei, nicht fertig) und Budget überschritten (mit Toleranz)', () => {
  const heute = '2026-12-02';
  const leer = { ich: { id: 'ich', email: '' }, heute, aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], nachrichten: [], name: (o: string, id: string) => `${o}:${id}` };
  const L = allesOffen({ ...leer, verzug: [{ projekt: 'p', firma: 'f1', leistung: 'Mauern', id: 'v1', verzug: 2, ende: '2026-11-27', ist: 60, gewerk: 'Rohbau' },
    { projekt: 'p', firma: 'f1', leistung: 'Decke', id: 'v2', verzug: 0, ende: '2026-12-10', ist: 10 }],
    budget: [{ projekt: 'p', id: 'k1', auftraege: 110000, budget: 100000 }, { projekt: 'q', id: 'k2', auftraege: 104000, budget: 100000 }],
    werte: { budgetToleranz: 5 } });
  const u = L.find((x) => x.key === 'u:v1');
  assert.equal(u?.regel, 'verzug'); assert.equal(u?.faellig, '2026-11-27');
  assert.match(u!.text, /Ende war 27\.11\.2026 · 60 % fertig · Rohbau/);
  assert.ok(!L.some((x) => x.key === 'u:v2'), 'Ende noch nicht erreicht: kein Verzug');
  const b = L.filter((x) => x.art === 'budget');
  assert.deepEqual(b.map((x) => x.projekt), ['p'], 'innerhalb der Toleranz (5 %) kein Hinweis');
  assert.match(b[0]!.titel, /Budget überschritten um 10\.000 €/);
  assert.equal(b[0]!.ziel.objekt, 'kostenermittlung');
});

test('Zu tun: Pläne nicht versendet – neuester Stand je Plan, an niemanden verschickt, höchstens 30 Tage alt (wie bisher)', () => {
  const q = { ich: { id: 'ich', email: '' }, heute: '2026-12-03', aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], verzug: [], nachrichten: [], name: (_o: string, id: string) => id };
  const plaene = planStandLesen(planStandText([
    { pfad: '9. Pläne/A-101_B Grundriss EG.pdf', name: 'A-101 Grundriss EG', index: 'B', datum: '2026-12-01', gewerk: 'Rohbau' },
    { pfad: '9. Pläne/A-102 Schnitt.pdf', name: 'A-102 Schnitt', index: '', datum: '2026-11-28', gewerk: '' },
    { pfad: '9. Pläne/A-103 Ansicht.pdf', name: 'A-103 Ansicht', index: '', datum: '2026-10-01', gewerk: '' }]));
  const L = allesOffen({ ...q, plaene: [{ projekt: 'p', id: 's1', plaene, versendet: new Set(['A-102 Schnitt.pdf']) }] }).filter((x) => x.art === 'planversand');
  assert.deepEqual(L.map((x) => x.titel), ['Plan versenden: A-101 Grundriss EG'], 'versendet und älter als 30 Tage fallen weg');
  assert.equal(L[0]!.text, 'Index B vom 01.12.2026 · Rohbau');
  assert.equal(allesOffen({ ...q, werte: { planTage: 90 }, plaene: [{ projekt: 'p', id: 's1', plaene, versendet: new Set() }] }).filter((x) => x.art === 'planversand').length, 3);
});

test('Erledigte zeigen (05.12.2026): eigene To-dos und Einträge der letzten Tage, ein übernommener Eintrag nur einmal', async () => {
  const { erledigte } = await import('../src/module/post/todo');
  const e = erledigte({ ich: 'ich', ab: '2026-11-21', projekt: null,
    aufgaben: [{ id: 'a1', werte: { titel: 'Statik', erledigt: true, erledigt_am: '2026-12-01', personen: 'ich', herkunft: JSON.stringify({ key: 'm:e1', objekt: 'bericht_eintrag', id: 'e1' }) } },
      { id: 'a2', werte: { titel: 'Alt', erledigt: true, erledigt_am: '2026-11-01', personen: 'ich' } }, { id: 'a3', werte: { titel: 'Fremd', erledigt: true, erledigt_am: '2026-12-01', personen: 'du' } }],
    eintraege: [{ id: 'e1', werte: { art: 'mangel', text: 'Riss', erledigt: true, erledigt_am: '2026-12-01' } }, { id: 'e2', werte: { art: 'weisung', text: 'Gerüst', erledigt: true, erledigt_am: '2026-12-02' } }] });
  assert.deepEqual(e.todos.map((x) => x.ziel.id), ['a1']);
  assert.deepEqual(e.vorschlaege.map((x) => [x.ziel.id, x.art]), [['e2', 'weisung']]);
  assert.deepEqual(e.todos[0]!.haken?.werte, { erledigt: false });
});

test('Benachrichtigungen (05.12.2026): wie · Umfang · für Teams/Rollen · Regler je Projekt; Teams ergeben Beteiligungen', async () => {
  const zt = await import('../src/module/post/zutun');
  const { teamPaare } = await import('../src/server/teams');
  const z = (id: string, werte: Record<string, unknown>) => ({ id, werte: werte as never });
  // ab Werk: an → Meldung, aus → aus; altes „an“ gilt noch, bis „wie“ gesetzt ist
  const rg = zt.regelnFuer([z('a', { regel: 'skonto', wie: 'mail', umfang: 'todos', fuer: 't:t1,-u3', fuer_rollen: 'r1' }), z('b', { regel: 'vergabe', an: true })], [],
    { teams: [z('t1', { leitung: 'u1', mitglieder: 'u2,u3' })], benutzer: [z('u4', { rolle: 'r1' }), z('u5', { rolle: 'r2' })] });
  assert.equal(rg.skonto!.wie, 'mail'); assert.equal(rg.vergabe!.wie, 'liste'); assert.equal(rg.maengel!.wie, 'meldung'); assert.equal(rg.verzug!.wie, 'aus');
  assert.deepEqual(rg.skonto!.fuer.sort(), ['u1', 'u2', 'u4'], 'für: Leitung und Mitglieder des Teams ohne die Ausnahme, dazu alle mit der Rolle');
  // Regler je Projekt
  assert.deepEqual(['aus', 'liste', 'meldung', 'mail'].map((w) => zt.projektWie(w as never, 'lauter')), ['aus', 'meldung', 'meldung', 'mail']);
  assert.deepEqual(['aus', 'liste', 'meldung', 'mail'].map((w) => zt.projektWie(w as never, 'leiser')), ['aus', 'liste', 'liste', 'liste']);
  assert.equal(zt.projektWie('mail', 'aus'), 'aus');
  // Umfang „meine To-dos“: Mail nur zu übernommenen Vorschlägen, sonst nur in der Liste
  const p = { key: 'k1', regel: 'skonto', projekt: 'p1' } as never;
  assert.equal(zt.punktWie(p, rg, { stufe: () => '', uebernommen: new Set() }), 'liste');
  assert.equal(zt.punktWie(p, rg, { stufe: () => '', uebernommen: new Set(['k1']) }), 'mail');
  assert.equal(zt.punktWie(p, rg, { stufe: () => 'leiser', uebernommen: new Set(['k1']) }), 'liste');
  // Teams: je Projekt Leitung und Mitglieder, gelöscht nichts
  assert.deepEqual(teamPaare({ leitung: 'u1', mitglieder: 'u1,u2', projekte: 'p1,p2' }, false).sort(), ['p1|u1', 'p1|u2', 'p2|u1', 'p2|u2']);
  assert.deepEqual(teamPaare({ leitung: 'u1', projekte: 'p1' }, true), []);
});

test('Alles offen: Honorar-Überschläge ohne Akquise zum Zuordnen (wie bisher)', () => {
  const q = { ich: { id: 'ich', email: '' }, heute: '2026-12-06', aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], verzug: [], nachrichten: [], name: (_o: string, id: string) => id,
    ueberschlaege: [z('u1', { wofuer: 'EFH Schmidt', datum: '2026-12-01' }), z('u2', { wofuer: 'Anbau', datum: '2026-12-02', akquise: 'a1' }), z('u3', { datum: '2026-12-03' })] };
  const u = allesOffen(q).filter((x) => x.key.startsWith('ue:'));
  assert.deepEqual(u.map((x) => x.ziel.id), ['u1', 'u3']);   // zugeordnet: kein Punkt mehr
  assert.equal(u[0]!.titel, 'Honorar-Überschlag zuordnen: EFH Schmidt'); assert.equal(u[1]!.titel, 'Honorar-Überschlag zuordnen: ohne Angabe');
  assert.equal(u[0]!.regel, 'akquise');
  const s = allesOffen({ ...q, ueberschlaegeSammeln: true }).filter((x) => x.key.startsWith('ue:'));   // Einstellung: ein Sammel-Eintrag
  assert.deepEqual(s.map((x) => [x.key, x.titel, x.text, x.faellig]), [['ue:alle', '2 Honorar-Überschläge zuordnen', 'EFH Schmidt · ohne Angabe', '2026-12-01']]);
});

test('Alles offen: Personalakte löschen nach der eingestellten Aufbewahrungsfrist', async () => {
  const { akteFrist } = await import('../src/module/personal/kostensatz');
  const q = { ich: { id: 'ich', email: '' }, heute: '2026-12-06', aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], verzug: [], nachrichten: [], name: (_o: string, id: string) => id,
    personen: [z('p1', { benutzer: 'b1', austritt: '2024-06-30' })] };
  assert.equal(allesOffen(q).filter((x) => x.key === 'pa:p1').length, 0);   // ab Werk 3 Jahre: erst 2027
  assert.equal(allesOffen({ ...q, akteFristJahre: akteFrist({ frist_jahre: 2 }) }).filter((x) => x.key === 'pa:p1').length, 1);
  assert.equal(akteFrist({ frist_jahre: '' }), undefined); assert.equal(akteFrist({ frist_jahre: 99 }), 30);
});

test('Urlaubsantrag ohne Antwort: nach n Tagen ein Hinweis an die Person (wie bisher, 0 = nie)', () => {
  // nur die Urlaubsquellen – jede andere Liste leer
  const leer = <T extends object>(t: T) => new Proxy(t, { get: (o, k) => (k in o ? o[k as keyof T] : []) });
  const basis = { heute: '2026-12-17', ich: { id: 'u1', email: '' }, name: () => '', berichte: {} };
  const a = z('a1', { benutzer: 'u1', von: '2027-01-04', bis: '2027-01-08', status: 'offen', beantragt: '2026-12-13' });
  const titel = (n?: number) => allesOffen(leer({ ...basis, eigeneAntraege: [a], antragErinnern: n }) as never).map((p) => p.titel).join(' | ');
  assert.match(titel(3), /noch ohne Antwort/);
  assert.doesNotMatch(titel(5), /noch ohne Antwort/);
  assert.doesNotMatch(titel(0), /noch ohne Antwort/);
});

test('Regeln für „Alles offen“ (17.12.2026): erst eingerichtet, Pflicht, selbst zusammengesteckte Regeln', async () => {
  const zt = await import('../src/module/post/zutun');
  const heute = '2026-12-17';
  const p = (key: string, regel: string | undefined, faellig = '', projekt = 'p1') => ({ key, art: 'rechnung' as const, titel: key, text: '', projekt, faellig, ziel: { objekt: 'rechnung', id: key }, regel });
  const L = [p('r1', 'rechnungen', '2026-12-30'), p('e1', 'erinnerungen', heute), p('a1', undefined)];
  const z = (id: string, werte: Werte) => ({ id, werte });
  const o = { ich: 'ich', heute, meine: (pr: string) => pr === 'p1', zustand: [] };
  // nicht eingerichtet: nur eigene Aufgaben und Erinnerungen
  assert.deepEqual(zt.anwenden(L, zt.regelnFuer([], []), { ...o, eingerichtet: false }).map((x) => x.key), ['e1', 'a1']);
  // Rechnungsprüfung ab Werk 7 Tage vorher: am 30.12. fällig, heute noch nicht; eigene Regel mit 14 Tagen zeigt sie
  const ohne = zt.anwenden(L, zt.regelnFuer([], []), { ...o, eingerichtet: true });
  assert.ok(!ohne.some((x) => x.key === 'r1'), 'ab Werk erst 7 Tage vorher');
  const mit = zt.regelnFuer([], [], undefined, [z('zz', { regel: 'rechnungen', wie: 'mail', wert: 14, projekte: 'meine' })]);
  assert.ok(zt.anwenden(L, mit, { ...o, eingerichtet: true }).some((x) => x.key === 'r1'), 'zusammengesteckt: 14 Tage vorher');
  assert.equal(zt.punktWie(L[0]!, mit, { stufe: () => '', uebernommen: new Set(['r1']), kontext: o }), 'mail', 'die lauteste Variante meldet');
  // Pflicht: das eigene „aus“ gilt nicht
  const pf = zt.regelnFuer([z('b', { regel: 'rechnungen', wie: 'liste', pflicht: true })], [z('e', { regel: 'rechnungen', wie: 'aus' })]);
  assert.equal(pf.rechnungen!.wie, 'liste'); assert.ok(pf.rechnungen!.pflicht);
  const ohnePflicht = zt.regelnFuer([z('b', { regel: 'rechnungen', wie: 'liste' })], [z('e', { regel: 'rechnungen', wie: 'aus' })]);
  assert.equal(ohnePflicht.rechnungen!.wie, 'aus');
});

test('To-dos anderer (18.12.2026): mit Projekt sieht sie, wer das Projekt sieht; ohne Projekt nur Markierte; abhaken nur Zuständige', async () => {
  const { allesOffen } = await import('../src/module/post/offen');
  const { teilen } = await import('../src/module/post/todo');
  const { regelnFuer, punktWie } = await import('../src/module/post/zutun');
  const z = (id: string, werte: Record<string, unknown>) => ({ id, werte });
  const q = { ich: { id: 'ich', email: '' }, heute: '2026-12-18', eintraege: [], berichte: {}, vorgaenge: [], verzug: [], nachrichten: [], name: (_o: string, id: string) => id, team: () => undefined,
    aufgaben: [z('p1', { titel: 'Projekt-To-do von Knust', projekt: 'P', von: 'knust', personen: 'knust' }),
      z('o1', { titel: 'Ohne Projekt, mir gezeigt', von: 'knust', personen: 'knust,s:ich' }),
      z('o2', { titel: 'Ohne Projekt, nicht für mich', von: 'knust', personen: 'knust' }),
      z('m1', { titel: 'Mir zuständig', projekt: 'P', von: 'knust', personen: 's:knust,ich' })] } as never;
  const L = allesOffen(q), t = teilen(L, []);
  assert.deepEqual(t.andere.map((x) => x.ziel.id).sort(), ['o1', 'p1']);
  assert.ok(t.andere.every((x) => !x.haken), 'ohne Haken – abhaken nur Zuständige und wer es angelegt hat');
  assert.match(t.andere.find((x) => x.ziel.id === 'p1')!.text, /zuständig: knust/);
  assert.deepEqual(t.todos.map((x) => x.ziel.id), ['m1'], 'zuständig: bei mir oben');
  const rg = regelnFuer([], []);
  assert.equal(punktWie(t.andere[0]!, rg, { stufe: () => '', uebernommen: new Set() }), 'liste', 'To-dos anderer melden sich nicht');
});
