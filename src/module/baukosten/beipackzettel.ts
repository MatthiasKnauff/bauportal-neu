// Modul Baukosten (wie im bisherigen Bauportal „Kosten aus Bauteilen“, entschieden am 16.11.2026): Kosten = Bauteile × Preis.
// Die Bauteile kommen aus dem Gebäudemodell (gewählte, sonst gültige Version) – je Aufbau seine Positionen aus der Positionsdatenbank
// mit Preis von – mittel – bis (auf heute und die Region umgerechnet). Hier nur Preise überschreiben (die Menge ändert man am Bauteil, auch von hier aus), Zuschläge
// (Unvorhergesehenes, Baunebenkosten KG 700, Umsatzsteuer), Stufe nach DIN 276, Genauigkeit, DIN 276 und Mittelabfluss.
// Mehrere Kostenermittlungen eines Projekts sind Versionen (eine gilt). Die Rechnung: rechnen.ts.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { PROJEKTARBEIT_BUERO } from '../../kern/rechte';

const rechte = PROJEKTARBEIT_BUERO;
const basis = [
  { name: 'projekt', titel: 'Projekt', art: 'verweis' as const, ziel: 'projekt', pflicht: true },
  { name: 'version', titel: 'Kostenermittlung', art: 'verweis' as const, ziel: 'version', pflicht: true },
];
/** Stufen nach DIN 276:2018-12, 3.4 */
export const STUFEN = [{ wert: 'rahmen', titel: 'Kostenrahmen' }, { wert: 'schaetzung', titel: 'Kostenschätzung' }, { wert: 'berechnung', titel: 'Kostenberechnung' },
  { wert: 'voranschlag', titel: 'Kostenvoranschlag' }, { wert: 'anschlag', titel: 'Kostenanschlag' }, { wert: 'feststellung', titel: 'Kostenfeststellung' }];

