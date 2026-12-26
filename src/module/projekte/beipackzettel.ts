// Modul Projekte: Projekte, ihre Mitglieder (wer sieht was), Beteiligte aus den Adressen und die Versionen aller Module.
import type { Beipackzettel } from '../../kern/modul';
import type { ObjektModell } from '../../kern/modell';
import { ALLE, OHNE_GAST } from '../../kern/rechte';

const auswahl = (...t: string[]) => [{ wert: '', titel: '–' }, ...t.map((x) => ({ wert: x, titel: x }))];
export const MASSNAHMEN = auswahl('Neubau', 'Umbau', 'Erweiterung', 'Sanierung / Modernisierung', 'Instandsetzung', 'Abbruch', 'Außenanlagen');
export const NUTZUNGEN = auswahl('Wohnen', 'Büro / Verwaltung', 'Gewerbe', 'Einzelhandel', 'Gastronomie', 'Hotel / Beherbergung', 'Schule / Kita', 'Pflege / betreutes Wohnen',
  'Praxis / Gesundheit', 'Lager / Logistik', 'Produktion / Werkstatt', 'Sport / Freizeit', 'Kultur / Versammlung', 'Landwirtschaft / Tierhaltung');
export const GEBIETE = auswahl('Wohngebiet (WA)', 'reines Wohngebiet (WR)', 'Mischgebiet (MI)', 'urbanes Gebiet (MU)', 'Gewerbegebiet (GE)', 'Industriegebiet (GI)', 'Sondergebiet (SO)', 'Außenbereich');

