// Gebäudewissen – das Datenmodell des neuen Gebäudemodells (22.12.2026): Elemente mit Beziehungen, Aussagen mit Beleg, Maßnahmen mit Bereich.
// Ein Element ist alles, worüber man etwas wissen kann (Grundstück, Hülle, Geschoss, Wohnung, Raum, Wand …). Was man darüber weiß,
// steht nicht am Element, sondern als Aussage: Wert, Quelle, Methode, Belegstufe, Zustand – mehrere zur selben Eigenschaft sind erlaubt.
// Welche gilt, rechnet module/gebaeudewissen/aussagen.ts. Der Umriss (Grundfläche in Metern, als WKT) ist Eingabe; räumliche
// Beziehungen („grenzt an“) leitet die Datenbank daraus ab (PostGIS, server/gebaeudewissen.ts).
import type { Feld, ObjektModell } from '../../kern/modell';
import { PROJEKTARBEIT } from '../../kern/rechte';

const zusammenhang: Feld[] = [
  { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
  { name: 'version', titel: 'Version', art: 'verweis', ziel: 'version', pflicht: true },
];
const basis = { projektFeld: 'projekt', versionsBereich: 'gebaeudemodell', rechte: PROJEKTARBEIT };
const wahl = (...paare: [string, string][]) => paare.map(([wert, titel]) => ({ wert, titel }));

export const ELEMENTARTEN = wahl(['grundstueck', 'Grundstück'], ['gebaeude', 'Gebäude'], ['huelle', 'Hülle'], ['geschoss', 'Geschoss'], ['einheit', 'Wohnung / Nutzungseinheit'], ['raum', 'Raum'],
  ['aussenwand', 'Außenwand'], ['innenwand', 'Innenwand'], ['decke', 'Decke'], ['dach', 'Dach'], ['bodenplatte', 'Bodenplatte'], ['fenster', 'Fenster'], ['tuer', 'Tür'], ['treppe', 'Treppe'], ['anlage', 'Technische Anlage'], ['leitung', 'Leitung']);
export const wissenElement: ObjektModell = {
  ...basis, name: 'wissen_element', titel: 'Element', titelMehrzahl: 'Elemente', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', pflicht: true, verborgen: true },
    { name: 'art', titel: 'Art', art: 'auswahl', pflicht: true, inListe: true, breite: 170, gruppe: 'Element', optionen: ELEMENTARTEN },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 240, gruppe: 'Element' },
    { name: 'teil_von', titel: 'Teil von', art: 'verweis', ziel: 'wissen_element', inListe: true, breite: 200, gruppe: 'Element' },
    { name: 'umriss', titel: 'Umriss (Grundfläche in Metern)', art: 'langtext', gruppe: 'Lage', zeilen: 2 },
    { name: 'unten', titel: 'Unterkante in m', art: 'zahl', gruppe: 'Lage', spalte: true, breite: 110 },
    { name: 'oben', titel: 'Oberkante in m', art: 'zahl', gruppe: 'Lage', spalte: true, breite: 110 },
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
  ],
};

