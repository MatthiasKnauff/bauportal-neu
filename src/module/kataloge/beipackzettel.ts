// Modul Kataloge (früher „Kataloge“, wie im bisherigen Bauportal): Nachschlagelisten aus dem Katalog-Kanal –
// Gewerke nach VOB/C, Kostengruppen nach DIN 276, später die Positionsdatenbank.
import type { Beipackzettel, Nachschlag } from '../../kern/modul';
import { MENGENEINHEITEN } from '../../kern/einheiten';
import type { Feld, ObjektModell } from '../../kern/modell';
import { ALLE, OHNE_GAST } from '../../kern/rechte';

// Kataloge: Nachschlagelisten, die über den Katalog-Kanal kommen (Verwaltung → Updates) und die das Büro ergänzen darf.
// Was aus dem Kanal stammt, trägt eine Kennung und die Marke „aus dem Katalog“; eigene Einträge und von Hand
// geänderte Werte überschreibt eine Aktualisierung nicht.
export const gewerk: ObjektModell = {
  name: 'gewerk',
  titel: 'Gewerk',
  titelMehrzahl: 'Gewerke',
  anzeigeFeld: 'name',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'name', titel: 'Gewerk', art: 'text', pflicht: true, inListe: true, breite: 380, gruppe: 'Gewerk' },
    { name: 'norm', titel: 'Norm (VOB/C)', art: 'text', inListe: true, breite: 150, gruppe: 'Gewerk' },
    { name: 'bereich', titel: 'Bereich', art: 'auswahl', inListe: true, breite: 190, gruppe: 'Gewerk', optionen: [
      { wert: '', titel: 'noch offen' }, { wert: 'allgemein', titel: 'Allgemein, Baustelle' }, { wert: 'tiefbau', titel: 'Erd- und Tiefbau' }, { wert: 'rohbau', titel: 'Rohbau' },
      { wert: 'huelle', titel: 'Dach und Fassade' }, { wert: 'ausbau', titel: 'Ausbau' }, { wert: 'technik', titel: 'Haustechnik' }, { wert: 'aussen', titel: 'Außenanlagen, Verkehrswege' },
    ] },
    { name: 'notiz', titel: 'Notiz des Büros', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung im Katalog', art: 'text', gruppe: 'Aus dem Katalog' },
  ],
};

// Kostengruppen nach DIN 276 – Bauteile, Kosten und Ausschreibung ordnen sich danach. Die Fassung kommt über den Kanal.
export const kostengruppe: ObjektModell = {
  name: 'kostengruppe',
  titel: 'Kostengruppe',
  titelMehrzahl: 'Kostengruppen',
  anzeigeFeld: 'bezeichnung',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'nummer', titel: 'KG', art: 'text', pflicht: true, inListe: true, breite: 80, gruppe: 'Kostengruppe' },
    { name: 'name', titel: 'Bezeichnung', art: 'text', pflicht: true, inListe: true, breite: 380, gruppe: 'Kostengruppe' },
    { name: 'bezeichnung', titel: 'KG und Bezeichnung', art: 'text', gruppe: 'Kostengruppe' },
    { name: 'ebene', titel: 'Ebene', art: 'zahl', inListe: true, breite: 80, gruppe: 'Kostengruppe' },
    { name: 'hauptgruppe', spalte: true, titel: 'Hauptgruppe', art: 'text', gruppe: 'Kostengruppe' },
    { name: 'notiz', titel: 'Notiz des Büros', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung im Katalog', art: 'text', gruppe: 'Aus dem Katalog' },
  ],
};

// Gebäudekennwerte: Kosten je m² Brutto-Grundfläche nach Gebäudeart und Standardstufe – Grundlage der Kostenschätzung.
// Erster Stand aus den öffentlichen NHK 2010; später kommen eigene Projekte als Vergleichswerte mit Streuung dazu.
const INDEXREIHE = [{ wert: 'wohn', titel: 'Wohngebäude' }, { wert: 'buero', titel: 'Bürogebäude' }, { wert: 'gewerbe', titel: 'Gewerbliche Betriebsgebäude' }];
const stufe = (n: number, breite = 90) => ({ name: `stufe${n}`, titel: `Stufe ${n}`, art: 'zahl' as const, inListe: true, breite, gruppe: 'Kosten je m² BGF (Kostenstand)' });
export const gebaeudekennwert: ObjektModell = {
  name: 'gebaeudekennwert',
  titel: 'Gebäudekennwert',
  titelMehrzahl: 'Gebäudekennwerte',
  anzeigeFeld: 'gebaeudeart',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'nummer', titel: 'Nr.', art: 'text', inListe: true, breite: 70, gruppe: 'Gebäudeart' },
    { name: 'gebaeudeart', titel: 'Gebäudeart', art: 'text', pflicht: true, inListe: true, breite: 260, gruppe: 'Gebäudeart' },
    { name: 'ausfuehrung', titel: 'Geschosse und Dach', art: 'text', inListe: true, breite: 230, gruppe: 'Gebäudeart' },
    { name: 'hauptgruppe', titel: 'Gruppe', art: 'text', gruppe: 'Gebäudeart' },
    stufe(1), stufe(2), stufe(3), stufe(4), stufe(5),
    { name: 'bezug', spalte: true, titel: 'Bezugsgröße', art: 'text', gruppe: 'Hochrechnen' },
    { name: 'kostenstand', spalte: true, titel: 'Kostenstand (Jahr)', art: 'zahl', gruppe: 'Hochrechnen' },
    { name: 'index', titel: 'Baupreisindex-Reihe', art: 'auswahl', gruppe: 'Hochrechnen', optionen: INDEXREIHE },
    { name: 'notiz', titel: 'Notiz des Büros', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung im Katalog', art: 'text', gruppe: 'Aus dem Katalog' },
  ],
};