export const projekt: ObjektModell = {
  name: 'projekt',
  titel: 'Projekt',
  titelMehrzahl: 'Projekte',
  anzeigeFeld: 'name',
  projektFeld: 'id',
  // Anlegen können nur Rollen, die alle Projekte sehen. Ändern: wer schreiben darf UND Mitglied ist.
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung'] },
  eingeklappt: ['Beteiligte', 'Grundstück', 'Bauantrag', 'Termine', 'Ablage'],
  felder: [
    { name: 'name', titel: 'Projektname', art: 'text', pflicht: true, inListe: true, breite: 280, gruppe: 'Projekt' },
    { name: 'nummer', titel: 'Projektnummer', art: 'text', inListe: true, breite: 130, kartenBreite: 2, gruppe: 'Projekt' },
    { name: 'status', titel: 'Status', art: 'auswahl', inListe: true, breite: 120, kartenBreite: 4, gruppe: 'Projekt', optionen: [
      { wert: 'aktiv', titel: 'Aktiv' },
      { wert: 'ruht', titel: 'Ruht' },
      { wert: 'archiviert', titel: 'Archiviert' },
    ] },
    { name: 'beschreibung', titel: 'Projektbeschreibung (kurz: was wird gebaut – z. B. auf dem LV-Deckblatt)', art: 'langtext', gruppe: 'Projekt' },
    { name: 'massnahme', spalte: true, titel: 'Art der Maßnahme', art: 'auswahl', optionen: MASSNAHMEN, kartenBreite: 3, gruppe: 'Projekt' },
    { name: 'nutzung', spalte: true, titel: 'Nutzung', art: 'auswahl', optionen: NUTZUNGEN, eigeneWerte: true, kartenBreite: 3, gruppe: 'Projekt' },
    { name: 'kostenrahmen', titel: 'Kostenrahmen brutto in €', art: 'zahl', kartenBreite: 3, gruppe: 'Projekt' },
    { name: 'ki_extern_aus', titel: 'Keine externe KI (Vorgabe der Bauherrschaft)', art: 'ja_nein', kartenBreite: 3, gruppe: 'Projekt', nurMit: 'ki_extern' },   // erst, wenn eine externe KI eingerichtet ist
    // Regionalfaktor je Projekt (20.12.2026): überschreibt den des Büros (Verwaltung → Kataloge) für Katalogpreise und Kennwerte – z. B. ein Projekt außerhalb der Region
    { name: 'regionalfaktor', titel: 'Regionalfaktor für Katalogpreise (leer: der des Büros)', art: 'zahl', kartenBreite: 3, gruppe: 'Projekt' },
    // Bauherr:in und Beteiligte (wie bisher): Kontakte aus den Adressen – keine Rollen an der Beteiligtenliste
    // nicht gefunden → „＋ … als Kontakt anlegen …“ (Fenster mit Prüfung auf Vorhandenes, 07.12.2026)
    { name: 'bauherrschaft', titel: 'Bauherr:in', art: 'verweis', ziel: 'kontakt', neuAnlegen: {}, inListe: true, breite: 200, gruppe: 'Bauherr:in' },
    { name: 'bh_vertreter', titel: 'Vertreten durch (z. B. Hausverwaltung, Geschäftsführung)', art: 'verweis', ziel: 'kontakt', neuAnlegen: {}, gruppe: 'Bauherr:in' },
    { name: 'bh_ansprech', titel: 'Ansprechpartner:in', art: 'verweis', ziel: 'kontakt', neuAnlegen: {}, gruppe: 'Bauherr:in' },
    { name: 'bauherr', titel: 'Bauherr:in (Text aus der Übernahme)', art: 'text', verborgen: true },   // wird einmal einem Kontakt zugeordnet (server/grundausstattung)
    ...([['projektsteuerung', 'Projektsteuerung'], ['objektplanung', 'Objektplanung / Architekt:in'], ['tragwerk', 'Tragwerksplanung'], ['sigeko', 'SiGeKo'],
      ['bauleitung', 'Bauleiter:in (nach Landesbauordnung)'], ['nw_waerme', 'Wärmeschutz- / Energienachweis (GModG)'], ['nw_schall', 'Schallschutznachweis'], ['nw_brand', 'Brandschutznachweis']] as const)
      .map(([name, titel]) => ({ name, titel, art: 'verweis' as const, ziel: 'kontakt', neuAnlegen: {}, gruppe: 'Beteiligte' })),
    { name: 'strasse', spalte: true, titel: 'Straße und Hausnummer', art: 'text', gruppe: 'Baustelle' },
    { name: 'plz', spalte: true, titel: 'PLZ', art: 'text', kartenBreite: 2, gruppe: 'Baustelle', plzAus: ['strasse', 'ort'] },
    { name: 'ort', titel: 'Ort', art: 'text', inListe: true, breite: 150, kartenBreite: 4, gruppe: 'Baustelle' },
    // Standort der Baustelle (wie bisher lat/lon am Projekt, aus der Übernahme): hat das Projekt ihn, gilt er vor der Anschrift –
    // für Wetter, „Projekt vor Ort“ und das nächste Projekt zum Standort des Geräts (server/wetter.ts standortVon)
    { name: 'lat', titel: 'Breitengrad der Baustelle', art: 'zahl', verborgen: true },
    { name: 'lon', titel: 'Längengrad der Baustelle', art: 'zahl', verborgen: true },
    // Bundesland der Baustelle (z. B. „NW“) für die Feiertage im Bauzeitenplan – der Server sucht es zur Anschrift (server/bundesland.ts), alle rechnen damit
    { name: 'bundesland', titel: 'Bundesland der Baustelle', art: 'text', verborgen: true },
    // Die Umgebung der Baustelle: der Auszug ihrer Gitterzelle aus dem Katalog „Zensus 2022“ (kern/zensus.ts) – der Server holt ihn (server/zensus.ts), das
    // Gebäudewissen rechnet daraus, womit Häuser dort heizen und ob sie frei stehen
    { name: 'umgebung', titel: 'Umgebung laut Zensus 2022', art: 'langtext', verborgen: true },
    // Grundstück: „Aus dem Kataster holen“ (ALKIS und Geländemodell von Geobasis NRW) oder von Hand
    { name: 'gemarkung', spalte: true, titel: 'Gemarkung', art: 'text', kartenBreite: 2, gruppe: 'Grundstück' },
    { name: 'flur', spalte: true, titel: 'Flur', art: 'text', kartenBreite: 1, gruppe: 'Grundstück' },
    { name: 'flurstueck', spalte: true, titel: 'Flurstück(e)', art: 'text', kartenBreite: 3, gruppe: 'Grundstück' },
    { name: 'flaeche', titel: 'Grundstücksfläche in m²', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' },
    { name: 'hoehe_nhn', titel: 'Geländehöhe in m über NHN', art: 'zahl', kartenBreite: 3, gruppe: 'Grundstück' },
    // Bauantrag (wie bisher: gilt für alle Anträge des Projekts)
    { name: 'behoerde', titel: 'Untere Bauaufsichtsbehörde', art: 'verweis', ziel: 'kontakt', neuAnlegen: {}, gruppe: 'Bauantrag' },
    { name: 'genehmigung_az', spalte: true, titel: 'Baugenehmigung – Aktenzeichen', art: 'text', kartenBreite: 3, gruppe: 'Bauantrag' },
    { name: 'genehmigung_datum', spalte: true, titel: 'Baugenehmigung vom', art: 'datum', kartenBreite: 3, gruppe: 'Bauantrag' },
    { name: 'bplan', titel: 'Bebauungsplan (leer: Innenbereich)', art: 'text', gruppe: 'Bauantrag' },
    { name: 'gebiet', titel: 'Gebietsart', art: 'auswahl', optionen: GEBIETE, kartenBreite: 3, gruppe: 'Bauantrag' },
    { name: 'baulasten', titel: 'Baulasten', art: 'auswahl', optionen: auswahl('keine bekannt', 'vorhanden', 'angefragt'), kartenBreite: 3, gruppe: 'Bauantrag' },
    { name: 'denkmal', titel: 'Denkmalschutz', art: 'auswahl', optionen: auswahl('ja', 'nein'), kartenBreite: 2, gruppe: 'Bauantrag' },
    { name: 'gebaeudeklasse', titel: 'Gebäudeklasse', art: 'auswahl', optionen: auswahl('1', '2', '3', '4', '5'), kartenBreite: 2, gruppe: 'Bauantrag' },
    { name: 'sonderbau', titel: 'Sonderbau', art: 'auswahl', optionen: auswahl('ja', 'nein'), kartenBreite: 2, gruppe: 'Bauantrag' },
    ...([['grf', 'Grundfläche GR in m²'], ['bgf', 'Brutto-Grundfläche BGF in m²'], ['bri', 'Brutto-Rauminhalt BRI in m³'], ['geschosse', 'Vollgeschosse'], ['hoehe', 'Höhe OK Gebäude in m'],
      ['we', 'Wohneinheiten'], ['st_notw', 'Stellplätze notwendig'], ['st_nachg', 'Stellplätze nachgewiesen']] as const)
      .map(([name, titel]) => ({ name, titel, art: 'zahl' as const, kartenBreite: 2, gruppe: 'Bauantrag' })),
    { name: 'grz', titel: 'GRZ vorhanden', art: 'text', kartenBreite: 2, gruppe: 'Bauantrag' },
    { name: 'gfz', titel: 'GFZ vorhanden', art: 'text', kartenBreite: 2, gruppe: 'Bauantrag' },
    // Termine (wie bisher; Baubeginn kann aus dem Bauzeitenplan kommen)
    { name: 'baubeginn', spalte: true, titel: 'Baubeginn', art: 'datum', kartenBreite: 2, gruppe: 'Termine' },
    { name: 'fertigstellung', spalte: true, titel: 'voraussichtliche Fertigstellung', art: 'datum', kartenBreite: 2, gruppe: 'Termine' },
    { name: 'uebergabe', titel: 'Übergabe an die Bauherr:in', art: 'datum', kartenBreite: 2, gruppe: 'Termine' },
    { name: 'ordner', titel: 'Ordner auf dem Dateiserver', art: 'text', verborgen: true },
    { name: 'ordner_vorher', titel: 'Ordner vor dem Archivieren', art: 'text', verborgen: true },   // beim Zurückholen wandert der Ordner wieder dorthin (14.12.2026)   // gepflegt in Verwaltung → Ablage & Server (Entscheidung 01.12.2026); leer: gefunden nach der Projektnummer
    { name: 'notiz', titel: 'Notiz', art: 'langtext', gruppe: 'Notiz' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

// Favoriten und „Zuletzt benutzt“ der Projektwahl – je Benutzer, nur für ihn sichtbar
export const projektMerker: ObjektModell = {
  name: 'projekt_merker',
  titel: 'Projekt-Merker',
  titelMehrzahl: 'Projekt-Merker',
  anzeigeFeld: 'projekt',
  projektFeld: 'projekt',
  eigenFeld: 'benutzer',
  rechte: { lesen: ALLE, schreiben: ALLE, loeschen: ALLE },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'benutzer', titel: 'Benutzer', art: 'verweis', ziel: 'benutzer', pflicht: true },
    { name: 'favorit', titel: 'Favorit', art: 'ja_nein' },
    { name: 'zuletzt', titel: 'Zuletzt benutzt', art: 'zeitpunkt' },   // ISO – sortiert richtig
  ],
};

export const projektMitglied: ObjektModell = {
  name: 'projekt_mitglied',
  titel: 'Projektmitglied',
  titelMehrzahl: 'Projektmitglieder',
  anzeigeFeld: 'benutzer',
  projektFeld: 'projekt',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'teamleitung'], loeschen: ['bueroleitung', 'teamleitung'] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'benutzer', titel: 'Benutzer', art: 'verweis', ziel: 'benutzer', pflicht: true },
    // über ein Projektteam beteiligt (05.12.2026): der Server legt diese Einträge an und nimmt sie weg (server/teams.ts) – leer: einzeln Mitglied
    { name: 'team', titel: 'über Team', art: 'verweis', ziel: 'projektteam' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },   // Projektleitung aus dem bisherigen Bauportal
  ],
};

