// Honorar (wie bisher, HOAI 2021 Gebäude): Honorartafel mit Zwischenwerten, anrechenbare Kosten, Phasen, Umbau, Nebenkosten,
// Abgleich mit den Zeiten, Abschlagsrechnung und Rechnungsnummer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrechnung, abrechnungsstand, anrechenbar, auftragAus, aufrunden, phasenLesen, rechne, naechsteReNummer, reNummer, satzText, tafel, zahl } from '../src/module/honorar/rechnen';

test('Honorartafel § 35: Tafelwerte, Zwischenwerte linear, außerhalb frei', () => {
  assert.deepEqual(tafel(500000, 3), [62900, 78449]);
  assert.deepEqual(tafel(400000, 3), [51440.5, 64156.5]);
  assert.equal(tafel(20000, 3), null);
  assert.equal(tafel(30000000, 3), null);
});

test('§ 33 Abs. 2: KG 400 bis 25 % voll, darüber zur Hälfte', () => {
  assert.equal(anrechenbar(400000, 150000), 525000);
  assert.equal(anrechenbar(400000, 80000), 480000);
});

test('Zahlen und Satz wie getippt', () => {
  assert.deepEqual(['850.000,50', '850000,5', '1.250.000', '12 %', ''].map((x) => zahl(x)), [850000.5, 850000.5, 1250000, 12, 0]);
  assert.deepEqual([0, 50, 100, 25].map((s) => satzText(s, true)), ['Basishonorarsatz', 'Mittelsatz', 'oberer Honorarsatz', '25 % der Spanne']);
});

test('Honorar: Phasen nach § 34, ohne LPh 9 98 %, Umbau und Nebenkosten pauschal, Warnung beim Aufwand', () => {
  const lph = phasenLesen('');
  lph.lph9!.an = false; lph.lph1!.erbracht = 100; lph.lph2!.erbracht = 50;
  const a = auftragAus({ art: 'hoai', kosten: 500000, zone: 3, satz: 0, umbau: 20, lph: JSON.stringify(lph), nk_art: 'pauschal', nk_p: 5 });
  const k = rechne(a, { lph1: { min: 6000, kosten: 6000, abrechnung: 0 } });
  assert.equal(k.grund, 62900);
  assert.equal(k.summeLph, 61642);   // 98 %
  assert.equal(k.umbau, 12328.4);
  assert.equal(k.nk, 3698.52);
  assert.equal(k.netto, 77668.92);
  assert.equal(k.brutto, Math.round(77668.92 * 1.19 * 100) / 100);
  assert.ok(k.warnungen.some((w) => /Grundlagenermittlung: Aufwand 6\.000 € übersteigt/.test(w)));
  // Abschlag: LPh 1 voll, LPh 2 halb, abzüglich einer früheren Rechnung
  const r = abrechnung(a, k, [{ nr: '2026-001', art: 'abschlag', datum: '2026-11-01', betrag: 1000 }]);
  assert.equal(r.lph, 1258 + 2201.5);
  assert.equal(r.umbau, Math.round(3459.5 * 0.2 * 100) / 100);
  assert.equal(r.betrag, Math.round((3459.5 + 691.9 + (3459.5 + 691.9) * 0.05 - 1000) * 100) / 100);
});

test('nach Aufwand und pauschal', () => {
  const s = rechne(auftragAus({ art: 'stunden', nk_art: 'aufwand' }), { lph5: { min: 600, kosten: 700, abrechnung: 900 } }, 120);
  assert.deepEqual([s.summeLph, s.nk, s.netto], [900, 120, 1020]);
  const p = auftragAus({ art: 'pauschal', pauschal: 10000, nk_p: 0 });
  const k = rechne(p);
  assert.equal(abrechnung(p, k, [], 40).betrag, 4000);
  assert.equal(aufrunden(16), 30);
});