export const BEZIEHUNGSARTEN = wahl(['grenzt_an', 'grenzt an'], ['traegt', 'trägt'], ['gehoert_zu', 'gehört zu'], ['versorgt', 'versorgt'], ['ersetzt', 'wird ersetzt durch']);
export const wissenBeziehung: ObjektModell = {
  ...basis, name: 'wissen_beziehung', titel: 'Beziehung', titelMehrzahl: 'Beziehungen', anzeigeFeld: 'art',
  felder: [
    ...zusammenhang,
    { name: 'von', titel: 'Von', art: 'verweis', ziel: 'wissen_element', pflicht: true, inListe: true, breite: 220, gruppe: 'Beziehung' },
    { name: 'art', titel: 'Art', art: 'auswahl', pflicht: true, inListe: true, breite: 160, gruppe: 'Beziehung', optionen: BEZIEHUNGSARTEN },
    { name: 'nach', titel: 'Nach', art: 'verweis', ziel: 'wissen_element', pflicht: true, inListe: true, breite: 220, gruppe: 'Beziehung' },
    { name: 'lage', titel: 'Lage', art: 'auswahl', gruppe: 'Beziehung', inListe: true, breite: 120, optionen: wahl(['seitlich', 'nebeneinander'], ['darueber', 'übereinander']) },
    { name: 'mass', titel: 'Gemeinsame Länge (m) bzw. Fläche (m²)', art: 'zahl', gruppe: 'Beziehung', inListe: true, breite: 150 },
    // gesetzt: von einem Menschen; geometrie: aus den Umrissen berechnet – nur diese führt das Programm nach
    // nur an berechneten Beziehungen: trägt die Herkunft „geometrie“ – daran erkennt die Kopie einer Version, dass die Zeile dort neu entsteht
    { name: 'kennung', titel: 'Kennung', art: 'text', verborgen: true },
    { name: 'herkunft_art', titel: 'Woher', art: 'auswahl', gruppe: 'Beziehung', inListe: true, breite: 130, optionen: wahl(['gesetzt', 'von Hand'], ['geometrie', 'aus den Umrissen']) },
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

/** Beleg: woher ein Wert kommt – Stufe, Methode, Quelle. Ein Beleg je Eingang (eine IFC-Datei, ein Ortstermin, ein Plan, eine Auskunft, eine
 *  Entscheidung); viele Werte zeigen auf denselben. Der geltende Wert steht mit der Kennung seines Belegs am Baustein selbst (Kern: Beleg je
 *  Wert, kern/befehl.ts). Ein Beleg gehört zum Projekt, nicht zu einer Version: Seine Kennung bleibt gleich, wenn eine Version kopiert wird. */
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
export const wissenAussage: ObjektModell = {
  ...basis, name: 'wissen_aussage', titel: 'Aussage', titelMehrzahl: 'Aussagen', anzeigeFeld: 'eigenschaft',
  felder: [
    ...zusammenhang,
    { name: 'element', titel: 'Element', art: 'verweis', ziel: 'wissen_element', pflicht: true, inListe: true, breite: 220, gruppe: 'Aussage' },
    { name: 'eigenschaft', titel: 'Eigenschaft', art: 'text', pflicht: true, inListe: true, breite: 170, gruppe: 'Aussage' },
    // genau eines von beiden: eine Zahl (mit Einheit) oder ein Wort
    { name: 'zahl', titel: 'Wert (Zahl)', art: 'zahl', inListe: true, breite: 110, gruppe: 'Aussage' },
    { name: 'wort', titel: 'Wert (Wort)', art: 'text', inListe: true, breite: 150, gruppe: 'Aussage' },
    { name: 'einheit', titel: 'Einheit', art: 'text', breite: 80, gruppe: 'Aussage', spalte: true },
    // die fünf Zustände (22.12.2026); die Schlüssel „bestand“ und „ziel“ sind die bisherigen – Titel wie ZUSTAENDE in gebaeudewissen/aussagen.ts
    { name: 'zustand', titel: 'Zustand', art: 'auswahl', pflicht: true, inListe: true, breite: 150, gruppe: 'Aussage', optionen: ZUSTANDSWAHL },
    { name: 'seit', titel: 'Gilt seit (Jahr)', art: 'zahl', gruppe: 'Aussage', spalte: true, breite: 100 },
    { name: 'stufe', titel: 'Belegstufe', art: 'auswahl', pflicht: true, inListe: true, breite: 90, gruppe: 'Beleg', optionen: STUFEN },
    { name: 'methode', titel: 'Wie ermittelt', art: 'auswahl', gruppe: 'Beleg', spalte: true, breite: 170, optionen: METHODEN },
    { name: 'quelle', titel: 'Quelle', art: 'text', inListe: true, breite: 260, gruppe: 'Beleg' },
    { name: 'gewicht', titel: 'Wahrscheinlichkeit (0 bis 1)', art: 'zahl', gruppe: 'Beleg', spalte: true, breite: 110 },
    { name: 'von_ki', titel: 'Vorschlag der KI', art: 'ja_nein', gruppe: 'Beleg', spalte: true, breite: 90 },
    { name: 'bestaetigt', titel: 'Bestätigt', art: 'ja_nein', gruppe: 'Beleg', spalte: true, breite: 90 },
  ],
};

export const wissenMassnahme: ObjektModell = {
  ...basis, name: 'wissen_massnahme', titel: 'Maßnahme', titelMehrzahl: 'Maßnahmen', anzeigeFeld: 'name',
  felder: [
    ...zusammenhang,
    { name: 'gebaeude', titel: 'Gebäude', art: 'verweis', ziel: 'gebaeude', pflicht: true, verborgen: true },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 260, gruppe: 'Maßnahme' },
    // der Bereich: nur diese Elemente fasst die Maßnahme an – der Rest des Hauses bleibt Bestand (zwei Wohnungen, nur das Dachgeschoss …)
    { name: 'bereich', titel: 'Bereich (Elemente)', art: 'mehrfach', ziel: 'wissen_element', gruppe: 'Maßnahme', inListe: true, breite: 260 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Maßnahme' },
  ],
};

export const WISSEN_OBJEKTE = [beleg, wissenElement, wissenBeziehung, wissenAussage, wissenMassnahme];
