// Gebäudewissen im Gebäudemodell (Phase 1 nach dem Konzept, 22.12.2026): Aussagen sind die Quelle. Jede Aussage über das Gebäude ist eine
// eigene Zeile (angabe) mit ihrem Beleg und hängt an einem Baustein – Gebäude, Gebäudeteil, Geschoss, Wohnung, Raum, Bauteil, Aufbau, Schicht.
// Bauteile und ihre Werte sind daraus abgeleitete Darstellungen (Konzept, Schlusssatz; Entscheidung von Matthias am 22.12.2026, 23:56:
// „Jede Aussage eigene Zeile“ – auch Werte aus einem Plan und von Hand). Welche Aussage gilt, rechnet module/gebaeudewissen/aussagen.ts.
// Annahmen aus den Bibliotheken (Häufigkeiten je Bauzeit) werden beim Rechnen gebildet und nicht je Haus gespeichert.
import type { Feld, ObjektModell } from '../../kern/modell';
import { PROJEKTARBEIT } from '../../kern/rechte';

/** Auch die Verbindungen, ohne die es einen Baustein nicht gibt, sind Beziehungen mit Beleg und Zustand (Entscheidung 42 vom 23.12.2026, die
 *  strengere Lesart von „Jede Beziehung ist eine eigene Zeile“): Raum gehört zum Geschoss, Geschoss und Gebäudeteil zum Gebäude, die Wohnung
 *  zum Gebäude, die Schicht zu ihrem Aufbau. Das Pflichtfeld am Baustein wird daraus errechnet. */
export const GEHOERT_ZU = { beziehung: 'gehoert_zu' } as const;

/** jeder Baustein des Gebäudemodells: Projekt und Version, und was für alle gilt */
export const zusammenhang: Feld[] = [
  { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
  { name: 'version', titel: 'Version', art: 'verweis', ziel: 'version', pflicht: true },
];
export const basis = { projektFeld: 'projekt', jeProjekt: true, versionsBereich: 'gebaeudemodell', rechte: PROJEKTARBEIT };
const wahl = (...paare: [string, string][]) => paare.map(([wert, titel]) => ({ wert, titel }));

/** Wohnung oder Nutzungseinheit (Entscheidung 23 vom 22.12.2026): eine Zone wie in IFC – Räume „gehören zu“ ihr, ohne neue Ebene der Hierarchie.
 *  Nötig für Teilmaßnahmen („nur zwei Wohnungen“). Der Umriss (Grundfläche in Metern, als WKT) ist Eingabe; was aneinander grenzt, rechnet die
 *  Datenbank daraus bei Bedarf (PostGIS, server/gebaeudewissen.ts). */
export const zone: ObjektModell = {
  ...basis, name: 'zone', titel: 'Wohnung / Nutzungseinheit', titelMehrzahl: 'Wohnungen und Nutzungseinheiten', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', eltern: true, pflicht: true, verborgen: true, errechnet: GEHOERT_ZU },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Wohnung' },
    { name: 'geschoss', errechnet: { beziehung: 'gehoert_zu' }, titel: 'Geschoss', art: 'verweis', ziel: 'geschoss', inListe: true, breite: 150, gruppe: 'Wohnung' },
    { name: 'umriss', errechnet: true, titel: 'Umriss (Grundfläche in Metern)', art: 'langtext', gruppe: 'Lage', zeilen: 2 },
    { name: 'unten', errechnet: true, titel: 'Unterkante in m', art: 'zahl', gruppe: 'Lage', spalte: true, breite: 110 },
    { name: 'oben', errechnet: true, titel: 'Oberkante in m', art: 'zahl', gruppe: 'Lage', spalte: true, breite: 110 },
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
  ],
};

export const ZUSTANDSWAHL = wahl(['ursprung', 'Wie gebaut (vor jeder Maßnahme)'], ['bestand', 'Bestand heute (nach früheren Modernisierungen)'], ['ziel', 'Geplanter Zustand'],
  ['ausfuehrung', 'Während der Ausführung'], ['fertig', 'Fertiggestellt']);
