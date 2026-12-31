import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GENERATOR, ohneQuelle } from '../src/module/gebaeudewissen/gefuehrt';
import type { Werte } from '../src/kern/modell';
import { aussagenAusZeilen, belegeAusZeilen, BIBLIOTHEK, ERBT_VON, geltung, offene, sonstText, traegerVon, wennText, ZUSTAENDE, type Aussage, type BelegDaten, type Zustand } from '../src/module/gebaeudewissen/aussagen';
import { ZUSTANDSWAHL } from '../src/module/gebaeudemodell/wissenmodell';
import { BAUALTER, bauzeit, beheizung, haeufigkeitenAus, vorwissenAussenwand, vorwissenKellerdecke, vorwissenDach, vorwissenDrempel, vorwissenFenster, vorwissenAnlagen, vorwissenHeizung, vorwissenObersteDecke } from '../src/module/gebaeudewissen/haeufigkeiten';
import { Netz } from '../src/module/gebaeudewissen/netz';
import { auswerten, getroffen, prueffaelle, type Prueffall } from '../src/module/gebaeudewissen/pruefung';
import { alsOffen, band, loese, rueckfragen, varianten, varianz, type OffeneEigenschaft } from '../src/module/gebaeudewissen/varianten';
import { preisstreuungAus, spanneAmMarkt } from '../src/module/gebaeudewissen/preisstreuung';
import { gegenproben, vergleichswerteAus } from '../src/module/gebaeudewissen/vergleichswerte';
import streuung from './daten/preisstreuung.json' with { type: 'json' };
import studien from './daten/vergleichswerte-1.json' with { type: 'json' };
import { dach } from '../src/module/gebaeudewissen/dach';
import { durchstich, KERNDAEMMUNG, merker, ortElement, type Durchstich, type Element, type Katalog, type Preis } from '../src/module/gebaeudewissen/wand';
import { bestandLesen, vorwissenBestand, wandUrsprung } from '../src/module/gebaeudewissen/bestand';
import { BAUSTOFF, waermeleitstufe } from '../src/module/gebaeudewissen/stoffe';
import { ausVorlage, vorlageLesen, type VorlageDaten } from '../src/module/gebaeudemodell/baukasten';
import type { Befunde, Verdachtsregel } from '../src/module/gebaeudewissen/schadstoffe';
import { rueckbauAus } from '../src/module/gebaeudewissen/vergleich';
import { sollAus, type Soll } from '../src/module/gebaeudewissen/generator';
import { DAEMMSTOFF, fassadenvorlagen, fassadenwahl, passendeDicke } from '../src/module/gebaeudewissen/fassadenstoff';
import { BANK_SCHMAL, GERUEST, VORLAGE_WDVS, annahmeWerte, annahmenAus, eigeneZeilen, gespeichertes, hausAus, katalogAus, positionsnummern, type Haus, type KatPos } from '../src/module/gebaeudewissen/haus';
import { ANLAGEN, istAnlage } from '../src/module/gebaeudewissen/technik';
import { KALKZEMENT, RECHENWERTE, fensterReich, reich, stoff, untenReich, vorlageDaemmungAb, vorlagenAnlagen, vorlageFenster, vorlageFensterausbau, vorlageKeller, vorlageRueckbau, vorlageSchraege, vorlagenHeizung, vorlageWdvs } from './wissendaten';
import haeufig from './daten/baualtersklassen.json' with { type: 'json' };

/** Die Häufigkeiten aus dem Katalog „Baualtersklassen“ – dieselbe Datei wie im Katalog-Kanal. */
const MARKT = preisstreuungAus(streuung.eintraege.map((e) => e.werte as unknown as Werte))!;
const HK = haeufigkeitenAus(haeufig.eintraege.map((e) => e.werte as Werte));

/** Der Rechenkern rechnet nur mit den Aussagen, die er bekommt. Was in der Bauzeit üblich war (Katalog „Bestandsaufbauten“), steht im
 *  Programm als gespeicherte Annahme am Gebäude; in diesen Tests des Rechenkerns kommt es als Aussage an der Hülle dazu. */
const rechne: typeof durchstich = (elemente, aussagen, k, ...mehr) => {
  const huelle = elemente.find((e) => e.art === 'huelle'), waende = elemente.some((e) => e.art === 'aussenwand' || e.art === 'dachwand');
  return durchstich(elemente, huelle && waende ? [...aussagen, ...vorwissenBestand(huelle.id, k.bestand.wand)] : aussagen, k, ...mehr);
};
/** Wie der Server: Die Annahmen, die für das Gebäude gerade folgen und noch nicht dastehen, kommen als Zeilen mit dem Beleg ihrer Bibliothek dazu. */
function annahmenSpeichern(g: Werte, huelle: string, zeilen: { id: string; werte: Werte }[], belege: Map<string, BelegDaten>, bestandWand: Parameters<typeof annahmenAus>[3]): number {
  let neu = 0;
  for (const gr of annahmenAus(g, huelle, eigeneZeilen(zeilen, belege), bestandWand, HK)) {
    if (belege.has(gr.kennung)) continue;
    belege.set(gr.kennung, { stufe: gr.stufe, quelle: gr.quelle, kennung: gr.kennung });
    for (const x of gr.aussagen) zeilen.push({ id: `${gr.kennung}#${neu++}`, werte: annahmeWerte(huelle, x, gr.kennung) });
  }
  return neu;
}
const a = (id: string, element: string, eigenschaft: string, wert: string | number, stufe: 'A' | 'B' | 'C' | 'D', mehr: Partial<Aussage> = {}): Aussage =>
  ({ id, element, eigenschaft, wert, stufe, quelle: 'Test', zustand: 'bestand', ...mehr });

test('Aussagen: A vor B vor C vor D; die überholte Annahme bleibt stehen; KI zählt ungeprüft eine Stufe schwächer', () => {
  const alle = [a('1', 'w', 'dicke_cm', 30, 'C'), a('2', 'w', 'dicke_cm', 36.5, 'A', { quelle: 'Aufmaß' })];
  const g = geltung(alle, 'w', 'dicke_cm', 'bestand');
  assert.equal(g.gilt!.wert, 36.5); assert.equal(g.ueberholt.length, 1); assert.equal(g.offen, null);
  // Plan sagt 30, KI liest aus der Baubeschreibung 36,5 (Stufe B, ungeprüft → wie C): der Plan gilt; bestätigt gilt die jüngere, mit Widerspruch
  const ki = [a('1', 'w', 'dicke_cm', 30, 'B'), a('2', 'w', 'dicke_cm', 36.5, 'B', { vonKi: true })];
  assert.equal(geltung(ki, 'w', 'dicke_cm', 'bestand').gilt!.wert, 30);
  ki[1]!.bestaetigt = true;
  const w = geltung(ki, 'w', 'dicke_cm', 'bestand');
  assert.equal(w.gilt!.wert, 36.5); assert.equal(w.widerspruch.length, 2);
  // Das Ziel erbt den Bestand, solange nichts anderes gesagt ist
  assert.equal(geltung(alle, 'w', 'dicke_cm', 'ziel').gilt!.wert, 36.5);
});

test('Zustände: fünf, wie im Konzept – jeder erbt vom vorhergehenden, solange für ihn nichts gesagt ist', () => {
  assert.deepEqual(Object.keys(ZUSTAENDE), ['ursprung', 'bestand', 'ziel', 'ausfuehrung', 'fertig']);
  // das Datenmodell bietet genau diese fünf an, mit denselben Titeln
  assert.deepEqual(ZUSTANDSWAHL.map((o) => [o.wert, o.titel]), Object.entries(ZUSTAENDE));
  // wie gebaut: 24 cm Vollziegel, ungedämmt; 1988 kam ein WDVS dazu (Bestand heute); geplant sind 16 cm; gebaut wurden 14
  const alle = [a('u1', 'w', 'stein', 'vollziegel', 'C', { zustand: 'ursprung', seit: 1936 }), a('u2', 'w', 'daemmung_cm', 0, 'C', { zustand: 'ursprung', seit: 1936 }),
    a('b', 'w', 'daemmung_cm', 6, 'B', { seit: 1988 }), a('z', 'w', 'daemmung_cm', 16, 'B', { zustand: 'ziel' }), a('f', 'w', 'daemmung_cm', 14, 'A', { zustand: 'fertig', seit: 2027 })];
  const wert = (eig: string, z: Zustand) => geltung(alle, 'w', eig, z).gilt?.wert;
  assert.deepEqual((['ursprung', 'bestand', 'ziel', 'ausfuehrung', 'fertig'] as Zustand[]).map((z) => wert('daemmung_cm', z)), [0, 6, 16, 6, 14]);
  // der Stein wurde nie angefasst: Er gilt in allen fünf Zuständen wie gebaut
  for (const z of Object.keys(ZUSTAENDE) as Zustand[]) assert.equal(wert('stein', z), 'vollziegel', z);
  // seit wann etwas gilt, bleibt an der Aussage – das Einbaujahr der Dämmung ist nicht das Baujahr
  assert.equal(geltung(alle, 'w', 'daemmung_cm', 'bestand').gilt!.seit, 1988);
  // nichts erbt im Kreis, und wie gebaut erbt von nichts
  assert.equal(ERBT_VON.ursprung, null);
  for (const z of Object.keys(ZUSTAENDE) as Zustand[]) { let n = 0; for (let x: Zustand | null = z; x; x = ERBT_VON[x]) n++; assert.ok(n <= 4, z); }
  // aus gespeicherten Zeilen: alle fünf Schlüssel kommen an, Unbekanntes gilt als Bestand
  const zeilen = [['ursprung', 1936], ['fertig', 2027], ['quatsch', null]].map(([zustand, seit], i) => ({ id: `z${i}`, werte: { gebaeude: 'w', eigenschaft: 'x', zahl: i, beleg: 'plan', zustand, seit } }));
  const plan = belegeAusZeilen([{ id: 'plan', werte: { stufe: 'B', quelle: 'Bauakte', methode: 'plan' } }]);
  assert.deepEqual(aussagenAusZeilen(zeilen, plan).map((x) => [x.zustand, x.seit]), [['ursprung', 1936], ['fertig', 2027], ['bestand', undefined]]);
});

test('Aussagen aus den gespeicherten Zeilen: Stufe und Quelle kommen aus dem Beleg, die Aussage hängt an ihrem Träger – sonst am Gebäude; ein Vorschlag der KI gilt erst nach Bestätigung; eine Annahme bringt ihre Bedingung mit', () => {
  const belege = belegeAusZeilen([{ id: 'iwu', werte: { stufe: 'C', quelle: 'IWU 2016', methode: 'statistik' } }, { id: 'ort', werte: { stufe: 'A', quelle: 'Ortstermin 14.12.', methode: 'gemessen' } },
    { id: 'ki', werte: { stufe: 'B', quelle: 'Grundriss EG, von der KI gelesen', methode: 'plan', von_ki: true } }, { id: 'kaputt', werte: { stufe: '', quelle: 'ohne Stufe' } }]);
  assert.deepEqual([...belege.keys()], ['iwu', 'ort', 'ki'], 'ein Beleg ohne Stufe zählt nicht');
  const z = (id: string, werte: Record<string, unknown>) => ({ id, werte: { gebaeude: 'G', zustand: 'bestand', ...werte } });
  const zeilen = [z('1', { eigenschaft: 'bauart', wort: 'zweischalig', beleg: 'iwu', gewicht: 0.56 }), z('2', { eigenschaft: 'bauart', wort: 'einschalig', beleg: 'ort' }),
    z('3', { eigenschaft: 'dicke', zahl: 36.5, beleg: 'ort', traeger: 'W1', traeger_art: 'bauteil' }), z('4', { eigenschaft: 'dicke', zahl: 24, beleg: 'ort', traeger: 'S1', traeger_art: 'aufbau_schicht' }),
    z('5', { eigenschaft: 'stein', wort: 'hohlblock', beleg: 'ki' }), z('6', { eigenschaft: 'stein', wort: 'vollziegel', beleg: 'weg' }), z('7', { eigenschaft: 'leer', beleg: 'ort' })];
  const aussagen = aussagenAusZeilen(zeilen, belege);
  // ohne Beleg (es gibt ihn nicht mehr) und ohne Wert: keine Aussage
  assert.deepEqual(aussagen.map((x) => x.id), ['1', '2', '3', '4', '5']);
  // Träger: der Baustein, an dem die Aussage hängt – ohne Träger das Gebäude
  assert.deepEqual(aussagen.map((x) => x.element), ['G', 'G', 'W1', 'S1', 'G']);
  assert.deepEqual([traegerVon({ gebaeude: 'G', traeger: 'R1', traeger_art: 'raum' }), traegerVon({ gebaeude: 'G', traeger: null })], ['R1', 'G']);
  // eine Annahme aus der Bibliothek mit Bedingung: gespeichert als Text, gelesen wie gerechnet
  const bedingt = aussagenAusZeilen([z('9', { eigenschaft: 'daemmung_cm', zahl: 8, beleg: 'iwu', gewicht: 0.4, wenn: wennText([{ eigenschaft: 'gedaemmt', wert: 'ja' }]), sonst: sonstText(0) }),
    z('10', { eigenschaft: 'stein', wort: 'bims', beleg: 'iwu', gewicht: 1, wenn: 'kein JSON' }),
    // der Ersatzwert steht als JSON da: „leer“ ist ein Wert ('""'), das leere Feld ist kein Ersatzwert
    z('11', { eigenschaft: 'zwischenraum', wort: 'Luftschicht', beleg: 'iwu', gewicht: 1, wenn: wennText([{ eigenschaft: 'bauart', wert: 'zweischalig' }]), sonst: sonstText('') })], belege);
  assert.deepEqual([bedingt[0]!.wenn, bedingt[0]!.sonst, bedingt[1]!.wenn, bedingt[1]!.sonst, bedingt[2]!.sonst], [[{ eigenschaft: 'gedaemmt', wert: 'ja' }], 0, undefined, undefined, '']);
  assert.deepEqual([sonstText(undefined), sonstText(''), sonstText(0)], ['', '""', '0']);
  assert.equal(wennText(undefined), '');
  // Stufe und Quelle aus dem Beleg: gemessen (A) gilt vor der Häufigkeit (C), die als Prüffall stehen bleibt
  const bauart = geltung(aussagen, 'G', 'bauart', 'bestand');
  assert.deepEqual([bauart.gilt?.wert, bauart.gilt?.stufe, bauart.gilt?.quelle, bauart.ueberholt.map((x) => x.wert)], ['einschalig', 'A', 'Ortstermin 14.12.', ['zweischalig']]);
  // Vorschlag der KI: steht zur Bestätigung da und gilt nicht – auch nicht, wenn es sonst nichts gibt
  const stein = geltung(aussagen, 'G', 'stein', 'bestand');
  assert.deepEqual([stein.gilt, stein.offen, stein.vorschlag.map((x) => x.wert)], [null, null, ['hohlblock']]);
  // bestätigt: Er gilt mit der Stufe seiner Quelle
  const bestaetigt = aussagenAusZeilen([z('5', { eigenschaft: 'stein', wort: 'hohlblock', beleg: 'ki', bestaetigt: true })], belege);
  assert.deepEqual([geltung(bestaetigt, 'G', 'stein', 'bestand').gilt?.wert, geltung(bestaetigt, 'G', 'stein', 'bestand').gilt?.stufe, geltung(bestaetigt, 'G', 'stein', 'bestand').vorschlag.length], ['hohlblock', 'B', 0]);
  // ein unbestätigter Vorschlag verdrängt nichts: Die Annahme daneben bleibt offen wie zuvor
  const daneben = [...aussagen, { id: 'v1', element: 'G', eigenschaft: 'stein', wert: 'bims', stufe: 'C' as const, quelle: 'Katalog', zustand: 'bestand' as const, gewicht: 0.5 },
    { id: 'v2', element: 'G', eigenschaft: 'stein', wert: 'vollziegel', stufe: 'C' as const, quelle: 'Katalog', zustand: 'bestand' as const, gewicht: 0.5 }];
  assert.deepEqual([geltung(daneben, 'G', 'stein', 'bestand').offen, geltung(daneben, 'G', 'stein', 'bestand').moeglich.length], ['unbekannt', 2]);
});

test('Aussagen: unbekannt (Bestand, mit Häufigkeit) ist etwas anderes als unentschieden (Ziel, ohne)', () => {
  const alle = [...vorwissenAussenwand(HK, 'h', 1975, 'nord'), a('z1', 'h', 'daemmung_cm', 16, 'D', { zustand: 'ziel' }), a('z2', 'h', 'daemmung_cm', 18, 'D', { zustand: 'ziel' })];
  assert.equal(geltung(alle, 'h', 'bauart', 'bestand').offen, 'unbekannt');
  assert.equal(geltung(alle, 'h', 'daemmung_cm', 'ziel').offen, 'unentschieden');
  assert.deepEqual(offene(alle, 'bestand').map((o) => o.eigenschaft).sort(), ['bauart', 'daemmung_cm', 'gedaemmt']);
});

test('Häufigkeiten: 1975 in NRW eher zweischalig, mit rund 27 % schon gedämmt; im Süden einschalig (IWU 2018)', () => {
  // der Katalog (Plan-Dokument, Punkt 13): jede Zahl mit Quelle, Fundstelle, Stand und Belegstufe, jede Verteilung ergibt rund 100 %
  assert.ok(haeufig.eintraege.every((e) => e.werte.quelle && e.werte.fundstelle && e.werte.stand && ['C', 'D'].includes(e.werte.stufe)));
  { const je = new Map<string, number>(); for (const x of HK) { const k = [x.merkmal, x.von, x.bis, x.landesteil, x.hausart].join('|'); je.set(k, (je.get(k) ?? 0) + x.anteil); }
    for (const [k, summe] of je) if (!/^(gedaemmt|dach_gedaemmt|kd_gedaemmt|solarthermie|photovoltaik|photovoltaik_heute)\|/.test(k)) assert.ok(Math.abs(summe - 100) <= 1.05, `${k}: ${summe}`); }
  // Dachgeschoss und Keller nennt der Bericht je Hausart: Mehrfamilienhäuser bis 1978 haben viel öfter einen unbeheizten Keller
  assert.deepEqual([beheizung(HK, 'keller', 1963, 'efh').unbeheizt, beheizung(HK, 'keller', 1963, 'mfh').unbeheizt, beheizung(HK, 'keller', 1990, 'mfh').unbeheizt, beheizung(HK, 'dachgeschoss', 1963).unbeheizt], [46.8, 73.7, 67.4, 42.1]);
  assert.match(vorwissenAussenwand(HK, 'h', 1975, 'nord')[0]!.quelle, /IWU.*Tabelle 23/); assert.equal(vorwissenDrempel(HK, 'h', 1975)[0]!.stufe, 'D');
  const gew = (r: 'nord' | 'sued', eig: string, wert: string) => vorwissenAussenwand(HK, 'h', 1975, r).find((x) => x.eigenschaft === eig && x.wert === wert)!.gewicht!;
  assert.ok(gew('nord', 'bauart', 'zweischalig') > gew('nord', 'bauart', 'einschalig'));
  assert.ok(gew('sued', 'bauart', 'einschalig') > 0.8);
  assert.ok(Math.abs(gew('nord', 'gedaemmt', 'ja') - 0.267) < 0.001);
  assert.ok(Math.abs(vorwissenAussenwand(HK, 'h', 1930, 'nord').find((x) => x.eigenschaft === 'gedaemmt' && x.wert === 'ja')!.gewicht! - 0.407) < 0.001);
  for (const eig of ['bauart', 'gedaemmt', 'daemmung_cm']) assert.ok(Math.abs(vorwissenAussenwand(HK, 'h', 1975, 'ost').filter((x) => x.eigenschaft === eig).reduce((s, x) => s + x.gewicht!, 0) - 1) < 1e-9);
  assert.ok(Math.abs(vorwissenFenster(HK, 'f', 1965).reduce((s, x) => s + x.gewicht!, 0) - 1) < 1e-9);
  // je nach Baujahr: Altbau nach der Erhebung, 1979 bis 1994 gerechnet (mit eigener Quellenangabe), danach nur Wärmeschutzglas
  const glas = (jahr: number) => Object.fromEntries(vorwissenFenster(HK, 'f', jahr).map((x) => [x.wert, Math.round(x.gewicht! * 100)]));
  assert.deepEqual([glas(1965), glas(1985), glas(2003)], [{ waermeschutz: 56, mehrscheiben_alt: 39, einscheiben: 6 }, { waermeschutz: 28, mehrscheiben_alt: 72 }, { waermeschutz: 100 }]);
  assert.match(vorwissenFenster(HK, 'f', 1985)[0]!.quelle, /eigene Rechnung/);
});

test('Prüffälle: Was festgestellt ist, steht neben dem, was angenommen war – wie wahrscheinlich es schien, ob eine Zahl in der Spanne lag, um wie viel eine Schätzung danebenlag', () => {
  const annahmen = [...vorwissenAussenwand(HK, 'h', 1975, 'nord'), a('n0', 'h', 'dachneigung', 35, 'D'), a('f0', 'w', 'flaeche_m2', 81, 'C')];
  const p = prueffaelle([a('m', 'h', 'bauart', 'einschalig', 'A'), a('g', 'h', 'gedaemmt', 'ja', 'A'), a('d', 'h', 'daemmung_cm', 8, 'A'), a('n', 'h', 'dachneigung', 45, 'A'), a('f', 'w', 'flaeche_m2', 90, 'B'), a('z', 'h', 'daemmung_cm', 20, 'A', { zustand: 'ziel' })], annahmen);
  const von = (e: string) => p.find((x) => x.eigenschaft === e)!;
  assert.equal(p.length, 5, 'je belegter Eigenschaft ein Fall – was geplant ist, ist keiner');
  assert.ok(Math.abs(von('bauart').wort!.chance - 0.374 / 0.999) < 0.001 && von('bauart').wort!.erwartet === 'zweischalig' && getroffen(von('bauart')) === false);
  assert.ok(von('gedaemmt').wort!.erwartet === 'nein' && von('daemmung_cm').zahl!.drin && getroffen(von('daemmung_cm')) === true);
  assert.deepEqual([von('dachneigung').schaetzung!.wert, Math.round(von('dachneigung').schaetzung!.abweichung * 100), Math.round(von('flaeche_m2').schaetzung!.abweichung * 100), getroffen(von('flaeche_m2'))], [35, -22, -10, null]);
  // die Dämmstärke gibt es nur bei gedämmter Wand: Ist dazu nichts belegt, lässt sich nicht sagen, wie wahrscheinlich sie war
  assert.deepEqual(prueffaelle([a('d', 'h', 'daemmung_cm', 8, 'A')], annahmen), []);
  assert.deepEqual(prueffaelle([a('m', 'h', 'bauart', 'einschalig', 'C')], annahmen), [], 'eine Annahme belegt keine andere');
});

test('Prüffälle über alle Häuser: Trefferquote gegen die angegebene Chance, je Eigenschaft; ein Urteil erst ab 30 Häusern; Flächen je Art des Teils', () => {
  const wort = (traf: boolean): Prueffall => ({ element: 'h', eigenschaft: 'bauart', belegt: a('m', 'h', 'bauart', 'x', 'A'), quelle: 'T', wort: { chance: traf ? 0.6 : 0.4, erwartet: 'y', chanceErwartet: 0.6 } });
  const spanne = (drin: boolean): Prueffall => ({ element: 'h', eigenschaft: 'daemmung_cm', belegt: a('m', 'h', 'daemmung_cm', 8, 'A'), quelle: 'T', zahl: { von: 6, mitte: 8, bis: 12, drin } });
  const flaeche = (abweichung: number, art: 'dach' | 'aussenwand') => ({ element: art, eigenschaft: 'flaeche_m2', belegt: a('m', art, 'flaeche_m2', 100, 'B'), quelle: 'T', schaetzung: { wert: 100 * (1 + abweichung), abweichung }, art });
  // zehn Häuser: 6 von 10 Bauarten getroffen, 5 von 10 Spannen – noch kein Urteil
  const zehn = Array.from({ length: 10 }, (_, i) => ({ faelle: [wort(i < 6), spanne(i < 5), flaeche(i % 2 ? 0.2 : -0.1, 'dach'), flaeche(0.1, 'aussenwand'), flaeche(0.1, 'aussenwand')] }));
  const e = auswerten(zehn), von = (l: typeof e, k: string, art?: string) => l.find((x) => x.eigenschaft === k && x.art === art)!;
  assert.deepEqual([e.length, von(e, 'bauart').treffer!.urteil, von(e, 'bauart').haeuser], [4, 'wenige', 10]);
  assert.deepEqual([von(e, 'flaeche_m2', 'aussenwand').faelle, von(e, 'flaeche_m2', 'aussenwand').haeuser], [20, 10], 'zwei Wände eines Hauses zählen als ein Haus');
  assert.ok(Math.abs(von(e, 'flaeche_m2', 'dach').abweichung!.mittel - 0.05) < 1e-9 && Math.abs(von(e, 'flaeche_m2', 'dach').abweichung!.betrag - 0.15) < 1e-9);
  // dreißig Häuser mit denselben Anteilen: die Bauart trifft wie angegeben, die Spanne (soll 80 %) zu selten
  const d = auswerten([...zehn, ...zehn, ...zehn]);
  assert.deepEqual([von(d, 'bauart').treffer!.urteil, von(d, 'daemmung_cm').treffer!.urteil], ['stimmt', 'zu_sicher']);
  assert.equal(auswerten(Array.from({ length: 30 }, () => ({ faelle: [spanne(true)] })))[0]!.treffer!.urteil, 'zu_vorsichtig');
  assert.deepEqual(auswerten([]), []);
});

test('Netz: nur was an der geänderten Aussage hängt, rechnet neu; jede Zahl kennt ihre Herkunft', () => {
  const n = new Netz<number>([
    { ziel: 'flaeche', aus: ['l', 'h'], rechne: (v) => v.l! * v.h!, text: 'Länge × Höhe' },
    { ziel: 'kosten', aus: ['flaeche', 'ep'], rechne: (v) => v.flaeche! * v.ep! },
    { ziel: 'dach', aus: ['d'], rechne: (v) => v.d! * 2 },
  ]);
  n.setze('l', 10); n.setze('h', 3); n.setze('ep', 100); n.setze('d', 5);
  assert.equal(n.lies('kosten'), 3000); assert.equal(n.lies('dach'), 10);
  const vorher = n.gerechnet;
  n.setze('ep', 120);
  assert.equal(n.lies('kosten'), 3600); assert.equal(n.lies('dach'), 10);
  assert.equal(n.gerechnet - vorher, 1);   // die Fläche und das Dach rechnen nicht noch einmal
  assert.deepEqual(n.herkunft('kosten').aussagen.sort(), ['ep', 'h', 'l']);
  assert.deepEqual(n.folgen('l').sort(), ['flaeche', 'kosten']);
  assert.equal(new Netz<number>([{ ziel: 'x', aus: ['fehlt'], rechne: () => 1 }]).lies('x'), undefined);
});

test('Varianten: die gewichtigsten zuerst; eine gemeinsame Annahme zählt einmal und macht die Bandbreite ehrlich', () => {
  const offen = [{ name: 'bauart', moeglich: [{ wert: 'a', gewicht: 0.6 }, { wert: 'b', gewicht: 0.4 }] }, { name: 'ged', moeglich: [{ wert: 'ja', gewicht: 0.25 }, { wert: 'nein', gewicht: 0.75 }] }];
  const vs = varianten(offen);
  assert.equal(vs.length, 4); assert.ok(Math.abs(vs.reduce((s, v) => s + v.gewicht, 0) - 1) < 1e-9);
  assert.deepEqual(vs[0]!.werte, { bauart: 'a', ged: 'nein' });
  assert.equal(varianten(offen, 2).length, 2);
  // Zehn Wände, alle mit derselben unbekannten Bauart: gemeinsam gerechnet reicht das Band von 10 bis 20 –
  // einzeln gestreut läge fast alles um 14 und die Enden kämen praktisch nie vor
  const u = (v: { werte: Record<string, unknown> }) => 10 * (v.werte.bauart === 'a' ? 1 : 2);
  const b = band(varianten([offen[0]!]), u)!;
  assert.equal(b.von, 10); assert.equal(b.bis, 20);
  const r = rueckfragen(offen, (v) => (v.werte.bauart === 'a' ? 100 : 300) + (v.werte.ged === 'ja' ? 0 : 10));
  assert.equal(r[0]!.name, 'bauart'); assert.ok(r[0]!.gewinn > r[1]!.gewinn);
  // zwei unabhängige Eigenschaften, die sich addieren: Ihre Anteile an der Varianz ergeben zusammen das Ganze
  assert.ok(Math.abs(r[0]!.anteil + r[1]!.anteil - 1) < 1e-9);
});

test('Rückfragen: mehr zu wissen macht die Streuung nie größer – auch wenn der teure Fall selten ist und zwei Eigenschaften zusammenkommen müssen', () => {
  // der Rückbau (6.000) fällt nur an, wenn die Wand einschalig UND schon gedämmt ist – rund ein Zehntel der Fälle. Die Breite der Spanne
  // (10 bis 90 %) würde hier im Mittel wachsen, wenn man eine der beiden Eigenschaften kennt; die Varianz nicht.
  const offen = [{ name: 'bauart', moeglich: [{ wert: 'einschalig', gewicht: 0.37 }, { wert: 'zweischalig', gewicht: 0.63 }] }, { name: 'gedaemmt', moeglich: [{ wert: 'ja', gewicht: 0.27 }, { wert: 'nein', gewicht: 0.73 }] }];
  const kosten = (v: { werte: Record<string, unknown> }) => 32000 + (v.werte.bauart === 'einschalig' ? 1800 : 0) + (v.werte.bauart === 'einschalig' && v.werte.gedaemmt === 'ja' ? 6000 : 0);
  const r = rueckfragen(offen, kosten);
  assert.ok(r.every((x) => x.gewinn > 0 && x.anteil > 0 && x.anteil <= 1 && x.streuungDanach < x.streuungJetzt));
  assert.equal(r[0]!.name, 'bauart');   // ohne einschalig kein Rückbau: die Bauart erklärt am meisten
  assert.ok(r[0]!.anteil + r[1]!.anteil < 1, 'der Rest gehört dem Zusammenspiel der beiden');
});

// Erfundene Katalogwerte für den Test (Stoffe mit üblichen Rechenwerten, Preise in der Art der Positionsdatenbank)
/** Die Wärmeleitstufe, die der Wortlaut der erfundenen Positionen nennt: Dachschräge 035, Aufsparrendämmung 023. */
const stufeVon = (code: string) => (/^S\d/.test(code) ? { lambda: 0.035 } : code === 'PIR' ? { lambda: 0.023 } : {});
// Positionen nach Nummer: WDVS je Stärke, die Vorbereitung des Altputzes (nur im Mittel teurer – so bleiben die Summen wie vor dem
// Umbau auf die Vorlagen), der Rückbau eines alten WDVS
const position = (code: string): Preis | null => {
  const m = /^WDVS(\d+)$/.exec(code), cm = Number(m?.[1]);
  if (m) return { code, kurz: `WDVS EPS 032, ${cm} cm`, lambda: 0.032, einheit: 'm2', von: 80 + cm, mittel: 100 + 1.5 * cm, bis: 130 + 2 * cm };
  return ({ ALT: { code: 'ALT', kurz: 'Altputz prüfen, ausbessern, grundieren', einheit: 'm2', von: 0, mittel: 14, bis: 0 }, RB: { code: 'RB', kurz: 'Rückbau WDVS', einheit: 'm2', von: 23, mittel: 30, bis: 40 } } as Record<string, Preis>)[code] ?? null;
};
// Bestandsaufbauten in der Art des Katalogs, hier ohne Varianten: je Bauart ein Mauerwerk in einer Dicke – so bleibt offen, was vorher offen war
const schicht = (id: string, name: string, w: string, art: string, stoff: string, d: number, mehr: Partial<VorlageDaten['schichten'][number]> = {}): VorlageDaten['schichten'][number] =>
  ({ id, name, ...mehr, optionen: [{ k: w, t: `${w} ${String(d).replace('.', ',')} cm`, teile: [], w, art, stoff, d }] });
const massiv: VorlageDaten = { fest: [], schichten: [schicht('aussenputz', 'Außenputz', 'Außenputz', 'aussenputz', 'aussenputz', 2), schicht('trag', 'Mauerwerk', 'Mauerwerk', 'mauerwerk', 'mauerwerk', 30, { eig: 'wandbaustoff', eigDicke: 'dicke_cm' }),
  schicht('innenputz', 'Innenputz', 'Innenputz', 'innenputz', 'innenputz', 1.5)] };
const zweischalig: VorlageDaten = { fest: [], schichten: [schicht('verblender', 'Vormauerschale', 'Verblendmauerwerk', 'verblender', 'verblender', 11.5), schicht('kern', 'Schalenzwischenraum', 'Luftschicht', 'luftschicht', 'luft', 6, { eig: 'zwischenraum' }),
  schicht('trag', 'Hintermauerwerk', 'Mauerwerk', 'mauerwerk', 'mauerwerk', 24, { eig: 'wandbaustoff' }), schicht('innenputz', 'Innenputz', 'Innenputz', 'innenputz', 'innenputz', 1.5)] };
const bestandEinfach = Object.fromEntries(Object.entries({ einschalig: massiv, zweischalig, fachwerk: massiv, holz: massiv, platte: massiv, sonst: massiv }).map(([art, v]) => [art, bestandLesen(v)]));
const katalog: Katalog = {
  bestand: { wand: bestandEinfach },
  stoffe: { innenputz: stoff('Innenputz', 0.7), mauerwerk: stoff('Mauerwerk', 0.68), luft: stoff('Luftschicht', null, { luft: true }), verblender: stoff('Verblender', 0.96),
    aussenputz: stoff('Außenputz', 0.87), ...RECHENWERTE }, markt: MARKT,
  preis: position, vorlagen: { wdvs: vorlageWdvs, rueckbauFassade: vorlageRueckbau },
  geruest: { code: 'GER', kurz: 'Fassadengerüst', einheit: 'm2', von: 10, mittel: 12, bis: 14 },
  fensterbank: (cm) => (cm >= 18 ? { code: 'FB400', kurz: 'Fensterbank bis 400 mm', einheit: 'm', von: 100, mittel: 118, bis: 141 } : { code: 'FB300', kurz: 'Fensterbank bis 300 mm', einheit: 'm', von: 74, mittel: 87, bis: 104 }),
  leistungen: { geruestAuf: { schluessel: 'ga', name: 'Gerüst stellen', leistungswert: 200 }, rueckbau: { schluessel: 'r', name: 'Altes WDVS zurückbauen', leistungswert: 60 }, wdvs: { schluessel: 'w', name: 'Dämmung ansetzen und putzen', leistungswert: 20 },
    fensterbank: { schluessel: 'f', name: 'Fensterbänke setzen', leistungswert: 30 }, geruestAb: { schluessel: 'gb', name: 'Gerüst abbauen', leistungswert: 300 } },
  bedingungen: ['Baustelleneinrichtung', 'Anschlüsse an Bestand nach Aufwand'],
};
const elemente: Element[] = [{ id: 'h', art: 'huelle', name: 'Hülle' }, { id: 'w1', art: 'aussenwand', teilVon: 'h', name: 'Nord' }, { id: 'w2', art: 'aussenwand', teilVon: 'h', name: 'Süd' }];
const mass = (w: string, l: number, stufe: 'A' | 'B' | 'C' = 'B') => [a(`${w}l`, w, 'laenge', l, stufe), a(`${w}h`, w, 'hoehe', 5.5, stufe), a(`${w}o`, w, 'oeffnungen_m2', 8, stufe), a(`${w}f`, w, 'fensterbank_m', 6, stufe)];

