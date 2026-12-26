// Zensus 2022 im Gitter: wo eine Koordinate liegt, wie der Auszug am Projekt gelesen wird, und was daraus für ein Haus folgt (26.12.2026).
// Die Zahlen der Zellen hier sind erfunden.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Werte } from '../src/kern/modell';
import { umgebungFuer, umgebungLesen, umgebungText, zaehlungenLesen, zensusZelle } from '../src/kern/zensus';
import { MINDESTENS, energieDerUmgebung, haeufigkeitenAus, mitUmgebung, vorwissenHeizung, vorwissenNachbarn } from '../src/module/gebaeudewissen/haeufigkeiten';

const HK = haeufigkeitenAus((JSON.parse(readFileSync(new URL('./daten/baualtersklassen.json', import.meta.url), 'utf8')) as { eintraege: { werte: Werte }[] }).eintraege.map((e) => e.werte));
// ganz Deutschland, wie der Zensus zählt (gerundet): 66,7 % der Ein- und Zweifamilienhäuser stehen frei, 16,7 % sind Doppelhaushälften, 16,6 % Reihenhäuser
const LAND = '000:667 010:167 020:166';
const mit = (z: string) => mitUmgebung(HK, umgebungText('N3148E4111', 'Musterweg 1, 45133 Essen', z, LAND));
const gewicht = (l: { wert: unknown; gewicht?: number }[], w: string) => l.find((x) => x.wert === w)?.gewicht ?? 0;

test('Gitterzelle zu einer Koordinate: flächentreue Projektion des INSPIRE-Gitters (EPSG:3035)', () => {
  // der Mittelpunkt der Projektion und das Rechenbeispiel der EPSG-Anleitung (50° N, 5° O → Ost 3 962 799,45 · Nord 2 999 718,85)
  assert.equal(zensusZelle(52, 10), 'N3210E4321');
  assert.equal(zensusZelle(50, 5), 'N2999E3962');
  assert.equal(zensusZelle(51.4068778, 6.9908713), 'N3148E4111');
});

test('Der Auszug am Projekt: Zelle, wofür er geholt wurde, die Zählungen – und für ganz Deutschland die Bauweise der Ein- und Zweifamilienhäuser', () => {
  const u = umgebungLesen(umgebungText('N1E2', 'A', '260:11 267:9 xx:3 269:5', '000:5 030:6 010:2 050:4 060:99'))!;
  assert.deepEqual([u.zelle, u.fuer, u.de], ['N1E2', 'A', { frei: 11, doppel: 2, reihe: 4 }]);
  assert.deepEqual(zaehlungenLesen(u.z), [{ baujahr: 2, typ: 6, energie: 0, n: 11 }, { baujahr: 2, typ: 6, energie: 7, n: 9 }], 'was nicht nach einer Zählung aussieht, zählt nicht');
  assert.equal(umgebungLesen(''), null); assert.equal(umgebungLesen('kein JSON'), null); assert.equal(umgebungLesen(null), null);
  // wofür: der gespeicherte Standort geht vor der Anschrift; ohne Straße oder Ort gibt es keinen Auszug
  assert.equal(umgebungFuer({ strasse: ' Musterweg 1 ', plz: '45133', ort: 'Essen' }), 'Musterweg 1, 45133 Essen');
  assert.equal(umgebungFuer({ strasse: 'Musterweg 1', ort: 'Essen', lat: 51.4, lon: 7 }), '51.4,7');
  assert.equal(umgebungFuer({ ort: 'Essen' }), ''); assert.equal(umgebungFuer({ strasse: 'Musterweg 1', lat: null, lon: null }), '');
  assert.equal(mitUmgebung(HK, ''), HK, 'ohne Auszug bleiben die Häufigkeiten, wie sie sind');
});