/** Projektteams (05.12.2026): Leitung und Mitglieder sind an allen Projekten des Teams beteiligt – sehen sie und bekommen ihre
 *  Benachrichtigungen. Zugeordnet von beiden Seiten: am Team die Projekte, am Projekt (Wer arbeitet mit) die Teams – gespeichert ist es einmal, am Team. */
export const projektteam: ObjektModell = {
  name: 'projektteam',
  titel: 'Projektteam',
  titelMehrzahl: 'Projektteams',
  anzeigeFeld: 'name',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'teamleitung'], loeschen: ['bueroleitung', 'teamleitung'] },
  felder: [
    { name: 'name', titel: 'Name', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'leitung', titel: 'Teamleitung', art: 'verweis', ziel: 'benutzer', inListe: true, breite: 160 },
    { name: 'mitglieder', titel: 'Mitglieder', art: 'mehrfach', ziel: 'benutzer', inListe: true, breite: 260 },
    { name: 'projekte', titel: 'Projekte', art: 'mehrfach', ziel: 'projekt', inListe: true, breite: 260 },
    { name: 'notiz', titel: 'Notiz', art: 'langtext' },
  ],
};

export const projektKontakt: ObjektModell = {
  name: 'projekt_kontakt',
  titel: 'Beteiligte:r',
  titelMehrzahl: 'Projektbeteiligte',
  anzeigeFeld: 'kontakt',
  projektFeld: 'projekt',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung', 'bauleitung'] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'kontakt', titel: 'Kontakt', art: 'verweis', ziel: 'kontakt', pflicht: true },
    { name: 'aufgabe', spalte: true, titel: 'Aufgabe im Projekt (z. B. das Gewerk)', art: 'text' },
    { name: 'vergabe', spalte: true, titel: 'Vergabe', art: 'auswahl', optionen: [
      { wert: '', titel: '–' }, { wert: 'offen', titel: 'offen' }, { wert: 'angefragt', titel: 'angefragt' }, { wert: 'angebot', titel: 'Angebot liegt vor' },
      { wert: 'beauftragt', titel: 'beauftragt' }, { wert: 'abgeschlossen', titel: 'abgeschlossen' },
    ] },
    { name: 'notiz', titel: 'Notiz', art: 'text' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
  ],
};