// Die vier Informationsklassen im Wortlaut des Konzepts (Ebene 2, Informations- und Evidenzmodell; Entscheidung 20 vom 22.12.2026)
export const STUFEN = wahl(['A', 'A – gemessen oder dokumentiert'], ['B', 'B – aus Plänen oder Unterlagen übernommen'], ['C', 'C – aus Regeln und Typologien abgeleitet'], ['D', 'D – geschätzt oder unbekannt']);
export const METHODEN = wahl(['gemessen', 'gemessen / vor Ort gesehen'], ['plan', 'aus Plan oder Dokument'], ['angabe', 'Auskunft von Beteiligten'], ['entscheidung', 'Entscheidung der Planung'], ['berechnet', 'berechnet'], ['statistik', 'Häufigkeit im Bestand'], ['annahme', 'Annahme']);
/** Welche Stufe eine Methode von sich aus hat (Vorgabe beim Anlegen eines Belegs): Auskunft und Entscheidung sind an ihre Quelle gebunden wie ein
 *  Plan (Entscheidung 26 vom 22.12.2026). Berechnetes hat die schwächste Stufe dessen, worauf es sich stützt – das weiß nur, wer rechnet. */
export const STUFE_DER_METHODE: Record<string, 'A' | 'B' | 'C' | 'D'> = { gemessen: 'A', plan: 'B', angabe: 'B', entscheidung: 'B', statistik: 'C', annahme: 'D' };

/** Beleg: woher eine Aussage kommt – Stufe, Methode, Quelle. Ein Beleg je Eingang (eine IFC-Datei, ein Ortstermin, ein Plan, eine Auskunft, eine
 *  Entscheidung); viele Aussagen zeigen auf denselben. Ein Beleg gehört zum Projekt, nicht zu einer Version: Seine Kennung bleibt gleich,
 *  wenn eine Version kopiert wird. (Der Kern kann die Kennung eines Belegs auch je Feld führen, kern/befehl.ts – damit zeigt ein errechnetes
 *  Feld auf den Beleg der Aussage, aus der es kommt.) */
export const beleg: ObjektModell = {
  name: 'beleg', titel: 'Beleg', titelMehrzahl: 'Belege', anzeigeFeld: 'quelle', projektFeld: 'projekt', jeProjekt: true, rechte: PROJEKTARBEIT,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'quelle', titel: 'Quelle', art: 'text', pflicht: true, inListe: true, breite: 320, gruppe: 'Beleg' },   // „Aufmaß 12.11.“, „Grundriss EG, Index C“, „Frau Becker am Telefon“
    { name: 'methode', titel: 'Wie ermittelt', art: 'auswahl', pflicht: true, inListe: true, breite: 190, gruppe: 'Beleg', optionen: METHODEN },
    { name: 'stufe', titel: 'Belegstufe', art: 'auswahl', pflicht: true, inListe: true, breite: 250, gruppe: 'Beleg', optionen: STUFEN },
    { name: 'datum', titel: 'Stand der Quelle', art: 'datum', inListe: true, breite: 120, gruppe: 'Beleg' },
    // was die Quelle zeigt (IFC: im Fenster „Plan einlesen“ gewählt). Nur ein Plan des ganzen Gebäudes löst die geschätzten Wände eines Geschosses
    // ab (module/gebaeudewissen/plan.ts) – die Wände einer Wohnung sind nicht alle Wände ihres Geschosses.
    { name: 'umfang', titel: 'Zeigt', art: 'auswahl', gruppe: 'Beleg', spalte: true, breite: 150, optionen: wahl(['', 'ohne Angabe'], ['ganz', 'das ganze Gebäude'], ['teil', 'einen Teil des Gebäudes']) },
    { name: 'von_ki', titel: 'von der KI gelesen', art: 'ja_nein', gruppe: 'Beleg', spalte: true, breite: 110 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Beleg' },
    // Belege, die das Programm selbst führt (ein Eingang, „berechnet“ je Stufe), findet es an ihrer Kennung wieder
    { name: 'kennung', titel: 'Kennung', art: 'text', verborgen: true },
    // der ältere Stand derselben Quelle (eine Datei, erneut eingelesen): Was er zur selben Eigenschaft gesagt hat, gilt als überholt – nicht als
    // Widerspruch (Entscheidung 48 vom 23.12.2026). Setzt der Eingang, der den neuen Stand einliest.
    { name: 'loest_ab', titel: 'Löst ab', art: 'verweis', ziel: 'beleg', verborgen: true },
  ],
};
/** Die Bausteine des Gebäudemodells, an denen eine Aussage hängen und die eine Beziehung verbinden kann (Werte = Namen der Objekte). */
export const BAUSTEINE = wahl(['gebaeudeteil', 'Gebäudeteil'], ['geschoss', 'Geschoss'], ['zone', 'Wohnung / Nutzungseinheit'], ['raum', 'Raum'], ['bauteil', 'Bauteil'], ['aufbau', 'Aufbau'], ['aufbau_schicht', 'Schicht'], ['leistung', 'Leistung']);
const OHNE = { wert: '', titel: 'ganzes Gebäude' };