test('Durchstich: ein Haus von 1975 in NRW – aus wenigen Aussagen entstehen U-Wert, Kosten, Dauer und LV-Entwurf als Bandbreite', () => {
  const aussagen = [...vorwissenAussenwand(HK, 'h', 1975, 'nord'), a('d', 'h', 'dicke_cm', 30, 'C'), ...mass('w1', 12), ...mass('w2', 12),
    a('z', 'h', 'daemmung_cm', 16, 'B', { zustand: 'ziel', quelle: 'Entscheidung Bauherr' })];
  const d = rechne(elemente, aussagen, katalog);
  assert.deepEqual(d.offen.map((o) => o.name).sort(), ['h.bauart', 'h.daemmung_cm', 'h.gedaemmt']);
  assert.ok(d.varianten > 10 && d.abgedeckt > 0.95);
  // Bestand: gedämmt oder nicht macht einen großen Unterschied im U-Wert – das Band ist breit; nach der Maßnahme ist es eng
  assert.ok(d.uBestand!.bis > 1.0 && d.uBestand!.von < 0.6, JSON.stringify(d.uBestand));
  assert.ok(d.uZiel!.bis < 0.2 && d.uZiel!.bis - d.uZiel!.von < 0.06, JSON.stringify(d.uZiel));
  // Mengen: 2 Wände à 12 × 5,5 − 8 = 116 m² Dämmung, 132 m² Gerüst, 12 m Fensterbank; das wahrscheinlichste Gebäude ist zweischalig und ungedämmt
  const e = d.wahrscheinlichste!;
  assert.equal(e.flaeche, 116);
  assert.deepEqual(d.lv.amBauteil.map((p) => [p.code, p.menge]), [['WDVS16', 116], ['GER', 132], ['FB300', 12]]);
  assert.equal(e.kosten.mittel, 116 * 124 + 132 * 12 + 12 * 87); // die Kosten hängen am Bestand (Altputz-Position bei einschaligem Mauerwerk, Rückbau eines vorhandenen WDVS)
  assert.ok(d.kosten!.bis > d.kosten!.von);
  assert.ok(d.kostenVon!.mitte < d.kosten!.mitte && d.kosten!.mitte < d.kostenBis!.mitte);
  assert.deepEqual(e.schritte.map((s) => s.name), ['Gerüst stellen', 'Dämmung ansetzen und putzen', 'Fensterbänke setzen', 'Gerüst abbauen']);
  assert.ok(Math.abs(e.tage - (132 / 200 + 116 / 20 + 12 / 30 + 132 / 300)) < 1e-9);
  // Schranke: solange Bauart und Dämmung nur angenommen sind, bleibt das LV ein Entwurf; was an keinem Bauteil hängt, steht getrennt
  assert.equal(d.lv.verbindlich, false); assert.ok(d.lv.schranke.some((s) => s.startsWith('h.bauart')));
  assert.deepEqual(d.lv.ohneBauteil, katalog.bedingungen);
  // Rückfrage für den Wärmeschutz: „schon gedämmt?“ bringt am meisten
  assert.equal(rechne(elemente, aussagen, katalog, {}, 'waerme').rueckfragen[0]!.name, 'h.gedaemmt');
  // Herkunft und Folgen: der U-Wert beruht auf Bauart und Dämmung; die Dämmstärke wirkt auf U-Wert und Teilelemente
  assert.ok(d.herkunft('h.u_ziel').aussagen.includes('h.bauart'));
  assert.deepEqual(d.folgen('h.ziel_daemmung_cm').sort(), ['h.je_m2', 'h.lagen_ziel', 'h.u_ziel', 'h.vergleich', 'h.wand_teile', 'w1.teile', 'w2.teile']);
});

test('Durchstich: 18 statt 16 cm – Dämmposition und Fensterbank wechseln; mit Belegen fällt die Schranke; ohne Entscheidung bleibt sie', () => {
  const beleg = [a('b', 'h', 'bauart', 'zweischalig', 'A'), a('d', 'h', 'dicke_cm', 36.5, 'A'), a('g', 'h', 'gedaemmt', 'nein', 'A'), a('dc', 'h', 'daemmung_cm', 0, 'A'), ...mass('w1', 12, 'A'), ...mass('w2', 12, 'A')];
  const offen = [...beleg, a('z1', 'h', 'daemmung_cm', 16, 'D', { zustand: 'ziel' }), a('z2', 'h', 'daemmung_cm', 18, 'D', { zustand: 'ziel' })];
  const d16 = rechne(elemente, offen, katalog);
  assert.equal(d16.entscheidungen.length, 1); assert.equal(d16.varianten, 1); assert.equal(d16.lv.verbindlich, false);
  assert.ok(d16.lv.schranke.includes('h.ziel_daemmung_cm ist nicht entschieden'));
  const d18 = rechne(elemente, [...beleg, a('z', 'h', 'daemmung_cm', 18, 'B', { zustand: 'ziel' })], katalog);
  assert.deepEqual(d18.lv.amBauteil.map((p) => p.code), ['WDVS18', 'GER', 'FB400']);
  assert.equal(d18.lv.verbindlich, true); assert.equal(d18.uBestand!.von, d18.uBestand!.bis);
  assert.ok(d18.uZiel!.mitte < d16.uZiel!.mitte);
  // Ohne Maßnahme: kein Teilelement, keine Kosten, U-Wert bleibt
  const ohne = rechne(elemente, [...beleg, a('z', 'h', 'daemmung_cm', 0, 'B', { zustand: 'ziel' })], katalog);
  assert.equal(ohne.lv.amBauteil.length, 0); assert.equal(ohne.uZiel!.mitte, ohne.uBestand!.mitte); assert.equal(ohne.tage!.mitte, 0);
});

test('Tempo: 40 Wände und drei offene Eigenschaften rechnen in deutlich unter 50 ms neu, wenn sich die Dämmstärke ändert', () => {
  const viele: Element[] = [{ id: 'h', art: 'huelle', name: 'Hülle' }, ...Array.from({ length: 40 }, (_, i): Element => ({ id: `w${i}`, art: 'aussenwand', teilVon: 'h', name: `Wand ${i}` }))];
  const aussagen = [...vorwissenAussenwand(HK, 'h', 1975, 'nord'), a('d', 'h', 'dicke_cm', 30, 'C'), ...viele.slice(1).flatMap((w) => mass(w.id, 8)), a('z', 'h', 'daemmung_cm', 16, 'B', { zustand: 'ziel' })];
  rechne(viele, aussagen, katalog);
  const t = performance.now();
  const d = rechne(viele, aussagen, katalog, { 'h.ziel_daemmung_cm': 18 });
  const ms = performance.now() - t;
  assert.equal(d.lv.amBauteil[0]!.code, 'WDVS18');
  assert.ok(ms < 50, `${ms.toFixed(1)} ms`);
});

test('Durchstich: die Dämmstärke im Bestand ist nur offen, wenn die Wand gedämmt sein kann', () => {
  const el = [{ id: 'h', art: 'huelle' as const, name: 'Hülle' }, { id: 'w', art: 'aussenwand' as const, teilVon: 'h', name: 'Wand' }];
  const fest = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
  const grund = [fest('l', 'w', 'laenge', 40), fest('ho', 'w', 'hoehe', 6), fest('o', 'w', 'oeffnungen_m2', 30), fest('f', 'w', 'fensterbank_m', 20), fest('d', 'h', 'dicke_cm', 30), fest('z', 'h', 'daemmung_cm', 16, 'ziel'), ...vorwissenAussenwand(HK, 'h', 1975, 'nord')];
  const offenAlle = rechne(el, grund, katalog);
  // 6 Bauarten × (ungedämmt + 7 Dämmstärken) – nicht 6 × 2 × 7
  assert.equal(offenAlle.varianten, 48);
  const ohne = rechne(el, [...grund, fest('g', 'h', 'gedaemmt', 'nein'), fest('b', 'h', 'bauart', 'einschalig')], katalog);
  assert.equal(ohne.varianten, 1); assert.equal(ohne.offen.length, 0); assert.equal(ohne.uBestand!.von, ohne.uBestand!.bis);
});

test('Preisstreuung: die gemessene Verteilung ist vollständig, und mit ihr wird das Kostenband breiter als allein durch den offenen Bestand', () => {
  assert.ok(Math.abs(MARKT.gewerk.reduce((s, [, a]) => s + a, 0) - 1) < 1e-9); assert.deepEqual([spanneAmMarkt(MARKT), MARKT.guenstigstes, preisstreuungAus([])], [[0.85, 1.2], 0.87, null]);
  const el = [{ id: 'h', art: 'huelle' as const, name: 'Hülle' }, { id: 'w', art: 'aussenwand' as const, teilVon: 'h', name: 'Wand' }];
  const fest = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
  const d = rechne(el, [fest('l', 'w', 'laenge', 40), fest('ho', 'w', 'hoehe', 6), fest('o', 'w', 'oeffnungen_m2', 30), fest('f', 'w', 'fensterbank_m', 20), fest('d', 'h', 'dicke_cm', 30),
    fest('z', 'h', 'daemmung_cm', 16, 'ziel'), fest('g', 'h', 'gedaemmt', 'nein'), fest('b', 'h', 'bauart', 'einschalig')], katalog);
  // Bestand belegt: ein Gebäude, ein Kostenwert – die Spanne kommt allein vom Markt (10 % bis 90 %: −15 % bis +20 %)
  assert.equal(d.kosten!.von, d.kosten!.bis);
  assert.ok(Math.abs(d.kostenMarkt!.von / d.kosten!.mitte - 0.85) < 1e-9 && Math.abs(d.kostenMarkt!.bis / d.kosten!.mitte - 1.2) < 1e-9);
});

test('Durchstich: was sich an der Wand ändert, ist der Unterschied zwischen Bestand und Ziel – die Positionen kommen aus den Vorlagen', () => {
  const el = [{ id: 'h', art: 'huelle' as const, name: 'Hülle' }, { id: 'w', art: 'aussenwand' as const, teilVon: 'h', name: 'Wand' }];
  const fest = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
  const grund = [fest('l', 'w', 'laenge', 40), fest('ho', 'w', 'hoehe', 6), fest('o', 'w', 'oeffnungen_m2', 30), fest('f', 'w', 'fensterbank_m', 20), fest('d', 'h', 'dicke_cm', 30), fest('b', 'h', 'bauart', 'einschalig')];
  const lauf = (gedaemmt: string, ziel: number, k = katalog) => rechne(el, [...grund, fest('z', 'h', 'daemmung_cm', ziel, 'ziel'), fest('g', 'h', 'gedaemmt', gedaemmt), ...(gedaemmt === 'ja' ? [fest('dc', 'h', 'daemmung_cm', 8)] : [])], k);
  const zeilen = (d: ReturnType<typeof durchstich>) => d.aenderungen[0]!.vergleich.schichten.map((x) => `${x.schicht}: ${x.aenderung}`);
  // verputzter Altbau: außen kommt das WDVS dazu, der Altputz bleibt und wird vorbereitet, nichts muss weg
  const roh = lauf('nein', 16);
  assert.deepEqual(zeilen(roh), ['Oberfläche: neu', 'Dämmung: neu', 'Untergrund: neu', 'Außenputz: bleibt', 'Mauerwerk: bleibt', 'Innenputz: bleibt']);
  assert.deepEqual(roh.lv.amBauteil.map((p) => [p.code, p.menge]), [['WDVS16', 210], ['ALT', 210], ['GER', 240], ['FB300', 20]]);
  // schon gedämmt: das alte WDVS und sein Putz entfallen, zurückgebaut wird mit der Rückbau-Vorlage – der Abbruch schließt den Putz ein
  const alt = lauf('ja', 16), v = alt.aenderungen[0]!.vergleich;
  assert.deepEqual(zeilen(alt), ['Oberfläche: neu', 'Dämmung: neu', 'Untergrund: neu', 'Oberfläche: entfaellt', 'Wärmedämmung außen: entfaellt', 'Außenputz: bleibt', 'Mauerwerk: bleibt', 'Innenputz: bleibt']);
  assert.equal(v.schichten.find((x) => x.aenderung === 'entfaellt' && x.schicht === 'Wärmedämmung außen')!.bestand, 'WDVS, Dämmung 8 cm');
  assert.deepEqual(alt.lv.amBauteil.map((p) => p.code), ['RB', 'WDVS16', 'ALT', 'GER', 'FB300']);
  assert.deepEqual(alt.wahrscheinlichste!.schritte.map((x) => [x.name, x.menge]), [['Gerüst stellen', 240], ['Altes WDVS zurückbauen', 210], ['Dämmung ansetzen und putzen', 210], ['Fensterbänke setzen', 20], ['Gerüst abbauen', 240]]);
  // ohne Ziel ändert sich nichts
  assert.deepEqual(lauf('nein', 0).aenderungen[0]!.vergleich.bauteil, 'bleibt');
  // fehlt eine Position in den Baudaten, sagt die Rechnung welche – sie rechnet nicht still mit null weiter
  const luecke = lauf('nein', 16, { ...katalog, preis: (code) => (code === 'ALT' ? null : position(code)) });
  assert.equal(luecke.kosten, null); assert.deepEqual(luecke.ohnePreis, ['ALT']); assert.deepEqual(roh.ohnePreis, []);
  // eine Stärke, die die Vorlage nicht kennt, ist nicht rechenbar
  assert.equal(lauf('nein', 15).kosten, null);
  // Zeitansätze der Positionen gehen vor dem Leistungswert des Schritts: 210 m² bei 30 m² je Tag und 210 m² bei 105 m² je Tag
  const mitZeit = lauf('nein', 16, { ...katalog, preis: (code) => { const p = position(code); return p ? { ...p, jeTag: code === 'ALT' ? 105 : 30 } : null; } });
  assert.equal(mitZeit.wahrscheinlichste!.schritte.find((x) => x.name === 'Dämmung ansetzen und putzen')!.tage, 210 / 30 + 210 / 105);
});

test('Durchstich: die Maßnahme hängt am Bestand – Altputz-Position, Rückbau eines vorhandenen WDVS, und die Rückfragen bewegen die Kosten', () => {
  const el = [{ id: 'h', art: 'huelle' as const, name: 'Hülle' }, { id: 'w', art: 'aussenwand' as const, teilVon: 'h', name: 'Wand' }];
  const fest = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
  const grund = [fest('l', 'w', 'laenge', 40), fest('ho', 'w', 'hoehe', 6), fest('o', 'w', 'oeffnungen_m2', 30), fest('f', 'w', 'fensterbank_m', 20), fest('d', 'h', 'dicke_cm', 30), fest('z', 'h', 'daemmung_cm', 16, 'ziel')];
  const lauf = (bauart: string, gedaemmt: string, cm = 8) => rechne(el, [...grund, fest('b', 'h', 'bauart', bauart), fest('g', 'h', 'gedaemmt', gedaemmt), ...(gedaemmt === 'ja' ? [fest('dc', 'h', 'daemmung_cm', cm)] : [])], katalog);
  const roh = lauf('einschalig', 'nein'), alt = lauf('einschalig', 'ja'), zwei = lauf('zweischalig', 'ja');
  assert.ok(roh.lv.amBauteil.some((p) => p.code === 'WDVS16') && roh.lv.amBauteil.some((p) => p.code === 'ALT') && !roh.lv.amBauteil.some((p) => p.code === 'RB'));
  assert.ok(alt.lv.amBauteil.some((p) => p.code === 'RB')); assert.ok(alt.kosten!.mitte > roh.kosten!.mitte); assert.ok(alt.tage!.mitte > roh.tage!.mitte);
  // nach dem Rückbau zählt die alte Dämmung nicht mehr: gleicher U-Wert danach wie bei der ungedämmten Wand
  assert.ok(Math.abs(alt.uZiel!.mitte - roh.uZiel!.mitte) < 1e-9); assert.ok(alt.uBestand!.mitte < roh.uBestand!.mitte);
  // zweischalig: die Kerndämmung bleibt, kein Rückbau, die Position ohne Altputz
  assert.ok(!zwei.lv.amBauteil.some((p) => p.code === 'RB') && !zwei.lv.amBauteil.some((p) => p.code === 'ALT') && zwei.lv.amBauteil.some((p) => p.code === 'WDVS16'));
  const offen = rechne(el, [...grund, ...vorwissenAussenwand(HK, 'h', 1975, 'nord')], katalog);
  assert.ok(offen.kosten!.bis > offen.kosten!.von); assert.ok(offen.rueckfragen.some((r) => r.gewinn > 0));
});

test('Dach, Stufe 1: Giebel, Drempel, Dachfläche und Volumen nach Formel – Sattel, Walm, Pult, flach', () => {
  const nah = (x: number, y: number) => assert.ok(Math.abs(x - y) < 0.01, `${x} statt ${y}`);
  const s = dach('sattel', 10, 8, 45, 1);   // 45°: Firsthöhe = halbe Breite
  nah(s.firsthoehe, 4); nah(s.giebel, 32); nah(s.drempel, 36); nah(s.dachflaeche, 80 * Math.SQRT2); nah(s.first, 10); nah(s.volumen, 160); nah(s.ortgang, 16 * Math.SQRT2);
  const w = dach('walm', 10, 8, 45);
  nah(w.giebel, 0); nah(w.first, 2); nah(w.dachflaeche, 80 * Math.SQRT2); nah(w.volumen, (8 * 4 * 22) / 6); nah(w.grat, 4 * Math.sqrt(48));
  const p = dach('pult', 10, 8, 45);
  nah(p.firsthoehe, 8); nah(p.giebel, 64 + 80); nah(p.volumen, 320);
  const f = dach('flach', 10, 8, 0, 0.5);
  nah(f.giebel, 0); nah(f.drempel, 18); nah(f.dachflaeche, 80);
  nah(dach('sattel', 10, 8, 45, 0, 0.5).dachflaeche, 11 * 9 * Math.SQRT2);   // mit Überstand
});

test('Durchstich mit Dachwand: die Drempelhöhe ist offen, verändert die Wandfläche und erscheint als Rückfrage', () => {
  const el: Element[] = [{ id: 'h', art: 'huelle', name: 'Hülle' }, { id: 'w', art: 'aussenwand', teilVon: 'h', name: 'EG' }, { id: 'dg', art: 'dachwand', teilVon: 'h', name: 'DG' }];
  const fest = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
  const grund = [fest('l', 'w', 'laenge', 36), fest('ho', 'w', 'hoehe', 3), fest('o', 'w', 'oeffnungen_m2', 20), fest('f', 'w', 'fensterbank_m', 15), fest('d', 'h', 'dicke_cm', 30), fest('z', 'h', 'daemmung_cm', 16, 'ziel'),
    fest('b', 'h', 'bauart', 'einschalig'), fest('g', 'h', 'gedaemmt', 'nein'), fest('hl', 'dg', 'haus_laenge', 10), fest('hb', 'dg', 'haus_breite', 8), fest('do', 'dg', 'oeffnungen_m2', 4), fest('df', 'dg', 'fensterbank_m', 3),
    fest('df2', 'h', 'dachform', 'sattel'), fest('dn', 'h', 'dachneigung', 45)];
  const drempel = [0, 0.5, 1, 1.5].map((m, i) => ({ id: `k${i}`, element: 'h', eigenschaft: 'drempel_m', wert: m, stufe: 'D' as const, quelle: 'ohne Statistik: gleich wahrscheinlich angenommen', zustand: 'bestand' as const, gewicht: 0.25 }));
  const offen = rechne(el, [...grund, ...drempel], katalog);
  assert.deepEqual(offen.offen.map((o) => o.name), ['h.drempel_m']); assert.equal(offen.varianten, 4);
  assert.ok(offen.kosten!.bis > offen.kosten!.von); assert.ok(offen.rueckfragen[0]!.name === 'h.drempel_m' && offen.rueckfragen[0]!.gewinn > 0);
  // belegt: 1 m Drempel → EG 36 × 3 − 20 = 88 m², DG Giebel 32 + Drempel 36 − 4 = 64 m²
  const belegt = rechne(el, [...grund, fest('k', 'h', 'drempel_m', 1)], katalog);
  assert.equal(belegt.wahrscheinlichste!.flaeche, 152); assert.equal(belegt.varianten, 1);
});

test('Oberste Geschossdecke: was schon liegt, zählt mit – gedämmt oder nicht bewegt Kosten und U-Wert; ohne Wand kein Gerüst', () => {
  const kat: Katalog = { ...katalog,
    deckendaemmung: (cm) => ({ code: `OGD${cm}`, kurz: `Dämmung oberste Geschossdecke, ${cm} cm`, einheit: 'm2', von: 40 + cm, mittel: 50 + cm, bis: 70 + cm }),
    leistungen: { ...katalog.leistungen, deckendaemmung: { schluessel: 'd', name: 'Decke dämmen', leistungswert: 50 } } };
  const el: Element[] = [{ id: 'h', art: 'huelle', name: 'Hülle' }, { id: 'd', art: 'decke_oben', teilVon: 'h', name: 'Oberste Decke' }];
  const fest = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
  const grund = [fest('l', 'd', 'haus_laenge', 10), fest('b', 'd', 'haus_breite', 8), fest('z', 'h', 'ogd_daemmung_cm', 24, 'ziel')];
  // ungedämmt: 24 cm auf 80 m²; mit 12 cm im Bestand fehlen 12 → die 16-cm-Position; mit 24 cm im Bestand nichts
  const roh = rechne(el, [...grund, fest('g', 'h', 'ogd_gedaemmt', 'nein')], kat);
  assert.deepEqual(roh.lv.amBauteil.map((p) => [p.code, p.menge]), [['OGD24', 80]]); assert.equal(roh.kosten!.mitte, 80 * 74);
  assert.ok(roh.uDeckeBestand!.mitte > 2 && roh.uDeckeZiel!.mitte < 0.15); assert.equal(roh.uBestand, null);
  assert.deepEqual(roh.wahrscheinlichste!.schritte.map((x) => x.name), ['Decke dämmen']);
  const halb = rechne(el, [...grund, fest('g', 'h', 'ogd_gedaemmt', 'ja'), fest('c', 'h', 'ogd_daemmung_cm', 12)], kat);
  assert.deepEqual(halb.lv.amBauteil.map((p) => p.code), ['OGD16']);
  const voll = rechne(el, [...grund, fest('g', 'h', 'ogd_gedaemmt', 'ja'), fest('c', 'h', 'ogd_daemmung_cm', 24)], kat);
  assert.deepEqual(voll.lv.amBauteil, []); assert.equal(voll.kosten!.mitte, 0);
  // unbekannt: Haus von 1975 – 44 % schon gedämmt (sieben Dämmstärken, im Mittel 12,9 cm), 56 % nicht: acht plausible Gebäude, die Frage lohnt sich
  const vor = vorwissenObersteDecke(HK, 'h', 1975), dicke = vor.filter((x) => x.eigenschaft === 'ogd_daemmung_cm');
  assert.ok(Math.abs(dicke.reduce((m, x) => m + Number(x.wert) * x.gewicht!, 0) - 12.9) < 0.1);
  const offen = rechne(el, [...grund, ...vor], kat);
  assert.equal(offen.varianten, 8); assert.ok(offen.kosten!.bis > offen.kosten!.von); assert.equal(offen.rueckfragen[0]!.name, 'h.ogd_gedaemmt');
});

test('Ausgebautes Steildach: zwei Verfahren mit eigenen Positionen, Schritten und U-Werten – als Entscheidung zu vergleichen', () => {
  const P = (code: string, mittel: number, jeTag: number, einheit = 'm2') => ({ code, kurz: code, einheit, von: mittel * 0.8, mittel, bis: mittel * 1.3, jeTag, ...stufeVon(code) });
  const kat: Katalog = { ...katalog,
    vorlagen: { ...katalog.vorlagen, dachschraege: vorlageSchraege }, preis: (code) => ({ S160: P('S160', 104, 20), S200: P('S200', 112, 19), SDICHT: P('SDICHT', 10, 120, 'm'), SANSTRICH: P('SANSTRICH', 8, 200) })[code] ?? katalog.preis(code),
    dach: { innen: { rueckbau: P('RBI', 20, 70) },
      aussen: { cm: 14, fang: P('FANG', 32, 50, 'm'), rueckbau: P('RBA', 36, 68), daemmung: P('PIR', 88, 46), konterlattung: P('KL', 7, 300), lattung: P('DL', 12.5, 170), eindeckung: P('ZIEGEL', 57, 47) } } };
  const el: Element[] = [{ id: 'h', art: 'huelle', name: 'Hülle' }, { id: 'd', art: 'dach', teilVon: 'h', name: 'Dach' }];
  const fest = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
  const grund = [fest('l', 'd', 'haus_laenge', 10), fest('b', 'd', 'haus_breite', 8), fest('f', 'h', 'dachform', 'sattel'), fest('n', 'h', 'dachneigung', 45), fest('g', 'h', 'dach_gedaemmt', 'nein')];
  const flaeche = 80 * Math.SQRT2, lauf = (wie: string) => rechne(el, [...grund, fest('v', 'h', 'dach_verfahren', wie, 'ziel')], kat);
  const ohne = lauf('keine'), innen = lauf('innen'), aussen = lauf('aussen');
  assert.equal(ohne.kosten!.mitte, 0); assert.ok(ohne.uDachBestand!.mitte > 2);
  // von innen: die alte Bekleidung geht, das Neue ist die Vorlage – Dampfbremse und Bekleidung stecken in ihrer Position (vorher zählte die Dampfbremse doppelt)
  assert.deepEqual(innen.lv.amBauteil.map((p) => p.code), ['RBI', 'S160', 'SDICHT', 'SANSTRICH']); assert.ok(Math.abs(innen.kosten!.mitte - flaeche * (20 + 104 + 5 + 8)) < 0.01);
  const dicker = lauf('ZSD 200'); assert.deepEqual([dicker.lv.amBauteil.map((p) => p.code), dicker.uDachZiel!.mitte < innen.uDachZiel!.mitte], [['RBI', 'S200', 'SDICHT', 'SANSTRICH'], true]);
  // … Schicht für Schicht: Die Deckung bleibt, Dämmung und Bekleidung werden ersetzt; von außen ist es umgekehrt
  const was = (d: Durchstich) => d.aenderungen.find((x) => x.bauteil === 'Dach')!.vergleich.schichten.filter((s) => !s.id.startsWith('schraege')).map((s) => `${s.id} ${s.aenderung}`);
  assert.deepEqual(was(innen), ['deckung bleibt', 'zwischen ersetzt', 'dampfbremse neu', 'bekleidung ersetzt']);
  assert.deepEqual(was(aussen), ['deckung ersetzt', 'lattung neu', 'konterlattung neu', 'auf neu', 'zwischen bleibt', 'bekleidung bleibt']);
  assert.deepEqual(aussen.lv.amBauteil.map((p) => p.code), ['FANG', 'RBA', 'PIR', 'KL', 'DL', 'ZIEGEL']); assert.ok(Math.abs(aussen.kosten!.mitte - (20 * 32 + flaeche * 200.5)) < 0.01);
  assert.equal(aussen.wahrscheinlichste!.schritte.length, 6); assert.ok(aussen.tage!.mitte > innen.tage!.mitte / 2);
  // von außen dämmt besser (PIR durchgehend über den Sparren), von innen bleibt der Sparren als Wärmebrücke
  assert.ok(aussen.uDachZiel!.mitte < innen.uDachZiel!.mitte && innen.uDachZiel!.mitte < 0.35 && aussen.uDachZiel!.mitte < 0.2);
  // derselbe Vergleich ohne gespeicherte Entscheidung: über „wahl“ – so stellt die Ansicht die Alternativen nebeneinander
  const offen = [...grund.filter((x) => x.id !== 'g'), ...vorwissenDach(HK, 'h', 1975)];
  const a = rechne(el, offen, kat, { 'h.ziel_dach_verfahren': 'innen' }), b = rechne(el, offen, kat, { 'h.ziel_dach_verfahren': 'aussen' });
  assert.equal(a.varianten, 8); assert.ok(b.kosten!.mitte > a.kosten!.mitte); assert.ok(a.uDachBestand!.bis > a.uDachBestand!.von);
});

test('Drempelhöhe nach Bauepoche: drei Höhen aus der Spanne, als Annahme ausgewiesen', () => {
  const werte = (jahr: number) => vorwissenDrempel(HK, 'h', jahr).map((x) => x.wert);
  assert.deepEqual(werte(1890), [0, 0.25, 0.5]); assert.deepEqual(werte(1975), [0.8, 0.9, 1]); assert.deepEqual(werte(2000), [1, 1.13, 1.25]); assert.deepEqual(werte(2020), [1.25, 1.63, 2]);
  const v = vorwissenDrempel(HK, 'h', 1955);
  assert.ok(v.every((x) => x.stufe === 'D' && Math.abs(x.gewicht! - 1 / 3) < 1e-9)); assert.deepEqual(v.map((x) => x.wert), [0.5, 0.65, 0.8]);
});

test('Rückbau aus dem Katalog: Die Variante findet sich über die Schichtart; was der Abbruch mit abdeckt, zählt nicht noch einmal', () => {
  // in der Art der Rückbau-Vorlagen ab Fassung 2: Bodenaufbau mit Belag und Estrich, Entsorgung nach Material, Analyse nur bei Verdacht
  const boden: VorlageDaten = { fest: [], schichten: [
    { name: 'Belag', optionen: [{ k: '', t: 'Fliesenbelag', teile: [['FL', 1]], std: true, deckt: ['bodenbelag'], material: 'fliesen' }, { k: '', t: 'Parkett', teile: [['PA', 1]], deckt: ['bodenbelag'], material: 'parkett_dielen' }] },
    { name: 'Estrich', optionen: [{ k: '', t: 'Estrich verbleibt', teile: [], std: true }, { k: '', t: 'Estrich bis 6 cm mit Dämmschicht', teile: [['E6', 1]], deckt: ['estrich', 'trennlage', 'trittschalldaemmung'], bis: 6 },
      { k: '', t: 'Estrich bis 10 cm mit Dämmschicht', teile: [['E10', 1]], deckt: ['estrich', 'trennlage', 'trittschalldaemmung'], bis: 10 }] },
    { name: 'Entsorgung', optionen: [{ k: '', t: 'Bauschutt', teile: [['SCHUTT', 0.12]], std: true }, { k: '', t: 'Holz', teile: [['HOLZ', 0.02]], material: 'parkett_dielen' }, { k: '', t: 'asbesthaltiger Kleber', teile: [['ASB', 0.01]], schadstoff: 'asbest' }] },
    { name: 'Analytik', optionen: [{ k: '', t: '', teile: [], std: true }, { k: '', t: 'Asbest-Analyse', teile: [['PROBE', 0.02]], schadstoff: 'asbest' }] },
  ] };
  // Estrich 5 cm: die kleinste Variante, die reicht – sie deckt Trennlage und Dämmschicht mit ab; der Belag wird nicht mitgenommen
  const e5 = rueckbauAus(boden, { art: 'estrich', mass: 5 })!;
  assert.deepEqual(e5.teile, [['E6', 1], ['SCHUTT', 0.12]]); assert.deepEqual(e5.deckt, ['estrich', 'trennlage', 'trittschalldaemmung']);
  assert.deepEqual(rueckbauAus(boden, { art: 'estrich', mass: 8 })!.teile, [['E10', 1], ['SCHUTT', 0.12]]);
  // 12 cm fasst keine Variante: zuständig, aber nicht rechenbar – keine stille Näherung
  assert.equal(rueckbauAus(boden, { art: 'estrich', mass: 12 }), null);
  // das Material wählt Abbruch und Entsorgung
  assert.deepEqual(rueckbauAus(boden, { art: 'bodenbelag', material: 'parkett_dielen' })!.teile, [['PA', 1], ['HOLZ', 0.02]]);
  assert.deepEqual(rueckbauAus(boden, { art: 'bodenbelag', material: 'fliesen' })!.teile, [['FL', 1], ['SCHUTT', 0.12]]);
  // Varianten für einen Schadstoff zählen nur bei diesem Verdacht – dann mit Entsorgung und Analyse
  assert.deepEqual(rueckbauAus(boden, { art: 'bodenbelag', material: 'fliesen' }, ['asbest'])!.teile, [['FL', 1], ['ASB', 0.01], ['PROBE', 0.02]]);
  // für eine Schichtart, die die Vorlage nicht kennt, ist sie nicht zuständig
  assert.equal(rueckbauAus(boden, { art: 'deckung' }), undefined);
});

test('Durchstich: Fasst keine Rückbau-Variante das alte WDVS, fehlt dieser Fall in der Spanne und wird als Lücke gemeldet', () => {
  const el = [{ id: 'h', art: 'huelle' as const, name: 'Hülle' }, { id: 'w', art: 'aussenwand' as const, teilVon: 'h', name: 'Wand' }];
  const fest = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
  const grund = [fest('l', 'w', 'laenge', 40), fest('ho', 'w', 'hoehe', 6), fest('o', 'w', 'oeffnungen_m2', 30), fest('f', 'w', 'fensterbank_m', 20), fest('d', 'h', 'dicke_cm', 30), fest('z', 'h', 'daemmung_cm', 16, 'ziel'), ...vorwissenAussenwand(HK, 'h', 1975, 'nord')];
  // Katalog wie in Fassung 2 ohne „bis 30 cm“: Die Klasse „ab 22 cm“ (angesetzt mit 24 cm) lässt sich bei einschaligem Mauerwerk nicht zurückbauen
  const ohne30: Katalog = { ...katalog, vorlagen: { ...katalog.vorlagen, rueckbauFassade: { ...vorlageRueckbau, schichten: vorlageRueckbau.schichten.map((s) => ({ ...s, optionen: s.optionen.filter((o) => o.bis !== 30) })) } } };
  const voll = rechne(el, grund, katalog), luecke = rechne(el, grund, ohne30);
  assert.equal(voll.varianten, 48); assert.deepEqual(voll.luecken, []); assert.equal(voll.nichtRechenbar, 0);
  assert.equal(luecke.varianten, 47); assert.equal(luecke.luecken.length, 1); assert.match(luecke.luecken[0]!, /Rückbau „WDVS, Dämmung 24 cm“/);
  assert.ok(luecke.nichtRechenbar > 0 && luecke.nichtRechenbar < 0.01); assert.ok(Math.abs(luecke.abgedeckt + luecke.nichtRechenbar - voll.abgedeckt) < 1e-9);
});

// ---- Bestandsaufbauten nach Baualter (Katalog) ----------------------------------------------------------------------------------
const katalogFuer = (klasse: string): Katalog => ({ ...katalog, stoffe: { ...katalog.stoffe, vz: stoff('Vollziegel', 0.81), hb: stoff('Hohlblock', 0.5), ks: stoff('Kalksand-Lochstein', 0.56) },
  bestand: { wand: Object.fromEntries(Object.entries(reich).map(([art, v]) => [art, bestandLesen(v, bauzeit(klasse))])) } });
const haus = [{ id: 'h', art: 'huelle' as const, name: 'Hülle' }, { id: 'w', art: 'aussenwand' as const, teilVon: 'h', name: 'Wand' }];
const belegt = (id: string, e: string, eig: string, wert: string | number, zustand: 'bestand' | 'ziel' = 'bestand') => ({ id, element: e, eigenschaft: eig, wert, stufe: 'A' as const, quelle: 'Test', zustand });
const wandmasse = [belegt('l', 'w', 'laenge', 40), belegt('ho', 'w', 'hoehe', 6), belegt('o', 'w', 'oeffnungen_m2', 30), belegt('f', 'w', 'fensterbank_m', 20)];
const uVon = (lambda: number, cm: number) => 1 / (0.13 + 0.04 + 0.02 / 1 + cm / 100 / lambda + 0.015 / 0.7);

test('Baualter: die neun Klassen der amtlichen Datenaufnahme; eine Klasse ist eine Spanne mit einem Jahr mitten darin; frühere gröbere Angaben werden weiter gelesen', () => {
  assert.equal(BAUALTER.length, 9);
  for (let i = 1; i < BAUALTER.length; i++) assert.equal(BAUALTER[i]!.von, BAUALTER[i - 1]!.bis + 1);
  assert.deepEqual(bauzeit('1958–1968'), { von: 1958, bis: 1968, jahr: 1963 });
  assert.deepEqual(bauzeit('bis 1918'), { von: 0, bis: 1918, jahr: 1910 }); assert.deepEqual(bauzeit('ab 2002'), { von: 2002, bis: 9999, jahr: 2007 });
  assert.deepEqual(bauzeit(1975), { von: 1975, bis: 1975, jahr: 1975 });
  assert.deepEqual(bauzeit('1979–1994'), { von: 1979, bis: 1994, jahr: 1987 }); assert.equal(bauzeit('irgendwann'), null); assert.equal(bauzeit(''), null);
});

test('Abhängige Möglichkeiten: der Stein hängt an der Bauart, die Dicke an Bauart und Stein – die Gewichte ergeben zusammen 1, und nichts wird doppelt gezählt', () => {
  const m = (wert: string | number, gewicht: number) => ({ wert, gewicht });
  const offen: OffeneEigenschaft[] = [{ name: 'bauart', moeglich: [m('einschalig', 0.4), m('fachwerk', 0.6)] },
    { name: 'stein', moeglich: [m('', 1)], nach: { von: ['bauart'], je: { einschalig: [m('Vollziegel', 0.5), m('Hohlblock', 0.5)], fachwerk: [m('Lehm', 1)] } } },
    { name: 'dicke', moeglich: [m(0, 1)], nach: { von: ['bauart', 'stein'], je: { 'einschalig|Vollziegel': [m(24, 0.5), m(36.5, 0.5)], 'einschalig|Hohlblock': [m(30, 1)] } } }];
  const vs = varianten(offen);
  assert.deepEqual(vs.map((v) => [v.werte.bauart, v.werte.stein, v.werte.dicke, Math.round(v.gewicht * 100)]),
    [['fachwerk', 'Lehm', 0, 60], ['einschalig', 'Hohlblock', 30, 20], ['einschalig', 'Vollziegel', 24, 10], ['einschalig', 'Vollziegel', 36.5, 10]]);
  assert.ok(Math.abs(vs.reduce((s, v) => s + v.gewicht, 0) - 1) < 1e-12);
  assert.equal(varianz([{ x: 37651.93, g: 0.25 }, { x: 37651.93, g: 0.25 }, { x: 37651.93, g: 0.5 }]), 0);
  // dieselben Kosten, in anderer Reihenfolge zusammengezählt: Der Rest der Rundung ist keine Unsicherheit
  assert.equal(varianz([{ x: 51497.3, g: 0.4 }, { x: 51497.3 + 7e-12, g: 0.6 }]), 0); assert.ok(varianz([{ x: 51497.3, g: 0.5 }, { x: 51497.4, g: 0.5 }]) > 0);
  // steht die Bauart fest, sind Stein und Dicke gewöhnliche Eigenschaften – oder stehen selbst fest
  assert.deepEqual(loese(offen.slice(1), { bauart: 'fachwerk' }).map((o) => [o.name, o.moeglich.map((x) => x.wert), !!o.nach]), [['stein', ['Lehm'], false], ['dicke', [0], false]]);
  assert.deepEqual(loese(offen.slice(1), { bauart: 'einschalig' }).map((o) => [o.name, o.moeglich.length, !!o.nach]), [['stein', 2, false], ['dicke', 1, true]]);
  assert.equal(varianten(offen.slice(1), 64, { bauart: 'einschalig' }).length, 3);
  // aus Aussagen mit Bedingung: nach den Werten der Bedingung geordnet, mit dem Wert für „sonst“
  const aus = alsOffen('h.daemmung_cm', vorwissenAussenwand(HK, 'h', 1975, 'nord').filter((x) => x.eigenschaft === 'daemmung_cm'), (e) => `h.${e}`);
  assert.deepEqual(aus.nach!.von, ['h.gedaemmt']); assert.deepEqual(aus.moeglich, [{ wert: 0, gewicht: 1 }]); assert.equal(aus.nach!.je.ja!.length, 7);
  // eine Möglichkeit, die nur unter einer Bedingung gilt, gilt nie von selbst – auch als einzige nicht
  const eine = [{ id: 'x', element: 'h', eigenschaft: 'zwischenraum', wert: 'Luftschicht', stufe: 'D' as const, quelle: 'Test', zustand: 'ursprung' as const, gewicht: 1, wenn: [{ eigenschaft: 'bauart', wert: 'zweischalig' }], sonst: '' }];
  assert.equal(geltung(eine, 'h', 'zwischenraum', 'bestand').gilt, null); assert.equal(geltung(eine, 'h', 'zwischenraum', 'bestand').offen, 'unbekannt');
});