// Versionen: benannte, unabhängig bearbeitbare Stände je Projekt und Bereich (z. B. Bauzeitenplan „Startversion“).
// Genau eine Version je Projekt und Bereich ist gültig – darauf zeigen später die Verknüpfungen.
export const version: ObjektModell = {
  name: 'version',
  titel: 'Version',
  titelMehrzahl: 'Versionen',
  anzeigeFeld: 'name',
  projektFeld: 'projekt',
  rechte: { lesen: ALLE, schreiben: ['bueroleitung', 'bauleitung'], loeschen: ['bueroleitung', 'bauleitung'] },
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'bereich', titel: 'Bereich', art: 'text', pflicht: true },
    { name: 'name', titel: 'Name der Version', art: 'text', pflicht: true },
    { name: 'gueltig', titel: 'Gültige Version', art: 'ja_nein' },
    { name: 'notiz', titel: 'Notiz', art: 'langtext' },
    { name: 'kennung', titel: 'Kennung aus der Übernahme', art: 'text', verborgen: true },
    { name: 'netz', titel: '3D-Ansicht gerechnet', art: 'text', verborgen: true },   // Stand des 3D-Netzes (Zeit) – setzt der Server, offene 3D-Ansichten laden dann neu
  ],
};

// Partnerportal (entschieden 30.11.2026): Freigaben für Bauherr:innen, Fachplaner:innen und Firmen – je Person ein persönlicher Link
// ohne Anmeldung, mit Ablaufdatum, jederzeit zurückziehbar; läuft im selben Programm unter /partner, streng getrennt: der Link zeigt
// nur, was diese Freigabe nennt (server/partner.ts). Inhalt: Bauzeitenplan (mitlaufend oder fester Stand), Pläne, Dokumente und Fotos.
// Kostenermittlung und Tagesbericht (Entscheidung 04.12.2026, Tagesbericht wie bisher „Für Bauherr:in“ mit gewählten Teilen): je Stand freigeben – immer ein fester Stand (Zusammenfassung und Kosten nach DIN 276).
/** Partnerportal (Neuanfang 06.12.2026): nur der Terminplan für die Bauherr:in und das Online-Angebot für Bieter:innen. */
export const FREIGABE_INHALTE = [{ wert: 'bauzeitenplan', titel: 'Terminplan' }, { wert: 'angebot', titel: 'Online-Angebot' },
  { wert: 'vergabe', titel: 'Vergabevorschlag zur Freigabe' },
  // 14.12.2026: ein Link für alle LVs einer Firma aus dem gemeinsamen Versand (ziel: die Links je LV „a,b“) – Passwort und Anmeldung gelten für alle
  { wert: 'angebote', titel: 'Online-Angebot, mehrere LVs' },
  // 18.12.2026 (wieder, Neuanfang 06.12. hatte es gestrichen): ein Plan aus dem Projektordner zum Einzeichnen für Externe ohne Anmeldung
  // (ziel: {pfad, name}); Striche kommen als Eingänge, Plan und Striche gehen in den Spiegel
  { wert: 'skizze', titel: 'Plan zum Einzeichnen' },
  // 19.12.2026 (wieder, wie bisher „Teilen → Bauherr:in“ in den Kosten): fester Kostenstand – KG 1. Ebene und Summen stehen in „stand“
  { wert: 'kosten', titel: 'Kostenstand' }];   // 08.12.2026: die Bauherr:in gibt die Vergabe online frei (ziel: das LV)