/** Was nur diese Kostenermittlung betrifft – je Version ein Eintrag (angelegt beim ersten Eintragen; bis dahin gelten die Vorgaben). */
export const kostenermittlung: ObjektModell = {
  name: 'kostenermittlung', titel: 'Kostenermittlung', titelMehrzahl: 'Kostenermittlungen', anzeigeFeld: 'stufe', projektFeld: 'projekt', versionsBereich: 'baukosten', rechte,
  felder: [
    ...basis,
    { name: 'stufe', titel: 'Stufe', art: 'auswahl', optionen: STUFEN, gruppe: 'Kostenermittlung' },
    { name: 'risiko', titel: 'Unvorhergesehenes in %', art: 'zahl', kartenBreite: 2, gruppe: 'Zuschläge' },
    { name: 'be', titel: 'Baustelleneinrichtung in % (ohne eigenes Bauteil)', art: 'zahl', kartenBreite: 2, gruppe: 'Zuschläge' },
    { name: 'be_min', titel: 'Baustelleneinrichtung mindestens in €', art: 'zahl', kartenBreite: 2, gruppe: 'Zuschläge' },
    { name: 'nk', titel: 'Baunebenkosten KG 700 in %', art: 'zahl', kartenBreite: 2, gruppe: 'Zuschläge' },
    { name: 'nk_fest', titel: 'Baunebenkosten fest in €', art: 'zahl', kartenBreite: 2, gruppe: 'Zuschläge' },
    { name: 'mwst', titel: 'Umsatzsteuer in %', art: 'zahl', kartenBreite: 2, gruppe: 'Zuschläge' },
    { name: 'rate', titel: 'Preissteigerung in % je Jahr', art: 'zahl', kartenBreite: 2, gruppe: 'Mittelabfluss' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    // festgehaltener Stand der Bauteile (wie bisher): Zeilen aus dem Gebäudemodell als JSON – „Aus dem Gebäudemodell übernehmen“ schreibt ihn neu
    { name: 'stand', titel: 'Stand der Bauteile', art: 'langtext', verborgen: true },
    // aus einer Excel-Liste eingelesen (wie bisher): Datei, Befunde, alte Kostengruppen als JSON – dann sind die Zeilen des Stands die Beträge der Liste
    { name: 'excel', titel: 'Aus Excel', art: 'langtext', verborgen: true },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

/** Preis einer Kostenzeile von Hand (leer = wieder wie in der Positionsdatenbank). Die Menge ist eine Angabe am Bauteil, mit Beleg – die Baukosten halten keine
 *  eigene (Konzept: „Diese Module dürfen nicht unabhängig voneinander eigene Bauteilinformationen anlegen“; Plan-Dokument, Punkt 4). */
export const kostenansatz: ObjektModell = {
  name: 'kostenansatz', titel: 'Kostenansatz', titelMehrzahl: 'Kostenansätze', anzeigeFeld: 'schluessel', projektFeld: 'projekt', versionsBereich: 'baukosten', rechte,
  felder: [
    ...basis,
    { name: 'schluessel', titel: 'Kostenzeile', art: 'text', pflicht: true },
    { name: 'ep', titel: 'Einheitspreis von Hand in €', art: 'zahl', geld: true },   // geld: beim Hineinklicken ist der Wert markiert – Tippen ersetzt ihn (19.12.2026, vorher wurde davor getippt)
    { name: 'quelle', titel: 'Preis aus dem Internet', art: 'text', verborgen: true, grenze: 20000 },   // Spanne, Fundstellen, Tag (kern/preisrecherche.ts Netzpreis) – gilt, solange der Preis derselbe ist
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

export const baukosten: Beipackzettel = {
  id: 'baukosten',
  handy: 'eigen',   // am Handy sehr knapp, nur ansehen (ui/baukosten.tsx, BaukostenHandy)
  zeichen: 'kosten',
  farbe: '#2b8a3e',
  name: 'Baukosten',
  version: '0.1.0',
  beschreibung: 'Kosten aus den Bauteilen des Gebäudemodells: Menge × Preis, nach DIN 276, mit Genauigkeit und Mittelabfluss.',
  braucht: ['projekte', 'gebaeudemodell', 'kataloge'],
  objekte: [kostenermittlung, kostenansatz],
  versionen: [{ bereich: 'baukosten', titel: 'Kostenermittlung', wege: ['kopie', 'leer', 'projekt'] }],
  // Drucken wie bisher: Bericht der Kostenermittlung – die Teile (Zusammenfassung, DIN 276, Genauigkeit, Bauteile) am Ausdruck an- und abschaltbar
  ausdrucke: [{
    id: 'baukosten.bericht', titel: 'Kostenermittlung', objekt: 'kostenermittlung', rolle: 'kosten',
    dateiname: 'Kostenermittlung {projekt} {heute}', fuss: '{buero} · {projekt}', kopf: { links: 'Kostenermittlung', rechts: '{projekt.nummer} {projekt.name}' },
    bloecke: [
      { id: 'kopf', art: 'briefkopf' },
      { id: 'titel', art: 'titel', text: 'Kostenermittlung nach DIN 276', unter: '{projekt} · Stand {heute}' },
      { id: 'zusammenfassung', art: 'berechnet', quelle: 'baukosten.zusammenfassung', titel: 'Zusammenfassung' },
      { id: 'din', art: 'berechnet', quelle: 'baukosten.din', titel: 'Kosten nach DIN 276' },
      { id: 'genauigkeit', art: 'berechnet', quelle: 'baukosten.genauigkeit', titel: 'Genauigkeit' },
      { id: 'bauteile', art: 'berechnet', quelle: 'baukosten.bauteile', titel: 'Bauteile (Menge × Preis)' },
      { id: 'notiz', art: 'text', feld: 'notiz', titel: 'Erläuterungen' },
    ],
  }],
  ansichten: [
    { id: 'uebersicht', titel: 'Übersicht', abschnitt: 'Kostenermittlung', zeichen: 'kosten', objekt: 'kostenermittlung', brauchtProjekt: true,
      hilfe: 'Stufe der Kostenermittlung, die Summe mit Zuschlägen (Unvorhergesehenes, Baunebenkosten KG 700, Umsatzsteuer) und wie genau sie ist.\n\nDie Kosten entstehen aus den Bauteilen des Gebäudemodells: Menge × Preis der Positionen ihres Aufbaus (Positionsdatenbank, auf heute und die Region umgerechnet). Ändert sich das Modell, rechnet die Kostenermittlung mit.\n\nGenauigkeit: Band mit 90 % Wahrscheinlichkeit aus den Preisspannen der Zeilen, einem gemeinsamen Marktanteil und dem Spielraum der Mengen. Ziel je Stufe nach OLG Hamm, Beschluss vom 17.09.2020 – 17 U 75/19 (Schätzung 30–40 %, Berechnung 20–25 %, Anschlag 10–15 %); keine starren Grenzen, bei vereinbarter Kostenobergrenze gilt keine Toleranz.' },
    { id: 'bauteile', titel: 'Bauteile', abschnitt: 'Kostenermittlung', zeichen: 'liste', objekt: 'kostenermittlung', brauchtProjekt: true,
      hilfe: 'Jede Zeile: Menge aus dem Gebäudemodell × Preis der Position (mittel, Spanne von–bis). Den Preis kannst du hier überschreiben – leeren nimmt wieder den aus der Datenbank. Änderst du die Menge, änderst du sie am Bauteil im Gebäudemodell, mit deinem Beleg: Der Buchstabe daneben sagt, woher sie kommt, ein Klick darauf führt hin. Mengen, die das Bauportal selbst errechnet (aus Räumen, Plan oder Assistent), folgen dem Modell und sind hier gesperrt. Zeilen ohne Preis (Schicht ohne Position) sind offen.' },
    { id: 'kennwerte', titel: 'Kennwerte', abschnitt: 'Kostenermittlung', zeichen: 'baudaten', objekt: 'kostenermittlung', brauchtProjekt: true,
      hilfe: 'Gegenprobe über Kennwerte je m² Brutto-Grundfläche (BGF) – besonders für Kostenrahmen und Kostenschätzung, wenn noch nicht alle Bauteile einen Aufbau haben.\n\nNHK 2010: Normalherstellungskosten der ImmoWertV (Anlage 4) je Gebäudeart, Standardstufe 3 bis 4, mit dem Baupreisindex auf heute – einschließlich Baunebenkosten und Umsatzsteuer. Die NHK 2010 beruhen auf älteren Daten; eine Neufassung ist angekündigt.\n\nEigene Projekte: Bauwerk (KG 300 + 400, netto) je m² BGF aus den gültigen Kostenermittlungen anderer Projekte des Büros – bevorzugt derselben Gebäudeart. Mittel und Streuung (Standardabweichung) ergeben einen Bereich mit 90 % Wahrscheinlichkeit; mit den Zuschlägen dieser Kostenermittlung bis brutto. Je mehr abgerechnete Projekte (Kostenfeststellung), desto belastbarer.' },
    { id: 'din', titel: 'DIN 276', abschnitt: 'Kostenermittlung', zeichen: 'tabelle', objekt: 'kostenermittlung', brauchtProjekt: true,
      hilfe: 'Die Kosten nach Kostengruppen der DIN 276 – nur Anzeige; die Kostengruppen entstehen aus den Bauteilen.' },
    { id: 'mittel', titel: 'Mittelabfluss', abschnitt: 'Kostenermittlung', zeichen: 'plan', objekt: 'kostenermittlung', brauchtProjekt: true,
      hilfe: 'Die Kosten (Bauteile und Unvorhergesehenes) über die Leistungen des gültigen Bauzeitenplans verteilt, je Leistung nach ihrer Dauer, je Monat anteilig nach Tagen – mit Preissteigerung je Jahr.' },
  ],
};