test('Bestandsaufbauten: der Katalog wird für die Bauzeit gelesen – üblich ist, was sich mit ihr überschneidet; der Pauschalwert ist der der Zeit', () => {
  const b = bestandLesen(reich.einschalig!, bauzeit('1958–1968')), trag = b.find((s) => s.id === 'trag')!;
  assert.deepEqual(trag.optionen.filter((o) => o.ueblich).map((o) => o.text), ['Hohlblock 24 cm', 'Hohlblock 30 cm', 'Kalksand-Lochstein 24 cm']);
  assert.equal(trag.optionen.find((o) => o.text === 'Hohlblock 30 cm')!.uAmtlich, 1.4);
  assert.equal(bestandLesen(reich.einschalig!, bauzeit('1969–1978')).find((s) => s.id === 'trag')!.optionen.find((o) => o.text === 'Hohlblock 30 cm')!.uAmtlich, 1.0);
  // eine gröbere Angabe („bis 1948“) nimmt alles, was in die Spanne fällt
  assert.equal(bestandLesen(reich.einschalig!, bauzeit('bis 1948')).find((s) => s.id === 'trag')!.optionen.filter((o) => o.ueblich).length, 2);
  // ohne Baustoff rechnet die Schicht mit dem Pauschalwert: R = 1/U − Rsi − Rse
  const lehm = bestandLesen(reich.fachwerk!, bauzeit('bis 1918'))[0]!.optionen[0]!;
  assert.ok(Math.abs(lehm.r! - (1 / 1.5 - 0.17)) < 1e-12); assert.equal(lehm.stoff, undefined);
  // Vorwissen: je Bauart die Steine gleich wahrscheinlich, je Stein die Dicken – als Annahme (Stufe D), „wie gebaut“
  const lib = katalogFuer('1958–1968').bestand.wand, v = vorwissenBestand('h', lib);
  const gew = (eig: string, wert: string | number, bauart: string) => v.find((x) => x.eigenschaft === eig && x.wert === wert && x.wenn![0]!.wert === bauart)?.gewicht;
  assert.equal(gew('wandbaustoff', 'Hohlblock', 'einschalig'), 0.5); assert.equal(gew('wandbaustoff', 'Kalksand-Lochstein', 'einschalig'), 0.5); assert.equal(gew('wandbaustoff', 'Vollziegel', 'einschalig'), undefined);
  assert.equal(gew('dicke_cm', 24, 'einschalig'), 0.5); assert.equal(gew('wandbaustoff', 'Fachwerk ab 1958', 'fachwerk'), 1); assert.equal(gew('zwischenraum', 'Luftschicht', 'zweischalig'), 1);
  assert.ok(v.every((x) => x.stufe === 'D' && x.zustand === 'ursprung' && x.wenn!.length >= 1));
  // die Wand wie gebaut: der Stein nach seinem Wert, die übliche Dicke – oder die festgestellte
  const wie = (werte: Record<string, string | number>) => wandUrsprung(lib.einschalig, (e) => werte[e]);
  assert.deepEqual((wie({ wandbaustoff: 'Hohlblock', dicke_cm: 30 }) as { id: string; text: string }[]).map((l) => `${l.id}: ${l.text}`), ['aussenputz: Außenputz 2 cm', 'trag: Hohlblock 30 cm', 'innenputz: Innenputz 1,5 cm']);
  assert.equal((wie({ wandbaustoff: 'Hohlblock', dicke_cm: 42 }) as { text: string; d?: number }[])[1]!.text, 'Hohlblock 42 cm');
  // ein Stein außerhalb der Bauzeit lässt sich feststellen – er kommt dann aus dem ganzen Katalog
  assert.equal((wie({ wandbaustoff: 'Vollziegel', dicke_cm: 0 }) as { text: string }[])[1]!.text, 'Vollziegel 24 cm');
  assert.match(String(wie({ wandbaustoff: 'Lehm', dicke_cm: 0 })), /gibt es bei dieser Bauart/);
  // die zweischalige Wand: die Schicht zwischen den Schalen heißt nach dem, was sie ist
  assert.deepEqual((wandUrsprung(lib.zweischalig, (e) => ({ zwischenraum: 'Luftschicht', wandbaustoff: 'Hohlblock' } as Record<string, string>)[e]) as { name: string }[]).map((l) => l.name), ['Vormauerschale', 'Luftschicht', 'Hintermauerwerk', 'Innenputz']);
});

test('Durchstich mit Katalog: ein einschaliges Haus von 1958 bis 1968 – Stein und Dicke sind offen, der U-Wert ist eine Spanne, die Rückfrage „Welcher Stein?“ zeigt die Wirkung', () => {
  const k = katalogFuer('1958–1968');
  const grund = [...wandmasse, belegt('b', 'h', 'bauart', 'einschalig'), belegt('g', 'h', 'gedaemmt', 'nein'), belegt('z', 'h', 'daemmung_cm', 16, 'ziel')];
  const d = rechne(haus, grund, k, {}, 'waerme');
  assert.deepEqual(d.offen.map((o) => o.name).sort(), ['h.dicke_cm', 'h.wandbaustoff']); assert.equal(d.varianten, 3); assert.ok(Math.abs(d.abgedeckt - 1) < 1e-9);
  // Hohlblock 24 und 30 cm je ein Viertel, Kalksand-Lochstein 24 cm die Hälfte
  const hb24 = uVon(0.5, 24), hb30 = uVon(0.5, 30), ks24 = uVon(0.56, 24);
  assert.ok(Math.abs(d.uBestand!.von - hb30) < 1e-9 && Math.abs(d.uBestand!.mitte - hb24) < 1e-9 && Math.abs(d.uBestand!.bis - ks24) < 1e-9, JSON.stringify(d.uBestand));
  assert.equal(d.uAmtlich, 1.4);   // der amtliche Pauschalwert der wahrscheinlichsten Wand, zum Vergleich
  // Rückfragen: erst der Stein, dann die Dicke; hinter jeder Antwort der mittlere Wärmeverlust der Hülle (U-Wert mal Fläche)
  const A = d.bauteile.reduce((n, x) => n + x.flaeche, 0); assert.ok(A > 50);
  assert.deepEqual(d.rueckfragen.map((r) => r.name), ['h.wandbaustoff', 'h.dicke_cm']);
  const stein = d.rueckfragen[0]!;
  assert.deepEqual(stein.moeglich.map((m) => [m.wert, m.gewicht]).sort(), [['Hohlblock', 0.5], ['Kalksand-Lochstein', 0.5]]);
  assert.ok(Math.abs(stein.folgen.find((f) => f.wert === 'Hohlblock')!.mittel - A * (hb24 + hb30) / 2) < 1e-6 && Math.abs(stein.folgen.find((f) => f.wert === 'Kalksand-Lochstein')!.mittel - A * ks24) < 1e-6);
  assert.ok(stein.anteil > 0.3 && d.rueckfragen[1]!.anteil > 0.3 && Math.abs(stein.anteil + d.rueckfragen[1]!.anteil - 1) < 1e-9, 'Stein und Dicke erklären zusammen die ganze Streuung');
  assert.match(stein.quelle, /Bestandsaufbauten/);
  assert.deepEqual(d.rueckfragen[1]!.moeglich.map((m) => m.wert), [24, 30]);   // 24 cm in drei Vierteln der Fälle, 30 cm in einem
  // nachgesehen: Kalksand-Lochstein – eine Wand, ein U-Wert
  const ks = rechne(haus, [...grund, belegt('s', 'h', 'wandbaustoff', 'Kalksand-Lochstein')], k);
  assert.equal(ks.varianten, 1); assert.equal(ks.offen.length, 0); assert.ok(Math.abs(ks.uBestand!.mitte - ks24) < 1e-9);
  assert.deepEqual(ks.aenderungen[0]!.vergleich.schichten.filter((x) => x.aenderung === 'bleibt').map((x) => `${x.schicht}: ${x.bestand}`), ['Außenputz: Außenputz 2 cm', 'Mauerwerk: Kalksand-Lochstein 24 cm', 'Innenputz: Innenputz 1,5 cm']);
  // gemessen: 36,5 cm – die Dicke steht fest, der Stein bleibt offen; ein Maß sagt nichts über den Stein
  const dick = rechne(haus, [...grund, belegt('m', 'h', 'dicke_cm', 36.5)], k);
  assert.deepEqual(dick.offen.map((o) => o.name), ['h.wandbaustoff']); assert.equal(dick.varianten, 2);
  assert.ok(Math.abs(dick.uBestand!.von - uVon(0.5, 36.5)) < 1e-9 && Math.abs(dick.uBestand!.bis - uVon(0.56, 36.5)) < 1e-9);
  // die Kosten der Dämmung hängen nicht am Stein – die Rückfrage sagt das, auch bei krummen Mengen (gleiche Werte haben die Varianz 0, nicht einen Rundungsrest)
  assert.ok(rechne(haus, grund, k, {}, 'kosten').rueckfragen.every((r) => r.anteil === 0));
  const krumm = rechne(haus, [...grund.filter((x) => x.eigenschaft !== 'laenge'), belegt('l', 'w', 'laenge', 39.37)], k, {}, 'kosten');
  assert.ok(krumm.kosten!.mitte > 0 && krumm.rueckfragen.length === 2 && krumm.rueckfragen.every((r) => r.anteil === 0), JSON.stringify(krumm.rueckfragen.map((r) => r.anteil)));
});

test('Rechenwerte (Punkt 13): Der Dämmwert einer neuen Dämmung kommt aus dem Wortlaut ihrer Position, der einer vorhandenen aus dem Katalog – eingeblasen gilt der amtliche Wert für Einblasdämmung', async () => {
  const { positionenAus } = await import('../src/module/gebaeudewissen/haus');
  assert.deepEqual(['EPS WLS 035 weiß beschichtet, 100 mm', 'PIR, kaschiert, WLG 023', 'WLS 32', 'Mineralwolle, 160 mm', 'WLS 0351'].map(waermeleitstufe), [0.035, 0.023, 0.032, undefined, undefined]);
  const pos = positionenAus([{ code: 'A', kurz: 'WDVS EPS 032, 16 cm', grundtext: 'Dämmplatten aus EPS (grau) WLS 032, Dicke 16 cm', ep_mittel: '123' }, { code: 'B', kurz: 'Dämmung begehbar, 160 mm', grundtext: 'aus Mineralwolle- bzw. Holzfaserplatten', ep_mittel: 60 }]);
  assert.deepEqual([pos.get('A')!.lambda, 'lambda' in pos.get('B')!], [0.032, false]);
  const k = katalogFuer('1958–1968'), grund = [...wandmasse, belegt('b', 'h', 'bauart', 'zweischalig'), belegt('g', 'h', 'gedaemmt', 'ja'), belegt('c', 'h', 'daemmung_cm', 6), belegt('z', 'h', 'daemmung_cm', 16, 'ziel')];
  const mit = (lambda: number) => rechne(haus, grund, { ...k, stoffe: { ...k.stoffe, [BAUSTOFF.einblasdaemmungAlt]: stoff('Einblasdämmung', lambda) } }, {}, 'waerme').uBestand!.mitte;
  assert.ok(Math.abs(1 / mit(0.05) - 1 / mit(0.04) - (0.06 / 0.05 - 0.06 / 0.04)) < 1e-6, 'die ausgeblasene Luftschicht rechnet mit der Einblasdämmung, nicht mit der gewöhnlichen');
  // nennt die Position keine Wärmeleitstufe, wird nicht mit einer angenommenen gerechnet: Es steht als Lücke da
  const ohne = rechne(haus, grund, { ...k, preis: (code) => { const p = k.preis(code); if (!p) return p; const { lambda: _weg, ...rest } = p; return rest; } });
  assert.ok(ohne.kosten == null && ohne.luecken.some((l) => /WDVS, 16 cm.*keine Wärmeleitstufe/.test(l)), ohne.luecken.join('; '));
});

test('Kerndämmung: Die Luftschicht wird ausgeblasen – ohne Rückbau und ohne Fensterbänke, mit Gerüst; zu schmal, feucht oder einschalig bleibt die Wand', () => {
  const k0 = katalogFuer('1958–1968'), k = { ...k0, preis: (code: string) => (code === KERNDAEMMUNG ? { code, kurz: 'Kerndämmung einblasen, WLS 035', einheit: 'm2', von: 25, mittel: 40, bis: 65, lambda: 0.035 } : k0.preis(code)) };
  const lauf = (mehr: Aussage[], bauart = 'zweischalig', cm = 0) => rechne(haus, [...wandmasse, belegt('b', 'h', 'bauart', bauart), belegt('g', 'h', 'gedaemmt', 'nein'), belegt('dc', 'h', 'daemmung_cm', 0), belegt('z', 'h', 'daemmung_cm', cm, 'ziel'), ...mehr], k, {}, 'waerme');
  const ja = belegt('kd', 'h', 'kerndaemmung', 'ja', 'ziel'), mit = lauf([ja]), codes = (d: typeof mit) => d.lv.amBauteil.map((p) => p.code);
  const kern = mit.lv.amBauteil.find((p) => p.code === KERNDAEMMUNG)!;
  assert.ok(Math.abs(kern.menge - mit.wahrscheinlichste!.flaeche) < 0.01); assert.equal(codes(mit).length, 2, codes(mit).join()); // Kerndämmung und Gerüst
  assert.equal(mit.wahrscheinlichste!.schritte[1]!.name, 'Luftschicht ausblasen');
  // aus der Luftschicht (6 cm) werden 6 cm Dämmung; nachgemessene 8 cm gehen vor
  assert.ok(mit.uZiel!.mitte < 0.55 && mit.uBestand!.mitte > 1, `${mit.uBestand!.mitte} → ${mit.uZiel!.mitte}`);
  const breit = lauf([ja, belegt('lu', 'h', 'luftschicht_cm', 8)]);
  assert.ok(Math.abs(1 / breit.uZiel!.mitte - 1 / mit.uZiel!.mitte - 0.02 / 0.035) < 1e-6);
  // beides zusammen: außen ein WDVS, dazwischen ausgeblasen
  assert.ok(lauf([ja], 'zweischalig', 16).uZiel!.mitte < lauf([], 'zweischalig', 16).uZiel!.mitte);
  for (const nicht of [lauf([ja, belegt('lu', 'h', 'luftschicht_cm', 3)]), lauf([ja, belegt('tr', 'h', 'schalen_trocken', 'nein')]), lauf([ja], 'einschalig')]) { assert.deepEqual(codes(nicht), []); assert.equal(nicht.kosten!.mitte, 0); }
});

test('Dämmstoff der Fassade: Ohne Wahl EPS wie bisher; ein anderer Stoff bringt seine Vorlage mit (kein Brandriegel) und rechnet mit seinem Dämmwert; was es nicht gibt, ist eine Lücke', () => {
  const daemmung = (texte: [string, string][]) => ({ fest: [], schichten: [{ name: 'Untergrund', optionen: [{ k: '', t: 'keine Vorbereitung', teile: [], std: true }] }, { name: 'Dämmung', optionen: texte.map(([t, p]) => ({ k: t, t, teile: [[p, 1]] as [string, number][] })) }] });
  const fassade = fassadenvorlagen((code) => ({ '335.01': vorlageWdvs, '335.02': daemmung([['Mineralwolle-Platte 035, 16 cm', 'MW16'], ['Mineralwolle-Lamelle 041, 16 cm', 'ML16']]), '335.03': daemmung([['Holzfaser auf Massivwand 14 cm', 'HF14'], ['Holzfaser auf Massivwand 16 cm', 'HF16'], ['Holzfaser-Putzträger auf Holzbau 6 cm', 'HB6']]) })[code] ?? null);
  assert.deepEqual(fassadenwahl(fassade).filter((x) => x.wert !== 'eps'), [{ wert: 'mw', text: 'Mineralwolle-Platte 035', staerken: [16] }, { wert: 'lamelle', text: 'Mineralwolle-Lamelle 041', staerken: [16] }, { wert: 'holzfaser', text: 'Holzfaser auf Massivwand', staerken: [14, 16] }]);
  assert.deepEqual([[16, [12, 16]], [22, [12, 16, 24]], [30, [12, 16]], [0, [12]]].map(([cm, l]) => passendeDicke(cm as number, l as number[])), [16, 24, 16, 0]);
  const k0 = katalogFuer('1958–1968'), neu = (code: string, lambda?: number) => ({ code, kurz: code, einheit: 'm2', von: 100, mittel: 140, bis: 180, ...(lambda ? { lambda } : {}) });
  const k = { ...k0, vorlagen: { ...k0.vorlagen, fassade }, stoffe: { ...k0.stoffe, 'bs-wf_040_platte': stoff('Holzfaser', 0.04) }, preis: (code: string) => (({ MW16: neu('MW16', 0.035), ML16: neu('ML16', 0.041), HF14: neu('HF14'), HF16: neu('HF16') }) as Record<string, ReturnType<typeof neu>>)[code] ?? k0.preis(code) };
  const lauf = (stoffwort: string | null, cm = 16) => rechne(haus, [...wandmasse, belegt('b', 'h', 'bauart', 'zweischalig'), belegt('g', 'h', 'gedaemmt', 'nein'), belegt('dc', 'h', 'daemmung_cm', 0), belegt('z', 'h', 'daemmung_cm', cm, 'ziel'), ...(stoffwort ? [belegt('ds', 'h', DAEMMSTOFF, stoffwort, 'ziel')] : [])], k, {}, 'waerme');
  const codes = (d: Durchstich) => d.lv.amBauteil.map((p) => p.code), eps = lauf(null), mw = lauf('mw'), hf = lauf('holzfaser');
  assert.deepEqual([codes(lauf('eps')), lauf('eps').kosten, lauf('eps').uZiel], [codes(eps), eps.kosten, eps.uZiel]);
  assert.ok(codes(mw).includes('MW16') && codes(hf).includes('HF16') && !codes(eps).some((c) => /^(MW|HF)/.test(c)));
  assert.ok(Math.abs(1 / hf.uZiel!.mitte - 1 / mw.uZiel!.mitte - (0.16 / 0.04 - 0.16 / 0.035)) < 1e-6, 'Holzfaser nennt keine Wärmeleitstufe: Es zählt der Baustoff, den ihr Text nennt');
  const dicke = lauf('holzfaser', 22), fremd = lauf('hanf'); assert.ok(dicke.kosten == null && dicke.luecken.some((l) => /Holzfaser.*nicht in 22 cm/.test(l)), dicke.luecken.join('; ')); assert.ok(fremd.kosten == null && fremd.luecken.some((l) => /Hanf.*fehlt im Bauteil-Baukasten/.test(l)), fremd.luecken.join('; '));
});

test('Kerndämmung nur an einem Geschoss: Dort wird ausgeblasen, am übrigen Haus nicht – und umgekehrt; was am Geschoss nicht gesagt ist, gilt wie am Haus', () => {
  const k0 = katalogFuer('1958–1968'), k = { ...k0, preis: (code: string) => (code === KERNDAEMMUNG ? { code, kurz: 'Kerndämmung einblasen, WLS 035', einheit: 'm2', von: 25, mittel: 40, bis: 65, lambda: 0.035 } : k0.preis(code)) };
  const ort = { id: 'og', name: '1. Obergeschoss', beleg: null }, zwei: Element[] = [...haus, { ...haus.find((e) => e.art === 'aussenwand')!, id: 'w2', name: 'Außenwand 1. Obergeschoss', ort }], am = ortElement('og');
  const lauf = (mehr: Aussage[], cm = 0) => rechne(zwei, [...wandmasse, ...wandmasse.map((a) => ({ ...a, id: `${a.id}2`, element: 'w2' })), belegt('b', 'h', 'bauart', 'zweischalig'), belegt('g', 'h', 'gedaemmt', 'nein'), belegt('dc', 'h', 'daemmung_cm', 0), belegt('z', 'h', 'daemmung_cm', cm, 'ziel'), ...mehr], k, {}, 'waerme');
  const menge = (d: Durchstich) => d.lv.amBauteil.filter((p) => p.code === KERNDAEMMUNG).reduce((s, p) => s + p.menge, 0), ganz = lauf([belegt('kd', 'h', 'kerndaemmung', 'ja', 'ziel')]), hier = lauf([belegt('ko', am, 'kerndaemmung', 'ja', 'ziel')]);
  assert.ok(menge(ganz) > 0 && Math.abs(menge(hier) - menge(ganz) / 2) < 0.01, `${menge(hier)} von ${menge(ganz)}`);
  const bild = (d: Durchstich, id: string) => d.bauteile.find((b) => b.element === id)?.teile.some((t) => t.preis.code === KERNDAEMMUNG) ?? false;
  assert.deepEqual([bild(hier, 'w2'), hier.bauteile.filter((b) => b.element !== 'w2' && bild(hier, b.element)).length], [true, 0]);
  // am Haus ja, hier nicht: die andere Hälfte
  const nicht = lauf([belegt('kd', 'h', 'kerndaemmung', 'ja', 'ziel'), belegt('ko', am, 'kerndaemmung', 'nein', 'ziel')]); assert.ok(Math.abs(menge(nicht) - menge(ganz) / 2) < 0.01 && !bild(nicht, 'w2'));
  // die Fassade des Hauses gilt an diesem Geschoss weiter: überall WDVS, ausgeblasen nur hier
  const wdvs = (d: Durchstich) => d.bauteile.filter((b) => b.teile.some((t) => t.art === 'daemmung' && t.preis.code !== KERNDAEMMUNG)).length;
  const beides = lauf([belegt('ko', am, 'kerndaemmung', 'ja', 'ziel')], 16); assert.equal(wdvs(beides), wdvs(lauf([], 16))); assert.ok(Math.abs(menge(beides) - menge(hier)) < 0.01);
  // feuchtes Mauerwerk: auch am Geschoss nicht
  assert.equal(menge(lauf([belegt('ko', am, 'kerndaemmung', 'ja', 'ziel'), belegt('tr', 'h', 'schalen_trocken', 'nein')])), 0);
});

test('Dach und oberste Decke, wie gebaut (Katalog ab Fassung 4): amtlicher Pauschalwert, eine Dämmung verbessert ihn; ohne Maßnahme bleibt er', async () => {
  const { bestandLesen: lies } = await import('../src/module/gebaeudewissen/bestand');
  const op = (w: string, art: string, u: number | null, jahre: [number, number], mehr = {}) => ({ k: `${w} ${jahre[0]}`, t: w, teile: [], w, art, jahre, ...(u ? { u: [[0, u]] } : {}), ...mehr });
  const dach = { fest: [], schichten: [{ id: 'zwischen', name: 'Zwischen den Sparren', eig: 'dachaufbau', optionen: [op('Hohlraum', 'luftschicht', 1.4, [1919, 1968], { stoff: BAUSTOFF.luft, d: 5 }), op('Strohlehmwickel', 'einschub', 2.6, [1860, 1918])] }, { id: 'bekleidung', name: 'Bekleidung innen', optionen: [op('Gipskarton', 'wandbekleidung', null, [0, 9999], { stoff: BAUSTOFF.gipskarton, d: 1.25 })] }] } as unknown as VorlageDaten;
  const decke = { fest: [], schichten: [{ id: 'decke', name: 'Oberste Geschossdecke', eig: 'oberste_decke', optionen: [op('Holzbalken', 'holzbalkendecke', 1, [0, 1957]), op('Stahlbeton', 'stahlbeton', 2.1, [1958, 9999])] }] } as unknown as VorlageDaten;
  const k0 = katalogGanz('1958–1968'), oben = { dach: lies(dach, HK.length ? bauzeit(1965) : null), decke: lies(decke, bauzeit(1965)) }, k: Katalog = { ...k0, bestand: { ...k0.bestand, oben } };
  const el = (art: 'dach' | 'decke_oben'): Element[] => [{ id: 'h', art: 'huelle', name: 'Hülle' }, { id: 'x', art, teilVon: 'h', name: 'Oben' }], mass = [belegt('l', 'x', 'haus_laenge', 10), belegt('br', 'x', 'haus_breite', 8)];
  const d = (cm: number, mehr: Aussage[]) => rechne(el('decke_oben'), [...mass, belegt('z', 'h', 'ogd_daemmung_cm', cm, 'ziel'), belegt('od', 'h', 'oberste_decke', 'Stahlbeton'), ...mehr], k), roh = [belegt('g', 'h', 'ogd_gedaemmt', 'nein'), belegt('c', 'h', 'ogd_daemmung_cm', 0)];
  assert.ok(Math.abs(d(0, roh).uDeckeBestand!.mitte - 2.1) < 1e-9 && Math.abs(d(0, roh).uDeckeZiel!.mitte - 2.1) < 1e-9);
  const mit = d(24, roh); assert.ok(Math.abs(1 / mit.uDeckeZiel!.mitte - 1 / 2.1 - 0.24 / k.stoffe[BAUSTOFF.mineralwolle]!.lambda!) < 1e-6); assert.deepEqual(mit.lv.amBauteil.map((p) => [p.code, p.menge]), [['OGD24', 80]]);
  const bild = mit.bauteile.find((b) => b.art === 'decke_oben')!; assert.deepEqual([bild.bestand!.map((l) => l.text), bild.ziel!.length], [['Stahlbeton'], 2]);
  const steil = (wie: string, aufbau = 'Hohlraum') => rechne(el('dach'), [...mass, belegt('f', 'h', 'dachform', 'sattel'), belegt('n', 'h', 'dachneigung', 38), belegt('g', 'h', 'dach_gedaemmt', 'nein'), belegt('c', 'h', 'dach_daemmung_cm', 0), belegt('a', 'h', 'dachaufbau', aufbau), belegt('z', 'h', 'dach_verfahren', wie, 'ziel')], k);
  assert.deepEqual([steil('keine').uDachBestand!.mitte, steil('keine').uDachZiel!.mitte].map((x) => Math.round(x * 1000) / 1000), [1.4, 1.4]);
  assert.equal(Math.round(steil('keine', 'Strohlehmwickel').uDachBestand!.mitte * 10) / 10, 2.6);
});

test('Durchstich mit Katalog: Fachwerk rechnet mit dem amtlichen Pauschalwert; was der Katalog für eine Bauart nicht kennt, wird als Lücke gemeldet', () => {
  const k = katalogFuer('bis 1918');
  const grund = [...wandmasse, belegt('g', 'h', 'gedaemmt', 'nein'), belegt('z', 'h', 'daemmung_cm', 16, 'ziel')];
  const f = rechne(haus, [...grund, belegt('b', 'h', 'bauart', 'fachwerk')], k, {}, 'waerme');
  assert.deepEqual(f.offen.map((o) => o.name), ['h.wandbaustoff']); assert.equal(f.varianten, 2);
  assert.ok(Math.abs(f.uBestand!.von - 1.5) < 1e-9 && Math.abs(f.uBestand!.bis - 2.0) < 1e-9, JSON.stringify(f.uBestand));
  const lehm = rechne(haus, [...grund, belegt('b', 'h', 'bauart', 'fachwerk'), belegt('s', 'h', 'wandbaustoff', 'Fachwerk mit Lehmausfachung')], k);
  assert.ok(Math.abs(lehm.uZiel!.mitte - 1 / (1 / 1.5 + 0.16 / 0.032 + 0.01 / 0.7)) < 1e-9); assert.equal(lehm.uAmtlich, 1.5);
  // Bauart offen (Häufigkeiten der Erhebung): Holzbau, Platte und Sonstiges kennt dieser Katalog nicht – das fehlt sichtbar in der Spanne
  const offen = rechne(haus, [...grund, ...vorwissenAussenwand(HK, 'h', 1910, 'nord').filter((x) => x.eigenschaft === 'bauart')], k);
  assert.ok(Math.abs(offen.nichtRechenbar - (3.2 + 1.2 + 0.3) / 99.9) < 1e-9, String(offen.nichtRechenbar));   // die Anteile der Erhebung ergeben zusammen 99,9 % assert.ok(offen.luecken.some((l) => /holz/.test(l) && /Bestandsaufbauten/.test(l)));
  assert.deepEqual(offen.rueckfragen.map((r) => r.name).slice(0, 2).sort(), ['h.bauart', 'h.wandbaustoff']); assert.ok(offen.rueckfragen.findIndex((r) => r.name === 'h.bauart') < offen.rueckfragen.findIndex((r) => r.name === 'h.wandbaustoff'));
  // Rückschluss: Steht der Stein fest, bleiben die Bauarten, bei denen es ihn gibt – Vollziegel heißt: gemauert, ein- oder zweischalig
  const vz = rechne(haus, [...grund, ...vorwissenAussenwand(HK, 'h', 1910, 'nord').filter((x) => x.eigenschaft === 'bauart'), belegt('s', 'h', 'wandbaustoff', 'Vollziegel')], k);
  const bauart = vz.rueckfragen.find((r) => r.name === 'h.bauart')!;
  assert.deepEqual(bauart.moeglich.map((m) => m.wert), ['zweischalig', 'einschalig']); assert.equal(vz.nichtRechenbar, 0); assert.deepEqual(vz.luecken, []);
  // zweischalig gibt es Vollziegel sicher (1 von 1), einschalig auch (1 von 1): es bleibt beim Verhältnis der Erhebung, 55,8 : 37,4
  assert.ok(Math.abs(bauart.moeglich[0]!.gewicht - 55.8 / (55.8 + 37.4)) < 1e-9);
  // fehlt ein Baustoff im Katalog der Baustoffe, steht das da – gerechnet wird nicht still mit einem anderen
  const ohne = rechne(haus, [...grund, belegt('b', 'h', 'bauart', 'einschalig')], { ...k, stoffe: { ...k.stoffe, vz: undefined as never } });
  assert.equal(ohne.uBestand, null); assert.ok(ohne.luecken.some((l) => /Baustoff „vz“/.test(l)));
});

test('Baukasten: Schichten des Bestands haben keine Positionen, nennen aber Dicke und Baustoff selbst – sie werden Schichten des Aufbaus', () => {
  const d = vorlageLesen(JSON.stringify(reich.einschalig));
  assert.equal(d.schichten[1]!.eig, 'wandbaustoff'); assert.equal(d.schichten[1]!.eigDicke, 'dicke_cm'); assert.equal(d.schichten[1]!.id, 'trag');
  assert.deepEqual(d.schichten[1]!.optionen[3], { k: 'Hohlblock 30', t: 'Hohlblock 30 cm', teile: [], std: undefined, w: 'Hohlblock', art: 'mauerwerk', stoff: 'hb', d: 30, jahre: [1949, 1978], u: [[0, 1.4], [1969, 1.0]], quelle: 'Test' });
  const { aufbau, schichten } = ausVorlage({ code: 'AW.1', einheit: 'm²' }, d, [0, 3, 0], (kennung) => `id-${kennung}`);
  assert.deepEqual(aufbau, { vorlage: 'AW.1', einheit: 'm2', teile: null });
  assert.deepEqual(schichten, [{ material: 'Außenputz: Außenputz 2 cm', dicke: 2, baustoff: `id-${KALKZEMENT}`, reihe: 1 }, { material: 'Mauerwerk: Hohlblock 30 cm', dicke: 30, baustoff: 'id-hb', reihe: 2 }, { material: 'Innenputz: Innenputz 1,5 cm', dicke: 1.5, baustoff: `id-${BAUSTOFF.innenputz}`, reihe: 3 }]);
  // wie bisher: eine Option ohne Positionen und ohne eigene Angaben („ohne …“) fällt weg
  assert.equal(ausVorlage({ code: 'X', einheit: 'm²' }, vorlageWdvs, [0, 0, 0]).schichten.length, 1);
});

test('Rechenwerte des Programms: Wand, Dach und oberste Decke finden jeden Stoff, den ihre Regeln selbst vergeben – gedämmt wie ungedämmt, für jedes Verfahren', () => {
  // wie in der Ansicht: die Baustoffe des Katalogs – die die Rechnung selbst nennt und die der Bestandsaufbauten. Ein Zugriff auf einen
  // Stoff, den es nicht gibt, bricht hier ab – auch wenn sein Ergebnis gerade nicht gebraucht würde (am 22.12.2026 fehlte die Luftschicht
  // des ungedämmten Dachs, nachdem die Wand sie nicht mehr brauchte)
  const stoffe: Record<string, ReturnType<typeof stoff>> = { vz: stoff('Vollziegel', 0.81), hb: stoff('Hohlblock', 0.5), ks: stoff('Kalksand-Lochstein', 0.56), verblender: stoff('Verblender', 0.96), innenputz: stoff('Kalkgipsputz', 0.7), aussenputz: stoff('Kalkzementputz', 1), luft: stoff('Luftschicht', null, { luft: true }), ...RECHENWERTE };
  const streng = new Proxy(stoffe, { get: (ziel, name) => { if (typeof name === 'string' && !(name in ziel)) throw new Error(`Rechenwert „${name}“ fehlt`); return ziel[name as string]; } });
  const P = (code: string, mittel: number) => ({ code, kurz: code, einheit: 'm2', von: mittel * 0.8, mittel, bis: mittel * 1.3, jeTag: 40, ...stufeVon(code) });
  const k: Katalog = { ...katalogFuer('1958–1968'), stoffe: streng, deckendaemmung: (cm) => P(`OGD${cm}`, 40),
    vorlagen: { ...katalog.vorlagen, dachschraege: vorlageSchraege }, preis: (code) => (/^S(\d|DICHT|ANSTRICH)/.test(code) ? P(code, 50) : katalog.preis(code)),
    dach: { innen: { rueckbau: P('RBI', 20) }, aussen: { cm: 14, fang: P('FANG', 32), rueckbau: P('RBA', 36), daemmung: P('PIR', 88), konterlattung: P('KL', 7), lattung: P('DL', 12.5), eindeckung: P('ZIEGEL', 57) } },
    leistungen: { ...katalog.leistungen, deckendaemmung: { schluessel: 'd', name: 'Oberste Geschossdecke dämmen', leistungswert: 80 } } };
  const el: Element[] = [{ id: 'h', art: 'huelle', name: 'Hülle' }, { id: 'w', art: 'aussenwand', teilVon: 'h', name: 'Wand' }, { id: 'dw', art: 'dachwand', teilVon: 'h', name: 'Dachgeschoss' },
    { id: 'd', art: 'dach', teilVon: 'h', name: 'Dach' }, { id: 'o', art: 'decke_oben', teilVon: 'h', name: 'Oberste Decke' }];
  const grund = [...wandmasse, ...['dw', 'd', 'o'].flatMap((e) => [belegt(`${e}l`, e, 'haus_laenge', 10), belegt(`${e}b`, e, 'haus_breite', 8)]), belegt('dwo', 'dw', 'oeffnungen_m2', 4), belegt('dwf', 'dw', 'fensterbank_m', 3),
    belegt('f', 'h', 'dachform', 'sattel'), belegt('n', 'h', 'dachneigung', 40), ...vorwissenDrempel(HK, 'h', 1963), ...vorwissenAussenwand(HK, 'h', 1963, 'nord'), ...vorwissenDach(HK, 'h', 1963), ...vorwissenObersteDecke(HK, 'h', 1963),
    belegt('z', 'h', 'daemmung_cm', 16, 'ziel'), belegt('zo', 'h', 'ogd_daemmung_cm', 24, 'ziel')];
  for (const wie of ['keine', 'innen', 'aussen']) {
    const d = rechne(el, [...grund, belegt('v', 'h', 'dach_verfahren', wie, 'ziel')], k, {}, 'kosten', 256);
    assert.ok(d.kosten && d.kosten.mitte > 0 && d.varianten > 100, `${wie}: ${JSON.stringify(d.kosten)} ${d.luecken.join('; ')}`);
    for (const u of [d.uBestand, d.uZiel, d.uDachBestand, d.uDachZiel, d.uDeckeBestand, d.uDeckeZiel]) assert.ok(u && u.von > 0 && Number.isFinite(u.bis), wie);
    // Holzbau, Platte und Sonstiges kennt dieser Testkatalog nicht – nur das fehlt in der Spanne
    assert.ok(d.luecken.every((l) => /Bestandsaufbauten/.test(l)), d.luecken.join('; '));
  }
});