export const freigabe: ObjektModell = {
  name: 'freigabe', titel: 'Freigabe', titelMehrzahl: 'Freigaben', anzeigeFeld: 'name', projektFeld: 'projekt', sortierFeld: 'erstellt',
  rechte: { lesen: OHNE_GAST, schreiben: ['bueroleitung', 'bauleitung', 'mitarbeiter'], loeschen: ['bueroleitung', 'bauleitung', 'mitarbeiter'] },   // löschen wie die Projektarbeit (18.12.2026)
  felder: [
    { name: 'projekt', titel: 'Projekt', art: 'verweis', ziel: 'projekt', pflicht: true },
    { name: 'name', titel: 'Für wen', art: 'text', pflicht: true, inListe: true, breite: 220 },
    { name: 'kontakt', titel: 'Kontakt', art: 'verweis', ziel: 'kontakt', inListe: true, breite: 200 },
    { name: 'inhalt', titel: 'Was', art: 'auswahl', optionen: FREIGABE_INHALTE, pflicht: true, inListe: true, breite: 150 },
    { name: 'ziel', titel: 'Welcher Stand / welche Dateien', art: 'text', verborgen: true },   // Bauzeitenplan: Version; Pläne/Dokumente: Kennungen „a,b“
    { name: 'art', titel: 'Art', art: 'auswahl', optionen: [{ wert: 'mitlaufend', titel: 'mitlaufend (immer der aktuelle Stand)' }, { wert: 'fest', titel: 'fester Stand (wie beim Freigeben)' }] },
    { name: 'optionen', titel: 'Was zu sehen ist', art: 'text', verborgen: true },            // JSON je Inhalt, z. B. { fortschritt, meilensteine, gewerk }
    { name: 'stand', titel: 'Fester Stand', art: 'langtext', verborgen: true },              // bei „fest“: die Daten beim Freigeben (JSON)
    { name: 'gueltig_bis', titel: 'Gültig bis', art: 'datum', inListe: true, breite: 110 },
    { name: 'zurueckgezogen', titel: 'Zurückgezogen', art: 'ja_nein', inListe: true, breite: 110 },
    { name: 'schluessel', titel: 'Schlüssel des Links', art: 'text', verborgen: true, eindeutig: true },
    { name: 'erstellt', titel: 'Erstellt', art: 'text', verborgen: true },
    { name: 'geoeffnet', titel: 'Zuletzt geöffnet', art: 'text', verborgen: true },           // setzt der Server (höchstens stündlich)
  ],
};


export const projekte: Beipackzettel = {
  id: 'projekte',
  zeichen: 'projekte',
  farbe: '#9a9c9e',
  name: 'Projekte',
  version: '0.1.0',
  beschreibung: 'Projekte und wer daran mitarbeitet. Daran hängen später Bautagebuch, Termine und Kosten.',
  braucht: ['verwaltung', 'adressen'],
  objekte: [projekt, projektMitglied, projektteam, projektKontakt, projektMerker, version, freigabe],
  ansichten: [],   // Projekte stehen wie im bisherigen Bauportal in der Verwaltung (Büro → Projekte), gewählt wird oben in der Kopfleiste
};