test('Rechnungsnummer nach dem Muster des Büros', () => {
  assert.equal(reNummer('{jahr}-{lfd:03}', 2026, 7), '2026-007');
  assert.equal(reNummer('HR{jahr2}/{lfd}', 2026, 7), 'HR26/7');
  assert.equal(reNummer('', 2026, 12), '2026-012');
  // die nächste freie: nach der höchsten, nicht nach der Anzahl
  assert.equal(naechsteReNummer('', 2027, []), '2027-001');
  assert.equal(naechsteReNummer('', 2027, ['2027-001', '2027-003']), '2027-004');
  assert.equal(naechsteReNummer('HR{jahr2}/{lfd}', 2027, ['HR27/9', 'HR27/10', 'von Hand']), 'HR27/11');
  assert.equal(naechsteReNummer('{lfd:02}.{jahr}', 2027, ['07.2027']), '08.2027');
  assert.equal(naechsteReNummer('', 2027, ['alt 1', 'alt 2']), '2027-003');
  assert.equal(naechsteReNummer('Rechnung {jahr}', 2027, ['Rechnung 2027']), 'Rechnung 2027');
});

test('Alles offen: Angebot nachfassen, Bindefrist, Vertrag fehlt, Honorarrechnung überfällig', async () => {
  const { allesOffen } = await import('../src/module/post/offen');
  const heute = '2026-12-03';
  const leer = { ich: { id: 'ich', email: '' }, heute, aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], nachrichten: [], name: (o: string, id: string) => `${o}:${id}` };
  const L = allesOffen({ ...leer, verzug: [], honorar: [
    { id: 'a1', werte: { name: 'EFH', projekt: 'p', status: 'angebot', angebot_gesendet: '2026-11-20', angebot_nachfassen: '2026-12-01', angebot_bindefrist: '2026-12-31' } },
    { id: 'a2', werte: { name: 'Anbau', projekt: 'p', status: 'beauftragt', auftrag_datum: '2026-11-02' } },
    { id: 'a3', werte: { name: 'Umbau', projekt: 'p', status: 'angebot', angebot_nachfassen: '2026-12-01', nachfassen_erledigt: true } }],
    honorarRechnungen: [{ z: { id: 'r1', werte: { status: 'gestellt', datum: '2026-11-10', titel: '1. Abschlagsrechnung', nr: '2026-001', projekt: 'p' } }, ziel: 14 },
      { z: { id: 'r2', werte: { status: 'gestellt', datum: '2026-11-25', titel: '2. Abschlagsrechnung', projekt: 'p' } }, ziel: 14 }] });
  const k = L.filter((x) => x.art === 'honorar').map((x) => `${x.key} ${x.faellig}`);
  assert.deepEqual(k, ['hn:a1 2026-12-01', 'hb:a1 2026-12-31', 'hv:a2 ', 'hr:r1 2026-11-24']);
  assert.match(L.find((x) => x.key === 'hr:r1')!.titel, /überfällig: 1\. Abschlagsrechnung 2026-001/);
  assert.deepEqual(L.find((x) => x.key === 'hn:a1')!.haken, { objekt: 'honorar_auftrag', id: 'a1', werte: { nachfassen_erledigt: true } });
});