// Ein ganzes Haus wie in der Ansicht: Geschosswände, Dachgeschoss, ausgebautes Dach, oberste Decke – alles am Bestand offen
const PD = (code: string, mittel: number) => ({ code, kurz: code, einheit: 'm2', von: mittel * 0.8, mittel, bis: mittel * 1.3, jeTag: 40, ...stufeVon(code) });
const katalogGanz = (klasse: string): Katalog => ({ ...katalogFuer(klasse), stoffe: { ...katalogFuer(klasse).stoffe, aussenputz: stoff('Kalkzementputz', 1) }, deckendaemmung: (cm) => PD(`OGD${cm}`, 40),
  vorlagen: { ...katalog.vorlagen, dachschraege: vorlageSchraege }, preis: (code) => (/^S(\d|DICHT|ANSTRICH)/.test(code) ? PD(code, 50) : katalog.preis(code)),
  dach: { innen: { rueckbau: PD('RBI', 20) }, aussen: { cm: 14, fang: PD('FANG', 32), rueckbau: PD('RBA', 36), daemmung: PD('PIR', 88), konterlattung: PD('KL', 7), lattung: PD('DL', 12.5), eindeckung: PD('ZIEGEL', 57) } },
  leistungen: { ...katalog.leistungen, deckendaemmung: { schluessel: 'd', name: 'Oberste Geschossdecke dämmen', leistungswert: 80 } } });
const ganzesHaus = (waende: number, jahr: number): { el: Element[]; grund: Aussage[] } => {
  const w = Array.from({ length: waende }, (_, i) => `w${i}`);
  return {
    el: [{ id: 'h', art: 'huelle', name: 'Hülle' }, ...w.map((id): Element => ({ id, art: 'aussenwand', teilVon: 'h', name: id })), { id: 'dw', art: 'dachwand', teilVon: 'h', name: 'Dachgeschoss' },
      { id: 'd', art: 'dach', teilVon: 'h', name: 'Dach' }, { id: 'o', art: 'decke_oben', teilVon: 'h', name: 'Oberste Decke' }],
    grund: [...w.flatMap((id) => [belegt(`${id}l`, id, 'laenge', 10), belegt(`${id}h`, id, 'hoehe', 2.9), belegt(`${id}o`, id, 'oeffnungen_m2', 6), belegt(`${id}f`, id, 'fensterbank_m', 5)]),
      ...['dw', 'd', 'o'].flatMap((e) => [belegt(`${e}l`, e, 'haus_laenge', 10), belegt(`${e}b`, e, 'haus_breite', 8)]), belegt('dwo', 'dw', 'oeffnungen_m2', 4), belegt('dwf', 'dw', 'fensterbank_m', 3),
      belegt('f', 'h', 'dachform', 'sattel'), belegt('n', 'h', 'dachneigung', 40), ...vorwissenDrempel(HK, 'h', jahr), ...vorwissenAussenwand(HK, 'h', jahr, 'nord'), ...vorwissenDach(HK, 'h', jahr), ...vorwissenObersteDecke(HK, 'h', jahr),
      belegt('zo', 'h', 'ogd_daemmung_cm', 24, 'ziel'), { ...belegt('v', 'h', 'dach_verfahren', 'keine', 'ziel'), stufe: 'D' as const }],
  };
};
/** Alles, was ein Durchstich liefert – zum Vergleichen zweier Läufe. */
const alles = (d: Durchstich) => JSON.stringify([d.kosten, d.kostenMarkt, d.kostenVon, d.kostenBis, d.tage, d.uBestand, d.uZiel, d.uDachBestand, d.uDachZiel, d.uDeckeBestand, d.uDeckeZiel, d.varianten, d.abgedeckt,
  d.luecken, d.ohnePreis, d.nichtRechenbar, d.lv, d.rueckfragen, d.wahrscheinlichste, d.aenderungen, d.uAmtlich, d.offen, d.entscheidungen, d.fehlt]);

const KEINE_ANLAGEN = { neu: 0, ...Object.fromEntries(Object.keys(ANLAGEN).map((a) => [a, 0])) };
test('Merker: Was sich nicht geändert hat, wird nicht neu gerechnet – eine Antwort zum Dach rechnet nur das Dach, und das Ergebnis ist dasselbe wie ohne Merker', () => {
  const k = katalogGanz('1958–1968'), { el, grund } = ganzesHaus(2, 1963), m = merker(), ziel = belegt('z', 'h', 'daemmung_cm', 16, 'ziel');
  const lauf = (mehr: Aussage[], wahl: Record<string, string> = {}, mit = true) => rechne(el, [...grund, ...mehr], k, wahl, 'kosten', 256, mit ? m : undefined);
  const gleich = (mehr: Aussage[], wahl: Record<string, string> = {}) => assert.equal(alles(lauf(mehr, wahl)), alles(lauf(mehr, wahl, false)));
  gleich([ziel]); assert.deepEqual(m.gerechnet, { wand: 1, decke: 1, dach: 1, fenster: 0, unten: 0, ...KEINE_ANLAGEN });
  // derselbe Stand noch einmal: nichts wird gerechnet – auch die Lücken des Katalogs (Holzbau, Platte, Sonstiges fehlen hier) stehen wieder da
  const wieder = lauf([ziel]); assert.deepEqual(m.gerechnet, { wand: 1, decke: 1, dach: 1, fenster: 0, unten: 0, ...KEINE_ANLAGEN }); assert.ok(wieder.luecken.length > 0 && wieder.luecken.every((l) => /Bestandsaufbauten/.test(l)));
  // eine Antwort zum Dach: Wände und Decke bleiben stehen
  const dachAntwort = [ziel, belegt('dg', 'h', 'dach_gedaemmt', 'ja'), belegt('dd', 'h', 'dach_daemmung_cm', 10)];
  gleich(dachAntwort); assert.deepEqual(m.gerechnet, { wand: 1, decke: 1, dach: 2, fenster: 0, unten: 0, ...KEINE_ANLAGEN });
  // die Wege fürs Dach nebeneinander (über „wahl“): Jeder rechnet nur das Dach
  for (const wie of ['innen', 'aussen']) gleich(dachAntwort, { 'h.ziel_dach_verfahren': wie });
  assert.deepEqual(m.gerechnet, { wand: 1, decke: 1, dach: 4, fenster: 0, unten: 0, ...KEINE_ANLAGEN });
  // dieselben Wege in einem Aufruf: Der Rechenkern stellt sie selbst nebeneinander – hier kommt alles aus dem Merker
  const wege = lauf(dachAntwort).wege('h.ziel_dach_verfahren', ['keine', 'innen', 'aussen']);
  assert.deepEqual(m.gerechnet, { wand: 1, decke: 1, dach: 4, fenster: 0, unten: 0, ...KEINE_ANLAGEN });
  for (const w of wege) { const voll = lauf(dachAntwort, { 'h.ziel_dach_verfahren': String(w.wert) }, false); assert.deepEqual([w.kosten, w.kostenMarkt, w.tage, w.uDachZiel, w.uZiel, w.uDeckeZiel], [voll.kosten, voll.kostenMarkt, voll.tage, voll.uDachZiel, voll.uZiel, voll.uDeckeZiel]); }
  assert.ok(wege[2]!.kosten!.mitte > wege[1]!.kosten!.mitte && wege[1]!.kosten!.mitte > wege[0]!.kosten!.mitte);
  // ohne Merker rechnet derselbe Aufruf die Wege selbst – mit demselben Ergebnis
  assert.deepEqual(lauf(dachAntwort, {}, false).wege('h.ziel_dach_verfahren', ['innen']).map((w) => w.kosten), [wege[1]!.kosten]);
  // für eine unbekannte Tatsache des Bestands gibt es keine Wege – dafür stehen die Rückfragen mit dem, was jede Antwort bedeutet
  assert.deepEqual(lauf(dachAntwort).wege('h.bauart', ['einschalig']), []);
  // eine Antwort zur Wand: nur die Wände
  gleich([...dachAntwort, belegt('ba', 'h', 'bauart', 'einschalig')]); assert.deepEqual(m.gerechnet, { wand: 2, decke: 1, dach: 4, fenster: 0, unten: 0, ...KEINE_ANLAGEN });
  // zurück auf den Stand davor: Der ist noch gemerkt
  gleich(dachAntwort); assert.deepEqual(m.gerechnet, { wand: 2, decke: 1, dach: 4, fenster: 0, unten: 0, ...KEINE_ANLAGEN });
  // eine Antwort zur Decke: nur die Decke
  gleich([...dachAntwort, belegt('og', 'h', 'ogd_gedaemmt', 'nein')]); assert.deepEqual(m.gerechnet, { wand: 2, decke: 2, dach: 4, fenster: 0, unten: 0, ...KEINE_ANLAGEN });
  // ein anderer Katalog: alles neu – und was dort fehlt (die Position für den Altputz), wird auch aus dem Merker heraus wieder gemeldet
  const ohneAlt: Katalog = { ...k, preis: (code) => (code === 'ALT' ? null : k.preis(code)) };
  const erster = rechne(el, [...grund, ziel], ohneAlt, {}, 'kosten', 256, m), zweiter = rechne(el, [...grund, ziel], ohneAlt, {}, 'kosten', 256, m);
  assert.deepEqual(m.gerechnet, { wand: 3, decke: 3, dach: 5, fenster: 0, unten: 0, ...KEINE_ANLAGEN }); assert.deepEqual(erster.ohnePreis, ['ALT']); assert.equal(alles(zweiter), alles(erster));
});

test('Tempo, ganzes Haus wie in der Ansicht: 16 Wände, Dachgeschoss, Dach und Decke, alles offen – ein Klick mit den drei Wegen fürs Dach bleibt deutlich unter 50 ms', () => {
  const k = katalogGanz('1958–1968'), { el, grund } = ganzesHaus(16, 1963), m = merker();
  // wie die Ansicht: ein Lauf mit allen Spannen und Rückfragen, dazu die drei Wege fürs Dach nebeneinander
  const klick = (mehr: Aussage[]) => {
    const d = rechne(el, [...grund, ...mehr], k, {}, 'kosten', 256, m);
    for (const w of d.wege('h.ziel_dach_verfahren', ['keine', 'innen', 'aussen'])) void [w.kosten?.mitte, w.kostenMarkt?.von, w.kostenMarkt?.bis, w.uDachZiel, w.tage?.mitte];
    void [d.kosten, d.kostenMarkt, d.kostenVon, d.kostenBis, d.tage, d.uBestand, d.uZiel, d.uDachBestand, d.uDachZiel, d.uDeckeBestand, d.uDeckeZiel, d.rueckfragen.length, d.lv, d.wahrscheinlichste];
    return d;
  };
  const ziel = (cm: number) => belegt('z', 'h', 'daemmung_cm', cm, 'ziel');
  const erster = klick([ziel(16)]);
  assert.ok(erster.varianten > 1000, String(erster.varianten));   // die Wände schöpfen ihre Grenze aus
  // Gemessen wird jeweils der schnellste von drei gleichartigen Klicks, keiner davon aus dem Merker – eine Pause des Rechners (Aufräumen
  // des Speichers, Nachbarlast auf dem Build-Rechner) soll die Prüfung nicht kippen, eine langsamere Rechnung schon.
  const zeit = (f: () => void) => { const t = performance.now(); f(); return performance.now() - t; };
  // der schwerste Klick: die Dämmstärke des Ziels ändert sich – alle Zustände der Wände rechnen neu
  const wand = Math.min(...[18, 20, 14].map((cm) => zeit(() => klick([ziel(cm)]))));
  assert.equal(m.gerechnet.wand, 4);
  // eine Antwort zum Dach: Die Wände bleiben stehen
  const dachZeit = Math.min(...[4, 8, 12].map((cm) => zeit(() => klick([ziel(14), belegt('dg', 'h', 'dach_gedaemmt', 'ja'), belegt('dd', 'h', 'dach_daemmung_cm', cm)]))));
  assert.equal(m.gerechnet.wand, 4); assert.ok(m.gerechnet.dach >= 9, String(m.gerechnet.dach));
  assert.ok(wand < 50 && dachZeit < 50, `Wand ${wand.toFixed(1)} ms, Dach ${dachZeit.toFixed(1)} ms`);
});

// ---------- Generator: aus dem wahrscheinlichsten Gebäude die Zeilen des Gebäudemodells ----------
const stoffquelle = (k: Katalog) => ({ baustoffId: (kennung: string) => (['vz', 'hb', 'ks'].includes(kennung) ? `id-${kennung}` : null), lambda: (stoff: string) => k.stoffe[stoff]?.lambda ?? null });
/** Was die Zeilen kosten: je Bauteil (ohne Bestand) Menge × Σ Faktor × Preis der Positionen seines Aufbaus – so rechnet die Kostenberechnung. */
// Bauteile (ohne Bestand) und Leistungen: Beide tragen Menge und Aufbau mit Positionen – so rechnen Kosten und Ausschreibung
const kostenDerZeilen = (soll: Soll, k: Katalog, d: Durchstich) => [...soll.bauteile.filter((b) => b.werte.zustand !== 'bestand' && !soll.leistungen.some((l) => l.werte.art === 'herstellen' && l.bauteil === b.kennung)), ...soll.leistungen].reduce((summe, b) => {
  const a = soll.aufbauten.find((x) => x.kennung === b.aufbau);
  // der Preis einer Position: aus den Baudaten – Gerüst, Fensterbank, Dach und Decke bringt der Testkatalog als fertige Positionen mit
  const preis = (code: string) => (d.wahrscheinlichste!.teile.find((t) => t.preis.code === code)?.preis ?? k.preis(code)!).mittel;
  const ep = (a?.schichten ?? []).flatMap((x) => (x.werte.teile ? (JSON.parse(String(x.werte.teile)) as [string, number][]) : [])).reduce((e, [code, faktor]) => e + faktor * preis(code), 0);
  return summe + Number(b.werte.menge) * ep;
}, 0);

test('Generator: Aus dem wahrscheinlichsten Gebäude werden Bauteile mit Aufbauten – je Kostengruppe eine Zeile, und sie kosten dasselbe wie die Rechnung', () => {
  const k = katalogGanz('1958–1968'), { el, grund } = ganzesHaus(2, 1963);
  const fest = [belegt('ba', 'h', 'bauart', 'einschalig'), belegt('ws', 'h', 'wandbaustoff', 'Hohlblock'), belegt('di', 'h', 'dicke_cm', 30), belegt('ge', 'h', 'gedaemmt', 'nein'), belegt('dr', 'h', 'drempel_m', 1),
    belegt('dg', 'h', 'dach_gedaemmt', 'nein'), belegt('og', 'h', 'ogd_gedaemmt', 'nein')];
  const d = rechne(el, [...grund, ...fest, belegt('z', 'h', 'daemmung_cm', 16, 'ziel'), belegt('v2', 'h', 'dach_verfahren', 'aussen', 'ziel')], k, {}, 'kosten', 256);
  assert.equal(d.varianten, 1);
  const soll = sollAus('h', d.bauteile, stoffquelle(k));
  assert.deepEqual(soll.aufbauten.map((a) => a.kennung), ['gw:wand:bestand', 'gw:wand:ziel', 'gw:geruest', 'gw:fensterbank', 'gw:o:ziel', 'gw:d:bestand', 'gw:d:ziel', 'gw:d:rueckbau', 'gw:d:fang']);
  // das geplante Dach Schicht für Schicht, von außen: Positionen an den neuen, was bleibt ohne; Dicke und Rechenwert für den U-Wert
  assert.deepEqual(soll.aufbauten.find((a) => a.kennung === 'gw:d:ziel')!.schichten.map((x) => [x.kennung, x.werte.dicke, x.werte.teile]), [['deckung', null, '[["ZIEGEL",1]]'], ['lattung', null, '[["DL",1]]'], ['konterlattung', null, '[["KL",1]]'], ['auf', 14, '[["PIR",1]]'], ['zwischen', 5, null], ['bekleidung', 1.25, null]]);
  // heute: die drei Schichten aus dem Katalog der Bestandsaufbauten, mit Dicke und Baustoff, ohne Positionen
  const heute = soll.aufbauten[0]!;
  assert.equal(heute.werte.name, 'Außenwand im Bestand: Hohlblock 30 cm');
  assert.deepEqual(heute.schichten.map((x) => [x.kennung, x.werte.material, x.werte.dicke, x.werte.baustoff, x.werte.teile]),
    [['aussenputz', 'Außenputz: Außenputz 2 cm', 2, null, null], ['trag', 'Mauerwerk: Hohlblock 30 cm', 30, 'id-hb', null], ['innenputz', 'Innenputz: Innenputz 1,5 cm', 1.5, null, null]]);
  assert.equal(heute.schichten[0]!.werte.lambda, k.stoffe.aussenputz!.lambda);   // ein Baustoff, den der Katalog hier nicht mit Kennung führt: sein Rechenwert steht an der Schicht
  // danach: alle Schichten für den U-Wert – Positionen nur an den neuen
  const danach = soll.aufbauten[1]!;
  assert.deepEqual(danach.schichten.slice(-3).map((x) => [x.kennung, x.werte.teile]), [['aussenputz', null], ['trag', null], ['innenputz', null]]);
  assert.ok(danach.schichten.slice(0, -3).length >= 2 && danach.schichten.slice(0, -3).some((x) => /WDVS16/.test(String(x.werte.teile)) && x.werte.dicke === 16));
  // je Wand eine Zeile im Bestand (kostet nichts) und eine für das Neue (KG 335); Gerüst 392, Fensterbänke 334, Dach 363 mit Fang 392, Decke 353
  assert.deepEqual(soll.bauteile.map((b) => [b.kennung, b.werte.zustand, b.kg, b.aufbau]), [
    ['gw:w0:bestand', 'bestand', null, 'gw:wand:bestand'], ['gw:w0:ziel', '', null, 'gw:wand:ziel'], ['gw:w1:bestand', 'bestand', null, 'gw:wand:bestand'], ['gw:w1:ziel', '', null, 'gw:wand:ziel'],
    ['gw:dw:bestand', 'bestand', null, 'gw:wand:bestand'], ['gw:dw:ziel', '', null, 'gw:wand:ziel'],
    ['gw:o:bestand', 'bestand', null, null], ['gw:o:ziel', '', null, 'gw:o:ziel'], ['gw:d:bestand', 'bestand', null, 'gw:d:bestand'], ['gw:d:ziel', '', null, 'gw:d:ziel']]);
  // das Bauteil ist der körperliche Teil; was an ihm herzustellen ist, steht als Leistung mit der Kostengruppe (Plan-Dokument, Punkt 21)
  assert.deepEqual(soll.leistungen.filter((l) => l.werte.art === 'herstellen').map((l) => [l.kennung, l.kg, l.aufbau, l.bauteil, l.werte.menge === soll.bauteile.find((b) => b.kennung === l.bauteil)!.werte.menge]), [
    ['gw:w0:herstellen', '335', 'gw:wand:ziel', 'gw:w0:ziel', true], ['gw:w1:herstellen', '335', 'gw:wand:ziel', 'gw:w1:ziel', true], ['gw:dw:herstellen', '335', 'gw:wand:ziel', 'gw:dw:ziel', true],
    ['gw:o:herstellen', '353', 'gw:o:ziel', 'gw:o:ziel', true], ['gw:d:herstellen', '363', 'gw:d:ziel', 'gw:d:ziel', true]]);
  // Gerüst, Fensterbänke und Dachfang sind keine Bauteile, sondern Leistungen (Plan-Dokument, Punkt 9) – mit Kostengruppe, Rechenweg und,
  // wo die Menge aus einem Bauteil kommt, diesem Bauteil
  assert.deepEqual(soll.leistungen.filter((l) => l.werte.art !== 'herstellen').map((l) => [l.kennung, l.werte.art, l.kg, l.aufbau, l.bauteil, l.werte.einheit]), [
    ['gw:geruest', 'geruest', '392', 'gw:geruest', null, 'm2'], ['gw:fensterbank', 'anschluss', '334', 'gw:fensterbank', null, 'm'], ['gw:d:rueckbau', 'rueckbau', '394', 'gw:d:rueckbau', 'gw:d:bestand', 'm2'], ['gw:d:fang', 'geruest', '392', 'gw:d:fang', 'gw:d:bestand', 'm']]);
  assert.ok(soll.leistungen.every((l) => l.werte.gebaeude === 'h' && String(l.werte.rechenweg).length > 5 && Number(l.werte.menge) > 0));
  assert.ok(soll.bauteile.every((b) => b.werte.gebaeude === 'h') && soll.aufbauten.every((a) => a.werte.gebaeude === 'h'));   // zu welchem Gebäude die Zeilen gehören
  // an Element und Kennung wird jede Zeile wiedergefunden: Die Kennung gibt es je Hülle einmal, die einer Schicht je Aufbau einmal
  const einmal = (k: string[]) => new Set(k).size === k.length;
  assert.ok(einmal(soll.bauteile.map((b) => b.kennung)) && einmal(soll.aufbauten.map((a) => a.kennung)) && soll.aufbauten.every((a) => einmal(a.schichten.map((x) => x.kennung))));
  assert.equal(soll.bauteile[0]!.werte.menge, 10 * 2.9 - 6); assert.ok(!soll.bauteile.some((b) => b.kennung === 'gw:fensterbank'));
  // die Zeilen kosten, was die Rechnung sagt (Mengen auf Cent gerundet)
  const rechnung = d.wahrscheinlichste!.kosten.mittel;
  assert.ok(Math.abs(kostenDerZeilen(soll, k, d) - rechnung) < rechnung * 1e-4, `${kostenDerZeilen(soll, k, d)} statt ${rechnung}`);

  // ein altes WDVS geht vor dem neuen: eigener Aufbau „Rückbau“, je Wand eine Zeile im Zustand Abbruch (KG 394) – und wieder dieselbe Summe
  const alt = rechne(el, [...grund, ...fest.filter((x) => x.id !== 'ge'), belegt('ge', 'h', 'gedaemmt', 'ja'), belegt('gd', 'h', 'daemmung_cm', 6), belegt('z', 'h', 'daemmung_cm', 16, 'ziel')], k, {}, 'kosten', 256);
  const mitRueckbau = sollAus('h', alt.bauteile, stoffquelle(k));
  const rb = mitRueckbau.aufbauten.find((a) => a.kennung === 'gw:wand:rueckbau')!;
  assert.ok(rb.schichten.length >= 1 && rb.schichten.every((x) => /^Rückbau: /.test(String(x.werte.material)) && x.werte.teile));
  assert.deepEqual(mitRueckbau.leistungen.filter((l) => l.werte.art === 'rueckbau').map((l) => [l.kennung, l.kg, l.bauteil]), [['gw:w0:rueckbau', '394', 'gw:w0:bestand'], ['gw:w1:rueckbau', '394', 'gw:w1:bestand'], ['gw:dw:rueckbau', '394', 'gw:dw:bestand']]);
  assert.ok(!mitRueckbau.bauteile.some((b) => b.werte.zustand === 'abbruch'));
  assert.ok(Math.abs(kostenDerZeilen(mitRueckbau, k, alt) - alt.wahrscheinlichste!.kosten.mittel) < alt.wahrscheinlichste!.kosten.mittel * 1e-4, `${kostenDerZeilen(mitRueckbau, k, alt)} statt ${alt.wahrscheinlichste!.kosten.mittel}`);
  // die alte Dämmung steht im Bestand als Schicht mit ihrem Rechenwert, im Ziel nicht mehr
  assert.ok(mitRueckbau.aufbauten[0]!.schichten.some((x) => x.kennung === 'daemmung' && x.werte.dicke === 6 && x.werte.lambda === k.stoffe[BAUSTOFF.daemmungAlt]!.lambda));
  assert.ok(!mitRueckbau.aufbauten.find((x) => x.kennung === 'gw:wand:ziel')!.schichten.some((x) => x.kennung === 'daemmung'));

  // nichts vor: nur der Bestand – keine Zeile, die etwas kostet
  const bleibt = sollAus('h', rechne(el, [...grund, ...fest, belegt('z', 'h', 'daemmung_cm', 0, 'ziel'), belegt('zo2', 'h', 'ogd_daemmung_cm', 0, 'ziel')].filter((x) => x.id !== 'zo'), k, {}, 'kosten', 256).bauteile, stoffquelle(k));
  assert.deepEqual(bleibt.aufbauten.map((a) => a.kennung), ['gw:wand:bestand', 'gw:d:bestand']); assert.ok(bleibt.bauteile.every((b) => b.werte.zustand === 'bestand'));
});

test('Plan wirkt im Gebäudewissen (Konzept, Ebene 1; 24.12.2026): Maße der Außenwände aus dem Plan lösen die Schätzung ab, die Schätzung bleibt als überholt; das Geplante hängt an der Wand aus dem Plan', async () => {
  const { planmasse, zeigtGanzes } = await import('../src/module/gebaeudewissen/plan');
  const { geltung, schwaechster } = await import('../src/module/gebaeudewissen/aussagen');
  const b = (id: string, werte: Werte, beleg: Record<string, string> = { flaeche: 'ifc', menge: 'ifc', laenge: 'ifc' }) => ({ id, werte, beleg });
  const geschosse = [{ id: 'eg', werte: { ebene: 0 } }, { id: 'og', werte: { ebene: 1 } }, { id: 'kg', werte: { ebene: -1 } }];
  const teile = [
    b('w1', { art: 'aussenwand', geschoss: 'eg', name: 'Außenwand Süd', flaeche: 26, zustand: 'bestand', kennung: 'ifc-1' }), b('w2', { art: 'aussenwand', geschoss: 'eg', name: 'Außenwand Nord', menge: 30, einheit: 'm2', zustand: 'bestand' }),
    b('f1', { art: 'fenster', geschoss: 'eg', laenge: 1.2, hoehe: 1.4, menge: 3, einheit: 'stk', zustand: 'bestand' }),
    b('w3', { art: 'aussenwand', geschoss: 'og', name: 'Außenwand OG', flaeche: 20, zustand: 'bestand' }), b('w4', { art: 'aussenwand', geschoss: 'og', name: 'ohne Fläche', zustand: 'bestand' }),   // eine Wand ohne Fläche: Die Ebene zählt nicht
    b('g1', { art: 'aussenwand', geschoss: 'eg', flaeche: 99, zustand: 'bestand', kennung: 'gw:wand.eg:bestand' }), b('s1', { art: 'aussenwand', geschoss: 'eg', flaeche: 99, zustand: 'bestand', kennung: 'assistent:aw' }),   // geführt, geschätzt: kein Plan
    b('n1', { art: 'aussenwand', geschoss: 'eg', flaeche: 99, zustand: '' }), b('k1', { art: 'aussenwand', geschoss: 'kg', flaeche: 40, zustand: 'bestand' }),   // nur geplant; Keller
  ];
  const plan = planmasse(teile, geschosse, new Set(['ifc']));
  // zeigt die Quelle nur einen Teil (die Wände einer Wohnung) oder ist es eine einzelne Wand von Hand, lösen sie die Schätzung nicht ab: nicht alle Wände des Geschosses
  { const nurTeil = planmasse(teile, geschosse, new Set()); assert.deepEqual([nurTeil.ebenen.size, [...nurTeil.teile.entries()].map(([e, x]) => [e, x.waende.map((w) => w.id)])], [0, [[0, ['w1', 'w2']], [1, ['w3']]]]); }
  // zwei Gebäude in einer Version: Zu welchem eine Wand gehört, sagt ihr Geschoss – was in keinem steht, gehört nur zu dem einzigen
  { const { planVon } = await import('../src/module/gebaeudewissen/plan'), w = (id: string, geschoss: string | null) => b(id, { art: 'aussenwand', geschoss }), g2 = [{ id: 'e1', werte: { ebene: 0, gebaeude: 'A' } }, { id: 'e2', werte: { ebene: 0, gebaeude: 'B' } }], alle = [w('1', 'e1'), w('2', 'e2'), w('3', null)];
    assert.deepEqual([planVon(alle, g2, 'B', false).bauteile.map((x) => x.id), planVon(alle, g2, 'B', false).geschosse.map((x) => x.id), planVon(alle, g2, 'A', true).bauteile.length], [['2'], ['e2'], 3]); }
  assert.equal(planmasse([b('h1', { art: 'aussenwand', geschoss: 'eg', flaeche: 12, zustand: 'bestand' }, { flaeche: 'hand' })], geschosse, new Set(['ifc'])).ebenen.size, 0);
  // „das ganze Gebäude“ sagt der neueste Stand einer Datei – auch für das, was unverändert am älteren steht
  { const bel = belegeAusZeilen([{ id: 'alt', werte: { stufe: 'B', quelle: 'a.ifc', umfang: 'teil' } }, { id: 'neu', werte: { stufe: 'B', quelle: 'a2.ifc', umfang: 'ganz', loest_ab: 'alt' } }, { id: 'hand', werte: { stufe: 'A', quelle: 'Aufmaß' } },
      { id: 'x1', werte: { stufe: 'B', quelle: 'b.ifc', umfang: 'ganz' } }, { id: 'x2', werte: { stufe: 'B', quelle: 'b2.ifc', umfang: 'teil', loest_ab: 'x1' } }]);
    assert.deepEqual([...zeigtGanzes(bel)].sort(), ['alt', 'neu']); }
  assert.deepEqual([[...plan.ebenen.keys()], plan.dach], [[0], []]);
  const eg = plan.ebenen.get(0)!;
  assert.deepEqual([eg.waende.map((w) => [w.id, w.flaeche, w.beleg]), Math.round(eg.fenster! * 100) / 100, eg.fensterBeleg], [[['w1', 26, 'ifc'], ['w2', 30, 'ifc']], 5.04, 'ifc']);
  // der schwächste Beleg der Eingänge; fehlt einem Eingang der Beleg, steht am Ergebnis keiner; bei gleicher Stufe der erste
  { const st = (id: string) => ({ a: 'A', b: 'B', b2: 'B', c: 'C' } as const)[id as 'a']; assert.deepEqual([schwaechster(['a', 'c', 'b'], st), schwaechster(['b2', 'b', 'a'], st), schwaechster(['a', null], st), schwaechster(['a', 'weg'], st), schwaechster([], st)], ['c', 'b2', null, null, null]); }

  // im Haus für die Rechnung: Fläche und Öffnungen des Erdgeschosses aus dem Plan (Stufe B) gelten; die Schätzung (C) steht als überholt daneben
  const g = { wohnflaeche: 180, geschosszahl: 2, dach_oben: 'kalt', dachform: 'sattel', nutzung: 'efh' };
  const zeilen: { id: string; werte: Werte }[] = [{ id: 'a1', werte: { gebaeude: 'H', eigenschaft: 'baujahr', wort: '1958–1968', zustand: 'bestand', beleg: 'angabe' } }];
  const belege = belegeAusZeilen([{ id: 'angabe', werte: { stufe: 'B', quelle: 'Auskunft', methode: 'angabe' } }, { id: 'ifc', werte: { stufe: 'B', quelle: 'Bestand.ifc', methode: 'plan' } }]);
  const wand = katalogFuer('1958–1968').bestand;
  const ohne = hausAus(g, 'H', zeilen, belege, wand, HK)!, mit = hausAus(g, 'H', zeilen, belege, wand, HK, plan)!;
  const eid = mit.elemente.find((e) => e.art === 'aussenwand')!.id;
  const gl = geltung(mit.aussagen, eid, 'flaeche_m2', 'bestand'), go = geltung(mit.aussagen, eid, 'oeffnungen_m2', 'bestand');
  assert.deepEqual([gl.gilt!.wert, gl.gilt!.stufe, gl.gilt!.quelle, gl.gilt!.beleg, gl.ueberholt.map((x) => x.stufe), go.gilt!.wert, go.gilt!.stufe], [56, 'B', 'Bestand.ifc', 'ifc', ['C'], 5.04, 'B']);
  assert.ok(!mit.aussagen.some((x) => x.element === eid && ['laenge', 'hoehe'].includes(x.eigenschaft)), 'nach Länge und Höhe fragt die Rechnung hier nicht mehr');
  assert.deepEqual([[...ohne.planTeile.keys()], [...mit.planTeile.keys()], mit.planTeile.get(eid)!.map((w) => w.id)], [[], [eid, 'wand.geschoss:1.plan'], ['w1', 'w2']]);
  assert.equal(geltung(mit.aussagen, 'wand.geschoss:1', 'geschossanteil', 'bestand').gilt!.stufe, 'C');   // im Obergeschoss zählt die Wand mit Fläche, der Rest folgt weiter aus der Wohnfläche
});

test('Generator mit Wänden aus dem Plan: kein eigenes Bestands-Bauteil – das geplante Bauteil und der Rückbau je Wand aus dem Plan, mit ihrer Fläche', () => {
  const k = katalogGanz('1958–1968'), { el, grund } = ganzesHaus(2, 1963);
  const fest = [belegt('ba', 'h', 'bauart', 'einschalig'), belegt('ws', 'h', 'wandbaustoff', 'Hohlblock'), belegt('di', 'h', 'dicke_cm', 30), belegt('ge', 'h', 'gedaemmt', 'ja'), belegt('gd', 'h', 'daemmung_cm', 6), belegt('dr', 'h', 'drempel_m', 1),
    belegt('dg', 'h', 'dach_gedaemmt', 'nein'), belegt('og', 'h', 'ogd_gedaemmt', 'nein')];
  const d = rechne(el, [...grund, ...fest, belegt('z', 'h', 'daemmung_cm', 16, 'ziel')], k, {}, 'kosten', 256);
  const ohne = sollAus('h', d.bauteile, stoffquelle(k));
  const soll = sollAus('h', d.bauteile, stoffquelle(k), new Map([['w0', [{ id: 'p1', name: 'Außenwand Süd', flaeche: 14, beleg: null, ort: { geschoss: 'eg' } }, { id: 'p2', name: 'Außenwand Nord', flaeche: 9, beleg: null, ort: { geschoss: null } }]]]));
  const von = (rx: RegExp, s = soll) => s.bauteile.filter((b) => rx.test(b.kennung));
  assert.deepEqual(von(/^gw:w0:/).map((b) => [b.kennung, b.werte.menge, b.ersetzt, b.kg, b.aufbau, b.werte.name]),
    [['gw:w0:ziel:p1', 14, 'p1', null, 'gw:wand:ziel', von(/^gw:w0:ziel:p1/)[0]!.werte.name], ['gw:w0:ziel:p2', 9, 'p2', null, 'gw:wand:ziel', von(/^gw:w0:ziel:p2/)[0]!.werte.name]]);
  assert.deepEqual(soll.leistungen.filter((l) => /^gw:w0:herstellen/.test(l.kennung)).map((l) => [l.kennung, l.bauteil, l.werte.menge, l.kg]), [['gw:w0:herstellen:p1', 'gw:w0:ziel:p1', 14, '335'], ['gw:w0:herstellen:p2', 'gw:w0:ziel:p2', 9, '335']]);
  assert.ok(/^Außenwand Süd: /.test(String(von(/p1$/)[0]!.werte.name)) && !von(/^gw:w0:bestand$/).length && von(/^gw:w1:bestand$/).length === 1);   // die anderen Wände wie bisher
  assert.deepEqual(soll.leistungen.filter((l) => /^gw:w0:rueckbau/.test(l.kennung)).map((l) => [l.kennung, l.bauteilId, l.bauteil, l.werte.menge, l.kg]), [['gw:w0:rueckbau:p1', 'p1', null, 14, '394'], ['gw:w0:rueckbau:p2', 'p2', null, 9, '394']]);
  assert.equal(soll.bauteile.length, ohne.bauteile.length);   // statt Bestand + geplant: zweimal geplant
});

