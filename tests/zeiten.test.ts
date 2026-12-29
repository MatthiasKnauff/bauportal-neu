// Zeiten (wie bisher): Soll je Tag mit Feiertagen, Uhrzeiten lesen, Takt und Ordnen der Zeiten, Pause (Lücken, gesetzlich), Tag,
// Zeitkonto (nur bestätigte bzw. abwesende Tage), Urlaub genommen/geplant/Rest, offene Tage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PERSON_AB_WERK, ARBEITSZEIT_AB_WERK, dauer, gesetz, konto, ordnen, pauseAus, personAus, sollMin, tagRechnen, uhrzeitLesen, kalenderVon, freieTageLesen, type Eintrag } from '../src/module/zeiten/rechnen';
const NW = kalenderVon('NW');

const P = { ...PERSON_AB_WERK };
const e = (id: string, von: string, bis: string, projekt = 'p1', art = 'lph5', notiz = ''): Eintrag => ({ id, von, bis, projekt, art, notiz, quelle: 'hand' });

test('Soll: 40 Stunden auf Mo–Fr, Wochenende und Feiertage (NRW) ohne Soll, vor „ab“ ohne Soll', () => {
  assert.equal(sollMin(P, '2026-12-03', NW), 480);
  assert.equal(sollMin(P, '2026-12-05', NW), 0, 'Samstag');
  assert.equal(sollMin(P, '2026-12-25', NW), 0, '1. Weihnachtstag');
  assert.equal(sollMin(P, '2026-11-01', NW), 0, 'Allerheiligen ist ein Sonntag – aber auch sonst frei');
  assert.equal(sollMin({ ...P, soll_woche: 30, tage: '012' }, '2026-12-02', NW), 600);
  assert.equal(sollMin({ ...P, ab: '2026-12-04' }, '2026-12-03', NW), 0);
});

test('Uhrzeit tippen wie bisher: 8, 830, 8.30, 8:30', () => {
  assert.deepEqual(['8', '830', '8.30', '8:30', '17', '24', '25', 'x', '8:75'].map(uhrzeitLesen), ['08:00', '08:30', '08:30', '08:30', '17:00', '24:00', null, null, null]);
  assert.equal(dauer(-75), '−1:15'); assert.equal(dauer(90, true), '+1:30');
});

test('Pause: Lücken ab 15 Minuten, mindestens gesetzlich (über 6 h 30, über 9 h 45)', () => {
  assert.deepEqual([gesetz(360), gesetz(361), gesetz(541)], [0, 30, 45]);
  assert.equal(pauseAus([[480, 720], [750, 990]], 480, 990), 30);
  assert.equal(pauseAus([[480, 720], [730, 990]], 480, 990), 30, '10 Minuten sind keine Pause – gesetzlich 30');
  assert.equal(pauseAus([[480, 720], [780, 1020]], 480, 1020), 60);
});

test('Ordnen: auf den Takt, die zuletzt geänderte behält ihre Zeit, Gleiches verbindet sich, Geteiltes ohne id', () => {
  // 08:07–10:02 → 08:00–10:00 (Takt 15)
  assert.deepEqual(ordnen([e('a', '08:07', '10:02')], 15).zeiten.map((x) => [x.von, x.bis]), [['08:00', '10:00']]);
  // b (geändert) liegt in a: a wird geteilt
  const r = ordnen([e('a', '08:00', '12:00'), e('b', '09:00', '10:00', 'p2')], 15, 'b');
  assert.deepEqual(r.zeiten.map((x) => [x.id ?? 'neu', x.von, x.bis, x.projekt]), [['a', '08:00', '09:00', 'p1'], ['b', '09:00', '10:00', 'p2'], ['neu', '10:00', '12:00', 'p1']]);
  // gleiches Projekt und Tätigkeit direkt hintereinander → eine Zeile, die andere fällt weg
  const v = ordnen([e('a', '08:00', '09:00', 'p1', 'lph5', 'Plan'), e('b', '09:00', '10:00', 'p1', 'lph5', 'Mail')], 15);
  assert.deepEqual([v.zeiten.length, v.zeiten[0]!.bis, v.zeiten[0]!.notiz, v.weg], [1, '10:00', 'Plan · Mail', ['b']]);
  // ganz überdeckt → weg
  assert.deepEqual(ordnen([e('a', '09:00', '09:30'), e('b', '08:00', '12:00', 'p2')], 15, 'b').weg, ['a']);
});