test('Fachplaner: weiterberechnet nur über uns, freigegeben/bezahlt und mit Haken – durchgereicht oder mit Zuschlag, kumuliert', async () => {
  const { fremdZeilen, weiterberechnen } = await import('../src/module/honorar/rechnen');
  const F = [{ id: 'f1', leistung: 'Tragwerksplanung', firma: 'Statik Muster', beauftragt: 'buero', weiter: 'zuschlag', zuschlag_p: 10, auftrag_netto: 5000 },
    { id: 'f2', leistung: 'Vermessung', firma: '', beauftragt: 'bauherr', weiter: 'durch', zuschlag_p: 0, auftrag_netto: null }];
  const R = [{ id: 'r1', fremd: 'f1', nr: 'T-1', datum: '2026-11-02', netto: 1000, status: 'bezahlt', weiter: true, re: 'h1' },
    { id: 'r2', fremd: 'f1', nr: 'T-2', datum: '2026-12-01', netto: 500, status: 'freigegeben', weiter: true, re: '' },
    { id: 'r3', fremd: 'f1', nr: 'T-3', datum: '2026-12-02', netto: 700, status: 'geprueft', weiter: true, re: '' },
    { id: 'r4', fremd: 'f2', nr: 'V-1', datum: '2026-12-01', netto: 900, status: 'bezahlt', weiter: true, re: '' }];
  assert.deepEqual(weiterberechnen(F[0]!, R[0]!), { netto: 1000, zuschlag: 100 });
  assert.deepEqual(weiterberechnen(F[1]!, R[3]!), { netto: 0, zuschlag: 0 }, 'vom Bauherrn direkt: nie');
  const z = fremdZeilen(F, R, new Set(['h1']));
  assert.deepEqual(z.map((x) => [x.id, x.betrag, x.neu]), [['r1', 1100, false], ['r2', 550, true]]);
  assert.equal(z[0]!.text, 'Tragwerksplanung, Statik Muster – Rechnung T-1 vom 02.11.2026 (+ 10 % Zuschlag)');
  assert.deepEqual(fremdZeilen(F, R, new Set()).map((x) => x.id), ['r2'], 'in einer späteren Rechnung weiterberechnet: hier nicht');
});

test('Register: jede Ansicht je Modul nur einmal (sonst ist die zweite nicht erreichbar)', async () => {
  const { Modulregister } = await import('../src/kern/modul');
  const { honorar } = await import('../src/module/honorar/beipackzettel');
  assert.throws(() => new Modulregister([{ ...honorar, objekte: [], ausdrucke: [], ansichten: [{ id: 'x', titel: 'A' }, { id: 'x', titel: 'B' }] }]), /Ansicht doppelt: honorar\.x/);
});

test('Akquise: nächste freie Projektnummer, Anschrift teilen, Wiedervorlage in „Alles offen“', async () => {
  const { naechsteNummer, adresseTeilen } = await import('../src/module/akquise/beipackzettel');
  const { allesOffen } = await import('../src/module/post/offen');
  assert.equal(naechsteNummer(['A562 Neubau', 'A099', 'B12', 'M-001']), 'A563');
  assert.equal(naechsteNummer(['A0099']), 'A0100');
  assert.equal(naechsteNummer([]), '');
  assert.deepEqual(adresseTeilen('Musterweg 1, 45127 Essen'), { strasse: 'Musterweg 1', plz: '45127', ort: 'Essen' });
  assert.deepEqual(adresseTeilen('Essen'), { strasse: '', plz: '', ort: 'Essen' });
  const L = allesOffen({ ich: { id: 'ich', email: '' }, heute: '2026-12-03', aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], nachrichten: [], verzug: [], name: (o: string, id: string) => `${o}:${id}`,
    akquisen: [{ id: 'k1', werte: { name: 'EFH Müller', wiedervorlage: '2026-12-02', stand: 'angebot' } }, { id: 'k2', werte: { name: 'Anbau', wiedervorlage: '2026-12-01', stand: 'absage' } }] });
  assert.deepEqual(L.filter((x) => x.art === 'akquise').map((x) => x.key), ['ak:k1']);
});