test('Eine Wand aus dem Plan behält im geplanten Zustand ihre eigenen Schichten (25.12.2026): das Neue kommt davor, je Aufbau im Plan ein geplanter – mit dem Beleg des Plans', async () => {
  const k = katalogGanz('1958–1968'), { el, grund } = ganzesHaus(2, 1963);
  const fest = [belegt('ba', 'h', 'bauart', 'einschalig'), belegt('ws', 'h', 'wandbaustoff', 'Hohlblock'), belegt('di', 'h', 'dicke_cm', 24), belegt('ge', 'h', 'gedaemmt', 'nein'), belegt('dr', 'h', 'drempel_m', 1), belegt('dg', 'h', 'dach_gedaemmt', 'nein'), belegt('og', 'h', 'ogd_gedaemmt', 'nein')];
  const lage = (material: string, dicke: number, mehr: Werte = {}) => ({ material, dicke, beleg: 'ifc', werte: { material, dicke, ...mehr }, belege: { material: 'ifc', dicke: 'ifc', ...(mehr.lambda ? { lambda: 'ifc' } : {}) } });
  const dick = [lage('Außenputz', 2), lage('Mauerwerk', 36.5), lage('Innenputz', 1.5)], leicht = [lage('Kalkzementputz', 2), lage('Porenbeton PP2', 30, { lambda: 0.13 })], teil = (id: string, mehr = {}) => ({ id, name: `Wand ${id}`, flaeche: 10, beleg: 'ifc', ort: { geschoss: 'eg' }, ...mehr });
  const plan = new Map([['w0', [teil('p1', { aufbau: 'A1', schichten: dick }), teil('p2', { aufbau: 'A1', schichten: dick }), teil('p3', { aufbau: 'A2', schichten: leicht }), teil('p4')]]]);
  const rech = (...mehr: ReturnType<typeof belegt>[]) => { const f = fest.filter((x) => !mehr.some((y) => y.eigenschaft === x.eigenschaft && y.zustand === x.zustand)), d = rechne(el, [...grund, ...f, ...mehr, belegt('z', 'h', 'daemmung_cm', 16, 'ziel')], k, {}, 'kosten', 256); return { d, soll: sollAus('h', d.bauteile, stoffquelle(k), plan, d.bestand) }; };
  const { d, soll } = rech(), je = new Map(soll.aufbauten.map((a) => [a.kennung, a])), wand = soll.bauteile.filter((b) => /^gw:w0:ziel/.test(b.kennung));
  assert.deepEqual(wand.map((b) => b.aufbau), ['gw:wand:ziel>A1', 'gw:wand:ziel>A1', 'gw:wand:ziel>A2', 'gw:wand:ziel']);   // ohne Schichten im Plan der übliche Aufbau
  const text = (id: string) => je.get(id)!.schichten.map((x) => [x.werte.material, x.werte.dicke]), neu = text('gw:wand:ziel').slice(0, -3);
  assert.deepEqual(neu.map(([m]) => m), ['Oberfläche: Silikonharzputz hell (im System)', 'Dämmung: EPS 032, 16 cm', 'Untergrund: Bestand: Altputz prüfen, ausbessern, grundieren']);
  assert.deepEqual([text('gw:wand:ziel>A1'), text('gw:wand:ziel>A2')], [[...neu, ['Außenputz', 2], ['Mauerwerk', 36.5], ['Innenputz', 1.5]], [...neu, ['Kalkzementputz', 2], ['Porenbeton PP2', 30]]]);
  assert.match(String(je.get('gw:wand:ziel>A1')!.werte.name), / auf Mauerwerk 36,5 cm$/);
  // Rechenwerte: „Mauerwerk“ rechnet mit dem Baustoff, der für das Haus gilt; nennt der Plan selbst einen Rechenwert, gilt der; die Belege sagen, woher
  const s = (id: string, m: string) => je.get(id)!.schichten.find((x) => x.werte.material === m)!;
  assert.deepEqual([s('gw:wand:ziel>A1', 'Mauerwerk').werte.baustoff, s('gw:wand:ziel>A2', 'Porenbeton PP2').werte.baustoff, s('gw:wand:ziel>A2', 'Porenbeton PP2').werte.lambda], ['id-hb', null, 0.13]);
  assert.deepEqual([s('gw:wand:ziel>A1', 'Mauerwerk').belege, s('gw:wand:ziel>A2', 'Porenbeton PP2').belege], [{ material: 'ifc', dicke: 'ifc', baustoff: d.bestand.wand!.beleg ?? null, lambda: null }, { material: 'ifc', dicke: 'ifc', baustoff: null, lambda: 'ifc' }]);
  // die Kosten ändern sich dadurch nicht: herzustellen sind dieselben Schichten
  assert.ok(Math.abs(kostenDerZeilen(soll, k, d) - kostenDerZeilen(sollAus('h', d.bauteile, stoffquelle(k), new Map([['w0', ['p1', 'p2', 'p3', 'p4'].map((id) => teil(id))]]), d.bestand), k, d)) < 0.01);
  // im LV ist es eine Leistung über alle Wände – der Hinweis nennt jede Wand dahinter; jede Position findet ihre Stelle an jeder Wand wieder
  { const { postenAus } = await import('../src/module/baukosten/rechnen'), { bauteileInsLv } = await import('../src/module/ava/modellplan');
    const E = (z: { kennung: string; aufbau: string | null; werte: Werte; bauteil?: string | null }): { id: string; werte: Werte } => ({ id: z.kennung, werte: { ...z.werte, kennung: z.kennung, aufbau: z.aufbau, ...('bauteil' in z ? { bauteil: z.bauteil ?? null } : {}) } });
    const her = soll.leistungen.filter((l) => l.werte.art === 'herstellen' && /^gw:w0:/.test(l.kennung)), posten = postenAus(wand.map(E), her.map(E)), nr = (kennung: string) => String(soll.aufbauten.findIndex((x) => x.kennung === kennung)).padStart(3, '0');
    const lv = bauteileInsLv(posten, Object.fromEntries(soll.aufbauten.map((x) => [x.kennung, { id: x.kennung, werte: { ...x.werte, kennung: x.kennung } }])), soll.aufbauten.flatMap((x) => x.schichten.map((y, i) => ({ id: `${nr(x.kennung)}-${i}-x`, werte: { ...y.werte, kennung: y.kennung, aufbau: x.kennung } }))), {});
    const hinweis = lv.filter((x) => x.art === 'hinweis'), normal = lv.filter((x) => x.art === 'normal');
    assert.deepEqual([her.length, hinweis.length, normal.map((x) => [x.katalog, x.menge, x.herkunft.length])], [4, 1, [['WDVS16', 40, 4], ['ALT', 40, 4]]]);
    assert.equal(hinweis[0]!.kurztext, `Aufbau ${String(je.get('gw:wand:ziel')!.werte.name)}`);
    assert.match(hinweis[0]!.langtext, /^1\. Oberfläche: [^\n]+\n2\. Dämmung: [^\n]+\n3\. Untergrund: [^\n]+\n4\. je nach Bauteil: [^\n]*Hohlblock 24 cm, d = 24 cm[^\n]* – oder – Außenputz, d = 2 cm · Mauerwerk, d = 36,5 cm · Innenputz, d = 1,5 cm – oder – Kalkzementputz, d = 2 cm · Porenbeton PP2, d = 30 cm$/);
    const stellen = normal[0]!.stellen!.filter((x) => x.includes('.')).map((x) => x.split('.')[1]); assert.deepEqual([...new Set(stellen)].sort(), ['gw:wand:ziel', 'gw:wand:ziel>A1', 'gw:wand:ziel>A2'].map((x) => `${nr(x)}-1-x`).sort());
    // zwei Wände mit verschiedenem Aufbau im Plan, keine ohne: der Name lässt das Verschiedene weg
    const zwei = bauteileInsLv(posten.filter((x) => !String(x.werte.kennung).endsWith('p4')), Object.fromEntries(soll.aufbauten.map((x) => [x.kennung, { id: x.kennung, werte: { ...x.werte, kennung: x.kennung } }])), [], {}); assert.ok(zwei.some((x) => x.kurztext === String(je.get('gw:wand:ziel')!.werte.name) && x.menge === 30), JSON.stringify(zwei.map((x) => x.kurztext))); }
  // der angenommene Aufbau des Bestands: Es gibt ihn, solange eine Wand ihn hat – haben alle Wände aus dem Plan eigene Schichten, entfällt er; was bleibt, steht als Bestand da
  { const alleWaende = [...new Set(d.bauteile.filter((b) => b.art === 'aussenwand' || b.art === 'dachwand').map((b) => b.element))], mitStufe = { ...stoffquelle(k), stufe: (b: string) => (b === 'ifc' ? 'B' as const : undefined) };
    const alle = sollAus('h', d.bauteile, mitStufe, new Map(alleWaende.map((w, i) => [w, [teil(`q${i}`, { aufbau: 'A1', schichten: dick })]])), d.bestand);
    assert.ok(alleWaende.length > 1 && je.get('gw:wand:bestand')!.werte.zustand === 'bestand' && !alle.aufbauten.some((x) => x.kennung === 'gw:wand:bestand'));
    // das Gerüst: Seine Fläche trägt einen Beleg nur, wenn Wände und Fenster ihn tragen – hier kennt niemand die Fenster
    assert.deepEqual(alle.leistungen.filter((l) => l.kennung === 'gw:geruest').map((l) => l.belege?.menge ?? null), [null]); }
  // geht vorher eine alte Dämmung ab, die der Plan nicht zeigt, gilt der Aufbau für das ganze Haus
  const ab = rech(belegt('ge', 'h', 'gedaemmt', 'ja'), belegt('gd', 'h', 'daemmung_cm', 6)).soll; assert.deepEqual([...new Set(ab.bauteile.filter((b) => /^gw:w0:ziel/.test(b.kennung)).map((b) => b.aufbau))], ['gw:wand:ziel']);
  // … zeigt er sie, geht sie mit ihrem Putz, die Wand dahinter bleibt, wie der Plan sie zeigt
  const wdvs = [lage('Oberputz', 0.5), lage('Dämmung EPS', 6), lage('Altputz', 2), lage('Mauerwerk', 36.5), lage('Innenputz', 1.5)], d2 = rechne(el, [...grund, ...fest.filter((x) => x.eigenschaft !== 'gedaemmt'), belegt('ge', 'h', 'gedaemmt', 'ja'), belegt('gd', 'h', 'daemmung_cm', 6), belegt('z', 'h', 'daemmung_cm', 16, 'ziel')], k, {}, 'kosten', 256);
  const s2 = sollAus('h', d2.bauteile, stoffquelle(k), new Map([['w0', [teil('p5', { aufbau: 'A3', schichten: wdvs })]]]), d2.bestand), a3 = s2.aufbauten.find((x) => x.kennung === 'gw:wand:ziel>A3')!;
  assert.deepEqual(a3.schichten.slice(-3).map((x) => [x.kennung, x.werte.material, x.werte.reihe]), [['plan:3', 'Altputz', 4], ['plan:4', 'Mauerwerk', 5], ['plan:5', 'Innenputz', 6]]);
  assert.ok(!a3.schichten.some((x) => /EPS$|Oberputz/.test(String(x.werte.material))) && s2.leistungen.some((l) => l.kennung === 'gw:w0:rueckbau:p5'));
});

test('Dach und Dachgeschoss aus dem Plan (24.12.2026): geneigte Dachfläche, Giebel und Drempel lösen die Formel ab – nach Neigung und Drempel wird dann nicht mehr gefragt, das Geplante hängt an den Dachflächen', async () => {
  const { planmasse } = await import('../src/module/gebaeudewissen/plan');
  const b = (id: string, werte: Werte) => ({ id, werte: { zustand: 'bestand', einheit: 'm2', ...werte }, beleg: { menge: 'ifc' } });
  const geschosse = [{ id: 'eg', werte: { ebene: 0 } }, { id: 'og', werte: { ebene: 1 } }, { id: 'dg', werte: { ebene: 2 } }];
  const teile = [b('w1', { art: 'aussenwand', geschoss: 'eg', name: 'Wand EG', menge: 90 }), b('w2', { art: 'aussenwand', geschoss: 'og', name: 'Wand OG', menge: 88 }), b('w3', { art: 'aussenwand', geschoss: 'dg', name: 'Giebel und Drempel', menge: 45 }),
    b('d1', { art: 'dach', geschoss: 'dg', name: 'Dach Süd', menge: 62 }), b('d2', { art: 'dach', name: 'Dach Nord', menge: 58 })];
  const plan = planmasse(teile, geschosse, new Set(['ifc']));
  assert.deepEqual(plan.dach.map((x) => [x.id, x.flaeche]), [['d1', 62], ['d2', 58]]);
  assert.deepEqual([planmasse(teile, geschosse, new Set()).dach, planmasse([...teile, b('d3', { art: 'dach', menge: null })], geschosse, new Set(['ifc'])).dach], [[], []]);   // Teilplan; eine Dachfläche ohne Fläche
  const g = { wohnflaeche: 180, geschosszahl: 2, dach_oben: 'ausgebaut', dachform: 'sattel', keller: 'gemauert', nutzung: 'efh' };
  const zeilen: { id: string; werte: Werte }[] = [{ id: 'a1', werte: { gebaeude: 'H', eigenschaft: 'baujahr', wort: '1958–1968', zustand: 'bestand', beleg: 'angabe' } },
    { id: 'a2', werte: { gebaeude: 'H', eigenschaft: 'dach_verfahren', wort: 'aussen', zustand: 'ziel', beleg: 'angabe' } }];
  const belege = belegeAusZeilen([{ id: 'angabe', werte: { stufe: 'B', quelle: 'Auskunft', methode: 'angabe' } }, { id: 'ifc', werte: { stufe: 'B', quelle: 'Bestand.ifc', methode: 'plan' } }]);
  const k = katalogGanz('1958–1968'), wand = k.bestand;
  annahmenSpeichern(g, 'H', zeilen, belege, wand);
  const haus = (p?: typeof plan) => hausAus(g, 'H', zeilen, belege, wand, HK, p)!, rech = (h: ReturnType<typeof haus>) => durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256);
  const ohne = rech(haus()), mit = rech(haus(plan)), dachbild = (d: typeof mit) => d.bauteile.find((x) => x.art === 'dach')!;
  assert.equal(haus(plan).elemente.filter((e) => e.art === 'dachwand').length, 1);
  assert.deepEqual([dachbild(mit).flaeche, mit.bauteile.find((x) => x.art === 'dachwand')!.flaeche], [120, 45]);
  // Fenster im Plan (25.12.2026): Die Fensterbänke sind so lang, wie die Fenster breit sind – kennt der Plan die Breiten nicht, aus der Fläche bei 1,30 m Höhe
  { const f = (id: string, laenge: number | null) => ({ id, werte: { art: 'fenster', geschoss: 'eg', name: id, zustand: 'bestand', einheit: 'stk', menge: 1, laenge, hoehe: 1.4 } as Werte, beleg: { menge: 'ifc', laenge: 'ifc' } });
    const bank = (...fenster: ReturnType<typeof f>[]) => haus(planmasse([...teile, ...fenster], geschosse, new Set(['ifc']))).aussagen.filter((x) => x.element === 'wand.geschoss:0' && x.eigenschaft === 'fensterbank_m' && x.beleg === 'ifc').map((x) => [x.wert, x.stufe, /Summe der Fensterbreiten$/.test(x.quelle)]);
    assert.deepEqual([bank(f('f1', 1.2), f('f2', 2)), bank(f('f1', 1.2), f('f2', null))], [[[3.2, 'B', true]], []]); }
  const frei = (d: typeof mit) => d.offen.map((o) => o.name.split('.').at(-1));
  // ohne Plan hängt die Wand des Dachgeschosses an den Nachbarhäusern (Flächenschätzverfahren), nach dem Drempel fragt dabei niemand; die Fläche des Dachs ist nur angenommen
  assert.ok(frei(ohne).includes('nachbarn') && ![...frei(ohne), ...frei(mit)].includes('drempel_m'));
  assert.ok(ohne.lv.schranke.some((x) => /dach\.flaeche_m2/.test(x)) && !mit.lv.schranke.some((x) => /dach\.flaeche_m2|dachneigung|drempel/.test(x)));
  const soll = sollAus('H', mit.bauteile, stoffquelle(k), haus(plan).planTeile), von = (rx: RegExp) => soll.bauteile.filter((x) => rx.test(x.kennung)).map((x) => [x.kennung, x.werte.menge, x.ersetzt, x.belege?.menge]);
  assert.deepEqual(von(/^gw:dach:/), [['gw:dach:ziel:d1', 62, 'd1', 'ifc'], ['gw:dach:ziel:d2', 58, 'd2', 'ifc']]);   // kein „Dach im Bestand“ daneben
  assert.deepEqual(soll.leistungen.filter((l) => l.werte.teil === 'dach').map((l) => [l.kennung, l.kg, l.bauteil]), [['gw:dach:herstellen:d1', '363', 'gw:dach:ziel:d1'], ['gw:dach:rueckbau:d1', '394', null], ['gw:dach:herstellen:d2', '363', 'gw:dach:ziel:d2'], ['gw:dach:rueckbau:d2', '394', null], ['gw:dach:fang', '392', null]]);
  assert.ok(Math.abs(kostenDerZeilen(soll, k, mit) - mit.wahrscheinlichste!.kosten.mittel) < mit.wahrscheinlichste!.kosten.mittel * 1e-4);
  // steht das Dach über (Entscheidung 24.12.2026), wird gedämmt, was über dem Haus liegt, und gedeckt die ganze Fläche; ein Vordach gehört nicht zur Hülle
  { const ueber = planmasse([...teile.map((x: { id: string; werte: Werte; beleg: { menge: string } }) => (x.werte.art === 'dach' ? { ...x, werte: { ...x.werte, flaeche: Number(x.werte.menge) - 12 }, beleg: { menge: 'ifc', flaeche: 'ifc' } } : x)), b('vordach', { art: 'dach', menge: 6, flaeche: 0 })], geschosse, new Set(['ifc'])), h = haus(ueber), d = rech(h);
    assert.deepEqual(ueber.dach.map((x) => [x.flaeche, x.gedeckt]), [[50, 62], [46, 58]]); assert.deepEqual([dachbild(d).flaeche, dachbild(d).brutto], [96, 120]);
    const je = (code: RegExp) => d.wahrscheinlichste!.teile.filter((t) => t.art === 'dach' && code.test(t.preis.kurz + t.preis.code)).map((t) => Math.round(t.menge));
    assert.deepEqual([...new Set(je(/./))].sort((x, y) => x - y), [96, 120]);
    const so = sollAus('H', d.bauteile, stoffquelle(k), h.planTeile); assert.deepEqual(so.bauteile.filter((x) => /^gw:dach:/.test(x.kennung)).map((x) => x.werte.menge), [50, 46]);
    assert.match(String(so.leistungen.find((l) => l.kennung === 'gw:dach:herstellen:d1')!.werte.rechenweg), /50 m² ohne Überstand \(gedeckt werden 62 m²\)/);
    assert.ok(Math.abs(kostenDerZeilen(so, k, d) - d.wahrscheinlichste!.kosten.mittel) < d.wahrscheinlichste!.kosten.mittel * 1e-4); assert.ok(d.kosten!.mitte < mit.kosten!.mitte); }
});

test('Maße aus dem 3D-Gebäudemodell des Landes (24.12.2026): Fassade, Giebel, Dach, Decke und Boden lösen die Schätzung aus der Wohnfläche ab – sie bleibt als überholt; ein Plan geht vor', async () => {
  const { planmasse } = await import('../src/module/gebaeudewissen/plan');
  const g = { wohnflaeche: 180, geschosszahl: 2, dach_oben: 'ausgebaut', dachform: 'sattel', keller: 'gemauert', nutzung: 'efh' }, k = katalogGanz('1958–1968'), wand = k.bestand;
  const belegListe = () => belegeAusZeilen([{ id: 'angabe', werte: { stufe: 'B', quelle: 'Auskunft', methode: 'angabe' } }, { id: 'land', werte: { stufe: 'B', quelle: '3D-Gebäudemodell', methode: 'plan' } }, { id: 'ifc', werte: { stufe: 'B', quelle: 'Bestand.ifc', methode: 'plan' } }]);
  const a = (eigenschaft: string, w: string | number, beleg = 'land', zustand = 'bestand') => ({ id: `${eigenschaft}${zustand}`, werte: { gebaeude: 'H', eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg } as Werte });
  const grund = [a('baujahr', '1958–1968', 'angabe'), a('dach_verfahren', 'aussen', 'angabe', 'ziel')], land = [a('haus_grundflaeche_m2', 96), a('haus_fassade_m2', 174), a('haus_giebel_m2', 10), a('haus_dachflaeche_m2', 135.8), a('dachneigung', 45)];
  const rech = (geb: Werte, zeilen: { id: string; werte: Werte }[], plan?: Parameters<typeof hausAus>[6]) => { const z = [...zeilen], belege = belegListe(); annahmenSpeichern(geb, 'H', z, belege, wand); const h = hausAus(geb, 'H', z, belege, wand, HK, plan)!; assert.deepEqual(h.fehlend, []); return { h, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256) }; };
  const ohne = rech(g, grund), mit = rech(g, [...grund, ...land]), bild = (d: typeof mit.d, art: string) => d.bauteile.filter((x) => x.art === art), brutto = (x: typeof mit, id: string, stufe: string) => x.h.aussagen.find((y) => y.element === id && y.eigenschaft === 'brutto_m2' && y.stufe === stufe);
  // die Fassade verteilt sich auf die zwei Geschosse wie in der Schätzung (gleich hoch: je die Hälfte); der Giebel ist die Wand des Dachgeschosses
  const w0 = 'wand.geschoss:0', w1 = 'wand.geschoss:1', w2 = 'wand.geschoss:2';
  assert.deepEqual([brutto(mit, w0, 'B')!.wert, brutto(mit, w1, 'B')!.wert, brutto(mit, w2, 'B')!.wert, brutto(mit, w0, 'B')!.beleg], [87, 87, 10, 'land']);
  assert.ok(Number(brutto(mit, w0, 'C')!.wert) > 0 && !brutto(ohne, w0, 'B'), 'die Schätzung steht daneben');
  const netto = bild(mit.d, 'aussenwand').map((x) => x.flaeche), schaetzung = bild(ohne.d, 'aussenwand').map((x) => x.flaeche), offen = (x: typeof mit, el: string) => Number(x.h.aussagen.find((y) => y.element === el && y.eigenschaft === 'oeffnungen_m2')!.wert);
  assert.ok(Math.abs(netto[0]! - (87 - offen(mit, w0))) < 0.05 && Math.abs(offen(mit, w0) / 87 - offen(ohne, w0) / (schaetzung[0]! + offen(ohne, w0))) < 0.005, 'der Anteil der Fenster bleibt geschätzt');
  assert.equal(bild(mit.d, 'dach')[0]!.flaeche, 135.8);
  // nach den Nachbarhäusern wird nicht mehr gefragt, und fürs LV fehlen keine Maße der Wände mehr
  assert.ok(ohne.d.offen.some((o) => /nachbarn/.test(o.name)) && !mit.d.offen.some((o) => /nachbarn/.test(o.name)) && !mit.d.lv.schranke.some((x) => /wand.*geschossanteil/.test(x)));
  // im Gebäudemodell: die Dachfläche zeigt auf ihren Beleg; die Wand auf das Flächenschätzverfahren (C) – ihre Nettofläche hängt am üblichen Anteil der Fenster
  const soll = sollAus('H', mit.d.bauteile, stoffquelle(k), mit.h.planTeile, mit.d.bestand, mit.h.flaechenBeleg), beleg = (kennung: string) => soll.bauteile.find((x) => x.kennung === kennung)?.belege?.menge ?? null;
  assert.deepEqual([beleg('gw:dach:bestand'), beleg('gw:dach:ziel'), beleg(`gw:${w0}:bestand`)], ['land', 'land', ohne.h.flaechenBeleg.get(w0)]);
  // vor Ort gemessen (A) geht vor: Die Aussage vom Land bleibt daneben stehen, gerechnet und nachgeschlagen wird die geltende – gleich, welche zuerst dasteht
  const vorOrt = { id: 'mess', werte: { ...a('dachform', 'walm', 'messung').werte } }, zweimal = [a('dachform', 'sattel'), vorOrt], bel = belegeAusZeilen([{ id: 'land', werte: { stufe: 'B', quelle: 'Land', methode: 'plan' } }, { id: 'messung', werte: { stufe: 'A', quelle: 'Ortstermin', methode: 'gemessen' } }]);
  assert.deepEqual([eigeneZeilen(zweimal, bel).map((z) => z.id), gespeichertes(eigeneZeilen(zweimal, bel)).wort('dachform')], [['mess', 'dachformbestand'], 'walm']);
  // unter einem kalten Dach ist die Grundfläche die der obersten Geschossdecke
  const kalt = rech({ ...g, dach_oben: 'kalt' }, [...grund, ...land]); assert.equal(bild(kalt.d, 'decke_oben')[0]!.flaeche, 96);
  // zeigt ein Plan das ganze Gebäude, gelten seine Wände – das Dach, das er nicht zeigt, kommt weiter vom Land
  const plan = planmasse([{ id: 'w1', werte: { zustand: 'bestand', einheit: 'm2', art: 'aussenwand', geschoss: 'eg', name: 'Wand EG', menge: 70 }, beleg: { menge: 'ifc' } }], [{ id: 'eg', werte: { ebene: 0 } }], new Set(['ifc']));
  const beides = rech(g, [...grund, ...land], plan); assert.deepEqual([bild(beides.d, 'aussenwand')[0]!.flaeche, brutto(beides, w0, 'B'), bild(beides.d, 'dach')[0]!.flaeche], [70, undefined, 135.8]);
});

test('Dachausbau (24.12.2026): Heute ist das Dach kalt, geplant ist das Dachgeschoss ausgebaut – die Schräge wird gedämmt und bekleidet, zurückzubauen ist nichts, Giebel und Drempel kommen zur Hülle dazu, die oberste Decke bleibt', () => {
  const g = { wohnflaeche: 180, geschosszahl: 2, keller: 'gemauert', nutzung: 'efh' }, a = (id: string, eigenschaft: string, w: string | number, zustand = 'bestand') => ({ id, werte: { gebaeude: 'H', eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg: 'b' } as Werte });
  const k = katalogGanz('1958–1968'), wand = k.bestand;
  const rech = (geb: Werte, ...mehr: { id: string; werte: Werte }[]) => { const belege = belegeAusZeilen([{ id: 'b', werte: { stufe: 'B', quelle: 'Auskunft', methode: 'angabe' } }]), zeilen = [a('j', 'baujahr', '1958–1968'), ...mehr]; annahmenSpeichern(geb, 'H', zeilen, belege, wand); const h = hausAus(geb, 'H', zeilen, belege, wand, HK)!; return { h, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256) }; };
  const arten = (h: Haus) => h.elemente.map((e) => e.art).filter((x) => !['aussenwand', 'huelle'].includes(x) && !istAnlage(x)).join();
  // was über dem obersten Geschoss liegt, ist noch nicht gesagt: gezeigt wird der häufigste Fall (ausgebaut) – gesagt werden kann es hier genauso gut wie am Gebäude
  assert.equal(arten(rech(g).h), 'dachwand,dach'); const oben = [a('o', 'dach_oben', 'kalt'), a('f', 'dachform', 'sattel')];
  const kalt = rech(g, ...oben); assert.equal(arten(kalt.h), 'dachwand,decke_oben');   // die Dachwand ist hier der Giebel am kalten Dachraum (25.12.2026)
  assert.deepEqual(kalt.h.elemente, rech({ ...g, dach_oben: 'kalt', dachform: 'sattel' }).h.elemente);
  // wer nur sagt, was über dem obersten Geschoss liegt, verliert das Dach nicht: Ohne Dachform wird mit einem Satteldach gerechnet, als Annahme gekennzeichnet (28.12.2026)
  for (const [was, dachteile] of [['ausgebaut', 'dachwand,dach'], ['kalt', 'dachwand,decke_oben']] as const) {
    const ohneForm = rech(g, a('o', 'dach_oben', was)); assert.equal(arten(ohneForm.h), dachteile); assert.deepEqual(ohneForm.h.elemente, rech(g, a('o', 'dach_oben', was), a('f', 'dachform', 'sattel')).h.elemente);
    assert.deepEqual(ohneForm.h.aussagen.filter((x) => x.eigenschaft === 'dachform').map((x) => [x.wert, x.stufe]), [['sattel', 'D']]); }
  // das Dachgeschoss soll ausgebaut werden: das Dach und die Wand des Dachgeschosses kommen dazu, ohne Wahl mit der dünnsten Dämmung (als offen gekennzeichnet)
  const aus = rech(g, ...oben, a('z', 'dach_oben', 'ausgebaut', 'ziel')); assert.equal(arten(aus.h), 'dachwand,decke_oben,dach');
  assert.deepEqual(aus.h.aussagen.filter((x) => x.eigenschaft === 'dach_verfahren').map((x) => [x.wert, x.stufe]), [['innen', 'D']]);
  assert.deepEqual([kalt.d, aus.d].map((d) => d.bauteile.filter((x) => x.art === 'aussenwand').map((x) => x.flaeche))[1], kalt.d.bauteile.filter((x) => x.art === 'aussenwand').map((x) => x.flaeche), 'die Geschosse darunter bleiben, wie sie sind – das Haus wird nicht kleiner, weil Wohnfläche dazukommt');
  assert.ok(aus.d.uDachBestand === null && aus.d.uDachZiel!.mitte < 0.35 && !aus.d.offen.some((o) => /dach_gedaemmt/.test(o.name)), 'heute ist das Dach keine Grenze – nach seiner Dämmung wird nicht gefragt');
  const dach = aus.d.bauteile.find((x) => x.art === 'dach')!, codes = (d: Durchstich) => d.wahrscheinlichste!.teile.filter((t) => t.art === 'dach' || t.art === 'fang').map((t) => t.preis.code);
  assert.deepEqual([codes(aus.d), codes(rech(g, ...oben, a('z', 'dach_oben', 'ausgebaut', 'ziel'), a('v', 'dach_verfahren', 'ZSD 240', 'ziel')).d)], [['S160', 'SDICHT', 'SANSTRICH'], ['S240', 'SDICHT', 'SANSTRICH']]);
  assert.deepEqual(aus.d.aenderungen.find((x) => x.bauteil === 'Dach')!.vergleich.schichten.map((s) => s.aenderung), ['bleibt', 'neu', 'neu', 'neu', 'neu']);
  // im Gebäudemodell: das Dach heute, das geplante mit seinen Schichten (Sparren als Gefach), Herstellen in KG 364 – kein Rückbau, kein Gerüst
  const q = { ...stoffquelle(k), baustoffId: (x: string) => (x === 'bs-holz_nadel' ? 'id-holz' : stoffquelle(k).baustoffId(x)) }, soll = sollAus('H', aus.d.bauteile, q, new Map(), aus.d.bestand);
  assert.deepEqual(soll.bauteile.filter((x) => /dach|decke/.test(x.kennung)).map((x) => [x.kennung, x.werte.zustand]), [['gw:decke_oben:bestand', 'bestand'], ['gw:dach:bestand', 'bestand'], ['gw:dach:ziel', '']]);
  assert.deepEqual(soll.bauteile.filter((x) => /dach|decke|wand/.test(x.kennung)).map((x) => `${String(x.werte.art)} – ${String(x.werte.grenzt_an)}`).filter((x, n, l) => l.indexOf(x) === n).sort(), ['aussenwand – aussenluft', 'dach – aussenluft', 'decke – dachraum']);   // „grenzt an“ (24.12.2026)
  assert.deepEqual(soll.leistungen.filter((l) => l.werte.teil === 'dach').map((l) => [l.kennung, l.kg, l.werte.menge === Math.round(dach.flaeche * 100) / 100]), [['gw:dach:herstellen', '364', true]]);
  const ziel = soll.aufbauten.find((x) => x.kennung === 'gw:dach:ziel')!, zw = ziel.schichten.find((x) => x.kennung === 'zwischen')!.werte;
  assert.deepEqual([zw.dicke, zw.gefach_baustoff, zw.gefach_breite, zw.gefach_abstand, zw.gefach_flucht, zw.teile, ziel.werte.name], [16, 'id-holz', 8, 66.7, true, '[["S160",1]]', 'Dachgeschoss ausbauen: Dachschräge dämmen und bekleiden, 16 cm zwischen den Sparren']);
  assert.ok(Math.abs(kostenDerZeilen(soll, k, aus.d) - aus.d.wahrscheinlichste!.kosten.mittel) < 1);
  // unter einem Flachdach gibt es nichts auszubauen
  assert.equal(arten(rech(g, a('o', 'dach_oben', 'kalt'), a('f', 'dachform', 'flach'), a('z', 'dach_oben', 'ausgebaut', 'ziel')).h), 'decke_oben');
});

test('Untere Grenze der Hülle (24.12.2026): über dem unbeheizten Keller seine Decke, ohne Keller der Boden – mit amtlichem Pauschalwert; gedämmt wird von unten, eine alte Dämmung geht vorher', () => {
  const zeit = bauzeit('1949–1957')!, k0 = katalogGanz('1949–1957'), k: Katalog = { ...k0, bestand: { ...k0.bestand, unten: { kellerdecke: bestandLesen(untenReich.kellerdecke, zeit), boden: bestandLesen(untenReich.boden, zeit) } },
    vorlagen: { ...k0.vorlagen, kellerdecke: vorlageKeller, daemmungRueckbau: vorlageDaemmungAb }, preis: (code) => (/^(KD|ADAE|AKMF)/.test(code) ? PD(code, code === 'ADAE' ? 8 : 34) : k0.preis(code)) };
  const g: Werte = { wohnflaeche: 180, geschosszahl: 2, keller: 'gemauert', nutzung: 'efh' }, a = (eigenschaft: string, w: string | number, zustand = 'bestand') => ({ id: `${eigenschaft}${zustand}`, werte: { gebaeude: 'H', eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg: 'b' } as Werte });
  const rech = (geb: Werte, ...mehr: { id: string; werte: Werte }[]) => { const belege = belegeAusZeilen([{ id: 'b', werte: { stufe: 'A', quelle: 'Ortstermin', methode: 'gemessen' } }]), zeilen = [a('baujahr', '1949–1957'), ...mehr]; annahmenSpeichern(geb, 'H', zeilen, belege, k.bestand);
    const h = hausAus(geb, 'H', zeilen, belege, k.bestand, HK)!; assert.deepEqual(h.fehlend, []); return { h, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256) }; };
  const unten = (h: Haus) => h.elemente.filter((e) => e.art === 'kellerdecke' || e.art === 'boden').map((e) => e.art).join();
  // ob der Keller beheizt ist, steht nicht da: gezeigt wird der häufigste Fall (unbeheizt) – gesagt werden kann es hier oder am Gebäude (Kellernutzung)
  assert.deepEqual([unten(rech(g).h), unten(rech({ ...g, kellernutzung: 'nutz' }).h), unten(rech({ ...g, kellernutzung: 'wohn' }).h), unten(rech({ ...g, keller: 'ohne' }).h), unten(rech(g, a('unter_eg', 'keller_kalt')).h)], ['kellerdecke', 'kellerdecke', '', 'boden', 'kellerdecke']);
  const boden = rech({ ...g, keller: 'ohne' }).d; assert.deepEqual([boden.uUntenBestand!.von, boden.uUntenBestand!.bis, boden.uUntenZiel!.mitte], [1.6, 1.6, 1.6]);
  // alles offen: zwei übliche Decken, zu 18,6 % schon gedämmt – die Spanne reicht über beide
  const kalt = a('unter_eg', 'keller_kalt'), offen = rech(g, kalt).d;
  assert.ok(offen.uUntenBestand!.von < 1.2 && offen.uUntenBestand!.bis === 1.6 && ['kellerdecke', 'kd_gedaemmt'].every((e) => offen.offen.some((o) => o.name === `H.${e}`)) && offen.bestand.unten!.moeglich.length > 2);
  // festgestellt und gedämmt: U aus dem Pauschalwert mit der neuen Dämmung, eine Position je m² Decke, kein Rückbau
  const neu = [kalt, a('kellerdecke', 'Ziegel'), a('kellerdecke_daemmung', 'EPS 100', 'ziel')], fest = rech(g, ...neu, a('kd_gedaemmt', 'nein')).d, codes = (d: Durchstich) => d.wahrscheinlichste!.teile.filter((t) => t.art === 'keller').map((t) => t.preis.code);
  assert.ok(Math.abs(fest.uUntenZiel!.mitte - 1 / (1 / 1.2 + 0.1 / 0.035)) < 1e-9); assert.deepEqual(codes(fest), ['KD100']);
  const alt = rech(g, ...neu, a('kd_gedaemmt', 'ja'), a('kd_daemmung_cm', 4)).d;
  assert.deepEqual([codes(alt), alt.uUntenZiel!.mitte === fest.uUntenZiel!.mitte, Math.round(alt.uUntenBestand!.mitte * 1000)], [['ADAE', 'KD100'], true, Math.round(1000 / (1 / 1.2 + 1))]);
  // im Gebäudemodell: die Decke im Bestand und geplant, der Aufbau trägt den U-Wert; Dämmen ist KG 354, der Ausbau Rückbau
  const soll = sollAus('H', alt.bauteile, stoffquelle(k), new Map(), alt.bestand);
  assert.deepEqual(soll.bauteile.filter((x) => /kellerdecke/.test(x.kennung)).map((x) => [x.kennung, x.werte.art, x.werte.lage, x.aufbau]), [['gw:kellerdecke:bestand', 'decke', 'innen', 'gw:kellerdecke:bestand'], ['gw:kellerdecke:ziel', 'decke', 'innen', 'gw:kellerdecke:ziel']]);
  assert.deepEqual([...new Set(soll.bauteile.filter((x) => /kellerdecke/.test(x.kennung)).map((x) => x.werte.grenzt_an))], ['keller']);
  assert.deepEqual(soll.leistungen.filter((x) => /kellerdecke/.test(x.kennung)).map((x) => [x.kennung, x.kg]), [['gw:kellerdecke:herstellen', '354'], ['gw:kellerdecke:rueckbau', '394']]);
  assert.deepEqual(soll.aufbauten.filter((x) => /kellerdecke/.test(x.kennung)).map((x) => [x.werte.name, x.werte.u_wert ?? null]), [['Kellerdecke im Bestand: Kappendecke · vorhandene Dämmung 4 cm', 0.55], ['Kellerdecke geplant: EPS WLS 035, 100 mm', 0.27], ['Kellerdecke: Dämmung ausbauen', null]]);
  // Schadstoff: Aus der Bauzeit folgt nur der Verdacht (die Kosten bleiben) – ein Befund ändert den Rückbau, ein ausgeräumter nicht
  const regeln: Verdachtsregel[] = [{ schadstoff: 'kmf', arten: ['daemmung'], material: 'mineralwolle', wird: 'kmf_alt', vor: 2001, regelVor: 1996, grund: 'G', quelle: 'Q' }], mit = (befunde: Befunde) => { const x = rech(g, ...neu, a('kd_gedaemmt', 'ja'), a('kd_daemmung_cm', 4)).h; return durchstich(x.elemente, x.aussagen, { ...k, schadstoffe: regeln, befunde }, {}, 'kosten', 256); };
  assert.deepEqual([{}, { unten: { kmf: false } }, { wand: { kmf: true } }, { unten: { kmf: true } }].map((b) => codes(mit(b))[0]), ['ADAE', 'ADAE', 'ADAE', 'AKMF']);
  assert.ok(Math.abs(kostenDerZeilen(soll, k, alt) - alt.wahrscheinlichste!.kosten.mittel) < 1);
});

