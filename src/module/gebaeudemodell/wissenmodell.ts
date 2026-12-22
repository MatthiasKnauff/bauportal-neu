// Gebäudewissen im Gebäudemodell (Phase 1 nach dem Konzept, 22.12.2026): Aussagen sind die Quelle. Jede Aussage über das Gebäude ist eine
// eigene Zeile (angabe) mit ihrem Beleg und hängt an einem Baustein – Gebäude, Gebäudeteil, Geschoss, Wohnung, Raum, Bauteil, Aufbau, Schicht.
// Bauteile und ihre Werte sind daraus abgeleitete Darstellungen (Konzept, Schlusssatz; Entscheidung von Matthias am 22.12.2026, 23:56:
// „Jede Aussage eigene Zeile“ – auch Werte aus einem Plan und von Hand). Welche Aussage gilt, rechnet module/gebaeudewissen/aussagen.ts.
// Annahmen aus den Bibliotheken (Häufigkeiten je Bauzeit) werden beim Rechnen gebildet und nicht je Haus gespeichert.
import type { Feld, ObjektModell } from '../../kern/modell';
import { PROJEKTARBEIT } from '../../kern/rechte';

const zusammenhang: Feld[] = [
  { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
  { name: 'version', titel: 'Version', art: 'verweis', ziel: 'version', pflicht: true },
];
const basis = { projektFeld: 'projekt', versionsBereich: 'gebaeudemodell', rechte: PROJEKTARBEIT };
const wahl = (...paare: [string, string][]) => paare.map(([wert, titel]) => ({ wert, titel }));

/** Wohnung oder Nutzungseinheit (Entscheidung 23 vom 22.12.2026): eine Zone wie in IFC – Räume „gehören zu“ ihr, ohne neue Ebene der Hierarchie.
 *  Nötig für Teilmaßnahmen („nur zwei Wohnungen“). Der Umriss (Grundfläche in Metern, als WKT) ist Eingabe; was aneinander grenzt, rechnet die
 *  Datenbank daraus bei Bedarf (PostGIS, server/gebaeudewissen.ts). */
export const zone: ObjektModell = {
  ...basis, name: 'zone', titel: 'Wohnung / Nutzungseinheit', titelMehrzahl: 'Wohnungen und Nutzungseinheiten', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', pflicht: true, verborgen: true },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Wohnung' },
    { name: 'geschoss', titel: 'Geschoss', art: 'verweis', ziel: 'geschoss', inListe: true, breite: 150, gruppe: 'Wohnung' },
    { name: 'umriss', titel: 'Umriss (Grundfläche in Metern)', art: 'langtext', gruppe: 'Lage', zeilen: 2 },
    { name: 'unten', titel: 'Unterkante in m', art: 'zahl', gruppe: 'Lage', spalte: true, breite: 110 },
    { name: 'oben', titel: 'Oberkante in m', art: 'zahl', gruppe: 'Lage', spalte: true, breite: 110 },
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
  ],
};

/** Beziehungen zwischen Bauteilen, die kein Feld schon ausdrückt (eine Öffnung sitzt in ihrer Wand: Feld „wand“ am Bauteil):
 *  trägt – Reihenfolge im Terminplan, Abfangungen beim Abbruch; wird ersetzt durch – der Umfang einer Sanierung. */
export const BEZIEHUNGSARTEN = wahl(['traegt', 'trägt'], ['ersetzt', 'wird ersetzt durch']);
export const bauteilBeziehung: ObjektModell = {
  ...basis, name: 'bauteil_beziehung', titel: 'Beziehung', titelMehrzahl: 'Beziehungen', anzeigeFeld: 'art',
  felder: [
    ...zusammenhang,
    { name: 'von', titel: 'Bauteil', art: 'verweis', ziel: 'bauteil', pflicht: true, inListe: true, breite: 240, gruppe: 'Beziehung' },
    { name: 'art', titel: 'Art', art: 'auswahl', pflicht: true, inListe: true, breite: 170, gruppe: 'Beziehung', optionen: BEZIEHUNGSARTEN },
    { name: 'nach', titel: 'Bauteil', art: 'verweis', ziel: 'bauteil', pflicht: true, inListe: true, breite: 240, gruppe: 'Beziehung' },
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
  name: 'beleg', titel: 'Beleg', titelMehrzahl: 'Belege', anzeigeFeld: 'quelle', projektFeld: 'projekt', rechte: PROJEKTARBEIT,
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'quelle', titel: 'Quelle', art: 'text', pflicht: true, inListe: true, breite: 320, gruppe: 'Beleg' },   // „Aufmaß 12.11.“, „Grundriss EG, Index C“, „Frau Becker am Telefon“
    { name: 'methode', titel: 'Wie ermittelt', art: 'auswahl', pflicht: true, inListe: true, breite: 190, gruppe: 'Beleg', optionen: METHODEN },
    { name: 'stufe', titel: 'Belegstufe', art: 'auswahl', pflicht: true, inListe: true, breite: 250, gruppe: 'Beleg', optionen: STUFEN },
    { name: 'datum', titel: 'Stand der Quelle', art: 'datum', inListe: true, breite: 120, gruppe: 'Beleg' },
    { name: 'von_ki', titel: 'von der KI gelesen', art: 'ja_nein', gruppe: 'Beleg', spalte: true, breite: 110 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Beleg' },
    // Belege, die das Programm selbst führt (ein Eingang, „berechnet“ je Stufe), findet es an ihrer Kennung wieder
    { name: 'kennung', titel: 'Kennung', art: 'text', verborgen: true },
  ],
};
/** Woran eine Angabe hängen kann – vom Besonderen zum Allgemeinen. Höchstens ein Träger je Angabe; ohne Träger gilt sie für das ganze Gebäude
 *  (und damit für alle Bauteile, an denen nichts anderes steht). Je Träger ein eigenes Verweisfeld: So zeigt die Angabe in der Kopie einer
 *  Version auf die Kopie ihres Bausteins. */