test('Personal: Fristen erinnern so viele Tage vorher, wie an der Frist steht; erledigte nicht', async () => {
  const { allesOffen } = await import('../src/module/post/offen');
  const L = allesOffen({ ich: { id: 'ich', email: '' }, heute: '2026-12-03', aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], nachrichten: [], verzug: [], name: (_o: string, id: string) => (id === 'u1' ? 'Anna' : id), personalFristen: [
    { id: 'f1', werte: { benutzer: 'u1', titel: 'Ersthelferin', bis: '2026-12-20', vorab: 30, intervall: 24, erledigt: false } },
    { id: 'f2', werte: { benutzer: 'u1', titel: 'Unterweisung', bis: '2027-03-01', vorab: 30, erledigt: false } },
    { id: 'f3', werte: { benutzer: 'u1', titel: 'Vorsorge', bis: '2026-12-05', vorab: 30, erledigt: true } }] });
  const p = L.filter((x) => x.art === 'personal');
  assert.deepEqual(p.map((x) => x.key), ['pf:f1']);
  assert.equal(p[0]?.titel, 'Ersthelferin: Anna'); assert.equal(p[0]?.text, 'alle 24 Monate');
});

test('Personal: Akte nach 3 Jahren löschen (abhaken vermerkt es); Urlaub: offene Anträge für wer entscheidet, eigene eine Woche nach der Entscheidung', async () => {
  const { allesOffen } = await import('../src/module/post/offen');
  const L = allesOffen({ ich: { id: 'ich', email: '' }, heute: '2026-12-03', aufgaben: [], eintraege: [], berichte: {}, vorgaenge: [], nachrichten: [], verzug: [], name: (_o: string, id: string) => (id === 'u1' ? 'Anna' : id),
    personen: [{ id: 'p1', werte: { benutzer: 'u1', austritt: '2023-11-30' } }, { id: 'p2', werte: { benutzer: 'u2', austritt: '2024-01-10' } }, { id: 'p3', werte: { benutzer: 'u3', austritt: '2022-05-01', akte_geloescht: '2025-06-01' } }],
    urlaubOffen: [{ id: 'a1', name: 'Ben', von: '2026-12-21', bis: '2026-12-23', art: 'urlaub', tage: 3, vertretung: 'Anna', rueckzug: false }],
    eigeneAntraege: [{ id: 'e1', werte: { von: '2026-12-10', bis: '2026-12-11', status: 'genehmigt', entschieden: '2026-12-01 09:00', entschieden_von: 'Chefin' } },
      { id: 'e2', werte: { von: '2026-11-10', bis: '2026-11-11', status: 'genehmigt', entschieden: '2026-11-01 09:00' } }] });
  const p = L.filter((x) => x.key.startsWith('pa:'));
  assert.deepEqual(p.map((x) => x.key), ['pa:p1']); assert.equal(p[0]?.titel, 'Personalakte löschen: Anna'); assert.deepEqual(p[0]?.haken?.werte, { akte_geloescht: '2026-12-03' });
  assert.deepEqual(L.filter((x) => x.art === 'urlaub').map((x) => x.key), ['ua:a1', 'ue:e1']);
  assert.match(L.find((x) => x.key === 'ua:a1')!.text, /3 Arbeitstage · Vertretung Anna/);
});

test('Honorarangebot (wie bisher): Stundensatz des Büros, wenn der Auftrag keinen hat; Nebenkosten nach Aufwand mit ihrer Summe', async () => {
  const { DRUCKQUELLEN } = await import('../src/module/honorar/druck');
  const { HONORAR_EINSTELLUNG_ID } = await import('../src/module/honorar/beipackzettel');
  const text = (t: { zeilen: { zellen: string[] }[] }[]) => t.flatMap((x) => x.zeilen.map((z) => z.zellen.join(' | '))).join('\n');
  const hole = (nk: number[]) => (o: string, _f: string, w: string) => (o === 'honorar_einstellung' && w === HONORAR_EINSTELLUNG_ID ? [{ id: w, werte: { satz: 85 } }]
    : o === 'honorar_nk' ? nk.map((b, i) => ({ id: `n${i}`, werte: { betrag: b } })) : []);
  const q = DRUCKQUELLEN['honorar.angebot']!;
  let t = text(q.tabellen(hole([]) as never, { id: 'a', werte: { art: 'stunden', einheit: 15, nk_art: 'aufwand' } }) as never);
  assert.match(t, /Stundensatz 85,00 € · Abrechnung je angefangene 15 Minuten/);
  assert.match(t, /Nebenkosten nach Aufwand \(§ 14 HOAI\) \| nach Nachweis/);
  t = text(q.tabellen(hole([120, 30]) as never, { id: 'a', werte: { art: 'stunden', satz_h: 95, nk_art: 'aufwand' } }) as never);
  assert.match(t, /Stundensatz 95,00 €/, 'der Satz des Auftrags geht vor');
  assert.match(t, /Nebenkosten nach Aufwand \(§ 14 HOAI\) \| 150,00 €/);
});