test('Tag: Kommen/Gehen aus den Zeiten, Pause automatisch, Ist mit Gutschrift; Urlaub halber Tag', () => {
  const r = tagRechnen(P, NW, ARBEITSZEIT_AB_WERK, '2026-12-03', { tag: '2026-12-03' }, [e('a', '08:00', '12:00'), e('b', '12:30', '16:30', 'p2')]);
  assert.deepEqual([r.kommen, r.gehen, r.pause, r.arbeit, r.ist, r.projekt, r.soll, r.kommenVorgabe], ['08:00', '16:30', 30, 480, 480, 480, 480, '08:00']);
  const h = tagRechnen(P, NW, ARBEITSZEIT_AB_WERK, '2026-12-03', { tag: '2026-12-03', abw: 'urlaub_halb', kommen: '08:00', gehen: '12:00' }, []);
  assert.deepEqual([h.arbeit, h.ist], [240, 480]);
  const el = tagRechnen(P, NW, ARBEITSZEIT_AB_WERK, '2026-12-03', { tag: '2026-12-03', abw: 'elternzeit' }, []);
  assert.deepEqual([el.soll, el.ist], [0, 0]);
});

test('Zeitkonto: nur bestätigte oder abwesende Tage, Ausgleich senkt den Saldo, Urlaub genommen/geplant, offene Tage', () => {
  const T = [
    { tag: '2026-12-01', kommen: '08:00', gehen: '17:30', pause: 30, bestaetigt: 'x' },   // 9 h → +1 h
    { tag: '2026-12-02', kommen: '08:00', gehen: '16:30', pause: 30, bestaetigt: '' },    // offen – zählt nicht
    { tag: '2026-11-30', abw: 'frei' },                                                    // Ausgleich: −8 h
    { tag: '2026-11-27', abw: 'urlaub' },                                                  // Urlaub: ±0, 1 Tag genommen
    { tag: '2026-12-22', abw: 'urlaub' }, { tag: '2026-12-23', abw: 'urlaub_halb' },       // geplant 1,5
    { tag: '2026-11-26', abw: 'krank' },
  ];
  const k = konto({ ...P, saldo_start: 2, ab: '2026-11-20' }, NW, T, '2026-12-03');
  assert.equal(k.saldo, 120 + 60 - 480);
  assert.deepEqual([k.urlaubGenommen, k.urlaubGeplant, k.urlaubRest, k.krank], [1, 1.5, 27.5, 1]);
  assert.deepEqual(k.offen, ['2026-12-02', '2026-11-25', '2026-11-24', '2026-11-23', '2026-11-20']);
  for (const [abw, soll] of [['elternzeit', 0], ['unbezahlt', 0], ['kind_krank', 0], ['urlaub', 0], ['krank', 0], ['frei', -480]] as const)
    assert.equal(konto(P, NW, [{ tag: '2026-12-01', abw }], '2026-12-02').saldo, soll, `Zeitkonto nach einem Tag „${abw}“`);
  // Urlaub fürs nächste Jahr, im Dezember geplant: voller Anspruch, ohne den Rest aus dem Vorjahr
  const naechstes = konto({ ...P, uebertrag: 3 }, NW, [{ tag: '2026-12-21', abw: 'urlaub' }, { tag: '2027-01-04', abw: 'urlaub' }], '2026-12-28', undefined, '2027');
  assert.deepEqual([naechstes.urlaubAnspruch, naechstes.urlaubGenommen, naechstes.urlaubGeplant, naechstes.urlaubRest], [30, 0, 1, 29]);
  assert.deepEqual(konto(P, NW, [], '2026-12-03').offen, [], 'noch nichts erfasst: nichts offen');
  assert.deepEqual(konto(P, NW, [], '2026-12-03', new Set(['2026-12-01'])).offen, ['2026-12-02', '2026-12-01'], 'ab dem ersten erfassten Tag');
});

test('Arbeitszeitmodell aus der Zeile: Leeres wie ab Werk, Arbeitstage aus „0,1,2“', () => {
  assert.deepEqual(personAus(undefined), PERSON_AB_WERK);
  const p = personAus({ soll_woche: '32', tage: '0,1,2,3', urlaub: '', saldo_start: '-3.5', aus: false });
  assert.deepEqual([p.soll_woche, p.tage, p.urlaub, p.saldo_start], [32, '0123', 30, -3.5]);
});