// Vergleichsprojekte (20.12.2026): abgerechnete Projekte des Büros als Kennwerte – aus der Kostenliste (Excel: Summen je Firma/Gewerk
// brutto) und den Flächen aus dem Bauantrag (BGF, BRI, Wohnfläche). Daraus €/m² BGF, indexiert vom Jahr der Fertigstellung auf heute,
// und die Verteilung je Gewerk als Gegenprobe. Projekte im Bauportal zählen von selbst über ihre gültige Kostenermittlung.
export const vergleichsprojekt: ObjektModell = {
  name: 'vergleichsprojekt', titel: 'Vergleichsprojekt', titelMehrzahl: 'Vergleichsprojekte', anzeigeFeld: 'name',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'nummer', titel: 'Projekt-Nr.', art: 'text', inListe: true, breite: 90, gruppe: 'Projekt' },
    { name: 'name', titel: 'Projekt', art: 'text', pflicht: true, inListe: true, breite: 260, gruppe: 'Projekt' },
    { name: 'art', titel: 'Gebäudeart', art: 'auswahl', inListe: true, breite: 190, gruppe: 'Projekt', optionen: [{ wert: '', titel: 'noch offen' }, { wert: 'efh', titel: 'Ein-/Zweifamilienhaus' }, { wert: 'mfh', titel: 'Mehrfamilienhaus' }, { wert: 'wohnung', titel: 'Wohnung' },
      { wert: 'wohn_geschaeft', titel: 'Wohn- und Geschäftshaus' }, { wert: 'buero', titel: 'Büro / Verwaltung' }, { wert: 'bildung', titel: 'Schule / Kita' }, { wert: 'gesundheit', titel: 'Pflege / Gesundheit' }, { wert: 'gewerbe', titel: 'Halle / Gewerbe' }, { wert: 'handel', titel: 'Handel / Gastro / Hotel' }, { wert: 'sonder', titel: 'Sonderbau / Sonstiges' }, { wert: 'garage', titel: 'Garage / Tiefgarage' }] },
    { name: 'massnahme', titel: 'Maßnahme', art: 'auswahl', inListe: true, breite: 140, gruppe: 'Projekt', optionen: [{ wert: 'neubau', titel: 'Neubau' }, { wert: 'umbau', titel: 'Umbau / Sanierung' }, { wert: 'anbau', titel: 'Anbau / Aufstockung' }] },
    { name: 'jahr', titel: 'Fertigstellung (Jahr)', art: 'zahl', inListe: true, breite: 90, gruppe: 'Projekt' },
    { name: 'bgf', titel: 'Brutto-Grundfläche in m²', art: 'zahl', inListe: true, breite: 110, gruppe: 'Flächen' },
    { name: 'bri', titel: 'Brutto-Rauminhalt in m³', art: 'zahl', inListe: true, breite: 110, gruppe: 'Flächen' },
    { name: 'wohnflaeche', titel: 'Wohn-/Nutzfläche in m²', art: 'zahl', inListe: true, breite: 110, gruppe: 'Flächen' },
    { name: 'brutto', titel: 'Baukosten brutto in € (KG 300 + 400)', art: 'zahl', geld: true, inListe: true, breite: 140, gruppe: 'Kosten' },
    { name: 'nebenkosten', titel: 'davon Nebenkosten brutto in € (bleiben außen vor)', art: 'zahl', geld: true, gruppe: 'Kosten' },
    { name: 'ust', titel: 'Umsatzsteuer in % (zum Herausrechnen)', art: 'zahl', gruppe: 'Kosten' },
    { name: 'gewerke', titel: 'Summen je Gewerk (aus der Kostenliste)', art: 'langtext', gruppe: 'Kosten' },   // „Gewerk: Betrag brutto“ je Zeile
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'quelle', titel: 'Quelle (Datei)', art: 'text', gruppe: 'Herkunft' },
  ],
};

// Baustoffe für den Wärmeschutz (wie bisher die Baustoff-Datenbank der App Wärmeschutz): Bemessungswerte nach DIN 4108-4 und
// DIN EN ISO 10456 bzw. Herstellerangaben – λ, Rohdichte, μ, Wärmekapazität; Luftschichten nach DIN EN ISO 6946. Schichten der Aufbauten
// zeigen auf einen Baustoff, gerechnet wird in module/waermeschutz/physik.ts. Das Büro ergänzt eigene Baustoffe.
export const BAUSTOFF_KATEGORIEN = ['Dämmstoffe', 'Mauerwerk', 'Beton', 'Leichtbeton', 'Putze & Mörtel', 'Platten', 'Holz & Holzwerkstoffe', 'Folien & Bahnen',
  'Bodenbeläge & Estriche', 'Erdreich & Naturstein', 'Metalle & Glas', 'Luftschichten', 'Sonstiges'].map((k) => ({ wert: k, titel: k }));
export const baustoff: ObjektModell = {
  name: 'baustoff', titel: 'Baustoff', titelMehrzahl: 'Baustoffe', anzeigeFeld: 'name',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'name', titel: 'Baustoff', art: 'text', pflicht: true, inListe: true, breite: 300, gruppe: 'Baustoff' },
    { name: 'kategorie', titel: 'Kategorie', art: 'auswahl', inListe: true, breite: 170, gruppe: 'Baustoff', optionen: BAUSTOFF_KATEGORIEN },
    { name: 'hersteller', titel: 'Hersteller', art: 'text', inListe: true, breite: 150, gruppe: 'Baustoff' },
    { name: 'lambda', titel: 'λ in W/(m·K)', art: 'zahl', inListe: true, breite: 100, gruppe: 'Kennwerte' },
    { name: 'rho', titel: 'Rohdichte ρ in kg/m³', art: 'zahl', inListe: true, breite: 100, gruppe: 'Kennwerte' },
    { name: 'mu', titel: 'μ (feucht, Tauwasser)', art: 'zahl', inListe: true, breite: 90, gruppe: 'Kennwerte' },
    { name: 'mu2', titel: 'μ trocken (zweiter Wert)', art: 'zahl', gruppe: 'Kennwerte' },
    { name: 'c', titel: 'Wärmekapazität c in J/(kg·K)', art: 'zahl', gruppe: 'Kennwerte' },
    { name: 'sd', titel: 'sd-Wert fest in m (Folien, Bahnen)', art: 'zahl', gruppe: 'Kennwerte' },
    { name: 'luft', titel: 'Luftschicht (R nach DIN EN ISO 6946)', art: 'ja_nein', gruppe: 'Art' },
    { name: 'belueftet', titel: 'belüftet – außen davon zählt nicht', art: 'ja_nein', gruppe: 'Art' },
    { name: 'holz', titel: 'Holz (Holzfeuchte bei Tauwasser)', art: 'auswahl', gruppe: 'Art', optionen: [{ wert: '', titel: 'nein' }, { wert: 'vollholz', titel: 'Vollholz' }, { wert: 'werkstoff', titel: 'Holzwerkstoff' }] },
    { name: 'farbe', titel: 'Farbe in der Zeichnung', art: 'text', gruppe: 'Darstellung' },
    { name: 'quelle', titel: 'Quelle', art: 'text', gruppe: 'Herkunft' },
    { name: 'stand', titel: 'Stand', art: 'text', gruppe: 'Herkunft' },
    { name: 'url', titel: 'Datenblatt (Adresse)', art: 'text', gruppe: 'Herkunft' },
    { name: 'hinweis', titel: 'Hinweis', art: 'langtext', gruppe: 'Herkunft' },
    { name: 'kennung', titel: 'Kennung im Katalog', art: 'text', gruppe: 'Aus dem Katalog' },
  ],
};

// Baupreisindex des Statistischen Bundesamts: rechnet Kennwerte von ihrem Kostenstand auf heute hoch.
const reihe = (wert: string, titel: string) => ({ name: wert, titel, art: 'zahl' as const, inListe: true, breite: 130, gruppe: 'Index (2021 = 100)' });
export const baupreisindex: ObjektModell = {
  name: 'baupreisindex',
  titel: 'Baupreisindex',
  titelMehrzahl: 'Stände des Baupreisindex',
  anzeigeFeld: 'zeitraum',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'zeitraum', titel: 'Zeitraum', art: 'text', pflicht: true, inListe: true, breite: 200, gruppe: 'Zeitraum' },
    { name: 'jahr', titel: 'Jahr', art: 'zahl', gruppe: 'Zeitraum' },
    { name: 'quartal', titel: 'Quartal', art: 'text', gruppe: 'Zeitraum' },
    reihe('wohn', 'Wohngebäude'), reihe('buero', 'Bürogebäude'), reihe('gewerbe', 'Gewerbl. Betriebsgebäude'),
    { name: 'kennung', titel: 'Kennung im Katalog', art: 'text', gruppe: 'Aus dem Katalog' },
  ],
};