/** Aussage: eine Zeile je Aussage über das Gebäude – woran sie hängt (Träger), Eigenschaft, Wert, Zustand, Beleg. Auch Annahmen aus den
 *  Bibliotheken stehen hier (Stufe C, mit dem Stand der Bibliothek als Beleg; Entscheidung 38 vom 23.12.2026). Höchstens ein Träger; ohne
 *  Träger gilt die Aussage für das ganze Gebäude – und damit für alle Bauteile, an denen nichts anderes steht. */
export const angabe: ObjektModell = {
  ...basis, name: 'angabe', titel: 'Aussage', titelMehrzahl: 'Aussagen', anzeigeFeld: 'eigenschaft',
  felder: [
    ...zusammenhang,
    // das Gebäude, für das die Aussage als Ganzes gilt – oder (unten) der Baustein, an dem sie hängt: eines von beiden muss da sein
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', inListe: true, breite: 180, gruppe: 'Aussage' },
    // woran die Aussage hängt: Kennung des Bausteins und was er ist – geht der Baustein, geht die Aussage mit
    { name: 'traeger', titel: 'Gilt für', art: 'baustein', artFeld: 'traeger_art', eltern: true, verborgen: true },
    { name: 'traeger_art', titel: 'Gilt für', art: 'auswahl', inListe: true, breite: 170, gruppe: 'Aussage', optionen: [OHNE, ...BAUSTEINE] },
    { name: 'eigenschaft', titel: 'Eigenschaft', art: 'text', pflicht: true, inListe: true, breite: 170, gruppe: 'Aussage' },
    // genau eines von beiden: eine Zahl (mit Einheit) oder ein Wort
    { name: 'zahl', titel: 'Wert (Zahl)', art: 'zahl', inListe: true, breite: 110, gruppe: 'Aussage' },
    { name: 'wort', titel: 'Wert (Wort)', art: 'text', inListe: true, breite: 150, gruppe: 'Aussage', grenze: 20000 },   // auch lange Werte (ein Umriss)
    { name: 'einheit', titel: 'Einheit', art: 'text', breite: 80, gruppe: 'Aussage', spalte: true },
    // die fünf Zustände des Konzepts; die Schlüssel „bestand“ und „ziel“ sind die bisherigen – Titel wie ZUSTAENDE in gebaeudewissen/aussagen.ts
    { name: 'zustand', titel: 'Zustand', art: 'auswahl', pflicht: true, inListe: true, breite: 150, gruppe: 'Aussage', optionen: ZUSTANDSWAHL },
    { name: 'seit', titel: 'Gilt seit (Jahr)', art: 'zahl', gruppe: 'Aussage', spalte: true, breite: 100 },
    { name: 'gewicht', titel: 'Wahrscheinlichkeit (0 bis 1)', art: 'zahl', gruppe: 'Beleg', spalte: true, breite: 110 },
    // Annahmen, die nur unter einer Bedingung gelten (die Dämmstärke nur bei gedämmter Wand, der Stein je nach Bauart) – vom Programm geführt:
    // „wenn“ als Liste [[Eigenschaft, Wert] …], „sonst“ der Wert, wenn die Bedingung nicht zutrifft
    { name: 'wenn', titel: 'Gilt nur, wenn', art: 'text', verborgen: true, grenze: 1000 },
    { name: 'sonst', titel: 'Sonst', art: 'text', verborgen: true },
    { name: 'beleg', titel: 'Beleg', art: 'verweis', ziel: 'beleg', pflicht: true, inListe: true, breite: 260, gruppe: 'Beleg' },
    // nur für Vorschläge der KI (Beleg „von der KI gelesen“): Sie gelten erst, wenn ein Mensch sie bestätigt hat (Entscheidung 27 vom 22.12.2026)
    { name: 'bestaetigt', titel: 'Bestätigt', art: 'ja_nein', gruppe: 'Beleg', spalte: true, breite: 90 },
  ],
};