test('Vorschläge aus dem Puls: je Viertelstunde das Meiste, kurze Blöcke gehen auf, Tätigkeit aus der App, ohne Erfasstes und Verworfenes', async () => {
  const { bloecke, vorschlaege, artVon } = await import('../src/module/zeiten/vorschlag');
  assert.deepEqual([artVon('ava', 'preisspiegel', 'p1'), artVon('ava', 'lv', 'p1'), artVon('bautagebuch', 'tag', 'p1'), artVon('ava', 'lv', ''), artVon('adressen', '', 'p1')], ['lph7', 'lph6', 'lph8', 'buero', 'buero']);
  const P = (von: number, bis: number, app: string, projekt: string, ansicht = '') => Array.from({ length: bis - von }, (_, i) => ({ m: von + i, app, ansicht, projekt }));
  // 08:00–10:00 Bautagebuch p1, dazwischen 5 Minuten Adressen (geht auf), 10:00–11:00 LV p2
  const pulse = [...P(480, 540, 'bautagebuch', 'p1'), ...P(540, 545, 'adressen', ''), ...P(545, 600, 'bautagebuch', 'p1'), ...P(600, 660, 'ava', 'p2', 'lv')];
  const b = bloecke(pulse);
  assert.deepEqual(b.map((x) => [x.von, x.bis, x.projekt, x.art]), [[480, 600, 'p1', 'lph8'], [600, 660, 'p2', 'lph6']]);
  assert.equal(b[0]!.apps[0], 'bautagebuch');
  // schon erfasst 09:00–09:30, verworfen 10:30–11:00
  const v = vorschlaege(pulse, [{ von: '09:00', bis: '09:30', projekt: 'p1', art: 'lph8', notiz: '', quelle: 'hand' }], [[630, 660]], 15, null);
  assert.deepEqual(v.map((x) => [x.von, x.bis, x.projekt]), [['08:00', '09:00', 'p1'], ['09:30', '10:00', 'p1'], ['10:00', '10:30', 'p2']]);
  // heute: nichts in der Zukunft
  assert.deepEqual(vorschlaege(pulse, [], [], 15, 620).map((x) => x.bis), ['10:00', '10:15']);
});

test('Pausen als Zeiträume: zählen nur zwischen Kommen und Gehen, mindestens gesetzlich; Vorgabe der Arbeitszeit erst mit Zeiten', () => {
  const T = { tag: '2026-12-03', kommen: '09:00', gehen: '11:00', pausen: [[780, 810]] as [number, number][] };
  assert.equal(tagRechnen(P, NW, ARBEITSZEIT_AB_WERK, '2026-12-03', T, []).arbeit, 120);
  const v = tagRechnen(P, NW, ARBEITSZEIT_AB_WERK, '2026-12-03', { tag: '2026-12-03' }, [e('a', '08:00', '12:00'), e('b', '14:00', '16:30')]);
  assert.deepEqual([v.pausen, v.pausenFest, v.pause], [[[780, 810]], false, 30], 'Vorgabe 13:00–13:30 (wie bisher: mit Pausen-Zeitraum zählt nur er, mindestens gesetzlich)');
  assert.deepEqual(tagRechnen(P, NW, ARBEITSZEIT_AB_WERK, '2026-12-03', { tag: '2026-12-03' }, []).pausen, []);
});

test('Vor Ort: Baustelle mindestens 30 Minuten, geschätzte Fahrt davor und danach – eine erfasste Fahrt ersetzt die geschätzte', async () => {
  const { vorOrt } = await import('../src/module/zeiten/vorschlag');
  const b = [{ projekt: 'p1', von: '10:10', bis: '10:20' }];
  assert.deepEqual(vorOrt(b, () => false).map((x) => [x.von, x.bis, x.art]), [[580, 610, 'fahrt'], [610, 640, 'lph8'], [640, 670, 'fahrt']]);
  assert.deepEqual(vorOrt(b, (_p, r) => r === 'hin').map((x) => x.art), ['lph8', 'fahrt']);
});

test('Arbeitszeitnachweis: je Tag mit Soll, Abwesenheit oder Bestätigung; offene Arbeitstage als „offen“', async () => {
  const { nachweisZeilen, PERSON_AB_WERK } = await import('../src/module/zeiten/rechnen');
  const Z = nachweisZeilen('Anna', { ...PERSON_AB_WERK }, NW, '2026-12', [
    { tag: '2026-12-01', kommen: '08:00', gehen: '16:30', pause: 30, abw: '', bestaetigt: '2026-12-01 17:00' },
    { tag: '2026-12-02', abw: 'urlaub' }]);
  assert.equal(Z.length, 22);   // 23 Werktage Mo–Fr im Dezember 2026, der 25.12. ist Feiertag
  assert.deepEqual(Z[0], ['Anna', '01.12.2026', 'Di', '08:00', '16:30', 0.5, 8, 8, '', 'ja']);
  assert.deepEqual(Z[1]!.slice(8), ['Urlaub', '']);
  assert.equal(Z[2]![9], 'offen');
});