// Vorbemerkungen (wie bisher „Vorbemerkung aus den Katalogen“): kompakte Mustertexte – Allgemeine Vorbemerkungen, Baubeschreibung,
// Vertragsbedingungen und je Leistungsbereich die technischen Vorbemerkungen; im LV angehängt und dort ans Projekt angepasst
// (Angaben in [eckigen Klammern]). Eigene Texte des Bauportals; das Büro kann sie ändern und eigene anlegen.
export const vorbemerkung: ObjektModell = {
  name: 'vorbemerkung',
  titel: 'Vorbemerkung',
  titelMehrzahl: 'Vorbemerkungen',
  anzeigeFeld: 'titel',
  sortierFeld: 'reihe',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung'], loeschen: ['bueroleitung'] },
  felder: [
    { name: 'nummer', titel: 'Nr. / Kürzel', art: 'text', inListe: true, breite: 90, kartenBreite: 1, gruppe: 'Vorbemerkung' },
    { name: 'titel', titel: 'Titel', art: 'text', pflicht: true, inListe: true, breite: 380, gruppe: 'Vorbemerkung' },
    { name: 'text', titel: 'Text', art: 'langtext', gruppe: 'Vorbemerkung' },
    { name: 'reihe', titel: 'Reihenfolge', art: 'zahl', verborgen: true },
    { name: 'kennung', titel: 'Kennung im Katalog', art: 'text', gruppe: 'Aus dem Katalog' },
  ],
};

// Positionsdatenbank: Leistungspositionen mit Kurz- und Langtext, Einheit, Kostengruppe und Preisspanne – für Kostenschätzung und
// Ausschreibung. Gegliedert nach Sammlung → Leistungsbereich → Gruppe. Liegt nur am Server und wird seitenweise gesucht.
const preis = (name: string, titel: string) => ({ name, titel, art: 'zahl' as const, inListe: true, breite: 72, gruppe: 'Preis (netto, je Einheit)' });
export const position: Nachschlag = {
  name: 'position',
  titel: 'Position',
  titelMehrzahl: 'Positionen',
  anzeigeFeld: 'kurz',
  gliederung: ['sammlung', 'bereich', 'gruppe'],
  suche: ['code', 'kurz', 'grundtext', 'langtext', 'stichworte'],
  felder: [
    { name: 'sammlung', titel: 'Sammlung', art: 'text', gruppe: 'Gliederung' },
    { name: 'bereich', titel: 'Leistungsbereich', art: 'text', gruppe: 'Gliederung' },
    { name: 'gruppe', titel: 'Gruppe', art: 'text', gruppe: 'Gliederung' },
    { name: 'code', titel: 'Nr.', art: 'text', inListe: true, breite: 165, gruppe: 'Position' },
    { name: 'kurz', titel: 'Kurztext', art: 'text', inListe: true, breite: 460, gruppe: 'Position' },
    { name: 'einheit', titel: 'Einheit', art: 'text', gleichsetzen: MENGENEINHEITEN, inListe: true, breite: 64, gruppe: 'Position' },
    { name: 'kg', titel: 'KG', art: 'text', inListe: true, breite: 60, gruppe: 'Position' },
    { name: 'grundtext', titel: 'Grundtext', art: 'langtext', gruppe: 'Langtext' },
    { name: 'langtext', titel: 'Folgetext', art: 'langtext', gruppe: 'Langtext' },
    preis('ep_von', 'Tief'), preis('ep_mittel', 'Mittel'), preis('ep_bis', 'Hoch'),
    { name: 'genauigkeit', titel: 'Genauigkeit', art: 'auswahl', gruppe: 'Preis (netto, je Einheit)', optionen: [
      { wert: 'A', titel: 'A – Standard' }, { wert: 'B', titel: 'B – üblich' }, { wert: 'C', titel: 'C – stark abhängig' }] },
    { name: 'preisstand', titel: 'Preisstand', art: 'text', gruppe: 'Preis (netto, je Einheit)' },
    { name: 'stunden', titel: 'Zeitansatz (h je Einheit)', art: 'zahl', gruppe: 'Kalkulation' },
    { name: 'stoff', titel: 'Stoffkosten (€ je Einheit)', art: 'zahl', gruppe: 'Kalkulation' },
    { name: 'geraet', titel: 'Geräte und Fremdleistung (€ je Einheit)', art: 'zahl', gruppe: 'Kalkulation' },
    { name: 'gewerk', titel: 'Gewerk (Verrechnungslohn)', art: 'text', gruppe: 'Kalkulation' },
    { name: 'stichworte', titel: 'Stichworte', art: 'text', gruppe: 'Hinweise' },
    { name: 'hinweis', titel: 'Hinweis für die Planung', art: 'langtext', gruppe: 'Hinweise' },
  ],
};

// Eigene Positionen des Büros (wie bisher Katalog „eigen“): aus der Positionsdatenbank übernommen und angepasst, von Hand angelegt
// oder eingelesen (GAEB, LV). Gleiche Felder wie die Positionsdatenbank – so gehen sie überall gleich ins LV.
const preisE = (name: string, titel: string) => ({ name, titel, art: 'zahl' as const, inListe: true, breite: 72, kartenBreite: 2, gruppe: 'Preis (netto, je Einheit)' });
export const eigenePosition: ObjektModell = {
  name: 'eigene_position', titel: 'Eigene Position', titelMehrzahl: 'Eigene Positionen', anzeigeFeld: 'kurz', sortierFeld: 'code',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung', 'bauleitung'] },
  felder: [
    { name: 'bereich', titel: 'Leistungsbereich', art: 'text', vorschlagen: true, spalte: true, breite: 200, gruppe: 'Position' },
    { name: 'code', titel: 'Nr.', art: 'text', inListe: true, breite: 150, kartenBreite: 2, gruppe: 'Position' },
    { name: 'kurz', titel: 'Kurztext (fürs LV nach GAEB höchstens 70 Zeichen)', art: 'text', grenze: 70, pflicht: true, inListe: true, breite: 420, kartenBreite: 4, gruppe: 'Position' },
    { name: 'einheit', titel: 'Einheit', art: 'text', gleichsetzen: MENGENEINHEITEN, vorschlagen: true, inListe: true, breite: 64, kartenBreite: 2, gruppe: 'Position' },
    { name: 'kg', titel: 'KG', art: 'text', inListe: true, breite: 60, kartenBreite: 2, gruppe: 'Position' },
    { name: 'gewerk', titel: 'Gewerk', art: 'text', vorschlagen: true, spalte: true, kartenBreite: 2, gruppe: 'Position' },
    { name: 'grundtext', titel: 'Grundtext', art: 'langtext', gruppe: 'Langtext' },
    { name: 'langtext', titel: 'Folgetext', art: 'langtext', gruppe: 'Langtext' },
    preisE('ep_von', 'Tief'), preisE('ep_mittel', 'Mittel'), preisE('ep_bis', 'Hoch'),
    { name: 'preisstand', titel: 'Preisstand (JJJJ-MM)', art: 'text', spalte: true, kartenBreite: 2, gruppe: 'Preis (netto, je Einheit)' },
    { name: 'stichworte', titel: 'Stichworte', art: 'text', gruppe: 'Hinweise' },
    { name: 'hinweis', titel: 'Hinweis für die Planung', art: 'langtext', gruppe: 'Hinweise' },
    { name: 'herkunft', titel: 'übernommen aus', art: 'text', spalte: true, gruppe: 'Herkunft' },   // z. B. „Positionsdatenbank 012.02.004.01001“ oder „GAEB Rohbau.x83“
  ],
};