/** Beziehung: eine Zeile je Verbindung zwischen zwei Bausteinen – mit Beleg und Zustand wie eine Aussage (Entscheidung 39 vom 23.12.2026;
 *  Konzept: „Grenzt an · trägt · gehört zu · wird ausgeführt durch · wird ersetzt durch“, dazu „Ein Bauteil besitzt eine Konstruktion“).
 *  gehört zu – Bauteil, Raum, Wohnung im Geschoss, Raum in der Wohnung · sitzt in – Öffnung in ihrer Wand · hat den Aufbau – Bauteil oder Raum
 *  (Rolle: Boden, Wand, Decke) · besteht aus – Schicht und Baustoff · trägt – Reihenfolge im Terminplan, Abfangungen beim Abbruch ·
 *  wird ersetzt durch – der Umfang einer Sanierung · grenzt an – einen Raum oder (ohne Baustein) Außenluft, Erdreich, Unbeheiztes, den Nachbarn.
 *  „Wird ausgeführt durch“ (Leistung) und „versorgt“ (Anlage) kommen mit diesen Bausteinen. */
export const BEZIEHUNGSARTEN = wahl(['gehoert_zu', 'gehört zu'], ['sitzt_in', 'sitzt in'], ['hat_aufbau', 'hat den Aufbau'], ['besteht_aus', 'besteht aus'], ['traegt', 'trägt'],
  ['ersetzt', 'wird ersetzt durch'], ['grenzt_an', 'grenzt an']);
export const GEGEN = wahl(['', '–'], ['aussenluft', 'Außenluft'], ['erdreich', 'Erdreich'], ['keller', 'unbeheizter Keller'], ['dachraum', 'unbeheizter Dachraum'], ['unbeheizt', 'anderer unbeheizter Bereich'], ['nachbar', 'Nachbargebäude'], ['beheizt', 'beheizter Raum']);
/** Woran ein Bauteil je Bauteilart grenzen kann – die Auswahl im Feld „Grenzt an“ des Bauteils (Konzept: „Diese Außenwand grenzt an die Außenluft“). */
const GRENZT_BEI: Record<string, string[]> = { aussenluft: ['aussenwand', 'decke', 'dach', 'fenster', 'tuer'], erdreich: ['aussenwand', 'bodenplatte'], keller: ['decke', 'innenwand', 'tuer'], dachraum: ['decke', 'innenwand', 'tuer'],
  unbeheizt: ['aussenwand', 'innenwand', 'decke', 'bodenplatte', 'fenster', 'tuer'], nachbar: ['aussenwand', 'innenwand'], beheizt: ['decke', 'innenwand'] };
export const GRENZT_AN: Feld = { name: 'grenzt_an', errechnet: { beziehung: 'grenzt_an' }, titel: 'Grenzt an', art: 'auswahl', gruppe: 'Bauteil', spalte: true, breite: 170, wenn: { art: [...new Set(Object.values(GRENZT_BEI).flat())] },
  optionen: GEGEN.map((o) => (o.wert ? { ...o, wenn: { art: GRENZT_BEI[o.wert]! } } : { wert: '', titel: 'offen' })) };