test('Heizung aus der Umgebung: Der Zensus sagt den Energieträger – so fein gezählt wie möglich –, das IWU verteilt ihn auf die Wärmeerzeuger', () => {
  const ohne = vorwissenHeizung(HK, 'H', 1955, 'nord', 'mfh');
  // 100 Mehrfamilienhäuser der 1950er: 60 mit Fernwärme, 40 mit Gas – dazu andere Häuser, die nicht mitzählen
  const fein = vorwissenHeizung(mit('267:35 277:25 260:40 201:500 361:500'), 'H', 1955, 'nord', 'mfh');
  assert.ok(Math.abs(fein.reduce((s, x) => s + x.gewicht!, 0) - 1) < 1e-9);
  assert.ok(Math.abs(gewicht(fein, 'fernwaerme') - 0.6) < 1e-9 && gewicht(fein, 'oelkessel') === 0);
  // Gas: Kessel, Etagenheizung und Flüssiggas teilen sich die 40 % so, wie die Erhebung sie untereinander gewichtet
  const gas = ['gaskessel', 'etagenheizung', 'fluessiggas'], summe = (l: typeof ohne) => gas.reduce((s, w) => s + gewicht(l, w), 0);
  assert.ok(Math.abs(summe(fein) - 0.4) < 1e-9);
  assert.ok(Math.abs(gewicht(fein, 'etagenheizung') / gewicht(fein, 'gaskessel') - gewicht(ohne, 'etagenheizung') / gewicht(ohne, 'gaskessel')) < 1e-9);
  assert.match(fein[0]!.quelle, /^Zensus 2022, Gitterzelle N 3148, E 4111: Energieträger der Heizung von 100 Mehrfamilienhäusern der Baujahre 1950 bis 1959 \(Stand Mai 2022\) – auf die Wärmeerzeuger verteilt nach IWU.*eigene Rechnung/);
  assert.equal(fein[0]!.stufe, 'C');
  // die Quelle steht am Beleg – der fasst 300 Zeichen, auch bei der längsten Zelle und Zahl
  assert.ok(vorwissenHeizung(mitUmgebung(HK, umgebungText('N3148E4111', 'x', '000:1234567', LAND)), 'H', 1900, 'nord', 'efh')[0]!.quelle.length <= 300);
  // zu wenige dieser Bauzeit: dann alle Mehrfamilienhäuser der Zelle; zu wenige Mehrfamilienhäuser: alle Wohngebäude; zu wenige Häuser: wie ohne Umgebung
  assert.equal(MINDESTENS, 30);
  const art = vorwissenHeizung(mit('267:29 360:71 201:500'), 'H', 1955, 'nord', 'mfh');
  assert.ok(Math.abs(gewicht(art, 'fernwaerme') - 0.29) < 1e-9); assert.match(art[0]!.quelle, /von 100 Mehrfamilienhäusern \(Stand/);
  const zelle = vorwissenHeizung(mit('267:29 001:71'), 'H', 1955, 'nord', 'mfh');
  assert.ok(Math.abs(gewicht(zelle, 'fernwaerme') - 0.29) < 1e-9 && Math.abs(gewicht(zelle, 'oelkessel') - 0.71) < 1e-9); assert.match(zelle[0]!.quelle, /von 100 Wohngebäuden \(Stand/);
  assert.deepEqual(vorwissenHeizung(mit('267:20 001:9'), 'H', 1955, 'nord', 'mfh'), ohne);
  assert.deepEqual(vorwissenHeizung(mit(''), 'H', 1955, 'nord', 'mfh'), ohne, 'eine Zelle, die nichts zählt');
  // Öfen heizen mit Holz oder Kohle; Wärmepumpen stehen unter „Solar-/Geothermie, Wärmepumpen“
  const bunt = vorwissenHeizung(mit('266:30 264:30 265:40'), 'H', 1955, 'nord', 'mfh');
  assert.ok(Math.abs(gewicht(bunt, 'oefen') - 0.3) < 1e-9 && Math.abs(gewicht(bunt, 'waermepumpe') - 0.3) < 1e-9 && Math.abs(gewicht(bunt, 'stromheizung') - 0.4) < 1e-9);
  // für die Anzeige: womit die Umgebung heizt, der häufigste Energieträger zuerst
  assert.deepEqual(energieDerUmgebung(mit('267:35 277:25 260:40'), 1955, 'mfh'), { wovon: '100 Mehrfamilienhäusern der Baujahre 1950 bis 1959', fundstelle: 'Gitterzelle N 3148, E 4111', anteile: [['Fernwärme', 60], ['Gas', 40]] });
  assert.equal(energieDerUmgebung(HK, 1955, 'mfh'), null);
});

test('Nachbarhäuser aus der Umgebung: freistehend, Doppelhaus, Reihenhaus bei Ein- und Zweifamilienhäusern – Reihenhäuser auf End- und Mittelhäuser verteilt', () => {
  const ohne = vorwissenNachbarn(HK, 'H', 'efh', 1955);
  // 100 Ein- und Zweifamilienhäuser der 1950er: 50 freistehend, 20 Doppelhaushälften, 30 Reihenhäuser (dazu Mehrfamilienhäuser, die nicht zählen)
  const h = mit('200:30 230:20 210:15 240:5 220:30 260:400'), l = vorwissenNachbarn(h, 'H', 'efh', 1955);
  assert.ok(Math.abs(l.reduce((s, x) => s + x.gewicht!, 0) - 1) < 1e-9 && Math.abs(gewicht(l, 'frei') - 0.5) < 1e-9);
  // am Ende einer Reihe: bundesweit haben 25,57 % genau ein Nachbarhaus (IWU), 16,7 % sind Doppelhaushälften (Zensus) – bleiben 8,87 % Reihenendhäuser neben 9,43 % Mittelhäusern
  const amEnde = (25.57 - 16.7) / (25.57 - 16.7 + 9.43);
  assert.ok(Math.abs(gewicht(l, 'eins') - (0.2 + 0.3 * amEnde)) < 1e-6 && Math.abs(gewicht(l, 'zwei') - 0.3 * (1 - amEnde)) < 1e-6);
  assert.match(l[0]!.quelle, /^Zensus 2022, Gitterzelle N 3148, E 4111: Bauweise von 100 Ein- und Zweifamilienhäusern der Baujahre 1950 bis 1959 .*Reihenhäuser auf End- und Mittelhäuser verteilt nach IWU.*\(Tabelle 13\), eigene Rechnung$/);
  // ohne Baujahr und bei zu wenigen dieser Bauzeit: alle Ein- und Zweifamilienhäuser der Zelle; die übrigen Wohngebäude sagen dazu nichts
  assert.match(vorwissenNachbarn(h, 'H', 'efh')[0]!.quelle, /von 100 Ein- und Zweifamilienhäusern \(Stand/);
  assert.deepEqual(vorwissenNachbarn(mit('200:29 260:400'), 'H', 'efh', 1955), ohne);
  // zu Mehrfamilienhäusern zählt der Zensus keine Bauweise – dort bleibt die Erhebung
  assert.deepEqual(vorwissenNachbarn(h, 'H', 'mfh', 1955), vorwissenNachbarn(HK, 'H', 'mfh', 1955));
});