test('honorarKurz: kurzer Hinweis je Stufe wie bisher', async () => {
  const { honorarKurz } = await import('../src/module/honorar/rechnen');
  assert.deepEqual(honorarKurz({ status: 'anfrage', anfrage_datum: '2026-12-08' }, '2026-12-17', 0), { kurz: '9 T.', lang: 'Anfrage seit 9 Tagen' });
  assert.equal(honorarKurz({ status: 'angebot' }, '2026-12-17', 2).kurz, 'v2');
  assert.equal(honorarKurz({ status: 'angebot', angebot_gesendet: '2026-12-01' }, '2026-12-17', 0).kurz, 'ges.');
  assert.match(honorarKurz({ status: 'angebot', angebot_bindefrist: '2026-12-10' }, '2026-12-17', 0).lang, /Bindefrist abgelaufen/);
  assert.equal(honorarKurz({ status: 'beauftragt' }, '2026-12-17', 0).kurz, 'o. Vertrag');
  assert.equal(honorarKurz({ status: 'vertrag', vertrag_bh: true }, '2026-12-17', 0).lang, 'Unterschrift fehlt: Büro');
  assert.equal(honorarKurz({ status: 'vertrag', vertrag_bh: true, vertrag_buero: true }, '2026-12-17', 0).kurz, '');
});

test('kostenQuelle: anrechenbare Kosten folgen der Kostenermittlung, bis eigener Wert oder Rechnung gestellt', async () => {
  const { kostenQuelle } = await import('../src/module/honorar/rechnen');
  assert.equal(kostenQuelle(null, undefined, false), 'kosten');       // neu: folgt
  assert.equal(kostenQuelle(480000, 'kosten', false), 'kosten');      // übernommen: folgt weiter
  assert.equal(kostenQuelle(500000, undefined, false), 'eigen');      // von Hand
  assert.equal(kostenQuelle(480000, 'kosten', true), 'fest');         // Rechnung gestellt
});