export const beziehung: ObjektModell = {
  ...basis, name: 'beziehung', titel: 'Beziehung', titelMehrzahl: 'Beziehungen', anzeigeFeld: 'art',
  felder: [
    ...zusammenhang,
    { name: 'von', titel: 'Von', art: 'baustein', artFeld: 'von_art', pflicht: true, eltern: true, verborgen: true },
    { name: 'von_art', titel: 'Von', art: 'auswahl', pflicht: true, inListe: true, breite: 150, gruppe: 'Beziehung', optionen: BAUSTEINE },
    { name: 'art', titel: 'Art', art: 'auswahl', pflicht: true, inListe: true, breite: 170, gruppe: 'Beziehung', optionen: BEZIEHUNGSARTEN },
    { name: 'rolle', titel: 'Als', art: 'auswahl', gruppe: 'Beziehung', spalte: true, breite: 100, optionen: wahl(['', '–'], ['boden', 'Boden'], ['wand', 'Wand'], ['wand_rest', 'Wand, übrige'], ['decke', 'Decke'], ['gefach', 'Gefach']) },
    // das andere Ende: ein Baustein (auch das Gebäude oder ein Baustoff) – oder, bei „grenzt an“, was außerhalb des Modells liegt
    { name: 'nach', titel: 'Nach', art: 'baustein', artFeld: 'nach_art', eltern: true, verborgen: true },
    { name: 'nach_art', titel: 'Nach', art: 'auswahl', inListe: true, breite: 150, gruppe: 'Beziehung', optionen: [{ wert: '', titel: '–' }, { wert: 'gebaeude', titel: 'Gebäude' }, { wert: 'massnahme', titel: 'Maßnahme' }, ...BAUSTEINE, { wert: 'baustoff', titel: 'Baustoff' }] },
    { name: 'gegen', titel: 'Grenzt an', art: 'auswahl', gruppe: 'Beziehung', spalte: true, breite: 150, optionen: GEGEN },
    { name: 'zustand', titel: 'Zustand', art: 'auswahl', pflicht: true, inListe: true, breite: 150, gruppe: 'Beziehung', optionen: ZUSTANDSWAHL },
    { name: 'gewicht', titel: 'Wahrscheinlichkeit (0 bis 1)', art: 'zahl', gruppe: 'Beleg', spalte: true, breite: 110 },
    { name: 'beleg', titel: 'Beleg', art: 'verweis', ziel: 'beleg', pflicht: true, inListe: true, breite: 260, gruppe: 'Beleg' },
    { name: 'bestaetigt', titel: 'Bestätigt', art: 'ja_nein', gruppe: 'Beleg', spalte: true, breite: 90 },
  ],
};

/** Maßnahme: der Unterschied zweier Zustände – mit ihrem Bereich (Entscheidungen von Matthias, 23.12.2026: von Hand angelegt, mehrere je Version;
 *  was sich in ihren Räumen, Wohnungen und Geschossen zwischen den Zuständen ändert, gehört von selbst zu ihr). Ohne Bereich: nichts. */
/** Teile des Gebäudes, die in keinem Raum liegen – im Bereich einer Maßnahme wählbar (Entscheidung von Matthias, 23.12.2026; Fenster, Kellerdecke und Anlagen einzeln seit 24.12.2026). */
export const HUELLE_TEILE = wahl(['aussenwand', 'Außenwände'], ['fenster', 'Fenster'], ['dach', 'Dach und oberste Geschossdecke'], ['unten', 'Kellerdecke und Boden'], ['technik', 'Heizung, Lüftung, Solar'], ['gebaeude', 'Ganzes Gebäude']);
const MASSNAHME_ZUSTAND = wahl(['bestand', 'Bestand heute'], ['ziel', 'Geplanter Zustand'], ['ausfuehrung', 'Ausführung'], ['fertig', 'Fertiggestellt']);
export const massnahme: ObjektModell = {
  ...basis, name: 'massnahme', titel: 'Maßnahme', titelMehrzahl: 'Maßnahmen', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', gruppe: 'Maßnahme' },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 260, gruppe: 'Maßnahme' },
    { name: 'von', titel: 'Führt von', art: 'auswahl', optionen: MASSNAHME_ZUSTAND, gruppe: 'Maßnahme', breite: 150 },
    { name: 'nach', titel: 'Führt zu', art: 'auswahl', optionen: MASSNAHME_ZUSTAND, gruppe: 'Maßnahme', breite: 150 },
    { name: 'huelle', titel: 'Bereich: Hülle und Gebäude', art: 'mehrfach', optionen: HUELLE_TEILE, gruppe: 'Maßnahme', inListe: true, breite: 220 },
    { name: 'raeume', titel: 'Bereich: Räume', art: 'mehrfach', ziel: 'raum', gruppe: 'Maßnahme', inListe: true, breite: 260 },
    { name: 'zonen', titel: 'Bereich: Wohnungen / Nutzungseinheiten', art: 'mehrfach', ziel: 'zone', gruppe: 'Maßnahme', inListe: true, breite: 260 },
    { name: 'geschosse', titel: 'Bereich: Geschosse', art: 'mehrfach', ziel: 'geschoss', gruppe: 'Maßnahme', inListe: true, breite: 200 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Maßnahme' },
  ],
};