test('Heizung (24.12.2026, technischer Generator): womit geheizt wird, ist angenommen oder festgestellt – der Rückbau hängt daran, das Neue kommt aus der Vorlage', () => {
  // Häufigkeiten: jedes Merkmal für sich trifft die Tabelle, zusammen verschieben sie sich – im Norden weniger Öl als im Süden, im Mehrfamilienhaus mehr Fernwärme
  const anteil = (jahr: number, region: 'nord' | 'sued', art: 'efh' | 'mfh', w: string) => vorwissenHeizung(HK, 'H', jahr, region, art).find((x) => x.wert === w)!.gewicht!;
  assert.ok(Math.abs(vorwissenHeizung(HK, 'H', 1960, 'nord', 'efh').reduce((s, x) => s + x.gewicht!, 0) - 1) < 1e-9);
  assert.ok(anteil(1960, 'nord', 'efh', 'oelkessel') < 0.27 && anteil(1960, 'sued', 'efh', 'oelkessel') > 0.4 && anteil(1960, 'nord', 'mfh', 'fernwaerme') > 3 * anteil(1960, 'nord', 'efh', 'fernwaerme') && anteil(2015, 'nord', 'efh', 'waermepumpe') > 0.2);
  const k0 = katalogGanz('1949–1957'), k: Katalog = { ...k0, vorlagen: { ...k0.vorlagen, heizung: vorlagenHeizung }, preis: (code) => (/^HZ/.test(code) ? PD(code, { HZKESSEL: 700, HZGAS: 250, HZTANK: 1400, HZWP8: 14000, HZWP12: 17000, HZHK: 60, HZFUELL: 1, HZFW: 6000, HZGBW: 4000 }[code]!) : k0.preis(code)) };
  const a = (eigenschaft: string, w: string, zustand = 'bestand') => ({ id: `${eigenschaft}${zustand}`, werte: { gebaeude: 'H', eigenschaft, wort: w, zustand, beleg: 'b' } as Werte });
  const rech = (geb: Werte, ...mehr: { id: string; werte: Werte }[]) => { const belege = belegeAusZeilen([{ id: 'b', werte: { stufe: 'A', quelle: 'Ortstermin', methode: 'gemessen' } }]), zeilen = [a('baujahr', '1949–1957'), ...mehr]; annahmenSpeichern(geb, 'H', zeilen, belege, k.bestand);
    const h = hausAus(geb, 'H', zeilen, belege, k.bestand, HK)!; assert.deepEqual(h.fehlend, []); return { h, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256) }; };
  const g: Werte = { wohnflaeche: 180, geschosszahl: 2, nutzung: 'efh', einheiten: 1 }, teile = (d: Durchstich) => d.wahrscheinlichste!.teile.filter((t) => t.art === 'heizung').map((t) => [t.preis.code, t.menge]);
  // ohne Maßnahme: offen, mit Trefferchance, ohne Wirkung auf die Kosten; eine Wohnung und ein Büro haben hier keine Heizung (keine Zahlen)
  const heute = rech(g).d; assert.deepEqual([heute.bestand.heizung!.moeglich[0]!.text, teile(heute).length, heute.luecken.some((l) => /Rückbau|Heizung/.test(l))], ['Gaskessel (Zentralheizung)', 0, false]); assert.ok(heute.bestand.heizung!.moeglich[0]!.gewicht > 0.5);
  assert.deepEqual([{ ...g, nutzung: 'wohnung' }, { ...g, nutzung: 'buero' }].map((x) => rech(x).h.elemente.some((e) => e.art === 'heizung')), [false, false]);
  // Wärmepumpe, Bestand offen: Gas oder Öl macht den Unterschied beim Rückbau; wofür der Baukasten keinen Rückbau hat, wird gemeldet
  const wp = a('heizung', 'wp_luft', 'ziel'), offen = rech(g, wp).d;
  assert.deepEqual(teile(offen), [['HZKESSEL', 1], ['HZGAS', 1], ['HZWP8', 1], ['HZHK', 10], ['HZFUELL', 300]]);
  assert.ok(offen.luecken.some((l) => /Etagenheizung/.test(l)) && offen.nichtRechenbar > 0.05 && offen.rueckfragen.some((f) => f.name === 'H.heizung' && f.anteil > 0) && offen.lv.schranke.some((x) => /H\.heizung ist nur angenommen/.test(x)));
  // festgestellt: Ölkessel mit Tank, zwei Wohnungen, 12 kW
  const oel = rech({ ...g, einheiten: 2 }, a('heizung', 'oelkessel'), wp, a('heizung_leistung', 'LWWP 12 kW', 'ziel')).d;
  assert.deepEqual(teile(oel), [['HZKESSEL', 1], ['HZTANK', 1], ['HZWP12', 1], ['HZHK', 18], ['HZFUELL', 300]]); assert.ok(!oel.luecken.some((l) => /Rückbau|Heizung/.test(l)));
  // Fernwärme hat keinen eigenen Rückbau in ihrer Vorlage – der alte Kessel geht wie bei den anderen; ein Gasgerät ersetzt den Gaskessel, die Gasleitung bleibt
  assert.deepEqual([rech(g, a('heizung', 'gaskessel'), a('heizung', 'fernwaerme', 'ziel')).d, rech(g, a('heizung', 'gaskessel'), a('heizung', 'gas', 'ziel')).d].map((d) => teile(d).map(([c]) => c)), [['HZKESSEL', 'HZGAS', 'HZFW'], ['HZKESSEL', 'HZGBW']]);
  // mehr als zwei Wohnungen: Der Abgleich der Vorlage passt nicht – gemeldet, nicht geschätzt
  const viele = rech({ ...g, nutzung: 'mfh', einheiten: 8 }, a('heizung', 'gaskessel'), wp).d; assert.ok(viele.kosten === null && viele.luecken.some((l) => /ein oder zwei Wohnungen, nicht für 8/.test(l)));
  // im Gebäudemodell: Technik als eigene Bauteilart, Herstellen KG 421, Rückbau KG 494
  const soll = sollAus('H', oel.bauteile, stoffquelle(k), new Map(), oel.bestand), nur = <T extends { kennung: string }>(l: T[]) => l.filter((x) => /heizung/.test(x.kennung));
  assert.deepEqual(nur(soll.bauteile).map((x) => [x.kennung, x.werte.art, x.werte.einheit, x.werte.menge, x.werte.name]), [['gw:heizung:bestand', 'heizung', 'stk', 1, 'Heizung'], ['gw:heizung:ziel', 'heizung', 'stk', 1, 'Heizung: Monoblock 12 kW im Bestand']]);
  assert.deepEqual(nur(soll.leistungen).map((x) => [x.kennung, x.kg, x.werte.einheit]), [['gw:heizung:herstellen', '421', 'stk'], ['gw:heizung:rueckbau', '494', 'stk']]);
  // dass es eine Heizung gibt, sagt derselbe Beleg wie, welche es ist – ihre Anzahl ist nicht „geschätzt“; eine Anzahl ohne Beleg ist es (Stufe D)
  assert.deepEqual([...nur(soll.bauteile), ...nur(soll.leistungen)].map((x) => x.belege?.menge), ['b', 'b', 'b', 'b']);
  { const z = (werte: Werte, mehr = {}) => ({ herkunft: { menge: GENERATOR }, werte, ...mehr }); assert.deepEqual([ohneQuelle(z({ menge: 6, einheit: 'stk' }), 'menge'), ohneQuelle(z({ menge: 20.9, einheit: 'm' }), 'menge'), ohneQuelle(z({ menge: 1, einheit: 'stk' }, { beleg: { menge: 'b' } }), 'menge'), ohneQuelle({ werte: { menge: 6 } }, 'menge')], [true, true, false, false]); }
  assert.deepEqual([...new Set(nur(soll.leistungen).map((x) => x.werte.teil))], ['technik']);   // der Bereich, über den sie zu einer Maßnahme gehört
  // die alte Heizung gibt es geplant nicht mehr – die neue tritt an ihre Stelle
  assert.deepEqual(nur(soll.bauteile).map((x) => [x.werte.zustand, !!x.statt]), [['abbruch', false], ['', true]]);
  assert.deepEqual(nur(soll.aufbauten).map((x) => x.werte.name), ['Heizung im Bestand: Ölkessel (Zentralheizung)', 'Heizung geplant: Monoblock 12 kW im Bestand', 'Heizung: Ölkessel und Öltank bis 5.000 l entsorgen']);
  assert.ok(Math.abs(kostenDerZeilen(soll, k, oel) - oel.wahrscheinlichste!.kosten.mittel) < 1);
});

test('Offene Werte (Entscheidung 23.12.2026): Der Aufbau der Wand im Bestand trägt seine Möglichkeiten mit Trefferchance, die Spanne der Wandstärke und den schwächsten Beleg; steht alles fest, ist nichts offen', async () => {
  const { moeglichLesen } = await import('../src/module/gebaeudewissen/generator');
  const g = { wohnflaeche: 180, geschosszahl: 2, dach_oben: 'kalt', dachform: 'sattel', keller: 'gemauert', nutzung: 'efh' };
  const zeilen: { id: string; werte: Werte }[] = [{ id: 'a1', werte: { gebaeude: 'H', eigenschaft: 'baujahr', wort: '1958–1968', zustand: 'bestand', beleg: 'angabe' } }, { id: 'a2', werte: { gebaeude: 'H', eigenschaft: 'daemmung_cm', zahl: 16, zustand: 'ziel', beleg: 'wahl' } }];
  const belege = belegeAusZeilen([{ id: 'angabe', werte: { stufe: 'B', quelle: 'Auskunft', methode: 'angabe' } }, { id: 'wahl', werte: { stufe: 'B', quelle: 'Entscheidung', methode: 'entscheidung' } }, { id: 'ort', werte: { stufe: 'A', quelle: 'Ortstermin', methode: 'gemessen' } }]);
  const k = katalogGanz('1958–1968'), wand = k.bestand;
  annahmenSpeichern(g, 'H', zeilen, belege, wand);
  const rech = () => { const h = hausAus(g, 'H', zeilen, belege, wand, HK)!; return durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256); };
  const d = rech(), b = d.bestand.wand!, soll = sollAus('H', d.bauteile, stoffquelle(k), new Map(), d.bestand);
  assert.ok(b.moeglich.length > 2 && Math.abs(b.moeglich.reduce((s, m) => s + m.gewicht, 0) - d.abgedeckt) < 0.02, `${b.moeglich.length} Möglichkeiten, zusammen ${b.moeglich.reduce((s, m) => s + m.gewicht, 0)}`);
  assert.ok(new Set(b.moeglich.map((m) => m.text)).size === b.moeglich.length && b.dicke!.von < b.dicke!.bis);
  const heute = soll.aufbauten.find((a) => a.kennung === 'gw:wand:bestand')!, m = moeglichLesen(heute.werte.moeglich)!;
  assert.equal(heute.werte.name, `Außenwand im Bestand: ${m.wahl[0]![0]}`, 'die gezeigte Möglichkeit steht zuerst');
  assert.equal(belege.get(b.beleg!)!.stufe, 'D');   // Baustoff und Dicke sind nur aus dem Katalog angenommen
  assert.deepEqual([heute.belege!.name, soll.bauteile.find((x) => /:bestand$/.test(x.kennung) && x.aufbau)!.belege!.aufbau, belege.get(b.belegZiel!)!.stufe], [b.beleg, b.beleg, 'D']);
  // … und dasselbe an jeder Schicht: was sie noch sein kann und wie dick (27.12.2026)
  const trag = heute.schichten.find((s) => s.kennung === 'trag')!, mt = moeglichLesen(trag.werte.moeglich)!;
  assert.ok(String(trag.werte.material).endsWith(mt.wahl[0]![0]) && mt.wahl.length > 2 && mt.dicke![0] <= mt.dicke![1] && mt.wahl.reduce((s, x) => s + x[1], 0) <= 1.001, trag.werte.moeglich as string);
  assert.deepEqual([trag.belege!.material, trag.belege!.dicke], [b.beleg, b.beleg]);
  assert.ok(moeglichLesen(heute.schichten[0]!.werte.moeglich)!.wahl.some(([x]) => x === 'keine solche Schicht'), 'die Vormauerschale gibt es nur bei einer zweischaligen Wand');
  assert.ok(soll.aufbauten.filter((x) => /:ziel/.test(x.kennung)).every((x) => x.schichten.every((s) => s.werte.moeglich === '')), 'was geplant ist, trägt keine Möglichkeiten');
  // jemand hat nachgesehen: eine Möglichkeit, nichts mehr offen – der Beleg ist der des Ortstermins, am geplanten Aufbau der schwächere der Entscheidung
  for (const [eig, w] of Object.entries({ bauart: 'einschalig', wandbaustoff: 'Hohlblock', dicke_cm: 30, gedaemmt: 'nein' })) zeilen.push({ id: `o-${eig}`, werte: { gebaeude: 'H', eigenschaft: eig, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand: 'bestand', beleg: 'ort' } });
  const fest = rech(), sollFest = sollAus('H', fest.bauteile, stoffquelle(k), new Map(), fest.bestand);
  assert.deepEqual([fest.bestand.wand!.moeglich.length, fest.bestand.wand!.beleg, fest.bestand.wand!.belegZiel], [1, 'ort', 'wahl']);
  assert.equal(sollFest.aufbauten.find((a) => a.kennung === 'gw:wand:bestand')!.werte.moeglich, ''); assert.ok(sollFest.aufbauten.find((a) => a.kennung === 'gw:wand:bestand')!.schichten.every((s) => s.werte.moeglich === '' && s.belege!.material === 'ort'));
});

test('Folgt aus und wirkt auf (Konzept, Ebene 5): abgelesen an den Zeilen, die dastehen – Raum und Sammelzeile, Wand aus dem Plan und Geplantes, Aufbau und seine Aussagen, Leistung, Wärmeschutz', async () => {
  const { folgtAus, wirktAuf } = await import('../src/module/gebaeudewissen/abhaengig');
  const { folgtText } = await import('../src/module/gebaeudewissen/generator');
  const z = (id: string, werte: Werte, beleg?: Record<string, string>) => ({ id, werte, ...(beleg ? { beleg } : {}) });
  const bad = z('bad', { nummer: '1.02', name: 'Bad', flaeche: 6.2, umfang: 10, hoehe: 2.5, fliesen: '', zustand: 'bestand' }, { flaeche: 'ort', umfang: 'plan' }), flur = z('flur', { name: 'Flur', flaeche: 4, zustand: 'bestand' }, { flaeche: 'plan' });
  const daten: Record<string, ReturnType<typeof z>[]> = {
    raum: [bad, flur],
    aufbau: [z('fl', { name: 'Fliesen' }), z('alt', { name: 'Linoleum' }), z('aw', { name: 'Außenwand im Bestand: Hohlblock 30 cm', kennung: 'gw:wand:bestand', folgt: folgtText([{ eigenschaft: 'bauart', wert: 'einschalig', beleg: 'iwu' }, { eigenschaft: 'dicke_cm', wert: 30, beleg: 'kat' }]) })],
    bauteil: [z('rb', { name: 'Böden: Fliesen', kennung: 'raumbuch:boden:fl', menge: 10.2, aufbau: 'fl' }), z('rba', { name: 'Böden: Linoleum', kennung: 'raumbuch:boden:alt:abbruch', menge: 6.2, aufbau: 'alt' }),
      z('pw', { name: 'Wand Süd', flaeche: 26 }, { flaeche: 'plan' }), z('gz', { name: 'Wand Süd: WDVS', kennung: 'gw:wand.eg:ziel:pw', menge: 26, aufbau: 'aw' }), z('gb', { name: 'Wand OG', kennung: 'gw:wand.og:bestand', menge: 40, aufbau: 'aw' })],
    leistung: [z('l1', { name: 'Wand Süd: Rückbau', bauteil: 'pw' })], beziehung: [z('b1', { art: 'ersetzt', von: 'pw', nach: 'gz' })], ws_bauteil: [z('w1', { kurz: 'AW 1', name: 'Außenwand', aufbau: 'aw' })] };
  const m = { alle: (o: string) => daten[o] ?? [], raumTeile: (r: string) => ({ boden: r === 'bad' ? { bestand: 'alt', ziel: 'fl', belege: { bestand: 'plan', ziel: 'wahl' } } : { bestand: null, ziel: 'fl', belege: { bestand: null, ziel: 'wahl' } } }) };
  const teil = (id: string) => daten.bauteil!.find((x) => x.id === id)!;
  assert.deepEqual(folgtAus('bauteil', teil('rb'), 'menge', m).map((x) => [x.text, x.belege, x.ziel?.id, x.ziel?.feld]), [['1.02 Bad · 6,2 m²', ['ort'], 'bad', 'flaeche'], ['Flur · 4 m²', ['plan'], 'flur', 'flaeche']]);
  assert.deepEqual(folgtAus('bauteil', teil('rba'), 'aufbau', m).map((x) => [x.text, x.belege]), [['1.02 Bad', ['plan']]]);   // was abgebrochen wird, sagt die Aussage zum Bestand
  assert.deepEqual(folgtAus('bauteil', teil('gz'), 'menge', m).map((x) => [x.text, x.belege, x.ziel]), [['Wand Süd · 26 m²', ['plan'], { objekt: 'bauteil', id: 'pw', feld: 'flaeche' }]]);
  assert.deepEqual(folgtAus('bauteil', teil('gb'), 'aufbau', m).map((x) => [x.text, x.belege]), [['Bauart der Außenwand: einschalig', ['iwu']], ['Dicke des Mauerwerks: 30 cm', ['kat']]]);
  assert.deepEqual([folgtAus('bauteil', teil('gb'), 'menge', m), folgtAus('bauteil', teil('pw'), 'flaeche', m)], [[], []]);   // geschätzt bzw. gesagt: Da folgt nichts aus anderen Zeilen
  assert.deepEqual(wirktAuf('raum', bad, 'flaeche', m).map((x) => x.text).sort(), ['Raumbuch: Böden: Fliesen', 'Raumbuch: Böden: Linoleum']);
  assert.deepEqual(wirktAuf('raum', flur, 'boden', m).map((x) => [x.text, x.ziel?.feld]), [['Raumbuch: Böden: Fliesen', 'aufbau']]);
  assert.deepEqual(wirktAuf('raum', bad, 'hoehe', m), []);   // ohne Aufbau an der Wand hängt an der Höhe nichts
  assert.deepEqual(wirktAuf('bauteil', teil('pw'), 'flaeche', m).map((x) => x.text), ['Geplant: Wand Süd: WDVS', 'Leistung: Wand Süd: Rückbau']);
  assert.deepEqual(wirktAuf('aufbau', daten.aufbau![2]!, 'name', m).map((x) => x.text), ['Wand Süd: WDVS', 'Wand OG', 'Wärmeschutz: AW 1 Außenwand']);
  // eine Schicht folgt aus denselben Angaben wie ihr Aufbau und wirkt über ihn
  const schicht = (aufbau: unknown) => ({ id: 's', werte: { aufbau, material: 'Mauerwerk', dicke: 30 } as never });
  assert.deepEqual(folgtAus('aufbau_schicht', schicht(teil('gb').werte.aufbau), 'dicke', m).map((x) => x.text), ['Bauart der Außenwand: einschalig', 'Dicke des Mauerwerks: 30 cm']);
  assert.deepEqual([folgtAus('aufbau_schicht', schicht(teil('gb').werte.aufbau), 'reihenfolge', m), folgtAus('aufbau_schicht', schicht(null), 'dicke', m)], [[], []]);
  assert.deepEqual(wirktAuf('aufbau_schicht', schicht(daten.aufbau![2]!.id), 'dicke', m).slice(1).map((x) => x.text), ['Wand Süd: WDVS', 'Wand OG', 'Wärmeschutz: AW 1 Außenwand']);
});

test('Lüftung, Solarthermie, Photovoltaik (24.12.2026): angenommen nach der Erhebung – was es nicht gibt, steht nicht im Gebäudemodell; das Neue kommt aus der Vorlage, die Wohnungslüftung je Wohnung', () => {
  // Häufigkeiten: summieren sich zu 1; im Neubau mehr Lüftung, im Süden mehr Solar, im Osten weniger Photovoltaik
  const v = (jahr: number, region: 'nord' | 'sued' | 'ost', art: 'efh' | 'mfh') => vorwissenAnlagen(HK, 'H', jahr, region, art), g_ = (l: Aussage[], w: string) => l.find((x) => x.wert === w)!.gewicht!;
  for (const l of Object.values(v(1960, 'nord', 'efh'))) assert.ok(Math.abs(l.reduce((s, x) => s + x.gewicht!, 0) - 1) < 1e-9);
  assert.ok(g_(v(1960, 'nord', 'efh').lueftung, 'keine') > 0.98 && g_(v(2015, 'nord', 'efh').lueftung, 'mit_wrg') > 0.3 && g_(v(1960, 'sued', 'efh').solarthermie, 'solar_ww') > g_(v(1960, 'nord', 'efh').solarthermie, 'solar_ww') && g_(v(1960, 'ost', 'efh').photovoltaik, 'pv') < g_(v(1960, 'nord', 'efh').photovoltaik, 'pv'));
  const PREIS: Record<string, number> = { LG200: 3000, LG300: 3500, LV: 1500, LBS: 400, LM: 800, K6: 2500, K10: 4000, SP300: 1500, SP800: 2600, PV8: 12000, PV20: 26000, BAT: 7000, ZP: 900, PVM: 500, SM: 700 };
  const k0 = katalogGanz('1949–1957'), k: Katalog = { ...k0, vorlagen: { ...k0.vorlagen, ...vorlagenAnlagen }, preis: (code) => (code in PREIS ? PD(code, PREIS[code]!) : k0.preis(code)) };
  const a = (eigenschaft: string, w: string, zustand = 'bestand') => ({ id: `${eigenschaft}${zustand}`, werte: { gebaeude: 'H', eigenschaft, wort: w, zustand, beleg: 'b' } as Werte });
  const rech = (geb: Werte, ...mehr: { id: string; werte: Werte }[]) => { const belege = belegeAusZeilen([{ id: 'b', werte: { stufe: 'A', quelle: 'Ortstermin', methode: 'gemessen' } }]), zeilen = [a('baujahr', '1949–1957'), ...mehr]; annahmenSpeichern(geb, 'H', zeilen, belege, k.bestand);
    const h = hausAus(geb, 'H', zeilen, belege, k.bestand, HK)!; assert.deepEqual(h.fehlend, []); return durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256); };
  const g: Werte = { wohnflaeche: 180, geschosszahl: 2, nutzung: 'efh', einheiten: 1 }, teile = (d: Durchstich, art: string) => d.wahrscheinlichste!.teile.filter((t) => t.art === art).map((t) => [t.preis.code, t.menge]);
  const zeilen = (d: Durchstich) => { const s = sollAus('H', d.bauteile, stoffquelle(k), new Map(), d.bestand), nur = <T extends { kennung: string }>(l: T[]) => l.filter((x) => /lueftung|solar|photo/.test(x.kennung)); return { b: nur(s.bauteile), l: nur(s.leistungen) }; };
  // ohne Maßnahme: angenommen „keine“, keine Kosten, keine Zeile im Gebäudemodell; festgestellt steht sie da
  const heute = rech(g); assert.deepEqual([heute.bestand.lueftung!.moeglich[0]!.text, heute.bestand.photovoltaik!.moeglich[0]!.text, zeilen(heute).b.length], ['keine', 'keine', 0]);
  assert.deepEqual(zeilen(rech(g, a('photovoltaik', 'pv'), a('lueftung', 'mit_wrg'))).b.map((x) => [x.kennung, x.werte.art, x.werte.zustand]), [['gw:lueftung:bestand', 'lueftung', 'bestand'], ['gw:photovoltaik:bestand', 'elektro', 'bestand']]);
  // neu: die Lüftung je Wohnung – im Mehrfamilienhaus mit Absperrvorrichtungen; Solar nach dem Zweck; Photovoltaik nach Dach und Speicher
  assert.deepEqual(teile(rech(g, a('lueftung', 'zentral', 'ziel')), 'lueftung'), [['LG200', 1], ['LV', 1], ['LM', 1]]);
  const mfh = rech({ ...g, nutzung: 'mfh', einheiten: 6 }, a('lueftung', 'zentral', 'ziel'), a('lueftung_leistung', 'WRG 300', 'ziel')); assert.deepEqual(teile(mfh, 'lueftung'), [['LG300', 6], ['LV', 6], ['LBS', 6], ['LM', 6]]);
  assert.deepEqual(['solar_ww', 'solar_hz'].map((w) => teile(rech(g, a('solarthermie', w, 'ziel')), 'solarthermie').map(([c]) => c)), [['K6', 'SP300', 'SM'], ['K10', 'SP800', 'SM']]);
  assert.deepEqual([teile(rech(g, a('photovoltaik', 'pv_speicher', 'ziel')), 'photovoltaik'), teile(rech({ ...g, dachform: 'flach', dach_oben: 'nichts' }, a('photovoltaik', 'pv', 'ziel')), 'photovoltaik')].map((l) => l.map(([c]) => c)), [['PV8', 'BAT', 'ZP', 'PVM'], ['PV20', 'ZP', 'PVM']]);
  const pv = zeilen(rech(g, a('photovoltaik', 'pv', 'ziel'))); assert.deepEqual([pv.b.map((x) => [x.kennung, x.werte.art]), pv.l.map((x) => [x.kennung, x.kg])], [[['gw:photovoltaik:ziel', 'elektro']], [['gw:photovoltaik:herstellen', '442']]]);
  // steht schon eine da, wird der Rückbau gemeldet und nicht geschätzt
  const doppelt = rech(g, a('photovoltaik', 'pv'), a('photovoltaik', 'pv', 'ziel')); assert.ok(doppelt.kosten === null && doppelt.luecken.some((l) => /Rückbau „Photovoltaikanlage“/.test(l)));
});

test('Haus für die Rechnung: Elemente und Aussagen aus dem Gebäude, Katalog aus den Katalogdaten – dieselben Funktionen für Ansicht und Server', () => {
  const g = { wohnflaeche: 180, geschosszahl: 2, dach_oben: 'ausgebaut', dachform: 'sattel', keller: 'gemauert', nutzung: 'efh' };
  const zeilen: { id: string; werte: Werte }[] = [{ id: 'a1', werte: { gebaeude: 'H', eigenschaft: 'baujahr', wort: '1958–1968', zustand: 'bestand', beleg: 'angabe' } },
    { id: 'a2', werte: { gebaeude: 'H', eigenschaft: 'daemmung_cm', zahl: 16, zustand: 'ziel', beleg: 'entscheidung' } }];
  const belege = belegeAusZeilen([{ id: 'angabe', werte: { stufe: 'B', quelle: 'Auskunft der Bauherrin', methode: 'angabe' } }, { id: 'entscheidung', werte: { stufe: 'B', quelle: 'Entscheidung', methode: 'entscheidung' } }]);
  // gerechnet wird nur mit dem, was gespeichert ist: Solange die Annahmen aus den Bibliotheken nicht am Gebäude stehen, fehlen sie – und das Haus sagt, welche
  const wand = katalogFuer('1958–1968').bestand, ohne = hausAus(g, 'H', zeilen, belege, wand, HK)!;
  assert.ok(ohne.fehlend.length >= 3 && ohne.fehlend.every((k) => k.startsWith(BIBLIOTHEK)) && !ohne.aussagen.some((x) => x.eigenschaft === 'bauart'));
  const soll = annahmenAus(g, 'H', zeilen, wand, HK);
  assert.deepEqual([...new Set(soll.map((x) => `${x.stufe} ${x.methode}`))].sort(), ['C statistik', 'D annahme']);   // Häufigkeiten des IWU · Übersicht, Regel, Katalog
  assert.deepEqual(soll.map((x) => x.kennung), annahmenAus(g, 'H', zeilen, wand, HK).map((x) => x.kennung));               // dieselbe Bibliothek, derselbe Inhalt: derselbe Beleg
  const angelegt = annahmenSpeichern(g, 'H', zeilen, belege, wand);
  assert.equal(angelegt, soll.reduce((n, x) => n + x.aussagen.length, 0));
  assert.equal(annahmenSpeichern(g, 'H', zeilen, belege, wand), 0);                                                     // was dasteht, entsteht nicht noch einmal
  const haus = hausAus(g, 'H', zeilen, belege, wand, HK)!;
  assert.deepEqual(haus.fehlend, []);
  assert.deepEqual(haus.elemente.map((e) => e.art), ['huelle', 'aussenwand', 'aussenwand', 'dachwand', 'dach', 'heizung', 'lueftung', 'solarthermie', 'photovoltaik']);
  assert.ok(haus.aussagen.some((x) => x.element === 'H' && x.eigenschaft === 'bauart' && x.gewicht != null));           // Vorwissen der Bauzeit
  // jede Annahme ist die gespeicherte Zeile mit ihrem Beleg – in der Reihenfolge der Bibliothek, Bedingung und Ersatzwert bleiben erhalten
  const bauart = haus.aussagen.filter((x) => x.eigenschaft === 'bauart'), dicke = haus.aussagen.filter((x) => x.eigenschaft === 'daemmung_cm' && x.zustand === 'bestand');
  assert.deepEqual(bauart.map((x) => [x.wert, x.stufe, x.quelle]), vorwissenAussenwand(HK, 'H', 1963, 'nord').filter((x) => x.eigenschaft === 'bauart').map((x) => [x.wert, x.stufe, x.quelle]));
  assert.ok(bauart.every((x) => x.id.startsWith(BIBLIOTHEK) && belege.get(x.beleg!)!.kennung === x.beleg) && Math.abs(bauart.reduce((s, x) => s + x.gewicht!, 0) - 1) < 1e-9);
  assert.ok(dicke.length > 3 && dicke.every((x) => x.sonst === 0 && x.wenn?.[0]?.eigenschaft === 'gedaemmt'));
  const leer = haus.aussagen.filter((x) => x.sonst === '');
  assert.ok(leer.length > 0 && leer.every((x) => x.stufe === 'D' && x.zustand === 'ursprung'), 'der leere Ersatzwert der Katalog-Annahmen bleibt ein Wert');
  // eine andere Bauzeit: Ihre Annahmen kommen daneben – die der alten stehen weiter da, zählen aber nicht mehr
  const vorher = zeilen.length;
  zeilen[0]!.werte.wort = '1979–1983';
  const wand79 = katalogFuer('1979–1983').bestand, zwischen = hausAus(g, 'H', zeilen, belege, wand79, HK)!;
  assert.ok(zwischen.fehlend.length > 0);
  assert.ok(annahmenSpeichern(g, 'H', zeilen, belege, wand79) > 0 && zeilen.length > vorher);
  const neu79 = hausAus(g, 'H', zeilen, belege, wand79, HK)!, anteil = (h: typeof haus) => h.aussagen.find((x) => x.eigenschaft === 'gedaemmt' && x.wert === 'ja')!.gewicht!;
  assert.deepEqual(neu79.fehlend, []);
  assert.ok(Math.abs(neu79.aussagen.filter((x) => x.eigenschaft === 'gedaemmt').reduce((s, x) => s + x.gewicht!, 0) - 1) < 1e-9 && anteil(neu79) !== anteil(haus));
  // zurück zur ersten Bauzeit: Ihre Annahmen stehen noch da und gelten wieder – nichts entsteht neu
  zeilen[0]!.werte.wort = '1958–1968';
  assert.equal(annahmenSpeichern(g, 'H', zeilen, belege, wand), 0);
  assert.deepEqual(hausAus(g, 'H', zeilen, belege, wand, HK)!.aussagen, haus.aussagen);
  // sagt jemand die Drempelhöhe selbst, folgt die Annahme dazu nicht mehr: Sie bleibt stehen und zählt nicht
  zeilen.push({ id: 'a3', werte: { gebaeude: 'H', eigenschaft: 'drempel_m', zahl: 1, zustand: 'bestand', beleg: 'angabe' } });
  assert.deepEqual(hausAus(g, 'H', zeilen, belege, wand, HK)!.aussagen.filter((x) => x.eigenschaft === 'drempel_m').map((x) => [x.wert, x.stufe]), [[1, 'B']]);
  zeilen.pop();
  assert.ok(haus.aussagen.some((x) => x.element === 'H' && x.eigenschaft === 'daemmung_cm' && x.zustand === 'ziel' && x.wert === 16));
  assert.ok(!haus.aussagen.some((x) => x.eigenschaft === 'daemmung_cm' && x.zustand === 'ziel' && x.wert === 0));      // die gespeicherte Entscheidung ersetzt die Vorgabe
  assert.equal(hausAus({ nutzung: 'efh' }, 'H', [], belege, wand, HK), null);                                                                // ohne Größe keine Schätzung
  // der Katalog: ohne Gerüst-Position nichts; mit allem, was die Außenwand braucht, rechnet er – das Dach nur, wenn seine Positionen da sind
  const pos = (code: string): KatPos => ({ code, kurz: code, einheit: 'm2', von: 8, mittel: 10, bis: 12, stunden: 0.2, genauigkeit: 'A' });
  const vorlagen = { wdvs: vorlageWdvs, rueckbauFassade: vorlageRueckbau }, zeit = bauzeit('1958–1968');
  const daten = (codes: string[]) => ({ positionen: new Map(codes.map((c) => [c, pos(c)])), vorlagen, bestand: { wand: reich }, haeufigkeiten: HK, baustoffe: { vz: stoff('Vollziegel', 0.81), ...RECHENWERTE } });
  assert.equal(katalogAus(daten([BANK_SCHMAL]), zeit), null);
  const kat = katalogAus(daten([GERUEST, BANK_SCHMAL]), zeit)!;
  assert.ok(kat.bestand.wand.einschalig && !kat.dach && kat.preis(GERUEST)!.jeTag === 16 / 0.2);
  assert.ok(katalogAus(daten(positionsnummern(vorlagen)), zeit)!.dach); assert.equal(VORLAGE_WDVS, '335.01');
  assert.equal(katalogAus({ ...daten([GERUEST, BANK_SCHMAL]), baustoffe: {} }, zeit), null);
  assert.equal(katalogAus({ ...daten([GERUEST, BANK_SCHMAL]), haeufigkeiten: [] }, zeit), null, 'ohne den Katalog „Baualtersklassen“ wird nicht gerechnet');
});


test('Aussagen: ein neuerer Stand derselben Quelle überholt den älteren – kein Widerspruch; wozu er nichts sagt, gilt der ältere weiter (Entscheidung 48)', () => {
  const belege = belegeAusZeilen([{ id: 'c', werte: { stufe: 'B', quelle: 'Haus.ifc, Stand 1' } }, { id: 'd', werte: { stufe: 'B', quelle: 'Haus.ifc, Stand 2', loest_ab: 'c' } },
    { id: 'e', werte: { stufe: 'B', quelle: 'Haus.ifc, Stand 3', loest_ab: 'd' } }, { id: 'x', werte: { stufe: 'B', quelle: 'Baubeschreibung' } }]);
  assert.deepEqual([belege.get('c')!.loestAb, belege.get('d')!.loestAb, belege.get('e')!.loestAb], [undefined, ['c'], ['d', 'c']]);
  const zeile = (id: string, eigenschaft: string, zahl: number, beleg: string) => ({ id, werte: { traeger: 'w', eigenschaft, zahl, zustand: 'bestand', beleg } });
  const a = aussagenAusZeilen([zeile('1', 'menge', 12, 'c'), zeile('2', 'dicke', 24, 'c'), zeile('3', 'menge', 14, 'e'), zeile('4', 'hoehe', 2.5, 'c'), zeile('5', 'hoehe', 2.6, 'x')], belege);
  const m = geltung(a, 'w', 'menge', 'bestand');
  assert.deepEqual([m.gilt?.wert, m.widerspruch.length, m.ueberholt.map((u) => u.id)], [14, 0, ['1']]);   // Stand 3 gilt, Stand 1 ist überholt – über Stand 2 hinweg
  assert.deepEqual([geltung(a, 'w', 'dicke', 'bestand').gilt?.wert, geltung(a, 'w', 'dicke', 'bestand').gilt?.beleg], [24, 'c']);   // unverändert: bleibt am alten Beleg
  assert.equal(geltung(a, 'w', 'hoehe', 'bestand').widerspruch.length, 2);   // eine andere Quelle ist kein neuerer Stand: Der Widerspruch steht da
});