// Eigene Preise je Position (wie bisher „Eigene Preise“): von Hand notiert. Die Preise aus Vergaben (Auftrag, Median der Angebote)
// stehen nicht hier, sie rechnen sich aus den LVs (kataloge/erfahrung.ts) – Schlüssel ist die Nr. der Position.
export const erfahrungspreis: ObjektModell = {
  name: 'erfahrungspreis', titel: 'Eigener Preis', titelMehrzahl: 'Eigene Preise', anzeigeFeld: 'code', sortierFeld: 'datum',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung', 'mitarbeiter'] },
  felder: [
    { name: 'code', titel: 'Nr. der Position', art: 'text', pflicht: true, inListe: true, breite: 160, gruppe: 'Preis' },
    { name: 'ep', titel: 'EP netto in €', art: 'zahl', pflicht: true, inListe: true, breite: 100, kartenBreite: 2, gruppe: 'Preis' },
    { name: 'datum', titel: 'Datum', art: 'datum', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Preis' },
    { name: 'menge', titel: 'Menge', art: 'zahl', kartenBreite: 2, gruppe: 'Preis' },
    { name: 'firma', titel: 'Firma', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200, gruppe: 'Preis' },
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', inListe: true, breite: 200, gruppe: 'Preis' },
    { name: 'notiz', titel: 'Notiz', art: 'text', inListe: true, breite: 260, gruppe: 'Preis' },
  ],
};

// Eingelesene Kataloge (wie bisher „Import“): je Katalog ein Eintrag mit Herkunft, Lizenz und Preisstand; die Positionen liegen
// nur am Server (Nachschlag „importposition“) – eingelesen und gelöscht über /api/baudaten/import (server/importieren.ts).
export const importkatalog: ObjektModell = {
  name: 'importkatalog', titel: 'Eingelesener Katalog', titelMehrzahl: 'Eingelesene Kataloge', anzeigeFeld: 'name',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung'], loeschen: [] },   // löschen nur über „Katalog löschen …“ (mit den Positionen)
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, eindeutig: true, inListe: true, breite: 260, gruppe: 'Katalog' },
    { name: 'quelle', titel: 'eingelesen aus', art: 'text', inListe: true, breite: 220, gruppe: 'Katalog' },
    { name: 'anzahl', titel: 'Positionen', art: 'zahl', inListe: true, breite: 100, kartenBreite: 2, gruppe: 'Katalog' },
    { name: 'eingelesen', titel: 'eingelesen am', art: 'datum', inListe: true, breite: 110, kartenBreite: 2, gruppe: 'Katalog' },
    { name: 'preisstand', titel: 'Preisstand (JJJJ-MM)', art: 'text', inListe: true, breite: 120, kartenBreite: 2, gruppe: 'Katalog' },
    { name: 'lizenz', titel: 'Lizenz / Nutzungsbedingungen', art: 'langtext', gruppe: 'Katalog' },
  ],
};
export const importposition: Nachschlag = {
  name: 'importposition', titel: 'Position', titelMehrzahl: 'Positionen', anzeigeFeld: 'kurz',
  gliederung: ['katalog', 'bereich', 'gruppe'], suche: ['code', 'kurz', 'langtext'],
  felder: [
    { name: 'katalog', titel: 'Katalog', art: 'text', gruppe: 'Gliederung' },
    { name: 'bereich', titel: 'Leistungsbereich', art: 'text', gruppe: 'Gliederung' },
    { name: 'gruppe', titel: 'Gruppe', art: 'text', gruppe: 'Gliederung' },
    { name: 'code', titel: 'Nr.', art: 'text', inListe: true, breite: 150, gruppe: 'Position' },
    { name: 'kurz', titel: 'Kurztext', art: 'text', inListe: true, breite: 460, gruppe: 'Position' },
    { name: 'einheit', titel: 'Einheit', art: 'text', gleichsetzen: MENGENEINHEITEN, inListe: true, breite: 64, gruppe: 'Position' },
    { name: 'kg', titel: 'KG', art: 'text', inListe: true, breite: 60, gruppe: 'Position' },
    { name: 'langtext', titel: 'Langtext', art: 'langtext', gruppe: 'Langtext' },
    preis('ep_von', 'Tief'), preis('ep_mittel', 'Mittel'), preis('ep_bis', 'Hoch'),
    { name: 'preisstand', titel: 'Preisstand', art: 'text', gruppe: 'Preis (netto, je Einheit)' },
    { name: 'kennung', titel: 'Kennung (Katalog:Nr.)', art: 'text', verborgen: true },   // geht als Nr. ins LV – Nummern verschiedener Kataloge bleiben getrennt
  ],
};

// Alle Kataloge in einer Liste (wie bisher die Kataloge): Positionsdatenbank, eingelesene Kataloge und die eigenen Positionen des Büros –
// gegliedert nach Katalog, Leistungsbereich, Gruppe. Felder wie die Positionsdatenbank, so geht jede Position gleich ins LV.
export const katalogposition: Nachschlag = {
  name: 'katalogposition', titel: 'Position', titelMehrzahl: 'Positionen', anzeigeFeld: 'kurz',
  gliederung: ['katalog', 'bereich', 'gruppe'], suche: ['code', 'kurz', 'grundtext', 'langtext', 'stichworte'],
  verbund: { kataloge: ['position', 'importposition'], objekt: { name: 'eigene_position', titel: 'Eigene Positionen des Büros', bereich: 'bereich' }, namen: { Positionen: 'Positionsdatenbank' } },
  // wie bisher: ★ Favoriten (zuerst in der Liste) und Neubau/Altbau aus den Stichworten (Altbau oder Denkmal)
  favoriten: 'baudaten_favorit', neubauAltbau: 'stichworte',
  // in der Liste die drei Preise Tief · Mittel · Hoch (08.12.2026 – vorher nur der mittlere, die anderen über die Spaltenwahl)
  felder: [{ name: 'favorit', titel: '★', art: 'ja_nein', inListe: true, breite: 44, gruppe: 'Gliederung' },   // Favorit des Büros – steht in der Liste zuerst
    { name: 'bau', titel: 'Neubau/Altbau', art: 'auswahl', gruppe: 'Gliederung', optionen: [{ wert: 'Neubau', titel: 'Neubau' }, { wert: 'Altbau', titel: 'Altbau / Denkmal' }, { wert: 'Neubau und Altbau', titel: 'Neubau und Altbau' }] },
    { name: 'katalog', titel: 'Katalog', art: 'text', gruppe: 'Gliederung' }, ...positionsSpalten(position.felder.filter((f) => f.name !== 'sammlung'))],
};
/** Spalten der Liste: Bezeichnung · Code · EH · KG · Tief · Mittel · Hoch (die Preise heute) – die Bezeichnung vorn, kurze Köpfe. */
function positionsSpalten(felder: Feld[]): Feld[] {
  const KOPF: Record<string, string> = { kurz: 'Bezeichnung', code: 'Code', einheit: 'EH' };
  const vorn = ['kurz', 'code', 'einheit', 'kg', 'ep_von', 'ep_mittel', 'ep_bis'];
  const mit = felder.map((f) => (KOPF[f.name] ? { ...f, kurz: KOPF[f.name] } : /^ep_/.test(f.name) ? { ...f, breite: 112 } : f));
  return [...vorn.map((n) => mit.find((f) => f.name === n)!).filter(Boolean), ...mit.filter((f) => !vorn.includes(f.name))];
}