/** Leistung (Plan-Dokument, Punkte 9, 21 und 29; Entscheidungen von Matthias, 23.12.2026; Konzept: „eigenes Leistungsmodell“): was ein Bauteil
 *  von einem Zustand in den nächsten bringt – zurückbauen, Gerüst stellen, Anschlüsse – oder Arbeit ohne Bauteil (Schlitze stemmen, Stundenlohn,
 *  Schutz). Von Hand hängt sie an ihrer Maßnahme, ein Raum ist wählbar; Menge, Einheit und ihre Position (als Aufbau mit genau dieser Position)
 *  sind dann Aussagen und Beziehungen mit Beleg wie bei jedem Baustein. Was aus dem Vergleich der Zustände folgt, führt der Generator
 *  (Kennung `gw:…`): mit dem Bauteil, aus dem die Menge kommt, dem Rechenweg und der Kostengruppe – die gehört zur Leistung, nicht zum Bauteil. */
export const LEISTUNGSARTEN = wahl(['', 'ohne Angabe'], ['herstellen', 'Herstellen'], ['rueckbau', 'Zurückbauen'], ['vorbereiten', 'Untergrund vorbereiten'], ['geruest', 'Gerüst'], ['anschluss', 'Anschluss']);
export const leistung: ObjektModell = {
  ...basis, name: 'leistung', titel: 'Leistung', titelMehrzahl: 'Leistungen', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', verborgen: true },
    { name: 'kennung', titel: 'Kennung', art: 'text', verborgen: true },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 280, gruppe: 'Leistung' },
    { name: 'art', titel: 'Art der Leistung', art: 'auswahl', optionen: LEISTUNGSARTEN, inListe: true, breite: 150, gruppe: 'Leistung' },
    { name: 'massnahme', errechnet: GEHOERT_ZU, titel: 'Maßnahme', art: 'verweis', ziel: 'massnahme', eltern: true, pflicht: true, inListe: true, breite: 220, gruppe: 'Leistung' },
    { name: 'raum', errechnet: GEHOERT_ZU, titel: 'Raum', art: 'verweis', ziel: 'raum', inListe: true, breite: 160, gruppe: 'Leistung' },
    { name: 'menge', errechnet: true, titel: 'Menge', art: 'zahl', inListe: true, breite: 100, gruppe: 'Leistung' },
    { name: 'einheit', errechnet: true, titel: 'Einheit', art: 'auswahl', inListe: true, breite: 90, gruppe: 'Leistung',
      optionen: wahl(['m', 'm'], ['m2', 'm²'], ['m3', 'm³'], ['stk', 'Stück'], ['h', 'Stunden'], ['psch', 'pauschal']) },
    { name: 'aufbau', errechnet: { beziehung: 'hat_aufbau' }, titel: 'Position (als Aufbau)', art: 'verweis', ziel: 'aufbau', inListe: true, breite: 240, gruppe: 'Leistung' },
    { name: 'kostengruppe', titel: 'Kostengruppe', art: 'verweis', ziel: 'kostengruppe', inListe: true, breite: 180, gruppe: 'Leistung' },
    // woher die Menge kommt (Plan-Dokument: „Menge mit Quelle und Rechenweg“)
    { name: 'bauteil', titel: 'Menge aus Bauteil', art: 'verweis', ziel: 'bauteil', gruppe: 'Herkunft der Menge' },
    { name: 'rechenweg', titel: 'Rechenweg', art: 'text', gruppe: 'Herkunft der Menge', grenze: 1000 },
    // dieselbe Arbeit in mehreren Räumen (Böden zurückbauen in Flur und Bad) ist eine Leistung: die Räume, aus denen ihre Menge kommt
    { name: 'raeume', titel: 'Menge aus Räumen', art: 'mehrfach', ziel: 'raum', gruppe: 'Herkunft der Menge' },
    // an welchem Teil der Hülle die Leistung anfällt (Gerüst und Fensterbänke: Außenwände) – danach findet sie den Bereich einer Maßnahme
    { name: 'teil', titel: 'Teil der Hülle', art: 'auswahl', optionen: [{ wert: '', titel: '–' }, ...HUELLE_TEILE.filter((o) => o.wert !== 'gebaeude')], verborgen: true },
    // was jemand selbst dafür ansetzt, statt einer Position (Verstärkung laut Statik): netto in €, eine Aussage am Gebäudeteil – hier steht, was daraus folgt
    { name: 'betrag', titel: 'Eigener Betrag in € (netto)', art: 'zahl', verborgen: true },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Leistung' },
  ],
};

export const WISSEN_OBJEKTE = [beleg, zone, angabe, beziehung, massnahme, leistung];