test('Eingabe von Hand wird Aussage: neu, Korrektur mit demselben Beleg ändert dieselbe Aussage, Leeren entfernt nur die eigene (Entscheidungen 23.12.2026)', async () => {
  const { alsAussagen, istEingabe } = await import('../src/module/gebaeudewissen/eingabe');
  const { gebaeudemodell } = await import('../src/module/gebaeudemodell/beipackzettel');
  const m = gebaeudemodell.objekte.find((o) => o.name === 'bauteil')!;
  const zeilen = new Map<string, { id: string; geloescht: boolean; werte: Record<string, unknown> }>(), angaben: typeof zeilen = new Map(), beziehungen: typeof zeilen = new Map();
  let n = 0;
  const bestand = { zeile: (_o: string, id: string) => zeilen.get(id) as never, aussagen: (t: string) => [...angaben.values()].filter((z) => z.werte.traeger === t) as never[], beziehungen: (v: string) => [...beziehungen.values()].filter((z) => z.werte.von === v) as never[],
    quelle: (id: string) => (id === 'plan' ? 'Grundriss EG' : 'Ortstermin'), neueKennung: () => `neu${++n}` };
  const tun = (v: Parameters<typeof alsAussagen>[1], beleg = 'ort') => {
    const r = alsAussagen(m, v, bestand, { beleg, zustand: 'bestand' });
    for (const b of r.befehle) { const ziel = b.objekt === 'angabe' ? angaben : b.objekt === 'beziehung' ? beziehungen : zeilen;
      if (b.art === 'loeschen') ziel.delete(b.objektId); else ziel.set(b.objektId, { id: b.objektId, geloescht: false, werte: { ...(ziel.get(b.objektId)?.werte ?? {}), ...b.werte } }); }
    return r;
  };
  // anlegen: der Baustein ist nur der Gegenstand; was über ihn gesagt wird, steht als Aussage mit dem gewählten Beleg und Zustand
  const neu = tun({ objekt: 'bauteil', art: 'anlegen', objektId: 'w1', werte: { projekt: 'p', version: 'v', name: 'Wand Nord', menge: 12.5, lage: 'aussen', abmessung: '' } });
  { const { vorgang, ...ohne } = neu.befehle[0]!;
    assert.deepEqual(ohne, { objekt: 'bauteil', art: 'anlegen', objektId: 'w1', werte: { projekt: 'p', version: 'v', name: 'Wand Nord' } });
    assert.ok(vorgang && neu.befehle.length === 4 && neu.befehle.every((b) => b.vorgang === vorgang), 'was aus einer Eingabe wird, ist ein Vorgang'); }
  assert.deepEqual([...angaben.values()].map((z) => [z.werte.eigenschaft, z.werte.zahl ?? z.werte.wort, z.werte.beleg, z.werte.zustand, z.werte.traeger_art]), [['gibt_es', 'ja', 'ort', 'bestand', 'bauteil'], ['lage', 'aussen', 'ort', 'bestand', 'bauteil'], ['menge', 12.5, 'ort', 'bestand', 'bauteil']]);   // zuerst „gibt es“ im Zustand der Eingabe (Entscheidung 7), dann in der Reihenfolge der Felder
  // Korrektur mit demselben Beleg: dieselbe Aussage; mit einem anderen Beleg: eine zweite daneben
  assert.deepEqual(tun({ objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { menge: 13 } }).befehle.map((b) => [b.objekt, b.art, b.werte?.zahl]), [['angabe', 'aendern', 13]]);
  assert.deepEqual(tun({ objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { menge: 14, name: 'Wand N' } }, 'plan').befehle.map((b) => [b.objekt, b.art]), [['bauteil', 'aendern'], ['angabe', 'anlegen']]);
  assert.equal(angaben.size, 4);
  assert.deepEqual(tun({ objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { menge: 13 } }).befehle, []);   // nichts Neues gesagt
  // Leeren: nur die eigene Aussage geht – es gilt wieder der andere Beleg, mit Hinweis; wozu der gewählte nichts gesagt hat, das bleibt
  const leer = tun({ objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { menge: null } });
  assert.deepEqual([leer.befehle.map((b) => [b.objekt, b.art]), /Grundriss EG/.test(leer.hinweise[0]!), angaben.size], [[['angabe', 'loeschen']], true, 3]);
  const fremd = tun({ objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { menge: null } });
  assert.deepEqual([fremd.befehle, /bleibt der Wert/.test(fremd.hinweise[0]!)], [[], true]);
  // eine Verbindung ist eine Beziehung: „hat den Aufbau“
  assert.deepEqual(tun({ objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { aufbau: 'a1' } }).befehle.map((b) => [b.objekt, b.werte?.art, b.werte?.nach, b.werte?.nach_art, b.werte?.von_art]), [['beziehung', 'hat_aufbau', 'a1', 'aufbau', 'bauteil']]);
  // „grenzt an“ ist eine Beziehung, deren anderes Ende außerhalb des Modells liegt (Konzept: „Diese Außenwand grenzt an die Außenluft“): neu, geändert, gelesen, entfernt
  { const { beziehungenAlsAussagen, darstellung } = await import('../src/module/gebaeudewissen/darstellung');
    const grenzt = (w: string) => tun({ objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { grenzt_an: w } }).befehle.map((b) => [b.objekt, b.art, b.werte?.art, b.werte?.gegen, 'nach' in (b.werte ?? {})]);
    assert.deepEqual(grenzt('aussenluft'), [['beziehung', 'anlegen', 'grenzt_an', 'aussenluft', false]]);
    assert.deepEqual(grenzt('erdreich'), [['beziehung', 'aendern', undefined, 'erdreich', false]]);
    const soll = darstellung(m, 'w1', beziehungenAlsAussagen(m, [...beziehungen.values()] as never[], new Map([['ort', { stufe: 'A', quelle: 'Ortstermin' } as never]])));
    assert.deepEqual([soll.get('grenzt_an'), soll.get('aufbau')], [{ wert: 'erdreich', beleg: 'ort' }, { wert: 'a1', beleg: 'ort' }]);
    assert.deepEqual(grenzt(''), [['beziehung', 'loeschen', undefined, undefined, false]]); }
  // auch die Pflicht-Verbindung ist eine Beziehung (Punkt 42): Der Raum entsteht ohne sein Geschoss im Feld, die Beziehung im selben Vorgang
  { const raum = gebaeudemodell.objekte.find((o) => o.name === 'raum')!;
    const r = alsAussagen(raum, { objekt: 'raum', art: 'anlegen', objektId: 'r1', werte: { projekt: 'p', version: 'v', name: 'Bad', geschoss: 'eg' } }, bestand, { beleg: 'ort', zustand: 'bestand' });
    assert.deepEqual(r.befehle.map((b) => [b.objekt, b.art, 'geschoss' in (b.werte ?? {}), b.werte?.art ?? '', b.werte?.nach ?? '']), [['raum', 'anlegen', false, '', ''], ['angabe', 'anlegen', false, '', ''], ['beziehung', 'anlegen', false, 'gehoert_zu', 'eg']]);
    assert.deepEqual([r.befehle[1]!.werte?.eigenschaft, r.befehle[1]!.werte?.wort, r.befehle[1]!.werte?.zustand], ['gibt_es', 'ja', 'bestand']);   // auch den Raum gibt es im Zustand der Eingabe
    assert.ok(r.befehle[0]!.vorgang && r.befehle.every((b) => b.vorgang === r.befehle[0]!.vorgang)); }
  // was das Programm führt oder mit Herkunft schreibt, ist keine Eingabe von Hand
  zeilen.set('g1', { id: 'g1', geloescht: false, werte: { kennung: 'gw:wand:bestand' } });
  assert.deepEqual([istEingabe(m, { objekt: 'bauteil', art: 'aendern', objektId: 'g1', werte: { menge: 1 } }, zeilen.get('g1') as never), istEingabe(m, { objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { menge: 1 }, herkunft: 'geometrie' }, zeilen.get('w1') as never),
    istEingabe(m, { objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { name: 'x' } }, zeilen.get('w1') as never)], [false, false, false]);
});

test('„gibt es“ je Zustand (Entscheidung 7 vom 23.12.2026): das Feld „Zustand“ des Bauteils wird daraus errechnet, die Eingabe sagt es', async () => {
  const { gibtEs, zustandAusGibtEs } = await import('../src/module/gebaeudewissen/aussagen');
  const { darstellung } = await import('../src/module/gebaeudewissen/darstellung');
  const { alsAussagen } = await import('../src/module/gebaeudewissen/eingabe');
  const { gebaeudemodell } = await import('../src/module/gebaeudemodell/beipackzettel');
  const m = gebaeudemodell.objekte.find((o) => o.name === 'bauteil')!;
  const a = (wert: string, zustand: 'bestand' | 'ziel', stufe: 'A' | 'B' = 'A', beleg = 'b1') => ({ id: wert + zustand + beleg, element: 'w', eigenschaft: 'gibt_es', wert, stufe, quelle: 'Ortstermin', beleg, zustand });
  // im Bestand da und geplant nichts gesagt: bleibt (geerbt); geplant „nein“: Abbruch; nur geplant „ja“: neu; nichts gesagt: das Feld bleibt, wie es ist
  assert.equal(zustandAusGibtEs([a('ja', 'bestand')], 'w')!.wert, 'bestand');
  assert.deepEqual([zustandAusGibtEs([a('ja', 'bestand'), a('nein', 'ziel', 'B', 'plan')], 'w')!.wert, zustandAusGibtEs([a('ja', 'bestand'), a('nein', 'ziel', 'B', 'plan')], 'w')!.aussage.beleg], ['abbruch', 'plan']);
  assert.equal(zustandAusGibtEs([a('nein', 'ziel')], 'w')!.wert, 'abbruch');   // nur gesagt, dass es ihn geplant nicht gibt: heute gibt es ihn
  assert.equal(zustandAusGibtEs([a('ja', 'ziel')], 'w')!.wert, '');
  assert.equal(zustandAusGibtEs([], 'w'), undefined);
  assert.deepEqual([gibtEs([a('ja', 'ziel')], 'w', 'bestand'), gibtEs([a('ja', 'ziel')], 'w', 'fertig')?.ja, gibtEs([a('ja', 'bestand'), a('nein', 'ziel')], 'w', 'fertig')?.ja], [null, true, false]);
  assert.deepEqual(darstellung(m, 'w', [a('ja', 'bestand'), a('nein', 'ziel', 'B', 'plan')]).get('zustand'), { wert: 'abbruch', beleg: 'plan' });
  assert.equal(darstellung(m, 'w', [{ ...a('ja', 'ziel'), eigenschaft: 'menge', wert: 3 as never }]).has('zustand'), false);
  // Eingabe: „Abbruch“ sagt „gibt es“ im Bestand und „gibt es nicht“ geplant; zurück auf „neu“ nimmt die eigene Aussage zum Bestand wieder weg
  const angaben = new Map<string, { id: string; geloescht: boolean; werte: Record<string, unknown> }>(); let n = 0;
  const bestand = { zeile: () => ({ id: 'w', geloescht: false, werte: { projekt: 'p', version: 'v' } }) as never, aussagen: () => [...angaben.values()] as never[], beziehungen: () => [], quelle: () => 'Ortstermin', neueKennung: () => `n${++n}` };
  const tun = (zustand: string) => { const r = alsAussagen(m, { objekt: 'bauteil', art: 'aendern', objektId: 'w', werte: { zustand } }, bestand, { beleg: 'ort', zustand: 'ziel' });
    for (const b of r.befehle) if (b.art === 'loeschen') angaben.delete(b.objektId); else angaben.set(b.objektId, { id: b.objektId, geloescht: false, werte: { ...(angaben.get(b.objektId)?.werte ?? {}), ...b.werte } });
    return [...angaben.values()].map((z) => `${z.werte.zustand}:${z.werte.wort}`).sort().join(' '); };
  assert.equal(tun('abbruch'), 'bestand:ja ziel:nein');
  assert.equal(tun('bestand'), 'bestand:ja');
  assert.equal(tun(''), 'ziel:ja');
  // der Plan sagt „Abbruch“, vor Ort heißt es „Bestand“: Es bleibt – das steht dann ausdrücklich da, sonst gälte weiter der Plan
  angaben.clear(); for (const [id, z, w] of [['p1', 'bestand', 'ja'], ['p2', 'ziel', 'nein']] as const) angaben.set(id, { id, geloescht: false, werte: { eigenschaft: 'gibt_es', wort: w, zustand: z, beleg: 'plan' } });
  assert.equal(tun('bestand'), 'bestand:ja bestand:ja ziel:ja ziel:nein');
  // ein neues Bauteil, als Bestand eingetragen: Was sonst über es gesagt wird, gilt für den Bestand – auch wenn „Geplant“ gewählt ist
  const neu = alsAussagen(m, { objekt: 'bauteil', art: 'anlegen', objektId: 'x', werte: { projekt: 'p', version: 'v', name: 'Wand', zustand: 'bestand', menge: 4 } }, { ...bestand, aussagen: () => [] }, { beleg: 'ort', zustand: 'ziel' });
  assert.deepEqual(neu.befehle.filter((b) => b.objekt === 'angabe').map((b) => [b.werte?.eigenschaft, b.werte?.zahl ?? b.werte?.wort, b.werte?.zustand]), [['gibt_es', 'ja', 'bestand'], ['menge', 4, 'bestand']]);
});

test('Nach Raum: Flächen im Vergleich der Zustände (neu, bleibt, bisher – entfällt) und die Gruppe eines Treffers beim Hinzufügen', async () => {
  const { flaechenVon, gruppeVon } = await import('../src/module/gebaeudewissen/raumansicht');
  const a = (eigenschaft: string, wert: string, zustand: 'bestand' | 'ziel') => ({ id: eigenschaft + zustand, element: 'bad', eigenschaft, wert, stufe: 'A' as const, quelle: 'Ortstermin', beleg: 'b1', zustand });
  const alle = [a('boden', 'alt', 'bestand'), a('boden', 'neu', 'ziel'), a('decke', 'putz', 'bestand'), a('wand', 'fliese', 'ziel')];
  assert.deepEqual(flaechenVon(alle, 'bad', 'ziel').map((f) => [f.titel, f.im, f.aufbau]),
    [['Boden', 'neu', 'neu'], ['Boden, bisher', 'entfällt', 'alt'], ['Wände', 'neu', 'fliese'], ['Decke', 'bleibt', 'putz']]);
  // im Bestand ist da, was da ist – nichts ist „neu“, nur weil zum Zustand davor nichts gesagt ist
  assert.deepEqual(flaechenVon(alle, 'bad', 'bestand').map((f) => [f.titel, f.im, f.aufbau]), [['Boden', 'bleibt', 'alt'], ['Decke', 'bleibt', 'putz']]);
  // fertiggestellt erbt vom geplanten Zustand: alles bleibt
  assert.deepEqual(flaechenVon(alle, 'bad', 'fertig').map((f) => f.im), ['bleibt', 'bleibt', 'bleibt']);
  assert.deepEqual([gruppeVon('vorlage', '353.09'), gruppeVon('vorlage', '345'), gruppeVon('vorlage', '354.01'), gruppeVon('vorlage', '344.02'), gruppeVon('vorlage', '412'), gruppeVon('position', '353'), gruppeVon('position', '444'), gruppeVon('position', ''), gruppeVon('position', '461')],
    ['boden', 'wand', 'decke', 'stueck', 'technik', 'stueck', 'technik', 'stueck', 'stueck']);
  const { technikArt, kostengruppeNummer } = await import('../src/module/gebaeudemodell/beipackzettel');
  assert.deepEqual([technikArt('412'), technikArt('421.01'), technikArt('431'), technikArt('444'), technikArt('451'), technikArt('353'), kostengruppeNummer('sanitaer', '', ''), kostengruppeNummer('elektro', '', '')], ['sanitaer', 'heizung', 'lueftung', 'elektro', 'elektro', null, '410', '440']);
});

test('Werte von früher (Altbestand): nur Werte von Hand ohne Aussage; mit festem Zustand gilt die Eingabe für diesen, nicht für den des Bausteins', async () => {
  const { alsAussagen, werteVonFrueher } = await import('../src/module/gebaeudewissen/eingabe');
  const { gebaeudemodell } = await import('../src/module/gebaeudemodell/beipackzettel');
  const m = gebaeudemodell.objekte.find((o) => o.name === 'bauteil')!;
  const z = (werte: Record<string, unknown>, herkunft?: Record<string, string>) => ({ id: 'w1', geloescht: false, werte, ...(herkunft ? { herkunft } : {}) }) as never;
  // Menge von Hand, Lage aus dem Plan, Abmessung schon aus einer Aussage, Name ist kein errechnetes Feld
  assert.deepEqual(werteVonFrueher(m, z({ name: 'Wand', menge: 12.5, lage: 'aussen', abmessung: '3 × 4', einheit: '' }, { lage: 'ifc', abmessung: 'aussage' })), { menge: 12.5, zustand: '' });   // „gibt es“ ist noch nicht gesagt: Das Feld „Zustand“ geht mit, auch leer
  assert.equal(werteVonFrueher(m, z({ name: 'Wand', menge: 12.5 }, { menge: 'aussage', zustand: 'aussage' })), null);
  // … und wird für den je Projekt gewählten Zustand gesagt: „neu“ von früher, gewählt „Bestand heute“ = es gibt ihn im Bestand
  { const b = { zeile: () => z({ projekt: 'p', version: 'v' }), aussagen: () => [], beziehungen: () => [], quelle: () => '', neueKennung: () => 'n' };
    const sag = (zustand: 'bestand' | 'ziel', feld: string) => alsAussagen(m, { objekt: 'bauteil', art: 'aendern', objektId: 'w1', werte: { zustand: feld } }, b, { beleg: 'alt', zustand, fest: true }).befehle.map((x) => `${x.werte!.zustand}:${x.werte!.wort}`).join(' ');
    assert.deepEqual([sag('bestand', ''), sag('ziel', ''), sag('ziel', 'bestand'), sag('bestand', 'abbruch')], ['bestand:ja', 'ziel:ja', 'bestand:ja', 'bestand:ja ziel:nein']); }
  assert.equal(werteVonFrueher(m, z({ kennung: 'gw:wand:bestand', menge: 5 })), null);
  assert.equal(werteVonFrueher(m, z({ kennung: 'raumbuch:boden:a1', menge: 5 })), null);
  // fester Zustand: Am Baustein ist schon etwas für den Bestand gesagt – die Eingabe gilt trotzdem für „geplant“
  const bestand = { zeile: () => z({ projekt: 'p', version: 'v', name: 'Wand' }), aussagen: () => [{ id: 'a1', geloescht: false, werte: { traeger: 'w1', eigenschaft: 'lage', wort: 'aussen', zustand: 'bestand', beleg: 'ort' } }] as never[], beziehungen: () => [], quelle: () => '', neueKennung: () => 'neu1' };
  const v = { objekt: 'bauteil', art: 'aendern' as const, objektId: 'w1', werte: { menge: 12.5 } };
  assert.equal(alsAussagen(m, v, bestand, { beleg: 'alt', zustand: 'ziel' }).befehle[0]!.werte!.zustand, 'bestand');
  assert.equal(alsAussagen(m, v, bestand, { beleg: 'alt', zustand: 'ziel', fest: true }).befehle[0]!.werte!.zustand, 'ziel');
});

/** Ein Katalog, der auch Fenster kennt: Bestand, Tausch und Ausbau. */
const mitFenster = (jahr: string): Katalog => { const k = katalogGanz(jahr); return { ...k, vorlagen: { ...k.vorlagen, fenstertausch: vorlageFenster, fensterausbau: vorlageFensterausbau },
  preis: (code) => (code.startsWith('F') ? { ...PD(code, 10), kurz: code === 'FALT' ? 'Altfenster ausbauen, entsorgen' : code } : k.preis(code)),
  bestand: { ...k.bestand, fenster: Object.fromEntries(Object.entries(fensterReich).map(([art, v]) => [art, bestandLesen(v, bauzeit(jahr))])) } }; };
test('Fenster: Bestand aus Verglasung und Rahmen mit amtlichem U-Wert, Tausch und Ausbau je m², Fensterbank nur einmal; der Generator führt Bestand, Geplantes und Leistungen', async () => {
  const { fensterWahlen, fenstertausch } = await import('../src/module/gebaeudewissen/fenster');
  const { moeglichLesen } = await import('../src/module/gebaeudewissen/generator');
  const k = mitFenster('1958–1968');
  // Das neue Fenster ohne U-Wert im Text (Kastenfenster) lässt sich nicht rechnen und steht nicht zur Wahl
  assert.deepEqual(fensterWahlen(vorlageFenster).map((x) => [x.wert, x.u]), [['Kunststoff', 0.95], ['Holz', 0.8]]);
  // je m²: die Mengen der Vorlage ÷ 1,75 m²; „Altfenster ausbauen“ der Vorlage zählt nicht – das macht der Ausbau nach dem Rahmen
  const alt = { id: 'fenster', name: 'Fenster', text: 'Holzfenster', material: 'holz', teile: [], schicht: true };
  const t = fenstertausch(k, alt, 'Kunststoff', false)!, je = (x: typeof t) => Object.fromEntries([...x.neu.flatMap((l) => l.teile), ...x.ausbau.teile].map(([c, m]) => [c, Math.round(m * 100) / 100]));
  assert.deepEqual(je(t), { FKU: 1, FLEI: 2, FBANK: 0.8, FANSCHLUSS: 3, FAB3: 0.57, FENTH: 0.03 });
  assert.deepEqual(Object.keys(je(fenstertausch(k, alt, 'Kunststoff', true)!)), ['FKU', 'FLEI', 'FANSCHLUSS', 'FAB3', 'FENTH'], 'mit neuer Dämmung bringt das WDVS die Fensterbank mit');
  assert.deepEqual(Object.keys(je(fenstertausch(k, { ...alt, material: 'metall' }, 'Holz', false)!)).filter((c) => /^FENT|^FHO/.test(c)), ['FHO', 'FENTM']);

  // Ein Haus von 1965: ohne Maßnahme bleibt der Bestand offen (Verglasung nach der Erhebung, Rahmen nach dem Katalog) und kostet nichts
  const { el, grund } = ganzesHaus(2, 1963), fel: Element[] = [...el, ...['w0', 'w1', 'dw'].map((an): Element => ({ id: `f.${an}`, art: 'fenster', teilVon: 'h', an, name: `Fenster ${an}` }))];
  const basis = [...grund, belegt('z', 'h', 'daemmung_cm', 0, 'ziel'), ...vorwissenFenster(HK, 'h', 1963), ...vorwissenBestand('h', k.bestand.fenster!, 'verglasung', 'bestand')];
  const ziel = (w: string) => belegt('fz', 'h', 'fenster', w, 'ziel');
  const ohne = rechne(fel, [...basis, ziel('keine')], k, {}, 'kosten', 256), b = ohne.bestand.fenster!;
  assert.deepEqual([ohne.fehlt, ohne.luecken.filter((l) => /Fenster/.test(l)), ohne.wahrscheinlichste!.flaecheFenster], [[], [], 16]);
  assert.deepEqual(b.moeglich.map((m) => [m.text, Math.round(m.gewicht * 1000)]).sort(), [['Holzfenster', 528], ['Kunststofffenster', 472]].sort(), 'Holz: 5,6 % + je die Hälfte von 38,5 % und 55,8 %');
  assert.ok(ohne.uFensterBestand!.von >= 1.6 && ohne.uFensterBestand!.bis <= 5 && ohne.uFensterBestand!.von < ohne.uFensterBestand!.bis);
  assert.deepEqual([ohne.uFensterZiel!.von, ohne.uFensterZiel!.bis], [ohne.uFensterBestand!.von, ohne.uFensterBestand!.bis]);
  assert.ok(!ohne.wahrscheinlichste!.teile.some((x) => x.art === 'fenster') && !ohne.wahrscheinlichste!.schritte.some((x) => x.name === 'Fenster tauschen'));
  // ohne Fenster im Katalog (ältere Fassung) fragt und rechnet niemand danach
  const alteFassung = rechne(fel, [...grund, belegt('z', 'h', 'daemmung_cm', 0, 'ziel')], katalogGanz('1958–1968'));
  assert.deepEqual([alteFassung.uFensterBestand, alteFassung.bestand.fenster, alteFassung.fehlt.filter((x) => /fenster|verglasung|rahmen/.test(x) && !/fensterbank/.test(x))], [null, null, []]);

  // Tausch: U-Wert des neuen, Kosten = Fläche × Positionen je m²; der Rahmen zählt jetzt fürs verbindliche LV
  const neu = rechne(fel, [...basis, ziel('Kunststoff')], k, {}, 'kosten', 256);
  assert.deepEqual([neu.uFensterZiel!.von, neu.uFensterZiel!.bis], [0.95, 0.95]);
  // ein U-Wert laut Datenblatt geht dem Pauschalwert und dem der Vorlage vor – ohne Tausch bleibt der von heute (26.12.2026)
  const blatt = [...basis, belegt('uh', 'h', 'fenster_uw', 1.8, 'bestand'), belegt('un', 'h', 'fenster_uw_neu', 0.8, 'ziel')], mitBlatt = (w: string) => { const x = rechne(fel, [...blatt, ziel(w)], k, {}, 'kosten', 256); return [x.uFensterBestand!.von, x.uFensterBestand!.bis, x.uFensterZiel!.von, x.uFensterZiel!.bis]; };
  assert.deepEqual([mitBlatt('Kunststoff'), mitBlatt('keine')], [[1.8, 1.8, 0.8, 0.8], [1.8, 1.8, 1.8, 1.8]]);
  assert.ok(neu.wahrscheinlichste!.schritte.some((s) => s.name === 'Fenster tauschen' && s.tage > 0));
  assert.ok(neu.lv.schranke.some((s) => s.startsWith('h.rahmen')) && !ohne.lv.schranke.some((s) => s.startsWith('h.rahmen')));
  const v = neu.aenderungen.find((x) => x.bauteil === 'Fenster')!.vergleich;
  assert.deepEqual([v.schichten.find((s) => s.id === 'fenster')!.aenderung, ohne.aenderungen.find((x) => x.bauteil === 'Fenster')!.vergleich.bauteil], ['ersetzt', 'bleibt']);
  const soll = sollAus('h', neu.bauteile, stoffquelle(k), new Map(), neu.bestand), f = soll.bauteile.filter((x) => x.werte.art === 'fenster');
  assert.deepEqual(f.map((x) => [x.kennung, x.werte.menge, x.werte.zustand]).slice(0, 2), [['gw:f.w0:bestand', 6, 'abbruch'], ['gw:f.w0:ziel', 6, '']]);
  assert.deepEqual(soll.leistungen.filter((l) => l.kennung.startsWith('gw:f.w0')).map((l) => [l.kennung, l.kg, l.werte.art, l.werte.menge, l.bauteil]), [['gw:f.w0:herstellen', '334', 'herstellen', 6, 'gw:f.w0:ziel'], ['gw:f.w0:rueckbau', '394', 'rueckbau', 6, 'gw:f.w0:bestand']]);
  assert.ok(Math.abs(kostenDerZeilen(soll, k, neu) - neu.wahrscheinlichste!.kosten.mittel) < 0.5, 'die Zeilen kosten, was die Rechnung sagt');
  const heute = soll.aufbauten.find((x) => x.kennung === 'gw:fenster:bestand')!, m = moeglichLesen(heute.werte.moeglich)!;
  // alle Fenster werden ersetzt: Ihr Aufbau im Bestand entfällt geplant – ohne Tausch bleibt er
  assert.deepEqual([heute.werte.zustand, sollAus('h', ohne.bauteile, stoffquelle(k), new Map(), ohne.bestand).aufbauten.find((x) => x.kennung === 'gw:fenster:bestand')!.werte.zustand], ['abbruch', 'bestand']);
  assert.ok(m.wahl.length === 2 && m.u && !m.dicke);
  assert.match(String(soll.aufbauten.find((x) => x.kennung === 'gw:fenster:ziel')!.werte.name), /Fenster geplant: Kunststofffenster Uw 0,95/);
  // der U-Wert steht am Aufbau (amtlich bzw. wie die Vorlage ihn nennt) – der Wärmeschutz liest ihn dort
  assert.deepEqual([heute.werte.u_wert, soll.aufbauten.find((x) => x.kennung === 'gw:fenster:ziel')!.werte.u_wert], [neu.wahrscheinlichste!.uFensterBestand, 0.95]);
  // Kosten zählen den Tausch bei den Öffnungen; ins LV geht aus dem Modell nur der Ausbau – das neue Fenster kommt wie jedes über die Fensterliste
  { const { postenAus, bereichVon } = await import('../src/module/baukosten/rechnen'), { bauteileInsLv } = await import('../src/module/ava/modellplan');
    const E = (z: { kennung: string; aufbau: string | null; werte: Werte; bauteil?: string | null }): { id: string; werte: Werte } => ({ id: z.kennung, werte: { ...z.werte, aufbau: z.aufbau, ...('bauteil' in z ? { bauteil: z.bauteil ?? null } : {}) } });
    const posten = postenAus(f.map(E), soll.leistungen.filter((l) => l.kennung.startsWith('gw:f.')).map(E)).filter((x) => x.werte.zustand !== 'bestand');
    assert.deepEqual([...new Set(posten.map((x) => `${x.id.split(':').at(-1)} ${x.werte.art}`))].sort(), ['herstellen fenster', 'rueckbau sonstiges']);
    assert.equal(bereichVon({ art: 'fenster' } as never), 'Öffnungen – Fenster und Türen');
    const lv = bauteileInsLv(posten, Object.fromEntries(soll.aufbauten.map((x) => [x.kennung, { id: x.kennung, werte: x.werte }])), soll.aufbauten.flatMap((x) => x.schichten.map((y) => ({ id: y.kennung, werte: { ...y.werte, aufbau: x.kennung } }))), {});
    assert.deepEqual(lv.filter((x) => x.art === 'normal').map((x) => x.katalog).sort(), ['FAB3', 'FENTH']); }
  // Fenster aus dem Plan: kein eigenes im Bestand – das neue tritt neben jedes einzelne und übernimmt Geschoss und Maße
  const plan = sollAus('h', neu.bauteile, stoffquelle(k), new Map([['f.w0', [{ id: 'F1', name: 'Fenster Küche', flaeche: 2, beleg: 'ifc', ort: { geschoss: 'eg', laenge: 1.6, hoehe: 1.25 } }, { id: 'F2', name: 'Fenster Bad', flaeche: 4, beleg: 'ifc', ort: { geschoss: 'eg', laenge: null, hoehe: null } }]]]), neu.bestand);
  const p = plan.bauteile.filter((x) => x.kennung.startsWith('gw:f.w0'));
  assert.deepEqual(p.map((x) => [x.kennung, x.ersetzt, x.werte.geschoss, x.werte.laenge ?? null, x.werte.menge, x.belege!.menge]), [['gw:f.w0:ziel:F1', 'F1', 'eg', 1.6, 2, 'ifc'], ['gw:f.w0:ziel:F2', 'F2', 'eg', null, 4, 'ifc']]);
  // mit neuer Dämmung zählt die Fensterbank einmal – beim WDVS
  const beides = rechne(fel, [...basis.filter((x) => x.id !== 'z'), belegt('z', 'h', 'daemmung_cm', 16, 'ziel'), ziel('Kunststoff')], k, {}, 'kosten', 256);
  assert.ok(beides.wahrscheinlichste!.teile.some((x) => x.art === 'fensterbank') && !beides.wahrscheinlichste!.teile.some((x) => x.preis.code === 'FBANK'));
  // ins LV kommt, was an der Wand neu ist – das Mauerwerk dahinter steht schon da (24.12.2026: es stand ohne Preis als Position im LV), beschrieben bleibt der ganze Aufbau
  { const { postenAus } = await import('../src/module/baukosten/rechnen'), { bauteileInsLv } = await import('../src/module/ava/modellplan');
    const E = (z: { kennung: string; aufbau: string | null; werte: Werte; bauteil?: string | null }): { id: string; werte: Werte } => ({ id: z.kennung, werte: { ...z.werte, kennung: z.kennung, aufbau: z.aufbau, ...('bauteil' in z ? { bauteil: z.bauteil ?? null } : {}) } });
    const s2 = sollAus('h', beides.bauteile, stoffquelle(k), new Map(), beides.bestand), wand = s2.bauteile.filter((x) => x.werte.art === 'aussenwand'), posten = postenAus(wand.map(E), s2.leistungen.filter((l) => l.werte.art === 'herstellen' && wand.some((w) => w.kennung === l.bauteil)).map(E));
    const lv = bauteileInsLv(posten.filter((x) => x.werte.zustand !== 'bestand'), Object.fromEntries(s2.aufbauten.map((x) => [x.kennung, { id: x.kennung, werte: x.werte }])), s2.aufbauten.flatMap((x) => x.schichten.map((y) => ({ id: y.kennung, werte: { ...y.werte, aufbau: x.kennung } }))), {});
    const normal = lv.filter((x) => x.art === 'normal'); assert.ok(normal.length > 0 && normal.every((x) => x.katalog), normal.map((x) => x.kurztext).join(', '));
    assert.match(lv.find((x) => x.art === 'hinweis')!.langtext, /Mauerwerk|ziegel|stein/i); }
});