// Bauteil-Baukasten: Vorlagen je Kostengruppe (3. Ebene) mit Schichten zur Auswahl. Jede Option hängt mit einem Mengenfaktor an
// Positionen der Positionsdatenbank (Menge der Position je Einheit des Bauteils) – der Preis eines Aufbaus ist Σ Faktor × Einheitspreis.
// Im Gebäudemodell wird aus einer Vorlage ein Aufbau; „aufbau“ hält Schichten und Optionen maschinenlesbar.
export const bauteilvorlage: Nachschlag = {
  name: 'bauteilvorlage',
  titel: 'Bauteilvorlage',
  titelMehrzahl: 'Bauteilvorlagen',
  anzeigeFeld: 'name',
  gliederung: ['bereich', 'gruppe'],
  suche: ['code', 'name', 'lang', 'optionen'],
  felder: [
    { name: 'bereich', titel: 'Kostengruppe (2. Ebene)', art: 'text', gruppe: 'Gliederung' },
    { name: 'gruppe', titel: 'Kostengruppe (3. Ebene)', art: 'text', gruppe: 'Gliederung' },
    { name: 'code', titel: 'Nr.', art: 'text', inListe: true, breite: 80, gruppe: 'Bauteil' },
    { name: 'name', titel: 'Bezeichnung', art: 'text', inListe: true, breite: 420, gruppe: 'Bauteil' },
    { name: 'einheit', titel: 'Einheit', art: 'text', gleichsetzen: MENGENEINHEITEN, inListe: true, breite: 64, gruppe: 'Bauteil' },
    { name: 'kg', titel: 'KG', art: 'text', inListe: true, breite: 60, gruppe: 'Bauteil' },
    { name: 'lang', titel: 'Beschreibung', art: 'langtext', gruppe: 'Bauteil' },
    { name: 'bezug', titel: 'Menge', art: 'text', gruppe: 'Bauteil' },
    { name: 'optionen', titel: 'Schichten zur Auswahl (• üblich)', art: 'langtext', gruppe: 'Aufbau' },
    { name: 'tags', titel: 'Stichworte', art: 'text', gruppe: 'Hinweise' },
    { name: 'aufbau', titel: 'Aufbau (Daten)', art: 'langtext', verborgen: true },
  ],
};

// Bestandsaufbauten nach Baualter: je Bauart eines Bauteils die Schichten, wie sie in den Baualtersklassen üblich waren – Baustoff, Dicke,
// Bauzeit und der amtliche Pauschalwert zum Vergleich. Daraus nimmt das Gebäudewissen den Bestand eines Hauses, solange niemand nachgesehen
// hat: als Varianten, nicht als eine Annahme. Gleiches Format wie der Bauteil-Baukasten („aufbau“ hält Schichten und Optionen maschinenlesbar).
export const bestandsaufbau: Nachschlag = {
  name: 'bestandsaufbau',
  titel: 'Bestandsaufbau',
  titelMehrzahl: 'Bestandsaufbauten',
  anzeigeFeld: 'name',
  gliederung: ['bauteil'],
  suche: ['code', 'name', 'lang', 'optionen'],
  felder: [
    { name: 'bauteil', titel: 'Bauteil', art: 'text', gruppe: 'Gliederung' },
    { name: 'code', titel: 'Nr.', art: 'text', inListe: true, breite: 70, gruppe: 'Bestandsaufbau' },
    { name: 'name', titel: 'Bauart', art: 'text', inListe: true, breite: 420, gruppe: 'Bestandsaufbau' },
    { name: 'bauart', titel: 'Bauart (Schlüssel)', art: 'text', gruppe: 'Bestandsaufbau' },
    { name: 'lang', titel: 'Beschreibung', art: 'langtext', gruppe: 'Bestandsaufbau' },
    { name: 'optionen', titel: 'Schichten von außen nach innen (• immer, ◦ je nach Bauzeit)', art: 'langtext', gruppe: 'Aufbau' },
    { name: 'quelle', titel: 'Quelle', art: 'langtext', inListe: true, breite: 380, gruppe: 'Herkunft' },
    { name: 'aufbau', titel: 'Aufbau (Daten)', art: 'langtext', verborgen: true },
  ],
};

// Baualtersklassen: wie oft es eine Bauart, eine Dämmung, eine Heizung im Wohngebäudebestand gibt – nach Baujahr, Landesteil und Hausart. Jede Zahl mit
// Quelle, Fundstelle, Stand und Fehlerangabe (Plan-Dokument, Punkt 13). Daraus nimmt das Gebäudewissen seine Annahmen, solange niemand nachgesehen hat.
export const haeufigkeit: Nachschlag = {
  name: 'haeufigkeit',
  titel: 'Häufigkeit',
  titelMehrzahl: 'Häufigkeiten',
  anzeigeFeld: 'name',
  gliederung: ['gruppe', 'name'],
  suche: ['name', 'wert_titel', 'gilt', 'fundstelle'],
  felder: [
    { name: 'gruppe', titel: 'Bereich', art: 'text', gruppe: 'Gliederung' },
    { name: 'code', titel: 'Schlüssel', art: 'text', verborgen: true },
    { name: 'name', titel: 'Merkmal', art: 'text', inListe: true, breite: 280, gruppe: 'Häufigkeit' },
    { name: 'wert_titel', titel: 'Wert', art: 'text', inListe: true, breite: 260, gruppe: 'Häufigkeit' },
    { name: 'gilt', titel: 'Gilt für', art: 'text', inListe: true, breite: 230, gruppe: 'Häufigkeit' },
    { name: 'anteil', titel: 'Anteil in %', art: 'zahl', inListe: true, breite: 90, gruppe: 'Häufigkeit' },
    { name: 'fehler', titel: 'Fehler ±', art: 'zahl', inListe: true, breite: 80, gruppe: 'Häufigkeit' },
    { name: 'fundstelle', titel: 'Fundstelle', art: 'text', inListe: true, breite: 150, gruppe: 'Herkunft' },
    { name: 'quelle', titel: 'Quelle', art: 'text', gruppe: 'Herkunft' },
    { name: 'stand', titel: 'Stand', art: 'text', gruppe: 'Herkunft' },
    { name: 'stufe', titel: 'Belegstufe', art: 'text', gruppe: 'Herkunft' },
    { name: 'hinweis', titel: 'Hinweis', art: 'langtext', gruppe: 'Herkunft' },
    ...['merkmal', 'wert', 'landesteil', 'hausart'].map((name) => ({ name, titel: name, art: 'text' as const, verborgen: true })),
    ...['jahr_von', 'jahr_bis'].map((name) => ({ name, titel: name, art: 'zahl' as const, verborgen: true })),
  ],
};