test('Rechnung wie A494 A10 (17.12.2026, nur die Zahlen): Tafel mit Nachbarn, zusätzliche Arbeiten mit Nebenkosten, Zahlungen statt Rechnungen abgezogen', async () => {
  const { tafelNachbarn, gezahlt } = await import('../src/module/honorar/rechnen');
  assert.deepEqual(tafelNachbarn(241380, 3), [
    { kosten: 200000, art: 'tafel', basis: 27863, mitte: 31307, oben: 34751 },
    { kosten: 241380, art: 'wert', basis: 32877.43, mitte: 36941.09, oben: 41004.76 },
    { kosten: 300000, art: 'tafel', basis: 39981, mitte: 44922.5, oben: 49864 }]);
  assert.deepEqual(tafelNachbarn(200000, 3)!.map((z) => z.art), ['tafel'], 'auf dem Tafelwert: nur die eine Zeile');
  const lph = { lph1: { an: true, p: 2, erbracht: 100 }, lph2: { an: true, p: 7, erbracht: 50 }, lph3: { an: true, p: 7.5, erbracht: 100 }, lph4: { an: false, p: 3, erbracht: 0 },
    lph5: { an: true, p: 20, erbracht: 100 }, lph6: { an: true, p: 5, erbracht: 100 }, lph7: { an: true, p: 4, erbracht: 80 }, lph8: { an: true, p: 32, erbracht: 85 }, lph9: { an: false, p: 2, erbracht: 0 } };
  const a = auftragAus({ art: 'hoai', kosten: 241380, zone: 3, satz: 50, umbau: 22.5, nk_art: 'pauschal', nk_p: 5, lph: JSON.stringify(lph) }), k = rechne(a);
  assert.equal(k.grund, 36941.09);
  const zusatz = [{ text: 'Laborkosten', menge: 1, einheit: '', ep: 370.11, ohne: false, betrag: 370.11 }, { text: 'Inhaber:in', menge: 1, einheit: 'Std.', ep: 120, ohne: false, betrag: 120 },
    { text: 'Mitarbeiter:in', menge: 0, einheit: 'Std.', ep: 80, ohne: false, betrag: 0 }, { text: 'Rissmarken', menge: 1, einheit: '', ep: 0, ohne: true, betrag: 0 }];
  const z = (nr: string, brutto: number | null, storniert = false) => { const g = brutto ? gezahlt({ bezahlt: brutto }) : null; return { nr, art: 'abschlag', datum: '2026-01-01', betrag: nr === 'A6' ? 0 : 9999, zahlung: g?.netto ?? null, zahlungBrutto: g?.brutto ?? null, ...(storniert ? { storniert } : {}) }; };
  const frueher = [z('A1', 3109.89), z('A2', 4240.76), z('A3', 10290.9), z('A4', 6549.45), z('A5', 4240.76), z('A6', null), z('A7', null, true), z('A8', null, true), z('A9', 3958.04)];
  const r = abrechnung(a, k, frueher, 0, [], zusatz);
  // die Vorlage (Tabellenkalkulation) rechnet „erbracht“ vom ungerundeten Phasenhonorar – hier vom gedruckten (LPh 7: 1.477,64 × 80 % = 1.182,11), je Zeile nachrechenbar
  assert.deepEqual([r.lph, r.umbau, r.zusatzSumme, r.zwischen, r.nk, r.kum], [25267.7, 5685.23, 490.11, 31443.04, 1572.15, 33015.19]);
  assert.deepEqual([r.bisher, r.betrag, r.mwst], [27218.31, 5796.88, 1101.41], 'Zahlungen netto abgezogen; A7/A8 storniert zählen nicht');
  assert.equal(abrechnung(a, k, [z('A6', null), { ...z('B', null), betrag: 500 }]).bisher, 500, 'noch offen: die Rechnung selbst – nichts doppelt gefordert');
  assert.deepEqual(gezahlt({ status: 'bezahlt', brutto: 119 }), { netto: 100, brutto: 119 }, 'bezahlt ohne Betrag: die ganze Rechnung');
  assert.equal(abrechnung(a, k, [{ nr: 'alt', art: 'abschlag', datum: '2026-01-01', betrag: 1000 }]).bisher, 1000, 'Stände von vorher: die Rechnung selbst');
});