test('Mitarbeiter:innen: Grund nur für Berechtigte, sonst „weg“; offene Anträge an Arbeitstagen', async () => {
  const { teamTage, PERSON_AB_WERK } = await import('../src/module/zeiten/rechnen');
  const T = [{ tag: '2026-12-02', abw: 'krank' }, { tag: '2026-11-30', abw: 'urlaub' }];
  assert.deepEqual(teamTage({ ...PERSON_AB_WERK }, NW, '2026-12', T, [], false), { '2026-12-02': 'weg' });
  assert.deepEqual(teamTage({ ...PERSON_AB_WERK }, NW, '2026-12', T, [{ von: '2026-12-04', bis: '2026-12-07' }], true),
    { '2026-12-02': 'krank', '2026-12-04': 'beantragt', '2026-12-07': 'beantragt' });
});

test('Urlaubsantrag: Vorgesetzte:r entscheidet, sonst alle mit dem Recht – nie über den eigenen (wie bisher)', async () => {
  const { entscheider } = await import('../src/module/zeiten/rechnen');
  assert.deepEqual(entscheider('anna', 'chef', ['chef', 'bl']), ['chef']);
  assert.deepEqual(entscheider('anna', 'bernd', ['chef', 'bl']), ['chef', 'bl'], 'Vorgesetzte:r ohne das Recht: alle mit dem Recht');
  assert.deepEqual(entscheider('chef', null, ['chef', 'bl']), ['bl'], 'nie über den eigenen Antrag');
  assert.deepEqual(entscheider('chef', null, ['chef']), ['chef'], 'außer niemand sonst darf');
});

test('Arbeitsfreie Tage des Büros (14.12.2026): einzeln und als Zeitraum, ohne Soll und mit Namen', () => {
  const f = freieTageLesen('24.12.2026 Heiligabend\n28.12.2026 – 30.12.2026 Betriebsruhe\n31.12.2026\nkein Datum');
  assert.deepEqual([...f], [['2026-12-24', 'Heiligabend'], ['2026-12-28', 'Betriebsruhe'], ['2026-12-29', 'Betriebsruhe'], ['2026-12-30', 'Betriebsruhe'], ['2026-12-31', 'arbeitsfrei']]);
  const K = kalenderVon('NW', '24.12.2026 Heiligabend\n28.12.2026 bis 30.12.2026 Betriebsruhe');
  assert.equal(sollMin(P, '2026-12-24', K), 0); assert.equal(sollMin(P, '2026-12-29', K), 0); assert.equal(sollMin(P, '2026-12-23', K), 480);
  assert.equal(tagRechnen(P, K, ARBEITSZEIT_AB_WERK, '2026-12-24', { tag: '2026-12-24' }, []).feiertag, 'Heiligabend');
  assert.equal(sollMin(P, '2026-12-25', K), 0, 'gesetzliche Feiertage gelten weiter');
});

test('Tätigkeit beim Hineinziehen: zwei Wochen dieselbe – ohne Rückfrage, sonst fragen mit der letzten vorgewählt (17.12.2026)', async () => {
  const { artFuerProjekt } = await import('../src/module/zeiten/rechnen');
  const e = (tag: string, art: string, projekt = 'p') => ({ tag, art, projekt, von: '08:00' });
  assert.deepEqual(artFuerProjekt([], 'p', '2026-12-17'), { art: 'lph5', fragen: true });
  assert.deepEqual(artFuerProjekt([e('2026-12-10', 'lph3'), e('2026-12-15', 'lph3'), e('2026-11-01', 'lph2')], 'p', '2026-12-17'), { art: 'lph3', fragen: false });
  assert.deepEqual(artFuerProjekt([e('2026-12-10', 'lph3'), e('2026-12-15', 'lph5')], 'p', '2026-12-17'), { art: 'lph5', fragen: true });
  assert.deepEqual(artFuerProjekt([e('2026-11-20', 'lph6'), e('2026-12-15', 'lph8', 'q')], 'p', '2026-12-17'), { art: 'lph6', fragen: true }, 'älter als zwei Wochen: fragen, die letzte vorgewählt');
});