// Streuung der Angebotspreise: wie weit Angebote um das mittlere Angebot liegen – für ein ganzes Gewerk, für einzelne Positionen nach ihrer Größe, und
// wo das günstigste liegt (Plan-Dokument, Punkt 13). Daraus wird die Spanne der Kosten im Gebäudewissen.
/** Zensus 2022 im Gitter von 1 km (kern/zensus.ts): je Zelle, wie viele beheizte Wohngebäude welchen Baujahrs und welcher Art womit heizen. Liegt nur am Server;
 *  ein Projekt bekommt den Auszug seiner Zelle (server/zensus.ts). */
export const zensus: Nachschlag = {
  name: 'zensus', titel: 'Gitterzelle', titelMehrzahl: 'Gitterzellen des Zensus 2022', anzeigeFeld: 'code', gliederung: [], suche: ['code'],
  felder: [
    { name: 'code', titel: 'Gitterzelle (Nord- und Ostwert in km, EPSG:3035)', art: 'text', inListe: true, breite: 260, gruppe: 'Zelle' },
    { name: 'n', titel: 'Beheizte Gebäude mit Wohnraum', art: 'zahl', inListe: true, breite: 200, gruppe: 'Zelle' },
    { name: 'z', titel: 'Zählungen', art: 'langtext', verborgen: true },
  ],
};
export const preisstreuung: Nachschlag = {
  name: 'preisstreuung', titel: 'Wert', titelMehrzahl: 'Werte zur Preisstreuung', anzeigeFeld: 'name', gliederung: ['name'], suche: ['name', 'wert_titel', 'gilt'],
  felder: [
    { name: 'code', titel: 'Schlüssel', art: 'text', verborgen: true },
    { name: 'name', titel: 'Wovon', art: 'text', inListe: true, breite: 250, gruppe: 'Streuung' },
    { name: 'gilt', titel: 'Gilt für', art: 'text', inListe: true, breite: 230, gruppe: 'Streuung' },
    { name: 'wert_titel', titel: 'Gegen das mittlere Angebot', art: 'text', inListe: true, breite: 330, gruppe: 'Streuung' },
    { name: 'anteil', titel: 'Anteil in %', art: 'zahl', inListe: true, breite: 90, gruppe: 'Streuung' },
    { name: 'umfang', titel: 'Gemessen an', art: 'text', inListe: true, breite: 230, gruppe: 'Herkunft' },
    { name: 'quelle', titel: 'Quelle', art: 'text', gruppe: 'Herkunft' }, { name: 'stand', titel: 'Stand', art: 'text', gruppe: 'Herkunft' }, { name: 'hinweis', titel: 'Hinweis', art: 'langtext', gruppe: 'Herkunft' },
    { name: 'art', titel: 'Art', art: 'text', verborgen: true }, ...['faktor', 'von', 'bis', 'betrag_ab', 'betrag_bis'].map((name) => ({ name, titel: name, art: 'zahl' as const, verborgen: true })),
  ],
};

/** Vergleichswerte aus veröffentlichten Untersuchungen (31.12.2026): Sie stehen neben dem Ergebnis des Assistenten und rechnen nirgends mit. */
export const vergleichswert: Nachschlag = {
  name: 'vergleichswert', titel: 'Vergleichswert', titelMehrzahl: 'Vergleichswerte aus Studien', anzeigeFeld: 'name', gliederung: ['gruppe'], suche: ['name', 'wert_titel', 'gilt', 'quelle'],
  felder: [
    { name: 'gruppe', titel: 'Bereich', art: 'text', gruppe: 'Gliederung' }, { name: 'code', titel: 'Schlüssel', art: 'text', verborgen: true },
    { name: 'name', titel: 'Wovon', art: 'text', inListe: true, breite: 270, gruppe: 'Vergleichswert' },
    { name: 'wert_titel', titel: 'Wert', art: 'text', inListe: true, breite: 280, gruppe: 'Vergleichswert' },
    { name: 'gilt', titel: 'Gilt für', art: 'text', inListe: true, breite: 300, gruppe: 'Vergleichswert' },
    { name: 'quelle', titel: 'Quelle', art: 'text', inListe: true, breite: 300, gruppe: 'Herkunft' }, { name: 'fundstelle', titel: 'Fundstelle', art: 'text', gruppe: 'Herkunft' }, { name: 'link', titel: 'Link', art: 'text', gruppe: 'Herkunft' },
    { name: 'stand', titel: 'Stand', art: 'text', gruppe: 'Herkunft' }, { name: 'hinweis', titel: 'Hinweis', art: 'langtext', gruppe: 'Herkunft' },
    ...['art', 'wert'].map((name) => ({ name, titel: name, art: 'text' as const, verborgen: true })), ...['fest', 'je_cm', 'anteil', 'von', 'bis'].map((name) => ({ name, titel: name, art: 'zahl' as const, verborgen: true })),
  ],
};

const KENNWERT_HILFE = `Gebäudekennwerte sind Kosten je m² Brutto-Grundfläche (BGF) für eine Gebäudeart. Sie sind die Grundlage der Kostenschätzung in frühen Leistungsphasen: BGF × Kennwert ergibt die Kosten der Kostengruppen 300 und 400 (Bauwerk), hier einschließlich Baunebenkosten und Umsatzsteuer.

Der erste Stand sind die Normalherstellungskosten 2010 (NHK 2010) aus der Wertermittlung (ImmoWertV, Anlage 4). Sie sind öffentlich, decken fast alle Gebäudearten ab und unterscheiden fünf Standardstufen: Stufe 1 und 2 einfach (Ein- und Zweifamilienhäuser, älterer Standard), Stufe 3 mittel (heutiger Normalfall), Stufe 4 gehoben, Stufe 5 stark gehoben. Für andere Gebäudearten als Ein- und Zweifamilienhäuser gibt es nur die Stufen 3 bis 5.

Hochrechnen auf heute: Kennwert × (Baupreisindex heute ÷ Baupreisindex im Jahr des Kostenstands). Für die NHK 2010 ist das der Jahresdurchschnitt 2010 (Wohngebäude 70,8 auf der Basis 2021 = 100). Welche Indexreihe gilt, steht bei jedem Kennwert (Wohn-, Büro- oder gewerbliche Betriebsgebäude). Beispiel: freistehendes Einfamilienhaus, Keller, Erdgeschoss, ausgebautes Dach, Stufe 3: 835 €/m² × 141,7 ÷ 70,8 ≈ 1.671 €/m² BGF (Stand 3. Quartal 2026).

Korrekturen: Zweifamilienhäuser kosten etwa 5 % mehr als das entsprechende Einfamilienhaus. Bei Mehrfamilienhäusern ändern Wohnungsgröße (35 m²: × 1,10 · 50 m²: × 1,00 · 135 m²: × 0,85) und Grundriss (Einspänner × 1,05 · Zweispänner × 1,00 · Dreispänner × 0,97 · Vierspänner × 0,95) den Wert. Regionale Unterschiede sind in den NHK nicht enthalten.

Grenzen: Die NHK sind Durchschnittswerte für die Wertermittlung, keine Ausschreibungspreise. Für die Kostenschätzung gelten sie als Spanne: Stufe 3 bis 4 umfasst die meisten heutigen Neubauten. Später kommen die eigenen abgerechneten Projekte des Büros als Vergleichswerte hinzu – mit Streuung, sodass sich zeigt, wie sicher ein Wert ist.

Werte, die das Büro ändert, bleiben bei einer Aktualisierung des Katalogs erhalten. Eigene Kennwerte lassen sich mit „Neu“ anlegen.`;