export const TRAEGER = ['schicht', 'aufbau', 'bauteil', 'raum', 'zone', 'geschoss', 'gebaeudeteil'] as const;
const TRAEGER_ZIEL: Record<(typeof TRAEGER)[number], [objekt: string, titel: string]> = { schicht: ['aufbau_schicht', 'Schicht'], aufbau: ['aufbau', 'Aufbau'], bauteil: ['bauteil', 'Bauteil'],
  raum: ['raum', 'Raum'], zone: ['zone', 'Wohnung / Nutzungseinheit'], geschoss: ['geschoss', 'Geschoss'], gebaeudeteil: ['gebaeudeteil', 'Gebäudeteil'] };
export const angabe: ObjektModell = {
  ...basis, name: 'angabe', titel: 'Angabe', titelMehrzahl: 'Angaben', anzeigeFeld: 'eigenschaft',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', pflicht: true, inListe: true, breite: 180, gruppe: 'Angabe' },
    ...TRAEGER.map((t): Feld => ({ name: t, titel: TRAEGER_ZIEL[t][1], art: 'verweis', ziel: TRAEGER_ZIEL[t][0], gruppe: 'Gilt für', spalte: true, breite: 180 })),
    { name: 'eigenschaft', titel: 'Eigenschaft', art: 'text', pflicht: true, inListe: true, breite: 170, gruppe: 'Angabe' },
    // genau eines von beiden: eine Zahl (mit Einheit) oder ein Wort
    { name: 'zahl', titel: 'Wert (Zahl)', art: 'zahl', inListe: true, breite: 110, gruppe: 'Angabe' },
    { name: 'wort', titel: 'Wert (Wort)', art: 'text', inListe: true, breite: 150, gruppe: 'Angabe' },
    { name: 'einheit', titel: 'Einheit', art: 'text', breite: 80, gruppe: 'Angabe', spalte: true },
    // die fünf Zustände des Konzepts; die Schlüssel „bestand“ und „ziel“ sind die bisherigen – Titel wie ZUSTAENDE in gebaeudewissen/aussagen.ts
    { name: 'zustand', titel: 'Zustand', art: 'auswahl', pflicht: true, inListe: true, breite: 150, gruppe: 'Angabe', optionen: ZUSTANDSWAHL },
    { name: 'seit', titel: 'Gilt seit (Jahr)', art: 'zahl', gruppe: 'Angabe', spalte: true, breite: 100 },
    { name: 'gewicht', titel: 'Wahrscheinlichkeit (0 bis 1)', art: 'zahl', gruppe: 'Beleg', spalte: true, breite: 110 },
    { name: 'beleg', titel: 'Beleg', art: 'verweis', ziel: 'beleg', pflicht: true, inListe: true, breite: 260, gruppe: 'Beleg' },
    // nur für Vorschläge der KI (Beleg „von der KI gelesen“): Sie gelten erst, wenn ein Mensch sie bestätigt hat (Entscheidung 27 vom 22.12.2026)
    { name: 'bestaetigt', titel: 'Bestätigt', art: 'ja_nein', gruppe: 'Beleg', spalte: true, breite: 90 },
  ],
};

/** Maßnahme: der Unterschied zweier Zustände – mit ihrem Bereich. Nur diese Wohnungen und Geschosse fasst sie an, der Rest des Hauses bleibt
 *  Bestand (zwei Wohnungen, nur das Dachgeschoss …). Ohne Bereich: das ganze Gebäude. */
export const massnahme: ObjektModell = {
  ...basis, name: 'massnahme', titel: 'Maßnahme', titelMehrzahl: 'Maßnahmen', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', pflicht: true, verborgen: true },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 260, gruppe: 'Maßnahme' },
    { name: 'zonen', titel: 'Bereich: Wohnungen / Nutzungseinheiten', art: 'mehrfach', ziel: 'zone', gruppe: 'Maßnahme', inListe: true, breite: 260 },
    { name: 'geschosse', titel: 'Bereich: Geschosse', art: 'mehrfach', ziel: 'geschoss', gruppe: 'Maßnahme', inListe: true, breite: 200 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Maßnahme' },
  ],
};

export const WISSEN_OBJEKTE = [beleg, zone, angabe, bauteilBeziehung, massnahme];