test('Flächen eines Wohngebäudes nach dem Flächenschätzverfahren des IWU (24.12.2026): Stufe C mit Quelle, die Außenwand hängt an den Nachbarhäusern; andere Gebäude bleiben bei den eigenen Richtwerten, Stufe D', async () => {
  const { wohnhausFlaechen, QUELLE_FLAECHEN } = await import('../src/module/gebaeudewissen/flaechen');
  // Tabelle 14 und Gleichungen 7 bis 13, nachgerechnet: 140 m² auf zwei Vollgeschossen; dieselbe Größe aus der Grundfläche und der Brutto-Grundfläche
  const r = (x: number) => Math.round(x * 10) / 10, haus = { vollgeschosse: 2, dachgeschoss: false, kellerBeheizt: false, keller: true };
  const f = wohnhausFlaechen({ ...haus, wohnflaeche: 140 })!;
  assert.deepEqual([r(f.fassade.frei), r(f.fassade.eins), r(f.fassade.zwei), r(f.fenster), r(f.boden)], [96.2, 76.2, 56.2, 28, 93.1]);
  assert.deepEqual([wohnhausFlaechen({ ...haus, grundflaeche: 93.1 })!, wohnhausFlaechen({ ...haus, bgf: 3 * 93.1 })!].map((x) => r(x.fassade.frei)), [96.2, 96.2]);
  assert.deepEqual([r(wohnhausFlaechen({ ...haus, dachgeschoss: true, wohnflaeche: 165 })!.schraege), r(wohnhausFlaechen({ ...haus, wohnflaeche: 140, raumhoehe: 3 })!.fassade.frei), r(wohnhausFlaechen({ ...haus, wohnflaeche: 140, raumhoehe: 2.6 })!.fassade.frei)], [90, 115.4, 96.2]);
  assert.equal(wohnhausFlaechen(haus), null);

  const k = katalogGanz('1958–1968'), a = (eigenschaft: string, w: string | number) => ({ id: eigenschaft, werte: { gebaeude: 'H', eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand: 'bestand', beleg: 'hand' } as Werte });
  const rech = (g: Werte, ...mehr: ReturnType<typeof a>[]) => { const belege = belegeAusZeilen([{ id: 'hand', werte: { stufe: 'A', quelle: 'vor Ort', methode: 'gemessen' } }]), z = [a('baujahr', '1958–1968'), ...mehr]; annahmenSpeichern(g, 'H', z, belege, k.bestand);
    const h = hausAus(g, 'H', z, belege, k.bestand, HK)!; assert.deepEqual(h.fehlend, []); return { h, belege, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256) }; };
  const wand = (x: ReturnType<typeof rech>) => r(x.d.bauteile.filter((b) => ['aussenwand', 'dachwand'].includes(b.art)).reduce((m, b) => m + b.flaeche, 0));
  const g = { nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, dach_oben: 'kalt', dachform: 'sattel', keller: 'ohne' };
  // freistehend ist am häufigsten: gezeigt wird das, gefragt wird danach – jede Antwort nimmt die übrigen Möglichkeiten weg
  const offen = rech(g), mitte = rech(g, a('nachbarn', 'zwei')), angabe = rech({ ...g, nachbarn: 'zwei' });
  // dazu der Giebel am kalten Dachraum (Entscheidung von Matthias, 25.12.2026): Er wird mit der Fassade gedämmt – freistehend zwei Dreiecke, zwischen zwei Nachbarhäusern keiner
  assert.deepEqual([wand(offen), wand(mitte), wand(angabe)], [186.2, 84.4, 84.4]);
  { const giebel = offen.d.bauteile.find((b) => b.element === 'wand.giebel')!, geschosse = offen.d.bauteile.filter((b) => b.art === 'aussenwand');
    assert.ok(giebel.ungeheizt && r(giebel.flaeche) === 21.8 && !mitte.d.bauteile.some((b) => b.element === 'wand.giebel' && b.flaeche > 0), `Giebel ${giebel.flaeche} m²`);
    // in den Kosten zählt er mit, im Wärmeverlust nicht: Mit Dämmung kostet das Haus mit Giebel mehr, der Verlust ist U × Fläche der Geschosse allein
    const mit = rech(g, { id: 'z', werte: { gebaeude: 'H', eigenschaft: 'daemmung_cm', zahl: 16, zustand: 'ziel', beleg: 'hand' } as Werte }), ohne = rech({ ...g, dachform: 'walm' }, { id: 'z', werte: { gebaeude: 'H', eigenschaft: 'daemmung_cm', zahl: 16, zustand: 'ziel', beleg: 'hand' } as Werte });
    assert.ok(!ohne.d.bauteile.some((b) => b.element === 'wand.giebel') && mit.d.kosten!.mitte > ohne.d.kosten!.mitte, `mit Giebel ${Math.round(mit.d.kosten!.mitte)} €, Walmdach ohne ${Math.round(ohne.d.kosten!.mitte)} €`);
    assert.equal(r(geschosse.reduce((m, b) => m + b.flaeche, 0)), 164.4);
    // wird er nicht mitgedämmt (gefragt je Haus): dieselben Kosten wie ohne Giebel; bis zur Antwort zählt er mit, als Annahme
    const ziel = (e: string, w: Partial<Werte>) => ({ id: `z${e}`, werte: { gebaeude: 'H', eigenschaft: e, zustand: 'ziel', beleg: 'hand', ...w } as Werte }), nein = rech(g, ziel('daemmung_cm', { zahl: 16 }), ziel('giebel_daemmen', { wort: 'nein' })), ja = rech(g, ziel('daemmung_cm', { zahl: 16 }), ziel('giebel_daemmen', { wort: 'ja' }));
    assert.deepEqual([Math.round(nein.d.kosten!.mitte), Math.round(ja.d.kosten!.mitte)], [Math.round(ohne.d.kosten!.mitte), Math.round(mit.d.kosten!.mitte)]);
    assert.ok(nein.d.bauteile.some((b) => b.element === 'wand.giebel' && r(b.flaeche) === 21.8 && !b.teile.length), 'der Giebel steht da, an ihm wird nichts gemacht');
    assert.deepEqual([nein.d.uZiel?.bis, nein.d.uZiel?.von], [mit.d.uZiel?.bis, mit.d.uZiel?.von], 'der U-Wert der Wand danach ist der der warmen Wände');
    const giebelwort = (x: Haus) => x.aussagen.filter((v) => v.eigenschaft === 'giebel_daemmen').map((v) => [v.wert, v.stufe]);
    assert.equal(JSON.stringify([giebelwort(mit.h), giebelwort(ja.h).map((v) => v[0]), giebelwort(ohne.h)]), JSON.stringify([[['ja', 'D']], ['ja'], []]));
    // der Wärmeverlust heute (U × Fläche) ist derselbe wie beim Walmdach ohne Giebel: Die Wände der Geschosse sind gleich groß
    const erwartet = (v: { x: number; g: number }[]) => v.reduce((m, p) => m + p.x * p.g, 0) / v.reduce((m, p) => m + p.g, 0), walm = rech({ ...g, dachform: 'walm' });
    assert.ok(Math.abs(erwartet(offen.d.roh.verlust()) - erwartet(walm.d.roh.verlust())) < 1e-6 && erwartet(offen.d.roh.verlust()) > 50, `${erwartet(offen.d.roh.verlust())} W/K`); }
  const n = offen.d.offen.find((o) => /nachbarn/.test(o.name))!;
  assert.deepEqual([n.moeglich.map((m) => [m.wert, Math.round(m.gewicht * 1000) / 10]), mitte.d.offen.some((o) => /nachbarn/.test(o.name))], [[['frei', 65], ['eins', 25.6], ['zwei', 9.4]], false]);
  // im Gebäudemodell steht die Menge mit dem Beleg des Verfahrens da
  const beleg = (x: ReturnType<typeof rech>, el: string) => { const b = x.belege.get(x.h.flaechenBeleg.get(el) ?? ''); return b ? [b.stufe, b.quelle] : null; };
  for (const el of offen.h.elemente.filter((e) => ['aussenwand', 'fenster', 'decke_oben', 'boden'].includes(e.art)).map((e) => e.id)) assert.deepEqual([el, beleg(offen, el)], [el, ['C', QUELLE_FLAECHEN]]);
  assert.deepEqual(beleg(rech({ ...g, geschosszahl: null }), 'decke_oben')?.[0], 'D', 'ohne Geschosszahl ist auch das nur geschätzt');

  // ausgebautes Dach: die festgestellte Neigung gilt für die Dachfläche; sind Neigung und Drempel festgestellt, folgt die Wand des Dachgeschosses aus der
  // Geometrie – am Nachbarhaus steht ein Giebel, der keine Außenwand ist
  const dg = { ...g, dach_oben: 'ausgebaut' }, dach = (x: ReturnType<typeof rech>) => r(x.d.bauteile.find((b) => b.art === 'dach')!.flaeche), dachwand = (x: ReturnType<typeof rech>) => r(x.d.bauteile.find((b) => b.art === 'dachwand')!.flaeche);
  const boden = 1.33 * 140 / 2.75, steil = rech(dg, a('dachneigung', 45)), genau = rech(dg, a('dachneigung', 45), a('drempel_m', 1), a('nachbarn', 'frei')), reihe = rech(dg, a('dachneigung', 45), a('drempel_m', 1), a('nachbarn', 'zwei'));
  assert.deepEqual([dach(rech(dg)), Math.abs(dach(steil) - boden * Math.SQRT2) < 0.1], [r(1.5 * 140 / 2.75), true]);
  const b = Math.sqrt(boden / 1.5);   // Hausbreite am Giebel; über 1 m Drempel zwei Giebeldreiecke bei 45°
  assert.ok(Math.abs(dachwand(genau) - dachwand(reihe) - 2 * b * (b / 4 + 1)) < 0.3, `${dachwand(genau)} ${dachwand(reihe)}`);

  // ein Bürogebäude: keine Untersuchung, eigene Richtwerte – kein Beleg an der Menge, Stufe D in der Rechnung
  const buero = rech({ ...g, nutzung: 'buero', dach_oben: 'nichts', dachform: 'flach' });
  assert.deepEqual([buero.h.flaechenBeleg.size, buero.h.aussagen.filter((x) => ['laenge', 'hoehe', 'oeffnungen_m2'].includes(x.eigenschaft)).every((x) => x.stufe === 'D')], [0, true]);
});

test('Teilplan (Entscheidung vom 24.12.2026): Zeigt ein Plan nur einen Teil eines Geschosses, zählen seine Wände und Fenster mit ihrem Beleg – der Rest des Geschosses bleibt geschätzt; zusammen ist es so viel Wand wie ohne Plan', async () => {
  const { planmasse } = await import('../src/module/gebaeudewissen/plan');
  const k = katalogGanz('1958–1968'), g = { nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, nachbarn: 'zwei', dach_oben: 'kalt', dachform: 'sattel', keller: 'ohne' };
  const belegListe = () => belegeAusZeilen([{ id: 'hand', werte: { stufe: 'A', quelle: 'vor Ort', methode: 'gemessen' } }, { id: 'ifc', werte: { stufe: 'B', quelle: 'Wohnung.ifc', methode: 'plan', umfang: 'teil' } }, { id: 'land', werte: { stufe: 'B', quelle: '3D-Gebäudemodell', methode: 'plan' } }]);
  const a = (eigenschaft: string, w: string | number, beleg = 'hand', zustand = 'bestand') => ({ id: eigenschaft + zustand, werte: { gebaeude: 'H', eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg } as Werte });
  const wandZeile = (id: string, flaeche: number) => ({ id, werte: { art: 'aussenwand', geschoss: 'eg', name: `Wand ${id}`, flaeche, zustand: 'bestand' } as Werte, beleg: { flaeche: 'ifc' } });
  const fenster = { id: 'f1', werte: { art: 'fenster', geschoss: 'eg', laenge: 1.25, hoehe: 1.6, menge: 2, einheit: 'stk', zustand: 'bestand' } as Werte, beleg: { laenge: 'ifc' } };
  const rech = (teile: Parameters<typeof planmasse>[0], ...mehr: ReturnType<typeof a>[]) => { const belege = belegListe(), z = [a('baujahr', '1958–1968'), a('daemmung_cm', 16, 'hand', 'ziel'), a('bauart', 'einschalig'), a('gedaemmt', 'nein'), ...mehr]; annahmenSpeichern(g, 'H', z, belege, k.bestand);
    const h = hausAus(g, 'H', z, belege, k.bestand, HK, planmasse(teile, [{ id: 'eg', werte: { ebene: 0 } }], new Set()))!, d = durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256); return { h, d, soll: sollAus('H', d.bauteile, stoffquelle(k), h.planTeile, d.bestand, h.flaechenBeleg) }; };
  const r = (x: number) => Math.round(x * 10) / 10, wand = (x: ReturnType<typeof rech>, id: string) => { const b = x.d.bauteile.find((y) => y.element === id); return b ? r(b.flaeche) : null; }, summe = (x: ReturnType<typeof rech>) => r(x.d.bauteile.filter((b) => b.art === 'aussenwand').reduce((m, b) => m + b.flaeche, 0));
  // das Reihenmittelhaus hat je Geschoss 56,2 m² Fassade, davon 14 m² Fenster: 42,2 m² netto. Der Plan zeigt 20 m² Wand und 4 m² Fenster davon
  const ohne = rech([]), teil = rech([wandZeile('w1', 12), wandZeile('w2', 8), fenster]);
  assert.deepEqual([wand(ohne, 'wand.geschoss:0'), wand(teil, 'wand.geschoss:0.plan'), wand(teil, 'wand.geschoss:0'), wand(teil, 'wand.geschoss:1')], [42.2, 20, 22.2, 42.2]);
  assert.deepEqual([summe(ohne), summe(teil)], [84.4, 84.4]);
  const st = (x: ReturnType<typeof rech>, el: string, eig: string) => x.h.aussagen.filter((y) => y.element === el && y.eigenschaft === eig).map((y) => [y.wert, y.stufe]);
  assert.deepEqual([st(teil, 'wand.geschoss:0.plan', 'flaeche_m2'), st(teil, 'wand.geschoss:0', 'im_plan_m2'), st(teil, 'wand.geschoss:0', 'geschossanteil'), st(teil, 'wand.geschoss:0', 'oeffnungen_m2')], [[[20, 'B']], [[24, 'B']], [[1, 'C']], [[10, 'C']]]);
  // im Gebäudemodell: das Geplante hängt an den zwei Wänden aus dem Plan, daneben führt der Generator nur den Rest
  assert.deepEqual(teil.soll.bauteile.filter((b) => /^gw:wand\.geschoss:0/.test(b.kennung)).map((b) => [b.kennung, b.werte.menge, b.ersetzt ?? null]).sort(), [['gw:wand.geschoss:0.plan:ziel:w1', 12, 'w1'], ['gw:wand.geschoss:0.plan:ziel:w2', 8, 'w2'], ['gw:wand.geschoss:0:bestand', 22.2, null], ['gw:wand.geschoss:0:ziel', 22.2, null]]);
  assert.ok(Math.abs(teil.d.kosten!.mitte - ohne.d.kosten!.mitte) < ohne.d.kosten!.mitte * 0.03, `${teil.d.kosten!.mitte} ${ohne.d.kosten!.mitte}`);
  // zeigt der Teilplan mehr, als geschätzt war, bleibt kein Rest – und keine leere Zeile im Gebäudemodell
  const mehr = rech([wandZeile('w1', 70)]);
  assert.deepEqual([wand(mehr, 'wand.geschoss:0.plan'), wand(mehr, 'wand.geschoss:0'), mehr.soll.bauteile.filter((b) => /^gw:wand\.geschoss:0:/.test(b.kennung)).length], [70, 0, 0]);
  // mit den Maßen vom Land ist der Rest, was von dessen Fassade bleibt
  const land = rech([wandZeile('w1', 20)], a('haus_fassade_m2', 120, 'land')); assert.equal(r(land.d.bauteile.find((b) => b.element === 'wand.geschoss:0')!.flaeche + Number(st(land, 'wand.geschoss:0', 'oeffnungen_m2')[0]![0])), 40);
});

test('Dachgeschoss oder Keller unbekannt (Entscheidung vom 24.12.2026): Beide Fälle werden gerechnet und nach ihrer Häufigkeit zusammengelegt – die Spanne reicht über alle, die Frage danach steht vorn', async () => {
  const { faelleAus } = await import('../src/module/gebaeudewissen/haus'), { zusammenlegen } = await import('../src/module/gebaeudewissen/faelle');
  const k = katalogGanz('1958–1968'), a = (eigenschaft: string, w: string | number, zustand = 'bestand') => ({ id: eigenschaft + zustand, werte: { gebaeude: 'H', eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg: 'hand' } as Werte });
  const g: Werte = { nutzung: 'efh', wohnflaeche: 140, geschosszahl: 2, nachbarn: 'frei' }, grund = [a('baujahr', '1958–1968'), a('daemmung_cm', 16, 'ziel'), a('ogd_daemmung_cm', 24, 'ziel'), a('dach_verfahren', 'aussen', 'ziel')];
  const rech = (geb: Werte, unten: boolean, ...mehr: ReturnType<typeof a>[]) => { const belege = belegeAusZeilen([{ id: 'hand', werte: { stufe: 'A', quelle: 'vor Ort', methode: 'gemessen' } }]), z = [...grund, ...mehr]; annahmenSpeichern(geb, 'H', z, belege, k.bestand);
    const faelle = faelleAus(geb, eigeneZeilen(z, belege), unten, HK).map((f) => { const h = hausAus(geb, 'H', z, belege, k.bestand, HK, undefined, f.wahl)!; assert.deepEqual(h.fehlend, []); return { ...f, h, d: durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256) }; });
    return { faelle, d: zusammenlegen(faelle, 'H', 'kosten') }; };
  // Altbau: 42,1 % der Dachgeschosse unbeheizt, 57,9 % teilweise oder ganz beheizt; der Keller ist gesagt
  const offen = rech({ ...g, keller: 'ohne' }, true), r = (x: number) => Math.round(x * 1000) / 1000;
  assert.deepEqual(offen.faelle.map((f) => [f.wahl, r(f.gewicht)]), [[{ dach_oben: 'ausgebaut' }, 0.578], [{ dach_oben: 'kalt' }, 0.422]]);
  const arten = (i: number) => offen.faelle[i]!.h.elemente.map((e) => [e.art, e.name]).filter(([x]) => ['dach', 'dachwand', 'decke_oben'].includes(x!));
  assert.deepEqual([arten(0), arten(1)], [[['dachwand', 'Außenwand Dachgeschoss (angenommen)'], ['dach', 'Dach (angenommen)']], [['dachwand', 'Giebel am kalten Dachraum (angenommen)'], ['decke_oben', 'Oberste Geschossdecke (angenommen)']]]);
  // dieselbe Rechnung, als wüsste man es: Die Spanne über beide Fälle umfasst die Mitten, das Mittel ist das gewichtete
  const kalt = rech({ ...g, keller: 'ohne', dach_oben: 'kalt', dachform: 'sattel' }, true), aus = rech({ ...g, keller: 'ohne', dach_oben: 'ausgebaut', dachform: 'sattel' }, true);
  assert.deepEqual([kalt.faelle.length, aus.faelle.length], [1, 1]);
  const [mk, ma] = [kalt.d.kosten!.mitte, aus.d.kosten!.mitte], b = offen.d.kosten!; assert.ok(ma > mk * 1.1 && b.von < mk && b.bis > mk && b.bis >= ma * 0.95 && b.bis - b.von > kalt.d.kosten!.bis - kalt.d.kosten!.von, JSON.stringify([mk, ma, b]));
  const mittel = (v: { x: number; g: number }[]) => v.reduce((s, p) => s + p.x * p.g, 0) / v.reduce((s, p) => s + p.g, 0);
  assert.ok(Math.abs(mittel(offen.faelle[0]!.d.roh.mittel()) - mittel(aus.d.roh.mittel())) < 1 && Math.abs(mittel(offen.faelle[1]!.d.roh.mittel()) - mittel(kalt.d.roh.mittel())) < 1, 'jeder Fall rechnet wie das Haus, bei dem es feststeht');
  // die Frage danach steht vorn, mit Häufigkeit und mittlerem Ergebnis je Antwort; keine Frage kommt zweimal, die Anteile bleiben im Rahmen
  const f = offen.d.rueckfragen; assert.deepEqual([f[0]!.name, f[0]!.moeglich.map((m) => [m.wert, r(m.gewicht)]), f[0]!.folgen.map((x) => x.wert)], ['H.dach_oben', [['ausgebaut', 0.578], ['kalt', 0.422]], ['ausgebaut', 'kalt']]);
  assert.ok(f[0]!.anteil > 0.05 && f.every((x) => x.anteil >= 0 && x.anteil <= 1) && new Set(f.map((x) => x.name)).size === f.length && f.some((x) => x.name === 'H.ogd_gedaemmt') && f.some((x) => x.name === 'H.dach_gedaemmt'));
  assert.ok(offen.d.uDeckeBestand && offen.d.uDachBestand && offen.d.bauteile.some((x) => x.art === 'dach') && !offen.d.bauteile.some((x) => x.art === 'decke_oben'), 'Spannen über alle Fälle, gezeigt wird das Haus des häufigsten');
  // ein Weg der Entscheidung wirkt nur in den Fällen, in denen es das Dach gibt
  const [keine, aussen] = offen.d.wege('H.ziel_dach_verfahren', ['keine', 'aussen']); assert.ok(keine!.kosten!.mitte < aussen!.kosten!.mitte);
  // auch der Keller offen: zwei mal drei Fälle; mit einem gebauten Keller fällt „kein Keller“ weg; ohne Häufigkeiten (Büro) oder wenn alles gesagt ist, ein Fall
  const n = (geb: Werte, ...mehr: ReturnType<typeof a>[]) => faelleAus(geb, [...grund, ...mehr], true, HK).map((x) => Object.values(x.wahl).join('+'));
  assert.deepEqual([n(g).length, n({ ...g, keller: 'gemauert', dach_oben: 'kalt' }), n({ ...g, nutzung: 'buero' }), n({ ...g, keller: 'ohne' }, a('dach_oben', 'kalt')), n({ ...g, dachform: 'flach', keller: 'ohne' })], [6, ['keller_kalt', 'keller_warm'], [''], [''], ['']]);
  assert.ok(Math.abs(faelleAus(g, grund, true, HK).reduce((s, x) => s + x.gewicht, 0) - 1) < 1e-9);
});

test('Fenster nur einer Wohnung, Fassade nur eines Geschosses (Entscheidung E3 vom 22.12.2026): dieselbe Entscheidung an einem anderen Träger – die Wohnung geht vor dem Geschoss, das vor dem Haus', async () => {
  const { innenAus } = await import('../src/module/gebaeudewissen/innen'), { planmasse } = await import('../src/module/gebaeudewissen/plan');
  const k = mitFenster('1958–1968'), g = { nutzung: 'mfh', wohnflaeche: 300, geschosszahl: 3, nachbarn: 'zwei', dach_oben: 'kalt', dachform: 'sattel', keller: 'ohne', einheiten: 6 };
  const geschosse = ['EG', '1. OG', '2. OG'].map((name, i) => ({ id: `g${i}`, werte: { name, ebene: i } as Werte })), zonen = [{ id: 'z1', werte: { name: '1. OG links' } as Werte }, { id: 'z2', werte: { name: '1. OG rechts' } as Werte }];
  const raum = (id: string, zone: string, flaeche: number) => ({ id, werte: { name: id, geschoss: 'g1', zone, flaeche, umfang: 20, hoehe: 2.5 } as Werte, beleg: { flaeche: 'schaetz' } }), raeume = [raum('r1', 'z1', 30), raum('r2', 'z1', 20), raum('r3', 'z2', 50)];
  const a = (eigenschaft: string, w: string | number, zustand = 'bestand', an?: string) => ({ id: `${eigenschaft}${zustand}${an ?? ''}`, werte: { ...(an ? { traeger: an } : { gebaeude: 'H' }), eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg: an ? `e-${an}` : 'hand' } as Werte });
  const rech = (haus: ReturnType<typeof a>[], orte: ReturnType<typeof a>[], teile: Parameters<typeof planmasse>[0] = []) => {
    const belege = belegeAusZeilen([['hand', 'A', 'gemessen'], ['schaetz', 'D', 'annahme'], ['ifc', 'B', 'plan'], ['e-z1', 'B', 'entscheidung'], ['e-z2', 'B', 'entscheidung'], ['e-g1', 'B', 'entscheidung'], ['e-g2', 'B', 'entscheidung']].map(([id, stufe, methode]) => ({ id: id!, werte: { stufe, quelle: id, methode, ...(id === 'ifc' ? { umfang: 'ganz' } : {}) } as Werte })));
    const z = [a('baujahr', '1958–1968'), a('bauart', 'einschalig'), a('gedaemmt', 'nein'), a('verglasung', 'mehrscheiben_alt'), a('rahmen', 'Holz'), ...haus]; annahmenSpeichern(g, 'H', z, belege, k.bestand);
    const alle = aussagenAusZeilen([...z.filter((x) => x.werte.zustand === 'ziel'), ...orte], belege), innen = innenAus('H', { raeume, zonen, geschosse, aussagen: alle, flaechen: [] });
    const h = hausAus(g, 'H', z, belege, k.bestand, HK, teile.length ? planmasse(teile, geschosse, new Set(['ifc'])) : undefined, undefined, { innen })!, d = durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256);
    return { h, d, soll: sollAus('H', d.bauteile, stoffquelle(k), h.planTeile, d.bestand, h.flaechenBeleg) };
  };
  const r = (x: number) => Math.round(x * 10) / 10, fl = (x: ReturnType<typeof rech>, art: string) => Object.fromEntries(x.d.bauteile.filter((b) => b.art === art).map((b) => [b.element.replace(/^(wand|fenster)\.geschoss:/, ''), r(b.flaeche)])), kosten = (x: ReturnType<typeof rech>) => x.d.wahrscheinlichste!.kosten.mittel;
  const ohne = rech([], []); assert.deepEqual([fl(ohne, 'fenster'), kosten(ohne)], [{ 0: 20, 1: 20, 2: 20 }, 0]);   // 0,20 m² je m² Wohnfläche

  // nur die Wohnung im 1. OG links: 50 von 100 m² des Geschosses – die Hälfte seiner Fenster, der Rest bleibt
  const links = rech([], [a('fenster', 'Kunststoff', 'ziel', 'z1')]);
  assert.deepEqual([links.d.fehlt, fl(links, 'fenster')], [[], { 0: 20, 1: 10, '1@z1': 10, 2: 20 }]);
  assert.deepEqual(links.soll.bauteile.filter((x) => x.werte.art === 'fenster' && /:1/.test(x.kennung)).map((x) => [x.kennung.replace('gw:fenster.geschoss:', ''), x.werte.menge, x.werte.zustand, x.grund, x.belege?.menge]), [['1:bestand', 10, 'bestand', undefined, links.h.flaechenBeleg.get('fenster.geschoss:0')], ['1@z1:bestand', 10, 'abbruch', undefined, 'schaetz'], ['1@z1:ziel', 10, '', 'e-z1', 'schaetz']]);
  assert.deepEqual(links.soll.aufbauten.filter((x) => /^gw:fenster:(ziel|rueckbau)/.test(x.kennung)).map((x) => [x.kennung, String(x.werte.name).split(':')[0], x.belege?.name]), [['gw:fenster:ziel@z1', 'Fenster geplant · 1. OG links', 'e-z1'], ['gw:fenster:rueckbau@z1', 'Ausbau der Fenster · 1. OG links', undefined]]);
  assert.ok(Math.abs(kostenDerZeilen(links.soll, k, links.d) - kosten(links)) < 0.5);
  // so viel wie ein Sechstel des ganzen Hauses; der U-Wert danach ist über die Flächen gemittelt
  const ganz = rech([a('fenster', 'Kunststoff', 'ziel')], []); assert.ok(Math.abs(kosten(links) * 6 - kosten(ganz)) < 1);
  assert.ok(Math.abs(links.d.uFensterZiel!.mitte - (links.d.uFensterBestand!.mitte * 5 + 0.95) / 6) < 1e-6);
  assert.deepEqual(links.d.aenderungen.filter((x) => x.bauteil === 'Fenster').map((x) => [x.ort, x.vergleich.bauteil === 'bleibt']), [[undefined, true], ['1. OG links', false]]);

  // das ganze Haus bekommt neue Fenster, eine Wohnung nicht; das Geschoss andere als das Haus, die Wohnung geht vor
  const bleibt = rech([a('fenster', 'Kunststoff', 'ziel')], [a('fenster', 'keine', 'ziel', 'z2')]); assert.ok(Math.abs(kosten(bleibt) / kosten(ganz) - 5 / 6) < 1e-6);
  const beide = rech([], [a('fenster', 'Kunststoff', 'ziel', 'g1'), a('fenster', 'keine', 'ziel', 'z2')]); assert.ok(Math.abs(kosten(beide) - kosten(links)) < 0.01); assert.deepEqual(beide.d.bauteile.filter((b) => b.art === 'fenster').map((b) => b.ort?.id), [undefined, 'g1', 'z2', undefined]);

  // die Fassade nur im 2. OG: eine Wand mit WDVS, Gerüst und Rückbau nur dort; ihre Fenster bekommen die Fensterbänke mit der Dämmung
  const wdvs = rech([], [a('daemmung_cm', 16, 'ziel', 'g2')]), alleWaende = rech([a('daemmung_cm', 16, 'ziel')], []);
  assert.deepEqual([wdvs.d.fehlt, wdvs.d.bauteile.filter((b) => b.art === 'aussenwand').map((b) => b.teile.length > 0)], [[], [false, false, true]]);
  assert.ok(Math.abs(kosten(wdvs) * 3 - kosten(alleWaende)) < 1 && wdvs.d.uZiel!.mitte > alleWaende.d.uZiel!.mitte && wdvs.d.uZiel!.mitte < wdvs.d.uBestand!.mitte);
  assert.deepEqual(wdvs.soll.bauteile.filter((x) => x.werte.art === 'aussenwand' && x.kennung.endsWith(':ziel')).map((x) => [x.kennung, x.aufbau, x.grund]), [['gw:wand.geschoss:2:ziel', 'gw:wand:ziel@g2', 'e-g2']]);
  assert.ok(Math.abs(kostenDerZeilen(wdvs.soll, k, wdvs.d) - kosten(wdvs)) < 0.5);
  const mitFenstern = rech([a('fenster', 'Kunststoff', 'ziel')], [a('daemmung_cm', 16, 'ziel', 'g2')]); assert.ok(Math.abs(kostenDerZeilen(mitFenstern.soll, k, mitFenstern.d) - kosten(mitFenstern)) < 0.5);
  assert.deepEqual(mitFenstern.soll.aufbauten.filter((x) => x.kennung.startsWith('gw:fenster:ziel')).map((x) => [x.kennung, x.schichten.some((s) => /Fensterb/.test(String(s.werte.material)))]), [['gw:fenster:ziel', true], ['gw:fenster:ziel@|g2', false]]);

  // ein Plan zeigt die Fenster: die der Räume dieser Wohnung, jedes für sich; steht am Fenster kein Raum, wird keins geraten
  const wand = (n: number) => ({ id: `w${n}`, werte: { art: 'aussenwand', geschoss: `g${n}`, name: `Wand ${n}`, flaeche: 60, zustand: 'bestand' } as Werte, beleg: { flaeche: 'ifc' } }), fenster = (id: string, raum?: string) => ({ id, werte: { art: 'fenster', geschoss: 'g1', name: id, ...(raum ? { raum } : {}), laenge: 1.25, hoehe: 1.6, menge: 1, einheit: 'stk', zustand: 'bestand' } as Werte, beleg: { laenge: 'ifc' } });
  const plan = rech([], [a('fenster', 'Kunststoff', 'ziel', 'z1')], [wand(0), wand(1), wand(2), fenster('f1', 'r1'), fenster('f2', 'r3'), fenster('f3', 'r2')]);
  assert.deepEqual([plan.h.planTeile.get('fenster.geschoss:1')?.map((x) => x.id), plan.h.planTeile.get('fenster.geschoss:1@z1')?.map((x) => x.id), fl(plan, 'fenster')['1@z1'], plan.h.ohneOrt], [['f2'], ['f1', 'f3'], 4, undefined]);
  assert.deepEqual(plan.soll.bauteile.filter((x) => x.werte.art === 'fenster' && x.ersetzt).map((x) => [x.kennung, x.ersetzt, x.statt]), [['gw:fenster.geschoss:1@z1:ziel:f1', 'f1', true], ['gw:fenster.geschoss:1@z1:ziel:f3', 'f3', true]]);
  const offen = rech([], [a('fenster', 'Kunststoff', 'ziel', 'z1')], [wand(0), wand(1), wand(2), fenster('f1'), fenster('f2')]); assert.deepEqual([kosten(offen), offen.h.ohneOrt?.length], [0, 1]);
});

test('Nichtwohngebäude (31.12.2026): Ob nachträglich gedämmt ist, sagt ihre eigene Erhebung – ohne sie und ab 2010 wie bisher die der Wohngebäude', () => {
  const ja = (l: Aussage[], eig: string) => l.find((x) => x.eigenschaft === eig && x.wert === 'ja')!;
  const buero = vorwissenAussenwand(HK, 'h', 1975, 'nord', true), wohnen = vorwissenAussenwand(HK, 'h', 1975, 'nord');
  assert.ok(Math.abs(ja(buero, 'gedaemmt').gewicht! - 0.192) < 1e-9); assert.match(ja(buero, 'gedaemmt').quelle, /Nichtwohngebäude.*Tabelle 3-5/); assert.doesNotMatch(ja(wohnen, 'gedaemmt').quelle, /Nichtwohn/);
  // wie dick gedämmt wurde und die Bauart zählt sie nicht: dafür gilt weiter dasselbe
  const uebrig = (l: Aussage[]) => l.filter((x) => x.eigenschaft !== 'gedaemmt').map((x) => [x.eigenschaft, x.wert, x.gewicht]); assert.deepEqual(uebrig(buero), uebrig(wohnen));
  assert.deepEqual([vorwissenDach(HK, 'h', 1975, true), vorwissenKellerdecke(HK, 'h', 1990, true)].map((l) => Math.round(l.find((x) => /gedaemmt$/.test(x.eigenschaft) && x.wert === 'ja')!.gewicht! * 1000)), [603, 62]);
  assert.deepEqual(vorwissenAussenwand(HK, 'h', 2015, 'nord', true), vorwissenAussenwand(HK, 'h', 2015, 'nord'));
  const alt = HK.filter((x) => x.hausart !== 'nwg'); assert.deepEqual(vorwissenAussenwand(alt, 'h', 1975, 'nord', true), vorwissenAussenwand(alt, 'h', 1975, 'nord'));
  // am Haus: Ein Bürogebäude rechnet mit ihr, ein Wohn- und Geschäftshaus nicht
  const wand = katalogGanz('1958–1968').bestand, quelle = (nutzung: string) => { const belege = belegeAusZeilen([{ id: 'b', werte: { stufe: 'B', quelle: 'Auskunft', methode: 'angabe' } }]), z = [{ id: 'j', werte: { gebaeude: 'H', eigenschaft: 'baujahr', wort: '1958–1968', zustand: 'bestand', beleg: 'b' } as Werte }], g = { wohnflaeche: 400, bgf: 600, geschosszahl: 2, dach_oben: 'nichts', dachform: 'flach', keller: 'ohne', nutzung };
    annahmenSpeichern(g, 'H', z, belege, wand); return hausAus(g, 'H', z, belege, wand, HK)!.aussagen.find((x) => x.eigenschaft === 'gedaemmt' && x.wert === 'ja')!.quelle; };
  assert.match(quelle('buero'), /Nichtwohngebäude/); assert.doesNotMatch(quelle('wohn_geschaeft'), /Nichtwohngebäude/);
});

test('Photovoltaik fortgeschrieben (31.12.2026): 34 % der Eigenheime Anfang 2025 – die Unterschiede nach Baujahr und Landesteil bleiben; Mehrfamilienhäuser und ein Katalog ohne den neuen Stand rechnen wie bisher', () => {
  const pv = (h: typeof HK, jahr: number, region: 'nord' | 'sued', art: 'efh' | 'mfh') => vorwissenAnlagen(h, 'H', jahr, region, art).photovoltaik.find((x) => x.wert === 'pv')!, alt = HK.filter((x) => x.merkmal !== 'photovoltaik_heute');
  const [neu, frueher] = [pv(HK, 1960, 'nord', 'efh'), pv(alt, 1960, 'nord', 'efh')], chance = (p: number) => p / (1 - p);
  assert.ok(neu.gewicht! > 0.15 && neu.gewicht! < 0.34 && neu.gewicht! > 2 * frueher.gewicht!); assert.match(neu.quelle, /KfW-Energiewendebarometer 2025/);
  assert.ok(Math.abs(chance(neu.gewicht!) / chance(frueher.gewicht!) - chance(0.34) / chance(0.092)) < 0.02);
  assert.ok(pv(HK, 1990, 'sued', 'efh').gewicht! > neu.gewicht!); assert.deepEqual(pv(HK, 1960, 'nord', 'mfh'), pv(alt, 1960, 'nord', 'mfh'));
  assert.deepEqual(vorwissenAnlagen(HK, 'H', 1960, 'nord', 'efh').solarthermie, vorwissenAnlagen(alt, 'H', 1960, 'nord', 'efh').solarthermie);
});

test('Vergleichswerte aus Studien (31.12.2026): Gegenprobe je m² ohne Rückbau, nur bei einer Dämmstärke; ohne Katalog steht nichts da', () => {
  const v = vergleichswerteAus(studien.eintraege.map((e) => e.werte as unknown as Werte)); assert.ok(studien.eintraege.every((e) => e.werte.quelle && e.werte.fundstelle && e.werte.link && e.werte.hinweis));
  assert.deepEqual([v.kosten.map((x) => x.bauteil), v.dauer!.von, v.dauer!.bis, v.funde.map((x) => [x.schadstoff, x.anteil])], [['wand', 'dach', 'kellerdecke'], 0.65, 1.57, [['asbest', 30]]]);
  assert.deepEqual(vergleichswerteAus([]), { kosten: [], dauer: null, funde: [] });
  const g = { wohnflaeche: 180, geschosszahl: 2, dachform: 'sattel', keller: 'gemauert', nutzung: 'efh' }, k = katalogGanz('1958–1968');
  const a = (eigenschaft: string, w: string | number, zustand = 'bestand') => ({ id: `${eigenschaft}${zustand}`, werte: { gebaeude: 'H', eigenschaft, ...(typeof w === 'number' ? { zahl: w } : { wort: w }), zustand, beleg: 'b' } as Werte });
  const rech = (...mehr: ReturnType<typeof a>[]) => { const belege = belegeAusZeilen([{ id: 'b', werte: { stufe: 'B', quelle: 'Auskunft', methode: 'angabe' } }]), z = [a('baujahr', '1958–1968'), ...mehr]; annahmenSpeichern(g, 'H', z, belege, k.bestand); const h = hausAus(g, 'H', z, belege, k.bestand, HK)!; return durchstich(h.elemente, h.aussagen, k, {}, 'kosten', 256); };
  assert.deepEqual(gegenproben(rech(), v, () => 1), []);   // ohne Maßnahme nichts
  const d = rech(a('dach_oben', 'kalt'), a('daemmung_cm', 16, 'ziel')), [wand, ...rest] = gegenproben(d, v, () => 1); assert.deepEqual([wand!.bauteil, wand!.cm, rest.length], ['wand', 16, 0]);   // das Dach ist kalt, die Kellerdecke bleibt
  assert.ok(Math.abs(wand!.dort - (127.26 + 16 * 3.69)) < 1e-9 && wand!.hier > 0); assert.ok(Math.abs(gegenproben(d, v, () => 1.1)[0]!.dort / wand!.dort - 1.1) < 1e-9);
  const teile = d.bauteile.filter((b) => b.art === 'aussenwand' || b.art === 'dachwand').filter((b) => b.ziel?.length), alles = teile.reduce((s, b) => s + b.teile.reduce((x, t) => x + t.menge * t.preis.mittel, 0), 0); assert.ok(wand!.hier * wand!.flaeche <= alles + 1e-6);
  // das Dach von außen mit neuer Deckung: Der Abbruch der alten zählt nicht mit
  const dach = rech(a('dach_oben', 'ausgebaut'), a('dach_verfahren', 'aussen', 'ziel')), teil = dach.bauteile.find((b) => b.art === 'dach')!, probe = gegenproben(dach, v, () => 1).find((x) => x.bauteil === 'dach')!;
  assert.ok(teil.rueckbau!.length > 0 && probe.cm > 0 && probe.hier > 0 && probe.hier * teil.flaeche < teil.teile.reduce((s, t) => s + t.menge * t.preis.mittel, 0) - 1);
});