// Korb (wie bisher): je Person gesammelte Positionen aus den Katalogen – in der Ausschreibung unter Kopierquelle „Katalog-Korb“.
// Die Position steht als Abzug darin (werte: alle Felder als JSON), so lässt sie sich überall ohne Nachfrage beim Server zeigen und übernehmen.
/** Favoriten der Kataloge (wie bisher ★ an der Position, fürs ganze Büro): eine Zeile je Eintrag eines Nachschlagekatalogs –
 *  der Katalog selbst bleibt unverändert (er kommt über die Updates). In der Liste zuerst, links „★ Favoriten“. */
export const baudatenFavorit: ObjektModell = {
  name: 'baudaten_favorit', titel: 'Favorit', titelMehrzahl: 'Favoriten', anzeigeFeld: 'schluessel',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST },
  felder: [
    { name: 'nachschlag', titel: 'Katalog', art: 'text', pflicht: true, verborgen: true },
    { name: 'schluessel', titel: 'Eintrag', art: 'text', pflicht: true, verborgen: true },
  ],
};

export const korbPosition: ObjektModell = {
  name: 'korb_position', titel: 'Position im Korb', titelMehrzahl: 'Korb', anzeigeFeld: 'kurz', sortierFeld: 'reihe', eigenFeld: 'benutzer',
  rechte: { lesen: OHNE_GAST, schreiben: OHNE_GAST, loeschen: OHNE_GAST },
  felder: [
    { name: 'benutzer', titel: 'Für', art: 'verweis', ziel: 'benutzer', pflicht: true, verborgen: true },
    { name: 'quelle', titel: 'Katalog', art: 'text', verborgen: true },        // position · importposition · eigene_position
    { name: 'schluessel', titel: 'Kennung im Katalog', art: 'text', verborgen: true },
    { name: 'code', titel: 'Nr.', art: 'text', inListe: true },
    { name: 'kurz', titel: 'Kurztext', art: 'text', inListe: true },
    { name: 'einheit', titel: 'Einheit', art: 'text', gleichsetzen: MENGENEINHEITEN, inListe: true },
    { name: 'werte', titel: 'Position', art: 'langtext', verborgen: true },
    { name: 'reihe', titel: 'Reihe', art: 'zahl', verborgen: true },
  ],
};