test('Ausdruck der Rechnung (17.12.2026): Tafel um die Kosten, Kostengrundlage, zusätzliche Arbeiten, Zahlbetrag netto · MwSt · brutto mit Zahlungsziel', async () => {
  const { DRUCKQUELLEN } = await import('../src/module/honorar/druck');
  const a = auftragAus({ art: 'hoai', kosten: 241380, zone: 3, satz: 50, nk_art: 'pauschal', nk_p: 5, lph: JSON.stringify({ lph1: { an: true, p: 2, erbracht: 100 } }) }), k = rechne(a);
  const zusatz = [{ text: 'Laborkosten', menge: 1, einheit: '', ep: 370.11, ohne: false, betrag: 370.11 }, { text: 'Rissmarken', menge: 1, einheit: '', ep: 0, ohne: true, betrag: 0 }];
  const frueher = [{ nr: 'R1', art: 'abschlag', datum: '2026-10-01', betrag: 500, zahlung: 400, zahlungBrutto: 476 }, { nr: 'R2', art: 'abschlag', datum: '2026-10-15', betrag: 0, storniert: true }];
  const s = { ...abrechnung(a, k, frueher, 0, [], zusatz), art: 'hoai', kosten: 241380, zone: 3, satz: 50, grund: k.grund, summeLph: k.summeLph, nk_art: 'pauschal', nk_p: 5, umbau_p: 0, mwst_p: 19, kosten_info: 'Kostenschätzung KG 300 + 400', ziel: 7 };
  const e = { id: 'r', werte: { stand: JSON.stringify(s), datum: '2026-11-17', auftrag: 'au' } };
  const text = (t: { zeilen: { zellen: string[] }[]; titel?: string }[]) => t.map((x) => `${x.titel ?? ''}: ${x.zeilen.map((z) => z.zellen.join(' | ')).join(' / ')}`).join('\n');
  const er = text(DRUCKQUELLEN['honorar.erlaeuterung']!.tabellen!(() => [], e as never, {} as never) as never);
  assert.match(er, /Kostengrundlage \| Kostenschätzung KG 300 \+ 400/);
  assert.match(er, /Honorartafel § 35 HOAI, Honorarzone III: 200\.000,00 € \| Tafelwert \| 27\.863,00 € \| 31\.307,00 € \| 34\.751,00 € \/ 241\.380,00 € \| interpoliert \| 32\.877,43 € \| 36\.941,09 €/);
  assert.match(er, /Zusätzliche Arbeiten: Laborkosten \| 1,00 \| 370,11 € \| 370,11 € \/ Rissmarken \|  \|  \| ohne Berechnung/);
  const be = text(DRUCKQUELLEN['honorar.betrag']!.tabellen!(() => [], e as never, {} as never) as never);
  assert.match(be, /Rechnungsbetrag \| [\d.]+,\d\d € \| [\d.]+,\d\d € \| [\d.]+,\d\d € \/ abzüglich: .* \/ Zahlung auf Abschlagsrechnung R1 \| -400,00 € \| -76,00 € \| -476,00 € \/ Storniert: Abschlagsrechnung R2 .* \/ Zahlbetrag/);
  assert.match(be, /innerhalb von 7 Tagen/);
});

test('abgerechnet und offen: eine zum Teil bezahlte Rechnung zählt nicht doppelt', () => {
  // 1.000 netto gestellt, 476 brutto gezahlt; die nächste Rechnung steht für 2.500 und zieht nur die Zahlung ab
  const eins = { betrag: 1000, kum: 1000, status: 'gestellt', bezahlt: 476, brutto: 1190 };
  assert.deepEqual(abrechnungsstand([]), { netto: 0, gezahlt: 0, offen: 0 });
  assert.deepEqual(abrechnungsstand([eins]), { netto: 1000, gezahlt: 476, offen: 714 });
  assert.deepEqual(abrechnungsstand([eins, { betrag: 2100, kum: 2500, status: 'gestellt', brutto: 2499 }]), { netto: 2500, gezahlt: 476, offen: 2499 });
  assert.deepEqual(abrechnungsstand([eins, { betrag: 2100, kum: 2500, status: 'bezahlt', brutto: 2499 }]), { netto: 2500, gezahlt: 2975, offen: 0 });
  // als bezahlt vermerkt mit etwas weniger: der Rest gilt als erledigt; ohne festgehaltene Leistung zählen die Beträge
  assert.equal(abrechnungsstand([{ betrag: 1000, kum: 1000, status: 'bezahlt', bezahlt: 1180, brutto: 1190 }]).offen, 0);
  assert.deepEqual(abrechnungsstand([{ betrag: 100, kum: null, status: 'bezahlt', brutto: 119 }, { betrag: 50, kum: null, status: 'gestellt', brutto: 59.5 }]), { netto: 150, gezahlt: 119, offen: 59.5 });
});