export const kataloge: Beipackzettel = {
  id: 'kataloge',
  zeichen: 'baudaten',
  farbe: '#5c6bc0',
  name: 'Kataloge',
  version: '0.1.0',
  beschreibung: 'Gewerke nach VOB/C, Kostengruppen nach DIN 276, Gebäudekennwerte mit Baupreisindex und später die Positionsdatenbank – Nachschlagelisten für alle Apps, auf Knopfdruck aktualisierbar.',
  braucht: [],
  objekte: [gewerk, kostengruppe, gebaeudekennwert, vergleichsprojekt, baupreisindex, baustoff, vorbemerkung, eigenePosition, erfahrungspreis, importkatalog, korbPosition, baudatenFavorit],
  nachschlagen: [position, bauteilvorlage, importposition, katalogposition, bestandsaufbau, haeufigkeit, preisstreuung, vergleichswert, zensus],
  ansichten: [
    { id: 'positionen', titel: 'Positionen', abschnitt: 'Kataloge', zeichen: 'liste', nachschlag: 'katalogposition', hilfe: 'Alle Kataloge in einer Liste wie bisher: die Positionsdatenbank des Bauportals, eingelesene Kataloge (GAEB, sirAdos, LV) und die eigenen Positionen des Büros – mit Kurz- und Langtext, Einheit, Kostengruppe und Preisspanne (netto, auf heute umgerechnet). Links nach Katalog, Leistungsbereich und Gruppe; oben suchen, in der Filterzeile der Tabelle filtern (Enter macht den Filter fest, links lässt er sich mit UND, ODER, NICHT verknüpfen). Mit „＋ In den Korb“ gesammelt, steht eine Position in der Ausschreibung unter Kopierquelle „Katalog-Korb“.' },
    { id: 'eigene', titel: 'Eigene Positionen', abschnitt: 'Kataloge', zeichen: 'liste', objekt: 'eigene_position', baum: ['bereich'], hilfe: 'Positionen des Büros: aus der Positionsdatenbank übernommen („In eigene Positionen übernehmen“ in der Karte einer Position) und angepasst, von Hand angelegt oder aus GAEB-Dateien und LVs eingelesen. Im LV über die Kopierquelle „Eigene Positionen“. Rechts in der Karte die eigenen Preise: Aufträge und der Median der Angebote aus den Vergaben (letzte 5 Jahre) und von Hand notierte.' },
    { id: 'preise', titel: 'Eigene Preise', abschnitt: 'Kataloge', zeichen: 'liste', objekt: 'erfahrungspreis', hilfe: 'Von Hand notierte Preise je Position (Nr.). Die Preise aus den Vergaben rechnen sich selbst aus den beauftragten Angeboten und stehen in der Karte der Position.' },
    { id: 'vorbemerkungen', titel: 'Vorbemerkungen', abschnitt: 'Werkzeuge', zeichen: 'bericht', objekt: 'vorbemerkung',
      hilfe: 'Kompakte Mustertexte für Leistungsverzeichnisse: Allgemeine Vorbemerkungen, Baubeschreibung, Vertragsbedingungen und je Leistungsbereich die technischen Vorbemerkungen. Im LV unter „Vorbemerkungen“ mit „aus den Katalogen einfügen“ angehängt und dort ans Projekt angepasst (Angaben in [eckigen Klammern]). Was das Büro ändert, bleibt bei einer Aktualisierung des Katalogs erhalten.' },
    { id: 'baupreisindex', titel: 'Baupreisindex', abschnitt: 'Werkzeuge', zeichen: 'baudaten', objekt: 'baupreisindex', hilfe: 'Baupreisindex des Statistischen Bundesamts für den Neubau (einschließlich Umsatzsteuer), Basis 2021 = 100. Damit rechnet das Bauportal Kennwerte von ihrem Kostenstand auf heute hoch: Kennwert × Index heute ÷ Index im Jahr des Kostenstands. Neue Quartalswerte kommen über den Katalog-Kanal; ein Büro kann sie auch selbst eintragen.' },
    { id: 'importe', titel: 'Import', abschnitt: 'Werkzeuge', zeichen: 'liste', objekt: 'importkatalog', hilfe: 'Welche Kataloge eingelesen sind – mit Herkunft, Preisstand und Lizenz. „Katalog einlesen …“ oben liest eine GAEB-Datei, eine sirAdos-Datei (*.ava) oder ein LV ein; mit demselben Namen ersetzt es den Katalog.' },
    { id: 'gewerke', titel: 'Gewerke', abschnitt: 'Kataloge', zeichen: 'katalog', objekt: 'gewerk', baum: ['bereich'] },
    { id: 'kostengruppen', titel: 'Kostengruppen', abschnitt: 'Kataloge', zeichen: 'kataloge', objekt: 'kostengruppe', baum: ['hauptgruppe'] },
    { id: 'baustoffe', titel: 'Baustoffe', abschnitt: 'Kataloge', zeichen: 'kataloge', objekt: 'baustoff', baum: ['kategorie'],
      hilfe: 'Baustoffe für den Wärmeschutz (wie bisher): λ, Rohdichte, μ und Wärmekapazität nach DIN 4108-4, DIN EN ISO 10456 oder Herstellerangabe, Luftschichten nach DIN EN ISO 6946. Die Schichten der Aufbauten (Gebäudemodell) zeigen auf einen Baustoff; λ oder μ von Hand an der Schicht gehen vor. Eigene Baustoffe mit ＋ anlegen.' },
    { id: 'kennwerte', titel: 'Gebäudekennwerte', abschnitt: 'Kataloge', zeichen: 'baudaten', objekt: 'gebaeudekennwert', baum: ['hauptgruppe'], hilfe: KENNWERT_HILFE },
    { id: 'vergleichsprojekte', titel: 'Eigene Projekte', abschnitt: 'Kataloge', zeichen: 'baudaten', objekt: 'vergleichsprojekt', baum: ['art'],
      hilfe: 'Abgerechnete Projekte des Büros als Kennwerte: Baukosten brutto, Flächen und Jahr – daraus €/m² BGF, auf heute indexiert, als Gegenprobe in den Baukosten (Kennwerte → Eigene Projekte). „Kostenliste einlesen …“ liest die Summen je Firma/Gewerk aus der Excel-Kostenliste; Flächen und Jahr trägst du dazu ein. Projekte im Bauportal zählen von selbst über ihre gültige Kostenermittlung.' },
    { id: 'bauteile', titel: 'Bauteil-Baukasten', abschnitt: 'Kataloge', zeichen: 'bausteine', nachschlag: 'bauteilvorlage', hilfe: 'Bauteilvorlagen nach DIN 276 wie im bisherigen Bauportal: je Vorlage Schichten mit Optionen, jede Option mit Mengenfaktor an Positionen der Positionsdatenbank. Im Gebäudemodell wird daraus mit „Aus dem Baukasten …“ ein Aufbau – Preis, Kosten und LV-Positionen rechnen sich dann aus den Positionen. Die Vorlagen kommen über den Katalog-Kanal (Verwaltung → Updates).' },
    { id: 'bestand', titel: 'Bestandsaufbauten', abschnitt: 'Kataloge', zeichen: 'bausteine', nachschlag: 'bestandsaufbau', hilfe: 'Wie Bauteile in den Baualtersklassen üblicherweise gebaut wurden: je Bauart die Schichten von außen nach innen mit Baustoff, Dicke und der Bauzeit, in der sie üblich waren – dazu der amtliche Pauschalwert des U-Werts zum Vergleich (Bekanntmachung zur Datenaufnahme im Wohngebäudebestand). Das Gebäudewissen nimmt daraus den Bestand eines Hauses, solange niemand nachgesehen hat: alle Varianten der Bauzeit nebeneinander, gleich wahrscheinlich – das Baujahr macht eine Bauweise wahrscheinlich, es beweist sie nicht. Der Katalog kommt über den Katalog-Kanal (Verwaltung → Updates).' },
    { id: 'haeufigkeiten', titel: 'Baualtersklassen', abschnitt: 'Kataloge', zeichen: 'bausteine', nachschlag: 'haeufigkeit', hilfe: 'Wie oft es im Gebäudebestand eine Bauart, eine nachträgliche Dämmung und ihre Dicke, eine Verglasung oder eine Heizung gibt – nach Baujahr, Landesteil und Hausart. Gezählt sind Wohngebäude; ob Nichtwohngebäude nachträglich gedämmt sind, sagt eine eigene Erhebung. Jede Zahl mit Fundstelle, Stand und Fehlerangabe (Standardfehler des Berichts: In rund zwei von drei Fällen liegt der wahre Wert in diesem Bereich). Daraus nimmt das Gebäudemodell seine Annahmen, solange niemand nachgesehen hat: Die Häufigkeit sagt, was wahrscheinlich ist, sie beweist nichts. Der Katalog kommt über den Katalog-Kanal (Verwaltung → Updates).' },
    { id: 'preisstreuung', titel: 'Streuung der Angebotspreise', abschnitt: 'Kataloge', zeichen: 'liste', nachschlag: 'preisstreuung', hilfe: 'Wie weit Angebote um das mittlere Angebot streuen – gemessen an den Angeboten eigener Projekte: für die Summe eines Gewerks, für einzelne Positionen nach ihrer Größe, und wo das günstigste Angebot liegt. Im Gebäudemodell wird daraus die Spanne der Kosten. Es sind Angebots-, keine Abrechnungspreise; ob der Katalogpreis selbst in der Mitte liegt, ist damit nicht gesagt.' },
    { id: 'vergleichswerte', titel: 'Vergleichswerte aus Studien', abschnitt: 'Kataloge', zeichen: 'liste', nachschlag: 'vergleichswert', hilfe: 'Was veröffentlichte Untersuchungen gemessen haben: Kosten einer Dämmung je m² Bauteil, wie weit Vorgänge von ihrer geplanten Dauer abweichen, wie oft Asbest gefunden wurde. Jeder Wert mit Fundstelle, Stand und Grenzen. Der Assistent im Gebäudemodell zeigt sie neben seinem Ergebnis, damit zu sehen ist, ob es in dieser Größenordnung liegt – gerechnet wird damit nichts.' }],
  kataloge: [{ id: 'gewerke', titel: 'Gewerke nach VOB/C', objekt: 'gewerk' }, { id: 'kostengruppen', titel: 'Kostengruppen nach DIN 276', objekt: 'kostengruppe' }, { id: 'gebaeudekennwerte', titel: 'Gebäudekennwerte (NHK 2010)', objekt: 'gebaeudekennwert' }, { id: 'baustoffe', titel: 'Baustoffe (Wärmeschutz)', objekt: 'baustoff' }, { id: 'baupreisindex', titel: 'Baupreisindex', objekt: 'baupreisindex' }, { id: 'vorbemerkungen', titel: 'Vorbemerkungen (Muster)', objekt: 'vorbemerkung' }, { id: 'positionen', titel: 'Positionsdatenbank', nachschlag: 'position' }, { id: 'bauteilvorlagen', titel: 'Bauteil-Baukasten', nachschlag: 'bauteilvorlage' },
    { id: 'bestandsaufbauten', titel: 'Bestandsaufbauten nach Baualter', nachschlag: 'bestandsaufbau' }, { id: 'baualtersklassen', titel: 'Baualtersklassen (Häufigkeiten im Bestand)', nachschlag: 'haeufigkeit' }, { id: 'preisstreuung', titel: 'Streuung der Angebotspreise', nachschlag: 'preisstreuung' }, { id: 'vergleichswerte', titel: 'Vergleichswerte aus Studien', nachschlag: 'vergleichswert' }, { id: 'zensus', titel: 'Zensus 2022 (Gebäude nach Baujahr, Typ und Energieträger)', nachschlag: 'zensus' }],
};
